import policy from "../../../config/demo-policy-v1.json" with { type: "json" };
import { assessMeasurements } from "../../../core/policy.mjs";
import { computeEconomics } from "./index";
import {
  decisionIssues,
  parseScenario,
  scenarioLabels,
  type Decision,
  type RationaleAffirmation,
  type ScenarioFields,
} from "./decision";
import type { Initiative, PilotCsv, PilotStudy } from "./pilot-contract";

export const blankScenario: ScenarioFields = {
  monthly_cases: "",
  minutes_saved_per_case: "",
  hourly_value: "",
  monthly_incremental_cost: "",
  realization_rate: "",
};

// Inputs have passed the aggregate CSV reader. No synthetic packet is created.
// Work is always part of the comparison, including when the file omits it.
export async function reviewPilot(initiative: Initiative, csv: PilotCsv) {
  const input = { initiative, csv, policy };
  const bytes = new TextEncoder().encode(JSON.stringify(input));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const input_sha256 = Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  // JS Object.fromEntries loses the validated baseline and candidate keys.
  const { quality, work, checks } = assessMeasurements(
    csv.rows.map((row) => row.metric),
    initiative.comparable,
    true,
    policy,
  ) as unknown as Pick<PilotStudy, "quality" | "work" | "checks">;
  return { ...input, input_sha256, quality, work, checks };
}
export type LocalReview = Awaited<ReturnType<typeof reviewPilot>>;

export function pilotAssessment({ checks }: PilotStudy) {
  if (checks.status === "pass")
    return "The reported groups meet the illustrative criteria. Check the proposed scope and costs before deciding. A pass does not establish causality or approval.";
  const open = checks.gates.filter((g) => g.status !== "pass");
  const quality = open.filter(
    (g) =>
      g.status === "fail" &&
      (g.id.startsWith("quality:") || g.id.startsWith("decline:")),
  );
  const groups = [...new Set(quality.map((g) => g.id.split(":")[1]))].join(
    " and ",
  );
  return [
    "Hold expansion.",
    groups && "Review the quality shortfall for " + groups + " cases.",
    open.some((g) => g.id.startsWith("coverage:")) &&
      "Resolve missing outcomes.",
    open.some((g) => g.id === "human_work") &&
      "Complete the staff time records.",
    open.some((g) => g.id === "case_mix") && "Establish a comparable case mix.",
  ]
    .filter(Boolean)
    .join(" ");
}

export function scenarioError(fields: ScenarioFields) {
  for (const [key, label] of Object.entries(scenarioLabels)) {
    const raw = fields[key as keyof ScenarioFields].trim();
    if (raw && !/^\d{1,12}(?:\.\d{1,6})?$/.test(raw))
      return (
        label +
        " needs a nonnegative number with up to 12 whole digits and 6 decimal places."
      );
  }
  const issue = computeEconomics(parseScenario(fields)).errors[0];
  return issue?.code === "invalid_rate"
    ? "Enter useful realization between 0 and 100%."
    : (issue?.message as string | undefined);
}

export function pilotRecord(
  study: LocalReview,
  fields: ScenarioFields,
  decision: Decision,
  affirmation: RationaleAffirmation | null,
) {
  const error =
    scenarioError(fields) ||
    decisionIssues(decision, fields, study, affirmation)[0]?.message;
  if (error) throw new Error(error);
  const assumptions = parseScenario(fields);
  return {
    schema: "local-pilot-decision/1",
    exported_at: new Date().toISOString(),
    provenance: {
      mode: "browser_rules",
      model: null,
      source: "user_csv",
      semantic_support: "not_evaluated",
    },
    input_sha256: study.input_sha256,
    input: {
      initiative: study.initiative,
      csv: study.csv,
      policy: study.policy,
    },
    assessment: {
      summary: pilotAssessment(study),
      quality: study.quality,
      staff_work: study.work,
      checks: study.checks,
    },
    scenario: {
      currency: "USD",
      assumptions,
      results: computeEconomics(assumptions),
    },
    decision,
    rationale_affirmation: affirmation,
  };
}
