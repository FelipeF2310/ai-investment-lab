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
import {
  pilotEvidence,
  pilotDigest,
  analysisForEvidence,
  type PilotResult,
} from "./pilot-analysis";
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
  const quality_sha256 = await pilotDigest(pilotEvidence(input));
  return { ...input, input_sha256, quality_sha256, quality, work, checks };
}
export type LocalReview = Awaited<ReturnType<typeof reviewPilot>>;

export function pilotAssessment({ checks, quality }: PilotStudy) {
  if (checks.status === "pass")
    return "Both groups meet the illustrative criteria with no unresolved outcomes. Check the proposed scope and costs before deciding. A pass does not establish causality or approval.";
  const open = checks.gates.filter((g) => g.status !== "pass");
  const findings: string[] = ["Hold expansion."];
  for (const group of policy.required_slices) {
    const decline = open.find(
      (g) => g.id === "decline:" + group,
    )?.observed_decline_pp;
    const belowFloor = open.some(
      (g) => g.id === "quality:" + group && g.status === "fail",
    );
    if (decline != null) {
      const limit = policy.maximum_subgroup_decline_pp;
      const points = Number(decline.toFixed(1));
      const change = points <= limit ? "more than " + limit : String(points);
      findings.push(
        `Observed quality for ${group} cases fell by ${change} percentage points. The limit is ${limit}.`,
      );
    } else if (belowFloor) {
      findings.push(
        `The pilot fell below the ${policy.minimum_candidate_quality_rate * 100}% quality requirement for ${group} cases.`,
      );
    }
  }
  const { baseline, candidate } = quality.totals;
  if (baseline && candidate) {
    findings.push(
      baseline.unresolved || candidate.unresolved
        ? `Check missing outcomes. The pilot has ${candidate.unresolved.toLocaleString("en-US")} unresolved and the baseline has ${baseline.unresolved.toLocaleString("en-US")}.`
        : "No outcomes are unresolved.",
    );
  }
  if (open.some((g) => g.id === "human_work"))
    findings.push("Complete the staff time records.");
  if (open.some((g) => g.id === "case_mix"))
    findings.push("Establish a comparable case mix.");
  return findings.join(" ");
}

export function scenarioIssue(fields: ScenarioFields) {
  for (const [key, label] of Object.entries(scenarioLabels)) {
    const raw = fields[key as keyof ScenarioFields].trim();
    if (raw && !/^\d{1,12}(?:\.\d{1,6})?$/.test(raw))
      return {
        field: key,
        message:
          label +
          " needs a nonnegative number. Omit commas and symbols. Use up to 12 whole digits and 6 decimal places.",
      };
  }
  const issue = computeEconomics(parseScenario(fields)).errors[0];
  if (!issue) return undefined;
  return {
    field: issue.field as string,
    message:
      issue.code === "invalid_rate"
        ? "Enter useful realization between 0 and 100%."
        : (issue.message as string),
  };
}

export const scenarioError = (fields: ScenarioFields) =>
  scenarioIssue(fields)?.message;

export function pilotRecord(
  study: LocalReview,
  fields: ScenarioFields,
  decision: Decision,
  affirmation: RationaleAffirmation | null,
  analysis: PilotResult | null = null,
) {
  const error =
    scenarioError(fields) ||
    decisionIssues(decision, fields, study, affirmation)[0]?.message;
  if (error) throw new Error(error);
  const assumptions = parseScenario(fields);
  const shared = analysis && pilotEvidence(study);
  return {
    schema: analysis ? "local-pilot-decision/2" : "local-pilot-decision/1",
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
    ...(shared
      ? {
          ai_analysis: {
            scope: "outcome_quality_only",
            semantic_support: "not_evaluated",
            shared_evidence: shared,
            result: analysisForEvidence(analysis, shared, study.quality_sha256),
          },
        }
      : {}),
    scenario: {
      currency: "USD",
      assumptions,
      results: computeEconomics(assumptions),
    },
    decision,
    rationale_affirmation: affirmation,
  };
}
