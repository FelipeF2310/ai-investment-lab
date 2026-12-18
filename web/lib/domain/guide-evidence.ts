import type { GuideStudy } from "@/lib/domain/guide-study";
import { suggestArms, suggestOutcomes } from "./adaptive-import";
import type { Dataset, Mapping, Pair, Measure } from "./adaptive";
import { answerQuestion, missing, sensitivity } from "./adaptive-questions";
import { change } from "./adaptive-review";
import type { GuideContext, GuideResult } from "./pilot-guide";
export type Turn = {
  question: string;
  text: string;
  ids: string[];
  answer?: GuideResult;
  view: number;
};
export type GuideThread = { text: string; turns: Turn[]; view: number };
export type Sharing = {
  previous: boolean;
  purpose: boolean;
  labels: boolean;
  time: boolean;
};
export const privateDefaults: Sharing = {
  previous: false,
  purpose: false,
  labels: false,
  time: false,
};

export function pairs(study: GuideStudy) {
  return [
    study.overall,
    ...study.primary.groups,
    ...study.alternatives.flatMap((b) => b.groups),
    ...study.timeline,
  ];
}
export function labelFor(study: GuideStudy, g: Pair) {
  if (g === study.overall) return "Overall";
  if (study.timeline.includes(g)) return g.label;
  const dim = [study.primary, ...study.alternatives].find((v) =>
    v.groups.includes(g),
  )?.column;
  return (
    (dim != null && dim >= 0 ? study.data.columns[dim].name + " · " : "") +
    g.label
  );
}
export function factId(p: Pair) {
  return p.id.startsWith("g") ? "G" + (Number(p.id.slice(1)) + 1) : p.id;
}
export function applyColumns(
  data: Dataset,
  current: Mapping,
  patch: Partial<Mapping>,
): Mapping {
  const next = { ...current, ...patch };
  if (patch.variant !== undefined && patch.variant !== current.variant)
    Object.assign(next, suggestArms(data.columns[patch.variant]));
  if (patch.outcome !== undefined) {
    next.mode = "records";
    if (patch.outcome !== current.outcome)
      Object.assign(next, suggestOutcomes(data.columns[patch.outcome]));
  } else if (
    patch.eligible !== undefined ||
    patch.observed !== undefined ||
    patch.successful !== undefined
  )
    next.mode = "totals";
  const components = ["handling", "review", "correction", "fallback"] as const;
  if (patch.totalMinutes !== undefined)
    for (const k of components) next[k] = -1;
  else if (components.some((k) => patch[k] !== undefined))
    next.totalMinutes = -1;
  return next;
}
export function checkIdentifiers(data: Dataset) {
  const col = data.columns.findIndex((c) =>
    /^(?:(?:ticket|record|case|transaction|claim|order|invoice|synthetic)[ _-]?)?id$/i.test(
      c.name,
    ),
  );
  if (col < 0) return null;
  const first = new Map<string, number>();
  let repeated = 0,
    example = "";
  for (let i = 0; i < data.rows.length; i++) {
    const id = data.rows[i][col].trim();
    if (!id) continue;
    const line = first.get(id);
    if (line !== undefined) {
      repeated++;
      if (!example) example = "lines " + line + " and " + data.lines[i];
    } else first.set(id, data.lines[i]);
  }
  const { name, missing } = data.columns[col];
  return repeated || missing ? { name, missing, repeated, example } : null;
}
function named(groups: Pair[], q: string) {
  const norm = " " + q.toLowerCase().replace(/[?.,!]/g, " ") + " ";
  return groups.filter((p) => norm.includes(" " + p.label.toLowerCase() + " "));
}
export function localReply(
  study: GuideStudy,
  groups: Pair[],
  question: string,
  previous?: Turn,
) {
  const mix = sensitivity(study);
  if (
    mix.reversal &&
    /^why (did|does|is|was) (the )?overall (observed )?(quality|success|accuracy)( rate)? (improve|rise|go up|higher|better)[?!. ]*$/i.test(
      question.trim(),
    )
  ) {
    return {
      text:
        "Overall success rose while every primary group declined. The overall rate gives more weight to groups with more observed cases. " +
        mix.text +
        " This comparison cannot establish causality.",
      ids: [study.overall.id, ...study.primary.groups.map((g) => g.id)],
    };
  }
  const refs = question.match(/\b(?:G|t|a\d+g)\d+\b/gi) ?? [];
  const all = pairs(study);
  const explicit = refs.map((ref) =>
    all.find((p) => factId(p).toLowerCase() === ref.toLowerCase()),
  );
  const mentions = [...new Set([...named(groups, question), ...explicit])];
  const pronoun =
    /\b(it|its|that group|that one|those cases|there|this group)\b/i.test(
      question,
    );
  const focused =
    mentions.length === 1
      ? mentions[0]
      : pronoun && previous?.ids.length === 1
        ? all.find((g) => g.id === previous.ids[0])
        : undefined;
  if (
    mentions.length > 1 ||
    explicit.includes(undefined) ||
    (pronoun && !focused)
  )
    return {
      text: "Which comparison do you mean? Ask about one group by name or use its displayed ID.",
      ids: [],
    };
  const res = answerQuestion(study, groups, question, focused);
  const timing =
    /\b(when|dates?|weeks?|months?|days?)\b/i.test(question) &&
    study.timeline.some((p) => p === res.source);
  return {
    text: res.text,
    ids: timing
      ? study.timeline.filter((g) => missing(g) > 0).map((g) => g.id)
      : res.source
        ? [res.source.id]
        : [],
  };
}
function numbers(m: Measure | null, share: boolean) {
  return (
    m && {
      eligible: m.eligible,
      observed: m.observed,
      successful: m.successful,
      minutes: share ? m.minutes_per_eligible_case : null,
    }
  );
}
// Always include overall counts and the referenced groups. Prefer explicit
// matches, missing intervals and large changes to arbitrary source order.
export function questionContext(
  study: GuideStudy,
  groups: Pair[],
  raw: string,
  sharing: Sharing,
  last?: Turn,
  analysis?: string,
): GuideContext {
  const question = raw.trim(),
    all = pairs(study);
  const rank = (gs: Pair[]) =>
    gs
      .slice()
      .sort(
        (a, b) =>
          missing(b) - missing(a) ||
          Math.abs(change(b) ?? 0) - Math.abs(change(a) ?? 0),
      );
  const dates = study.timeline.filter((g) => missing(g) > 0);
  const selected = study.alternatives.find((b) =>
    question
      .toLowerCase()
      .includes(study.data.columns[b.column].name.toLowerCase()),
  );
  const time =
    /\b(when|missing|gap|days?|dates?|weeks?|months?|trend|period|unresolved)\b/i.test(
      question,
    );
  const periodQuery =
    /\b(trend|time series|over time|weeks?|months?|days?|dates?|periods?|when)\b/i.test(
      question,
    );
  const dated = study.timeline.filter((p) => p.label !== "Unknown date");
  const priority = [
    study.overall,
    ...named(all, question),
    ...all.filter((p) =>
      question
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .includes(factId(p).toLowerCase()),
    ),
    ...(sharing.previous && last
      ? all.filter((g) => last.ids.includes(g.id))
      : []),
    ...(/miss|gap|unresolved/i.test(question) ? rank(dates) : []),
    ...(periodQuery && dated.length ? [dated[0], dated.at(-1)!] : []),
    ...(periodQuery ? study.timeline : []),
    ...(selected ? rank(selected.groups) : []),
    ...rank(groups),
    ...rank(study.primary.groups),
    ...(time ? study.timeline : dates),
  ];
  const chosen = [...new Set(priority)].slice(0, 14);
  const facts = chosen.map((g) => ({
    id: factId(g),
    label: sharing.labels ? labelFor(study, g).slice(0, 96) : "",
    baseline: numbers(g.baseline, sharing.time),
    candidate: numbers(g.candidate, sharing.time),
  }));
  return {
    kind: "followup",
    question,
    previous: sharing.previous
      ? (last ? last.question + " → " + last.text : (analysis ?? "")).slice(
          0,
          750,
        )
      : "",
    purpose: sharing.purpose
      ? (
          study.initiative.proposal +
          " · Success means " +
          study.initiative.success
        ).slice(0, 640)
      : "",
    omittedPeriods: study.timeline.filter((g) => !chosen.includes(g)).length,
    targets: study.criteria,
    comparable: study.initiative.comparable,
    facts,
  };
}
