import packetSchema from "../contracts/evidence_packet.schema.json" with { type: "json" };
import reviewSchema from "../contracts/review.schema.json" with { type: "json" };
import { validateAgainstSchema } from "./schema-validation.mjs";

const issue = (errors, path, code, message) => errors.push({ path, code, message });
const refKey = ref => `${ref.source_id}\u0000${ref.span_id}`;

export function sourceIndex(packet) {
  return new Map((packet.sources ?? []).flatMap(source => (source.spans ?? []).map(span => [refKey({ source_id: source.id, span_id: span.id }), { source, span }])));
}

function unique(values, path, errors, label = "identifier") {
  const seen = new Set();
  values.forEach((value, index) => {
    if (seen.has(value)) issue(errors, `${path}[${index}]`, "duplicate_id", `Duplicate ${label}: ${value}.`);
    seen.add(value);
  });
}

function checkRef(ref, path, index, errors) {
  if (!index.has(refKey(ref))) issue(errors, path, "unresolved_source_ref", "Source reference does not resolve to a span in this packet.");
}

/** Structural checks and explicit numeric/identity invariants, never semantic truth. */
export function validatePacket(packet) {
  const errors = validateAgainstSchema(packet, packetSchema);
  if (errors.length) return { valid: false, errors };
  unique(packet.sources.map(source => source.id), "$.sources", errors);
  packet.sources.forEach((source, index) => unique(source.spans.map(span => span.id), `$.sources[${index}].spans`, errors));
  unique(packet.claims.map(claim => claim.id), "$.claims", errors);
  unique(packet.metrics.map(metric => metric.id), "$.metrics", errors);
  unique(packet.metrics.map(metric => `${metric.variant}/${metric.slice}`), "$.metrics", errors, "variant/slice row");
  const sources = sourceIndex(packet);
  packet.claims.forEach((claim, index) => checkRef(claim.source_ref, `$.claims[${index}].source_ref`, sources, errors));
  packet.metrics.forEach((metric, index) => {
    const path = `$.metrics[${index}]`;
    if (metric.successful > metric.observed) issue(errors, path, "successful_exceeds_observed", "Successful cases cannot exceed observed cases.");
    if (metric.observed > metric.eligible) issue(errors, path, "observed_exceeds_eligible", "Observed cases cannot exceed eligible cases.");
    if (metric.unresolved !== metric.eligible - metric.observed) issue(errors, `${path}.unresolved`, "unresolved_mismatch", "Unresolved must equal eligible minus observed.");
    metric.source_refs.forEach((ref, n) => checkRef(ref, `${path}.source_refs[${n}]`, sources, errors));
    if (metric.human_minutes && !Number.isFinite(Object.values(metric.human_minutes).reduce((sum, value) => sum + (value ?? 0), 0))) issue(errors, `${path}.human_minutes`, "human_minutes_overflow", "Human-work components exceed finite calculation range.");
  });
  for (const variant of ["baseline", "candidate"]) {
    const group = packet.metrics.filter(metric => metric.variant === variant);
    for (const key of ["eligible", "observed", "successful", "unresolved"]) {
      if (!Number.isSafeInteger(group.reduce((sum, metric) => sum + metric[key], 0))) issue(errors, "$.metrics", "aggregate_count_overflow", `The ${variant} ${key} total exceeds safe whole-number range.`);
    }
    if (!Number.isFinite(group.reduce((sum, metric) => sum + Object.values(metric.human_minutes ?? {}).reduce((subtotal, value) => subtotal + (value ?? 0), 0), 0))) issue(errors, "$.metrics", "human_minutes_overflow", "Aggregate human-work minutes exceed finite calculation range.");
  }
  packet.economics.source_refs.forEach((ref, index) => checkRef(ref, `$.economics.source_refs[${index}]`, sources, errors));
  if (packet.comparison.period_start > packet.comparison.period_end) issue(errors, "$.comparison", "period_order", "The comparison start date must not follow the end date.");
  return { valid: errors.length === 0, errors };
}

/** Checks review shape, packet binding and source/claim references; citations are not fact-checks. */
export function validateReview(review, packet) {
  const errors = validateAgainstSchema(review, reviewSchema);
  const packetValidation = validatePacket(packet);
  if (!packetValidation.valid) issue(errors, "$.packet", "invalid_packet", "The evidence packet must pass validation before a review can be accepted.");
  if (errors.length) return { valid: false, errors, semantic_support_checked: false };
  if (review.packet_id !== packet.packet_id) issue(errors, "$.packet_id", "packet_mismatch", "Review belongs to another packet.");
  if (review.packet_version !== packet.packet_version) issue(errors, "$.packet_version", "version_mismatch", "Review belongs to another packet version.");
  unique(review.findings.map(finding => finding.id), "$.findings", errors);
  unique(review.findings.map(finding => finding.claim_id), "$.findings", errors, "reviewed claim");
  const claims = new Set(packet.claims.map(claim => claim.id));
  const reviewed = new Set(review.findings.map(finding => finding.claim_id));
  for (const claim of claims) if (!reviewed.has(claim)) issue(errors, "$.findings", "claim_not_reviewed", `Claim ${claim} needs a finding, including an unresolved finding when appropriate.`);
  const sources = sourceIndex(packet);
  review.findings.forEach((finding, index) => {
    const path = `$.findings[${index}]`;
    if (!claims.has(finding.claim_id)) issue(errors, `${path}.claim_id`, "unknown_claim", "Finding refers to an unknown claim.");
    for (const kind of ["supports", "contradicts"]) finding[kind].forEach((ref, n) => checkRef(ref, `${path}.${kind}[${n}]`, sources, errors));
    if (finding.status === "supported" && finding.supports.length === 0) issue(errors, `${path}.supports`, "support_ref_required", "A supported finding requires an actual source reference.");
    if (finding.status === "contradicted" && finding.contradicts.length === 0) issue(errors, `${path}.contradicts`, "contradiction_ref_required", "A contradicted finding requires an actual source reference.");
  });
  if (review.provenance.mode === "scripted_example" && review.provenance.model_id !== null) issue(errors, "$.provenance.model_id", "scripted_model_id", "Scripted examples must not impersonate a live model.");
  if (review.provenance.mode === "live_model" && !review.provenance.model_id) issue(errors, "$.provenance.model_id", "live_model_id_required", "Live runs must identify the model used.");
  return { valid: errors.length === 0, errors, semantic_support_checked: false };
}
