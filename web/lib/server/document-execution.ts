import { randomUUID } from "node:crypto";
import Ajv2020 from "ajv/dist/2020.js";
import reviewSchema from "../../../contracts/review.schema.json" with { type: "json" };
import type { Review } from "../domain";
import type {
  DocumentReviewBinding,
  DocumentReviewRequest,
  DocumentReviewResult,
  DocumentReviewRun,
} from "../domain/document-review";
import type {
  CheckIssue,
  LiveAttempt,
  LiveChecks,
  LiveErrorCode,
} from "../domain/live-review";
import {
  digest,
  validateReviewInput,
  type ApprovedPacket,
} from "./approved-packet";
import { isConfigured, type LiveConfig } from "./live-config";
import { liveError, withAbort } from "./live-execution";
import {
  modelDraftSchema,
  providerPayload,
  ProviderFault,
  unknownUsage,
  type ProviderOutput,
  type ReviewProvider,
} from "./live-provider";
import {
  documentDigest,
  validateDocumentCitation,
  type DocumentContext,
} from "./document-retrieval";
import {
  documentProviderContext,
  DOCUMENT_CORRECTION_INSTRUCTIONS,
  DOCUMENT_DIMENSIONS,
  DOCUMENT_PROMPT_VERSION,
} from "./document-context";

export const DOCUMENT_REVIEW_LIMITS =
  "Ready establishes JSON structure, required review dimensions and references to passages supplied in this run only. Policy compliance and semantic support have not been evaluated; a person must inspect consequential claims and make the decision. This is a document review, not a canonical-packet review.";
const bindingKeys = [
  "case_id",
  "case_digest",
  "pack_id",
  "corpus_version",
  "index_digest",
  "context_digest",
  "prompt_version",
  "configuration_digest",
] as const;
const ajv = new Ajv2020({
  strict: true,
  allErrors: true,
  coerceTypes: false,
  removeAdditional: false,
  useDefaults: false,
});
const validRequest = ajv.compile({
  type: "object",
  additionalProperties: false,
  required: ["request_id", "binding"],
  properties: {
    request_id: {
      type: "string",
      pattern: "^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$",
    },
    binding: {
      type: "object",
      additionalProperties: false,
      required: [...bindingKeys],
      properties: Object.fromEntries(
        bindingKeys.map((key) => [
          key,
          { type: "string", minLength: 1, maxLength: 160 },
        ]),
      ),
    },
  },
});
const validDraft = ajv.compile(modelDraftSchema);
const validReview = ajv.compile(reviewSchema);
const emptyChecks = (): LiveChecks => ({
  schema: "not_checked",
  references: "not_checked",
  policy: "not_checked",
  semantic_support: "not_evaluated",
  errors: [],
});
const sameBinding = (a: DocumentReviewBinding, b: DocumentReviewBinding) =>
  bindingKeys.every((key) => a[key] === b[key]);
const freeze = <T>(value: T): T => {
  if (value && typeof value === "object") {
    for (const item of Object.values(value)) freeze(item);
    Object.freeze(value);
  }
  return value;
};
const issues = (errors: typeof validDraft.errors): CheckIssue[] =>
  (errors ?? []).slice(0, 40).map((error) => ({
    path: error.instancePath || "$",
    code: error.keyword,
    message: (error.message ?? "Invalid JSON draft.").slice(0, 300),
  }));

function assertContext(context: DocumentContext): void {
  documentProviderContext(context);
  if (new Set(context.passage_ids).size !== context.passage_ids.length)
    throw new Error("Duplicate supplied passage identity.");
  for (const passage of context.passages) {
    if (
      passage.passage_id !==
        `passage-${documentDigest({ locator: passage.locator, text: passage.text })}` ||
      !validateDocumentCitation(context, {
        passage_id: passage.passage_id,
        locator: passage.locator,
      }).valid
    )
      throw new Error("Invalid supplied passage identity or locator.");
  }
}

export function createDocumentBinding(
  approved: ApprovedPacket,
  context: DocumentContext,
  config: LiveConfig,
): DocumentReviewBinding {
  assertContext(context);
  // Rebuild only the case identity. No canonical facts or gate outcomes are
  // used by document validation or sent in the document provider branch.
  const canonical = validateReviewInput(approved.packet);
  const projected = documentProviderContext(context);
  const payload = providerPayload({
    approved: canonical,
    config,
    documentContext: context,
    signal: new AbortController().signal,
  });
  const { input: ignoredInput, ...generationConfiguration } = payload;
  void ignoredInput;
  return {
    case_id: canonical.packet.packet_id,
    case_digest: canonical.evidenceDigest,
    pack_id: context.pack_id,
    corpus_version: context.corpus_version,
    index_digest: context.index_digest,
    context_digest: context.context_digest,
    prompt_version: DOCUMENT_PROMPT_VERSION,
    configuration_digest: digest({
      provider: "openai-responses-v1",
      enabled: config.enabled,
      configured: isConfigured(config),
      timeout_ms: config.timeoutMs,
      max_calls: 2,
      generation: generationConfiguration,
      correction_instructions: DOCUMENT_CORRECTION_INSTRUCTIONS,
      review_dimensions: projected.review_dimensions,
      trusted_policy: projected.trusted_policy,
    }),
  };
}

