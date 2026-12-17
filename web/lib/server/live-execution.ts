import { randomUUID } from "node:crypto";
import Ajv2020 from "ajv/dist/2020.js";
import { validateReview, type Review } from "../domain";
import {
  LIVE_REQUEST_VERSION,
  liveRequestSchema,
  sameLiveBinding,
  type LiveRequest,
  type LiveResult,
  type LiveRun,
  type LiveErrorCode,
  type LiveError,
  type LiveChecks,
  type CheckIssue,
  type LiveAttempt,
} from "../domain/live-review";
import {
  digest,
  loadApprovedPacket,
  validateReviewInput,
  type ApprovedPacket,
} from "./approved-packet";
import {
  createLiveBinding,
  loadLiveConfig,
  isConfigured,
  type LiveConfig,
} from "./live-config";
import {
  openAIProvider,
  VisitorLimit,
  modelDraftSchema,
  ProviderFault,
  unknownUsage,
  type ReviewProvider,
  type ProviderOutput,
} from "./live-provider";
import { validateSchemaBoundary } from "./schema-boundary";

const ajv = new Ajv2020({
  strict: true,
  allErrors: true,
  coerceTypes: false,
  removeAdditional: false,
  useDefaults: false,
});
const requestValidator = ajv.compile(liveRequestSchema);
const draftValidator = ajv.compile(modelDraftSchema);
const messages: Record<LiveErrorCode, string> = {
  invalid_request:
    "The review request is invalid. Reload the approved packet and try again.",
  binding_mismatch:
    "The evidence or review configuration changed. Reload before requesting a new review.",
  not_configured:
    "Live review is not configured or enabled on this server. Your work is preserved; authored mode remains available.",
  provider_error:
    "The model provider could not complete this review. Your work is preserved; you can retry.",
  refused:
    "The model provider declined this review. No live recommendation was accepted.",
  incomplete:
    "The model response was incomplete. No live recommendation was accepted.",
  timeout:
    "The review reached its total time limit. Your work is preserved; you can retry.",
  cancelled: "The review was cancelled. No new recommendation was accepted.",
  invalid_output:
    "The review still failed structural, source or policy checks after one correction. Inspect the run checks and gather further evidence.",
  internal_error: "The review could not be completed. Your work is preserved.",
};
export const liveError = (code: LiveErrorCode): LiveError => ({
  code,
  message: messages[code],
  retryable: [
    "provider_error",
    "incomplete",
    "timeout",
    "cancelled",
    "internal_error",
  ].includes(code),
});
export function failureResult(
  requestId: string,
  code: LiveErrorCode,
  run: LiveRun | null = null,
): LiveResult {
  return {
    request_version: LIVE_REQUEST_VERSION,
    request_id: requestId,
    status: code === "invalid_output" ? "unresolved" : "failed",
    error: liveError(code),
    run,
  };
}
const emptyChecks = (): LiveChecks => ({
  schema: "not_checked",
  references: "not_checked",
  policy: "not_checked",
  semantic_support: "not_evaluated",
  errors: [],
});
const issues = (
  errors: {
    path?: string;
    instancePath?: string;
    code?: string;
    keyword?: string;
    message?: string;
  }[],
): CheckIssue[] =>
  errors.slice(0, 40).map((error) => ({
    path: (error.path ?? error.instancePath ?? "$ ").slice(0, 300),
    code: error.code ?? error.keyword ?? "invalid",
    message: (error.message ?? "Invalid output.").slice(0, 500),
  }));

