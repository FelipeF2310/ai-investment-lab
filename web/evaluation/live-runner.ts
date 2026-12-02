import { readFile, readdir, writeFile, lstat } from "node:fs/promises";
import { resolve } from "node:path";
import { randomUUID, createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { ledgerDigest } from "../../scripts/milestone-state.mjs";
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
  ProviderFault,
  unknownUsage,
  type ReviewProvider,
} from "../lib/server/live-provider";
import {
  CampaignLedger,
  durableMkdir,
  CampaignRefusal,
  validateCampaign,
  writeExclusive,
  type CampaignConfig,
} from "./campaign-ledger";
import { sameLiveBinding, type LiveBinding } from "../lib/domain/live-review";
import {
  buildCountedRequest,
  countProviderInput,
  CountProviderFault,
  type PreparedRequest,
  type ProviderInputCount,
} from "../lib/server/provider-readiness";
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
  controlledCounter?: (
    prepared: PreparedRequest,
    signal: AbortSignal,
  ) => Promise<ProviderInputCount>;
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
    config.reasoningEffort !== "medium"
  )
    throw new Error(
      "Missing local credentials or execution configuration does not match the authorized campaign.",
    );
}
export async function livePreflight() {
  const campaign = await loadCampaignConfig();
  const config = loadLiveConfig();
  const blockers = [];
  if (!config.apiKey)
    blockers.push(
      "Set REVIEW_MODEL_API_KEY in root .env.local; never paste it into chat.",
    );
  if (!campaign.token_accounting.verified)
    blockers.push("Provider input counting is not enabled.");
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
    input_accounting: "fresh_provider_count_required_before_each_generation",
    reasoning_effort: campaign.reasoning_effort,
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
  if (!!options.controlledProvider !== !!options.controlledCounter)
    throw new Error(
      "Controlled execution requires both controlled generation and counting transports.",
    );
  validateExecution(options.config, campaign);
  if (!campaign.token_accounting.verified)
    throw new Error(
      "Provider token accounting is unverified; no paid dispatch.",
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
    const existing = await ledger.summary();
    const plannedGenerations =
      (options.kind === "smoke" ? 1 : 16) * campaign.max_calls_per_review;
    const capacity = {
      max_generation_requests: plannedGenerations,
      max_count_requests: plannedGenerations,
      max_total_requests: plannedGenerations * 2,
      max_reservation_microusd:
        plannedGenerations * ledger.reservationCost(campaign.max_input_tokens),
      remaining_requests: campaign.max_calls - existing.total_provider_requests,
      remaining_microusd:
        campaign.budget_microusd - existing.committed_microusd,
    };
    if (
      existing.unresolved_dispatch_ids.length ||
      existing.accounting_violation_dispatch_ids.length
    )
      throw new Error(
        "Existing campaign observations require reconciliation before a new batch.",
      );
    if (
      capacity.max_total_requests > capacity.remaining_requests ||
      capacity.max_reservation_microusd > capacity.remaining_microusd
    )
      throw new Error(
        `Batch capacity unavailable: requires up to ${capacity.max_total_requests} requests and ${capacity.max_reservation_microusd} microUSD; remaining ${capacity.remaining_requests} requests and ${capacity.remaining_microusd} microUSD. No batch was claimed.`,
      );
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
      capacity,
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

      const provider: ReviewProvider = (input) => {
        const task = (async () => {
          if (input.signal.aborted) throw new ProviderFault("cancelled");
          const prepared = buildCountedRequest(input);
          const payload = prepared.payload;
          const attempt = ++call;
          let reservation;
          try {
            const counting = await ledger.reserveCount(
              trial.trial_id,
              attempt,
              payload,
            );
            dispatchIds.push(counting.dispatch_id);
            try {
              const count = await withAbort(input.signal, () =>
                options.controlledCounter
                  ? options.controlledCounter(prepared, input.signal)
                  : countProviderInput(prepared, {
                      apiKey: config.apiKey,
                      signal: input.signal,
                    }),
              );
              await ledger.observeCount(counting, count);
            } catch (error) {
              await ledger.observeCount(
                counting,
                null,
                error instanceof CountProviderFault ? error.diagnostic : null,
              );
              throw error;
            }
            if (input.signal.aborted) throw new ProviderFault("cancelled");
            reservation = await ledger.reserve(
              trial.trial_id,
              attempt,
              payload,
              counting.dispatch_id,
            );
          } catch (error) {
            await writeExclusive(
              resolve(directory, `${trial.trial_id}.blocked-${call}.json`),
              {
                trial_id: trial.trial_id,
                attempt: call,
                provider_dispatched: false,
                reason:
                  error instanceof CampaignRefusal ||
                  error instanceof CountProviderFault
                    ? error.code
                    : "ledger_failure",
                count_or_generation_blocked: true,
                payload_digest: digest(payload),
              },
            );
            throw new ProviderFault("provider_error");
          }
          dispatchIds.push(reservation.dispatch_id);
          try {
            const output = await withAbort(input.signal, () =>
              (
                options.controlledProvider ??
                openAIProvider(fetch, prepared.payload)
              )(input),
            );
            await ledger.observe(reservation, {
              outcome: "completed",
              usage: output.usage,
              error_code: null,
              output,
            });
            const accounting = await ledger.summary();
            if (
              accounting.accounting_violation_dispatch_ids.length ||
              accounting.unresolved_dispatch_ids.length ||
              output.model !== campaign.model
            )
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
                diagnostic:
                  error instanceof ProviderFault ? error.diagnostic : null,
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

/** Explicit count-only readiness probe. It transmits evidence and consumes one
 * campaign request, never generates and is never an ordinary preflight. */
export async function readinessCount() {
  const campaign = await loadCampaignConfig();
  const config = campaignExecutionConfig(campaign);
  validateExecution(config, campaign);
  const ledger = await CampaignLedger.acquire(
    campaignDirectory(campaign),
    campaign,
  );
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), campaign.timeout_ms);
  try {
    const prepared = buildCountedRequest({
      approved: loadApprovedPacket("quality-regression", "1.0")!,
      config,
      signal: controller.signal,
    });
    const reservation = await ledger.reserveCount(
      `readiness-${randomUUID()}`,
      1,
      prepared.payload,
    );
    try {
      const count = await withAbort(controller.signal, () =>
        countProviderInput(prepared, {
          apiKey: config.apiKey,
          signal: controller.signal,
        }),
      );
      await ledger.observeCount(reservation, count);
      return {
        operation: "readiness_count_only",
        generation_requests: 0,
        count,
        within_input_ceiling: count.input_tokens <= campaign.max_input_tokens,
        ledger: await ledger.summary(),
      };
    } catch (error) {
      await ledger.observeCount(
        reservation,
        null,
        error instanceof CountProviderFault ? error.diagnostic : null,
      );
      return {
        operation: "readiness_count_only",
        status: "failed",
        diagnostic:
          error instanceof CountProviderFault ? error.diagnostic : null,
        ledger: await ledger.summary(),
      };
    }
  } finally {
    clearTimeout(timer);
    await ledger.close();
  }
}
export function campaignExecutionConfig(campaign: CampaignConfig): LiveConfig {
  return {
    ...loadLiveConfig(),
    enabled: true,
    model: campaign.model,
    timeoutMs: campaign.timeout_ms,
    maxOutputTokens: campaign.max_output_tokens,
    serviceTier: campaign.service_tier,
    reasoningEffort: campaign.reasoning_effort,
  };
}
/** Offline snapshot of the canonical ledger for CLI completion. Does not reserve,
 * dispatch, change gates, or manufacture model acceptance. */
export async function writeProviderDiagnostic() {
  const campaign = await loadCampaignConfig();
  const config = campaignExecutionConfig(campaign);
  const directory = campaignDirectory(campaign);
  const source = await sourceIdentity(repositoryRoot);
  const ledgerPath = `evaluation/runs/campaign-${campaign.campaign_id}`;
  let summary: Pick<
    Awaited<ReturnType<CampaignLedger["summary"]>>,
    | "count_requests"
    | "generation_requests"
    | "total_provider_requests"
    | "committed_microusd"
    | "observed_estimate_microusd"
    | "unknown_usage_reservation_microusd"
    | "unresolved_dispatch_ids"
    | "accounting_violation_dispatch_ids"
  > = {
    count_requests: 0,
    generation_requests: 0,
    total_provider_requests: 0,
    committed_microusd: 0,
    observed_estimate_microusd: 0,
    unknown_usage_reservation_microusd: 0,
    unresolved_dispatch_ids: [],
    accounting_violation_dispatch_ids: [],
  };
  let sha256: string | null = null;
  let present = false;
  try {
    await lstat(directory);
    present = true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  if (present) {
    summary = await CampaignLedger.inspect(directory, campaign);
    sha256 = await ledgerDigest(repositoryRoot, ledgerPath);
  }
  const baseBlocker = summary.unresolved_dispatch_ids.length
    ? "unknown_dispatch"
    : summary.accounting_violation_dispatch_ids.length
      ? "accounting_unavailable"
      : summary.total_provider_requests >= campaign.max_calls ||
          summary.committed_microusd >= campaign.budget_microusd
        ? "budget_exhausted"
        : !config.apiKey
          ? "missing_credentials"
          : null;
  const gate = (kind: LiveBatchKind) =>
    capturedStageGate(
      { directory, campaign, config, source, baseBlocker, ledgerPath },
      kind,
    );
  const diagnostic = {
    schema_version: 1,
    campaign_id: campaign.campaign_id,
    source,
    campaign_config_sha256: createHash("sha256")
      .update(
        await readFile(resolve(repositoryRoot, "evaluation/campaign.v1.json")),
      )
      .digest("hex"),
    ledger: { path: ledgerPath, sha256, summary },
    gates: {
      smoke: await gate("smoke"),
      development: await gate("development"),
    },
  };
  await durableMkdir(resolve(repositoryRoot, ".artifacts/cli-handoff"));
  await writeFile(
    resolve(repositoryRoot, ".artifacts/cli-handoff/provider-diagnostic.json"),
    JSON.stringify(diagnostic, null, 2) + "\n",
    { mode: 0o600 },
  );
  return diagnostic;
}

export async function capturedStageGate(
  {
    directory,
    campaign,
    config,
    source,
    baseBlocker,
    ledgerPath,
  }: {
    directory: string;
    campaign: CampaignConfig;
    config: LiveConfig;
    source: SourceIdentity;
    baseBlocker: string | null;
    ledgerPath: string;
  },
  kind: LiveBatchKind,
) {
  if (baseBlocker && baseBlocker !== "missing_credentials")
    return { status: "blocked", blocker: baseBlocker, evidence_paths: [] };
  if (kind === "smoke") {
    try {
      await assertSmokeInspected(
        directory,
        createLiveBinding(
          loadApprovedPacket("quality-regression", "1.0")!,
          config,
        ),
        source,
      );
      return {
        status: "completed",
        blocker: null,
        evidence_paths: [`${ledgerPath}/smoke-inspection.json`],
      };
    } catch {
      /* A claim alone never proves inspected success. */
    }
  } else {
    try {
      const claim = JSON.parse(
        await readFile(resolve(directory, "development.claimed.json"), "utf8"),
      );
      if (
        !/^batch-[a-f0-9-]{36}$/.test(claim.batch_id) ||
        digest(claim.source) !== digest(source)
      )
        throw Error("Stale development claim");
      const plan = JSON.parse(
        await readFile(resolve(directory, claim.batch_id, "plan.json"), "utf8"),
      );
      const result = JSON.parse(
        await readFile(
          resolve(directory, claim.batch_id, "summary.json"),
          "utf8",
        ),
      );
      if (
        plan.execution_mode !== "actual_provider" ||
        result.execution_mode !== "actual_provider" ||
        result.stopped !== null ||
        digest(plan.source) !== digest(source) ||
        digest(result.source_before) !== digest(source) ||
        digest(plan.campaign) !== digest(campaign) ||
        !Array.isArray(plan.trials) ||
        digest(plan.trials.map((t: { case_id: string }) => t.case_id)) !==
          digest(DEVELOPMENT_IDS) ||
        result.completed_trial_ids.length !== 18 ||
        result.unattempted_trial_ids.length !== 0
      )
        throw Error("Incomplete development capture");
      for (const trial of plan.trials) {
        if (
          !/^trial-[a-f0-9-]{36}$/.test(trial.trial_id) ||
          !result.completed_trial_ids.includes(trial.trial_id)
        )
          throw Error("Invalid trial");
        if (["D10", "D18"].includes(trial.case_id)) {
          const rejected = JSON.parse(
            await readFile(
              resolve(
                directory,
                claim.batch_id,
                `${trial.trial_id}.rejected.json`,
              ),
              "utf8",
            ),
          );
          if (
            rejected.case_id !== trial.case_id ||
            rejected.status !== "invalid_input" ||
            rejected.provider_calls !== 0
          )
            throw Error("Invalid rejection evidence");
        } else {
          const capture: CapturedTrial = JSON.parse(
            await readFile(
              resolve(
                directory,
                claim.batch_id,
                `${trial.trial_id}.result.json`,
              ),
              "utf8",
            ),
          );
          const approved = await loadDevelopmentInput(trial.case_id);
          if (
            capture.execution_mode !== "actual_provider" ||
            capture.case_id !== trial.case_id ||
            !capture.comparison_valid ||
            digest(capture.source_before) !== digest(source) ||
            digest(capture.source_after) !== digest(source) ||
            !sameLiveBinding(
              capture.request.binding,
              createLiveBinding(approved, config),
            ) ||
            capture.result.status === "failed"
          )
            throw Error("Invalid development capture");
        }
      }
      return {
        status: "completed",
        blocker: null,
        evidence_paths: [`${ledgerPath}/${claim.batch_id}/summary.json`],
      };
    } catch {
      /* Preserve partial/failed observations and stop rather than replay. */
    }
  }
  try {
    await lstat(resolve(directory, `${kind}.claimed.json`));
    return { status: "blocked", blocker: "claimed_group", evidence_paths: [] };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  if (baseBlocker)
    return { status: "blocked", blocker: baseBlocker, evidence_paths: [] };
  if (kind === "development") {
    try {
      await assertSmokeInspected(
        directory,
        createLiveBinding(
          loadApprovedPacket("quality-regression", "1.0")!,
          config,
        ),
        source,
      );
    } catch {
      return {
        status: "blocked",
        blocker: "semantic_inspection_required",
        evidence_paths: [],
      };
    }
  }
  return { status: "ready", blocker: null, evidence_paths: [] };
}
