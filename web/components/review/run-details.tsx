import type { LiveRun } from "@/lib/domain/live-review";
import { answerModel } from "@/lib/domain/visitor-question";
import styles from "./visitor-detail.module.css";

export function RunDetails({ run }: { run: LiveRun }) {
  const last = run.attempts.at(-1);
  if (!last) return null;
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
    <details className={styles.trace}>
      <summary>How this AI review was produced</summary>
      <p>
        The reviewer received the original synthetic case, calculations and demo
        checks. Your working scenario and decision stayed local.
      </p>
      <dl>
        <dt>Model</dt>
        <dd>{last.model_id ?? "Unavailable"}</dd>
        <dt>Evidence</dt>
        <dd>
          {run.binding.packet_id} · v{run.binding.packet_version}
        </dd>
        <dt>Elapsed time</dt>
        <dd>{(run.elapsed_ms / 1000).toFixed(1)} seconds</dd>
        <dt>Corrections</dt>
        <dd>{corrections} of 1 allowed</dd>
        <dt>Tokens across attempts</dt>
        <dd>
          {complete
            ? (input + output).toLocaleString("en-US") +
              " (" +
              input.toLocaleString("en-US") +
              " in, " +
              output.toLocaleString("en-US") +
              " out)"
            : "Unavailable"}
        </dd>
        <dt>Estimated token cost</dt>
        <dd>
          {priced
            ? "$" + ((input * 2 + output * 10) / 1e6).toFixed(5)
            : "Unavailable"}
        </dd>
        <dt>Final response format</dt>
        <dd>
          {last.checks.schema === "valid"
            ? "Matches the required structure"
            : "Unchecked"}
        </dd>
        <dt>Source links</dt>
        <dd>
          {last.checks.references === "resolved"
            ? "Found in this case"
            : "Unresolved"}
        </dd>
        <dt>Proposed action</dt>
        <dd>
          {last.checks.policy === "compliant"
            ? "Allowed by the demo policy"
            : "Unchecked"}
        </dd>
      </dl>
      {priced && (
        <p className={styles.note}>
          Estimate at standard rates of $2 per million input tokens and $10 per
          million output tokens, before cache adjustments. Actual billing can
          differ.
        </p>
      )}
      <p className={styles.note}>
        The checks don’t tell you whether a citation supports the claim. Inspect
        the passages yourself. Only you can record a decision.
      </p>
    </details>
  );
}
