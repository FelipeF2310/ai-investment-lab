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
  type LocalReview,
} from "@/lib/domain/pilot-review";
import { money, num, pct } from "../review/review-format";
import { JourneyNav } from "./presentation";
import { PilotIntake } from "./pilot-intake";
import { PilotEvidence } from "./pilot-evidence";
import { PilotBrief } from "./pilot-brief";
import styles from "./pilot.module.css";

function PilotScenario({
  fields,
  update,
  review,
}: {
  fields: ScenarioFields;
  update: (next: ScenarioFields) => void;
  review: LocalReview;
}) {
  const error = scenarioError(fields);
  const results = computeEconomics(parseScenario(fields));
  const delta = review.work.difference_minutes_per_case;
  return (
    <>
      <h2>What would the released time be worth?</h2>
      <p>
        Model capacity in US dollars. Use your own assumptions and leave
        unknowns blank. These estimates do not establish cash savings.
      </p>
      <div className={styles.columns}>
        <div>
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
                  aria-describedby={
                    key === "realization_rate"
                      ? "realization-guide"
                      : key === "minutes_saved_per_case"
                        ? "work-guide"
                        : undefined
                  }
                />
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
            <p className={styles.error} role="alert">
              {error}
            </p>
          ) : results.status !== "available" ? (
            <p>
              Complete all five assumptions for an estimate. Unknowns can stay
              in the brief.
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

type Props = { active: boolean; onBack: () => void };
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
  onBack,
  onClear,
}: Props & { onClear: () => void }) {
  const [study, setStudy] = useState<LocalReview>();
  const [stage, setStage] = useState(-1);
  const [fields, setFields] = useState(blankScenario);
  const heading = useRef<HTMLElement>(null);
  useEffect(() => {
    if (active) {
      heading.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }, [stage, active]);
  function navigate(next: number) {
    if (study || next === -1) setStage(next);
  }
  function clear() {
    if (
      window.confirm(
        "Clear this initiative, CSV, assumptions and decision from the tab? This cannot be undone.",
      )
    )
      onClear();
  }

  // Keep only controlled React state when an example takes the screen.
  // The custom path has no provider, retrieval, router or draft-store binding.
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
              AI Investment Lab<small>Evidence to decision</small>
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
              overviewOnly={!study}
              onNavigate={navigate}
            />
            <p className="journey-rail-note">
              Local review · cleared on reload
            </p>
          </aside>
        </>
      )}
      <div className="journey-main">
        {active && (
          <header className="journey-topbar">
            <strong>{names[stage + 1]}</strong>
            <span>Browser only · No AI requests</span>
          </header>
        )}
        <main className={`shell ${styles.content}`}>
          <section
            id={active ? "review-stage" : undefined}
            tabIndex={-1}
            ref={heading}
            aria-label={names[stage + 1]}
          >
            {!study && (
              <PilotIntake
                active={active}
                onReview={(review) => {
                  setStudy(review);
                  setStage(0);
                }}
              />
            )}
            {active && study && (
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
                    <p>{pilotAssessment(study)}</p>
                  </div>
                </header>
                {stage === -1 && (
                  <>
                    <h2>Review inputs</h2>
                    <p>
                      <strong>Success means</strong> {study.initiative.success}
                    </p>
                    <p>
                      Four aggregate CSV rows cover the baseline and candidate
                      for routine and complex cases. You marked the case mix as{" "}
                      {study.initiative.comparable === null
                        ? "unknown"
                        : study.initiative.comparable
                          ? "comparable"
                          : "different"}
                      .
                    </p>
                    <p>
                      These inputs stay fixed for this review. To use a
                      different file, export any decision you want to keep and
                      select <strong>Clear my data</strong>.
                    </p>
                  </>
                )}
                {stage === 0 && (
                  <div className="journey-evidence">
                    <PilotEvidence study={study} />
                  </div>
                )}
                {stage === 1 && (
                  <PilotScenario
                    fields={fields}
                    update={setFields}
                    review={study}
                  />
                )}
              </>
            )}
            {study && (
              <PilotBrief
                active={active && stage === 2}
                study={study}
                fields={fields}
                onScenario={() => navigate(1)}
              />
            )}
          </section>
          {active && study && stage < 2 && (
            <div className="action-bar">
              {stage === -1 ? (
                <span className="fine">
                  Your inputs are fixed for this review.
                </span>
              ) : (
                <button onClick={() => navigate(stage - 1)}>
                  Back to {names[stage].toLowerCase()}
                </button>
              )}
              <button
                className="primary"
                onClick={() => navigate(stage + 1)}
                disabled={stage === 1 && !!scenarioError(fields)}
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
