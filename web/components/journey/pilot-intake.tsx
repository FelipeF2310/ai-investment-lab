import { useEffect, useRef, useState } from "react";
import type { Initiative, PilotCsv } from "@/lib/domain/pilot-contract";
import {
  PILOT_TEMPLATE,
  PILOT_HEADERS,
  parsePilotCsv,
} from "@/lib/domain/pilot-csv";
import { reviewPilot } from "@/lib/domain/pilot-review";
import styles from "./pilot.module.css";

import type { Dataset, Mapping, Criteria } from "@/lib/domain/adaptive";
import { importDataset, suggestMapping } from "@/lib/domain/adaptive-import";
import { type Study, prepareStudy, count } from "@/lib/domain/adaptive-review";
import { AdaptiveSetup } from "./adaptive-setup";
import { ColumnAdvice } from "./pilot-guide";
import { applyColumns } from "@/lib/domain/guide-evidence";
import { RecipeImport } from "./pilot-recipe";
import type { RecipeScenario } from "@/lib/domain/pilot-recipe";
import a from "./adaptive.module.css";

type Ready = {
  kind: "ready";
  filename?: string;
  data?: Dataset;
  csv?: PilotCsv;
  mapping?: Mapping;
  recipe?: RecipeScenario;
  mixPending?: boolean;
};
function restore(study: Study): Ready {
  if ("data" in study)
    return { kind: "ready", data: study.data, mapping: study.mapping };
  return { kind: "ready", csv: study.csv };
}
type Import =
  | { kind: "empty" }
  | { kind: "reading"; previous?: Ready }
  | { kind: "error"; message: string; previous?: Ready }
  | Ready;

