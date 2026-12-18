import { assessMeasurements } from "../../../core/policy.mjs";
import {
  summarizeQuality,
  summarizeHumanWork,
} from "../../../core/calculations.mjs";
import type { Metric, QualityRow, WorkRow, PolicyResult } from "./index";
import type { Analysis, Arm, Dataset, Definition, Pair } from "./adaptive";

const arms = ["baseline", "candidate"] as const;
const components = ["handling", "review", "correction", "fallback"] as const;
const maxGroups = 30;
const countLimit = 999_999_999_999;
const dateMs = 86400000;
type Tally = {
  indices: number[];
  eligible: number;
  observed: number;
  successful: number;
  // Integer thousandths keep results invariant under row reordering.
  minutes: (number | null)[];
};
type Bucket = Record<Arm, Tally>;
type Dimension = Map<string, Bucket>;

function validate(
  data: Dataset,
  { mapping: m, criteria, initiative }: Definition,
) {
  if (!["records", "totals"].includes(m.mode))
    throw Error("Choose individual cases or group totals.");
  const active = new Set<number>();
  function map(index: number, role: string, required = true) {
    if (index === -1 && !required) return;
    if (!Number.isInteger(index) || !data.columns[index])
      throw Error("Select a column for " + role + ".");
    if (active.has(index))
      throw Error(
        "Use a separate column for " +
          role +
          ". The selected column is already in use.",
      );
    active.add(index);
  }
  map(m.variant, "the process");
  if (!m.baseline.trim() || !m.candidate.trim() || m.baseline === m.candidate)
    throw Error("Choose two different values for the baseline and pilot.");
  const classes = new Map<string, "successes" | "failures" | "unresolved">();
  if (m.mode === "records") {
    map(m.outcome, "the outcome");
    const column = data.columns[m.outcome];
    if (column.truncated)
      throw Error("Use an outcome with at most 100 distinct values.");
    for (const kind of ["successes", "failures", "unresolved"] as const)
      for (const value of m[kind]) {
        if (classes.has(value) || !column.values.includes(value))
          throw Error("Classify each nonblank outcome value exactly once.");
        classes.set(value, kind);
      }
    if (classes.size !== column.values.length)
      throw Error("Classify every outcome as success, failure or unresolved.");
  } else {
    map(m.eligible, "eligible cases");
    map(m.observed, "observed cases");
    map(m.successful, "successful cases");
  }
  map(m.group, "the primary group", false);
  map(m.date, "the date", false);
  map(m.totalMinutes, "total staff minutes", false);
  const hasComponents = components.some((k) => m[k] !== -1);
  if (m.totalMinutes !== -1 && hasComponents)
    throw Error("Use either total minutes or the four components, not both.");
  for (const k of components) map(m[k], k + " minutes", false);
  if (![true, false, null].includes(initiative.comparable))
    throw Error("Check the case mix answer.");
  for (const n of [criteria.floor, criteria.decline, criteria.coverage])
    if (!Number.isFinite(n) || n < 0 || n > 100 || Number(n.toFixed(2)) !== n)
      throw Error(
        "Use criteria from 0 to 100 with at most two decimal places.",
      );
  const other: number[] = [];
  data.columns.forEach((c, i) => {
    const size = c.values.length + Number(c.missing > 0);
    if (
      other.length < 5 &&
      !active.has(i) &&
      c.kind === "text" &&
      !c.truncated &&
      size >= 2 &&
      size <= maxGroups &&
      !/(^|[^a-z])(id|email|name|phone|address|notes?|description|comment|identifier)([^a-z]|$)/i.test(
        c.name,
      ) &&
      c.values.every((x) => x.length <= 100)
    )
      other.push(i);
  });
  return { classes, other, assessTime: hasComponents || m.totalMinutes !== -1 };
}

