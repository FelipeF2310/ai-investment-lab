import { useId, useLayoutEffect, useRef, useState } from "react";
import { LIVE_TIMEOUT_MS } from "@/lib/domain/live-review";
import {
  parsePilotResult,
  pilotEvidence,
  pilotRequest,
  type PilotEvidence,
  type PilotResult,
} from "@/lib/domain/pilot-analysis";
import type { Study } from "@/lib/domain/adaptive-review";
import { num } from "../review/review-format";
import styles from "./pilot-analysis.module.css";

const failures: Record<string, string> = {
  cooldown: "The shared AI service is busy. Wait a minute before trying again.",
  pending: "An earlier request is still being checked. Try again later.",
  exhausted: "The shared AI allowance is used up.",
  stale:
    "The review service has changed. Export your work before reloading the page.",
  invalid_request:
    "The service could not read these counts. Check your inputs in Overview.",
  invalid_answer:
    "The response failed the format, source or request checks. No AI analysis was added.",
  unavailable: "AI analysis is unavailable. Try again later.",
  timeout:
    "The request took too long. It may already have used the shared allowance.",
};

function Preview({
  evidence,
  study,
}: {
  evidence: PilotEvidence;
  study: Study;
}) {
  return (
    <>
      {evidence.targets && (
        <p>
          Only numbered groups and their counts, case mix and your targets go to
          the service. Targets · {evidence.targets.floor}% minimum success,{" "}
          {evidence.targets.coverage}% minimum coverage,{" "}
          {evidence.targets.decline} points maximum decline. Column names, group
          labels and dates stay here.
        </p>
      )}
      {"data" in study && (
        <p className={styles.note}>
          <strong>Local group key</strong> ·{" "}
          {study.primary.groups
            .map((g, i) => "G" + (i + 1) + " = " + g.label)
            .join(" · ")}
        </p>
      )}
      <table className={styles.counts}>
        <caption className="sr-only">
          Outcome counts to share with OpenAI
        </caption>
        <thead>
          <tr>
            <th scope="col">Case group</th>
            <th scope="col">Eligible</th>
            <th scope="col">Observed</th>
            <th scope="col">Successful</th>
          </tr>
        </thead>
        <tbody>
          {evidence.rows.map((row) => (
            <tr key={row.variant + row.slice}>
              <th scope="row">
                {row.variant === "baseline" ? "Baseline" : "Candidate"} ·{" "}
                {row.slice}
              </th>
              <td>
                <span aria-hidden="true">Eligible</span>
                {num(row.eligible)}
              </td>
              <td>
                <span aria-hidden="true">Observed</span>
                {num(row.observed)}
              </td>
              <td>
                <span aria-hidden="true">Successful</span>
                {num(row.successful)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        <strong>Case mix</strong> ·{" "}
        {evidence.comparable === null
          ? "Unknown"
          : evidence.comparable
            ? "Comparable"
            : "Different"}
      </p>
    </>
  );
}

type Props = {
  study: Study;
  active: boolean;
  enabled: boolean;
  exhausted: boolean;
  onExhausted: () => void;
  result: PilotResult | null;
  onResult: (result: PilotResult) => void;
};

export function PilotAnalysis({
  study,
  active,
  enabled,
  exhausted,
  onExhausted,
  result,
  onResult,
}: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  const justReceived = useRef(false);
  useLayoutEffect(() => {
    if (result && justReceived.current) heading.current?.focus();
    justReceived.current = false;
  }, [result]);
  if (!active) return null;
  if (!enabled)
    return (
      <details className={styles.panel}>
        <summary>Preview AI inputs</summary>
        <p>
          This local build can only preview what would be shared. Sending is
          unavailable here.
        </p>
        <Preview study={study} evidence={pilotEvidence(study)} />
        <p className={styles.note}>
          With your permission, an enabled version would send these counts and
          case mix to OpenAI to analyze quality and missing outcomes. The file
          itself, staff time, written inputs and scenario stay here.
        </p>
      </details>
    );
  if (!result)
    return (
      <RequestAnalysis
        key={study.input_sha256}
        study={study}
        exhausted={exhausted}
        onExhausted={onExhausted}
        onResult={(answer, focusResult) => {
          justReceived.current = focusResult;
          onResult(answer);
        }}
      />
    );

  return (
    <section className={styles.panel} aria-label="AI analysis">
      <h2 ref={heading} tabIndex={-1}>
        AI analysis
      </h2>
      <p className={styles.note}>
        OpenAI · {result.model} · {num(result.usage.total_tokens)} tokens ·{" "}
        {(result.elapsed_ms / 1000).toFixed(1)} seconds
      </p>
      <p>{result.analysis}</p>
      {"data" in study && (
        <p className={styles.note}>
          {study.primary.groups
            .map((g, i) => "G" + (i + 1) + " = " + g.label)
            .join(" · ")}
        </p>
      )}
      <h3>What to check next</h3>
      <p>{result.next_check}</p>
      <p className={styles.note}>
        Check these claims against the original rows. Small groups can make
        rates unstable, and the counts cannot establish cause. This analysis
        leaves the rules-based assessment and your decision unchanged. Your
        export includes it separately.
      </p>
      <details>
        <summary>Inspect cited CSV rows</summary>
        <p>
          OpenAI received the counts and case mix below, along with the lab’s
          quality calculations. The original lines stay in this tab.
        </p>
        <Preview study={study} evidence={pilotEvidence(study)} />
        {"data" in study ? (
          <>
            <p>
              Use Inspect source rows in the primary breakdown to trace the
              cited groups.
            </p>
            <ul>
              {study.primary.groups.map((g, i) => (
                <li key={g.id}>
                  G{i + 1} · {g.label} ·{" "}
                  {result.citations
                    .filter((c) => c.split("-")[1] === "G" + (i + 1))
                    .join(", ")}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <dl className={styles.lines}>
            <div>
              <dt>Column names</dt>
              <dd>
                <code>{study.csv.header}</code>
              </dd>
            </div>
            {result.citations.map((id) => {
              const row = study.csv.rows.find(({ metric }) => metric.id === id);
              return (
                row && (
                  <div key={id}>
                    <dt>
                      Line {row.line} · {row.metric.variant} ·{" "}
                      {row.metric.slice}
                    </dt>
                    <dd>
                      <code>{row.raw}</code>
                    </dd>
                  </div>
                )
              );
            })}
          </dl>
        )}
      </details>
    </section>
  );
}

type RequestState =
  | { kind: "idle" | "pending" | "cancelled" }
  | { kind: "error"; message: string };

function RequestAnalysis({
  study,
  onResult,
  exhausted,
  onExhausted,
}: Pick<Props, "study" | "exhausted" | "onExhausted"> & {
  onResult: (result: PilotResult, focusResult: boolean) => void;
}) {
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState<RequestState>({ kind: "idle" });
  const pending = useRef<AbortController | null>(null);
  const disclosure = useRef<HTMLDetailsElement>(null);
  const notice = useId();
  const evidence = pilotEvidence(study);
  const busy = state.kind === "pending";

  // Leaving Evidence or replacing this study also discards permission to send.
  useLayoutEffect(
    () => () => {
      pending.current?.abort();
      pending.current = null;
    },
    [],
  );

  function cancel() {
    if (!pending.current) return;
    pending.current.abort();
    pending.current = null;
    setState({ kind: "cancelled" });
  }

  async function send() {
    if (exhausted || !consent || !disclosure.current?.open || pending.current)
      return;
    const ctrl = new AbortController();
    pending.current = ctrl;
    setConsent(false);
    setState({ kind: "pending" });
    const timer = window.setTimeout(() => {
      if (pending.current !== ctrl) return;
      pending.current = null;
      ctrl.abort();
      setState({ kind: "error", message: failures.timeout });
    }, LIVE_TIMEOUT_MS + 5000);
    try {
      const request = await pilotRequest(evidence);
      if (pending.current !== ctrl) return;
      if (!disclosure.current?.open) return cancel();
      const response = await fetch("/api/review", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Review-Request": "1",
          "X-Pilot-Analysis": "1",
        },
        redirect: "error",
        cache: "no-store",
        credentials: "omit",
        body: JSON.stringify(request),
        signal: ctrl.signal,
      });
      const json = await response.json();
      if (pending.current !== ctrl) return;
      if (!disclosure.current?.open) return cancel();
      if (!response.ok) {
        const code = json?.error;
        if (code === "exhausted") {
          onExhausted();
          setState({ kind: "idle" });
          return;
        }
        setState({
          kind: "error",
          message:
            typeof code === "string" && Object.hasOwn(failures, code)
              ? failures[code]
              : failures.unavailable,
        });
        return;
      }
      try {
        onResult(
          parsePilotResult(json, request),
          document.activeElement === document.body ||
            disclosure.current.contains(document.activeElement),
        );
      } catch {
        setState({ kind: "error", message: failures.invalid_answer });
      }
    } catch {
      if (pending.current === ctrl)
        setState({ kind: "error", message: failures.unavailable });
    } finally {
      clearTimeout(timer);
      if (pending.current === ctrl) pending.current = null;
    }
  }

  return (
    <details
      className={styles.panel}
      ref={disclosure}
      onToggle={(event) => {
        if (event.currentTarget.open) return;
        setConsent(false);
        cancel();
      }}
    >
      <summary>Optional AI analysis</summary>
      <p>
        Ask AI to explain quality changes, flag missing outcomes and suggest
        what to check next. You can continue without sharing anything.
      </p>
      <Preview study={study} evidence={evidence} />
      <p id={notice}>
        The lab’s server sends these counts, case mix
        {evidence.targets ? ", your numeric targets" : ""} and derived quality
        measures to OpenAI for token counting and analysis. Your file, staff
        time, written inputs and scenario stay here. Skip this step if small
        groups could identify people or the data is sensitive.
      </p>
      <p className={styles.note}>
        All visitors share a limited allowance and one request per minute. Each
        retry needs your consent. Closing this panel or leaving Evidence stops
        waiting but cannot recall data already sent.
      </p>
      <div role="status" className={styles.note}>
        {busy && "Waiting for AI analysis…"}
        {state.kind === "cancelled" &&
          "Request cancelled. Data already sent cannot be recalled."}
      </div>
      {(exhausted || state.kind === "error") && (
        <p role="alert" className={styles.error}>
          {state.kind === "error" ? state.message : failures.exhausted} You can
          continue to the value scenario without AI.
        </p>
      )}
      <label className={styles.consent}>
        <input
          type="checkbox"
          checked={consent}
          disabled={busy || exhausted}
          aria-describedby={notice}
          onChange={(event) => setConsent(event.currentTarget.checked)}
        />
        I agree to share these counts and case mix
        {evidence.targets ? " and my numeric targets" : ""} with OpenAI.
      </label>
      <div className={styles.actions}>
        <button
          type="button"
          disabled={!consent || busy || exhausted}
          onClick={send}
        >
          Send for AI analysis
        </button>
        {busy && (
          <button type="button" onClick={cancel}>
            Cancel request
          </button>
        )}
      </div>
    </details>
  );
}
