import type { GuideStudy } from "@/lib/domain/guide-study";
import type { Pair, Measure } from "./adaptive";
import { change, count, points, rate, bestCase } from "./adaptive-review";

export const suggestedQuestions = [
  "Which group lost the most quality?",
  "Where are outcomes missing?",
  "When were outcomes missing?",
  "Did staff time fall?",
  "Could all missing cases change the result?",
];
export function missing(row: Pair) {
  return (row.candidate?.unresolved ?? 0) + (row.baseline?.unresolved ?? 0);
}
export function timeText(m?: Measure | null) {
  const n = m?.minutes_per_eligible_case;
  return n == null
    ? "Unknown"
    : n > 0 && n < 0.005
      ? "<0.01 min"
      : n.toFixed(2) + " min";
}
export function sensitivity(study: GuideStudy) {
  const a = study.overall.baseline!,
    b = study.overall.candidate!,
    s = study.standardized;
  const description = [
    s.quality_rate == null || s.baseline_quality_rate == null
      ? ""
      : "Pilot observed quality would be " +
        rate(s.quality_rate) +
        " at baseline group shares, compared with " +
        rate(s.baseline_quality_rate) +
        " for the baseline at the same mix.",
    s.minutes_per_eligible_case == null
      ? ""
      : "Pilot staff time would be " +
        s.minutes_per_eligible_case.toFixed(2) +
        " min per case at that mix, compared with " +
        timeText(a) +
        " for the baseline.",
  ].filter(Boolean);
  return {
    show: study.primary.groups.length > 1 && description.length > 0,
    reversal:
      (change(study.overall) ?? 0) > 0 &&
      study.primary.groups.length > 1 &&
      study.primary.groups.every((p) => (change(p) ?? 1) < 0),
    text: description.join(" "),
    raw: timeText(a) + " → " + timeText(b),
  };
}
export function answerQuestion(
  study: GuideStudy,
  groups: Pair[],
  raw: string,
  focus?: Pair,
): { text: string; source?: Pair } {
  const q = raw.trim().toLowerCase();
  const unknown = {
    text: "I can’t establish that from these measures. Try a question below about quality, coverage, dates or staff time.",
  };
  if (
    !q ||
    /revenue|profit|money|cash|caus|significan|prediction|forecast|approve|deploy|why |\broi\b|dollar|cost|recommend|\$/.test(
      q,
    )
  )
    return unknown;
  const labelMatches = groups.filter((p) =>
    (" " + q.replace(/[?.!,]/g, " ") + " ").includes(
      " " + p.label.toLowerCase() + " ",
    ),
  );
  const named =
    focus ?? (labelMatches.length === 1 ? labelMatches[0] : undefined);
  if (
    /\b(when|dates?|weeks?|months?|days?)\b/.test(q) &&
    /miss|unknown|unresolved|gap/.test(q)
  ) {
    if (named && named !== study.overall)
      return {
        text: "Date totals cover the whole dataset. Ask when outcomes were missing overall, or check this group’s rows for dates.",
      };
    if (!study.timeline.length)
      return { text: "Map a date column to locate missing outcomes in time." };
    const periods = study.timeline.filter(
      (p) => missing(p) > 0 && p.label !== "Unknown date",
    );
    const undated = study.timeline.find(
      (p) => p.label === "Unknown date" && missing(p) > 0,
    );
    if (!periods.length && undated)
      return {
        text: "The unresolved cases have no recorded date.",
        source: undated,
      };
    if (!periods.length)
      return {
        text: "Every eligible case has a recorded outcome.",
        source: study.overall,
      };
    const peak = periods.slice().sort((a, b) => missing(b) - missing(a))[0];
    return {
      text:
        "Periods with missing outcomes run from " +
        periods[0].label +
        " through " +
        periods.at(-1)!.label +
        ". The largest gap was " +
        peak.label +
        " with " +
        count(missing(peak)) +
        " unresolved across both processes." +
        (undated
          ? " Another " + count(missing(undated)) + " lack a date."
          : ""),
      source: peak,
    };
  }
  if (/time|minute|workload/.test(q)) {
    const overall = named ?? study.overall;
    const delta =
      overall.candidate?.minutes_per_eligible_case == null ||
      overall.baseline?.minutes_per_eligible_case == null
        ? null
        : overall.baseline.minutes_per_eligible_case -
          overall.candidate.minutes_per_eligible_case;
    return {
      text:
        delta == null
          ? "Total staff time is unknown. Map complete staff minutes to compare effort."
          : overall.label +
            " · Reported time per eligible case went from " +
            timeText(overall.baseline) +
            " to " +
            timeText(overall.candidate) +
            ". " +
            (study.initiative.comparable !== true
              ? "The mix may explain the difference. "
              : "") +
            "These observations cannot establish savings.",
      source: overall,
    };
  }
  if (/miss|unresolved|coverage|unknown|gap/.test(q)) {
    if (
      /(miss|unresolved|unknown)/.test(q) &&
      /\b(all|best|floor|recover|change)\b/.test(q) &&
      !q.includes("coverage")
    ) {
      const rows = (named ? [named] : groups)
        .filter((g) => g.candidate?.unresolved)
        .sort((a, b) => bestCase(a.candidate!) - bestCase(b.candidate!));
      const source = rows[0];
      if (!source)
        return {
          text: named
            ? "No unresolved pilot outcomes are recorded for this group."
            : "The pilot has no unresolved outcomes.",
          source: named ?? study.overall,
        };
      const m = source.candidate!,
        ceiling = bestCase(m);
      return {
        text:
          source.label +
          (named
            ? " · If all "
            : " has the lowest best-case rate among groups with missing pilot outcomes. Even if all ") +
          count(m.unresolved) +
          " succeeded, it would reach " +
          rate(ceiling) +
          ". " +
          (ceiling < Math.round(study.criteria.floor * 100) / 10000
            ? "That is below your " + study.criteria.floor + "% floor."
            : "That could meet your success floor. Other checks still apply."),
        source,
      };
    }
    if (
      named ||
      q.includes("coverage") ||
      /\b(overall|total|how many|candidate|pilot|baseline)\b/.test(q)
    ) {
      const source = named ?? study.overall;
      const describe = (m: Measure | null) =>
        m
          ? count(m.unresolved) +
            " unresolved of " +
            count(m.eligible) +
            " eligible (" +
            rate(m.coverage_rate) +
            " coverage)"
          : "No eligible cases";
      return {
        text:
          source.label +
          " · Pilot · " +
          describe(source.candidate) +
          ". Baseline · " +
          describe(source.baseline) +
          (q.includes("coverage") &&
          source.baseline?.coverage_rate != null &&
          source.candidate?.coverage_rate != null
            ? ". Coverage change · " +
              points(
                100 *
                  (source.candidate.coverage_rate -
                    source.baseline.coverage_rate),
              )
            : "") +
          ".",
        source,
      };
    }
    const source = groups.slice().sort((a, b) => missing(b) - missing(a))[0];
    return {
      text: missing(source)
        ? source.label +
          " has the most missing outcomes. Pilot · " +
          count(source.candidate?.unresolved ?? 0) +
          " unresolved. Baseline · " +
          count(source.baseline?.unresolved ?? 0) +
          " unresolved."
        : "No outcomes are unresolved.",
      source,
    };
  }
  if (/quality|success|fall|lost|drop|declin|worse|improv|regress/.test(q)) {
    if (named || /\b(overall|total)\b/.test(q)) {
      const source = named ?? study.overall;
      return {
        text:
          source.label +
          " · Observed success went from " +
          rate(source.baseline?.quality_rate) +
          " to " +
          rate(source.candidate?.quality_rate) +
          " (" +
          points(change(source)) +
          ").",
        source,
      };
    }
    const ranked = groups
      .filter((g) => change(g) != null)
      .sort((a, b) => change(a)! - change(b)!);
    if (!ranked.length)
      return { text: "No group has observed outcomes for both processes." };
    const source = /highest|gain|improv|best/.test(q)
      ? ranked.at(-1)!
      : ranked[0];
    return {
      text:
        (change(ranked[0])! >= 0
          ? "No group with both rates declined. "
          : change(ranked.at(-1)!)! <= 0
            ? "No group with both rates improved. "
            : "") +
        "Among " +
        ranked.length +
        " groups with both rates, " +
        source.label +
        " had the " +
        (source === ranked[0] ? "lowest" : "highest") +
        " change in observed quality. " +
        rate(source.baseline?.quality_rate) +
        " → " +
        rate(source.candidate?.quality_rate) +
        " (" +
        points(change(source)) +
        "). Only observed outcomes count.",
      source,
    };
  }
  return unknown;
}