function dateNumber(raw: string, line: number) {
  const day = raw.length === 10 ? Date.parse(raw) : NaN;
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(raw) ||
    !Number.isFinite(day) ||
    new Date(day).toISOString().slice(0, 10) !== raw
  )
    throw Error(
      "Line " +
        line +
        " needs a real date in YYYY-MM-DD format or a blank. Check the date mapping.",
    );
  return day / dateMs;
}

async function yieldToBrowser(signal?: AbortSignal) {
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  signal?.throwIfAborted();
}

// Keep daily detail for up to 30 dates. For longer series use contiguous
// ranges anchored at the earliest date. Blank dates get their own bucket.
async function dateBuckets(
  data: Dataset,
  column: number,
  signal?: AbortSignal,
) {
  if (column < 0) return;
  const col = data.columns[column];
  if (
    !col.truncated &&
    col.values.length + Number(col.missing > 0) <= maxGroups
  ) {
    // The importer already validated every nonblank date in a date column.
    // A reviewer may manually select a different text column.
    if (col.kind !== "date") {
      const dates = new Set<string>();
      for (let i = 0; i < data.rows.length; i++) {
        const raw = data.rows[i][column].trim();
        if (raw && !dates.has(raw)) {
          dateNumber(raw, data.lines[i]);
          dates.add(raw);
        }
      }
    }
    return (i: number) => data.rows[i][column].trim();
  }
  const days = new Float64Array(data.rows.length);
  let first = Infinity,
    last = -Infinity;
  for (let i = 0; i < data.rows.length; i++) {
    if (i % 16384 === 0) await yieldToBrowser(signal);
    const raw = data.rows[i][column].trim();
    if (!raw) {
      days[i] = NaN;
      continue;
    }
    const day = (days[i] = dateNumber(raw, data.lines[i]));
    first = Math.min(first, day);
    last = Math.max(last, day);
  }
  const width = Math.ceil(
    (last - first + 1) / (maxGroups - Number(col.missing > 0)),
  );
  const iso = (day: number) =>
    new Date(day * dateMs).toISOString().slice(0, 10);
  const labels = Array.from(
    { length: Math.ceil((last - first + 1) / width) },
    (_, i) => {
      const start = first + i * width;
      return iso(start) + " – " + iso(Math.min(last, start + width - 1));
    },
  );
  return (i: number) =>
    Number.isNaN(days[i]) ? "" : labels[Math.floor((days[i] - first) / width)];
}

function parseCount(row: string[], col: number, line: number, field: string) {
  const value = row[col].trim();
  if (!/^\d{1,12}$/.test(value))
    throw Error(
      "Line " +
        line +
        ", " +
        field +
        " needs a nonnegative whole number of up to 12 digits.",
    );
  return Number(value);
}

function parseMinutes(row: string[], col: number, line: number, field: string) {
  if (col === -1) return null;
  const value = row[col].trim();
  if (!value) return null;
  if (!/^\d{1,12}(?:\.\d{1,3})?$/.test(value))
    throw Error(
      "Line " +
        line +
        ", " +
        field +
        " minutes needs a nonnegative decimal with at most 12 digits and 3 decimal places, or a blank.",
    );
  return Math.round(Number(value) * 1000);
}

function empty(): Tally {
  return {
    indices: [],
    eligible: 0,
    observed: 0,
    successful: 0,
    minutes: [0, 0, 0, 0],
  };
}

function tally(dimension: Dimension, key: string, arm: Arm): Tally {
  let bucket = dimension.get(key);
  if (!bucket) {
    if (dimension.size >= maxGroups)
      throw Error(
        "Choose a primary group with at most 30 values including blanks.",
      );
    bucket = { baseline: empty(), candidate: empty() };
    dimension.set(key, bucket);
  }
  return bucket[arm];
}

