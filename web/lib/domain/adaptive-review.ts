import type {
  AdaptiveReview,
  Dataset,
  Definition,
  Pair,
  Measure,
} from "./adaptive";
import type { LocalReview } from "./pilot-review";
import { analyzeDataset } from "./adaptive-metrics";
import {
  pilotEvidence,
  pilotDigest,
  analysisForEvidence,
  type PilotResult,
} from "./pilot-analysis";
import { computeEconomics } from "./index";
import {
  decisionIssues,
  parseScenario,
  type ScenarioFields,
  type Decision,
  type RationaleAffirmation,
} from "./decision";
import {
  businessExport,
  type ValueDraft,
  type BusinessAffirmation,
} from "./business-value";
import { blankScenario, scenarioError } from "./pilot-review";

export type Study = LocalReview | (AdaptiveReview & { quality_sha256: string });
export function mappedInput(
  data: Dataset,
  { initiative, criteria, mapping }: Definition,
) {
  return {
    version: "mapped-pilot/1",
    file_sha256: data.sha256,
    records: data.rows.length,
    columns: data.columns.map((c) => c.name),
    mapping,
    criteria,
    initiative,
  };
}
export async function prepareStudy(
  data: Dataset,
  definition: Definition,
  signal: AbortSignal,
): Promise<Study> {
  // A draft may still have values from a previously selected row format.
  // Never include those hidden values in the review identity or download.
  const m = definition.mapping;
  definition = {
    ...definition,
    mapping:
      m.mode === "totals"
        ? { ...m, outcome: -1, successes: [], failures: [], unresolved: [] }
        : { ...m, eligible: -1, observed: -1, successful: -1 },
  };
  const summary = await analyzeDataset(data, definition, signal);
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(mappedInput(data, definition))),
  );
  const study = {
    data,
    ...definition,
    ...summary,
    input_sha256: Array.from(new Uint8Array(hash), (n) =>
      n.toString(16).padStart(2, "0"),
    ).join(""),
  };
  return { ...study, quality_sha256: await pilotDigest(pilotEvidence(study)) };
}
export const count = (n: number) => n.toLocaleString("en-US");
export const rate = (n: number | null | undefined) => {
  if (n == null) return "Unknown";
  if (n > 0 && n < 0.00005) return "<0.01%";
  if (n < 1 && n >= 0.99995) return ">99.99%";
  return (n * 100).toFixed(2) + "%";
};
export function change(pair: Pair) {
  const a = pair.baseline?.quality_rate,
    b = pair.candidate?.quality_rate;
  return a == null || b == null ? null : (b - a) * 100;
}
export function points(value: number | null) {
  if (value === null) return "Unknown";
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return (
    sign +
    (value !== 0 && Math.abs(value) < 0.005
      ? "<0.01"
      : Math.abs(value).toFixed(2)) +
    " pp"
  );
}
export function reasons(study: AdaptiveReview, pair: Pair) {
  const labels: Record<string, string> = {
    quality: "Quality floor",
    decline: "Decline limit",
    coverage: "Coverage",
    slice: "Missing comparison",
  };
  return study.checks.gates
    .filter((g) => g.status !== "pass" && g.id.endsWith(":" + pair.id))
    .map(
      (g) =>
        (labels[g.id.split(":")[0]] || "Comparison") +
        (g.status === "unknown" ? " unknown" : " missed"),
    );
}
export const bestCase = (m: Measure) =>
  (m.successful + m.unresolved) / m.eligible;
