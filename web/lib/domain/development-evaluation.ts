import type { LiveRequest, LiveResult } from "./live-review";

// Offline preparation only. This wrapper must accompany all embedded engine results:
// their live_model protocol provenance is a controlled double, not a provider observation.
export const DEVELOPMENT_CAPTURE_VERSION = "1.0" as const;
export const DEVELOPMENT_RUNNER_VERSION = "b09-development-1" as const;
export const DEVELOPMENT_CASE_IDS = [
  "quality-regression",
  "supported-pilot",
  "missing-evidence",
] as const;
export type DevelopmentCaseId = (typeof DEVELOPMENT_CASE_IDS)[number];
export type ControlledScenario =
  "valid" | "corrected" | "unresolved" | "provider_failure";
export type DevelopmentCapture = {
  schema_version: typeof DEVELOPMENT_CAPTURE_VERSION;
  runner_version: typeof DEVELOPMENT_RUNNER_VERSION;
  execution_mode: "controlled";
  evaluation_status: "mechanics_only_not_evaluated";
  trial_id: string;
  captured_at: string;
  case_id: DevelopmentCaseId;
  scenario: ControlledScenario;
  source_revision: string;
  source_dirty: boolean;
  source_patch_sha256: string;
  request: LiveRequest;
  result: LiveResult;
  observations: {
    provider_calls: 0;
    controlled_calls: number;
    actual_usage: null;
    actual_cost_usd: null;
  };
  assessment: {
    semantic_support: "not_evaluated";
    human_approval: null;
    useful_completion: null;
  };
};