async function aggregate(
  data: Dataset,
  definition: Definition,
  signal?: AbortSignal,
) {
  const { mapping: m } = definition;
  const { classes, other, assessTime } = validate(data, definition);
  const dateFor = await dateBuckets(data, m.date, signal);
  const columns = [m.group, ...other];
  const dimensions: Dimension[] = columns.map(() => new Map());
  const timeline: Dimension = new Map();
  const overall: Dimension = new Map();
  const all = { baseline: 0, candidate: 0 },
    time = { baseline: 0, candidate: 0 };
  for (let i = 0; i < data.rows.length; i++) {
    if (i % 8192 === 0) await yieldToBrowser(signal);
    const row = data.rows[i],
      line = data.lines[i];
    const variant = row[m.variant].trim();
    const arm =
      variant === m.baseline
        ? "baseline"
        : variant === m.candidate
          ? "candidate"
          : null;
    if (!arm)
      throw Error(
        "Line " +
          line +
          " has no matching baseline or pilot value. Select a process column with exactly two values and no blanks.",
      );
    let eligible: number, observed: number, successful: number;
    if (m.mode === "records") {
      const raw = row[m.outcome].trim();
      const result = raw ? classes.get(raw) : "unresolved";
      if (!result)
        throw Error("Line " + line + " has an unclassified outcome.");
      eligible = 1;
      observed = Number(result !== "unresolved");
      successful = Number(result === "successes");
    } else {
      eligible = parseCount(row, m.eligible, line, "eligible");
      observed = parseCount(row, m.observed, line, "observed");
      successful = parseCount(row, m.successful, line, "successful");
      if (!eligible)
        throw Error("Line " + line + ", eligible must be at least 1.");
      if (observed > eligible)
        throw Error("Line " + line + ", observed cannot exceed eligible.");
      if (successful > observed)
        throw Error("Line " + line + ", successful cannot exceed observed.");
    }
    all[arm] += eligible;
    if (all[arm] > countLimit)
      throw Error(
        "Line " +
          line +
          " takes one process over the 12-digit eligible case limit.",
      );
    const minutes =
      m.totalMinutes < 0
        ? components.map((k) => parseMinutes(row, m[k], line, k))
        : [parseMinutes(row, m.totalMinutes, line, "total")];
    for (const n of minutes) time[arm] += n ?? 0;
    if (!Number.isSafeInteger(time[arm]))
      throw Error(
        "Line " +
          line +
          " takes total staff minutes beyond the supported range.",
      );
    function add(t: Tally) {
      t.indices.push(i);
      t.eligible += eligible;
      t.observed += observed;
      t.successful += successful;
      for (let k = 0; k < minutes.length; k++) {
        const n = minutes[k],
          prev = t.minutes[k];
        t.minutes[k] = n === null || prev === null ? null : prev + n;
      }
    }
    add(tally(overall, "Overall", arm));
    for (let k = 0; k < columns.length; k++) {
      const column = columns[k];
      add(
        tally(
          dimensions[k],
          column < 0 ? "All cases" : row[column].trim(),
          arm,
        ),
      );
    }
    if (dateFor) add(tally(timeline, dateFor(i), arm));
  }
  if (!all.baseline || !all.candidate)
    throw Error("Include eligible cases for both the baseline and the pilot.");
  return { columns, dimensions, timeline, overall, assessTime };
}

function metric(t: Tally, id: string, variant: Arm): Metric {
  const { eligible, observed, successful } = t;
  const minutes = (index: number) =>
    t.minutes[index] === null ? null : t.minutes[index] / 1000;
  // A supplied inclusive total is already all work. Internally only the
  // first slot contributes in that mode, never report a component breakdown.
  return {
    id: id + ":" + variant,
    variant,
    slice: id,
    eligible,
    observed,
    successful,
    unresolved: eligible - observed,
    human_minutes: {
      handling: minutes(0),
      review: minutes(1),
      correction: minutes(2),
      fallback: minutes(3),
    },
    source_refs: [{ source_id: "adaptive-csv", span_id: id + ":" + variant }],
  };
}

