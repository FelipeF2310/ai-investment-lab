import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { sourceIdentity } from "../../scripts/verify.mjs";
import type {
  LiveEvaluationCapture,
  SourceIdentity,
} from "../lib/domain/live-evaluation";
import {
  digest,
  loadApprovedPacket,
  type ApprovedPacket,
} from "../lib/server/approved-packet";
import {
  createLiveBinding,
  loadLiveConfig,
  type LiveConfig,
} from "../lib/server/live-config";
import {
  executeValidatedReview,
  withAbort,
} from "../lib/server/live-execution";
import {
  openAIProvider,
  providerPayload,
  ProviderFault,
  unknownUsage,
  type ReviewProvider,
} from "../lib/server/live-provider";
import {
  CampaignLedger,
  durableMkdir,
  CampaignRefusal,
  inputTokenBound,
  validateCampaign,
  writeExclusive,
  type CampaignConfig,
} from "./campaign-ledger";
import { sameLiveBinding, type LiveBinding } from "../lib/domain/live-review";
import { DEVELOPMENT_IDS, loadDevelopmentInput } from "./development-loader";

export const repositoryRoot = fileURLToPath(new URL("../../", import.meta.url));
export type LiveBatchKind = "smoke" | "development";
export type CapturedTrial = Omit<LiveEvaluationCapture, "execution_mode"> & {
  execution_mode: "actual_provider" | "controlled";
};
type Options = {
  campaign: CampaignConfig;
  config: LiveConfig;
  directory: string;
  kind: LiveBatchKind;
  controlledProvider?: ReviewProvider;
  source?: () => Promise<SourceIdentity>;
};
export async function loadCampaignConfig() {
  return validateCampaign(
    JSON.parse(
      await readFile(
        resolve(repositoryRoot, "evaluation/campaign.v1.json"),
        "utf8",
      ),
    ),
  );
}
export const campaignDirectory = (config: CampaignConfig) =>
  resolve(repositoryRoot, "evaluation/runs", `campaign-${config.campaign_id}`);
