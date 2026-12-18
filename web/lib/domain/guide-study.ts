import type { AdaptiveReview, Arm, Pair, Measure } from "./adaptive";
import type { LocalReview } from "./pilot-review";
import type { ReviewWorkspace } from "./workspace";
import policy from "../../../config/demo-policy-v1.json" with { type: "json" };

// A read-only projection of recorded measurements. Never use a generated
// review, action label, editable rationale or evaluator notes as evidence.
export type GuideStudy = Pick<
  AdaptiveReview,
  | "overall"
  | "primary"
  | "alternatives"
  | "timeline"
  | "criteria"
  | "initiative"
  | "standardized"
> & { data: { columns: { name: string }[] } };
export function guideStudy(
  study: AdaptiveReview | LocalReview | ReviewWorkspace,
): GuideStudy {
  if ("data" in study) return study;
  const { quality, work } = study;
  const sample = "packet" in study;
  function get(variant: Arm, slice?: string): Measure | null {
    const q = slice
      ? quality.rows.find((m) => m.variant === variant && m.slice === slice)
      : quality.totals[variant];
    const w = slice
      ? work.rows.find((m) => m.variant === variant && m.slice === slice)
      : work.totals[variant];
    return q
      ? {
          ...q,
          minutes_per_eligible_case: w?.minutes_per_eligible_case ?? null,
          total_minutes: w?.total_minutes ?? null,
        }
      : null;
  }
  function pair(id: string, name?: string): Pair {
    return {
      id,
      label: name ?? "Overall",
      baseline: get("baseline", name),
      candidate: get("candidate", name),
    };
  }
  const groups = policy.required_slices.map((label, i) => pair("g" + i, label));
  return {
    overall: pair("overall"),
    primary: { column: 0, groups },
    alternatives: [],
    timeline: [],
    data: { columns: [{ name: "Group" }] },
    criteria: {
      floor: policy.minimum_candidate_quality_rate * 100,
      decline: policy.maximum_subgroup_decline_pp,
      coverage: policy.minimum_observed_coverage_rate * 100,
    },
    initiative: sample
      ? {
          title: study.packet.title,
          proposal: study.packet.decision.proposed_scope,
          success: study.packet.workflow.completion_event,
          comparable: study.packet.comparison.case_mix_comparable,
        }
      : study.initiative,
    standardized: {
      baseline_quality_rate: null,
      quality_rate: null,
      minutes_per_eligible_case: null,
    },
  };
}
