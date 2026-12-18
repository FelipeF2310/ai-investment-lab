import type { Review } from "./index";

export const LIVE_REQUEST_VERSION = "1.0" as const;
export const LIVE_TIMEOUT_MS = 30_000;
export const LIVE_MAX_OUTPUT_TOKENS = 4_000;
export type LiveBinding = {
  packet_id: string;
  packet_version: string;
  evidence_digest: string;
  policy_id: string;
  policy_version: string;
  prompt_version: string;
  configuration_digest: string;
};
export type LiveRequest = {
  request_version: typeof LIVE_REQUEST_VERSION;
  request_id: string;
  binding: LiveBinding;
};
export type LiveErrorCode =
  | "invalid_request"
  | "binding_mismatch"
  | "not_configured"
  | "provider_error"
  | "refused"
  | "incomplete"
  | "timeout"
  | "cancelled"
  | "invalid_output"
  | "internal_error";
export type LiveError = {
  code: LiveErrorCode;
  message: string;
  retryable: boolean;
};
export type CheckIssue = { path: string; code: string; message: string };
export type LiveChecks = {
  schema: "valid" | "invalid" | "not_checked";
  references: "resolved" | "invalid" | "not_checked";
  policy: "compliant" | "conflict" | "not_checked";
  semantic_support: "not_evaluated";
  errors: CheckIssue[];
};
export type LiveUsage = {
  input_tokens: number | null;
  output_tokens: number | null;
  total_tokens: number | null;
};
export type LiveAttempt = {
  kind: "initial" | "correction";
  raw_output: string | null;
  review: Review | null;
  checks: LiveChecks;
  provider_response_id: string | null;
  model_id: string | null;
  usage: LiveUsage;
  elapsed_ms: number;
  error_code: LiveErrorCode | null;
};
export type LiveRun = {
  run_id: string;
  request_id: string;
  binding: LiveBinding;
  status: "ready" | "unresolved" | "failed";
  provider: "openai";
  requested_model: string;
  started_at: string;
  ended_at: string;
  elapsed_ms: number;
  max_calls: 2;
  timeout_ms: number;
  max_output_tokens: number;
  attempts: LiveAttempt[];
};
export type LiveResult = {
  request_version: typeof LIVE_REQUEST_VERSION;
  request_id: string;
} & (
  | { status: "ready"; review: Review; content_digest: string; run: LiveRun }
  | { status: "unresolved" | "failed"; error: LiveError; run: LiveRun | null }
);

export const liveRequestSchema = {
  type: "object",
  additionalProperties: false,
  required: ["request_version", "request_id", "binding"],
  properties: {
    request_version: { const: LIVE_REQUEST_VERSION },
    request_id: {
      type: "string",
      pattern: "^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$",
    },
    binding: {
      type: "object",
      additionalProperties: false,
      required: [
        "packet_id",
        "packet_version",
        "evidence_digest",
        "policy_id",
        "policy_version",
        "prompt_version",
        "configuration_digest",
      ],
      properties: Object.fromEntries(
        [
          "packet_id",
          "packet_version",
          "evidence_digest",
          "policy_id",
          "policy_version",
          "prompt_version",
          "configuration_digest",
        ].map((key) => [key, { type: "string", minLength: 1, maxLength: 128 }]),
      ),
    },
  },
} as const;

export function sameLiveBinding(
  left: LiveBinding,
  right: LiveBinding,
): boolean {
  return (
    Object.keys(
      liveRequestSchema.properties.binding.properties,
    ) as (keyof LiveBinding)[]
  ).every((key) => left[key] === right[key]);
}