export function validateDocumentDraft(
  raw: string,
  context: DocumentContext,
  serverProvenance: Review["provenance"],
): { review: Review | null; checks: LiveChecks } {
  const checks = emptyChecks();
  assertContext(context);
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
  if (!validDraft(draft)) {
    checks.schema = "invalid";
    checks.errors = issues(validDraft.errors);
    return { review: null, checks };
  }
  const review = {
    ...(draft as Omit<
      Review,
      "schema_version" | "packet_id" | "packet_version" | "provenance"
    >),
    schema_version: "1.0" as const,
    packet_id: context.pack_id,
    packet_version: context.corpus_version,
    provenance: structuredClone(serverProvenance),
  };
  if (!validReview(review)) {
    checks.schema = "invalid";
    checks.errors = issues(validReview.errors);
    return { review: null, checks };
  }
  checks.schema = "valid";
  const expected = DOCUMENT_DIMENSIONS.map(({ id }) => id);
  if (
    review.findings.length !== expected.length ||
    new Set(review.findings.map(({ claim_id }) => claim_id)).size !==
      expected.length ||
    review.findings.some(
      ({ claim_id }) => !expected.some((id) => id === claim_id),
    )
  ) {
    checks.schema = "invalid";
    checks.errors.push({
      path: "$.findings",
      code: "review_dimensions",
      message:
        "Provide exactly one finding for each supplied review dimension.",
    });
  }
  if (
    new Set(review.findings.map(({ id }) => id)).size !== review.findings.length
  ) {
    checks.schema = "invalid";
    checks.errors.push({
      path: "$.findings",
      code: "duplicate_finding_id",
      message: "Use unique finding identifiers.",
    });
  }
  checks.references = "resolved";
  review.findings.forEach((finding, index) => {
    for (const field of ["supports", "contradicts"] as const) {
      const seen = new Set<string>();
      for (const ref of finding[field]) {
        const key = `${ref.source_id}\0${ref.span_id}`;
        if (seen.has(key)) {
          checks.references = "invalid";
          checks.errors.push({
            path: `$.findings[${index}].${field}`,
            code: "duplicate_reference",
            message: "Use each supplied reference once per evidence list.",
          });
        }
        seen.add(key);
        const passage = context.passages.find(
          (item) =>
            item.passage_id === ref.span_id &&
            item.locator.document_id === ref.source_id,
        );
        if (
          !passage ||
          !validateDocumentCitation(context, {
            passage_id: ref.span_id,
            locator: passage.locator,
          }).valid
        ) {
          checks.references = "invalid";
          checks.errors.push({
            path: `$.findings[${index}].${field}`,
            code: "reference_not_supplied",
            message:
              "Cite only an exact document_id and passage_id pair supplied in this request.",
          });
        }
      }
    }
    if (
      (finding.status === "supported" && !finding.supports.length) ||
      (finding.status === "contradicted" && !finding.contradicts.length)
    ) {
      checks.references = "invalid";
      checks.errors.push({
        path: `$.findings[${index}]`,
        code: "evidence_required",
        message:
          "A supported finding needs a supplied supporting reference; a contradicted finding needs a supplied contrary reference.",
      });
    }
  });
  checks.errors = checks.errors.slice(0, 40);
  return { review, checks };
}

export type DocumentExecutionOptions = {
  config: LiveConfig;
  // Mandatory: the campaign owner supplies a freshly counted/reserved adapter.
  // There is intentionally no default transport or uncounted paid dispatch.
  provider: ReviewProvider;
  signal?: AbortSignal;
  deadlineAt?: number;
  // Only set by the offline runner after validating the single-use amendment.
  remainingSmokeId?: string;
};

