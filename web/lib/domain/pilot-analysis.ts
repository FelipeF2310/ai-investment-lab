import policy from "../../../config/demo-policy-v1.json" with { type: "json" };
import { assessMeasurements } from "../../../core/policy.mjs";
import type { PilotStudy } from "./pilot-contract";
import { answerModel } from "./visitor-question";
import { validatePilot } from "./live-validation";
import { LIVE_MAX_OUTPUT_TOKENS } from "./live-review";

// Version the question, projection and response together. This digest deliberately
// excludes the private study identity (which also covers local free text).
export const pilotVersion = "pilot-quality-v1";
type Counts = {
  variant: "baseline" | "candidate";
  slice: "routine" | "complex";
  eligible: number;
  observed: number;
  successful: number;
};
export type PilotEvidence = { comparable: boolean | null; rows: Counts[] };
export type PilotRequest = {
  request_id: string;
  version: typeof pilotVersion;
  consent: true;
  evidence_sha256: string;
  evidence: PilotEvidence;
};
export type PilotDraft = {
  analysis: string;
  next_check: string;
  citations: string[];
};
export type PilotResult = PilotDraft &
  Pick<PilotRequest, "request_id" | "version" | "evidence_sha256"> & {
    model: string;
    elapsed_ms: number;
    usage: {
      input_tokens: number;
      output_tokens: number;
      total_tokens: number;
    };
  };

const object = (properties: Record<string, unknown>) => ({
  type: "object",
  additionalProperties: false,
  required: Object.keys(properties),
  properties,
});
const identity = {
  request_id: {
    type: "string",
    pattern: "^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$",
  },
  version: { const: pilotVersion },
  evidence_sha256: { type: "string", pattern: "^[0-9a-f]{64}$" },
};
const count = { type: "integer", minimum: 0, maximum: 999_999_999_999 };
export const pilotRequestSchema = object({
  ...identity,
  consent: { const: true },
  evidence: object({
    comparable: { type: ["boolean", "null"] },
    rows: {
      type: "array",
      minItems: 4,
      maxItems: 4,
      items: object({
        variant: { enum: ["baseline", "candidate"] },
        slice: { enum: ["routine", "complex"] },
        eligible: { ...count, minimum: 1 },
        observed: count,
        successful: count,
      }),
    },
  }),
});
const ids = [
  "baseline-routine",
  "baseline-complex",
  "candidate-routine",
  "candidate-complex",
];
const draftFields = {
  analysis: { type: "string", minLength: 1, maxLength: 900 },
  next_check: { type: "string", minLength: 1, maxLength: 360 },
  citations: {
    type: "array",
    minItems: 4,
    maxItems: 4,
    items: { type: "string", enum: ids },
  },
};
export const pilotDraftSchema = object(draftFields);
const tokens = { type: "integer", minimum: 1 };
export const pilotResultSchema = object({
  ...identity,
  ...draftFields,
  model: { const: answerModel },
  elapsed_ms: { type: "integer", minimum: 0 },
  usage: object({
    input_tokens: { ...tokens, maximum: 20000 },
    output_tokens: { ...tokens, maximum: LIVE_MAX_OUTPUT_TOKENS },
    total_tokens: tokens,
  }),
});

const rowId = (row: Counts) => row.variant + "-" + row.slice;
const countsOnly = ({
  variant,
  slice,
  eligible,
  observed,
  successful,
}: Counts): Counts => ({ variant, slice, eligible, observed, successful });
export function pilotEvidence(
  study: Pick<PilotStudy, "initiative" | "csv">,
): PilotEvidence {
  return {
    comparable: study.initiative.comparable,
    rows: study.csv.rows.map(({ metric }) => countsOnly(metric)),
  };
}
export function validPilotEvidence({ rows }: PilotEvidence) {
  const keys = new Set(rows.map(rowId));
  return (
    rows.length === ids.length &&
    ids.every((id) => keys.has(id)) &&
    rows.every(
      (row) => row.successful <= row.observed && row.observed <= row.eligible,
    )
  );
}
export async function pilotDigest(evidence: PilotEvidence) {
  const canonical = JSON.stringify({
    version: pilotVersion,
    policy,
    model: answerModel,
    comparable: evidence.comparable,
    rows: evidence.rows.map(countsOnly),
  });
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(canonical),
  );
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
export async function pilotRequest(
  preview: PilotEvidence,
): Promise<PilotRequest> {
  const evidence = {
    comparable: preview.comparable,
    rows: preview.rows.map(countsOnly),
  };
  return {
    request_id: crypto.randomUUID(),
    version: pilotVersion,
    consent: true,
    evidence_sha256: await pilotDigest(evidence),
    evidence,
  };
}

// Server rebuilds all calculations and thresholds from the validated projection.
// Unknown work is out of scope. Do not manufacture a synthetic evidence packet.
export function pilotContext(evidence: PilotEvidence) {
  const metrics = evidence.rows.map((row) => ({
    ...countsOnly(row),
    id: rowId(row),
    unresolved: row.eligible - row.observed,
    human_minutes: null,
    source_refs: [{ source_id: "pilot-counts", span_id: rowId(row) }],
  }));
  const { quality, checks } = assessMeasurements(
    metrics,
    evidence.comparable,
    false,
    policy,
  );
  return {
    comparable: evidence.comparable,
    quality,
    quality_gates: checks.gates,
    illustrative_policy: policy,
  };
}
export function validPilotDraft(draft: PilotDraft, evidence: PilotEvidence) {
  const cited = new Set(draft.citations);
  return (
    !!draft.analysis.trim() &&
    !!draft.next_check.trim() &&
    cited.size === evidence.rows.length &&
    evidence.rows.every((row) => cited.has(rowId(row)))
  );
}
export function parsePilotResult(
  value: unknown,
  request: PilotRequest,
): PilotResult {
  const result = analysisForEvidence(
    value,
    request.evidence,
    request.evidence_sha256,
  );
  if (result.request_id !== request.request_id) throw Error("Unbound request");
  return result;
}

// Also check the accepted analysis against the current study at export.
export function analysisForEvidence(
  value: unknown,
  evidence: PilotEvidence,
  digest: string,
): PilotResult {
  if (!validatePilot(value, pilotResultSchema)) throw Error("Invalid analysis");
  const result = value as PilotResult;
  if (
    result.evidence_sha256 !== digest ||
    result.usage.input_tokens + result.usage.output_tokens !==
      result.usage.total_tokens ||
    !validPilotDraft(result, evidence)
  )
    throw Error("Unbound analysis");
  return result;
}
