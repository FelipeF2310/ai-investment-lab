import { useEffect, useRef, useState } from "react";
import type { Initiative, PilotCsv } from "@/lib/domain/pilot-contract";
import { PILOT_TEMPLATE, readPilotCsv } from "@/lib/domain/pilot-csv";
import { reviewPilot, type LocalReview } from "@/lib/domain/pilot-review";
import styles from "./pilot.module.css";

type Ready = { kind: "ready"; csv: PilotCsv; filename?: string };
type Import =
  | { kind: "empty" }
  | { kind: "reading"; previous?: Ready }
  | { kind: "error"; message: string; previous?: Ready }
  | Ready;

export function PilotIntake({
  active,
  analysisEnabled,
  onReview,
  initialReview,
  onCancel,
  onDirtyChange,
}: {
  active: boolean;
  analysisEnabled: boolean;
  onReview: (study: LocalReview) => void;
  initialReview?: LocalReview;
  onCancel?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const [form, setForm] = useState<Initiative>(
    initialReview?.initiative ?? {
      title: "",
      proposal: "",
      success: "",
      comparable: null,
    },
  );
  const [file, setFile] = useState<Import>(
    initialReview
      ? { kind: "ready", csv: initialReview.csv }
      : { kind: "empty" },
  );
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState("");
  const sequence = useRef(0);
  const dirty = Boolean(
    form.title ||
    form.proposal ||
    form.success ||
    form.comparable !== null ||
    file.kind !== "empty",
  );
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => {
    if (!active) {
      setProcessing(false);
      setFile((current) =>
        current.kind === "reading"
          ? {
              kind: "error",
              message: "The file check was interrupted. Choose the CSV again.",
              previous: current.previous,
            }
          : current,
      );
    }
    return () => {
      sequence.current++;
    };
  }, [active]);
  if (!active) return null;

  const previous =
    file.kind === "ready"
      ? file
      : file.kind === "empty"
        ? undefined
        : file.previous;
  const missing = [
    !form.title.trim() && "initiative name",
    !form.proposal.trim() && "decision requested",
    !form.success.trim() && "definition of success",
    file.kind !== "ready" && "a valid CSV",
  ].filter(Boolean);

  async function select(input: HTMLInputElement) {
    const upload = input.files?.[0];
    if (!upload) return;
    input.value = "";
    const id = ++sequence.current;
    setFile({ kind: "reading", previous });
    setError("");
    try {
      const csv = await readPilotCsv(upload);
      if (id === sequence.current)
        setFile({ kind: "ready", csv, filename: upload.name });
    } catch (e) {
      if (id === sequence.current)
        setFile({
          kind: "error",
          previous,
          message:
            e instanceof Error
              ? e.message
              : "Unable to read this CSV. Choose another file.",
        });
    }
  }

  async function start(event: React.FormEvent) {
    event.preventDefault();
    if (file.kind !== "ready" || processing || missing.length) return;
    setError("");
    const id = ++sequence.current;
    setProcessing(true);
    try {
      const result = await reviewPilot(form, file.csv);
      if (id === sequence.current) {
        setProcessing(false);
        onReview(result);
      }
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
        <h1>
          {initialReview
            ? "Edit your review inputs"
            : "Evaluate your own AI initiative"}
        </h1>
        <p className="journey-lead">
          Use the four-row CSV template to compare your current process
          (baseline) with your AI pilot (candidate) for routine and complex
          cases.
        </p>
        <a
          className={styles.download}
          download="ai-pilot-template.csv"
          href={
            "data:text/csv;charset=utf-8," + encodeURIComponent(PILOT_TEMPLATE)
          }
        >
          Download CSV template <span aria-hidden="true">↓</span>
        </a>
      </header>
      <p className={styles.notice}>
        {analysisEnabled ? (
          <>
            <strong>Your file stays in this tab.</strong> Use non-sensitive
            group totals. In Evidence, you can choose to share outcome counts
            and case mix with OpenAI after previewing them. Nothing is sent or
            saved automatically.
          </>
        ) : (
          <>
            <strong>Only in this tab.</strong> Use non-sensitive group totals.
            Nothing is uploaded, sent to AI or saved automatically.
          </>
        )}{" "}
        Switching to examples keeps your work. Reloading clears it.
      </p>
      <form onSubmit={start} autoComplete="off" spellCheck={false}>
        <div className={styles.columns}>
          <fieldset className={styles.section} disabled={processing}>
            <legend>Define the initiative</legend>
            <p className="fine">
              Complete all three text fields. Leave case mix as Unknown if
              you’re unsure.
            </p>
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
                aria-describedby="pilot-mix-help"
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
              <p className="fine" id="pilot-mix-help">
                Compare the types and difficulty of cases. You can continue with
                No or Unknown, but expansion requires a comparable mix.
              </p>
            </div>
          </fieldset>
          <section
            className={styles.importer}
            aria-labelledby="pilot-upload-title"
          >
            <h2 id="pilot-upload-title">Add your pilot results</h2>
            <p>
              Enter three counts in each row. You can review results without
              staff minutes, but expansion requires all four time columns for
              every group. Leave unknown minutes blank. Use 0 only if you
              measured zero.
            </p>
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
                  correction and fallback, in that order.
                </dd>
              </dl>
              <p>
                <strong>Example row</strong>
              </p>
              <code>candidate,routine,100,98,94,400,45,10,0</code>
              <p>
                Of 100 routine pilot cases, 98 had known outcomes and 94
                succeeded. The last four entries are group totals in minutes.
              </p>
              <p>
                Use whole counts and up to three decimal places for minutes.
                Save as a comma-separated UTF-8 CSV. Remove names, identifiers,
                formulas and extra columns.
              </p>
            </details>
            <div className={styles.picker}>
              <label htmlFor="pilot-file" id="pilot-file-label">
                Pilot results CSV
              </label>
              <div className={styles.file}>
                <span id="pilot-file-action">
                  {file.kind === "ready" ? "Replace CSV" : "Choose CSV file"}
                </span>
                <input
                  type="file"
                  id="pilot-file"
                  accept=".csv,text/csv"
                  disabled={processing}
                  aria-labelledby="pilot-file-action pilot-file-label"
                  aria-describedby="csv-help csv-status"
                  aria-invalid={file.kind === "error"}
                  aria-errormessage={
                    file.kind === "error" ? "pilot-file-error" : undefined
                  }
                  onChange={(e) => void select(e.currentTarget)}
                />
              </div>
              <p id="csv-help" className="fine">
                Required · UTF-8 CSV · 64 KiB maximum
              </p>
              <div role="status" id="csv-status">
                {file.kind === "reading" ? (
                  "Checking rows…"
                ) : file.kind === "ready" ? (
                  <>
                    <strong>4 rows checked</strong> ·{" "}
                    {file.filename ?? "Current review data"}
                  </>
                ) : null}
              </div>
              {file.kind === "error" && (
                <>
                  <p
                    role="alert"
                    id="pilot-file-error"
                    className={styles.error}
                  >
                    {file.message}{" "}
                    {previous &&
                      "Choose another file or restore the previous CSV to continue."}
                  </p>
                  {previous && (
                    <button type="button" onClick={() => setFile(previous)}>
                      Use previous CSV
                    </button>
                  )}
                </>
              )}
            </div>
            <p className="fine">
              Next, inspect the results and original rows. The review applies
              fixed rules and cannot verify the accuracy of your data.
            </p>
          </section>
        </div>
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        {initialReview && (
          <p className={styles.notice}>
            <strong>Changing inputs starts a new assessment.</strong> You will
            be asked before clearing your assumptions, decision and any AI
            analysis. Cancel edits to keep your existing review.
          </p>
        )}
        <div className="action-bar">
          <span className="fine" role="status" id="pilot-progress">
            {missing.length
              ? "Still needed — " + missing.join(", ") + "."
              : "Ready to review the evidence in this tab."}
          </span>
          {onCancel && (
            <button
              type="button"
              onClick={() => {
                sequence.current++;
                onCancel();
              }}
            >
              Cancel edits
            </button>
          )}
          <button
            className="primary"
            aria-describedby="pilot-progress"
            disabled={processing || missing.length > 0}
            type="submit"
          >
            {processing ? "Preparing review…" : "Review my evidence"}
          </button>
        </div>
      </form>
    </>
  );
}
