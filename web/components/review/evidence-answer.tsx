import { useId, useLayoutEffect, useRef, useState } from "react";
import type { ReviewWorkspace } from "@/lib/domain/workspace";
import type { Packet, SourceRef } from "@/lib/domain";
import {
  LIVE_REQUEST_VERSION,
  type LiveBinding,
} from "@/lib/domain/live-review";
import {
  answerVersion,
  parseAnswer,
  passageKey,
  type QuestionRequest,
} from "@/lib/domain/visitor-question";
import styles from "./visitor-detail.module.css";

const errors: Record<string, string> = {
  cooldown:
    "The site shares one AI request window per minute. Wait a minute or inspect the passages below.",
  pending:
    "An earlier AI request is still being checked. You can keep inspecting the passages.",
  exhausted:
    "The shared demo allowance is used up. Local search and the authored assessment are still available.",
  stale: "The case has changed. Save your work and reload before asking again.",
  timeout: "The answer took too long. The passages remain available.",
  invalid_answer:
    "The answer could not be verified against the selected sources. Read the original passages below.",
  unavailable:
    "No AI answer is available. Search results and your work are preserved.",
};

export type CheckedAnswer = ReturnType<typeof parseAnswer>;
type State = { mode: "idle" | "pending" } | { mode: "error"; message: string };

function sourceName(packet: Packet, ref: SourceRef) {
  const row = packet.metrics.find((metric) =>
    metric.source_refs.some((source) => passageKey(source) === passageKey(ref)),
  );
  if (row)
    return `${row.variant === "baseline" ? "Baseline" : "Candidate"} ${row.slice} cases`;
  const source = packet.sources.find((s) => s.id === ref.source_id);
  return source?.title.replace(/ \(synthetic\)$/, "") ?? ref.source_id;
}

