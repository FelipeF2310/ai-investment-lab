import { useMemo, useRef, useState } from "react";
import type { AdaptiveReview, Arm, Pair, Measure } from "@/lib/domain/adaptive";
import {
  change,
  count,
  rate,
  points,
  reasons,
  bestCase,
} from "@/lib/domain/adaptive-review";
import {
  answerQuestion,
  suggestedQuestions,
  timeText,
  sensitivity,
} from "@/lib/domain/adaptive-questions";
import s from "./adaptive.module.css";

function Rates({ row }: { row: Measure | null }) {
  if (!row) return <>No cases</>;
  return (
    <>
      <strong>{rate(row.quality_rate)}</strong>
      <small>
        {count(row.successful)} of {count(row.observed)} observed
      </small>
      <small>
        Coverage {rate(row.coverage_rate)} · {count(row.observed)} of{" "}
        {count(row.eligible)}
      </small>
      {!!row.unresolved && (
        <small className={s.error}>{count(row.unresolved)} unresolved</small>
      )}
    </>
  );
}

function Rows({ study, pair }: { study: AdaptiveReview; pair: Pair }) {
  const { data, mapping: m } = study;
  const [arm, setArm] = useState<Arm>(
    pair.candidate ? "candidate" : "baseline",
  );
  const [onlyMissing, filter] = useState(false);
  const [page, turn] = useState(0);
  const indices = useMemo(() => {
    const pool = study.sources.get(pair.id)?.[arm] ?? [];
    if (!onlyMissing) return pool;
    const unresolved = new Set(m.unresolved);
    return pool.filter((i) => {
      const row = data.rows[i];
      return m.mode === "records"
        ? !row[m.outcome].trim() || unresolved.has(row[m.outcome].trim())
        : Number(row[m.eligible]) > Number(row[m.observed]);
    });
  }, [pair, study, arm, onlyMissing, data, m]);
  const size = 8;
  return (
    <>
      <div className={s.grid}>
        <div className="field">
          <label htmlFor="source-arm">Process</label>
          <select
            id="source-arm"
            value={arm}
            onChange={(e) => {
              setArm(e.target.value as Arm);
              turn(0);
            }}
          >
            <option value="baseline">Baseline · {m.baseline}</option>
            <option value="candidate">Pilot · {m.candidate}</option>
          </select>
        </div>
        <label className={s.confirm}>
          <input
            type="checkbox"
            checked={onlyMissing}
            onChange={(e) => {
              filter(e.target.checked);
              turn(0);
            }}
          />
          Only rows with unresolved outcomes
        </label>
      </div>
      <p role="status">
        {count(indices.length)} matching rows · {pair.label}. Line numbers refer
        to the original file.
      </p>
      {!!indices.length && (
        <>
          <div
            className={s.scroll}
            tabIndex={0}
            role="region"
            aria-label="Source records"
          >
            <table>
              <thead>
                <tr>
                  <th>Line</th>
                  {data.columns.map((c) => (
                    <th key={c.name}>{c.name}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {indices.slice(page * size, (page + 1) * size).map((i) => (
                  <tr key={i}>
                    <th scope="row">{data.lines[i]}</th>
                    {data.rows[i].map((v, k) => (
                      <td key={k}>
                        <span className={s.cell}>{v || <em>Blank</em>}</span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className={s.controls}>
            <button
              type="button"
              disabled={!page}
              onClick={() => turn(page - 1)}
            >
              Previous rows
            </button>
            <span>
              Page {count(page + 1)} of{" "}
              {count(Math.ceil(indices.length / size))}
            </span>
            <button
              type="button"
              disabled={(page + 1) * size >= indices.length}
              onClick={() => turn(page + 1)}
            >
              Next rows
            </button>
          </div>
        </>
      )}
    </>
  );
}
export function AdaptiveEvidence({ study }: { study: AdaptiveReview }) {
  const { overall, primary, alternatives, timeline, data, criteria } = study;
  const [view, setView] = useState(0);
  const [q, ask] = useState("");
  const [query, send] = useState("");
  const [source, open] = useState(overall);
  const panel = useRef<HTMLDetailsElement>(null);
  function show(row: Pair) {
    open(row);
    if (panel.current) {
      panel.current.open = true;
      panel.current.querySelector("summary")?.focus();
      panel.current.scrollIntoView({ block: "start" });
    }
  }
  const options = [
    primary,
    ...alternatives,
    ...(timeline.length
      ? [{ column: study.mapping.date, groups: timeline }]
      : []),
  ];
  const groups = options[view].groups;
  const answer = query ? answerQuestion(study, groups, query) : null;
  const mix = sensitivity(study);
  return (
    <div className={s.evidence}>
      <h2>Observed quality and coverage</h2>
      <p>
        <strong>Success means</strong> · {study.initiative.success}
      </p>
      <p className="fine">
        {count(data.rows.length)} source rows · Baseline is{" "}
        {study.mapping.baseline} · Pilot is {study.mapping.candidate}. Quality
        uses observed outcomes. Coverage uses all eligible cases.
      </p>
      <div className={s.explore}>
        <div className="field">
          <label htmlFor="grouping">Explore by</label>
          <select
            id="grouping"
            value={view}
            onChange={(e) => {
              setView(Number(e.target.value));
              open(overall);
              if (panel.current) panel.current.open = false;
              send("");
              ask("");
            }}
          >
            {options.map(({ column }, i) => (
              <option value={i} key={i}>
                {data.columns[column]?.name ?? "All cases"}
                {i === 0
                  ? " · primary"
                  : column === study.mapping.date
                    ? " · trend"
                    : ""}
              </option>
            ))}
          </select>
        </div>
        <p>
          {view === 0
            ? "The primary comparison drives the assessment."
            : "Exploratory only. Edit inputs in Overview to change the primary comparison."}
        </p>
      </div>
      <div className={s.comparison} role="table" aria-label="Quality by group">
        <div role="row" className={s.heading}>
          {["Group", "Baseline", "Pilot", "Change"].map((t) => (
            <strong key={t} role="columnheader">
              {t}
            </strong>
          ))}
        </div>
        {[...(options[view].column === -1 ? [] : [overall]), ...groups].map(
          (pair, i) => {
            const flags =
              view === 0 && pair !== overall ? reasons(study, pair) : [];
            return (
              <div key={pair.id} className={s.row} role="row">
                <div role="rowheader">
                  <strong>{pair === overall ? "Overall" : pair.label}</strong>
                  {view === 0 && pair !== overall && (
                    <small>
                      G{options[view].column === -1 ? 1 : i} ·{" "}
                      {flags.length ? (
                        <span className={s.error}>{flags.join(" · ")}</span>
                      ) : (
                        "Checks met"
                      )}
                    </small>
                  )}
                  <button
                    className={s.link}
                    type="button"
                    onClick={() => show(pair)}
                    aria-label={"Inspect " + pair.label + " rows"}
                  >
                    View rows
                  </button>
                </div>
                <div role="cell">
                  <span className={s.mobile}>Baseline</span>
                  <Rates row={pair.baseline} />
                </div>
                <div role="cell">
                  <span className={s.mobile}>Pilot</span>
                  <Rates row={pair.candidate} />
                </div>
                <div role="cell">
                  <span className={s.mobile}>Change</span>
                  <strong>{points(change(pair))}</strong>
                  {pair.candidate?.unresolved ? (
                    <small>Best case {rate(bestCase(pair.candidate))}</small>
                  ) : null}
                </div>
              </div>
            );
          },
        )}
      </div>
      <p className="fine">
        Changes use percentage points (pp). Best case counts every unresolved
        pilot outcome as successful. Checks use unrounded values. Targets ·{" "}
        {criteria.floor}% pilot success, {criteria.coverage}% coverage, at most{" "}
        {criteria.decline} points of decline.
      </p>
      <details ref={panel} className={s.details}>
        <summary>Inspect source rows</summary>
        <Rows key={source.id} pair={source} study={study} />
      </details>
      {mix.show && (
        <section className={s.note}>
          <h3>
            {mix.reversal
              ? "The headline reverses within every primary group"
              : "What if the primary group mix stayed the same?"}
          </h3>
          <p>{mix.text}</p>
          <p className="fine">
            This sensitivity check weights observed group rates by baseline
            eligible shares. Missing outcomes can still change the comparison.
          </p>
        </section>
      )}
      <section className={s.section}>
        <h2>Ask about this data</h2>
        <p>
          Local calculations use the selected breakdown. Try one of these
          questions or ask about changes in quality, missing outcomes, dates or
          total staff time. No message leaves this tab.
        </p>
        <div className={s.controls}>
          {suggestedQuestions.map((text, i) =>
            i === 2 && !timeline.length ? null : (
              <button
                key={text}
                type="button"
                onClick={() => {
                  ask(text);
                  send(text);
                }}
              >
                {text}
              </button>
            ),
          )}
        </div>
        <form
          className={s.ask}
          onSubmit={(e) => {
            e.preventDefault();
            send(q.trim());
          }}
          autoComplete="off"
        >
          <input
            aria-label="Question about these measures"
            placeholder="Where are outcomes missing?"
            value={q}
            maxLength={250}
            onChange={(e) => {
              ask(e.target.value);
              send("");
            }}
          />
          <button type="submit" disabled={!q.trim()}>
            Ask
          </button>
        </form>
        <div role="status">
          {answer && (
            <div className={s.note}>
              <p>{answer.text}</p>
              {answer.source && (
                <button type="button" onClick={() => show(answer.source!)}>
                  Inspect {answer.source.label} evidence
                </button>
              )}
            </div>
          )}
        </div>
      </section>
      <section className={s.section}>
        <h2>Reported staff time</h2>
        <p>
          Baseline → pilot per eligible case · <strong>{mix.raw}</strong>
        </p>
        {study.work.difference_minutes_per_case === null ? (
          <p>
            Complete staff time is unavailable. Leave any unknown assumption
            blank in the value scenario.
          </p>
        ) : (
          <>
            <p>
              Including handling, review, correction and fallback. The case mix
              can affect this comparison.
            </p>
            {primary.groups.length > 1 && (
              <ul>
                {primary.groups.map((g) => (
                  <li key={g.id}>
                    {g.label} · {timeText(g.baseline)} → {timeText(g.candidate)}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </section>
    </div>
  );
}