export function validateDraft(
  raw: string,
  approved: ApprovedPacket,
  provenance: Review["provenance"],
): { review: Review | null; checks: LiveChecks } {
  const checks = emptyChecks();
  let draft: unknown;
  try {
    draft = JSON.parse(raw);
  } catch {
    checks.schema = "invalid";
    checks.errors = [
      {
        path: "$",
        code: "invalid_json",
        message: "Return one complete JSON draft object.",
      },
    ];
    return { review: null, checks };
  }
  if (!draftValidator(draft)) {
    checks.schema = "invalid";
    checks.errors = issues(draftValidator.errors ?? []);
    return { review: null, checks };
  }
  const review = {
    ...(draft as Omit<
      Review,
      "schema_version" | "packet_id" | "packet_version" | "provenance"
    >),
    schema_version: "1.0",
    packet_id: approved.packet.packet_id,
    packet_version: approved.packet.packet_version,
    provenance,
  } as Review;
  const schema = validateSchemaBoundary(approved.packet, review);
  checks.schema = schema.valid ? "valid" : "invalid";
  if (!schema.valid) {
    checks.errors = issues([...schema.packetErrors, ...schema.reviewErrors]);
    return { review: null, checks };
  }
  const validation = validateReview(review, approved.packet);
  checks.references = validation.valid ? "resolved" : "invalid";
  const policyErrors: CheckIssue[] = approved.checks.blocked_actions.includes(
    review.proposed_action,
  )
    ? [
        {
          path: "$.proposed_action",
          code: "blocked_action",
          message:
            "The proposed action conflicts with a failed or unresolved demonstration gate.",
        },
      ]
    : [];
  checks.policy = policyErrors.length ? "conflict" : "compliant";
  checks.errors = issues([...validation.errors, ...policyErrors]);
  return { review, checks };
}

// Race even a non-cooperating adapter against cancellation; late completions cannot mutate a run.
export async function withAbort<T>(
  signal: AbortSignal,
  operation: () => Promise<T>,
): Promise<T> {
  if (signal.aborted) throw new ProviderFault("cancelled");
  let listener: () => void = () => {};
  const aborted = new Promise<never>((_, reject) => {
    listener = () => reject(new ProviderFault("cancelled"));
    signal.addEventListener("abort", listener, { once: true });
  });
  try {
    return await Promise.race([
      aborted,
      Promise.resolve().then(() => {
        if (signal.aborted) throw new ProviderFault("cancelled");
        return operation();
      }),
    ]);
  } finally {
    signal.removeEventListener("abort", listener);
  }
}
export type ExecutionOptions = {
  config?: LiveConfig;
  provider?: ReviewProvider;
  signal?: AbortSignal;
  deadlineAt?: number;
};
export async function executeLiveReview(
  value: unknown,
  options: ExecutionOptions = {},
): Promise<LiveResult> {
  const requestId =
    value &&
    typeof value === "object" &&
    "request_id" in value &&
    typeof value.request_id === "string" &&
    /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value.request_id)
      ? value.request_id
      : "invalid-request";
  if (!requestValidator(value))
    return failureResult(requestId, "invalid_request");
  const request = value as LiveRequest;
  let approved: ApprovedPacket | null;
  let config: LiveConfig;
  try {
    approved = loadApprovedPacket(
      request.binding.packet_id,
      request.binding.packet_version,
    );
    if (!approved) return failureResult(requestId, "invalid_request");
    config = options.config ?? loadLiveConfig();
  } catch {
    return failureResult(requestId, "internal_error");
  }
  return executeValidatedReview(value, approved, { ...options, config });
}

