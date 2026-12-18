import { useEffect, useRef, useState } from "react";
import type { PilotResult } from "@/lib/domain/pilot-analysis";
import { computeEconomics } from "@/lib/domain";
import {
  actionLabels,
  affirmRationale,
  decisionIssues,
  emptyDecision,
  parseScenario,
  rationaleAffirmed,
  scenarioLabels,
  type Action,
  type Decision,
  type DecisionIssue,
  type ScenarioFields,
  type RationaleAffirmation,
} from "@/lib/domain/decision";
import { pilotRecord, scenarioError } from "@/lib/domain/pilot-review";
import { adaptiveRecord, type Study } from "@/lib/domain/adaptive-review";
import { money } from "../review/review-format";
import styles from "./pilot.module.css";

const keys = Object.keys(scenarioLabels) as (keyof ScenarioFields)[];
const monthly = (fields: ScenarioFields) =>
  scenarioError(fields)
    ? "Check inputs"
    : money(
        computeEconomics(parseScenario(fields)).value_less_incremental_cost,
        "Unknown",
      );

export function PilotBrief({
  active,
  analysis,
  study,
  fields,
  onScenario,
}: {
  active: boolean;
  analysis: PilotResult | null;
  study: Study;
  fields: ScenarioFields;
  onScenario: () => void;
}) {
  const [decision, setDecision] = useState<Decision>(emptyDecision);
  const [affirmation, setAffirmation] = useState<RationaleAffirmation | null>(
    null,
  );
  const [error, setError] = useState("");
  const [requested, setRequested] = useState(false);
  const [issue, setIssue] = useState<DecisionIssue>();
  const feedback = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    setRequested(false);
    setError("");
    setIssue(undefined);
  }, [active, fields]);
  useEffect(() => {
    if (requested || error)
      feedback.current?.scrollIntoView({ block: "nearest" });
  }, [requested, error]);
  useEffect(() => {
    if (issue)
      form.current
        ?.querySelector<HTMLElement>('[aria-invalid="true"]')
        ?.focus();
  }, [issue]);
  if (!active) return null;
  const invalid = scenarioError(fields);
  const pending =
    !!decision.rationale.trim() &&
    !rationaleAffirmed(decision.rationale, fields, affirmation);
  const blocked = study.checks.blocked_actions;
  function edit<K extends keyof Decision>(key: K, value: Decision[K]) {
    if (
      key === "rationale" &&
      value.trim() !== decision.rationale.trim() &&
      !invalid
    )
      setAffirmation(affirmRationale(value, fields, "rationale_updated"));
    setError("");
    setRequested(false);
    if (issue?.field === key) setIssue(undefined);
    setDecision({ ...decision, [key]: value });
  }
  function validation(field: keyof Decision, help?: string) {
    const invalid = issue?.field === field;
    return {
      "aria-invalid": invalid,
      "aria-describedby": invalid ? "pilot-field-error" : help,
    };
  }
  function fieldError(field: keyof Decision) {
    return (
      issue?.field === field && (
        <p className={styles.error} id="pilot-field-error" role="alert">
          {issue.message}
        </p>
      )
    );
  }
  function download(event: React.FormEvent) {
    event.preventDefault();
    setRequested(false);
    setError("");
    try {
      const record =
        "data" in study
          ? adaptiveRecord(study, fields, decision, affirmation, analysis)
          : pilotRecord(study, fields, decision, affirmation, analysis);
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(record, null, 2)], {
          type: "application/json",
        }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = "pilot-decision.json";
      try {
        link.click();
        setRequested(true);
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch (e) {
      // Native required validation permits whitespace alone. Bring the
      // reviewer's attention back to the field flagged by the domain check.
      const [first] = decisionIssues(decision, fields, study, affirmation);
      if (first && first.field !== "economics") {
        setIssue(first);
        return;
      }
      setError(
        e instanceof Error
          ? e.message
          : "Download failed. Your work is still in this tab.",
      );
    }
  }

  return (
    <form ref={form} onSubmit={download} autoComplete="off" spellCheck={false}>
      <h2>Your decision</h2>
      <p>
        Choose a next step, explain why and set a follow-up date. All five
        fields are required. The preview updates as you type. Export to keep a
        copy before closing this tab.
      </p>
      {analysis && (
        <details>
          <summary>AI analysis of outcome counts · included in export</summary>
          <p>{analysis.analysis}</p>
          <p>
            <strong>Suggested check</strong> · {analysis.next_check}
          </p>
          <p className="fine">
            Check these claims against the rows in Evidence. The model did not
            see your scenario or decision.
          </p>
        </details>
      )}
      {invalid && (
        <p role="alert" className={styles.error}>
          Correct the value scenario before exporting. {invalid}{" "}
          <button type="button" onClick={onScenario}>
            Edit assumptions
          </button>
        </p>
      )}
      {pending && !invalid && (
        <div role="alert" className={styles.hold}>
          <strong>Review your rationale again</strong>
          {affirmation ? (
            <>
              <p>
                Your previous scenario modeled{" "}
                {monthly(affirmation.scenario_fields)} per month. The current
                scenario models {monthly(fields)} per month.
              </p>
              <ul>
                {keys
                  .filter(
                    (key) => affirmation.scenario_fields[key] !== fields[key],
                  )
                  .map((key) => (
                    <li key={key}>
                      {scenarioLabels[key]} ·{" "}
                      {affirmation.scenario_fields[key] || "Unknown"} →{" "}
                      {fields[key] || "Unknown"}
                    </li>
                  ))}
              </ul>
            </>
          ) : (
            <p>
              Your earlier inputs were invalid. The current scenario models{" "}
              {monthly(fields)} per month.
            </p>
          )}
          <p>
            Update your rationale or confirm that it still applies before
            exporting.
          </p>
          <button
            type="button"
            onClick={() =>
              setAffirmation(
                affirmRationale(
                  decision.rationale,
                  fields,
                  "explicit_reaffirmation",
                ),
              )
            }
          >
            Keep rationale for this scenario
          </button>
        </div>
      )}
      <div className={styles.columns}>
        <div>
          <div className="field">
            <label htmlFor="local-action">Next step</label>
            <select
              id="local-action"
              {...validation(
                "action",
                blocked.includes("expand") ? "pilot-blocked" : undefined,
              )}
              required
              value={decision.action}
              onChange={(e) => edit("action", e.target.value as Action)}
            >
              <option value="">Choose an action</option>
              {(Object.keys(actionLabels) as Action[]).map((key) => (
                <option key={key} disabled={blocked.includes(key)} value={key}>
                  {actionLabels[key]}
                </option>
              ))}
            </select>
            {fieldError("action")}
            {blocked.includes("expand") && (
              <p className="fine" id="pilot-blocked">
                Expansion is unavailable. See the current assessment above for
                what to check.
              </p>
            )}
          </div>
          <div className="field">
            <label htmlFor="local-reason">Rationale</label>
            <textarea
              id="local-reason"
              {...validation("rationale")}
              rows={4}
              maxLength={2000}
              required
              value={decision.rationale}
              onChange={(e) => edit("rationale", e.target.value)}
            />
            {fieldError("rationale")}
          </div>
          <div className="field">
            <label htmlFor="local-condition">
              What would change your decision?
            </label>
            <textarea
              id="local-condition"
              {...validation("condition")}
              rows={2}
              maxLength={1000}
              required
              value={decision.condition}
              onChange={(e) => edit("condition", e.target.value)}
            />
            {fieldError("condition")}
          </div>
          <div className="field">
            <label htmlFor="local-owner">Next review owner role</label>
            <input
              id="local-owner"
              {...validation("owner")}
              maxLength={120}
              required
              placeholder="e.g. Operations lead"
              value={decision.owner}
              onChange={(e) => edit("owner", e.target.value)}
            />
            {fieldError("owner")}
          </div>
          <div className="field">
            <label htmlFor="local-date">Next review date</label>
            <input
              id="local-date"
              {...validation("reviewDate")}
              type="date"
              required
              value={decision.reviewDate}
              onChange={(e) => edit("reviewDate", e.target.value)}
            />
            {fieldError("reviewDate")}
          </div>
        </div>
        <section className={styles.summary} aria-label="Decision preview">
          <p className="eyebrow">Decision brief</p>
          <h3>
            {decision.action
              ? actionLabels[decision.action]
              : "No decision selected"}
          </h3>
          <p className={styles.prose}>
            {decision.rationale.trim()
              ? decision.rationale
              : "Your rationale will appear here."}
          </p>
          <dl>
            <dt>Reconsider when</dt>
            <dd>
              {decision.condition.trim() ? decision.condition : "To be defined"}
            </dd>
            <dt>Next review</dt>
            <dd>
              {decision.owner.trim() || "Unassigned"} ·{" "}
              {decision.reviewDate || "No date"}
            </dd>
            <dt>Modeled monthly value after cost</dt>
            <dd>{monthly(fields)} · Estimate only</dd>
          </dl>
          <button type="button" onClick={onScenario}>
            Review assumptions
          </button>
        </section>
      </div>
      <div className="action-bar">
        <p className="fine" id="pilot-disclosure">
          {"data" in study
            ? "Download your decision, assumptions, written inputs, column names, mapping values, targets and group and date summaries. Original records stay out of the export."
            : "Download a JSON file with your decision, original CSV rows, checks and assumptions."}{" "}
          {analysis && "The AI analysis is included separately. "}
          Open it in a text editor to read it. The app can’t reopen it as a
          draft.
        </p>
        <button
          className="primary"
          type="submit"
          disabled={pending || !!invalid}
          aria-describedby="pilot-disclosure"
        >
          Export JSON record
        </button>
      </div>
      <div ref={feedback}>
        <div role="status">
          {requested && (
            <p className={styles.notice}>
              Download requested. Look for <strong>pilot-decision.json</strong>{" "}
              in your downloads. Keep it private. Once you have a copy, use
              “Clear my data” to remove this review from the tab.
            </p>
          )}
        </div>
        {error && (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        )}
      </div>
    </form>
  );
}
