import type { Criteria, Dataset, Pair } from "./adaptive";
import { count, rate, type Study } from "./adaptive-review";
import {
  blankValue,
  lowerIsBetter,
  models,
  valueRecord,
  type ValueDraft,
} from "./business-value";
import { parseScenario, type ScenarioFields } from "./decision";
import type { ReviewWorkspace } from "./workspace";
import { guideStudy } from "./guide-study";
import { checkIdentifiers } from "./guide-evidence";
import { computeEconomics, type QualityRow } from "./index";
import { discover } from "./pilot-discovery";
import { scenarioError } from "./pilot-review";

type Insight = { label: string; detail: string };
export type InsightStudy = Study | ReviewWorkspace;

// Datasets are immutable per import. Cache only a count and example line numbers,
// never the per-ID map, so a financial edit does not rescan the source file.
const idIssues = new WeakMap<Dataset, ReturnType<typeof checkIdentifiers>>();
function identities(study: InsightStudy) {
  if (!("data" in study) || study.mapping.mode === "totals")
    return "Check that group totals cover distinct cases. Overlap cannot be detected from totals.";
  const { data } = study;
  if (!idIssues.has(data)) idIssues.set(data, checkIdentifiers(data));
  const issues = idIssues.get(data);
  if (!issues)
    return "Confirm each row represents one case. Unique identifiers alone cannot establish that.";
  const examples = issues.example ? " (" + issues.example + ")" : "";
  return (
    "In " +
    issues.name +
    ", repeated entries total " +
    count(issues.repeated) +
    examples +
    " and blanks total " +
    count(issues.missing) +
    ". Check for double counting. All rows are included."
  );
}

export function readiness(study: InsightStudy): Insight[] {
  const {
    primary: { groups },
    overall: { baseline, candidate },
    initiative: { comparable: mix },
  } = guideStudy(study);
  const observed = (r: QualityRow | null) =>
    r
      ? count(r.observed) +
        " of " +
        count(r.eligible) +
        " observed (" +
        count(r.unresolved) +
        " unresolved)"
      : "no cases";
  let composition =
    mix === null
      ? "Comparability is unconfirmed."
      : mix
        ? "The case mix is marked as comparable."
        : "The case mix is marked as different.";
  if (groups.length > 1 && baseline && candidate) {
    const changes = groups.map((g) => ({
      label: g.label,
      before: (g.baseline?.eligible ?? 0) / baseline.eligible,
      after: (g.candidate?.eligible ?? 0) / candidate.eligible,
    }));
    const [shift] = changes.sort(
      (a, b) => Math.abs(b.after - b.before) - Math.abs(a.after - a.before),
    );
    if (rate(shift.before) !== rate(shift.after))
      composition +=
        " The share of eligible cases in “" +
        shift.label +
        "” changed from " +
        rate(shift.before) +
        " to " +
        rate(shift.after) +
        ".";
  }
  const findings = "data" in study ? discover(study) : [];
  const gap = findings.find((f) => f.id === "unresolved-window");
  const reversed = findings.find((f) => f.id === "breakdown-reversal");
  let timing =
    "packet" in study
      ? "The comparison runs from " +
        study.packet.comparison.period_start +
        " through " +
        study.packet.comparison.period_end +
        ". The totals do not show dates for individual cases."
      : "No date breakdown. The timing of any gaps is unknown.";
  if ("data" in study && study.timeline.length) {
    const undated = study.timeline.find((g) => g.label === "Unknown date");
    const missing =
      (undated?.baseline?.eligible ?? 0) + (undated?.candidate?.eligible ?? 0);
    timing = missing
      ? count(missing) +
        (missing === 1
          ? " eligible case has no date."
          : " eligible cases have no date.") +
        " Review the undated rows."
      : "Dates are recorded for all cases. Check the periods covered in Evidence.";
    if (gap)
      timing =
        gap.title +
        (missing ? ". " + timing : ". Check the affected dates in Evidence.");
  }
  const checkedTime = study.checks.gates.some((g) => g.id === "human_work");
  const unmatched = groups.filter((g) => !g.baseline || !g.candidate).length;
  return [
    {
      label: "Outcome coverage",
      detail:
        "Baseline · " +
        observed(baseline) +
        ". Pilot · " +
        observed(candidate) +
        ".",
    },
    { label: "Case mix", detail: composition },
    ...(reversed
      ? [
          {
            label: "Grouping effect",
            detail:
              reversed.title +
              ". Compare the underlying counts before relying on the overall result.",
          },
        ]
      : []),
    { label: "Case counting", detail: identities(study) },
    { label: "Timing", detail: timing },
    {
      label: "Staff time",
      detail: !checkedTime
        ? "No time measure selected. Productivity is unknown."
        : study.work.difference_minutes_per_case === null
          ? "Incomplete staff time prevents a total workload comparison."
          : "Time totals are available for both processes. Verify that review, corrections and fallback are included.",
    },
    {
      label: "Decision limits",
      detail:
        study.checks.status === "pass"
          ? "packet" in study
            ? "The illustrative checks pass only for the proposed scope. Approval remains with the reviewer."
            : "The selected checks pass. Verify source accuracy and scope before deciding."
          : (unmatched
              ? "Groups missing a comparison · " + count(unmatched) + ". "
              : "") +
            "Expansion is blocked. Review the unmet or unknown checks before deciding.",
    },
  ];
}

