import type { AdaptiveReview, Pair } from "./adaptive";
import { bestCase, change, count, rate } from "./adaptive-review";
import { timeText } from "./adaptive-questions";

// Local only. Titles and details can include user-supplied column or group names.
export type Finding = {
  id: string;
  title: string;
  detail: string;
  sources: string[];
};

function direction(groups: Pair[]) {
  if (groups.length < 2) return 0;
  const signs = groups.map((g) => Math.sign(change(g) ?? 0));
  // Do not silently discard groups with an unknown result, tie or missing arm.
  return signs.every((s) => s === signs[0]) ? signs[0] : 0;
}

function reversal({
  primary,
  alternatives,
  overall,
  data,
}: AdaptiveReview): Finding | undefined {
  const sign = direction(primary.groups);
  if (!sign) return;
  const opposite = alternatives.filter((d) => direction(d.groups) === -sign);
  const totalReverses = Math.sign(change(overall) ?? 0) === -sign;
  if (!opposite.length && !totalReverses) return;
  const main =
    primary.groups.length === 2
      ? "both primary groups"
      : "all " + primary.groups.length + " primary groups";
  const first = opposite[0];
  const column = (i: number) =>
    data.columns[i].name.length > 64
      ? "CSV column " + (i + 1)
      : "“" + data.columns[i].name + "”";
  const comparison = first
    ? "in " +
      (first.groups.length === 2 ? "both" : "all " + first.groups.length) +
      " groups by " +
      column(first.column)
    : "overall";
  const context = first
    ? alternatives.length === 1
      ? "This extra breakdown is exploratory."
      : "Every group moved the other way in " +
        opposite.length +
        " of " +
        alternatives.length +
        " exploratory breakdowns."
    : "The overall rate combines groups with different shares of observed cases.";
  return {
    id: "breakdown-reversal",
    title:
      "Observed success " +
      (sign < 0 ? "fell" : "rose") +
      " in " +
      main +
      " but " +
      (sign < 0 ? "rose" : "fell") +
      " " +
      comparison,
    detail:
      context +
      " The checks use " +
      column(primary.column) +
      ". Changes in group mix or coverage can affect the comparison.",
    sources: [
      ...primary.groups,
      ...opposite.flatMap((d) => d.groups),
      overall,
    ].map((p) => p.id),
  };
}

// Use the last seven calendar days of pilot data, never the last seven rows.
// Coarser bins and undated cases cannot establish a precise weekly comparison.
function lateGaps({ timeline, overall }: AdaptiveReview): Finding | undefined {
  const periods = timeline.filter((p) => p.candidate);
  const pilot = overall.candidate;
  if (
    !pilot ||
    pilot.unresolved < 2 ||
    !periods.length ||
    periods.some((p) => !/^\d{4}-\d\d-\d\d$/.test(p.label))
  )
    return;
  const end = periods[periods.length - 1].label;
  const since = Date.parse(end) - 6 * 86400000;
  if (Date.parse(periods[0].label) >= since) return;
  const week = periods.filter((p) => Date.parse(p.label) >= since);
  const cases = week.reduce((n, p) => n + p.candidate!.eligible, 0);
  const missing = week.reduce((n, p) => n + p.candidate!.unresolved, 0);
  const earlier = pilot.eligible - cases;
  const prior = pilot.unresolved - missing;
  // A majority of gaps alone could just reflect a busy week. Require a higher
  // missing rate too, using exact count comparisons at the upload limits.
  if (
    missing <= prior ||
    BigInt(missing) * BigInt(earlier) <= BigInt(prior) * BigInt(cases)
  )
    return;
  const from = new Date(since).toISOString().slice(0, 10);
  return {
    id: "unresolved-window",
    title:
      (prior
        ? count(missing) + " of " + count(pilot.unresolved)
        : missing === 2
          ? "Both"
          : "All " + count(missing)) +
      " unresolved pilot cases fall in the last seven days",
    detail:
      "From " +
      from +
      " through " +
      end +
      ", " +
      count(missing) +
      " of " +
      count(cases) +
      " eligible pilot cases lack outcomes, compared with " +
      count(prior) +
      " of " +
      count(earlier) +
      " earlier.",
    sources: [
      ...week.filter((p) => p.candidate!.unresolved),
      ...week.filter((p) => !p.candidate!.unresolved),
      ...periods.filter((p) => Date.parse(p.label) < since),
      overall,
    ].map((p) => p.id),
  };
}

function remainingFloor({
  primary,
  criteria,
}: AdaptiveReview): Finding | undefined {
  const target = Math.round(criteria.floor * 100) / 10000;
  const groups = primary.groups
    .filter((g) => g.candidate?.unresolved && bestCase(g.candidate) < target)
    .sort((a, b) => bestCase(a.candidate!) - bestCase(b.candidate!));
  if (!groups.length) return;
  const first = groups[0],
    row = first.candidate!;
  const peak = bestCase(row);
  const label =
    first.label.length > 64
      ? "G" + (primary.groups.indexOf(first) + 1)
      : "“" + first.label + "”";
  const subject =
    groups.length === 1 ? label : count(groups.length) + " primary groups";
  // Explain a near miss using integer counts when both rates round alike.
  const ceiling =
    rate(peak) === rate(target)
      ? count(row.successful + row.unresolved) +
        " successes in " +
        count(row.eligible)
      : rate(peak);
  return {
    id: "best-case-floor",
    title:
      subject + " would still miss the " + criteria.floor + "% success target",
    detail:
      "Across the full pilot, even if " +
      (row.unresolved === 1
        ? "the unresolved case succeeded"
        : "all " + count(row.unresolved) + " unresolved cases succeeded") +
      " in " +
      label +
      ", that group would reach " +
      ceiling +
      ", below your " +
      criteria.floor +
      "% floor.",
    sources: groups.map((g) => g.id),
  };
}

function timeReversal({
  overall,
  primary,
  standardized,
}: AdaptiveReview): Finding | undefined {
  const base = overall.baseline?.minutes_per_eligible_case;
  const pilot = overall.candidate?.minutes_per_eligible_case;
  const fixed = standardized.minutes_per_eligible_case;
  if (
    primary.groups.length < 2 ||
    base == null ||
    pilot == null ||
    fixed == null
  )
    return;
  // Avoid surfacing an apparent difference below the displayed precision.
  const shown = (n: number) => Number(n.toFixed(2));
  if ((shown(pilot) - shown(base)) * (shown(fixed) - shown(base)) >= 0) return;
  return {
    id: "time-reversal",
    title:
      pilot < base
        ? "Staff time fell overall but rises at the baseline mix"
        : "Staff time rose overall but falls at the baseline mix",
    detail:
      "Per eligible case, the baseline took " +
      timeText(overall.baseline) +
      " and the pilot took " +
      timeText(overall.candidate) +
      ". Weighting pilot times by baseline group shares gives an estimated " +
      fixed.toFixed(2) +
      " min per case.",
    sources: [overall, ...primary.groups].map((g) => g.id),
  };
}

export function discover(study: AdaptiveReview): Finding[] {
  const findings: Finding[] = [];
  const quality = reversal(study),
    gaps = lateGaps(study),
    floor = remainingFloor(study),
    time = timeReversal(study);
  if (quality) findings.push(quality);
  if (gaps && floor) {
    findings.push({
      ...gaps,
      detail: gaps.detail + " " + floor.detail,
      sources: [...gaps.sources, ...floor.sources],
    });
  } else if (gaps || floor) findings.push(gaps ?? floor!);
  if (time) findings.push(time);
  return findings;
}