export function assessment(study: AdaptiveReview) {
  const { primary, overall, checks, initiative } = study;
  const groups = primary.groups;
  const failed = groups.filter((g) => reasons(study, g).length);
  const delta = change(overall);
  const worst = groups
    .filter((g) => change(g) !== null)
    .sort((a, b) => change(a)! - change(b)!)[0];
  const story = [
    checks.status === "pass"
      ? "Your selected checks passed. Review scope and costs before deciding."
      : "Hold expansion.",
  ];
  story.push(
    delta === null
      ? "Overall quality change is unknown."
      : "Overall observed success changed by " + points(delta) + ".",
  );
  if (worst && change(worst)! < 0 && groups.length > 1)
    story.push(
      "The largest drop was " +
        points(Math.abs(change(worst)!)).slice(1) +
        " in “" +
        worst.label +
        "”.",
    );
  if (failed.length) {
    const flagged = failed[0];
    const issues = reasons(study, flagged).map((v) =>
      v.toLowerCase().replace(" missed", ""),
    );
    story.push(
      failed.length === 1
        ? "Check " + issues.join(", ") + " for “" + flagged.label + "”."
        : failed.length +
            " groups missed a target or lack evidence. Review the flagged groups in Evidence.",
    );
  }
  const a = overall.baseline!,
    b = overall.candidate!;
  if (a.unresolved || b.unresolved)
    story.push(
      count(b.unresolved) +
        " unresolved in the pilot and " +
        count(a.unresolved) +
        " in the baseline.",
    );
  if (initiative.comparable !== true)
    story.push(
      "The case mix is " +
        (initiative.comparable === null ? "unconfirmed" : "different") +
        ".",
    );
  if (checks.gates.some((g) => g.id === "human_work" && g.status !== "pass"))
    story.push("Complete the missing staff time.");
  return story.join(" ");
}
// Keep reviewer assumptions and observed outcomes distinct, even when
// the selected model projects an attractive return for a failed pilot.
export function investmentContext(
  study: AdaptiveReview,
  net: number | null | undefined,
) {
  const eligible = !study.checks.blocked_actions.includes("expand");
  if (net == null)
    return eligible
      ? "The evidence checks allow expansion. A monthly value estimate is still missing."
      : "Resolve the flagged evidence and missing assumptions before relying on an investment estimate.";
  if (net < 0)
    return "The selected scenario falls short of its monthly cost. Identify what would have to change to cover it.";
  if (net === 0)
    return "This scenario just covers its monthly cost. Check how a small change in assumptions affects the decision.";
  return eligible
    ? "The scenario projects a surplus. Verify its assumptions and the proposed scope before committing."
    : "The scenario projects a surplus, but the evidence still blocks expansion. Explain how you would resolve the flagged checks.";
}
export function adaptiveRecord(
  study: AdaptiveReview & { quality_sha256: string },
  fields: ScenarioFields,
  decision: Decision,
  affirmation: RationaleAffirmation | BusinessAffirmation | null,
  analysis: PilotResult | null,
  valueDraft?: ValueDraft,
) {
  const override = businessExport(valueDraft, decision.rationale, affirmation);
  const usedFields = override ? blankScenario : fields;
  const error =
    scenarioError(usedFields) ||
    decisionIssues(
      decision,
      usedFields,
      study,
      override ? undefined : (affirmation as RationaleAffirmation | null),
    )[0]?.message;
  if (error) throw Error(error);
  const assumptions = parseScenario(usedFields);
  const scenario = override ?? {
    currency: "USD",
    assumptions,
    results: computeEconomics(assumptions),
  };
  const shared = analysis && pilotEvidence(study);
  const { primary, overall, checks, standardized, work, timeline } = study;
  return {
    schema: override ? "mapped-pilot-decision/2" : "mapped-pilot-decision/1",
    exported_at: new Date().toISOString(),
    provenance: {
      mode: "browser_rules",
      source: "user_csv",
      criteria: "reviewer_confirmed",
      semantic_support: "not_evaluated",
    },
    input_sha256: study.input_sha256,
    input: mappedInput(study.data, study),
    assessment: {
      summary: assessment(study),
      scenario_context: investmentContext(
        study,
        scenario.results.value_less_incremental_cost,
      ),
      primary,
      overall,
      checks,
      standardized,
      work,
      timeline,
      source_groups: primary.groups.map((group, i) => ({
        id: group.id,
        alias: "G" + (i + 1),
        label: group.label,
        baseline: group.baseline?.eligible ?? null,
        candidate: group.candidate?.eligible ?? null,
      })),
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
    scenario,
    decision,
    rationale_affirmation: affirmation,
  };
}