// Invert the configured checks at full pilot coverage and a fixed observed
// baseline. Cross products exceed safe integers on supported 12-digit totals.
const scale = 10_000n;
const ceiling = (n: bigint, d: bigint) => (n > 0n ? (n + d - 1n) / d : 0n);
const hundredths = (n: number) => BigInt(Math.round(n * 100));
function required(n: number, percent: number) {
  return Number(ceiling(BigInt(n) * hundredths(percent), scale));
}
function groupLimit({ label, baseline: b, candidate: c }: Pair, t: Criteria) {
  if (!b || !c)
    return {
      label,
      priority: 1,
      detail:
        "Add the missing " +
        (!b ? "baseline" : "pilot") +
        " comparison. A change cannot be measured yet.",
    };
  const text: string[] = [];
  const floor = required(c.eligible, t.floor);
  const decline = b.observed
    ? Number(
        ceiling(
          BigInt(c.eligible) *
            (BigInt(b.successful) * scale -
              BigInt(b.observed) * hundredths(t.decline)),
          BigInt(b.observed) * scale,
        ),
      )
    : 0;
  const needed = Math.max(floor, decline);
  const best = c.successful + c.unresolved;
  if (!b.observed)
    text.push(
      "Baseline quality is unknown. The decline check needs observed baseline outcomes.",
    );
  if (!c.observed)
    text.push("Pilot quality is unknown. Obtain observed pilot outcomes.");
  text.push(
    "With complete pilot outcomes, the " +
      (b.observed ? "two quality checks" : "success floor") +
      " would require at least " +
      count(needed) +
      (needed === 1 ? " success in " : " successes in ") +
      count(c.eligible) +
      (c.eligible === 1 ? " case." : " cases."),
  );
  if (c.unresolved) {
    const need = Math.max(needed - c.successful, 0);
    if (best < needed) {
      text.push(
        (c.unresolved === 1
          ? "Even if the unresolved case succeeded"
          : "Even if all " +
            count(c.unresolved) +
            " unresolved outcomes succeeded") +
          ", the maximum is " +
          count(best) +
          " (" +
          rate(best / c.eligible) +
          "), still " +
          count(needed - best) +
          " short.",
      );
    } else if (need) {
      text.push(
        c.unresolved === 1
          ? "The unresolved pilot case would need to succeed."
          : "At least " +
              count(need) +
              " of the " +
              count(c.unresolved) +
              " unresolved pilot outcomes would need to succeed.",
      );
    } else text.push("Known successes already cover that count.");
  } else text.push("Observed successes · " + count(c.successful) + ".");
  const baseGap = Math.max(required(b.eligible, t.coverage) - b.observed, 0);
  const pilotGap = Math.max(required(c.eligible, t.coverage) - c.observed, 0);
  if (baseGap || pilotGap)
    text.push(
      "More outcomes needed for coverage alone · " +
        count(baseGap) +
        " baseline and " +
        count(pilotGap) +
        " pilot.",
    );
  return {
    label,
    detail: text.join(" "),
    priority:
      best < needed
        ? 0
        : !b.observed || !c.observed || baseGap || pilotGap
          ? 1
          : c.unresolved || b.unresolved
            ? 2
            : 3,
  };
}

