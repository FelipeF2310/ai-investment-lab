import type {
  Packet,
  Review,
  computeQuality,
  computeHumanWork,
  PolicyResult,
} from "./index";
import type { LiveBinding, LiveRun } from "./live-review";

export type ReviewWorkspace = {
  packet: Packet;
  review: Review;
  contentDigest: string;
  validation: {
    schema: "valid";
    references: "resolved";
    semanticSupport: "not_evaluated";
  };
  quality: ReturnType<typeof computeQuality>;
  work: ReturnType<typeof computeHumanWork>;
  checks: PolicyResult;
  policy: {
    id: string;
    version: string;
    minimumQuality: number;
    maximumDecline: number;
  };
  // Optional for old authored fixtures; the server page loader supplies it.
  liveBinding?: LiveBinding;
  // Public summary available only for the exact previously inspected evidence.
  inspectedSmoke?: true;
  // Present only for a successfully accepted current live review, never restored from storage.
  liveRun?: LiveRun;
  // Narrow server-computed compatibility for an explicitly identified authored
  // proposal wording correction. Never a client-supplied or live-run override.
  legacyDraftBindings?: { contentDigest: string; notice: string }[];
};