function standardize(
  groups: Pair[],
  eligible: number,
  key: "quality_rate" | "minutes_per_eligible_case",
  arm: Arm = "candidate",
) {
  let sum = 0;
  for (const group of groups) {
    const value = group[arm]?.[key];
    if (!group.baseline || value == null) return null;
    sum += group.baseline.eligible * value;
  }
  return sum / eligible;
}

export async function analyzeDataset(
  data: Dataset,
  definition: Definition,
  signal?: AbortSignal,
): Promise<Analysis> {
  signal?.throwIfAborted();
  const { dimensions, columns, timeline, overall, assessTime } =
    await aggregate(data, definition, signal);
  signal?.throwIfAborted();
  const { criteria, initiative } = definition;
  const sources: Analysis["sources"] = new Map();
  function summarize(dimension: Dimension, prefix: string) {
    const metrics: Metric[] = [];
    let blank = prefix === "t" ? "Unknown date" : "(Missing)";
    while (dimension.has(blank)) blank += " *";
    const pairs: Pair[] = [...dimension.keys()]
      .sort((a, b) => (a === b ? 0 : !a ? 1 : !b || a < b ? -1 : 1))
      .map((key, i) => {
        const id = prefix === "overall" ? prefix : prefix + i;
        const bucket = dimension.get(key)!;
        sources.set(id, {
          baseline: bucket.baseline.indices,
          candidate: bucket.candidate.indices,
        });
        for (const arm of arms)
          if (bucket[arm].eligible) metrics.push(metric(bucket[arm], id, arm));
        return { id, label: key || blank, baseline: null, candidate: null };
      });
    const rates = summarizeQuality(metrics).rows as QualityRow[];
    const summary = summarizeHumanWork(metrics);
    const work = summary.rows as WorkRow[];
    metrics.forEach(({ variant, slice }, i) => {
      const { total_minutes, minutes_per_eligible_case } = work[i];
      pairs.find((g) => g.id === slice)![variant as Arm] = {
        ...rates[i],
        total_minutes,
        minutes_per_eligible_case,
      };
    });
    return { pairs, metrics, difference: summary.difference_minutes_per_case };
  }
  const { pairs: groups, metrics } = summarize(dimensions[0], "g");
  const {
    pairs: [total],
    difference,
  } = summarize(overall, "overall");
  const { checks } = assessMeasurements(
    metrics,
    initiative.comparable,
    assessTime,
    {
      required_slices: groups.map((g) => g.id),
      minimum_candidate_quality_rate: Math.round(criteria.floor * 100) / 10000,
      maximum_subgroup_decline_pp: criteria.decline,
      minimum_observed_coverage_rate:
        Math.round(criteria.coverage * 100) / 10000,
      require_comparable_case_mix: true,
      require_complete_human_work_for_productivity: true,
    },
  ) as unknown as { checks: PolicyResult };
  checks.interpretation =
    "Reviewer-selected criteria apply to the primary comparison only. Passing does not establish source truth, causality, profitability or approval.";
  for (const check of checks.gates)
    check.message = check.message
      .replace("configured demonstration floor", "selected success floor")
      .replace("The packet", "The reviewer");
  const eligible = total.baseline!.eligible;
  return {
    overall: total,
    primary: { column: columns[0], groups },
    alternatives: dimensions.slice(1).map((dim, i) => ({
      column: columns[i + 1],
      groups: summarize(dim, "a" + i + "g").pairs,
    })),
    timeline: summarize(timeline, "t").pairs,
    checks,
    work: { difference_minutes_per_case: difference },
    standardized: {
      baseline_quality_rate: standardize(
        groups,
        eligible,
        "quality_rate",
        "baseline",
      ),
      quality_rate: standardize(groups, eligible, "quality_rate"),
      minutes_per_eligible_case: standardize(
        groups,
        eligible,
        "minutes_per_eligible_case",
      ),
    },
    sources,
  };
}
