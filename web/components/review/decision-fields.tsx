import type { Ref } from "react";
import type { ReviewWorkspace } from "@/lib/domain/workspace";
import {
  actionLabels,
  type Action,
  type Decision,
  type DecisionIssue,
} from "@/lib/domain/decision";
import { FieldError } from "./primitives";
export function DecisionFields({
  checks,
  errors,
  errorBox,
  navigate,
  decision,
  updateDecision,
}: {
  checks: ReviewWorkspace["checks"];
  errors: DecisionIssue[];
  errorBox: Ref<HTMLDivElement>;
  navigate: (stage: number) => void;
  decision: Decision;
  updateDecision: (key: keyof Decision, value: string) => void;
}) {
  const errorFor = (field: DecisionIssue["field"]) =>
    errors.find((issue) => issue.field === field)?.message;
  return (
    <>
      {" "}
      {errors.length > 0 && (
        <div
          className="notice error-summary"
          role="alert"
          aria-label="Decision validation errors"
          tabIndex={-1}
          ref={errorBox}
        >
          <strong>Review these fields</strong>
          <ul>
            {errors.map((error) => (
              <li key={error.field}>
                <button
                  type="button"
                  className="source-link"
                  onClick={() => {
                    if (error.field === "economics") navigate(1);
                    else
                      document
                        .getElementById(
                          error.field === "action"
                            ? "action-revise"
                            : error.field,
                        )
                        ?.focus();
                  }}
                >
                  {error.message}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <fieldset>
        <legend>Your next action</legend>
        <FieldError id="action-error" message={errorFor("action")} />
        {(Object.entries(actionLabels) as [Action, string][]).map(
          ([action, label]) => (
            <label className="radio-choice" key={action}>
              <input
                type="radio"
                name="action"
                id={`action-${action}`}
                aria-invalid={!!errorFor("action")}
                aria-describedby={
                  errorFor("action") ? "action-error" : undefined
                }
                value={action}
                checked={decision.action === action}
                disabled={checks.blocked_actions.includes(action)}
                onChange={() => updateDecision("action", action)}
              />
              <span>
                {label}
                {checks.blocked_actions.includes(action) && (
                  <span className="detail">
                    Unavailable: demonstration criteria are unmet.
                  </span>
                )}
              </span>
            </label>
          ),
        )}
      </fieldset>
      <div className="field">
        <label htmlFor="rationale">Rationale</label>
        <textarea
          id="rationale"
          aria-invalid={!!errorFor("rationale")}
          aria-describedby={
            errorFor("rationale") ? "rationale-error" : undefined
          }
          rows={4}
          value={decision.rationale}
          onChange={(event) => updateDecision("rationale", event.target.value)}
          required
        />
        <FieldError id="rationale-error" message={errorFor("rationale")} />
      </div>
      <div className="field">
        <label htmlFor="condition">What would change your decision?</label>
        <textarea
          id="condition"
          aria-invalid={!!errorFor("condition")}
          aria-describedby={
            errorFor("condition") ? "condition-error" : undefined
          }
          rows={3}
          value={decision.condition}
          onChange={(event) => updateDecision("condition", event.target.value)}
          required
        />
        <FieldError id="condition-error" message={errorFor("condition")} />
      </div>
      <div className="input-grid">
        <div className="field">
          <label htmlFor="owner">Next review owner role</label>
          <input
            id="owner"
            aria-invalid={!!errorFor("owner")}
            aria-describedby={errorFor("owner") ? "owner-error" : undefined}
            value={decision.owner}
            onChange={(event) => updateDecision("owner", event.target.value)}
            required
          />
          <FieldError id="owner-error" message={errorFor("owner")} />
        </div>
        <div className="field">
          <label htmlFor="reviewDate">Next review date</label>
          <input
            id="reviewDate"
            aria-invalid={!!errorFor("reviewDate")}
            aria-describedby={
              errorFor("reviewDate") ? "reviewDate-error" : undefined
            }
            type="date"
            value={decision.reviewDate}
            onChange={(event) =>
              updateDecision("reviewDate", event.target.value)
            }
            required
          />
          <FieldError id="reviewDate-error" message={errorFor("reviewDate")} />
        </div>
      </div>
    </>
  );
}
