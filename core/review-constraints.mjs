import { validateReview } from "./validation.mjs";
import { runPolicyChecks } from "./policy.mjs";

/** A checkable handoff state, not a verdict on evidence truth or investment merit. */
export function assessReview(review, packet, policy) {
  const validation = validateReview(review, packet);
  const policyResult = runPolicyChecks(packet, policy);
  const errors = [...validation.errors, ...policyResult.errors];
  if (validation.valid && policyResult.blocked_actions.includes(review.proposed_action)) {
    errors.push({ path: "$.proposed_action", code: "blocked_action", message: "The proposed action conflicts with an unresolved or failed demonstration gate." });
  }
  return { status: policyResult.status === "invalid" ? "invalid_input" : errors.length ? "needs_correction" : "ready_for_human_review",
    errors, validation, policy: policyResult, semantic_support_checked: false,
    interpretation: "Ready means format, references and explicit action constraints passed. A human must still assess source authority, claim support, assumptions and decision usefulness." };
}
