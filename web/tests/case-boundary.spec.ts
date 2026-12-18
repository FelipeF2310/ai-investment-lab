import { test, expect } from "@playwright/test";
import regressionReview from "../../data/example-reviews/quality-regression.json" with { type: "json" };
import supportedReview from "../../data/example-reviews/supported-pilot.json" with { type: "json" };
import missingReview from "../../data/example-reviews/missing-evidence.json" with { type: "json" };
import { APPROVED_CASES } from "../lib/domain/cases";
import { digest, loadApprovedPacket } from "../lib/server/approved-packet";
import { createLiveBinding, loadLiveConfig } from "../lib/server/live-config";
import { providerPayload } from "../lib/server/live-provider";
import { executeLiveReview } from "../lib/server/live-execution";
import { validateSchemaBoundary } from "../lib/server/schema-boundary";
import {
  affirmRationale,
  createRecord,
  initialScenario,
  restoreDraft,
} from "../lib/domain/decision";
import type { Review } from "../lib/domain";
import type { ReviewWorkspace } from "../lib/domain/workspace";

const reviews = {
  "quality-regression": regressionReview,
  "supported-pilot": supportedReview,
  "missing-evidence": missingReview,
};
const config = {
  ...loadLiveConfig({ NODE_ENV: "test" }),
  enabled: true,
  model: "controlled-only",
  apiKey: "not-a-credential",
};

for (const { id } of APPROVED_CASES) {
  test(`${id}: approved provider context contains only its full evidence and trusted calculations`, () => {
    const approved = loadApprovedPacket(id, "1.0")!;
    expect(approved.packet.packet_id).toBe(id);
    expect(validateSchemaBoundary(approved.packet, reviews[id]).valid).toBe(
      true,
    );
    const payload = providerPayload({
      approved,
      config,
      signal: new AbortController().signal,
    });
    const context = JSON.parse(payload.input[0].content[0].text);
    expect(Object.keys(context).sort()).toEqual([
      "evidence_packet",
      "trusted_calculations",
      "trusted_policy_checks",
    ]);
    expect(context.evidence_packet).toEqual(approved.packet);
    expect(context.trusted_calculations.quality).toEqual(approved.quality);
    expect(context.trusted_calculations.human_work).toEqual(approved.work);
    expect(context.trusted_policy_checks).toEqual(approved.checks);
    expect(
      context.trusted_calculations.economics.value_less_incremental_cost,
    ).toBe(6000);
    const serialized = JSON.stringify(payload);
    for (const review of Object.values(reviews)) {
      expect(serialized).not.toContain(review.action_rationale);
      expect(serialized).not.toContain(review.provenance.run_id);
    }
    expect(serialized).not.toContain("scripted_example");
    expect(serialized).not.toContain("expected.private");
    expect(serialized).not.toContain("evaluator");
    expect(payload.store).toBe(false);
  });
}

test("registry rejects unknown identities and cross-case bindings before provider execution", async () => {
  for (const id of [
    "__proto__",
    "constructor",
    "../data/demo/supported-pilot",
    "unapproved-case",
  ]) {
    expect(loadApprovedPacket(id, "1.0")).toBeNull();
  }
  for (const { id } of APPROVED_CASES) {
    expect(loadApprovedPacket(id, "old")).toBeNull();
  }
  const approved = APPROVED_CASES.map(({ id }) =>
    loadApprovedPacket(id, "1.0")!,
  );
  const bindings = approved.map((value) => createLiveBinding(value, config));
  expect(new Set(bindings.map((value) => value.evidence_digest)).size).toBe(3);
  expect(
    new Set(bindings.map((value) => value.configuration_digest)).size,
  ).toBe(1);
  let calls = 0;
  const result = await executeLiveReview(
    {
      request_version: "1.0",
      request_id: "cross-case-boundary",
      binding: { ...bindings[0], packet_id: "supported-pilot" },
    },
    {
      config,
      provider: async () => {
        calls++;
        throw new Error("must not execute");
      },
    },
  );
  expect(result.status).toBe("failed");
  if (result.status !== "ready")
    expect(result.error.code).toBe("binding_mismatch");
  expect(calls).toBe(0);
  approved[0].packet.sources[0].spans[0].text = "A caller's mutation";
  expect(
    loadApprovedPacket("quality-regression", "1.0")!.packet.sources[0].spans[0]
      .text,
  ).not.toBe("A caller's mutation");
});

