import { test, expect } from "@playwright/test";
import {
  loadApprovedPacket,
  validateReviewInput,
} from "../lib/server/approved-packet";
import {
  executeLiveReview,
  executeValidatedReview,
} from "../lib/server/live-execution";
import { createLiveBinding, loadLiveConfig } from "../lib/server/live-config";
import {
  providerPayload,
  ProviderFault,
  type ReviewProvider,
} from "../lib/server/live-provider";

test("offline input does not expand public packet access or accept caller-owned policy", async () => {
  const canonical = loadApprovedPacket("quality-regression", "1.0")!;
  const packet = {
    ...canonical.packet,
    packet_id: "offline-development-boundary",
  };
  const approved = validateReviewInput(packet);
  const config = {
    ...loadLiveConfig({ NODE_ENV: "test" }),
    enabled: true,
    model: "controlled-only",
    apiKey: "never-sent",
    serviceTier: "default" as const,
    reasoningEffort: "none" as const,
  };
  const request = {
    request_version: "1.0",
    request_id: "internal-boundary",
    binding: createLiveBinding(approved, config),
  };
  let calls = 0;
  const provider: ReviewProvider = async (input) => {
    calls++;
    expect(input.approved.checks).toEqual(canonical.checks);
    expect(input.approved.policy).toEqual(canonical.policy);
    expect(input.approved.quality).toEqual(canonical.quality);
    throw new ProviderFault("provider_error");
  };
  expect((await executeLiveReview(request, { config, provider })).status).toBe(
    "failed",
  );
  expect(calls).toBe(0);
  const forged = structuredClone(approved);
  forged.checks.blocked_actions = [];
  forged.policy.version = "untrusted";
  await executeValidatedReview(request, forged, { config, provider });
  expect(calls).toBe(1);
  const payload = providerPayload({
    approved,
    config,
    signal: new AbortController().signal,
  });
  expect(payload.service_tier).toBe("default");
  expect(payload.reasoning).toEqual({ effort: "none" });
  expect(
    createLiveBinding(approved, { ...config, reasoningEffort: undefined })
      .configuration_digest,
  ).not.toBe(request.binding.configuration_digest);
  expect(JSON.stringify(payload)).not.toContain("never-sent");
});

test("offline seam rejects mutated packets and stale source bindings before a provider call", async () => {
  const approved = loadApprovedPacket("quality-regression", "1.0")!;
  const config = {
    ...loadLiveConfig({ NODE_ENV: "test" }),
    enabled: true,
    model: "controlled-only",
    apiKey: "never-sent",
  };
  const request = {
    request_version: "1.0",
    request_id: "internal-stale",
    binding: createLiveBinding(approved, config),
  };
  let calls = 0;
  const provider: ReviewProvider = async () => {
    calls++;
    throw new Error("must not dispatch");
  };
  const changed = structuredClone(approved);
  changed.packet.sources[0].spans[0].text = "Changed evidence";
  const result = await executeValidatedReview(request, changed, {
    config,
    provider,
  });
  expect(result.status !== "ready" && result.error.code).toBe(
    "binding_mismatch",
  );
  const invalid = structuredClone(approved);
  invalid.packet.metrics[0].eligible = -1;
  expect(
    (await executeValidatedReview(request, invalid, { config, provider }))
      .status,
  ).toBe("failed");
  expect(calls).toBe(0);
  expect(() =>
    validateReviewInput({
      ...approved.packet,
      evaluator_label: "must not pass",
    }),
  ).toThrow();
});
