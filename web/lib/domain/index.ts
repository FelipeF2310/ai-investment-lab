import type packetExample from "../../../data/demo/quality-regression.json";
import type reviewExample from "../../../data/example-reviews/quality-regression.json";
import * as core from "../../../core/index.mjs";

export type SourceRef = { source_id: string; span_id: string };
export type Metric = Omit<
  (typeof packetExample.metrics)[number],
  "human_minutes"
> & {
  human_minutes: Record<
    "handling" | "review" | "correction" | "fallback",
    number | null
  > | null;
};
export type Economics = Record<
  | "monthly_cases"
  | "minutes_saved_per_case"
  | "hourly_value"
  | "monthly_incremental_cost"
  | "realization_rate",
  number | null
>;
export type Packet = Omit<typeof packetExample, "metrics" | "economics"> & {
  metrics: Metric[];
  economics: Economics &
    Pick<
      typeof packetExample.economics,
      "currency" | "evidence_status" | "cost_scope" | "source_refs"
    >;
};
export type Review = Omit<typeof reviewExample, "provenance" | "findings"> & {
  findings: {
    id: string;
    claim_id: string;
    status: string;
    materiality: string;
    explanation: string;
    supports: SourceRef[];
    contradicts: SourceRef[];
    missing_evidence: string[];
  }[];
  provenance: {
    mode: "scripted_example" | "live_model";
    model_id: string | null;
    prompt_version: string;
    run_id: string;
  };
};
export type QualityRow = {
  variant: string;
  slice?: string;
  metric_id?: string;
  eligible: number;
  observed: number;
  successful: number;
  unresolved: number;
  quality_rate: number | null;
  coverage_rate: number | null;
};
export type WorkRow = {
  variant: string;
  slice?: string;
  eligible: number;
  total_minutes: number | null;
  minutes_per_eligible_case: number | null;
  missing_components: string[];
};
export type Gate = {
  id: string;
  observed_decline_pp?: number | null;
  status: string;
  message: string;
  source_refs: SourceRef[];
};
export type PolicyResult = {
  status: string;
  gates: Gate[];
  blocked_actions: string[];
  interpretation?: string;
};
// Only the boundary is typed here. All arithmetic, validation and policy remain in core/.
export const computeQuality = core.computeQuality as (packet: Packet) => {
  status: string;
  rows: QualityRow[];
  totals: Record<"baseline" | "candidate", QualityRow | null>;
  interpretation?: string;
};
export const computeHumanWork = core.computeHumanWork as (packet: Packet) => {
  status: string;
  rows: WorkRow[];
  totals: Record<"baseline" | "candidate", WorkRow | null>;
  difference_minutes_per_case: number | null;
  interpretation?: string;
};
export const computeEconomics = core.computeEconomics;
export const validatePacket = core.validatePacket;
export const validateReview = core.validateReview;
export const assessReview = core.assessReview;
export const runPolicyChecks = core.runPolicyChecks as (
  packet: Packet,
  policy: unknown,
) => PolicyResult;
export const sourceIndex = core.sourceIndex as (packet: Packet) => Map<
  string,
  {
    source: Packet["sources"][number];
    span: Packet["sources"][number]["spans"][number];
  }
>;
