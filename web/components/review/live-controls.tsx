import { RunDetails } from "./run-details";
import type { PolicyResult } from "@/lib/domain";
import type { LiveRun } from "@/lib/domain/live-review";
import type { LiveState } from "@/lib/domain/live-state";

export function LiveControls({
  state,
  history,
  onMode,
  onStart,
  onCancel,
  visitor = false,
  caseChecks,
}: {
  visitor?: boolean;
  caseChecks?: PolicyResult;
  state: LiveState;
  history: LiveRun[];
  onMode: (mode: "example" | "live") => void;
  onStart: () => void;
  onCancel: () => void;
}) {
  const pending = state.mode === "live" && state.phase === "pending";
  const result =
    state.mode === "live" && state.phase === "complete" ? state.result : null;
  const message =
    state.mode === "example"
      ? ""
      : state.phase === "pending"
        ? "Review requested. Waiting for the server; at most one correction is permitted."
        : state.phase === "complete"
          ? state.result.status === "ready"
            ? visitor
              ? "Live review available. Check each claim against its sources before deciding."
              : "Live review available for human review. Schema, source references and fixed policy checks passed; semantic support is not independently evaluated."
            : `${state.result.status === "unresolved" ? "Live review unresolved" : "Live review unavailable"}: ${state.result.error.message} Your form is preserved.`
          : state.message;
  function download(run: LiveRun) {
    const url = URL.createObjectURL(
      new Blob(
        [JSON.stringify({ synthetic: true, execution_record: run }, null, 2)],
        { type: "application/json" },
      ),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${run.run_id}-execution.json`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <section
      className={
        visitor
          ? "review-mode-controls visitor-controls"
          : "review-mode-controls"
      }
      aria-label="Review mode and execution"
    >
      {visitor && (
        <h2 id="review-mode-title" tabIndex={-1}>
          Review this case
        </h2>
      )}
      {visitor && state.mode === "example" && (
        <p id="review-mode-help" className="fine">
          Authored example uses a prewritten assessment. Choose Live AI review
          to see what you can send. Selecting a mode sends nothing.
        </p>
      )}
      <fieldset
        className="review-mode-options"
        aria-describedby={
          visitor && state.mode === "example" ? "review-mode-help" : undefined
        }
      >
        <legend className={visitor ? "sr-only" : undefined}>Review mode</legend>
        <label>
          <input
            type="radio"
            name="review-mode"
            checked={state.mode === "example"}
            onChange={() => onMode("example")}
          />{" "}
          Authored example
        </label>
        <label>
          <input
            type="radio"
            name="review-mode"
            checked={state.mode === "live"}
            onChange={() => onMode("live")}
          />{" "}
          Live AI review
        </label>
      </fieldset>
      {state.mode === "live" && (
        <>
          {visitor ? (
            <p className="fine">
              Requesting a review sends this synthetic case and its original
              assumptions to OpenAI. Your draft and scenario edits stay local.
              The demo owner pays. All visitors share one AI request per minute.
              Cancellation may still incur a charge. If unavailable, choose
              Authored example to continue.
            </p>
          ) : (
            <p className="fine">
              Reviews the approved synthetic packet with the server-configured
              model. Selecting this mode does not send a request. Your edited
              capacity assumptions and decision stay local and are not sent to
              the model.
            </p>
          )}
          <div className="review-request-actions">
            <button
              type="button"
              onClick={onStart}
              disabled={
                pending ||
                (visitor &&
                  !!result &&
                  result.status !== "ready" &&
                  !result.error.retryable)
              }
            >
              {state.phase === "idle"
                ? "Request live review"
                : result?.status === "ready"
                  ? "Request new live review"
                  : "Retry live review"}
            </button>
            {pending && (
              <button type="button" onClick={onCancel}>
                Cancel live review
              </button>
            )}
          </div>
          <p
            role="status"
            aria-label="Live review status"
            className={
              state.phase === "error" || (result && result.status !== "ready")
                ? "notice"
                : "fine"
            }
          >
            {message}
          </p>
          {visitor && result?.status === "ready" && (
            <RunDetails run={result.run} caseChecks={caseChecks} />
          )}
          {result?.status === "ready" && (
            <p className="fine">
              {visitor ? (
                <a href="#findings-title">
                  Inspect the live findings and sources
                </a>
              ) : (
                <>
                  Model: {result.review.provenance.model_id} · Run:{" "}
                  {result.run.run_id} · {result.run.attempts.length} provider{" "}
                  {result.run.attempts.length === 1 ? "call" : "calls"}. This is
                  model output, not human approval.
                </>
              )}
            </p>
          )}
        </>
      )}
      {history.length > 0 && (
        <details className="execution-history">
          <summary>Inspect review execution history ({history.length})</summary>
          <p className="fine">
            This session only. Download execution records to retain them. A
            saved live decision includes its selected run; previous runs cannot
            become current merely by restoring browser data.
            {visitor &&
              " Attempts describe the review process. Input counts and any other provider requests are accounted for separately."}
          </p>
          {history.map((run) => (
            <details key={run.run_id}>
              <summary>
                {run.run_id} · {run.status} · {run.attempts.length}{" "}
                {visitor
                  ? run.attempts.length === 1
                    ? "attempt"
                    : "attempts"
                  : "calls"}
              </summary>
              <p>
                {run.provider} · requested model {run.requested_model} ·{" "}
                {run.elapsed_ms} ms. Usage is recorded when supplied.
              </p>
              {run.attempts.map((attempt, index) => (
                <details key={index}>
                  <summary>
                    {attempt.kind} · schema {attempt.checks.schema} · references{" "}
                    {attempt.checks.references} · policy {attempt.checks.policy}
                  </summary>
                  <p>
                    Returned model: {attempt.model_id ?? "Unavailable"}. Input
                    tokens: {attempt.usage.input_tokens ?? "Unavailable"};
                    output tokens:{" "}
                    {attempt.usage.output_tokens ?? "Unavailable"}.
                  </p>
                  {attempt.error_code && (
                    <p>Execution error: {attempt.error_code}</p>
                  )}
                  {attempt.checks.errors.map((error, i) => (
                    <p key={i}>
                      {error.path}: {error.message}
                    </p>
                  ))}
                  <pre>{attempt.raw_output ?? "No returned output."}</pre>
                </details>
              ))}
              <button type="button" onClick={() => download(run)}>
                Download execution record {run.run_id}
              </button>
            </details>
          ))}
        </details>
      )}
    </section>
  );
}
