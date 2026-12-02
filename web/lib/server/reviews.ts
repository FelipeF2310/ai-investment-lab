import "server-only";
import { createHash } from "node:crypto";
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
} from "../domain";

// Explicit imports are the allowlist. Never derive an import/file path from a request.
export function loadReview(id: string, version?: string) {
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
  return {
    contentDigest: createHash("sha256")
      .update(JSON.stringify({ packet, review, policy }))
      .digest("hex"),
    validation: {
      schema: "valid",
      references: "resolved",
      semanticSupport: "not_evaluated",
    } as const,
    packet,
    review,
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
export type ReviewWorkspace = NonNullable<ReturnType<typeof loadReview>>;
