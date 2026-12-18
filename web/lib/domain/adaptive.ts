import type { PolicyResult, QualityRow, WorkRow } from "./index";
import type { Initiative } from "./pilot-contract";
export type Column = {
  name: string;
  kind: "number" | "date" | "text" | "empty";
  missing: number;
  // Trimmed non-empty values. Distinct list capped at 100 per column.
  values: string[];
  truncated: boolean;
};
export type Dataset = {
  columns: Column[];
  rows: string[][];
  lines: number[]; // 1-based physical lines
  sha256: string; // original file bytes
};
export const noColumn = -1;
// All column references are numeric indices, -1 means unassigned.
// Outcome values explicitly assigned to successes, failures or unresolved.
export type Mapping = {
  mode: "records" | "totals";
  variant: number;
  baseline: string;
  candidate: string;
  outcome: number;
  successes: string[];
  failures: string[];
  unresolved: string[];
  eligible: number;
  observed: number;
  successful: number;
  group: number;
  date: number;
  handling: number;
  review: number;
  correction: number;
  fallback: number;
  totalMinutes: number;
};
export type Criteria = { floor: number; decline: number; coverage: number }; // 0–100, decline in pp
export type Definition = {
  mapping: Mapping;
  initiative: Initiative;
  criteria: Criteria;
};
export type Arm = "baseline" | "candidate";
export type Measure = QualityRow &
  Pick<WorkRow, "total_minutes" | "minutes_per_eligible_case">;
export type Pair = {
  label: string;
  id: string; // stable internal key independent of label, e.g. g0
  baseline: Measure | null;
  candidate: Measure | null;
};
export type Breakdown = {
  column: number;
  groups: Pair[]; // also one all-records group if column=-1
};
export type Analysis = {
  overall: Pair;
  primary: Breakdown;
  alternatives: Breakdown[]; // up to 5 additional categorical columns
  timeline: Pair[]; // ascending date buckets, bounded
  checks: PolicyResult;
  work: { difference_minutes_per_case: number | null };
  standardized: {
    baseline_quality_rate: number | null;
    quality_rate: number | null;
    minutes_per_eligible_case: number | null;
  }; // both processes weighted by baseline eligible shares
  // Keyed by Pair.id, contain zero-based row indices. Do NOT export.
  sources: Map<string, Record<Arm, number[]>>;
};
export type AdaptiveReview = Analysis &
  Definition & {
    data: Dataset;
    input_sha256: string;
  };
