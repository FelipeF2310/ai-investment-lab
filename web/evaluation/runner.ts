import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import { sourceIdentity } from "../../scripts/verify.mjs";
import {
  DEVELOPMENT_CAPTURE_VERSION,
  DEVELOPMENT_RUNNER_VERSION,
  DEVELOPMENT_CASE_IDS,
  type ControlledScenario,
  type DevelopmentCapture,
  type DevelopmentCaseId,
} from "../lib/domain/development-evaluation";
import { liveRequestSchema, sameLiveBinding } from "../lib/domain/live-review";
import { liveResultSchema } from "../lib/domain/live-response";
import { loadApprovedPacket } from "../lib/server/approved-packet";
import { createLiveBinding, loadLiveConfig } from "../lib/server/live-config";
import { executeLiveReview } from "../lib/server/live-execution";
import {
  ProviderFault,
  unknownUsage,
  type ReviewProvider,
} from "../lib/server/live-provider";

export const CONTROLLED_SCENARIOS: readonly ControlledScenario[] = [
  "valid",
  "corrected",
  "unresolved",
  "provider_failure",
];
const MODEL = "controlled-b09-double-not-a-model";
const repositoryRoot = fileURLToPath(new URL("../../", import.meta.url));
type SourceIdentity = { head: string; dirty: boolean; patch_sha256: string };
const object = (properties: Record<string, unknown>) => ({
  type: "object",
  additionalProperties: false,
  required: Object.keys(properties),
  properties,
});
const captureSchema = {
  ...object({
    schema_version: { const: DEVELOPMENT_CAPTURE_VERSION },
    runner_version: { const: DEVELOPMENT_RUNNER_VERSION },
    execution_mode: { const: "controlled" },
    evaluation_status: { const: "mechanics_only_not_evaluated" },
    trial_id: { type: "string", pattern: "^controlled-[a-f0-9-]{36}$" },
    captured_at: { type: "string", minLength: 1 },
    case_id: { enum: DEVELOPMENT_CASE_IDS },
    scenario: { enum: CONTROLLED_SCENARIOS },
    source_revision: { type: "string", pattern: "^[a-f0-9]{40}$" },
    source_dirty: { type: "boolean" },
    source_patch_sha256: { type: "string", pattern: "^[a-f0-9]{64}$" },
    request: liveRequestSchema,
    result: { oneOf: liveResultSchema.oneOf },
    observations: object({
      provider_calls: { const: 0 },
      controlled_calls: { type: "integer", minimum: 1, maximum: 2 },
      actual_usage: { type: "null" },
      actual_cost_usd: { type: "null" },
    }),
    assessment: object({
      semantic_support: { const: "not_evaluated" },
      human_approval: { type: "null" },
      useful_completion: { type: "null" },
    }),
  }),
  $defs: liveResultSchema.$defs,
};
const validateCapture = new Ajv2020({ strict: true, allErrors: true }).compile(
  captureSchema,
);