export async function executeDocumentReview(
  value: unknown,
  approved: ApprovedPacket,
  context: DocumentContext,
  options: DocumentExecutionOptions,
): Promise<DocumentReviewResult> {
  const requestId =
    value &&
    typeof value === "object" &&
    "request_id" in value &&
    typeof value.request_id === "string" &&
    /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value.request_id)
      ? value.request_id
      : "invalid-request";
  const requestValid = validRequest(value);
  const request = requestValid ? (value as DocumentReviewRequest) : null;
  let binding =
    request?.binding ??
    (Object.fromEntries(
      bindingKeys.map((key) => [key, "unavailable"]),
    ) as DocumentReviewBinding);
  let run: DocumentReviewRun | null = null;
  const failed = (code: LiveErrorCode): DocumentReviewResult => ({
    request_id: requestId,
    binding,
    status: code === "invalid_output" ? "unresolved" : "failed",
    review: null,
    checks: run?.attempts.at(-1)?.checks ?? emptyChecks(),
    run,
    error:
      code === "invalid_output"
        ? {
            code,
            message:
              "The document review still failed structural or supplied-reference checks after one correction. No policy or semantic acceptance is established.",
            retryable: false,
          }
        : liveError(code),
    content_digest: null,
    limits: DOCUMENT_REVIEW_LIMITS,
  });
  if (!request || !options?.config || typeof options.provider !== "function")
    return failed("invalid_request");
  const config = freeze(structuredClone(options.config));
  if (
    !Number.isSafeInteger(config.timeoutMs) ||
    config.timeoutMs < 1 ||
    (config.timeoutMs > 30_000 &&
      !(
        config.timeoutMs === 90_000 &&
        options.remainingSmokeId === request.request_id
      )) ||
    !Number.isSafeInteger(config.maxOutputTokens) ||
    config.maxOutputTokens < 1 ||
    config.maxOutputTokens > 4_000 ||
    (options.deadlineAt !== undefined && !Number.isFinite(options.deadlineAt))
  )
    return failed("invalid_request");
  try {
    binding = createDocumentBinding(approved, context, config);
  } catch {
    return failed("binding_mismatch");
  }
  if (!sameBinding(request.binding, binding)) return failed("binding_mismatch");
  if (!isConfigured(config)) return failed("not_configured");
  if (options.signal?.aborted) return failed("cancelled");
  const started = Date.now(),
    deadlineAt = Math.min(
      started + config.timeoutMs,
      options.deadlineAt ?? Infinity,
    );
  if (started >= deadlineAt) return failed("timeout");
  const snapshot = freeze(structuredClone(context));
  const canonical = freeze(validateReviewInput(approved.packet));
  run = {
    schema_version: "1.0",
    run_id: randomUUID(),
    request_id: requestId,
    binding,
    provider: "openai",
    requested_model: config.model,
    started_at: new Date(started).toISOString(),
    ended_at: new Date(started).toISOString(),
    elapsed_ms: 0,
    max_calls: 2,
    max_output_tokens: config.maxOutputTokens,
    timeout_ms: config.timeoutMs,
    attempts: [],
    status: "failed",
  };
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(
    () => {
      timedOut = true;
      controller.abort();
    },
    Math.max(0, deadlineAt - Date.now()),
  );
  const cancel = () => controller.abort();
  options.signal?.addEventListener("abort", cancel, { once: true });
  const terminated = (): "timeout" | "cancelled" | null =>
    timedOut || Date.now() >= deadlineAt
      ? "timeout"
      : controller.signal.aborted
        ? "cancelled"
        : null;
  const finish = (status: DocumentReviewRun["status"]) => {
    run!.status = status;
    run!.elapsed_ms = Date.now() - started;
    run!.ended_at = new Date().toISOString();
  };
  const unchanged = () => {
    try {
      return sameBinding(
        binding,
        createDocumentBinding(approved, context, options.config),
      );
    } catch {
      return false;
    }
  };
  try {
    for (let call = 0; call < 2; call++) {
      const stop = terminated();
      if (stop) {
        finish("failed");
        return failed(stop);
      }
      if (!unchanged()) {
        finish("failed");
        return failed("binding_mismatch");
      }
      const attemptStart = Date.now();
      const attempt: LiveAttempt = {
        kind: call ? "correction" : "initial",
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
          options.provider({
            approved: canonical,
            config,
            documentContext: snapshot,
            signal: controller.signal,
            ...(call
              ? {
                  correction: {
                    original_output: run!.attempts[0].raw_output!,
                    errors: structuredClone(run!.attempts[0].checks.errors),
                  },
                }
              : {}),
          }),
        );
      } catch (error) {
        const code =
          terminated() ??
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
        return failed(code);
      }
      attempt.elapsed_ms = Date.now() - attemptStart;
      attempt.raw_output = output.raw;
      attempt.model_id = output.model;
      attempt.provider_response_id = output.responseId;
      attempt.usage = structuredClone(output.usage);
      const late = terminated();
      if (late || !unchanged()) {
        const code = late ?? "binding_mismatch";
        attempt.error_code = code;
        finish("failed");
        return failed(code);
      }
      if (output.model !== config.model) {
        attempt.error_code = "provider_error";
        finish("failed");
        return failed("provider_error");
      }
      const checked = validateDocumentDraft(output.raw, snapshot, {
        mode: "live_model",
        model_id: output.model,
        prompt_version: binding.prompt_version,
        run_id: run.run_id,
      });
      attempt.review = checked.review;
      attempt.checks = checked.checks;
      const checkedLate = terminated();
      if (checkedLate || !unchanged()) {
        const code = checkedLate ?? "binding_mismatch";
        attempt.error_code = code;
        finish("failed");
        return failed(code);
      }
      if (checked.review && checked.checks.errors.length === 0) {
        finish("ready");
        return {
          request_id: requestId,
          binding,
          status: "ready",
          review: checked.review,
          checks: checked.checks,
          run,
          error: null,
          content_digest: digest({ binding, review: checked.review, run }),
          limits: DOCUMENT_REVIEW_LIMITS,
        };
      }
      attempt.error_code = "invalid_output";
    }
    finish("unresolved");
    return failed("invalid_output");
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", cancel);
    controller.abort();
  }
}
