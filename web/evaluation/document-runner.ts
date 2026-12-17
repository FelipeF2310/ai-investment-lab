import { readFile, readdir, realpath } from "node:fs/promises";
import { resolve, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID, createHash } from "node:crypto";
import { sourceIdentity } from "../../scripts/verify.mjs";
import { validateHarnessEvidence } from "../../scripts/deadline-supervisor.mjs";
import type { SourceIdentity } from "../lib/domain/live-evaluation";
import { digest, loadApprovedPacket } from "../lib/server/approved-packet";
import {
  createDocumentBinding,
  executeDocumentReview,
} from "../lib/server/document-execution";
import type { DocumentContext } from "../lib/server/document-retrieval";
import type { LiveConfig } from "../lib/server/live-config";
import type { ReviewProvider } from "../lib/server/live-provider";
import type {
  PreparedRequest,
  ProviderInputCount,
} from "../lib/server/provider-readiness";
import {
  CampaignLedger,
  durableMkdir,
  validateCampaign,
  writeExclusive,
  type CampaignConfig,
  type GenerationContinuation,
  type RemainingReview,
} from "./campaign-ledger";
import { createCampaignProvider } from "./campaign-provider";
import {
  CANONICAL_CAMPAIGN_ROOT,
  existingCampaignDirectory,
} from "./campaign-location";
export { CANONICAL_CAMPAIGN_ROOT } from "./campaign-location";

export const documentRepositoryRoot = fileURLToPath(
  new URL("../../", import.meta.url),
);
export type DocumentTrial = {
  trial_id: string;
  case_id: string;
  context: DocumentContext;
};
type Options = {
  kind: "smoke" | "development" | "ablation" | "assessment";
  campaign: CampaignConfig;
  config: LiveConfig;
  directory: string;
  trials: DocumentTrial[];
  verification?: string;
  smokeInspection?: string;
  studyPlanDigest?: string;
  // Separate attributable repair candidate; never replay an original study group.
  targeted?: { cycle: 1 | 2; predecessor_sha256: string };
  generationContinuation?: GenerationContinuation | RemainingReview;
  // One additive assessment allocation after the original exposed case became
  // regression material. This is not another repair cycle or replay namespace.
  freshAssessment?: {
    version: 1;
    predecessor_sha256: string;
    pack_ids: [string, string];
  };
  controlledProvider?: ReviewProvider;
  controlledCounter?: (
    prepared: PreparedRequest,
    signal: AbortSignal,
  ) => Promise<ProviderInputCount>;
  source?: () => Promise<SourceIdentity>;
};
const sha = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");
const same = (a: unknown, b: unknown) => digest(a) === digest(b);

async function assertFreshAssessment(
  options: Options,
  trials: DocumentTrial[],
) {
  const fresh = options.freshAssessment;
  if (!fresh) return;
  if (
    options.targeted ||
    fresh.version !== 1 ||
    !/^[a-f0-9]{64}$/.test(fresh.predecessor_sha256) ||
    !Array.isArray(fresh.pack_ids) ||
    fresh.pack_ids.length !== 2 ||
    new Set(fresh.pack_ids).size !== 2 ||
    fresh.pack_ids.some((id) => !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) ||
    !["smoke", "assessment"].includes(options.kind)
  )
    throw new Error("Invalid fresh assessment allocation.");
  if (options.kind === "smoke") {
    if (
      trials.length !== 1 ||
      fresh.pack_ids.includes(trials[0].context.pack_id)
    )
      throw new Error("Assessment smoke must use a development input.");
  } else {
    if (trials.length !== 4)
      throw new Error("Two complete fresh assessment pairs required.");
    for (const pack of fresh.pack_ids) {
      const pair = trials.filter((t) => t.context.pack_id === pack);
      const full = pair.find((t) => t.context.mode === "full_documents");
      const retrieved = pair.find(
        (t) => t.context.mode === "retrieved_documents",
      );
      if (
        pair.length !== 2 ||
        !full ||
        !retrieved ||
        full.case_id !== retrieved.case_id ||
        full.context.query !== retrieved.context.query ||
        full.context.corpus_version !== retrieved.context.corpus_version ||
        full.context.index_digest !== retrieved.context.index_digest ||
        !same(
          full.context.retrieval_config,
          retrieved.context.retrieval_config,
        ) ||
        full.context.retrieval_config.excluded_passage_ids.length ||
        retrieved.context.passages.some(
          (p) => !full.context.passages.some((f) => same(f, p)),
        )
      )
        throw new Error(
          "Paired same-question, same-corpus assessment required.",
        );
    }
  }
  const predecessor = await readFile(
    resolve(options.directory, "document-study-plan.json"),
  );
  if (sha(predecessor) !== fresh.predecessor_sha256)
    throw new Error("Fresh assessment predecessor identity changed.");
  // A failed/uncertain attempt also exposes a pack. Unattempted plan entries do
  // not. Inspect record metadata only; no prior answers enter provider context.
  const observedDevelopment = new Set<string>();
  for (const entry of await readdir(options.directory, {
    withFileTypes: true,
  })) {
    if (!entry.name.startsWith("document-") || !entry.isDirectory()) continue;
    const directory = resolve(options.directory, entry.name);
    for (const name of await readdir(directory)) {
      if (!/\.(intent|result)\.json$/.test(name)) continue;
      const record = JSON.parse(
        await readFile(resolve(directory, name), "utf8"),
      );
      if (
        /^document-(smoke|development)-/.test(entry.name) &&
        name.endsWith(".result.json") &&
        record.result?.status === "ready"
      )
        observedDevelopment.add(digest(record.context));
      if (fresh.pack_ids.includes(record.context?.pack_id))
        throw new Error(
          "Previously exposed input cannot become fresh assessment.",
        );
    }
  }
  if (
    options.kind === "smoke" &&
    !observedDevelopment.has(digest(trials[0].context))
  )
    throw new Error("Assessment smoke requires a known development input.");
}

