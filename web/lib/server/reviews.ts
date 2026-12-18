import "server-only";
import { createHash } from "node:crypto";
import type { ReviewWorkspace } from "../domain/workspace";
import { loadApprovedPacket } from "./approved-packet";
import { createLiveBinding, loadLiveConfig } from "./live-config";
export type { ReviewWorkspace } from "../domain/workspace";
import { validateSchemaBoundary } from "./schema-boundary";
import regressionReview from "../../../data/example-reviews/quality-regression.json";
import supportedReview from "../../../data/example-reviews/supported-pilot.json";
import missingReview from "../../../data/example-reviews/missing-evidence.json";
import { APPROVED_CASES, type ApprovedCaseId } from "../domain/cases";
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

// Authored answers are joined only here, never in the provider's packet registry.
const examples = {
  "quality-regression": regressionReview,
  "supported-pilot": supportedReview,
  "missing-evidence": missingReview,
} satisfies Record<ApprovedCaseId, unknown>;
export function loadReview(
  id: string,
  version?: string,
  mode: "standard" | "public" = "standard",
): ReviewWorkspace | null {
  const entry = APPROVED_CASES.find((entry) => entry.id === id);
  if (!entry) return null;
  const review = examples[entry.id];
  const approved = loadApprovedPacket(id, version ?? review.packet_version);
  if (!approved) return null;
  const packet = approved.packet;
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
    ...(packet.packet_id === "missing-evidence" &&
    packet.decision.proposed_scope ===
      "Expand the candidate throughout the same team based on the available quality and speed figures."
      ? {
          legacyDraftBindings: [
            {
              contentDigest: createHash("sha256")
                .update(
                  JSON.stringify({
                    packet: {
                      ...packet,
                      decision: {
                        ...packet.decision,
                        proposed_scope:
                          "A further supervised pilot in the same service team and eligible population.",
                      },
                    },
                    review,
                    policy,
                  }),
                )
                .digest("hex"),
              notice:
                "This draft used the earlier, incorrect proposal wording. The request is expansion throughout the same team; Test further is the authored assessment. Review the corrected request and scenario, then update or explicitly keep your rationale before saving or exporting.",
            },
          ],
        }
      : {}),
    ...(mode === "standard"
      ? { liveBinding: createLiveBinding(approved, loadLiveConfig()) }
      : approved.evidenceDigest ===
          "1d47751371feedf53d300859d82c0fc7646f3b0fb17bbebffaa0c7684656ae23"
        ? { inspectedSmoke: true as const }
        : {}),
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

export function loadReviewCases(
  mode: "standard" | "public" = "standard",
): ReviewWorkspace[] {
  return APPROVED_CASES.map(({ id }) => loadReview(id, undefined, mode)!);
}
