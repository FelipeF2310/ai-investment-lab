import "server-only";
import { createHash } from "node:crypto";
import type { ReviewWorkspace } from "../domain/workspace";
import { loadApprovedPacket } from "./approved-packet";
import { createLiveBinding, loadLiveConfig } from "./live-config";
export type { ReviewWorkspace } from "../domain/workspace";
import { validateSchemaBoundary } from "./schema-boundary";
import packet from "../../../data/demo/quality-regression.json";
import review from "../../../data/example-reviews/quality-regression.json";
import policy from "../../../config/demo-policy-v1.json";
import {
  assessReview,
  computeHumanWork,
  computeQuality,
  runPolicyChecks,
  validatePacket,
  validateReview,
  type Review,
} from "../domain";

// Explicit imports are the allowlist. Never derive an import/file path from a request.
export function loadReview(
  id: string,
  version?: string,
): ReviewWorkspace | null {
  if (
    id !== "quality-regression" ||
    (version !== undefined && version !== packet.packet_version)
  )
    return null;
  const schemaCheck = validateSchemaBoundary(packet, review);
  const packetCheck = validatePacket(packet);
  const reviewCheck = validateReview(review, packet);
  const assessment = assessReview(review, packet, policy);
  if (
    !schemaCheck.valid ||
    !packetCheck.valid ||
    !reviewCheck.valid ||
    assessment.status !== "ready_for_human_review"
  ) {
    throw new Error(
      "The approved evidence or authored review failed validation.",
    );
  }
  const approved = loadApprovedPacket(packet.packet_id, packet.packet_version)!;
  return {
    liveBinding: createLiveBinding(approved, loadLiveConfig()),
    contentDigest: createHash("sha256")
      .update(JSON.stringify({ packet, review, policy }))
      .digest("hex"),
    validation: {
      schema: "valid",
      references: "resolved",
      semanticSupport: "not_evaluated",
    } as const,
    packet,
    // The fixed authored JSON has passed the strict schema/core checks above.
    review: review as Review,
    quality: computeQuality(packet),
    work: computeHumanWork(packet),
    checks: runPolicyChecks(packet, policy),
    policy: {
      id: policy.policy_id,
      version: policy.version,
      minimumQuality: policy.minimum_candidate_quality_rate,
      maximumDecline: policy.maximum_subgroup_decline_pp,
    },
  };
}