/** This reader validates a controlled capture; it never grants live trust or scores meaning. */
export function parseDevelopmentCapture(value: unknown): DevelopmentCapture {
  if (!validateCapture(value))
    throw new Error("Invalid or unsupported controlled capture version/shape.");
  const capture = value as DevelopmentCapture;
  const { request, result } = capture;
  const run = result.run;
  if (
    !Number.isFinite(Date.parse(capture.captured_at)) ||
    request.request_id !== capture.trial_id ||
    request.binding.packet_id !== capture.case_id ||
    result.request_id !== request.request_id ||
    !run ||
    run.request_id !== request.request_id ||
    run.status !== result.status ||
    !sameLiveBinding(run.binding, request.binding) ||
    run.requested_model !== MODEL ||
    run.attempts.length !== capture.observations.controlled_calls ||
    run.attempts.some(
      (attempt, i) =>
        attempt.kind !== (i === 0 ? "initial" : "correction") ||
        (attempt.model_id !== null && attempt.model_id !== MODEL) ||
        Object.values(attempt.usage).some((count) => count !== null) ||
        (attempt.review &&
          (attempt.review.packet_id !== capture.case_id ||
            attempt.review.packet_version !== request.binding.packet_version ||
            attempt.review.provenance.run_id !== run.run_id ||
            attempt.review.provenance.model_id !== MODEL)),
    )
  ) {
    throw new Error(
      "Controlled capture identity, attempts or provenance mismatch.",
    );
  }
  const expectedCalls =
    capture.scenario === "valid" || capture.scenario === "provider_failure"
      ? 1
      : 2;
  const expectedStatus =
    capture.scenario === "provider_failure"
      ? "failed"
      : capture.scenario === "unresolved"
        ? "unresolved"
        : "ready";
  const last = run.attempts.at(-1)!;
  if (
    run.attempts.length !== expectedCalls ||
    result.status !== expectedStatus ||
    !Number.isFinite(Date.parse(run.started_at)) ||
    !Number.isFinite(Date.parse(run.ended_at)) ||
    Date.parse(run.ended_at) < Date.parse(run.started_at) ||
    (capture.scenario === "corrected" &&
      run.attempts[0].checks.schema !== "invalid") ||
    (capture.scenario === "unresolved" &&
      (run.attempts.some((attempt) => attempt.checks.schema !== "invalid") ||
        result.status === "ready" ||
        result.error.code !== "invalid_output")) ||
    (capture.scenario === "provider_failure" &&
      (last.error_code !== "provider_error" ||
        result.status === "ready" ||
        result.error.code !== "provider_error"))
  )
    throw new Error(
      "Controlled scenario does not match the observed bounded outcome.",
    );
  if (
    result.status === "ready" &&
    (JSON.stringify(result.review) !== JSON.stringify(last.review) ||
      last.raw_output === null ||
      last.error_code !== null ||
      last.checks.schema !== "valid" ||
      last.checks.references !== "resolved" ||
      last.checks.policy !== "compliant" ||
      last.checks.errors.length !== 0)
  )
    throw new Error(
      "Accepted controlled review differs from the final checked attempt.",
    );
  return capture;
}

/** No caller-supplied provider/configuration and no environment credential loading. */
export async function runControlledTrial(
  caseId: DevelopmentCaseId,
  scenario: ControlledScenario,
  source: SourceIdentity,
): Promise<DevelopmentCapture> {
  if (
    !DEVELOPMENT_CASE_IDS.includes(caseId) ||
    !CONTROLLED_SCENARIOS.includes(scenario)
  )
    throw new Error(
      "Only the selected public development demonstrations and controlled scenarios are allowed.",
    );
  const approved = loadApprovedPacket(caseId, "1.0");
  if (!approved) throw new Error("Approved development packet unavailable.");
  const config = {
    ...loadLiveConfig({ NODE_ENV: "test" }),
    enabled: true,
    model: MODEL,
    apiKey: "controlled-placeholder-never-sent",
  };
  const trialId = `controlled-${randomUUID()}`;
  const request = {
    request_version: "1.0" as const,
    request_id: trialId,
    binding: createLiveBinding(approved, config),
  };
  let calls = 0;
  const provider: ReviewProvider = async ({ approved: input }) => {
    calls++;
    if (scenario === "provider_failure")
      throw new ProviderFault("provider_error");
    const draft = {
      findings: input.packet.claims.map((claim, index) => ({
        id: `controlled-${index}`,
        claim_id: claim.id,
        status: "needs_domain_review",
        materiality: "material",
        explanation:
          "Controlled mechanics response; no semantic assessment occurred.",
        supports: [],
        contradicts: [],
        missing_evidence: ["Human source inspection remains unperformed."],
      })),
      proposed_action: "test_more",
      action_rationale:
        "Controlled output exercises the engine, not a justified investment decision.",
      next_evidence: {
        uncertainty: "Semantic support is not evaluated.",
        evidence_needed:
          "An authorized real output and human cited-claim inspection.",
        decision_change_condition:
          "Human assessment of actual evidence and scope.",
        owner_role: "Designated reviewer",
      },
      unresolved_questions: [
        "This is a controlled response, not a real model result.",
      ],
    };
    return {
      raw:
        scenario === "unresolved" || (scenario === "corrected" && calls === 1)
          ? "controlled deliberately invalid JSON"
          : JSON.stringify(draft),
      model: MODEL,
      responseId: `${trialId}-double-${calls}`,
      usage: unknownUsage(),
    };
  };
  const result = await executeLiveReview(request, { config, provider });
  return parseDevelopmentCapture({
    schema_version: DEVELOPMENT_CAPTURE_VERSION,
    runner_version: DEVELOPMENT_RUNNER_VERSION,
    execution_mode: "controlled",
    evaluation_status: "mechanics_only_not_evaluated",
    trial_id: trialId,
    captured_at: new Date().toISOString(),
    case_id: caseId,
    scenario,
    source_revision: source.head,
    source_dirty: source.dirty,
    source_patch_sha256: source.patch_sha256,
    request,
    result,
    observations: {
      provider_calls: 0,
      controlled_calls: calls,
      actual_usage: null,
      actual_cost_usd: null,
    },
    assessment: {
      semantic_support: "not_evaluated",
      human_approval: null,
      useful_completion: null,
    },
  });
}

