import { test, expect } from "@playwright/test";
import packet from "../../data/demo/quality-regression.json" with { type: "json" };
import authored from "../../data/example-reviews/quality-regression.json" with { type: "json" };
import policy from "../../config/demo-policy-v1.json" with { type: "json" };
import {
  computeQuality,
  computeHumanWork,
  runPolicyChecks,
} from "../lib/domain";
import { parseLiveResult } from "../lib/domain/live-response";
import type {
  LiveBinding,
  LiveRequest,
  LiveResult,
} from "../lib/domain/live-review";
import type { ReviewWorkspace } from "../lib/domain/workspace";

// Controlled contract examples only; no provider is invoked and these are not model evidence.
const binding: LiveBinding = {
  packet_id: packet.packet_id,
  packet_version: packet.packet_version,
  evidence_digest: "a".repeat(64),
  policy_id: policy.policy_id,
  policy_version: policy.version,
  prompt_version: "controlled-prompt",
  configuration_digest: "b".repeat(64),
};
const request: LiveRequest = {
  request_version: "1.0",
  request_id: "controlled-request",
  binding,
};
const workspace: ReviewWorkspace = {
  packet,
  review: {
    ...authored,
    provenance: { ...authored.provenance, mode: "scripted_example" },
  },
  contentDigest: "authored-content",
  liveBinding: binding,
  validation: {
    schema: "valid",
    references: "resolved",
    semanticSupport: "not_evaluated",
  },
  quality: computeQuality(packet),
  work: computeHumanWork(packet),
  checks: runPolicyChecks(packet, policy),
  policy: {
    id: policy.policy_id,
    version: policy.version,
    minimumQuality: policy.minimum_candidate_quality_rate,
    maximumDecline: policy.maximum_subgroup_decline_pp,
  },
};
function controlledResult(): Extract<LiveResult, { status: "ready" }> {
  const review = {
    ...structuredClone(authored),
    provenance: {
      mode: "live_model" as const,
      model_id: "controlled-model",
      run_id: "controlled-run",
      prompt_version: binding.prompt_version,
    },
  };
  return {
    request_version: "1.0",
    request_id: request.request_id,
    status: "ready",
    review,
    content_digest: "c".repeat(64),
    run: {
      run_id: review.provenance.run_id,
      request_id: request.request_id,
      binding: structuredClone(binding),
      status: "ready",
      provider: "openai",
      requested_model: "controlled-model",
      started_at: "2026-12-02T00:00:00.000Z",
      ended_at: "2026-12-02T00:00:01.000Z",
      elapsed_ms: 1000,
      max_calls: 2,
      timeout_ms: 30000,
      max_output_tokens: 4000,
      attempts: [
        {
          kind: "initial",
          raw_output: JSON.stringify(review),
          review,
          checks: {
            schema: "valid",
            references: "resolved",
            policy: "compliant",
            semantic_support: "not_evaluated",
            errors: [],
          },
          provider_response_id: "controlled-response",
          model_id: "controlled-model",
          usage: { input_tokens: 10, output_tokens: 20, total_tokens: 30 },
          elapsed_ms: 1000,
          error_code: null,
        },
      ],
    },
  };
}
test("live API contract accepts controlled ready and explicit no-provider failure responses", () => {
  expect(parseLiveResult(controlledResult(), request, workspace).status).toBe(
    "ready",
  );
  const failure: LiveResult = {
    request_version: "1.0",
    request_id: request.request_id,
    status: "failed",
    run: null,
    error: {
      code: "not_configured",
      message: "Live review is not configured.",
      retryable: false,
    },
  };
  expect(parseLiveResult(failure, request, workspace)).toEqual(failure);
});
test("live API contract rejects stale request and every stale binding dimension", () => {
  const wrongRequest = controlledResult();
  wrongRequest.request_id = "superseded";
  expect(() => parseLiveResult(wrongRequest, request, workspace)).toThrow();
  for (const key of Object.keys(binding) as (keyof LiveBinding)[]) {
    const stale = controlledResult();
    stale.run.binding[key] += "-changed";
    expect(() => parseLiveResult(stale, request, workspace), key).toThrow();
  }
  expect(() =>
    parseLiveResult(controlledResult(), request, {
      ...workspace,
      liveBinding: { ...binding, configuration_digest: "changed" },
    }),
  ).toThrow();
});
test("live API contract cannot promote malformed, nonfinal, spoofed or policy-conflicting output", () => {
  const mutations: ((value: ReturnType<typeof controlledResult>) => void)[] = [
    (v) => {
      v.run.attempts = [];
    },
    (v) => {
      v.run.status = "unresolved";
    },
    (v) => {
      v.review.provenance.mode = "scripted_example";
    },
    (v) => {
      v.review.provenance.run_id = "forged-run";
    },
    (v) => {
      v.review.provenance.model_id = "forged-model";
    },
    (v) => {
      v.review.proposed_action = "expand";
    },
    (v) => {
      v.review.findings[0].supports = [
        { source_id: "missing", span_id: "missing" },
      ];
    },
    (v) => {
      v.run.attempts[0].checks.policy = "conflict";
    },
    (v) => {
      v.run.attempts[0].kind = "correction";
    },
    (v) => {
      v.run.attempts[0].error_code = "timeout";
    },
  ];
  for (const change of mutations) {
    const value = controlledResult();
    change(value);
    expect(() => parseLiveResult(value, request, workspace)).toThrow();
  }
  expect(() =>
    parseLiveResult(
      { ...controlledResult(), untrusted: true },
      request,
      workspace,
    ),
  ).toThrow();
});
