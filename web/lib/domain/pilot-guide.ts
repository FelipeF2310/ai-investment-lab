import type { Criteria, Dataset } from "./adaptive";
import { answerModel } from "./visitor-question";
import { LIVE_MAX_OUTPUT_TOKENS } from "./live-review";
import { validateGuide } from "./live-validation";

export const guideVersion = "pilot-guide-v1";
export const roles = [
  "variant",
  "outcome",
  "eligible",
  "observed",
  "successful",
  "group",
  "date",
  "handling",
  "review",
  "correction",
  "fallback",
  "totalMinutes",
] as const;
export type GuideRole = (typeof roles)[number];
type Profile = {
  id: string;
  name: string;
  kind: string;
  missing: number;
  distinct: number;
  truncated: boolean;
};
type Numbers = {
  eligible: number;
  observed: number;
  successful: number;
  minutes: number | null;
};
export type Fact = {
  id: string;
  label: string;
  baseline: Numbers | null;
  candidate: Numbers | null;
};
export type GuideContext =
  | { kind: "setup"; records: number; columns: Profile[] }
  | {
      kind: "followup";
      question: string;
      previous: string;
      purpose: string;
      targets: Criteria;
      comparable: boolean | null;
      facts: Fact[];
      omittedPeriods: number;
    };
export type GuideRequest = {
  version: typeof guideVersion;
  request_id: string;
  evidence_sha256: string;
  consent: true;
  context: GuideContext;
};
export type GuideDraft = {
  status: "answered" | "insufficient";
  answer: string;
  citations: string[];
  suggestions: { role: GuideRole; column: string }[];
};
export type GuideResult = GuideDraft &
  Pick<GuideRequest, "version" | "request_id" | "evidence_sha256"> & {
    model: string;
    elapsed_ms: number;
    usage: {
      input_tokens: number;
      output_tokens: number;
      total_tokens: number;
    };
  };