export function EvidenceAnswer({
  binding,
  answer,
  onAnswer,
  question,
  packet,
  policy,
  references,
  onSource,
}: {
  binding: LiveBinding;
  answer?: CheckedAnswer;
  onAnswer: (answer: CheckedAnswer) => void;
  question: string;
  packet: Packet;
  policy: ReviewWorkspace["policy"];
  references: SourceRef[];
  onSource: (ref: SourceRef) => void;
}) {
  const [state, set] = useState<State>({ mode: "idle" });
  const pending = useRef<AbortController | null>(null);
  const note = useId();
  const financialGap =
    answer?.result.status === "insufficient" &&
    packet.economics.evidence_status === "assumed" &&
    answer.supplied.some((ref) => ref.source_id === "cost-assumptions") &&
    /\b(revenue|cash|savings|profit|income|earnings|roi)\b/i.test(question);
  // Parent keys this instance to one completed search and case.
  useLayoutEffect(
    () => () => {
      pending.current?.abort();
      pending.current = null;
    },
    [],
  );
  if (!references.length)
    return (
      <p className={styles.empty}>
        There’s no matching evidence to send. Try a different question.
      </p>
    );
  async function ask() {
    if (pending.current) return;
    const ctrl = new AbortController();
    pending.current = ctrl;
    set({ mode: "pending" });
    const timeout = setTimeout(() => {
      if (pending.current !== ctrl) return;
      pending.current = null;
      set({ mode: "error", message: errors.timeout });
      ctrl.abort();
    }, 35000);
    try {
      const request: QuestionRequest = {
        request_version: LIVE_REQUEST_VERSION,
        answer_version: answerVersion,
        request_id: crypto.randomUUID(),
        binding,
        question,
        passages: references.map(passageKey),
      };
      const response = await fetch("/api/review", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Review-Request": "1",
          "X-Evidence-Question": "1",
        },
        redirect: "error",
        body: JSON.stringify(request),
        signal: ctrl.signal,
      });
      const json = await response.json();
      if (pending.current !== ctrl) return;
      if (!response.ok) {
        const reason = json?.error;
        set({
          mode: "error",
          message:
            typeof reason === "string" && Object.hasOwn(errors, reason)
              ? errors[reason]
              : errors.unavailable,
        });
        return;
      }
      onAnswer(parseAnswer(json, request, packet));
      set({ mode: "idle" });
    } catch {
      if (pending.current === ctrl)
        set({
          mode: "error",
          message: ctrl.signal.aborted ? errors.timeout : errors.unavailable,
        });
    } finally {
      clearTimeout(timeout);
      if (pending.current === ctrl) pending.current = null;
    }
  }

  return (
    <div className={styles.question}>
      {answer ? (
        <>
          <h3>
            {answer.result.status === "answered"
              ? "AI answer"
              : "Insufficient evidence"}{" "}
            · {answer.result.model}
          </h3>
          <p className={styles.note}>Your question · {question}</p>
          {answer.result.status === "answered" ? (
            <p>{answer.result.answer}</p>
          ) : (
            <>
              <p>
                These passages don’t establish an answer to your question. No
                conclusion was drawn.
              </p>
              {financialGap && (
                <p className={styles.note}>
                  <strong>Case limitation.</strong> The scenario estimates the
                  value of released staff time. The available evidence does not
                  establish realized revenue or cash savings.
                </p>
              )}
            </>
          )}
          {!!answer.references.length && (
            <div className={styles.references}>
              <strong>Check the citations</strong>
              {answer.references.map((ref) => (
                <button
                  type="button"
                  key={passageKey(ref)}
                  className="source-link"
                  onClick={() => onSource(ref)}
                  aria-label={`Inspect answer source ${passageKey(ref)} · ${sourceName(packet, ref)} · ${ref.span_id}`}
                >
                  {sourceName(packet, ref)} · {ref.span_id}
                </button>
              ))}
            </div>
          )}
          <p className={styles.note}>
            {answer.references.length > 0 &&
              "Check whether each passage supports the answer. "}
            Your assessment and decision are unchanged.
          </p>
          <details>
            <summary>Decision policy · v{policy.version}</summary>
            <p className={styles.note}>
              The demo requires at least {policy.minimumQuality * 100}% quality
              and at most a {policy.maximumDecline} percentage point decline per
              group, with complete outcome coverage. These thresholds come from
              the demo policy, separate from the case measurements.
            </p>
          </details>
          <details>
            <summary>What the AI used</summary>
            <p className={styles.note}>
              {answer.result.usage.total_tokens.toLocaleString("en-US")} tokens
              · {(answer.result.elapsed_ms / 1000).toFixed(1)} seconds ·{" "}
              {answer.result.answer_version}
            </p>
            <p className={styles.note}>
              Search finds passages in this case. The server can add related
              rows for context.{" "}
              {answer.references.length
                ? "The citations above show which passages the model used to support its answer."
                : "The model cited no passages."}
            </p>
            {[
              { label: "Retrieved by search", rows: references },
              {
                label: "Added for context",
                rows: answer.supplied.filter(
                  (ref) =>
                    !references.some((r) => passageKey(r) === passageKey(ref)),
                ),
              },
            ].map(({ label, rows }) => {
              if (!rows.length) return null;
              return (
                <div className={styles.references} key={label}>
                  <strong>{label}</strong>
                  {rows.map((ref) => (
                    <button
                      type="button"
                      key={passageKey(ref)}
                      className="source-link"
                      onClick={() => onSource(ref)}
                      aria-label={`Inspect supplied passage ${passageKey(ref)} · ${sourceName(packet, ref)} · ${ref.span_id}`}
                    >
                      {sourceName(packet, ref)} · {ref.span_id}
                    </button>
                  ))}
                </div>
              );
            })}
          </details>
        </>
      ) : (
        <>
          <div>
            <h3>Want a cited answer?</h3>
            <p id={note} className={styles.note}>
              Only “Ask the evidence” sends this question and public case
              evidence to OpenAI. Leave out personal information. Questions and
              live reviews share one request per minute across the site.
            </p>
          </div>
          {state.mode === "pending" ? (
            <button
              type="button"
              onClick={() => {
                pending.current?.abort();
                pending.current = null;
                set({
                  mode: "error",
                  message:
                    "Cancelled. A provider request may already have been counted.",
                });
              }}
            >
              Cancel answer
            </button>
          ) : (
            <button type="button" aria-describedby={note} onClick={ask}>
              Ask the evidence
            </button>
          )}
        </>
      )}
      <span className={answer ? "sr-only" : styles.note} aria-live="polite">
        {state.mode === "pending"
          ? "Checking the selected passages…"
          : state.mode === "error"
            ? state.message
            : answer
              ? answer.result.status === "answered"
                ? "AI answer available above the search results."
                : "Insufficient evidence. The passages remain available."
              : ""}
      </span>
    </div>
  );
}