function breakEven(fields: ScenarioFields, draft: ValueDraft) {
  const missing =
    "Break-even is unknown. Complete the selected model’s assumptions.";
  const invalid = "Correct the highlighted assumptions to check break-even.";
  const record = valueRecord(draft);
  if (!record) {
    if (scenarioError(fields)) return invalid;
    const result = computeEconomics(parseScenario(fields));
    if (result.status !== "available") return missing;
    if (result.break_even_status === "unattainable")
      return "Even 100% useful realization cannot cover monthly cost at this capacity.";
    if (result.break_even_realization_rate === null)
      return result.value_less_incremental_cost === 0
        ? "Both modeled capacity and cost are zero. No realization threshold applies."
        : "There is no modeled capacity to cover the monthly cost.";
    return (
      "At the current volume, time and hourly value, monthly cost is covered at approximately " +
      rate(result.break_even_realization_rate) +
      " useful realization."
    );
  }
  if (record.status === "invalid") return invalid;
  const { volume, baseline, unit_value_usd, monthly_cost_usd } =
    record.assumptions;
  if (
    record.status !== "available" ||
    volume === null ||
    baseline === null ||
    unit_value_usd === null ||
    monthly_cost_usd === null
  )
    return missing;
  if (!unit_value_usd || !volume)
    return monthly_cost_usd
      ? "At zero volume or zero unit value, performance alone cannot cover this cost."
      : "With no modeled benefit or cost, there is no performance threshold.";
  // Match valueRecord's input steps: whole units for throughput, 0.0001
  // percentage points for other rates, and cents for monetary assumptions.
  const cost = hundredths(monthly_cost_usd),
    unit = hundredths(unit_value_usd);
  if (record.model === "throughput") {
    const target = BigInt(Math.min(volume, baseline)) + ceiling(cost, unit);
    return target > volume
      ? "Demand limits the extra units. Even serving all demand cannot cover this cost."
      : "At this demand and unit value, pilot capacity must reach " +
          count(Number(target)) +
          " units per month to cover cost.";
  }
  const lower = lowerIsBetter(record.model);
  const delta = ceiling(cost * 1_000_000n, unit * BigInt(volume));
  const threshold =
    BigInt(Math.round(baseline * 10000)) + (lower ? -delta : delta);
  if (threshold < 0n || threshold > 1_000_000n)
    return "No pilot rate between 0% and 100% covers this cost at the current volume and unit value.";
  const measure = models[record.model].measure.replace(" (%)", "");
  return (
    "At this volume and unit value, covering monthly cost requires a pilot " +
    measure +
    " of " +
    (lower ? "at most " : "at least ") +
    Number(threshold) / 10000 +
    "%."
  );
}
export function sensitivity(
  study: InsightStudy,
  fields: ScenarioFields,
  valueDraft: ValueDraft = blankValue,
): Insight[] {
  const {
    primary: { groups },
    criteria: t,
    initiative,
  } = guideStudy(study);
  const rows = groups
    .map((g) => {
      const suffix = ":" + ("data" in study ? g.id : g.label);
      const flagged = study.checks.gates.some(
        (gate) => gate.status !== "pass" && gate.id.endsWith(suffix),
      );
      return { ...groupLimit(g, t), flagged };
    })
    .sort(
      (a, b) =>
        Number(b.flagged) - Number(a.flagged) || a.priority - b.priority,
    );
  const limit = Math.max(3, rows.filter((r) => r.flagged).length);
  const entries: Insight[] = [
    {
      label: "Evidence targets",
      detail:
        "Each group needs at least " +
        t.floor +
        "% pilot success, at most " +
        t.decline +
        " percentage points of decline and at least " +
        t.coverage +
        "% coverage in both processes. The scenarios below hold observed baseline rates fixed.",
    },
    ...rows.slice(0, limit).map(({ label, detail }) => ({ label, detail })),
  ];
  if (rows.length > limit)
    entries.push({
      label: "Other groups",
      detail:
        "Showing " +
        limit +
        " of " +
        count(rows.length) +
        " groups. Check every group in Evidence.",
    });
  if (initiative.comparable !== true)
    entries.push({
      label: "Comparability",
      detail:
        "Repeat with a comparable case mix or establish comparability before expanding.",
    });
  if (
    study.checks.gates.some((g) => g.id === "human_work" && g.status !== "pass")
  )
    entries.push({
      label: "Missing work",
      detail:
        "Obtain complete staff time including review, correction and fallback.",
    });
  entries.push({
    label: "Modeled break-even",
    detail: breakEven(fields, "data" in study ? valueDraft : blankValue),
  });
  return entries;
}
