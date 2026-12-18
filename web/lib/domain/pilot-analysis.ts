import policy from "../../../config/demo-policy-v1.json" with { type: "json" };
import { summarizeQuality } from "../../../core/calculations.mjs";
import { assessMeasurements } from "../../../core/policy.mjs";
import type { AdaptiveReview, Criteria } from "./adaptive";
import type { PilotStudy } from "./pilot-contract";
import { answerModel } from "./visitor-question";
import { validatePilot } from "./live-validation";
import { LIVE_MAX_OUTPUT_TOKENS } from "./live-review";

// Version the question, projection and response together. This digest deliberately
// excludes the private study identity (which also covers local free text).
export const pilotVersion = "pilot-quality-v1";
export const adaptiveVersion = "mapped-quality-v1";
type Counts = {
  variant: "baseline" | "candidate";
  slice: string;
  eligible: number;
  observed: number;
  successful: number;
};
export type PilotEvidence = {
  comparable: boolean | null;
  rows: Counts[];
  targets?: Criteria;
};
export type PilotRequest = {
  request_id: string;
  version: typeof pilotVersion | typeof adaptiveVersion;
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
const templateSchema = object({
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
// Only numbered aliases can cross the boundary. Numeric targets are the
// reviewer's comparison preferences, never a replacement server policy.
const aliases = Array.from({ length: 30 }, (_, i) => "G" + (i + 1));
const target = { type: "number", minimum: 0, maximum: 100 };
const mappedSchema = object({
  ...identity,
  version: { const: adaptiveVersion },
  consent: { const: true },
  evidence: object({
    comparable: { type: ["boolean", "null"] },
    targets: object({ floor: target, decline: target, coverage: target }),
    rows: {
      type: "array",
      minItems: 2,
      maxItems: 60,
      items: object({
        variant: { enum: ["baseline", "candidate"] },
        slice: { enum: aliases },
        eligible: { ...count, minimum: 1 },
        observed: count,
        successful: count,
      }),
    },
  }),
});
export const pilotRequestSchema = { oneOf: [templateSchema, mappedSchema] };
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
const mappedFields = {
  ...draftFields,
  citations: {
    type: "array",
    minItems: 2,
    maxItems: 60,
    items: {
      type: "string",
      enum: aliases.flatMap((a) => ["baseline-" + a, "candidate-" + a]),
    },
  },
};
export const mappedDraftSchema = object(mappedFields);
const tokens = { type: "integer", minimum: 1 };
const execution = {
  model: { const: answerModel },
  elapsed_ms: { type: "integer", minimum: 0 },
  usage: object({
    input_tokens: { ...tokens, maximum: 20000 },
    output_tokens: { ...tokens, maximum: LIVE_MAX_OUTPUT_TOKENS },
    total_tokens: tokens,
  }),
};
export const pilotResultSchema = {
  oneOf: [
    object({ ...identity, ...draftFields, ...execution }),
    object({
      ...identity,
      version: { const: adaptiveVersion },
      ...mappedFields,
      ...execution,
    }),
  ],
};

const rowId = (row: Counts) => row.variant + "-" + row.slice;
const countsOnly = ({
  variant,
  slice,
  eligible,
  observed,
  successful,
}: Counts): Counts => ({ variant, slice, eligible, observed, successful });
export function pilotEvidence(
  study: Pick<PilotStudy, "initiative" | "csv"> | AdaptiveReview,
): PilotEvidence {
  if ("data" in study)
    return {
      comparable: study.initiative.comparable,
      targets: {
        floor: study.criteria.floor,
        decline: study.criteria.decline,
        coverage: study.criteria.coverage,
      },
      rows: study.primary.groups.flatMap((g, i) =>
        (["baseline", "candidate"] as const).flatMap((variant) => {
          const m = g[variant];
          return m
            ? [
                {
                  variant,
                  slice: aliases[i],
                  eligible: m.eligible,
                  observed: m.observed,
                  successful: m.successful,
                },
              ]
            : [];
        }),
      ),
    };
  return {
    comparable: study.initiative.comparable,
    rows: study.csv.rows.map(({ metric }) => countsOnly(metric)),
  };
}
export function validPilotEvidence({ rows, targets }: PilotEvidence) {
  const keys = new Set(rows.map(rowId));
  return (
    keys.size === rows.length &&
    (targets
      ? Object.values(targets).every((v) => Number(v.toFixed(2)) === v) &&
        (["baseline", "candidate"] as const).every((v) => {
          const total = rows
            .filter((r) => r.variant === v)
            .reduce((n, row) => n + row.eligible, 0);
          return total > 0 && total <= count.maximum;
        }) &&
        aliases
          .slice(0, new Set(rows.map((r) => r.slice)).size)
          .every((a) => rows.some((r) => r.slice === a))
      : rows.length === ids.length && ids.every((id) => keys.has(id))) &&
    rows.every(
      (row) => row.successful <= row.observed && row.observed <= row.eligible,
    )
  );
}
export async function pilotDigest(evidence: PilotEvidence) {
  const canonical = JSON.stringify({
    version: evidence.targets ? adaptiveVersion : pilotVersion,
    policy: evidence.targets
      ? {
          floor: evidence.targets.floor,
          decline: evidence.targets.decline,
          coverage: evidence.targets.coverage,
        }
      : policy,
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
    ...(preview.targets ? { targets: preview.targets } : {}),
    comparable: preview.comparable,
    rows: preview.rows.map(countsOnly),
  };
  return {
    request_id: crypto.randomUUID(),
    version: evidence.targets ? adaptiveVersion : pilotVersion,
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
  if (evidence.targets) {
    const quality = summarizeQuality(metrics);
    return {
      reviewer_targets_percent: evidence.targets,
      comparable: evidence.comparable,
      quality,
    };
  }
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
    draft.citations.length === evidence.rows.length &&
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
    result.version !== (evidence.targets ? adaptiveVersion : pilotVersion) ||
    result.evidence_sha256 !== digest ||
    result.usage.input_tokens + result.usage.output_tokens !==
      result.usage.total_tokens ||
    !validPilotDraft(result, evidence)
  )
    throw Error("Unbound analysis");
  return result;
}
