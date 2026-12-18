import type { PolicyResult } from "@/lib/domain";
import { caseLabel } from "@/lib/domain/cases";
import { actionLabels, type Action } from "@/lib/domain/decision";
import type { LiveRun } from "@/lib/domain/live-review";
import { answerModel } from "@/lib/domain/visitor-question";
import styles from "./visitor-detail.module.css";
import panel from "./run-details.module.css";

export function RunDetails({
  run,
  caseChecks,
}: {
  run: LiveRun;
  caseChecks?: PolicyResult;
}) {
  const last = run.attempts.at(-1);
  if (run.status !== "ready" || !last?.review) return null;
  const complete = run.attempts.every(
    (a) =>
      a.usage.input_tokens != null &&
      a.usage.output_tokens != null &&
      a.usage.input_tokens + a.usage.output_tokens === a.usage.total_tokens,
  );
  const input = run.attempts.reduce(
    (sum, a) => sum + (a.usage.input_tokens ?? 0),
    0,
  );
  const output = run.attempts.reduce(
    (sum, a) => sum + (a.usage.output_tokens ?? 0),
    0,
  );
  const priced =
    complete && run.attempts.every((a) => a.model_id === answerModel);
  const corrections = run.attempts.filter(
    (a) => a.kind === "correction",
  ).length;
  return (
    <details className={styles.trace} id="ai-review-details">
      <summary>How this AI review was produced</summary>
      <p>
        OpenAI received the original synthetic case, calculations and demo
        checks. Your scenario edits and decision stayed in this browser.
      </p>
      <div className={panel.columns}>
        <div>
          <h3>Review and usage</h3>
          <dl>
            <dt>Model</dt>
            <dd>
              {last.model_id === answerModel
                ? "GPT-6.2 Sol"
                : (last.model_id ?? "Unavailable")}
            </dd>
            <dt>Evidence</dt>
            <dd>
              {caseLabel(run.binding.packet_id)} · v{run.binding.packet_version}
            </dd>
            <dt>Elapsed time</dt>
            <dd>{(run.elapsed_ms / 1000).toFixed(1)} seconds</dd>
            <dt>Corrections</dt>
            <dd>
              {corrections} of {run.max_calls - 1} allowed
            </dd>
            <dt>Tokens used</dt>
            <dd>
              {complete
                ? `${(input + output).toLocaleString("en-US")} (${input.toLocaleString("en-US")} in, ${output.toLocaleString("en-US")} out)`
                : "Unavailable"}
            </dd>
            <dt>Estimated cost</dt>
            <dd>
              {priced
                ? "$" + ((input * 2 + output * 10) / 1e6).toFixed(5)
                : "Unavailable"}
            </dd>
          </dl>
          {priced && (
            <p className={styles.note}>
              Includes all attempts at $2 per million input tokens and $10 per
              million output tokens. Actual billing can vary with caching.
            </p>
          )}
        </div>
        <div>
          <h3>Checks and limits</h3>
          <dl>
            <dt>Final response</dt>
            <dd>
              {last.checks.schema === "valid"
                ? "Matches the required format"
                : "Unchecked"}
            </dd>
            <dt>Source links</dt>
            <dd>
              {last.checks.references === "resolved"
                ? "All resolve to case passages"
                : "Unresolved"}
            </dd>
            <dt>Demo policy v{run.binding.policy_version}</dt>
            <dd>
              {last.checks.policy === "compliant"
                ? `Allows “${actionLabels[last.review.proposed_action as Action]}”`
                : "Unchecked"}
            </dd>
            <dt>Case criteria</dt>
            <dd>
              {caseChecks?.status === "pass"
                ? "Met for the requested scope"
                : caseChecks?.blocked_actions.includes("expand")
                  ? "Expansion blocked"
                  : "Unavailable"}
            </dd>
            <dt>Claim support</dt>
            <dd>Not independently verified</dd>
            <dt>Human approval</dt>
            <dd>Outside this app</dd>
          </dl>
          <p className={styles.note}>
            A link can resolve even if the passage contradicts the claim. Only
            you can record a decision.
          </p>
        </div>
      </div>
    </details>
  );
}