// Unlike the older runner's module-relative path, this existing ledger belongs
// to the original checkout. Linked worktrees must never initialize a copy.
export async function canonicalDocumentCampaign() {
  const canonicalRoot = await realpath(CANONICAL_CAMPAIGN_ROOT);
  if (canonicalRoot !== CANONICAL_CAMPAIGN_ROOT)
    throw new Error("Canonical checkout path changed.");
  const campaign = validateCampaign(
    JSON.parse(
      await readFile(
        resolve(canonicalRoot, "evaluation/campaign.v1.json"),
        "utf8",
      ),
    ),
  );
  const local = JSON.parse(
    await readFile(
      resolve(documentRepositoryRoot, "evaluation/campaign.v1.json"),
      "utf8",
    ),
  );
  const directory = await existingCampaignDirectory(campaign);
  if (
    (await realpath(directory)) !== directory ||
    !same(local, campaign) ||
    !same(
      JSON.parse(await readFile(resolve(directory, "campaign.json"), "utf8")),
      campaign,
    )
  )
    throw new Error(
      "Existing canonical campaign/configuration binding required.",
    );
  return { campaign, directory };
}

export async function assertDocumentVerification(
  path: string,
  source: SourceIdentity,
) {
  const root = await realpath(documentRepositoryRoot);
  const full = await realpath(resolve(root, path));
  if (
    !relative(root, full).startsWith(".artifacts/verification/") ||
    source.dirty
  )
    throw new Error("Frozen source and local verification receipt required.");
  const validated = await validateHarnessEvidence(
    root,
    relative(root, full),
    source,
    "full",
  );
  if (!validated.passed) throw new Error("Current full verification required.");
  return { path: relative(root, full), sha256: sha(await readFile(full)) };
}