export function PilotIntake({
  active,
  analysisEnabled,
  exhausted,
  onExhausted,
  onReview,
  initialReview,
  onCancel,
  onDirtyChange,
}: {
  active: boolean;
  analysisEnabled: boolean;
  exhausted: boolean;
  onExhausted: () => void;
  onReview: (study: Study, recipe?: RecipeScenario) => void;
  initialReview?: Study;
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
    initialReview ? restore(initialReview) : { kind: "empty" },
  );
  const [targets, setTargets] = useState<Criteria>(
    initialReview && "data" in initialReview
      ? initialReview.criteria
      : { floor: 95, decline: 2, coverage: 100 },
  );
  const [confirmed, confirm] = useState(false);
  const operation = useRef<AbortController | null>(null);
  const issue = useRef<HTMLParagraphElement>(null);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (error) issue.current?.focus();
  }, [error]);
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
      operation.current?.abort();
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
    file.kind === "ready" && file.mixPending && "a case mix answer",
    file.kind === "ready" &&
      file.mapping &&
      !confirmed &&
      "confirmation of the mapping",
  ].filter(Boolean);

  async function select(input: HTMLInputElement) {
    const upload = input.files?.[0];
    if (!upload) return;
    input.value = "";
    const id = ++sequence.current;
    operation.current?.abort();
    const ctl = (operation.current = new AbortController());
    confirm(false);
    setFile({ kind: "reading", previous });
    setError("");
    try {
      const data = await importDataset(upload, ctl.signal);
      if (id !== sequence.current) return;
      // Preserve the original template contract only for its exact shape.
      const template =
        data.rows.length === 4 &&
        data.columns.length === PILOT_HEADERS.length &&
        data.columns.every((c, i) => c.name === PILOT_HEADERS[i]) &&
        data.rows.every(
          (r) =>
            ["baseline", "candidate"].includes(r[0]) &&
            ["routine", "complex"].includes(r[1]),
        );
      const templateText =
        template && upload.size <= 65536
          ? new TextDecoder("utf-8", { fatal: true }).decode(
              await upload.arrayBuffer(),
            )
          : "";
      const csv =
        templateText.split(/\r?\n/, 1)[0].replaceAll('"', "") ===
        PILOT_HEADERS.join(",")
          ? parsePilotCsv(templateText)
          : undefined;
      if (id === sequence.current) {
        if (
          previous &&
          (previous.recipe || previous.data?.sha256 !== data.sha256)
        )
          setForm((current) => ({ ...current, comparable: null }));
        setFile({
          kind: "ready",
          data,
          csv,
          filename: upload.name,
          mapping: csv ? undefined : suggestMapping(data),
        });
      }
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
      const ctl = (operation.current = new AbortController());
      const result =
        file.mapping && file.data
          ? await prepareStudy(
              file.data,
              { initiative: form, mapping: file.mapping, criteria: targets },
              ctl.signal,
            )
          : await reviewPilot(form, file.csv!);
      if (id === sequence.current) {
        setProcessing(false);
        onReview(result, file.recipe);
      }
    } catch (e) {
      if (id === sequence.current) {
        setProcessing(false);
        setError(
          file.mapping && e instanceof Error
            ? e.message
            : "Could not bind the review to your evidence. Use a current browser on HTTPS or localhost and try again.",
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
          Compare your current process with an AI pilot. Use your own columns
          and groups, or start with our four-row template.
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
            <strong>Your file stays in this tab.</strong> Use only non-sensitive
            data. Optional AI help can share column profiles, counts and
            criteria, or a question and selected context with OpenAI. Preview
            and agree to each request. Nothing is sent or saved automatically.
          </>
        ) : (
          <>
            <strong>Only in this tab.</strong> Use only non-sensitive data.
            Nothing is uploaded, sent to AI or saved automatically.
          </>
        )}{" "}
        Switching to examples keeps your work. Reloading clears it.
      </p>
      <form onSubmit={start} autoComplete="off" spellCheck={false}>
        <div className={a.upload}>
          <div>
            {" "}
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
                UTF-8 · One case or one group total per row · 32 MiB, 250,000
                rows and 5 million cells maximum
              </p>
              <div role="status" id="csv-status">
                {file.kind === "reading" ? (
                  "Checking rows…"
                ) : file.kind === "ready" ? (
                  <>
                    <strong>
                      {count(file.data?.rows.length ?? 4)} rows checked
                    </strong>{" "}
                    · {file.filename ?? "Current review data"}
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
          </div>
          <div>
            <h2>What to include</h2>
            <p>
              A column for the process and one for the outcome, or counts for
              eligible, observed and successful cases. Group, date and staff
              time are optional. For the standard template, expansion requires
              all four time columns.
            </p>{" "}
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
          </div>
        </div>
        {file.kind === "ready" && file.data && !processing && (
          <RecipeImport
            key={file.data.sha256}
            data={file.data}
            apply={({ mapping, criteria, initiative, scenario }) => {
              setFile({
                ...file,
                mapping: {
                  ...(file.mapping ?? suggestMapping(file.data!)),
                  ...mapping,
                },
                recipe: scenario,
                mixPending: true,
              });
              setTargets(criteria);
              setForm(initiative);
              confirm(false);
              setError("");
            }}
          />
        )}
        {file.kind === "ready" && file.csv && !file.mapping && (
          <p className={styles.notice}>
            Template detected. The standard review checks routine and complex
            cases with fixed criteria and requires all four time columns for
            expansion.{" "}
            {file.data && (
              <button
                type="button"
                onClick={() =>
                  setFile({ ...file, mapping: suggestMapping(file.data!) })
                }
              >
                Customize groups and criteria
              </button>
            )}
          </p>
        )}
        <fieldset className={styles.section} disabled={processing}>
          {file.kind === "ready" && file.mapping && file.data && (
            <>
              {!processing && (
                <ColumnAdvice
                  key={file.data.sha256}
                  data={file.data}
                  access={{ analysisEnabled, exhausted, onExhausted }}
                  apply={(patch) => {
                    if (!file.data || !file.mapping) return;
                    setFile({
                      ...file,
                      mapping: applyColumns(file.data, file.mapping, patch),
                    });
                    confirm(false);
                    setError("");
                  }}
                />
              )}
              <AdaptiveSetup
                data={file.data}
                map={file.mapping}
                targets={targets}
                set={(mapping) => {
                  setFile({ ...file, mapping });
                  confirm(false);
                  setError("");
                }}
                onTargets={(c) => {
                  setTargets(c);
                  confirm(false);
                  setError("");
                }}
              />
            </>
          )}
          <div className={a.initiative} onChange={() => confirm(false)}>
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
                  onChange={(e) =>
                    setForm({ ...form, proposal: e.target.value })
                  }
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
                  onChange={(e) =>
                    setForm({ ...form, success: e.target.value })
                  }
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
                    file.kind === "ready" && file.mixPending
                      ? ""
                      : form.comparable === null
                        ? "unknown"
                        : String(form.comparable)
                  }
                  onChange={(e) => {
                    if (file.kind === "ready" && file.mixPending)
                      setFile({ ...file, mixPending: false });
                    setForm({
                      ...form,
                      comparable:
                        e.target.value === "unknown"
                          ? null
                          : e.target.value === "true",
                    });
                  }}
                >
                  {file.kind === "ready" && file.mixPending && (
                    <option value="" disabled>
                      Choose for this CSV
                    </option>
                  )}
                  <option value="unknown">Unknown</option>
                  <option value="true">Yes</option>
                  <option value="false">No</option>
                </select>
                <p className="fine" id="pilot-mix-help">
                  Compare the types and difficulty of cases. You can continue
                  with No or Unknown, but expansion requires a comparable mix.
                </p>
              </div>
            </fieldset>
          </div>
          {file.kind === "ready" && file.mapping && (
            <label className={a.confirm}>
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => confirm(e.target.checked)}
              />
              I confirm the mapping, outcome definitions and review criteria.
            </label>
          )}
        </fieldset>
        {error && (
          <p className={styles.error} role="alert" ref={issue} tabIndex={-1}>
            {error}
          </p>
        )}
        {initialReview && (
          <p className={styles.notice}>
            <strong>Changing inputs starts a new assessment.</strong> You will
            be asked before clearing your assumptions, decision, chat and any AI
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
