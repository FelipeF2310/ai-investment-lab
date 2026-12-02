import type { EvidenceContext } from "./evidence-context";
import type { LiveRequest, LiveResult } from "./live-review";

export const LIVE_CAPTURE_VERSION = "1.0" as const;
export type SourceIdentity = {
  head: string;
  dirty: boolean;
  patch_sha256: string;
};
export type LiveEvaluationCapture = {
  schema_version: typeof LIVE_CAPTURE_VERSION;
  execution_mode: "actual_provider";
  campaign_id: string;
  batch_id: string;
  trial_id: string;
  case_id: string;
  evidence_context: EvidenceContext;
  source_before: SourceIdentity;
  source_after: SourceIdentity | null;
  comparison_valid: boolean;
  request: LiveRequest;
  result: LiveResult;
  dispatch_ids: string[];
  semantic_support: "not_evaluated";
  human_approval: null;
};