export async function assertDocumentSmokeInspection(
  path: string,
  directory: string,
  source: SourceIdentity,
  configurationDigest: string,
  requiredKind = "smoke",
) {
  directory = await realpath(directory);
  const full = await realpath(path);
  if (
    !relative(directory, full).startsWith("document-") ||
    relative(directory, full).startsWith("..")
  )
    throw new Error(
      "Inspection must refer to the canonical document campaign.",
    );
  const inspection = JSON.parse(await readFile(full, "utf8"));
  const capturePath = resolve(directory, inspection.capture_path ?? "");
  if (relative(directory, await realpath(capturePath)).startsWith(".."))
    throw new Error("Capture escapes canonical campaign.");
  const bytes = await readFile(capturePath);
  const capture = JSON.parse(bytes.toString("utf8"));
  if (
    inspection.kind !== "document_cited_claim_inspection" ||
    inspection.review_type !== "agent_assisted_developer_semantic_review" ||
    inspection.status !== "supported_at_inspected_scope" ||
    inspection.capture_sha256 !== sha(bytes) ||
    capture.execution_mode !== "actual_provider" ||
    capture.kind !== requiredKind ||
    capture.result.status !== "ready" ||
    !same(capture.source_before, source) ||
    !same(capture.source_after, source) ||
    capture.request.binding.configuration_digest !== configurationDigest ||
    !Array.isArray(inspection.claims) ||
    !inspection.claims.length
  )
    throw new Error(
      "Current actual document capture and cited-claim inspection required.",
    );
  const passages = new Set(capture.context.passage_ids);
  const targets = new Map<
    string,
    { text: string; references: string[]; missing: boolean }
  >(
    capture.result.review.findings.map(
      (finding: {
        id: string;
        explanation: string;
        status: string;
        supports: { span_id: string }[];
        contradicts: { span_id: string }[];
      }) => [
        `finding:${finding.id}`,
        {
          text: finding.explanation,
          references: [...finding.supports, ...finding.contradicts].map(
            (ref) => ref.span_id,
          ),
          missing: ["incomplete", "needs_domain_review"].includes(
            finding.status,
          ),
        },
      ],
    ),
  );
  targets.set("action_rationale", {
    text: capture.result.review.action_rationale,
    references: [],
    missing: false,
  });
  targets.set("next_evidence", {
    text: JSON.stringify(capture.result.review.next_evidence),
    references: [],
    missing: true,
  });
  if (
    inspection.scope !== "all_findings_action_and_next_evidence" ||
    inspection.claims.length !== targets.size ||
    new Set(inspection.claims.map((claim: { target: string }) => claim.target))
      .size !== targets.size
  )
    throw new Error(
      "Inspection must cover every output finding, action rationale and next-evidence plan.",
    );
  for (const claim of inspection.claims) {
    const target = targets.get(claim.target);
    if (
      !target ||
      claim.claim !== target.text ||
      ![
        "supported",
        ...(target.missing ? ["appropriate_missing_evidence"] : []),
      ].includes(claim.judgment) ||
      !Array.isArray(claim.passage_ids) ||
      (claim.judgment === "supported" && !claim.passage_ids.length) ||
      claim.passage_ids.some((id: string) => !passages.has(id)) ||
      target.references.some((id) => !claim.passage_ids.includes(id)) ||
      typeof claim.observation !== "string" ||
      !claim.observation.trim()
    )
      throw new Error(
        "Inspection must bind every consequential output to its cited supplied evidence and recorded judgment.",
      );
  }
  return {
    path: relative(directory, full),
    sha256: sha(await readFile(full)),
    limits:
      "Recorded developer judgment; not independent human validation or a reliability study.",
  };
}