const sanitizedConfig = (config: LiveConfig) => ({
  model: config.model,
  instructions: config.instructions,
  correction_instructions: config.correctionInstructions,
  timeout_ms: config.timeoutMs,
  max_output_tokens: config.maxOutputTokens,
  service_tier: config.serviceTier,
  reasoning_effort: config.reasoningEffort,
  network_retries: 0,
  max_calls: 2,
});
function validateExecution(config: LiveConfig, campaign: CampaignConfig) {
  if (
    !config.enabled ||
    !config.apiKey ||
    config.model !== campaign.model ||
    config.timeoutMs !== campaign.timeout_ms ||
    config.maxOutputTokens !== campaign.max_output_tokens ||
    config.serviceTier !== "default" ||
    config.reasoningEffort !== "none"
  )
    throw new Error(
      "Missing local credentials or execution configuration does not match the authorized campaign.",
    );
}
export async function livePreflight() {
  const campaign = await loadCampaignConfig();
  const config = loadLiveConfig();
  const candidateConfig = {
    ...config,
    model: campaign.model,
    enabled: true,
    serviceTier: "default" as const,
    reasoningEffort: "none" as const,
  };
  const initialBound = inputTokenBound(
    providerPayload({
      approved: loadApprovedPacket("quality-regression", "1.0")!,
      config: candidateConfig,
      signal: new AbortController().signal,
    }),
    campaign,
  );
  const blockers = [];
  if (initialBound > campaign.max_input_tokens)
    blockers.push(
      `Initial smoke payload conservative bound ${initialBound} exceeds ${campaign.max_input_tokens}; no prompt or evidence was truncated.`,
    );
  if (!config.apiKey)
    blockers.push(
      "Set REVIEW_MODEL_API_KEY in root .env.local; never paste it into chat.",
    );
  if (!campaign.token_accounting.verified)
    blockers.push(
      "Conservative provider token-accounting bound is not verified; paid dispatch remains disabled.",
    );
  const directory = campaignDirectory(campaign);
  let ledgerPresent = false;
  try {
    ledgerPresent = (await readdir(directory)).includes("campaign.json");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  return {
    campaign_id: campaign.campaign_id,
    authorized: campaign.authorized,
    model: campaign.model,
    max_calls: campaign.max_calls,
    budget_usd: campaign.budget_microusd / 1e6,
    credentials_present: !!config.apiKey,
    configuration_ready: blockers.length === 0,
    dispatch_readiness: "ledger_and_trial_gates_checked_at_execution",
    blockers,
    ledger_present: ledgerPresent,
    initial_smoke_candidate_input_bound: initialBound,
    max_input_tokens: campaign.max_input_tokens,
    provider_calls_this_command: 0,
    instructions:
      "Use the same campaign ledger across every batch. Do not delete or reset it.",
  };
}

export async function assertSmokeInspected(
  directory: string,
  binding: LiveBinding,
  currentSource: SourceIdentity,
) {
  const inspection = JSON.parse(
    await readFile(resolve(directory, "smoke-inspection.json"), "utf8"),
  );
  if (
    inspection.status !== "supported" ||
    inspection.configuration_digest !== binding.configuration_digest ||
    !inspection.binding ||
    !sameLiveBinding(inspection.binding, binding) ||
    digest(inspection.source) !== digest(currentSource) ||
    typeof inspection.batch_id !== "string" ||
    !/^batch-[a-f0-9-]{36}$/.test(inspection.batch_id) ||
    typeof inspection.trial_id !== "string" ||
    !/^trial-[a-f0-9-]{36}$/.test(inspection.trial_id) ||
    !Array.isArray(inspection.claims) ||
    !inspection.claims.length ||
    inspection.claims.some(
      (c: { claim: string; source_refs: string[]; judgment: string }) =>
        !c.claim ||
        !Array.isArray(c.source_refs) ||
        !c.source_refs.length ||
        c.judgment !== "supported",
    )
  )
    throw new Error(
      "A bound, cited smoke inspection is required before development dispatch.",
    );
  const capture: CapturedTrial = JSON.parse(
    await readFile(
      resolve(
        directory,
        inspection.batch_id,
        `${inspection.trial_id}.result.json`,
      ),
      "utf8",
    ),
  );
  if (
    capture.execution_mode !== "actual_provider" ||
    capture.case_id !== "quality-regression" ||
    capture.result.status !== "ready" ||
    !capture.comparison_valid ||
    !sameLiveBinding(capture.request.binding, binding) ||
    digest(capture.source_before) !== digest(currentSource) ||
    digest(capture.source_after) !== digest(currentSource) ||
    digest(capture) !== inspection.capture_digest
  )
    throw new Error(
      "Smoke inspection does not bind a successful genuine capture.",
    );
}

/** Explicit live entry. Only tests pass controlledProvider, with visibly controlled captures. */
export async function runLiveBatch(options: Options) {
  const campaign = validateCampaign(options.campaign);
  if (
    !options.controlledProvider &&
    (resolve(options.directory) !== campaignDirectory(campaign) ||
      digest(campaign) !== digest(await loadCampaignConfig()))
  )
    throw new Error(
      "Real dispatch requires the canonical campaign root and checked-in campaign configuration.",
    );
  validateExecution(options.config, campaign);
  if (!campaign.token_accounting.verified)
    throw new Error(
      "Conservative token accounting is unverified; no paid dispatch.",
    );
  const config = structuredClone(options.config);
  const mode = options.controlledProvider
    ? ("controlled" as const)
    : ("actual_provider" as const);
  const source = options.source ?? (() => sourceIdentity(repositoryRoot));
  const before = await source();
  const sample = loadApprovedPacket("quality-regression", "1.0")!;
  if (options.kind === "development")
    await assertSmokeInspected(
      options.directory,
      createLiveBinding(sample, config),
      before,
    );
  const ledger = await CampaignLedger.acquire(options.directory, campaign);
  const batchId = `batch-${randomUUID()}`;
  const directory = resolve(options.directory, batchId);
  const caseIds =
    options.kind === "smoke" ? ["quality-regression"] : DEVELOPMENT_IDS;
  const trials = caseIds.map((case_id) => ({
    case_id,
    trial_id: `trial-${randomUUID()}`,
  }));
  const pending = new Set<Promise<unknown>>();
  const completed: string[] = [];
  let stopped: string | null = null;
  try {
    // Claim the run group once before any dispatch; manual diagnosis is required for a rerun.
    await writeExclusive(
      resolve(options.directory, `${options.kind}.claimed.json`),
      {
        batch_id: batchId,
        source: before,
        claimed_at: new Date().toISOString(),
      },
    );
    await durableMkdir(directory);
    await writeExclusive(resolve(directory, "plan.json"), {
      version: "1",
      batch_id: batchId,
      execution_mode: mode,
      campaign,
      source: before,
      configuration: sanitizedConfig(config),
      trials,
      evaluation_status: "not_scored",
      acceptance_cases: "reserved",
    });
    for (const trial of trials) {
      let approved: ApprovedPacket;
      try {
        approved =
          options.kind === "smoke"
            ? sample
            : await loadDevelopmentInput(trial.case_id);
      } catch {
        await writeExclusive(
          resolve(directory, `${trial.trial_id}.rejected.json`),
          { ...trial, status: "invalid_input", provider_calls: 0 },
        );
        completed.push(trial.trial_id);
        continue;
      }
      const request = {
        request_version: "1.0" as const,
        request_id: trial.trial_id,
        binding: createLiveBinding(approved, config),
      };
      await writeExclusive(
        resolve(directory, `${trial.trial_id}.intent.json`),
        {
          ...trial,
          request,
          packet: approved.packet,
          evidence_context: {
            mode: "canonical_packet",
            packet_digest: approved.evidenceDigest,
          },
          source: before,
        },
      );
      const dispatchIds: string[] = [];
      let call = 0;
      const baseProvider = options.controlledProvider ?? openAIProvider();
      const provider: ReviewProvider = (input) => {
        const task = (async () => {
          if (input.signal.aborted) throw new ProviderFault("cancelled");
          const payload = providerPayload(input);
          let reservation;
          try {
            reservation = await ledger.reserve(trial.trial_id, ++call, payload);
          } catch (error) {
            await writeExclusive(
              resolve(directory, `${trial.trial_id}.blocked-${call}.json`),
              {
                trial_id: trial.trial_id,
                attempt: call,
                provider_dispatched: false,
                reason:
                  error instanceof CampaignRefusal
                    ? error.code
                    : "ledger_failure",
                input_bound: inputTokenBound(payload, campaign),
                payload_digest: digest(payload),
              },
            );
            throw new ProviderFault("provider_error");
          }
          dispatchIds.push(reservation.dispatch_id);
          try {
            const output = await withAbort(input.signal, () =>
              baseProvider(input),
            );
            await ledger.observe(reservation, {
              outcome: "completed",
              usage: output.usage,
              error_code: null,
              output,
            });
            if (output.model !== campaign.model)
              throw new ProviderFault("provider_error", output);
            return output;
          } catch (error) {
            const observation =
              error instanceof ProviderFault ? error.observation : undefined;
            // Never copy arbitrary exception text: transport errors may contain credentials.
            try {
              await ledger.observe(reservation, {
                outcome: "failed",
                usage: observation?.usage ?? unknownUsage(),
                error_code:
                  error instanceof ProviderFault
                    ? error.code
                    : "provider_error",
                output: observation
                  ? {
                      raw: observation.raw ?? null,
                      model: observation.model ?? null,
                      responseId: observation.responseId ?? null,
                      usage: observation.usage ?? unknownUsage(),
                    }
                  : null,
              });
            } catch (writeError) {
              if ((writeError as NodeJS.ErrnoException).code !== "EEXIST")
                throw writeError;
            }
            throw error;
          }
        })();
        pending.add(task);
        void task.finally(() => pending.delete(task)).catch(() => {});
        return task;
      };
      const result = await executeValidatedReview(request, approved, {
        config,
        provider,
      });
      await Promise.allSettled([...pending]);
      let after: SourceIdentity | null = null;
      try {
        after = await source();
      } catch {
        /* retain purchased evidence */
      }
      const comparisonValid =
        after !== null && digest(before) === digest(after);
      const capture: CapturedTrial = {
        schema_version: "1.0",
        execution_mode: mode,
        campaign_id: campaign.campaign_id,
        batch_id: batchId,
        ...trial,
        evidence_context: {
          mode: "canonical_packet",
          packet_digest: approved.evidenceDigest,
        },
        source_before: before,
        source_after: after,
        comparison_valid: comparisonValid,
        request,
        result,
        dispatch_ids: dispatchIds,
        semantic_support: "not_evaluated",
        human_approval: null,
      };
      await writeExclusive(
        resolve(directory, `${trial.trial_id}.result.json`),
        capture,
      );
      completed.push(trial.trial_id);
      if (!comparisonValid) {
        stopped = "source_changed_or_unavailable";
        break;
      }
      if (result.status === "failed") {
        stopped = result.error.code;
        break;
      }
    }
    const summary = {
      version: "1",
      batch_id: batchId,
      execution_mode: mode,
      source_before: before,
      completed_trial_ids: completed,
      unattempted_trial_ids: trials
        .filter((t) => !completed.includes(t.trial_id))
        .map((t) => t.trial_id),
      stopped,
      ledger: await ledger.summary(),
      semantic_support: "not_evaluated",
      human_observations: 0,
    };
    await writeExclusive(resolve(directory, "summary.json"), summary);
    return { directory, summary };
  } catch (error) {
    await writeExclusive(resolve(directory, "interrupted.json"), {
      version: "1",
      batch_id: batchId,
      reason: "execution_or_persistence_failure",
      completed_trial_ids: completed,
      unattempted_or_unresolved_trial_ids: trials
        .filter((t) => !completed.includes(t.trial_id))
        .map((t) => t.trial_id),
      recovery:
        "Preserve all intent/reservation/observation files. Never blindly replay uncertain dispatches.",
    }).catch(() => {});
    throw error;
  } finally {
    await Promise.allSettled([...pending]);
    await ledger.close();
  }
}
