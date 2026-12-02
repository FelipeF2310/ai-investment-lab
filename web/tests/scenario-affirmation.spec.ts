import { expect, test } from "@playwright/test";
import regressionReview from "../../data/example-reviews/quality-regression.json" with { type: "json" };
import {
  affirmRationale,
  createRecord,
  decisionIssues,
  initialScenario,
  rationaleAffirmed,
  restoreDraft,
  sameScenario,
  type Decision,
} from "../lib/domain/decision";
import type { Review } from "../lib/domain";
import type { ReviewWorkspace } from "../lib/domain/workspace";
import { digest, loadApprovedPacket } from "../lib/server/approved-packet";

function workspace(): ReviewWorkspace {
  const approved = loadApprovedPacket("quality-regression", "1.0")!;
  const review = regressionReview as Review;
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
}
const decision: Decision = {
  action: "revise",
  rationale:
    "At 25% useful realization the scenario is -$750/month; investigate complex quality before expansion.",
  condition: "New comparable complex outcomes and complete work measurements.",
  owner: "Operations quality owner",
  reviewDate: "2027-01-15",
};

test("a saved rationale cannot silently cross a scenario sign change", () => {
  const data = workspace(),
    fields = {
      ...initialScenario(data.packet.economics),
      realization_rate: "25",
    };
  const affirmation = affirmRationale(
    decision.rationale,
    fields,
    "rationale_updated",
  );
  const first = createRecord(decision, fields, data, affirmation);
  expect(first.assumptions.realization_rate).toBe(0.25);
  expect(first.economics.value_less_incremental_cost).toBe(-750);
  const changed = { ...fields, realization_rate: "40" };
  expect(rationaleAffirmed(decision.rationale, changed, affirmation)).toBe(
    false,
  );
  expect(decisionIssues(decision, changed, data, affirmation)).toEqual(
    expect.arrayContaining([expect.objectContaining({ field: "rationale" })]),
  );
  expect(() => createRecord(decision, changed, data, affirmation)).toThrow(
    /rationale|scenario/i,
  );
  expect(first.rationale_affirmation?.scenario_fields.realization_rate).toBe(
    "25",
  );
  expect(first.decision.rationale).toBe(decision.rationale);
});

test("explicit reaffirmation and an updated rationale bind only the current scenario", () => {
  const data = workspace(),
    fields = initialScenario(data.packet.economics);
  for (const method of [
    "rationale_updated",
    "explicit_reaffirmation",
    "assessment_adopted",
  ] as const) {
    const rationale =
      method === "rationale_updated"
        ? "At 40%, modeled value is $6,000; quality still blocks broad expansion."
        : decision.rationale;
    const affirmation = affirmRationale(rationale, fields, method);
    const record = createRecord(
      { ...decision, rationale },
      fields,
      data,
      affirmation,
    );
    expect(record.rationale_affirmation).toEqual(affirmation);
    expect(record.rationale_affirmation?.method).toBe(method);
    expect(record.rationale_affirmation?.version).toBe("1.0");
    expect(
      Number.isFinite(Date.parse(record.rationale_affirmation!.affirmed_at)),
    ).toBe(true);
    expect(record.assumptions.realization_rate).toBe(0.4);
    expect(record.economics.value_less_incremental_cost).toBe(6000);
  }
});

test("affirmation snapshots are immutable and material input changes invalidate them", () => {
  const fields = initialScenario(workspace().packet.economics);
  const affirmation = affirmRationale(
    decision.rationale,
    fields,
    "explicit_reaffirmation",
  );
  for (const key of Object.keys(fields) as (keyof typeof fields)[]) {
    expect(
      rationaleAffirmed(
        decision.rationale,
        { ...fields, [key]: String(Number(fields[key]) + 1) },
        affirmation,
      ),
    ).toBe(false);
  }
  fields.realization_rate = "25";
  expect(affirmation.scenario_fields.realization_rate).toBe("40");
  expect(
    rationaleAffirmed(
      "Different human reasoning",
      affirmation.scenario_fields,
      affirmation,
    ),
  ).toBe(false);
});

test("numeric formatting does not create a material change, while unknown remains distinct from zero", () => {
  const fields = initialScenario(workspace().packet.economics);
  const formatted = {
    ...fields,
    realization_rate: "40.00",
    monthly_cases: " 40000 ",
  };
  expect(sameScenario(fields, formatted)).toBe(true);
  expect(
    rationaleAffirmed(
      ` ${decision.rationale} `,
      formatted,
      affirmRationale(decision.rationale, fields, "rationale_updated"),
    ),
  ).toBe(true);
  expect(
    sameScenario(
      { ...fields, monthly_cases: "" },
      { ...fields, monthly_cases: "0" },
    ),
  ).toBe(false);
  const unknown = { ...fields, monthly_cases: "" },
    data = workspace();
  const record = createRecord(
    decision,
    unknown,
    data,
    affirmRationale(decision.rationale, unknown, "rationale_updated"),
  );
  expect(record.assumptions.monthly_cases).toBeNull();
  expect(record.economics.value_less_incremental_cost).toBeNull();
});

test("restoration retains valid affirmation but legacy absence requires human review before a new record", () => {
  const data = workspace(),
    fields = {
      ...initialScenario(data.packet.economics),
      realization_rate: "25",
    };
  const affirmation = affirmRationale(
    decision.rationale,
    fields,
    "explicit_reaffirmation",
  );
  const record = createRecord(decision, fields, data, affirmation);
  const current = restoreDraft(JSON.stringify(record), data);
  expect(current.affirmation).toEqual(affirmation);
  expect(
    rationaleAffirmed(
      current.decision.rationale,
      current.fields,
      current.affirmation,
    ),
  ).toBe(true);
  const { rationale_affirmation: omitted, ...legacy } = record;
  expect(omitted).toEqual(affirmation);
  const restored = restoreDraft(JSON.stringify(legacy), data);
  expect(restored.decision).toEqual(decision);
  expect(restored.fields).toEqual(fields);
  expect(restored.affirmation).toBeNull();
  expect(restored.notice).toMatch(/rationale|scenario|review/i);
  expect(() =>
    createRecord(
      restored.decision,
      restored.fields,
      data,
      restored.affirmation,
    ),
  ).toThrow(/rationale|scenario/i);
  expect(
    createRecord(
      restored.decision,
      restored.fields,
      data,
      affirmRationale(
        restored.decision.rationale,
        restored.fields,
        "explicit_reaffirmation",
      ),
    ).economics.value_less_incremental_cost,
  ).toBe(-750);
});

test("affirmation cannot bypass blocked actions or evidence/review binding", () => {
  const data = workspace(),
    fields = initialScenario(data.packet.economics);
  const affirmation = affirmRationale(
    decision.rationale,
    fields,
    "rationale_updated",
  );
  expect(() =>
    createRecord({ ...decision, action: "expand" }, fields, data, affirmation),
  ).toThrow(/Expansion/);
  const record = createRecord(decision, fields, data, affirmation);
  expect(() =>
    restoreDraft(JSON.stringify(record), {
      ...data,
      contentDigest: "unrelated-changed-evidence",
    }),
  ).toThrow(/different evidence/);
});
