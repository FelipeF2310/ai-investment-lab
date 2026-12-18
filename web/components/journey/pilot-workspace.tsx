"use client";
import { useEffect, useRef, useState } from "react";
import { computeEconomics } from "@/lib/domain";
import {
  parseScenario,
  scenarioLabels,
  type ScenarioFields,
} from "@/lib/domain/decision";
import {
  blankScenario,
  pilotAssessment,
  scenarioError,
  scenarioIssue,
} from "@/lib/domain/pilot-review";
import { assessment, count, type Study } from "@/lib/domain/adaptive-review";
import type { Pair } from "@/lib/domain/adaptive";
import { OutcomeTracker } from "./pilot-outcomes";
import { basisFor, matches, type Book } from "@/lib/domain/pilot-outcomes";
import { LabWordmark } from "../journey/journey-graphics";
import { ResultChat } from "./result-chat";
import { RecipeDownload } from "./pilot-recipe";
import type { RecipeScenario } from "@/lib/domain/pilot-recipe";
import { Readiness, Sensitivity } from "./pilot-insights";
import { BusinessValue } from "./business-value";
import { blankValue, valueIssue } from "@/lib/domain/business-value";
import type { GuideThread } from "@/lib/domain/guide-evidence";
import { AdaptiveEvidence } from "./adaptive-evidence";
import { money, num, pct } from "../review/review-format";
import { JourneyNav } from "./presentation";
import { PilotIntake } from "./pilot-intake";
import { PilotEvidence } from "./pilot-evidence";
import { PilotAnalysis } from "./pilot-analysis";
import type { PilotResult } from "@/lib/domain/pilot-analysis";
import { PilotBrief } from "./pilot-brief";
import styles from "./pilot.module.css";

function PilotScenario({
  fields,
  update,
  review,
}: {
  fields: ScenarioFields;
  update: (next: ScenarioFields) => void;
  review: Study;
}) {
  const error = scenarioIssue(fields);
  const results = computeEconomics(parseScenario(fields));
  const delta = review.work.difference_minutes_per_case;
  return (
    <>
      <h2>What would the released time be worth?</h2>
      <p>
        Estimate the value of time your team could put to other work. Enter all
        five assumptions for a monthly estimate, or leave unknowns blank and
        continue to your brief. These estimates do not establish cash savings.
      </p>
      <div className={styles.columns}>
        <div>
          {"data" in review && review.initiative.comparable !== true && (
            <p className={styles.hold}>
              The case mix is different or unconfirmed. Check like-for-like time
              before assuming savings.
            </p>
          )}
          <h3>Monthly assumptions</h3>
          {(Object.keys(scenarioLabels) as (keyof ScenarioFields)[]).map(
            (key) => (
              <div key={key} className="field">
                <label htmlFor={"local-" + key}>{scenarioLabels[key]}</label>
                <input
                  id={"local-" + key}
                  inputMode={key === "monthly_cases" ? "numeric" : "decimal"}
                  autoComplete="off"
                  value={fields[key]}
                  maxLength={24}
                  onChange={(e) => update({ ...fields, [key]: e.target.value })}
                  aria-invalid={error?.field === key}
                  aria-describedby={
                    error?.field === key
                      ? "scenario-error"
                      : key === "realization_rate"
                        ? "realization-guide"
                        : key === "minutes_saved_per_case"
                          ? "work-guide"
                          : undefined
                  }
                />
                {error?.field === key && (
                  <p id="scenario-error" role="alert" className={styles.error}>
                    {error.message}
                  </p>
                )}
                {key === "hourly_value" && (
                  <p className="fine">What is one hour of staff time worth?</p>
                )}
                {key === "monthly_incremental_cost" && (
                  <p className="fine">
                    Include extra software, model usage and support costs.
                  </p>
                )}
                {key === "realization_rate" && (
                  <p className="fine" id="realization-guide">
                    Enter 0 to 100 for the share of released time put to useful
                    work.
                  </p>
                )}
                {key === "minutes_saved_per_case" && (
                  <p className="fine" id="work-guide">
                    {delta === null
                      ? "Staff time is incomplete."
                      : `Reported baseline minus candidate time is ${num(delta, 3)} minutes per eligible case.`}{" "}
                    Estimate released time independently.
                  </p>
                )}
              </div>
            ),
          )}
        </div>
        <div className={styles.summary} aria-live="polite">
          <h3>Modeled monthly value after cost</h3>
          <strong className={styles.value}>
            {error
              ? "Check inputs"
              : money(results.value_less_incremental_cost, "Unknown")}
          </strong>
          {error ? (
            <p>Correct the highlighted assumption to update the estimate.</p>
          ) : results.status !== "available" ? (
            <p>
              Still needed for an estimate ·{" "}
              {results.missing_fields
                .map((k) => scenarioLabels[k as keyof ScenarioFields])
                .join(", ")}
              .
            </p>
          ) : (
            <>
              <dl>
                <dt>Hours released</dt>
                <dd>{num(results.released_hours, 2)}</dd>
                <dt>Useful capacity value</dt>
                <dd>{money(results.realized_capacity_value)}</dd>
                <dt>Monthly cost</dt>
                <dd>{money(parseScenario(fields).monthly_incremental_cost)}</dd>
                <dt>Break-even realization</dt>
                <dd>
                  {results.break_even_status === "unattainable"
                    ? "Above 100%"
                    : results.break_even_status === "not_applicable"
                      ? "Undefined at zero capacity"
                      : pct(results.break_even_realization_rate)}
                </dd>
              </dl>
            </>
          )}
          <p className="fine">
            Cases × minutes ÷ 60 × hourly value × realization, less monthly
            cost.
          </p>
          <p>
            {review.checks.status === "pass"
              ? "The evidence checks are independent of this estimate."
              : "A positive estimate cannot remove the evidence gaps."}
          </p>
        </div>
      </div>
    </>
  );
}

