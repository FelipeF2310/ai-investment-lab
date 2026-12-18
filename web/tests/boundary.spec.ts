import { test, expect } from "@playwright/test";
import packet from "../../data/demo/quality-regression.json" with { type: "json" };
import review from "../../data/example-reviews/quality-regression.json" with { type: "json" };
import policy from "../../config/demo-policy-v1.json" with { type: "json" };
import { validateSchemaBoundary } from "../lib/server/schema-boundary";
import {
  computeQuality,
  computeHumanWork,
  runPolicyChecks,
  validatePacket,
  validateReview,
} from "../lib/domain";
import {
  affirmRationale,
  createRecord,
  initialScenario,
  restoreDraft,
} from "../lib/domain/decision";
import {
  appendHistory,
  draftTransition,
  initialDraftState,
} from "../lib/domain/draft-storage";
import type { ReviewWorkspace } from "../lib/server/reviews";
const data: ReviewWorkspace = {
  packet,
  review: {
    ...review,
    provenance: { ...review.provenance, mode: "scripted_example" },
  },
  contentDigest: "approved-content",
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
const record = () =>
  createRecord(
    {
      action: "revise",
      rationale: "Investigate complex cases",
      condition: "New evidence meets the criteria",
      owner: "Operations",
      reviewDate: "2027-01-15",
    },
    initialScenario(packet.economics),
    data,
    affirmRationale(
      "Investigate complex cases",
      initialScenario(packet.economics),
      "rationale_updated",
    ),
  );
test("JSON Schema 2020-12 boundary rejects malformed dates and extra fields without coercion or mutation", () => {
  expect(validateSchemaBoundary(packet, review).valid).toBe(true);
  const invalidDate = structuredClone(packet);
  invalidDate.sources[0].date = "2026-02-30";
  expect(
    validateSchemaBoundary(invalidDate, review).packetErrors.some(
      (error) => error.code === "format",
    ),
  ).toBe(true);
  const extra = { ...packet, injectedPolicy: policy };
  expect(
    validateSchemaBoundary(extra, review).packetErrors.some(
      (error) => error.code === "additionalProperties",
    ),
  ).toBe(true);
  const numericString = {
    ...packet,
    economics: { ...packet.economics, monthly_cases: "40000" },
  };
  expect(validateSchemaBoundary(numericString, review).valid).toBe(false);
  expect(numericString.economics.monthly_cases).toBe("40000");
});
test("schema validity, reference resolution and policy compliance remain distinct checks", () => {
  const dangling = structuredClone(review);
  dangling.findings[0].contradicts[0].span_id = "absent";
  expect(validateSchemaBoundary(packet, dangling).valid).toBe(true);
  expect(validateReview(dangling, packet).valid).toBe(false);
  expect(validatePacket(packet).valid).toBe(true);
  expect(runPolicyChecks(packet, policy).status).toBe("hold");
});
test("content binding rejects changed evidence even with unchanged human-readable versions", () => {
  expect(() =>
    restoreDraft(JSON.stringify(record()), {
      ...data,
      contentDigest: "changed-content",
    }),
  ).toThrow(/different evidence/);
});
test("only a current prepared decision can become saved; edits and external changes invalidate it", () => {
  const ready = record();
  const saved = appendHistory(ready, null);
  const saving = draftTransition(initialDraftState, {
    type: "prepare",
    record: ready,
  });
  expect(saving.kind).toBe("saving");
  const persisted = draftTransition(saving, {
    type: "persist",
    record: saved,
    message: "Saved",
  });
  expect(persisted.kind).toBe("saved");
  for (const type of ["edit", "external", "restore", "clear"] as const) {
    const changed = draftTransition(saving, { type });
    expect(changed.record).toBeNull();
    expect(
      draftTransition(changed, {
        type: "persist",
        record: saved,
        message: "Stale save",
      }),
    ).toEqual(changed);
  }
  expect(
    draftTransition(saving, { type: "failure", message: "Quota exceeded" })
      .kind,
  ).toBe("export_only");
});
test("saving retains previous structured records without nested history duplication", () => {
  const first = record(),
    second = { ...record(), recorded_at: "2027-01-02T00:00:00Z" };
  const current = appendHistory(
    second,
    JSON.stringify(appendHistory(first, null)),
  );
  expect(current.previous_records).toHaveLength(1);
  expect(current.previous_records[0]).toEqual(first);
  expect(
    appendHistory(record(), JSON.stringify(current)).previous_records,
  ).toHaveLength(2);
  expect(() => appendHistory(record(), "{bad json")).toThrow();
});

test("semantic text tokens meet 4.5:1 contrast on their intended surfaces", async () => {
  const { readFile } = await import("node:fs/promises");
  const css = await readFile(
    new URL("../app/tokens.css", import.meta.url),
    "utf8",
  );
  const colors = Object.fromEntries(
    [...css.matchAll(/--color-([\w-]+):\s*(#[0-9a-f]{6})/g)].map((match) => [
      match[1],
      match[2],
    ]),
  );
  const luminance = (hex: string) => {
    const channels = [1, 3, 5]
      .map((offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255)
      .map((value) =>
        value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
      );
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  };
  for (const [foreground, background] of [
    ["text", "canvas"],
    ["text-muted", "surface"],
    ["text-muted", "surface-subtle"],
    ["danger", "danger-subtle"],
    ["warning", "warning-subtle"],
    ["action", "action-subtle"],
    ["surface", "action"],
  ]) {
    const pair = [
      luminance(colors[foreground]),
      luminance(colors[background]),
    ].sort((a, b) => b - a);
    expect(
      (pair[0] + 0.05) / (pair[1] + 0.05),
      `${foreground} on ${background}`,
    ).toBeGreaterThanOrEqual(4.5);
  }
});