export async function runDocumentBatch(options: Options) {
  const controlled = !!options.controlledProvider;
  if (controlled !== !!options.controlledCounter)
    throw new Error("Both controlled transports are required.");
  const campaign = validateCampaign(options.campaign);
  const config = structuredClone(options.config);
  if (
    !config.enabled ||
    !config.apiKey ||
    config.model !== campaign.model ||
    config.timeoutMs !== campaign.timeout_ms ||
    config.maxOutputTokens !== campaign.max_output_tokens ||
    config.serviceTier !== campaign.service_tier ||
    config.reasoningEffort !== campaign.reasoning_effort
  )
    throw new Error(
      "Execution configuration does not match the authorized campaign.",
    );
  if (!controlled) {
    const canonical = await canonicalDocumentCampaign();
    if (
      resolve(options.directory) !== canonical.directory ||
      !same(campaign, canonical.campaign)
    )
      throw new Error("Use the existing canonical campaign only.");
    if (options.source)
      throw new Error("Actual source identity cannot be overridden.");
    if (!/^[a-f0-9]{64}$/.test(options.studyPlanDigest ?? ""))
      throw new Error("Frozen study-plan digest required.");
  }
  const continuation = structuredClone(options.generationContinuation);
  const remaining = continuation?.schema_version === 2;
  if (remaining) {
    if (options.kind !== "smoke" || continuation.timeout_ms !== 90_000)
      throw new Error(
        "Only the remaining offline smoke has a separate deadline.",
      );
    config.timeoutMs = continuation.timeout_ms;
  }
  const source =
    options.source ?? (() => sourceIdentity(documentRepositoryRoot));
  const before = await source();
  const verification = controlled
    ? null
    : await assertDocumentVerification(options.verification ?? "", before);
  const targeted = options.targeted;
  if (
    targeted &&
    (![1, 2].includes(targeted.cycle) ||
      !/^[a-f0-9]{64}$/.test(targeted.predecessor_sha256) ||
      !["smoke", "development"].includes(options.kind))
  )
    throw new Error("Invalid targeted repair cycle.");
  const trials = structuredClone(options.trials);
  const maximum = { smoke: 1, development: 24, ablation: 6, assessment: 12 }[
    options.kind
  ];
  if (
    !Array.isArray(trials) ||
    !trials.length ||
    trials.length > (targeted ? (options.kind === "smoke" ? 1 : 2) : maximum) ||
    new Set(trials.map((t) => t.trial_id)).size !== trials.length
  )
    throw new Error("Invalid bounded document trial plan.");
  // Fresh-allocation and exposure checks run under the campaign lock below,
  // preventing concurrent claims from racing the audit.
  const preparedTrials = trials.map((trial) => {
    if (!/^doc-[A-Za-z0-9-]{1,90}$/.test(trial.trial_id))
      throw new Error("Invalid document trial identity.");
    const approved = loadApprovedPacket(trial.case_id, "1.0");
    if (!approved) throw new Error("Unapproved application case.");
    return {
      trial,
      approved,
      request: {
        request_id: trial.trial_id,
        binding: createDocumentBinding(approved, trial.context, config),
      },
    };
  });
  if (
    new Set(preparedTrials.map((t) => t.request.binding.configuration_digest))
      .size !== 1
  )
    throw new Error("Comparison configuration changed.");
  if (continuation) {
    const approved =
      continuation.approved_trials?.[options.kind === "smoke" ? 0 : 1];
    if (
      targeted?.cycle !== 2 ||
      options.freshAssessment ||
      !["smoke", "development"].includes(options.kind) ||
      trials.length !== 1 ||
      !same(continuation.source, before) ||
      continuation.plan_digest !== options.studyPlanDigest ||
      !same(approved, {
        trial_id: trials[0].trial_id,
        case_id: trials[0].case_id,
        context_digest: trials[0].context.context_digest,
      })
    )
      throw new Error(
        "Continuation must bind this verified targeted stage and input.",
      );
  }
  const inspection =
    !controlled && options.kind !== "smoke"
      ? await assertDocumentSmokeInspection(
          options.smokeInspection ?? "",
          options.directory,
          before,
          preparedTrials[0].request.binding.configuration_digest,
        )
      : null;
  const ledger = await CampaignLedger.acquire(options.directory, campaign);
  const batchId = `document-${options.kind}-${randomUUID()}`;
  const directory = resolve(options.directory, batchId);
  const settlements: Array<() => Promise<void>> = [];
  const completed: string[] = [];
  let stopped: string | null = null;
  try {
    await assertFreshAssessment(options, trials);
    if (continuation)
      await ledger.authorizeGenerationContinuation(continuation);
    const prior = await ledger.summary();
    const capacity = {
      max_total_requests: trials.length * 4,
      max_generation_requests: trials.length * 2,
      max_reservation_microusd:
        trials.length * 2 * ledger.reservationCost(campaign.max_input_tokens),
    };
    if (
      prior.dispatch_blocker_ids.length ||
      prior.accounting_violation_dispatch_ids.length ||
      prior.total_provider_requests + capacity.max_total_requests >
        campaign.max_calls ||
      prior.committed_microusd + capacity.max_reservation_microusd >
        campaign.budget_microusd
    )
      throw new Error(
        "Campaign capacity or unresolved accounting blocks dispatch.",
      );
    const namespace = remaining
      ? "document-targeted-2-remaining"
      : targeted
        ? `document-targeted-${targeted.cycle}`
        : options.freshAssessment
          ? "document-assessment-followup-1"
          : "document";
    if (targeted) {
      const predecessor = await readFile(
        resolve(options.directory, "document-study-plan.json"),
      );
      if (sha(predecessor) !== targeted.predecessor_sha256)
        throw new Error("Targeted predecessor identity changed.");
      if (targeted.cycle === 2) {
        const priorCandidate = JSON.parse(
          await readFile(
            resolve(options.directory, "document-targeted-1-study-plan.json"),
            "utf8",
          ),
        );
        if (same(priorCandidate.source, before))
          throw new Error(
            "A second repair cycle requires a separately verified candidate.",
          );
      }
    }
    if (!controlled || targeted || options.freshAssessment) {
      const study = {
        study_plan_digest: options.studyPlanDigest,
        ...(targeted ? { targeted } : {}),
        ...(remaining
          ? {
              timeout_ms: config.timeoutMs,
              original_allocation_digest: continuation.plan_digest,
            }
          : {}),
        ...(continuation
          ? { generation_continuation_digest: digest(continuation) }
          : {}),
        ...(options.freshAssessment
          ? { fresh_assessment: options.freshAssessment }
          : {}),
        source: before,
        configuration_digest:
          preparedTrials[0].request.binding.configuration_digest,
      };
      const path = resolve(options.directory, `${namespace}-study-plan.json`);
      if (options.kind === "smoke") await writeExclusive(path, study);
      else if (!same(JSON.parse(await readFile(path, "utf8")), study))
        throw new Error(
          "Frozen document study changed; preserve prior results and reconcile before any new dispatch.",
        );
    }
    await writeExclusive(
      resolve(options.directory, `${namespace}-${options.kind}.claimed.json`),
      {
        batch_id: batchId,
        source: before,
        configuration_digest:
          preparedTrials[0].request.binding.configuration_digest,
        study_plan_digest: options.studyPlanDigest ?? null,
        claimed_at: new Date().toISOString(),
      },
    );
    await durableMkdir(directory);
    await writeExclusive(resolve(directory, "plan.json"), {
      schema_version: 1,
      kind: options.kind,
      execution_mode: controlled ? "controlled" : "actual_provider",
      batch_id: batchId,
      source: before,
      verification,
      inspection,
      capacity,
      study_plan_digest: options.studyPlanDigest ?? null,
      evaluation_purpose: targeted
        ? "targeted_development_regression_not_fresh_assessment"
        : options.freshAssessment
          ? "fresh_assessment_followup"
          : options.kind,
      targeted: targeted ?? null,
      fresh_assessment: options.freshAssessment ?? null,
      campaign_id: campaign.campaign_id,
      trials: preparedTrials.map(({ trial, request }) => ({
        trial_id: trial.trial_id,
        request,
        context: trial.context,
      })),
    });
    for (const { trial, approved, request } of preparedTrials) {
      if (!same(before, await source()))
        throw new Error("Candidate changed before dispatch.");
      await writeExclusive(
        resolve(directory, `${trial.trial_id}.intent.json`),
        {
          request,
          context: trial.context,
          source: before,
          case_identity_only: request.binding.case_digest,
        },
      );
      const counted = createCampaignProvider({
        ledger,
        directory,
        trialId: trial.trial_id,
        controlledProvider: options.controlledProvider,
        controlledCounter: options.controlledCounter,
        onPrepared: async (prepared, attempt) => {
          // This is the identical immutable payload used by the transport, without
          // headers/API credentials. It is private evaluation evidence, never UI.
          await writeExclusive(
            resolve(directory, `${trial.trial_id}.request-${attempt}.json`),
            {
              schema_version: 1,
              execution_mode: controlled ? "controlled" : "actual_provider",
              binding: request.binding,
              context_digest: trial.context.context_digest,
              payload_digest: prepared.payloadDigest,
              generation_payload: prepared.payload,
              counting_payload: prepared.countPayload,
            },
          );
        },
      });
      settlements.push(counted.settle);
      const result = await executeDocumentReview(
        request,
        approved,
        trial.context,
        {
          config,
          provider: counted.provider,
          ...(remaining ? { remainingSmokeId: trial.trial_id } : {}),
        },
      );
      await counted.settle();
      let after: SourceIdentity | null = null;
      try {
        after = await source();
      } catch {
        /* Preserve purchased result. */
      }
      const capture = {
        schema_version: 1,
        kind: options.kind,
        evaluation_purpose: targeted
          ? "targeted_development_regression_not_fresh_assessment"
          : options.freshAssessment
            ? "fresh_assessment_followup"
            : options.kind,
        targeted: targeted ?? null,
        fresh_assessment: options.freshAssessment ?? null,
        batch_id: batchId,
        trial_id: trial.trial_id,
        execution_mode: controlled ? "controlled" : "actual_provider",
        campaign_id: campaign.campaign_id,
        source_before: before,
        source_after: after,
        comparison_valid: same(before, after),
        request,
        context: trial.context,
        result,
        dispatch_ids: counted.dispatchIds,
        semantic_support: "not_evaluated",
        human_observations: 0,
      };
      await writeExclusive(
        resolve(directory, `${trial.trial_id}.result.json`),
        capture,
      );
      completed.push(trial.trial_id);
      const accounting = await ledger.summary();
      if (
        !capture.comparison_valid ||
        result.status !== "ready" ||
        accounting.dispatch_blocker_ids.length ||
        accounting.accounting_violation_dispatch_ids.length
      ) {
        stopped = !capture.comparison_valid
          ? "source_changed"
          : (result.error?.code ?? "accounting_requires_reconciliation");
        break;
      }
    }
    const summary = {
      schema_version: 1,
      batch_id: batchId,
      kind: options.kind,
      execution_mode: controlled ? "controlled" : "actual_provider",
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
      reason: "execution_or_persistence_failure",
      completed_trial_ids: completed,
      recovery:
        "Preserve all claims, intentions, requests and ledger observations. Do not replay an uncertain dispatch.",
    }).catch(() => {});
    throw error;
  } finally {
    await Promise.allSettled(settlements.map((settle) => settle()));
    await ledger.close();
  }
}
