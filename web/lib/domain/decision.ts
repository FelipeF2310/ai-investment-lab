import { computeEconomics, type Economics } from "./index";
import type { ReviewWorkspace } from "./workspace";
import { sameLiveBinding } from "./live-review";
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
export type RationaleAffirmation = {
  version: "1.0";
  scenario_fields: ScenarioFields;
  rationale: string;
  method: "rationale_updated" | "explicit_reaffirmation" | "assessment_adopted";
  affirmed_at: string;
};
export function sameScenario(a: ScenarioFields, b: ScenarioFields) {
  const left = parseScenario(a),
    right = parseScenario(b);
  return (Object.keys(scenarioLabels) as (keyof Economics)[]).every((key) =>
    Object.is(left[key], right[key]),
  );
}
export function affirmRationale(
  rationale: string,
  fields: ScenarioFields,
  method: RationaleAffirmation["method"],
): RationaleAffirmation {
  return {
    version: "1.0",
    scenario_fields: { ...fields },
    rationale,
    method,
    affirmed_at: new Date().toISOString(),
  };
}
function validAffirmation(value: unknown): value is RationaleAffirmation {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<RationaleAffirmation>;
  return (
    item.version === "1.0" &&
    typeof item.rationale === "string" &&
    [
      "rationale_updated",
      "explicit_reaffirmation",
      "assessment_adopted",
    ].includes(item.method ?? "") &&
    typeof item.affirmed_at === "string" &&
    Number.isFinite(Date.parse(item.affirmed_at)) &&
    !!item.scenario_fields &&
    typeof item.scenario_fields === "object" &&
    (Object.keys(scenarioLabels) as (keyof Economics)[]).every(
      (key) => typeof item.scenario_fields![key] === "string",
    )
  );
}
export function rationaleAffirmed(
  rationale: string,
  fields: ScenarioFields,
  affirmation: RationaleAffirmation | null,
) {
  return (
    validAffirmation(affirmation) &&
    !!rationale.trim() &&
    affirmation.rationale.trim() === rationale.trim() &&
    sameScenario(affirmation.scenario_fields, fields)
  );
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
    ...(data.review.provenance.mode === "live_model" && data.liveRun
      ? {
          live_run: {
            run_id: data.liveRun.run_id,
            request_id: data.liveRun.request_id,
            binding: data.liveRun.binding,
          },
        }
      : {}),
  };
}
export type DecisionIssue = {
  field: keyof Decision | "economics";
  message: string;
};
export function decisionIssues(
  decision: Decision,
  fields: ScenarioFields,
  data: Pick<ReviewWorkspace, "checks">,
  affirmation?: RationaleAffirmation | null,
): DecisionIssue[] {
  const issues: DecisionIssue[] = [];
  if (
    !!decision.rationale.trim() &&
    affirmation !== undefined &&
    !rationaleAffirmed(decision.rationale, fields, affirmation)
  )
    issues.push({
      field: "rationale",
      message:
        "Review the prior and current scenario, then update your rationale or explicitly keep it for this scenario before saving or exporting.",
    });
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
  affirmation: RationaleAffirmation | null,
) {
  const errors = decisionIssues(
    decision,
    fields,
    data,
    affirmation ?? null,
  ).map((issue) => issue.message);
  if (errors.length) throw new Error(errors.join(" "));
  const isLive = data.review.provenance.mode === "live_model";
  if (
    isLive &&
    (!data.liveRun ||
      data.liveRun.status !== "ready" ||
      data.liveRun.run_id !== data.review.provenance.run_id ||
      !data.liveBinding ||
      !sameLiveBinding(data.liveRun.binding, data.liveBinding))
  )
    throw new Error(
      "A current, accepted live review is required before recording a live decision.",
    );
  const assumptions = parseScenario(fields);
  return {
    record_version: "1.0",
    recorded_at: new Date().toISOString(),
    synthetic: true,
    ...(isLive
      ? {
          mode: "live_model" as const,
          live_review: data.review,
          live_run: data.liveRun!,
        }
      : {
          mode: "scripted_example" as const,
          authored_review: data.review,
        }),
    binding: binding(data),
    decision,
    scenario_fields: fields,
    rationale_affirmation: {
      ...affirmation!,
      scenario_fields: { ...affirmation!.scenario_fields },
    },
    assumptions,
    assumptions_changed_since_review:
      JSON.stringify(assumptions) !==
      JSON.stringify(parseScenario(initialScenario(data.packet.economics))),
    economics: computeEconomics(assumptions),
    evidence_snapshot: data.packet,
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
): {
  decision: Decision;
  fields: ScenarioFields;
  affirmation: RationaleAffirmation | null;
  notice?: string;
} {
  const value = JSON.parse(raw);
  const currentBinding = binding(data);
  // Only the server's exact historical authored projection can migrate the known
  // proposal-wording correction. Arbitrary evidence/review/policy changes stay blocked.
  const legacyBinding =
    data.review.provenance.mode === "scripted_example"
      ? data.legacyDraftBindings?.find(
          (entry) =>
            JSON.stringify(value?.binding) ===
            JSON.stringify({
              ...currentBinding,
              content_digest: entry.contentDigest,
            }),
        )
      : undefined;
  if (
    !value ||
    value.record_version !== "1.0" ||
    value.synthetic !== true ||
    value.mode !== data.review.provenance.mode ||
    (value.mode === "live_model" &&
      (!data.liveRun || data.liveRun.status !== "ready")) ||
    (JSON.stringify(value.binding) !== JSON.stringify(currentBinding) &&
      !legacyBinding)
  )
    throw new Error(
      "This draft belongs to a different evidence, review, or policy version. It was not restored. Historical live runs cannot become current from browser storage; request and review a new run. Your current form is unchanged.",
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
  if (
    value.rationale_affirmation !== undefined &&
    !validAffirmation(value.rationale_affirmation)
  )
    throw new Error(
      "The stored rationale affirmation is malformed. Your current work is unchanged.",
    );
  const affirmation =
    !legacyBinding &&
    rationaleAffirmed(
      decision.rationale,
      fields,
      value.rationale_affirmation ?? null,
    )
      ? (value.rationale_affirmation as RationaleAffirmation)
      : null;
  // Ignore serialized calculations/checks/snapshots; they are rebuilt from current approved inputs on save/export.
  return {
    affirmation,
    ...(!affirmation
      ? {
          notice:
            legacyBinding?.notice ??
            "This older draft has no current scenario affirmation. Review the scenario and update or explicitly keep your rationale before saving or exporting.",
        }
      : {}),
    decision: Object.fromEntries(
      Object.keys(emptyDecision).map((key) => [key, decision[key]]),
    ) as Decision,
    fields: Object.fromEntries(
      Object.keys(scenarioLabels).map((key) => [key, fields[key]]),
    ) as ScenarioFields,
  };
}