test("missing measurements preserve observed quality, outcome coverage and unknown work independently", () => {
  const approved = loadApprovedPacket("missing-evidence", "1.0")!;
  const candidate = approved.quality.totals.candidate!;
  expect(candidate.successful).toBe(940);
  expect(candidate.observed).toBe(960);
  expect(candidate.eligible).toBe(1000);
  expect(candidate.unresolved).toBe(40);
  expect(candidate.quality_rate).toBeCloseTo(940 / 960);
  expect(candidate.coverage_rate).toBe(0.96);
  expect(approved.work.totals.candidate!.total_minutes).toBeNull();
  expect(approved.work.totals.candidate!.minutes_per_eligible_case).toBeNull();
  expect(approved.work.totals.candidate!.missing_components).toEqual([
    "routine.review",
    "routine.correction",
    "complex.correction",
  ]);
  expect(
    approved.checks.gates.find((gate) => gate.id === "quality:complex")!.status,
  ).toBe("pass");
  expect(
    approved.checks.gates.find((gate) => gate.id === "coverage:complex")!
      .status,
  ).toBe("fail");
  expect(
    approved.checks.gates.find((gate) => gate.id === "human_work")!.status,
  ).toBe("unknown");
  expect(approved.checks.blocked_actions).toContain("expand");
  expect(
    loadApprovedPacket("supported-pilot", "1.0")!.checks.blocked_actions,
  ).toEqual([]);
});

test("authored records retain packet identity and cannot restore another case with coincident versions", () => {
  const workspaces: ReviewWorkspace[] = APPROVED_CASES.map(({ id }) => {
    const approved = loadApprovedPacket(id, "1.0")!;
    const review = reviews[id] as Review;
    return {
      packet: approved.packet,
      review,
      contentDigest: digest({
        packet: approved.packet,
        review,
        policy: approved.policy,
      }),
      validation: {
        schema: "valid",
        references: "resolved",
        semanticSupport: "not_evaluated",
      },
      quality: approved.quality,
      work: approved.work,
      checks: approved.checks,
      policy: {
        id: approved.policy.policy_id,
        version: approved.policy.version,
        minimumQuality: approved.policy.minimum_candidate_quality_rate,
        maximumDecline: approved.policy.maximum_subgroup_decline_pp,
      },
    };
  });
  const decision = {
    action: "test_more" as const,
    rationale: "Gather sufficient evidence",
    condition: "Complete comparable evidence",
    owner: "Operations",
    reviewDate: "2027-01-15",
  };
  for (const workspace of workspaces) {
    const fields = initialScenario(workspace.packet.economics);
    fields.monthly_cases = "";
    const record = createRecord(
      decision,
      fields,
      workspace,
      affirmRationale(decision.rationale, fields, "rationale_updated"),
    );
    expect(record.binding.packet_id).toBe(workspace.packet.packet_id);
    expect(record.evidence_snapshot.packet_id).toBe(workspace.packet.packet_id);
    expect(record.assumptions.monthly_cases).toBeNull();
    expect(
      restoreDraft(JSON.stringify(record), workspace).fields.monthly_cases,
    ).toBe("");
    for (const other of workspaces.filter((other) => other !== workspace)) {
      expect(() => restoreDraft(JSON.stringify(record), other)).toThrow(
        /different evidence/,
      );
    }
  }
});
