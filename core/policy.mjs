import { validatePacket } from "./validation.mjs";
import { summarizeQuality, summarizeHumanWork } from "./calculations.mjs";

/** Policy must come from trusted application configuration, not supplied document text. */
export function runPolicyChecks(packet, policy) {
  const packetCheck = validatePacket(packet);
  const errors = [...packetCheck.errors];
  const validPolicy = policy && policy.policy_id === "demo-policy-v1" && policy.version === "1.0" && policy.illustrative === true
    && Array.isArray(policy.required_slices) && policy.required_slices.length > 0
    && new Set(policy.required_slices).size === policy.required_slices.length
    && policy.required_slices.every(slice => ["routine", "complex"].includes(slice))
    && Number.isFinite(policy.minimum_candidate_quality_rate) && policy.minimum_candidate_quality_rate >= 0 && policy.minimum_candidate_quality_rate <= 1
    && Number.isFinite(policy.maximum_subgroup_decline_pp) && policy.maximum_subgroup_decline_pp >= 0
    && Number.isFinite(policy.minimum_observed_coverage_rate) && policy.minimum_observed_coverage_rate >= 0 && policy.minimum_observed_coverage_rate <= 1
    && typeof policy.require_comparable_case_mix === "boolean" && typeof policy.require_complete_human_work_for_productivity === "boolean";
  if (!validPolicy) errors.push({ path: "$.policy", code: "invalid_policy", message: "Expected a valid application-owned demonstration policy." });
  if (packetCheck.valid && validPolicy && packet.policy_ref !== policy.policy_id) errors.push({ path: "$.policy_ref", code: "policy_mismatch", message: "Packet does not reference the loaded policy." });
  if (errors.length) return { status: "invalid", gates: [], blocked_actions: ["expand"], errors };

  return assessMeasurements(packet.metrics, packet.comparison.case_mix_comparable,
    packet.claims.some(claim => claim.kind === "productivity"), policy).checks;
}

// Internal to the two validated input paths. Policy is always application-owned.
// A local aggregate file has no synthetic packet, authored claims or model run.
export function assessMeasurements(metrics, comparable, assessProductivity, policy) {
  const quality = summarizeQuality(metrics);
  const work = summarizeHumanWork(metrics);
  const checks = measurementChecks(metrics, comparable, assessProductivity, policy, quality, work);
  return { quality, work, checks };
}

// At a whole percentage-point limit, compare integer counts before rounding.
// Imported group sizes can make the cross products exceed safe JS integers.
function withinDecline(baseline, candidate, limit) {
  const b = BigInt(baseline.observed), c = BigInt(candidate.observed);
  const difference = BigInt(baseline.successful) * c - BigInt(candidate.successful) * b;
  if (Number.isSafeInteger(limit)) return difference * 100n <= BigInt(limit) * b * c;
  // Reviewer targets are in hundredths of a point. Compare at the same
  // scale so an exact boundary remains inclusive even for 12-digit counts.
  if (Number(limit.toFixed(2)) === limit && Number.isSafeInteger(Math.round(limit * 100)))
    return difference * 10000n <= BigInt(Math.round(limit * 100)) * b * c;
  return Number(difference * 100n) / Number(b * c) <= limit;
}

function measurementChecks(metrics, comparable, assessProductivity, policy, quality, work) {
  const gates = [];
  function gate(id, status, message, rows = [], details = {}) {
    const ids = new Set(rows.map(row => row.metric_id));
    gates.push({ id, status, message, metric_ids: [...ids], source_refs: metrics.filter(metric => ids.has(metric.id)).flatMap(metric => metric.source_refs), ...details });
  }

  for (const slice of policy.required_slices) {
    const baseline = quality.rows.find(row => row.variant === "baseline" && row.slice === slice);
    const candidate = quality.rows.find(row => row.variant === "candidate" && row.slice === slice);
    const pair = [baseline, candidate].filter(Boolean);
    if (!baseline || !candidate) {
      gate(`slice:${slice}`, "unknown", `The required ${slice} comparison is missing a baseline or candidate row.`, pair);
      continue;
    }
    const coverageKnown = pair.every(row => row.coverage_rate !== null);
    gate(`coverage:${slice}`, !coverageKnown ? "unknown" : pair.every(row => row.coverage_rate >= policy.minimum_observed_coverage_rate) ? "pass" : "fail",
      !coverageKnown ? `Eligible/observed coverage is unavailable for ${slice}.` : `Both ${slice} rows must meet the configured observed-coverage requirement.`, pair,
      { required_coverage_rate: policy.minimum_observed_coverage_rate });
    gate(`quality:${slice}`, candidate.quality_rate === null ? "unknown" : candidate.quality_rate >= policy.minimum_candidate_quality_rate ? "pass" : "fail",
      `Candidate ${slice} quality is compared with the configured demonstration floor.`, [candidate],
      { observed_quality_rate: candidate.quality_rate, required_quality_rate: policy.minimum_candidate_quality_rate });
    const decline = baseline.quality_rate === null || candidate.quality_rate === null ? null : (baseline.quality_rate - candidate.quality_rate) * 100;
    const declineStatus = decline === null ? "unknown" : withinDecline(baseline, candidate, policy.maximum_subgroup_decline_pp) ? "pass" : "fail";
    const rounded = decline === null ? null : Number(decline.toFixed(8));
    // Do not round a rejected comparison down to the permitted limit in exports.
    const reported = declineStatus === "fail" && rounded <= policy.maximum_subgroup_decline_pp ? decline : rounded;
    gate(`decline:${slice}`, declineStatus,
      `The ${slice} observed decline must not exceed the configured percentage-point limit.`, pair,
      { observed_decline_pp: reported, maximum_decline_pp: policy.maximum_subgroup_decline_pp });
  }
  if (policy.require_comparable_case_mix) {
    const declared = comparable;
    gate("case_mix", declared === null ? "unknown" : declared ? "pass" : "fail",
      declared === true ? "The packet declares comparable case mix; evidence review must still assess that declaration." : "The packet does not establish comparable case mix.");
  }
  if (policy.require_complete_human_work_for_productivity && assessProductivity) {
    gate("human_work", work.status === "available" ? "pass" : "unknown",
      work.status === "available" ? "All reported human-work components are present; time differences remain observational." : "Missing human-work components prevent support for a total-productivity claim.", quality.rows);
  }
  return { status: gates.every(item => item.status === "pass") ? "pass" : "hold", gates,
    blocked_actions: gates.every(item => item.status === "pass") ? [] : ["expand"], errors: [],
    interpretation: "Only explicit demonstration criteria are checked. A pass does not verify source truth, semantic claim support, causal benefit, production permissions or investment suitability." };
}
