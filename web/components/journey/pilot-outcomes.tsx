import { useLayoutEffect, useRef, useState } from "react";
import {
  addMonth,
  blankMonth,
  checkMonth,
  matches,
  maxBytes,
  projection,
  readBook,
  serializeBook,
  type Book,
  type Observation,
} from "@/lib/domain/pilot-outcomes";
import { money } from "../review/review-format";
import s from "./pilot-tools.module.css";
const usd = (cents: number) => money(cents / 100);
type Props = {
  active: boolean;
  stage: number;
  basis?: Book["basis"];
  book?: Book;
  update: (b: Book) => void;
  onDirty: (v: boolean) => void;
};
export function OutcomeTracker({
  active,
  stage,
  basis,
  book,
  update,
  onDirty,
}: Props) {
  const [row, edit] = useState<Observation>(blankMonth);
  const [editing, setEditing] = useState<string>();
  const [error, report] = useState("");
  const [message, notice] = useState("");
  const [loading, busy] = useState(false);
  const guard = useRef(0);
  const identity = JSON.stringify(basis);
  useLayoutEffect(() => {
    busy(false);
    return () => {
      guard.current++;
    };
  }, [active, stage, identity]);
  if (!active) return null;
  const planned = basis && projection(basis);
  const current = book && projection(book.basis);
  const different = book && basis && !matches(book.basis, basis);
  const dirty = row !== blankMonth;
  function clearEntry() {
    edit(blankMonth);
    onDirty(false);
    setEditing(undefined);
    report("");
    notice("");
  }
  function replace(next: Book) {
    if (
      (book || dirty) &&
      !window.confirm(
        "Replace the open tracker and any unsaved entry? Download it first if you need a copy.",
      )
    )
      return;
    clearEntry();
    update(next);
    notice(
      "Tracking the original projection. Download the tracker to keep it after this tab closes.",
    );
  }
  async function restore(file: File) {
    const request = ++guard.current;
    busy(true);
    report("");
    notice("");
    try {
      if (file.size > maxBytes)
        throw Error("Choose a tracker of 128 KiB or less.");
      const next = readBook(
        new TextDecoder("utf-8", { fatal: true }).decode(
          await file.arrayBuffer(),
        ),
      );
      if (request !== guard.current) return;
      replace(next);
    } catch (e) {
      if (request === guard.current)
        report(
          e instanceof Error
            ? e.message
            : "Could not open this file. Keep your current tracker and try again.",
        );
    } finally {
      if (request === guard.current) busy(false);
    }
  }
  function save() {
    if (!book || dirty) return;
    try {
      const url = URL.createObjectURL(
        new Blob([serializeBook(book)], { type: "application/json" }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = "pilot-outcomes.json";
      try {
        a.click();
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      report("");
      notice(
        "Look for pilot-outcomes.json in Downloads. Reopen it from Use your own CSV → Track outcomes.",
      );
    } catch {
      report("Download failed. The tracker is still in this tab.");
    }
  }
  const rows = book?.months.map((r) => ({ ...r, ...checkMonth(r) })) ?? [];
  return (
    <details
      className={s.tool}
      onToggle={(e) => {
        if (!e.currentTarget.open) {
          guard.current++;
          busy(false);
        }
      }}
    >
      <summary>
        Track outcomes{book ? " · " + book.months.length + " recorded" : ""}
      </summary>
      <p>
        Compare reported monthly benefits and costs with a fixed projection.
        Reopen a tracker here without the original CSV. Only a downloaded copy
        survives a reload.
      </p>
      {basis && !planned && (
        <p>
          Complete a valid value scenario to start a tracker. Leave amounts you
          cannot establish unknown.
        </p>
      )}
      {different && (
        <p className={s.warning} role="status">
          This tracker has a different review or scenario. Its projection stays
          fixed. Its results are excluded from this decision.
        </p>
      )}
      <fieldset disabled={loading} className={s.controls}>
        {basis && planned && (!book || different) && (
          <button
            type="button"
            onClick={() =>
              replace({ version: "pilot-outcomes/1", basis, months: [] })
            }
          >
            Start tracking this scenario
          </button>
        )}
        <label>
          Open outcome tracker
          <input
            type="file"
            accept=".json,application/json"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void restore(f);
            }}
          />
        </label>
      </fieldset>
      {loading && <p role="status">Checking tracker…</p>}
      {book && current && (
        <>
          <h3>{book.basis.title}</h3>
          <p>
            {current.model} · Original projection by month ·{" "}
            {usd(current.benefit)} benefit · {usd(current.cost)} cost ·{" "}
            <strong>{usd(current.net)} net</strong>
          </p>
          <p className="fine">
            User-reported amounts in USD. Use the same scope as the original
            model and record your source. The app cannot establish causation.
          </p>
          {rows.map((r, i) => (
            <div className={s.entry} key={r.month}>
              <strong>
                {r.month} · {usd(r.net)} net
              </strong>
              <span>{usd(r.net - current.net)} vs. projection</span>
              <p>
                Benefit {usd(r.benefit)} · Cost {usd(r.cost)} · {r.source}
              </p>
              <button
                type="button"
                disabled={dirty || loading}
                onClick={() => {
                  edit(book.months[i]);
                  onDirty(true);
                  setEditing(r.month);
                  report("");
                  notice("");
                }}
              >
                Edit {r.month}
              </button>
              <button
                type="button"
                disabled={dirty || loading}
                onClick={() => {
                  if (
                    window.confirm(
                      "Remove the " + r.month + " observation from this tab?",
                    )
                  ) {
                    update({
                      ...book,
                      months: book.months.filter((m) => m.month !== r.month),
                    });
                    notice("Entry removed. Download the revised tracker.");
                    report("");
                  }
                }}
              >
                Remove {r.month}
              </button>
            </div>
          ))}
          <form
            autoComplete="off"
            onSubmit={(event) => {
              event.preventDefault();
              if (loading) return;
              try {
                update(addMonth(book, row, editing));
                clearEntry();
                notice(
                  "Month recorded in this tab. Download the updated tracker to keep it.",
                );
              } catch (e) {
                report(
                  e instanceof Error ? e.message : "Check the reported values.",
                );
              }
            }}
          >
            <fieldset disabled={loading} className={s.inputs}>
              <legend>{editing ? "Edit " + editing : "Add a month"}</legend>
              {(["month", "benefit", "cost", "source"] as const).map((k, i) => (
                <label key={k}>
                  {
                    [
                      "Reporting month",
                      "Actual benefit (USD)",
                      "Actual cost (USD)",
                      "Source of reported amounts",
                    ][i]
                  }
                  <input
                    required
                    type={i === 0 ? "month" : "text"}
                    inputMode={i === 2 ? "decimal" : undefined}
                    maxLength={i === 3 ? 250 : 17}
                    value={row[k]}
                    onChange={(e) => {
                      onDirty(true);
                      edit({ ...row, [k]: e.target.value });
                      report("");
                      notice("");
                    }}
                  />
                </label>
              ))}
            </fieldset>
            <div className={s.controls}>
              <button disabled={loading} type="submit">
                {editing ? "Save correction" : "Record month"}
              </button>
              {dirty && (
                <button type="button" onClick={clearEntry}>
                  Cancel entry
                </button>
              )}
            </div>
          </form>
          <p className="fine">
            {dirty ? "Record or cancel the entry before downloading. " : ""}The
            private tracker includes your initiative name, review fingerprint,
            scenario and recorded months. No CSV rows or chat.
          </p>
          <button type="button" disabled={dirty || loading} onClick={save}>
            Download outcome tracker
          </button>
        </>
      )}
      {error && (
        <p role="alert" className={s.warning}>
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
    </details>
  );
}