type Props = {
  active: boolean;
  analysisEnabled: boolean;
  onBack: () => void;
  onDirtyChange: (dirty: boolean) => void;
};
const names = ["Overview", "Evidence", "Value scenario", "Decision brief"];

export function PilotWorkspace(props: Props) {
  const [session, setSession] = useState(0);
  return (
    <PilotSession
      key={session}
      {...props}
      onClear={() => setSession((id) => id + 1)}
    />
  );
}

function PilotSession({
  active,
  analysisEnabled,
  onBack,
  onDirtyChange,
  onClear,
}: Props & { onClear: () => void }) {
  const [study, setStudy] = useState<Study>();
  const [analysis, setAnalysis] = useState<PilotResult | null>(null);
  const [stage, setStage] = useState(-1);
  const [editing, setEditing] = useState(false);
  const reviewing = study && !editing;
  const [intakeDirty, setIntakeDirty] = useState(false);
  const [exhausted, setExhausted] = useState(false);
  const [book, setBook] = useState<Book>();
  const [entryDirty, setEntryDirty] = useState(false);
  const hasWork = !!study || intakeDirty || !!book || entryDirty;
  useEffect(() => onDirtyChange(hasWork), [hasWork, onDirtyChange]);
  useEffect(() => {
    // A requested download can be cancelled. Only clearing removes the tab copy.
    if (!hasWork) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasWork]);
  const [fields, setFields] = useState(blankScenario);
  const [valueDraft, setValueDraft] = useState(blankValue);
  const basis = study ? basisFor(study, fields, valueDraft) : undefined;
  const [source, setSource] = useState<Pair>();
  const [thread, setThread] = useState<GuideThread>({
    turns: [],
    text: "",
    view: 0,
  });
  const scenarioInvalid =
    valueDraft.kind === "time" ? scenarioError(fields) : valueIssue(valueDraft);
  const heading = useRef<HTMLElement>(null);
  useEffect(() => {
    if (active) {
      if (stage === 0 && source) return;
      heading.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }, [stage, active, editing]);
  function navigate(next: number) {
    setSource(undefined);
    if (reviewing || next === -1) setStage(next);
  }
  function acceptReview(next: Study, recipe?: RecipeScenario) {
    if (study && next.input_sha256 !== study.input_sha256) {
      if (
        !window.confirm(
          "Start a new review with these inputs? This clears the previous questions, assumptions and decision" +
            (analysis ? " and the AI analysis in this tab" : "") +
            ". Cancel to keep editing or return to the existing review.",
        )
      )
        return;
      setThread({ turns: [], text: "", view: 0 });
      setValueDraft(blankValue);
      setFields(blankScenario);
      setAnalysis(null);
    }
    if (recipe) {
      if (
        study &&
        next.input_sha256 === study.input_sha256 &&
        !window.confirm(
          "Replace the scenario with the recipe assumptions? Your decision text stays here. Recheck it against the new scenario.",
        )
      )
        return;
      setFields(recipe.fields);
      setValueDraft(recipe.valueDraft);
    }
    setSource(undefined);
    setStudy(next);
    setEditing(false);
    setStage(0);
  }
  function clear() {
    if (
      window.confirm(
        "Clear this initiative, CSV, assumptions, decision, chat and outcome tracker from the tab? This cannot be undone." +
          (analysisEnabled
            ? " Any AI analysis in this tab will also be cleared. Data already sent cannot be recalled."
            : ""),
      )
    )
      onClear();
  }

  // Keep only controlled React state when an example takes the screen.
  // The optional request component unmounts on leaving Evidence. Only a
  // validated result survives navigation, never consent or a pending request.
  return (
    <div className="connected-journey" hidden={!active}>
      {active && (
        <>
          <a
            className="skip"
            href="#review-stage"
            onClick={(e) => {
              e.preventDefault();
              heading.current?.focus();
            }}
          >
            Skip to review
          </a>
          <aside className="journey-rail" aria-label="Review journey">
            <a
              href="#review-stage"
              className="brand"
              onClick={(e) => {
                e.preventDefault();
                navigate(-1);
                heading.current?.focus();
              }}
            >
              <LabWordmark />
            </a>
            <div className={styles.switcher}>
              <button type="button" onClick={onBack}>
                Back to examples
              </button>
              <button type="button" onClick={clear}>
                Clear my data
              </button>
            </div>
            <JourneyNav
              stage={stage}
              overviewOnly={!reviewing}
              onNavigate={navigate}
            />
            <p className="journey-rail-note">
              Switching keeps local work in this tab. Reloading clears it.
            </p>
          </aside>
        </>
      )}
      <div className="journey-main">
        {active && (
          <header className="journey-topbar">
            <strong>{names[stage + 1]}</strong>
            <span>
              {!analysisEnabled
                ? "Local review · No AI requests"
                : analysis
                  ? "CSV review · AI analysis available"
                  : "CSV review · AI optional"}
            </span>
            {reviewing && (
              <ResultChat
                key={study.input_sha256}
                review={study}
                openRows={
                  "data" in study
                    ? (pair) => {
                        setStage(0);
                        setSource({ ...pair });
                      }
                    : undefined
                }
                chat={{
                  analysisEnabled,
                  analysis,
                  exhausted,
                  onExhausted: () => setExhausted(true),
                  thread,
                  update: setThread,
                }}
              />
            )}
          </header>
        )}
        <main className={`shell ${styles.content}`}>
          <section
            id={active ? "review-stage" : undefined}
            tabIndex={-1}
            ref={heading}
            aria-label={names[stage + 1]}
          >
            {!reviewing && (
              <PilotIntake
                active={active}
                analysisEnabled={analysisEnabled}
                exhausted={exhausted}
                onExhausted={() => setExhausted(true)}
                initialReview={study}
                onReview={acceptReview}
                onDirtyChange={setIntakeDirty}
                onCancel={editing ? () => setEditing(false) : undefined}
              />
            )}
            {active && reviewing && (
              <>
                <header>
                  <p className="eyebrow">Your initiative</p>
                  <h1>{study.initiative.title}</h1>
                  <p className="journey-request">
                    <strong>Decision requested</strong>
                    {study.initiative.proposal}
                  </p>
                  <div
                    className={
                      study.checks.status === "pass"
                        ? styles.notice
                        : styles.hold
                    }
                  >
                    <strong>Current assessment · Rules-based</strong>
                    <p>
                      {"data" in study
                        ? assessment(study)
                        : pilotAssessment(study)}
                    </p>
                  </div>
                </header>
                {stage === -1 && (
                  <>
                    <Readiness study={study} />
                    {"data" in study && (
                      <RecipeDownload
                        study={study}
                        fields={fields}
                        valueDraft={valueDraft}
                      />
                    )}
                    <h2>Review inputs</h2>
                    <p>
                      <strong>Success means</strong> {study.initiative.success}
                    </p>
                    <p>
                      {"data" in study ? (
                        <>
                          {count(study.data.rows.length)} rows ·{" "}
                          {study.mapping.baseline} compared with{" "}
                          {study.mapping.candidate} ·{" "}
                          {study.data.columns[study.mapping.group]?.name ??
                            "Overall only"}
                          . Your targets are at least {study.criteria.floor}%
                          success, at least {study.criteria.coverage}% coverage
                          and a decline of at most {study.criteria.decline}{" "}
                          points.
                        </>
                      ) : (
                        "Four aggregate CSV rows cover the baseline and candidate for routine and complex cases."
                      )}{" "}
                      You marked the case mix as{" "}
                      {study.initiative.comparable === null
                        ? "unknown"
                        : study.initiative.comparable
                          ? "comparable"
                          : "different"}
                      .
                    </p>
                    <p>
                      To correct a detail or replace the file, edit the inputs.
                      You can cancel and keep your current review. Export your
                      decision first if you want a copy.
                    </p>
                  </>
                )}
                {stage === 0 && (
                  <div className="journey-evidence">
                    <Readiness study={study} />
                    <PilotAnalysis
                      key={study.input_sha256}
                      enabled={analysisEnabled}
                      study={study}
                      active={active}
                      result={analysis}
                      onResult={setAnalysis}
                      exhausted={exhausted}
                      onExhausted={() => setExhausted(true)}
                    />
                    {"data" in study ? (
                      <AdaptiveEvidence
                        study={study}
                        select={source}
                        view={thread.view}
                        changeView={(view) => {
                          setSource(undefined);
                          setThread({ ...thread, view });
                        }}
                      />
                    ) : (
                      <PilotEvidence study={study} />
                    )}
                  </div>
                )}
                {stage === 1 &&
                  ("data" in study ? (
                    <BusinessValue draft={valueDraft} update={setValueDraft}>
                      <PilotScenario
                        fields={fields}
                        update={setFields}
                        review={study}
                      />
                    </BusinessValue>
                  ) : (
                    <PilotScenario
                      fields={fields}
                      update={setFields}
                      review={study}
                    />
                  ))}
                {(stage === 1 || stage === 2) && (
                  <Sensitivity
                    study={study}
                    fields={fields}
                    valueDraft={valueDraft}
                  />
                )}
              </>
            )}
            {study && (
              <PilotBrief
                key={study.input_sha256}
                active={active && !editing && stage === 2}
                study={study}
                analysis={analysis}
                fields={fields}
                valueDraft={"data" in study ? valueDraft : undefined}
                book={
                  basis && book && matches(book.basis, basis) ? book : undefined
                }
                entryDirty={entryDirty}
                onScenario={() => navigate(1)}
              />
            )}
            {active && reviewing && stage === 2 && "data" in study && (
              <RecipeDownload
                study={study}
                fields={fields}
                valueDraft={valueDraft}
              />
            )}
            <OutcomeTracker
              stage={stage}
              active={
                active && !editing && (!study || stage === 2 || stage === 1)
              }
              basis={basis}
              book={book}
              update={setBook}
              onDirty={setEntryDirty}
            />
          </section>
          {active && reviewing && stage < 2 && (
            <div className="action-bar">
              {stage === -1 ? (
                <button type="button" onClick={() => setEditing(true)}>
                  Edit inputs
                </button>
              ) : (
                <button
                  aria-label={"Back to " + names[stage].toLowerCase()}
                  onClick={() => navigate(stage - 1)}
                >
                  Back
                  <span className={styles.backTarget}>
                    {" "}
                    to {names[stage].toLowerCase()}
                  </span>
                </button>
              )}
              <button
                className="primary"
                onClick={() => navigate(stage + 1)}
                disabled={stage === 1 && !!scenarioInvalid}
              >
                Continue to {names[stage + 2].toLowerCase()}
              </button>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