// Internal only: never exposed by /api/review. Rebuild policy/calculations even
// for a caller-provided object; no caller can promote trusted checks.
export async function executeValidatedReview(
  value: unknown,
  input: ApprovedPacket,
  options: ExecutionOptions = {},
): Promise<LiveResult> {
  if (!requestValidator(value))
    return failureResult("invalid-request", "invalid_request");
  const request = value as LiveRequest;
  const requestId = request.request_id;
  let approved: ApprovedPacket;
  try {
    approved = validateReviewInput(input.packet);
  } catch {
    return failureResult(requestId, "invalid_request");
  }
  const config = options.config ?? loadLiveConfig();
  const binding = createLiveBinding(approved, config);
  if (!sameLiveBinding(request.binding, binding))
    return failureResult(requestId, "binding_mismatch");
  if (!isConfigured(config)) return failureResult(requestId, "not_configured");
  if (options.signal?.aborted) return failureResult(requestId, "cancelled");
  const started = Date.now();
  const effectiveDeadline = Math.min(
    started + config.timeoutMs,
    options.deadlineAt ?? Infinity,
  );
  if (started >= effectiveDeadline) return failureResult(requestId, "timeout");
  const run: LiveRun = {
    run_id: randomUUID(),
    request_id: requestId,
    binding,
    status: "failed",
    provider: "openai",
    requested_model: config.model,
    started_at: new Date(started).toISOString(),
    ended_at: new Date(started).toISOString(),
    elapsed_ms: 0,
    max_calls: 2,
    timeout_ms: config.timeoutMs,
    max_output_tokens: config.maxOutputTokens,
    attempts: [],
  };
  const controller = new AbortController();
  let timedOut = false;
  const timeRemaining = Math.max(0, effectiveDeadline - Date.now());
  const deadline = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeRemaining);
  const cancel = () => controller.abort();
  options.signal?.addEventListener("abort", cancel, { once: true });
  const finish = (status: LiveRun["status"]) => {
    run.status = status;
    run.elapsed_ms = Date.now() - started;
    run.ended_at = new Date().toISOString();
  };
  const termination = (): "timeout" | "cancelled" | null =>
    timedOut || Date.now() >= effectiveDeadline
      ? "timeout"
      : controller.signal.aborted
        ? "cancelled"
        : null;
  const provider = options.provider ?? openAIProvider();
  try {
    for (let call = 0; call < 2; call++) {
      const terminated = termination();
      if (terminated) {
        finish("failed");
        return failureResult(requestId, terminated, run);
      }
      const attemptStart = Date.now();
      const attempt: LiveAttempt = {
        kind: call === 0 ? "initial" : "correction",
        raw_output: null,
        review: null,
        checks: emptyChecks(),
        provider_response_id: null,
        model_id: null,
        usage: unknownUsage(),
        elapsed_ms: 0,
        error_code: null,
      };
      run.attempts.push(attempt);
      let output: ProviderOutput;
      try {
        output = await withAbort(controller.signal, () =>
          provider({
            requestId,
            approved: approved!,
            config,
            signal: controller.signal,
            ...(call
              ? {
                  correction: {
                    original_output: run.attempts[0].raw_output!,
                    errors: run.attempts[0].checks.errors,
                  },
                }
              : {}),
          }),
        );
      } catch (error) {
        const code =
          termination() ??
          (error instanceof ProviderFault ? error.code : "provider_error");
        attempt.error_code = code;
        attempt.elapsed_ms = Date.now() - attemptStart;
        if (error instanceof ProviderFault && error.observation) {
          attempt.raw_output = error.observation.raw ?? null;
          attempt.model_id = error.observation.model ?? null;
          attempt.provider_response_id = error.observation.responseId ?? null;
          attempt.usage = error.observation.usage ?? unknownUsage();
        }
        finish("failed");
        const failure = failureResult(requestId, code, run);
        if (
          error instanceof VisitorLimit &&
          error.code === code &&
          failure.status === "failed"
        ) {
          failure.error.message = {
            cooldown:
              "Please wait one minute between public reviews. You can continue with the authored example.",
            exhausted:
              "The public review allowance has been used. Choose Authored example to continue.",
            pending:
              "Another review is pending or its usage is unknown. Try later or choose Authored example.",
          }[error.reason];
        }
        return failure;
      }
      attempt.elapsed_ms = Date.now() - attemptStart;
      attempt.raw_output = output.raw;
      attempt.model_id = output.model;
      attempt.provider_response_id = output.responseId;
      attempt.usage = output.usage;
      const completedLate = termination();
      if (completedLate) {
        attempt.error_code = completedLate;
        finish("failed");
        return failureResult(requestId, completedLate, run);
      }
      const checked = validateDraft(output.raw, approved, {
        mode: "live_model",
        model_id: output.model,
        prompt_version: binding.prompt_version,
        run_id: run.run_id,
      });
      attempt.review = checked.review;
      attempt.checks = checked.checks;
      const validatedLate = termination();
      if (validatedLate) {
        attempt.error_code = validatedLate;
        finish("failed");
        return failureResult(requestId, validatedLate, run);
      }
      if (checked.review && checked.checks.errors.length === 0) {
        finish("ready");
        return {
          request_version: LIVE_REQUEST_VERSION,
          request_id: requestId,
          status: "ready",
          review: checked.review,
          content_digest: digest({ binding, review: checked.review, run }),
          run,
        };
      }
      attempt.error_code = "invalid_output";
    }
    finish("unresolved");
    return failureResult(requestId, "invalid_output", run);
  } finally {
    clearTimeout(deadline);
    options.signal?.removeEventListener("abort", cancel);
    controller.abort();
  }
}