export async function writeDevelopmentCapture(
  directory: string,
  value: DevelopmentCapture,
) {
  const capture = parseDevelopmentCapture(value);
  await mkdir(directory, { recursive: true });
  const path = resolve(directory, `${capture.trial_id}.json`);
  await writeFile(path, JSON.stringify(capture, null, 2) + "\n", {
    flag: "wx",
  });
  return path;
}
export async function readDevelopmentCapture(path: string) {
  return parseDevelopmentCapture(JSON.parse(await readFile(path, "utf8")));
}

/** Separate from the browser harness; writes only ignored local mechanics evidence. */
export async function prepareDevelopmentCaptures() {
  const before = await sourceIdentity(repositoryRoot);
  const captures: DevelopmentCapture[] = [];
  for (const id of DEVELOPMENT_CASE_IDS)
    for (const scenario of CONTROLLED_SCENARIOS)
      captures.push(await runControlledTrial(id, scenario, before));
  const after = await sourceIdentity(repositoryRoot);
  if (JSON.stringify(before) !== JSON.stringify(after))
    throw new Error(
      "Source changed during preparation; captures were not published. Retry after edits stop.",
    );
  const directory = resolve(
    repositoryRoot,
    "evaluation/runs",
    `controlled-${randomUUID()}`,
  );
  await mkdir(resolve(repositoryRoot, "evaluation/runs"), { recursive: true });
  await mkdir(directory, { recursive: false });
  const files = [];
  for (const capture of captures)
    files.push(await writeDevelopmentCapture(directory, capture));
  const summary = {
    schema_version: DEVELOPMENT_CAPTURE_VERSION,
    runner_version: DEVELOPMENT_RUNNER_VERSION,
    execution_mode: "controlled",
    evaluation_status: "mechanics_only_not_evaluated",
    source_before: before,
    source_after: after,
    cases: DEVELOPMENT_CASE_IDS,
    trials: captures.length,
    controlled_calls: captures.reduce(
      (sum, capture) => sum + capture.observations.controlled_calls,
      0,
    ),
    provider_calls: 0,
    actual_usage: null,
    actual_cost_usd: null,
    files: files.map((path) => path.slice(directory.length + 1)),
    limits:
      "No semantic scores or user results. No real provider execution. Acceptance cases remain reserved.",
  };
  await writeFile(
    resolve(directory, "summary.json"),
    JSON.stringify(summary, null, 2) + "\n",
    { flag: "wx" },
  );
  return { directory, summary };
}
