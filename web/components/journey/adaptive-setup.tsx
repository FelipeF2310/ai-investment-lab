import { useMemo } from "react";
import { checkIdentifiers } from "@/lib/domain/guide-evidence";
import type { Dataset, Mapping, Criteria } from "@/lib/domain/adaptive";
import { suggestArms, suggestOutcomes } from "@/lib/domain/adaptive-import";
import { count } from "@/lib/domain/adaptive-review";
import s from "./adaptive.module.css";
type Props = {
  data: Dataset;
  map: Mapping;
  set: (value: Mapping) => void;
  targets: Criteria;
  onTargets: (value: Criteria) => void;
};
const outcomeKeys = ["successes", "failures", "unresolved"] as const;
const minutes = ["handling", "review", "correction", "fallback"] as const;
export function AdaptiveSetup({ data, map, set, targets, onTargets }: Props) {
  const { columns, rows } = data;
  const idCheck = useMemo(
    () => (map.mode === "records" ? checkIdentifiers(data) : null),
    [data, map.mode],
  );
  const patch = (next: Partial<Mapping>) => set({ ...map, ...next });
  function field(key: keyof Mapping, label: string, optional = false) {
    return (
      <div className="field">
        <label htmlFor={"map-" + key}>{label}</label>
        <select
          id={"map-" + key}
          value={map[key]}
          onChange={(e) => {
            const value = Number(e.target.value);
            patch({
              [key]: value,
              ...(key === "variant"
                ? suggestArms(columns[value])
                : key === "outcome"
                  ? suggestOutcomes(columns[value])
                  : key === "totalMinutes" && value >= 0
                    ? { handling: -1, review: -1, correction: -1, fallback: -1 }
                    : {}),
            });
          }}
        >
          <option value={-1}>{optional ? "None" : "Select a column"}</option>
          {columns.map((c, i) => (
            <option key={i} value={i}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
    );
  }
  const arm = columns[map.variant],
    outcome = columns[map.outcome];
  return (
    <>
      <section className={s.section}>
        <h2>Check the suggested columns</h2>
        <p>
          Check the process, outcome and group before comparing. Every row must
          belong to one of the two processes.
        </p>
        {idCheck && (
          <p className={s.note}>
            <strong>Check {idCheck.name} before counting cases.</strong>{" "}
            {count(idCheck.repeated)} repeated{" "}
            {idCheck.repeated === 1 ? "entry" : "entries"}
            {idCheck.example
              ? " (for example, " + idCheck.example + ")"
              : ""}{" "}
            and {count(idCheck.missing)}{" "}
            {idCheck.missing === 1 ? "blank" : "blanks"}. Repeats may be
            intentional. Each row still counts as a separate case.
          </p>
        )}
        <details className={s.details}>
          <summary>Inspect {columns.length} columns and sample values</summary>
          <div className={s.scroll} tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th>Column</th>
                  <th>Type</th>
                  <th>Blanks</th>
                  <th>First values</th>
                </tr>
              </thead>
              <tbody>
                {columns.map((c, i) => (
                  <tr key={i}>
                    <th scope="row">{c.name}</th>
                    <td>{c.kind}</td>
                    <td>{count(c.missing)}</td>
                    <td>
                      {c.values
                        .slice(0, 3)
                        .map((v) => v.slice(0, 60))
                        .join(" · ") || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
        <div className={s.grid}>
          <div className="field">
            <label htmlFor="structure">Each row represents</label>
            <select
              id="structure"
              value={map.mode}
              onChange={(e) =>
                patch({ mode: e.target.value as Mapping["mode"] })
              }
            >
              <option value="records">One eligible case</option>
              <option value="totals">Totals for a group of cases</option>
            </select>
          </div>
          {field("variant", "Process column")}
          {(["baseline", "candidate"] as const).map((key) => (
            <div className="field" key={key}>
              <label htmlFor={"arm-" + key}>
                {key === "baseline" ? "Baseline value" : "Pilot value"}
              </label>
              <select
                id={"arm-" + key}
                value={map[key]}
                onChange={(e) => patch({ [key]: e.target.value })}
              >
                <option value="">Choose a value</option>
                {arm?.values.map((v) => (
                  <option value={v} key={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
        {arm && (arm.values.length !== 2 || arm.missing > 0) && (
          <p className={s.error}>
            Select a process column with exactly two values and no blanks.
            Filter additional versions before importing.
          </p>
        )}
        <h3>How to measure success</h3>
        {map.mode === "records" ? (
          <>
            {field("outcome", "Outcome column")}
            <p className="fine">
              Classify each distinct value. Blanks always count as unresolved.
              Use one row per case, with duplicates removed.
            </p>
            {outcome?.truncated ? (
              <p className={s.error}>
                Select a categorical outcome with at most 100 distinct values.
              </p>
            ) : (
              <div className={s.grid}>
                {outcome?.values.map((v, i) => (
                  <div className="field" key={v}>
                    <label htmlFor={"value-" + i}>{v}</label>
                    <select
                      id={"value-" + i}
                      value={
                        outcomeKeys.find((key) => map[key].includes(v)) ?? ""
                      }
                      onChange={(e) => {
                        const changes = { ...map };
                        for (const key of outcomeKeys)
                          changes[key] =
                            key === e.target.value
                              ? [...map[key], v]
                              : map[key].filter((x) => x !== v);
                        set(changes);
                      }}
                    >
                      <option value="">Classify outcome</option>
                      <option value="successes">Success</option>
                      <option value="failures">Failure</option>
                      <option value="unresolved">Unresolved</option>
                    </select>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : (
          <>
            <p>
              Use non-overlapping counts. Observed includes both successes and
              failures. The remaining eligible cases are unresolved.
            </p>
            <div className={s.grid}>
              {field("eligible", "Eligible count")}
              {field("observed", "Observed count")}
              {field("successful", "Successful count")}
            </div>
          </>
        )}
        <h3>Breakdowns and time</h3>
        <p className="fine">
          Checks apply to each primary group, or to the whole pilot if you
          choose None. Use up to 30 groups. Dates are optional and use
          YYYY-MM-DD.
        </p>
        <div className={s.grid}>
          {field("group", "Primary group", true)}
          {field("date", "Date column", true)}
        </div>
        <details className={s.details}>
          <summary>
            Staff minutes ·{" "}
            {map.totalMinutes >= 0
              ? columns[map.totalMinutes].name
              : minutes.filter((k) => map[k] >= 0).length +
                " of 4 components mapped"}
          </summary>
          <p>
            Map inclusive minutes per row or all four components. A blank leaves
            the total unknown. With no time columns, the review checks only
            outcomes and case mix.
          </p>
          {field("totalMinutes", "Total staff minutes including rework", true)}
          {map.totalMinutes < 0 && (
            <div className={s.grid}>
              {minutes.map((k) => (
                <div key={k}>
                  {field(k, k[0].toUpperCase() + k.slice(1) + " minutes", true)}
                </div>
              ))}
            </div>
          )}
        </details>
      </section>
      <section className={s.section}>
        <h2>Set your review criteria</h2>
        <p>
          Adjust the starting values to fit this decision. Passing your checks
          leaves the decision to you.
        </p>
        <div className={s.grid}>
          {(["floor", "decline", "coverage"] as const).map((k, i) => (
            <div className="field" key={k}>
              <label htmlFor={"target-" + k}>
                {
                  [
                    "Minimum pilot success (%)",
                    "Largest allowed decline (points)",
                    "Minimum coverage for both (%)",
                  ][i]
                }
              </label>
              <input
                id={"target-" + k}
                type="number"
                inputMode="decimal"
                min="0"
                max="100"
                step="0.01"
                required
                value={Number.isFinite(targets[k]) ? targets[k] : ""}
                onChange={(e) =>
                  onTargets({ ...targets, [k]: e.target.valueAsNumber })
                }
              />
            </div>
          ))}
        </div>
        <p className="fine">
          Confirm all {count(rows.length)} rows, the selected values and the
          thresholds below.
        </p>
      </section>
    </>
  );
}