const obj = (properties: Record<string, unknown>) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const str = (maxLength: number, minLength = 0) => ({
  type: "string",
  minLength,
  maxLength,
});
const integer = (maximum = 999999999999, minimum = 0) => ({
  type: "integer",
  minimum,
  maximum,
});
const array = (items: object, maxItems: number, minItems = 0) => ({
  type: "array",
  items,
  maxItems,
  minItems,
});
const target = { type: "number", minimum: 0, maximum: 100 };
const id = {
  ...str(10, 1),
  pattern: "^(overall|G[0-9]{1,2}|t[0-9]{1,2}|a[0-4]g[0-9]{1,2}|c[0-9]{1,2})$",
};
const col = { ...str(3, 2), pattern: "^c[0-9]{1,2}$" };
const numbers = {
  anyOf: [
    { type: "null" },
    obj({
      eligible: integer(999999999999, 1),
      observed: integer(),
      successful: integer(),
      minutes: { type: ["number", "null"], minimum: 0, maximum: 1e13 },
    }),
  ],
};
const profile = obj({
  kind: { const: "setup" },
  records: integer(250000, 1),
  columns: array(
    obj({
      id: col,
      name: str(80, 1),
      kind: { type: "string", enum: ["text", "empty", "date", "number"] },
      missing: integer(250000),
      distinct: integer(100),
      truncated: { type: "boolean" },
    }),
    24,
    2,
  ),
});
const followup = obj({
  kind: { const: "followup" },
  question: str(400, 1),
  previous: str(750),
  purpose: str(640),
  targets: obj({ floor: target, decline: target, coverage: target }),
  comparable: { type: ["boolean", "null"] },
  omittedPeriods: integer(250000),
  facts: array(
    obj({ id, label: str(96), baseline: numbers, candidate: numbers }),
    14,
    1,
  ),
});
const identity = {
  version: { const: guideVersion },
  request_id: { ...str(64, 1), pattern: "^[a-zA-Z0-9._-]+$" },
  evidence_sha256: { type: "string", pattern: "^[0-9a-f]{64}$" },
};
export const guideRequestSchema = obj({
  ...identity,
  consent: { const: true },
  context: { oneOf: [profile, followup] },
});
const draftFields = {
  status: { type: "string", enum: ["answered", "insufficient"] },
  answer: str(900),
  citations: array(id, 14),
  suggestions: array(
    obj({ role: { type: "string", enum: roles }, column: col }),
    12,
  ),
};
export const guideDraftSchema = obj(draftFields);
export const guideResultSchema = obj({
  ...identity,
  ...draftFields,
  model: { const: answerModel },
  elapsed_ms: integer(),
  usage: obj({
    input_tokens: integer(20000, 1),
    output_tokens: integer(LIVE_MAX_OUTPUT_TOKENS, 1),
    total_tokens: integer(20000 + LIVE_MAX_OUTPUT_TOKENS, 2),
  }),
});
export function profileContext(data: Dataset): GuideContext {
  return {
    kind: "setup",
    records: data.rows.length,
    columns: data.columns.slice(0, 24).map((c, i) => ({
      id: "c" + i,
      name: c.name.slice(0, 80),
      kind: c.kind,
      missing: c.missing,
      distinct: c.values.length,
      truncated: c.truncated,
    })),
  };
}
export function validContext(ctx: GuideContext) {
  if (ctx.kind === "setup")
    return ctx.columns.every(
      (c, i) => c.id === "c" + i && c.missing + c.distinct <= ctx.records,
    );
  // Each breakdown is a disjoint subset of overall. Different dimensions
  // overlap, so compare successes, failures and missing counts per family.
  const sums = new Map<string, number[]>();
  return (
    !!ctx.question.trim() &&
    ctx.facts[0].id === "overall" &&
    !!ctx.facts[0].baseline &&
    !!ctx.facts[0].candidate &&
    new Set(ctx.facts.map((f) => f.id)).size === ctx.facts.length &&
    ctx.facts.every(
      (f) =>
        !f.id.startsWith("c") &&
        !!(f.baseline || f.candidate) &&
        (["baseline", "candidate"] as const).every((a) => {
          const m = f[a],
            all = ctx.facts[0][a]!;
          if (!m) return true;
          const key = a + f.id.replace(/\d+$/, "");
          const total = sums.get(key) ?? [0, 0, 0];
          sums.set(key, total);
          const counts = (n: Numbers) => [
            n.successful,
            n.observed - n.successful,
            n.eligible - n.observed,
          ];
          const upper = counts(all);
          return counts(m).every(
            (n, i) => n >= 0 && (total[i] += n) <= upper[i],
          );
        }),
    )
  );
}
export function validGuideAnswer(d: GuideDraft, ctx: GuideContext) {
  if (d.status === "insufficient")
    return d.answer === "" && !d.citations.length && !d.suggestions.length;
  const ids = new Set(
    (ctx.kind === "setup" ? ctx.columns : ctx.facts).map((f) => f.id),
  );
  const cited = new Set(d.citations);
  if (
    !d.answer.trim() ||
    !cited.size ||
    cited.size !== d.citations.length ||
    d.citations.some((c) => !ids.has(c)) ||
    (d.answer.match(/\b(?:G|t|a\d+g|c)\d+\b/gi) ?? []).some(
      (ref) => !cited.has(ref),
    )
  )
    return false;
  if (ctx.kind === "followup") return !d.suggestions.length;
  const has = (...roles: GuideRole[]) =>
    d.suggestions.some((s) => roles.includes(s.role));
  if (
    (has("outcome") && has("eligible", "observed", "successful")) ||
    (has("totalMinutes") && has("handling", "review", "correction", "fallback"))
  )
    return false;
  return (
    d.suggestions.every((s) => cited.has(s.column)) &&
    new Set(d.suggestions.map((s) => s.column)).size === d.suggestions.length &&
    new Set(d.suggestions.map((s) => s.role)).size === d.suggestions.length
  );
}
export async function guideDigest(context: GuideContext) {
  const bytes = new TextEncoder().encode(
    JSON.stringify([guideVersion, answerModel, context]),
  );
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    (n) => n.toString(16).padStart(2, "0"),
  ).join("");
}
export async function guideRequest(
  context: GuideContext,
): Promise<GuideRequest> {
  const request: GuideRequest = {
    version: guideVersion,
    consent: true,
    request_id: crypto.randomUUID(),
    evidence_sha256: await guideDigest(context),
    context,
  };
  if (new TextEncoder().encode(JSON.stringify(request)).length > 8192)
    throw Error("size");
  return request;
}
export function readGuideAnswer(value: unknown, req: GuideRequest) {
  if (!validateGuide(value, guideResultSchema)) throw Error("shape");
  const d = value as GuideResult;
  if (
    d.request_id !== req.request_id ||
    d.evidence_sha256 !== req.evidence_sha256 ||
    !validGuideAnswer(d, req.context) ||
    d.usage.input_tokens + d.usage.output_tokens !== d.usage.total_tokens
  )
    throw Error("binding");
  return d;
}
