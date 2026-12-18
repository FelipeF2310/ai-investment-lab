import { validatePacket } from "./validation.mjs";

const VARIANTS = ["baseline", "candidate"];
const COMPONENTS = ["handling", "review", "correction", "fallback"];
const divide = (n, d) => d > 0 ? n / d : null;

function qualityRow(metric) {
  const { eligible, observed, successful, unresolved } = metric;
  return { metric_id: metric.id, variant: metric.variant, slice: metric.slice, eligible, observed, successful, unresolved,
    quality_rate: divide(successful, observed), coverage_rate: divide(observed, eligible) };
}

export function computeQuality(packet) {
  const check = validatePacket(packet);
  if (!check.valid) return { status: "invalid", errors: check.errors, rows: [], totals: { baseline: null, candidate: null } };
  return summarizeQuality(packet.metrics);
}

// Callers validate either the approved packet or the aggregate CSV first.
export function summarizeQuality(metrics) {
  const rows = metrics.map(qualityRow);
  const totals = Object.fromEntries(VARIANTS.map(variant => {
    const group = rows.filter(row => row.variant === variant);
    if (!group.length) return [variant, null];
    const sums = Object.fromEntries(["eligible", "observed", "successful", "unresolved"].map(key => [key, group.reduce((sum, row) => sum + row[key], 0)]));
    return [variant, { variant, ...sums, quality_rate: divide(sums.successful, sums.observed), coverage_rate: divide(sums.observed, sums.eligible), included_slices: group.map(row => row.slice) }];
  }));
  const anyObserved = rows.some(row => row.observed > 0);
  const full = rows.length > 0 && VARIANTS.every(variant => totals[variant] !== null) && rows.every(row => row.observed > 0 && row.observed === row.eligible);
  return { status: !anyObserved ? "unavailable" : full ? "available" : "partial", rows, totals, errors: [],
    interpretation: "Quality uses observed cases; coverage uses eligible cases. Missing slices are checked separately by the policy. No statistical or causal conclusion is computed." };
}

export function computeHumanWork(packet) {
  const check = validatePacket(packet);
  if (!check.valid) return { status: "invalid", errors: check.errors, rows: [], totals: { baseline: null, candidate: null }, difference_minutes_per_case: null };
  return summarizeHumanWork(packet.metrics);
}

export function summarizeHumanWork(metrics) {
  const rows = metrics.map(metric => {
    const missing_components = COMPONENTS.filter(key => metric.human_minutes?.[key] === null || metric.human_minutes?.[key] === undefined);
    const known_component_minutes = COMPONENTS.reduce((sum, key) => sum + (metric.human_minutes?.[key] ?? 0), 0);
    const total_minutes = missing_components.length ? null : known_component_minutes;
    return { metric_id: metric.id, variant: metric.variant, slice: metric.slice, eligible: metric.eligible, total_minutes,
      known_component_minutes, minutes_per_eligible_case: total_minutes === null ? null : divide(total_minutes, metric.eligible), missing_components };
  });
  const totals = Object.fromEntries(VARIANTS.map(variant => {
    const group = rows.filter(row => row.variant === variant);
    if (!group.length) return [variant, null];
    const eligible = group.reduce((sum, row) => sum + row.eligible, 0);
    const complete = group.every(row => row.total_minutes !== null);
    const total_minutes = complete ? group.reduce((sum, row) => sum + row.total_minutes, 0) : null;
    return [variant, { variant, eligible, total_minutes, minutes_per_eligible_case: total_minutes === null ? null : divide(total_minutes, eligible),
      missing_components: group.flatMap(row => row.missing_components.map(component => `${row.slice}.${component}`)) }];
  }));
  const baseline = totals.baseline?.minutes_per_eligible_case ?? null;
  const candidate = totals.candidate?.minutes_per_eligible_case ?? null;
  const bothAvailable = baseline !== null && candidate !== null;
  const anyAvailable = rows.some(row => row.minutes_per_eligible_case !== null);
  return { status: bothAvailable ? "available" : anyAvailable ? "partial" : "unavailable", rows, totals, errors: [],
    difference_minutes_per_case: bothAvailable ? baseline - candidate : null,
    interpretation: "Minutes include all eligible cases and all four components. A positive difference means less reported candidate time; it is not causal savings. Known component sums are never presented as complete totals." };
}

export function computeEconomics(inputs) {
  const fields = ["monthly_cases", "minutes_saved_per_case", "hourly_value", "monthly_incremental_cost", "realization_rate"];
  const missing_fields = fields.filter(key => inputs?.[key] === null || inputs?.[key] === undefined);
  const errors = [];
  for (const key of fields) {
    const value = inputs?.[key];
    if (value === null || value === undefined) continue;
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) errors.push({ field: key, code: "invalid_nonnegative_number", message: "Enter a finite nonnegative number." });
    else if (key === "monthly_cases" && !Number.isSafeInteger(value)) errors.push({ field: key, code: "invalid_integer", message: "Monthly case volume must be a safe whole number." });
    else if (key === "realization_rate" && value > 1) errors.push({ field: key, code: "invalid_rate", message: "Realization must be between 0 and 1." });
  }
  const empty = { released_hours: null, potential_capacity_value: null, realized_capacity_value: null, value_less_incremental_cost: null, break_even_realization_rate: null, break_even_status: "unavailable" };
  if (errors.length) return { status: "invalid", ...empty, missing_fields, errors };
  if (missing_fields.length) return { status: "unavailable", ...empty, missing_fields, errors };
  const released_hours = inputs.monthly_cases * inputs.minutes_saved_per_case / 60;
  const potential_capacity_value = released_hours * inputs.hourly_value;
  const realized_capacity_value = potential_capacity_value * inputs.realization_rate;
  const value_less_incremental_cost = realized_capacity_value - inputs.monthly_incremental_cost;
  if (![released_hours, potential_capacity_value, realized_capacity_value, value_less_incremental_cost].every(Number.isFinite)) {
    return { status: "invalid", ...empty, missing_fields, errors: [{ field: "economics", code: "overflow", message: "Inputs exceed finite calculation range." }] };
  }
  const break_even_realization_rate = potential_capacity_value > 0 ? inputs.monthly_incremental_cost / potential_capacity_value : null;
  if (break_even_realization_rate !== null && !Number.isFinite(break_even_realization_rate)) return { status: "invalid", ...empty, missing_fields, errors: [{ field: "economics", code: "overflow", message: "Break-even exceeds finite calculation range." }] };
  const break_even_status = break_even_realization_rate === null ? "not_applicable" : break_even_realization_rate > 1 ? "unattainable" : "available";
  return { status: "available", released_hours, potential_capacity_value, realized_capacity_value, value_less_incremental_cost,
    break_even_realization_rate, break_even_status, missing_fields, errors,
    interpretation: "Assumption-based capacity valuation, not verified cash savings. Break-even is undefined when potential capacity value is zero; a rate above 1 cannot be achieved within the modeled realization range." };
}
