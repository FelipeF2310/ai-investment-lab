import Ajv2020, { type ValidateFunction } from "ajv/dist/2020.js";
import reviewSchema from "../../../contracts/review.schema.json" with { type: "json" };
import { validateReview } from "./index";
import {
  LIVE_MAX_OUTPUT_TOKENS,
  LIVE_TIMEOUT_MS,
  liveRequestSchema,
  sameLiveBinding,
  type LiveRequest,
  type LiveResult,
} from "./live-review";
import type { ReviewWorkspace } from "./workspace";

const text = { type: "string", minLength: 1 };
const nullableText = { type: ["string", "null"] };
const elapsed = { type: "number", minimum: 0 };
const tokenCount = { type: ["integer", "null"], minimum: 0 };
const errorCode = {
  enum: [
    "invalid_request",
    "binding_mismatch",
    "not_configured",
    "provider_error",
    "refused",
    "incomplete",
    "timeout",
    "cancelled",
    "invalid_output",
    "internal_error",
  ],
};
const object = (properties: Record<string, unknown>) => ({
  type: "object",
  additionalProperties: false,
  required: Object.keys(properties),
  properties,
});
const checks = object({
  schema: { enum: ["valid", "invalid", "not_checked"] },
  references: { enum: ["resolved", "invalid", "not_checked"] },
  policy: { enum: ["compliant", "conflict", "not_checked"] },
  semantic_support: { const: "not_evaluated" },
  errors: {
    type: "array",
    items: object({ path: { type: "string" }, code: text, message: text }),
  },
});
const run = object({
  run_id: text,
  request_id: text,
  binding: liveRequestSchema.properties.binding,
  status: { enum: ["ready", "unresolved", "failed"] },
  provider: { const: "openai" },
  requested_model: text,
  started_at: text,
  ended_at: text,
  elapsed_ms: elapsed,
  max_calls: { const: 2 },
  timeout_ms: { const: LIVE_TIMEOUT_MS },
  max_output_tokens: { const: LIVE_MAX_OUTPUT_TOKENS },
  attempts: {
    type: "array",
    maxItems: 2,
    items: object({
      kind: { enum: ["initial", "correction"] },
      raw_output: { type: ["string", "null"], maxLength: 128_000 },
      review: { anyOf: [{ $ref: "#/$defs/review" }, { type: "null" }] },
      checks,
      provider_response_id: nullableText,
      model_id: nullableText,
      usage: object({
        input_tokens: tokenCount,
        output_tokens: tokenCount,
        total_tokens: tokenCount,
      }),
      elapsed_ms: elapsed,
      error_code: { anyOf: [errorCode, { type: "null" }] },
    }),
  },
});
const { $id: _id, $schema: _schema, ...reviewDefinition } = reviewSchema;
const common = { request_version: { const: "1.0" }, request_id: text };
export const liveResultSchema = {
  $defs: { review: reviewDefinition },
  oneOf: [
    object({
      ...common,
      status: { const: "ready" },
      review: { $ref: "#/$defs/review" },
      content_digest: { type: "string", pattern: "^[a-f0-9]{64}$" },
      run,
    }),
    object({
      ...common,
      status: { enum: ["unresolved", "failed"] },
      error: object({
        code: errorCode,
        message: text,
        retryable: { type: "boolean" },
      }),
      run: { anyOf: [run, { type: "null" }] },
    }),
  ],
};
// The public static entry never accepts live results. Its CSP disallows
// runtime code generation, so compile only at a real validation boundary.
let validate: ValidateFunction | undefined;

/** Validate the API boundary before any result becomes current. Local storage never calls this to establish a run. */
export function parseLiveResult(
  value: unknown,
  request: LiveRequest,
  workspace: ReviewWorkspace,
): LiveResult {
  const reject = (): never => {
    throw new Error(
      "The review response did not match the current request, evidence, or execution contract. Your work is preserved.",
    );
  };
  validate ??= new Ajv2020({ strict: true, allErrors: true }).compile(
    liveResultSchema,
  );
  if (!validate(value)) return reject();
  const result = value as LiveResult;
  if (
    result.request_id !== request.request_id ||
    !workspace.liveBinding ||
    !sameLiveBinding(request.binding, workspace.liveBinding)
  )
    return reject();
  const execution = result.run;
  if (execution) {
    if (
      execution.request_id !== request.request_id ||
      execution.status !== result.status ||
      !sameLiveBinding(execution.binding, request.binding) ||
      !Number.isFinite(Date.parse(execution.started_at)) ||
      !Number.isFinite(Date.parse(execution.ended_at)) ||
      Date.parse(execution.ended_at) < Date.parse(execution.started_at)
    )
      return reject();
    for (const [index, attempt] of execution.attempts.entries()) {
      if (attempt.kind !== (index === 0 ? "initial" : "correction"))
        return reject();
      if (
        attempt.review &&
        (attempt.review.packet_id !== request.binding.packet_id ||
          attempt.review.packet_version !== request.binding.packet_version ||
          attempt.review.provenance.mode !== "live_model" ||
          attempt.review.provenance.run_id !== execution.run_id ||
          attempt.review.provenance.prompt_version !==
            request.binding.prompt_version ||
          !attempt.model_id ||
          attempt.review.provenance.model_id !== attempt.model_id)
      )
        return reject();
    }
  }
  if (result.status === "ready") {
    const last = result.run.attempts.at(-1);
    if (
      !last ||
      last.error_code !== null ||
      last.raw_output === null ||
      last.checks.schema !== "valid" ||
      last.checks.references !== "resolved" ||
      last.checks.policy !== "compliant" ||
      last.checks.errors.length ||
      JSON.stringify(last.review) !== JSON.stringify(result.review) ||
      !validateReview(result.review, workspace.packet).valid ||
      workspace.checks.blocked_actions.includes(result.review.proposed_action)
    )
      return reject();
  }
  return result;
}
