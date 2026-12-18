import { useEffect, useRef, useState } from "react";
import type { Initiative, PilotCsv } from "@/lib/domain/pilot-contract";
import { PILOT_TEMPLATE, readPilotCsv } from "@/lib/domain/pilot-csv";
import { reviewPilot, type LocalReview } from "@/lib/domain/pilot-review";
import styles from "./pilot.module.css";

type Import =
  | { kind: "empty" | "reading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; csv: PilotCsv; filename: string };

export function PilotIntake({
  active,
  onReview,
}: {
  active: boolean;
  onReview: (study: LocalReview) => void;
}) {
  const [form, setForm] = useState<Initiative>({
    title: "",
    proposal: "",
    success: "",
    comparable: null,
  });
  const [file, setFile] = useState<Import>({ kind: "empty" });
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState("");
  const sequence = useRef(0);
  useEffect(() => {
    if (!active) {
      setProcessing(false);
      setFile((current) =>
        current.kind === "reading" ? { kind: "empty" } : current,
      );
    }
    return () => {
      sequence.current++;
    };
  }, [active]);
  if (!active) return null;

  async function select(input: HTMLInputElement) {
    const upload = input.files?.[0];
    if (!upload) return;
    input.value = "";
    const id = ++sequence.current;
    setFile({ kind: "reading" });
    setError("");
    try {
      const csv = await readPilotCsv(upload);
      if (id === sequence.current)
        setFile({ kind: "ready", csv, filename: upload.name });
    } catch (e) {
      if (id === sequence.current)
        setFile({
          kind: "error",
          message:
            e instanceof Error
              ? e.message
              : "Unable to read this CSV. Choose another file.",
        });
    }
  }

  async function start(event: React.FormEvent) {
    event.preventDefault();
    if (file.kind !== "ready" || processing) return;
    if (!form.title.trim() || !form.proposal.trim() || !form.success.trim()) {
      setError(
        "Enter the initiative, decision requested and definition of success.",
      );
      return;
    }
    const id = ++sequence.current;
    setProcessing(true);
    try {
      const result = await reviewPilot(form, file.csv);
      if (id === sequence.current) onReview(result);
    } catch {
      if (id === sequence.current) {
        setProcessing(false);
        setError(
          "Could not bind the review to your evidence. Use a current browser on HTTPS or localhost and try again.",
        );
      }
    }
  }

  return (
    <>
      <header className="journey-opening">
        <p className="eyebrow">Your own data · Local review</p>
        <h1>Evaluate your own AI initiative</h1>
        <p className="journey-lead">
          Compare your current process with an AI pilot. Check results for
          routine and complex cases, test the economics and write a decision
          brief.
        </p>
      </header>
      <p className={styles.notice}>
        <strong>Only in this tab.</strong> Use non-sensitive group totals. No
        uploads, AI calls or automatic saves. Reloading clears your work. Export
        your brief to keep it.
      </p>
      <form onSubmit={start} autoComplete="off" spellCheck={false}>
        <div className={styles.columns}>
          <fieldset className={styles.section} disabled={processing}>
            <legend>Define the initiative</legend>
            <div className="field">
              <label htmlFor="pilot-title">Initiative name</label>
              <input
                id="pilot-title"
                autoComplete="off"
                required
                maxLength={100}
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="e.g. Support ticket triage"
              />
            </div>
            <div className="field">
              <label htmlFor="pilot-proposal">Decision requested</label>
              <textarea
                id="pilot-proposal"
                required
                rows={2}
                maxLength={500}
                value={form.proposal}
                onChange={(e) => setForm({ ...form, proposal: e.target.value })}
                placeholder="Should we extend the pilot to the entire support team?"
              />
            </div>
            <div className="field">
              <label htmlFor="pilot-success">What counts as success?</label>
              <textarea
                id="pilot-success"
                required
                rows={2}
                maxLength={500}
                value={form.success}
                onChange={(e) => setForm({ ...form, success: e.target.value })}
                placeholder="A reviewer confirms the ticket reached the right queue."
              />
            </div>
            <div className="field">
              <label htmlFor="pilot-mix">
                Were the baseline and pilot case mixes comparable?
              </label>
              <select
                id="pilot-mix"
                value={
                  form.comparable === null ? "unknown" : String(form.comparable)
                }
                onChange={(e) =>
                  setForm({
                    ...form,
                    comparable:
                      e.target.value === "unknown"
                        ? null
                        : e.target.value === "true",
                  })
                }
              >
                <option value="unknown">Unknown</option>
                <option value="true">Yes</option>
                <option value="false">No</option>
              </select>
            </div>
          </fieldset>
          <section
            className={styles.importer}
            aria-labelledby="pilot-upload-title"
          >
            <h2 id="pilot-upload-title">Add your pilot results</h2>
            <p>
              Fill in four rows, one for each routine and complex group in the
              baseline and the AI candidate.
            </p>
            <a
              className={styles.download}
              download="ai-pilot-template.csv"
              href={
                "data:text/csv;charset=utf-8," +
                encodeURIComponent(PILOT_TEMPLATE)
              }
            >
              Download CSV template <span aria-hidden="true">↓</span>
            </a>
            <details className={styles.guide}>
              <summary>How to fill in the template</summary>
              <p>
                Keep the column names and row labels. Use the same definition of
                success for both processes. Each group needs at least one
                eligible case.
              </p>
              <dl>
                <dt>eligible</dt>
                <dd>All cases in the group.</dd>
                <dt>observed</dt>
                <dd>Cases with a known outcome, including failures.</dd>
                <dt>successful</dt>
                <dd>Observed cases that met your definition of success.</dd>
                <dt>Four staff time columns</dt>
                <dd>
                  Total minutes across eligible cases for handling, review,
                  correction and fallback. Leave an unknown total blank. Use 0
                  only for measured zero.
                </dd>
              </dl>
              <p>
                Use whole counts and up to three decimal places for minutes.
                Save as a comma-separated UTF-8 CSV. Remove names, identifiers,
                formulas and extra columns.
              </p>
            </details>
            <div className={styles.picker}>
              <label htmlFor="pilot-file">Pilot results CSV</label>
              <div className={styles.file}>
                <span aria-hidden="true">
                  {file.kind === "ready" ? "Replace CSV" : "Choose CSV file"}
                </span>
                <input
                  type="file"
                  id="pilot-file"
                  accept=".csv,text/csv"
                  disabled={processing}
                  aria-describedby="csv-help"
                  onChange={(e) => void select(e.currentTarget)}
                />
              </div>
              <p id="csv-help" className="fine">
                CSV only · 64 KiB maximum
              </p>
              <div role="status">
                {file.kind === "reading" ? (
                  "Checking rows…"
                ) : file.kind === "ready" ? (
                  <>
                    <strong>4 rows checked</strong> · {file.filename}
                  </>
                ) : null}
              </div>
              {file.kind === "error" && (
                <p role="alert" className={styles.error}>
                  {file.message}
                </p>
              )}
            </div>
            <p className="fine">
              The review uses fixed demonstration rules. It cannot verify the
              accuracy of the file.
            </p>
          </section>
        </div>
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        <div className="action-bar">
          <span className="fine">
            {file.kind === "ready"
              ? "Your file is ready for local review."
              : "Choose a completed template to continue."}
          </span>
          <button
            className="primary"
            disabled={processing || file.kind !== "ready"}
            type="submit"
          >
            {processing ? "Preparing review…" : "Review my evidence"}
          </button>
        </div>
      </form>
    </>
  );
}
