import { computeEconomics, type Economics } from "./index";
import type { ReviewWorkspace } from "../server/reviews";
export const actionLabels = {
  expand: "Expand",
  revise: "Revise the candidate",
  retain: "Retain the current process",
  test_more: "Test further",
};
export type Action = keyof typeof actionLabels;
export type Decision = {
  action: Action | "";
  rationale: string;
  condition: string;
  owner: string;
  reviewDate: string;
};
export const emptyDecision: Decision = {
  action: "",
  rationale: "",
  condition: "",
  owner: "",
  reviewDate: "",
};
export const scenarioLabels = {
  monthly_cases: "Monthly cases",
  minutes_saved_per_case: "Released minutes per case",
  hourly_value: "Hourly value (USD)",
  monthly_incremental_cost: "Incremental monthly cost (USD)",
  realization_rate: "Useful realization (%)",
};
export type ScenarioFields = Record<keyof Economics, string>;
export function initialScenario(inputs: Economics): ScenarioFields {
  return Object.fromEntries(
    Object.keys(scenarioLabels).map((key) => {
      const field = key as keyof Economics;
      return [
        field,
        inputs[field] === null
          ? ""
          : String(
              field === "realization_rate"
                ? inputs[field] * 100
                : inputs[field],
            ),
      ];
    }),
  ) as ScenarioFields;
}
export function parseScenario(fields: ScenarioFields): Economics {
  return Object.fromEntries(
    Object.keys(scenarioLabels).map((key) => {
      const field = key as keyof Economics;
      const raw = fields[field].trim();
      const value = raw === "" ? null : Number(raw);
      return [
        key,
        value !== null && field === "realization_rate" ? value / 100 : value,
      ];
    }),
  ) as Economics;
}
export function draftKey(data: ReviewWorkspace) {
  return `ai-investment-lab:v1:${data.packet.packet_id}`;
}
function binding(data: ReviewWorkspace) {
  return {
    content_digest: data.contentDigest,
    packet_id: data.packet.packet_id,
    packet_version: data.packet.packet_version,
    policy_id: data.policy.id,
    policy_version: data.policy.version,
    review: data.review.provenance,
    source_versions: data.packet.sources.map(({ id, version }) => ({
      id,
      version,
    })),
  };
}
export type DecisionIssue = {
  field: keyof Decision | "economics";
  message: string;
};
export function decisionIssues(
  decision: Decision,
  fields: ScenarioFields,
  data: ReviewWorkspace,
): DecisionIssue[] {
  const issues: DecisionIssue[] = [];
  if (!Object.hasOwn(actionLabels, decision.action))
    issues.push({ field: "action", message: "Choose a human action." });
  if (data.checks.blocked_actions.includes(decision.action))
    issues.push({
      field: "action",
      message:
        "Expansion is unavailable while demonstration criteria remain unmet.",
    });
  for (const [field, message] of [
    ["rationale", "Add a rationale for your action."],
    ["condition", "Describe what would change your decision."],
    ["owner", "Name the next review owner role."],
  ] as const)
    if (!decision[field].trim()) issues.push({ field, message });
  const date = new Date(`${decision.reviewDate}T00:00:00Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(decision.reviewDate) ||
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== decision.reviewDate
  )
    issues.push({
      field: "reviewDate",
      message: "Choose a valid next review date.",
    });
  if (computeEconomics(parseScenario(fields)).status === "invalid")
    issues.push({
      field: "economics",
      message:
        "Correct invalid assumptions in Test assumptions before recording. Unknown assumptions may remain blank.",
    });
  return issues;
}
export function decisionErrors(
  decision: Decision,
  fields: ScenarioFields,
  data: ReviewWorkspace,
) {
  return decisionIssues(decision, fields, data).map((issue) => issue.message);
}
export function createRecord(
  decision: Decision,
  fields: ScenarioFields,
  data: ReviewWorkspace,
) {
  const errors = decisionErrors(decision, fields, data);
  if (errors.length) throw new Error(errors.join(" "));
  const assumptions = parseScenario(fields);
  return {
    record_version: "1.0",
    recorded_at: new Date().toISOString(),
    synthetic: true,
    mode: "scripted_example",
    binding: binding(data),
    decision,
    scenario_fields: fields,
    assumptions,
    assumptions_changed_since_review:
      JSON.stringify(assumptions) !==
      JSON.stringify(parseScenario(initialScenario(data.packet.economics))),
    economics: computeEconomics(assumptions),
    evidence_snapshot: data.packet,
    authored_review: data.review,
    deterministic_checks: data.checks,
    quality: data.quality,
    human_work: data.work,
    unresolved_questions: data.review.unresolved_questions,
    limitations: [
      ...data.packet.comparison.limitations,
      data.packet.economics.cost_scope,
      "Local human record only; no funding or rollout action executed.",
    ],
  };
}
export type DecisionRecord = ReturnType<typeof createRecord>;
export function restoreDraft(
  raw: string,
  data: ReviewWorkspace,
): { decision: Decision; fields: ScenarioFields } {
  const value = JSON.parse(raw);
  if (
    !value ||
    value.record_version !== "1.0" ||
    value.synthetic !== true ||
    value.mode !== "scripted_example" ||
    JSON.stringify(value.binding) !== JSON.stringify(binding(data))
  )
    throw new Error(
      "This draft belongs to a different evidence, review, or policy version. It was not restored.",
    );
  const decision = value.decision;
  const fields = value.scenario_fields;
  if (
    !decision ||
    !fields ||
    Object.keys(emptyDecision).some(
      (key) => typeof decision[key] !== "string",
    ) ||
    Object.keys(scenarioLabels).some((key) => typeof fields[key] !== "string")
  )
    throw new Error(
      "The stored draft is malformed. Your current work is unchanged.",
    );
  const errors = decisionErrors(decision, fields, data);
  if (errors.length)
    throw new Error(`Stored draft needs correction: ${errors.join(" ")}`);
  // Ignore serialized calculations/checks/snapshots; they are rebuilt from current approved inputs on save/export.
  return {
    decision: Object.fromEntries(
      Object.keys(emptyDecision).map((key) => [key, decision[key]]),
    ) as Decision,
    fields: Object.fromEntries(
      Object.keys(scenarioLabels).map((key) => [key, fields[key]]),
    ) as ScenarioFields,
  };
}
