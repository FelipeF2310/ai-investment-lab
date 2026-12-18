import type {
  Metric,
  PolicyResult,
  computeHumanWork,
  computeQuality,
} from "./index";

// Only aggregate measurements cross the file boundary. This type cannot
// select a provider, supply policy, or impersonate an approved demo packet.
export type PilotRow = {
  line: number;
  raw: string;
  metric: Metric & {
    variant: "baseline" | "candidate";
    slice: "routine" | "complex";
  };
};
export type PilotCsv = { header: string; rows: PilotRow[] };
export type Initiative = {
  title: string;
  proposal: string;
  success: string;
  comparable: boolean | null;
};
export type PilotStudy = {
  initiative: Initiative;
  csv: PilotCsv;
  quality: ReturnType<typeof computeQuality>;
  work: ReturnType<typeof computeHumanWork>;
  checks: PolicyResult;
};
