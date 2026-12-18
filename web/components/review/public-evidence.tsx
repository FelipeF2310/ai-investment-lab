"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import type { ReviewWorkspace } from "@/lib/domain/workspace";
import { EvidenceAnswer, type CheckedAnswer } from "./evidence-answer";
import type { Packet, SourceRef } from "@/lib/domain";
import {
  searchPublicEvidence,
  type ModelProgress,
} from "@/lib/domain/public-search";
import styles from "./public-evidence.module.css";

type Props = {
  packet: Packet;
  active: boolean;
  inspectedSmoke?: true;
  onSource: (reference: SourceRef) => void;
  visitor?: ReviewWorkspace;
};
type SearchState =
  | { status: "idle" | "error" }
  | { status: "loading"; progress?: ModelProgress }
  | {
      status: "ready";
      result: Awaited<ReturnType<typeof searchPublicEvidence>>;
      request: number;
      question: string;
      references: SourceRef[];
      expanded: boolean;
      answer?: CheckedAnswer;
    };

const previewCount = 3;
type CompletedSearch = Extract<SearchState, { status: "ready" }> & {
  answer: CheckedAnswer;
};
const fallback = {
  offline: "You were offline. Reconnect to download the model.",
  timeout: "The model download timed out.",
  integrity: "The model file failed its integrity check and was discarded.",
  download: "The search model couldn’t be downloaded.",
};

function DownloadProgress({ progress }: { progress?: ModelProgress }) {
  const { received = 0, total } = progress ?? {};
  const amount =
    received < 1_000
      ? `${received} B`
      : received < 1_000_000
        ? `${Math.floor(received / 1_000)} kB`
        : `${(received / 1_000_000).toFixed(1)} MB`;
  const detail = total
    ? `${Math.floor((received / total) * 100)}% · ${amount} received`
    : `${amount} received`;
  return (
    <div className={styles.progress}>
      <progress
        aria-label="Search model download"
        aria-valuetext={total ? detail : undefined}
        max={total}
        value={total ? received : undefined}
      />
      <span aria-hidden="true">{detail}</span>
    </div>
  );
}

export function PublicEvidence(props: Props) {
  const { packet } = props;
  return (
    <CaseSearch
      key={`${packet.packet_id}:${packet.packet_version}`}
      {...props}
    />
  );
}

function CaseSearch({
  packet,
  active,
  onSource,
  inspectedSmoke,
  visitor,
}: Props) {
  const heading = useId();
  const help = useId();
  const input = useRef<HTMLInputElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const searchPosition = useRef<number | null>(null);
  const pending = useRef<AbortController | null>(null);
  const sequence = useRef(0);
  const [query, setQuery] = useState("");
  const [resultsFirst, setResultsFirst] = useState(false);
  const [state, setState] = useState<SearchState>({ status: "idle" });
  // Keep one previous completed question in this case only. Nothing goes
  // into browser storage, a decision export, or the next model request.
  const [previous, setPrevious] = useState<CompletedSearch | null>(null);
  function rememberAnswer() {
    if (state.status === "ready" && state.answer)
      setPrevious({ ...state, answer: state.answer });
  }
  function restoreAnswer(saved: CompletedSearch) {
    pending.current?.abort();
    if (state.status === "ready" && state.answer) rememberAnswer();
    else setPrevious(null);
    searchPosition.current = window.scrollY;
    setQuery(saved.question);
    setState(saved);
  }

  // Keep the question and completed matches when navigating between views.
  useLayoutEffect(() => {
    if (!active)
      setState((prior) =>
        prior.status === "loading" ? { status: "idle" } : prior,
      );
    return () => pending.current?.abort();
  }, [active]);

  function revealFeedback() {
    const focused = document.activeElement;
    const block = feedback.current;
    if (!block) return;
    block.scrollIntoView({ block: "nearest" });
    // On short screens, keep the active search field or suggestion in view.
    if (
      focused &&
      block.parentElement?.contains(focused) &&
      focused.getBoundingClientRect().top < 0
    )
      focused.scrollIntoView({ block: "nearest" });
  }

  // Reveal the result and optional send action above the sticky Continue bar.
  // Never move focus, follow a user who scrolled away, or jump on view restore.
  useLayoutEffect(() => {
    if (active && state.status === "loading") return;
    if (
      active &&
      (state.status === "ready" || state.status === "error") &&
      searchPosition.current === window.scrollY
    )
      revealFeedback();
    searchPosition.current = null;
  }, [active, state]);

  function edit(value: string) {
    pending.current?.abort();
    if (value) rememberAnswer();
    else setPrevious(null);
    setQuery(value);
    if (!value) setResultsFirst(false);
    setState({ status: "idle" });
  }

  async function search(value: string, retry = false) {
    const question = value.trim();
    if (!active || !question || question.length > 200) return;
    if (!retry) {
      if (
        state.status === "ready" &&
        state.question === question &&
        state.answer
      ) {
        revealFeedback();
        return;
      }
      if (previous?.question === question) return restoreAnswer(previous);
    }
    rememberAnswer();
    pending.current?.abort();
    const controller = new AbortController();
    const request = ++sequence.current;
    pending.current = controller;
    searchPosition.current = window.scrollY;
    setQuery(question);
    setState({ status: "loading" });
    try {
      const result = await searchPublicEvidence(
        packet,
        question,
        controller.signal,
        (progress) => {
          if (!controller.signal.aborted)
            setState({ status: "loading", progress });
        },
        retry,
      );
      if (!controller.signal.aborted)
        setState({
          status: "ready",
          result,
          expanded: false,
          request,
          question,
          references: result.results.map((match) => match.reference),
        });
    } catch {
      if (!controller.signal.aborted) setState({ status: "error" });
    } finally {
      if (pending.current === controller) pending.current = null;
    }
  }

  if (!active) return null;
  const ready = state.status === "ready" ? state : null;
  const matches = ready?.result.results ?? [];
  const count = matches.length;
  const examples = [
    packet.packet_id === "missing-evidence"
      ? "Which reviews remain unresolved?"
      : "How many complex cases were successful?",
    "What costs are included?",
    ...(visitor && packet.packet_id === "quality-regression"
      ? [
          "Why shouldn’t we expand if overall quality improved?",
          "How much revenue did this generate?",
        ]
      : []),
  ];

  const suggestions = (
    <>
      <div className={styles.examples}>
        {examples.map((question) => (
          <button
            key={question}
            type="button"
            className="source-link"
            onClick={() => void search(question)}
          >
            {question}
          </button>
        ))}
        {query && (
          <button
            type="button"
            className="source-link"
            onClick={() => {
              edit("");
              input.current?.focus();
            }}
          >
            Clear search
          </button>
        )}
      </div>
      {previous && (
        <button
          type="button"
          className={`source-link ${styles.previous}`}
          onClick={() => restoreAnswer(previous)}
        >
          Return to previous answer · {previous.question}
        </button>
      )}
    </>
  );

  return (
    <section
      id="case-document-search"
      tabIndex={-1}
      className={styles.search}
      aria-labelledby={heading}
    >
      <h2 id={heading}>Search case documents</h2>
      <p id={help} className={styles.help}>
        Search original passages in this synthetic case. Search runs in your
        browser and downloads an 8 MB model on first use.
        {visitor &&
          " For a cited AI answer, search first, then choose Ask the evidence."}
      </p>
      <form
        className={styles.controls}
        onSubmit={(event) => {
          event.preventDefault();
          // On short screens keep typed questions next to the result and consent.
          // Preserve the suggestion order when the visitor uses a shortcut.
          setResultsFirst(window.matchMedia("(max-height: 700px)").matches);
          void search(query);
        }}
      >
        <input
          ref={input}
          type="text"
          inputMode="search"
          enterKeyHint="search"
          aria-label="Search documents"
          aria-describedby={help}
          autoComplete="off"
          spellCheck={false}
          placeholder="Ask a question or enter keywords"
          maxLength={200}
          value={query}
          onChange={(event) => edit(event.target.value)}
        />
        <button
          type="submit"
          disabled={!query.trim() || state.status === "loading"}
        >
          Search
        </button>
      </form>
      {!resultsFirst && suggestions}
      <div ref={feedback}>
        <p role="status" aria-label="Search status" className={styles.status}>
          {state.status === "loading" && "Loading the on-device search model…"}
          {ready && (
            <>
              {ready.result.issue ? (
                <>
                  <strong>Keyword search only.</strong>{" "}
                  {fallback[ready.result.issue]}
                </>
              ) : (
                <strong>On-device AI and keywords.</strong>
              )}{" "}
              {count
                ? `${count === 5 ? "Top 5 passages" : count === 1 ? "1 matching passage" : count + " matching passages"}. Check each source.`
                : "No matching passages. Try a different keyword."}
            </>
          )}
        </p>
        {state.status === "loading" && (
          <DownloadProgress progress={state.progress} />
        )}
        {ready?.result.issue && (
          <button
            type="button"
            className="source-link"
            onClick={() => {
              input.current?.focus();
              void search(ready.question, true);
            }}
          >
            Retry model download
          </button>
        )}
        {state.status === "error" && (
          <p role="alert" className={styles.error}>
            Search couldn’t load this case’s sources. Try Search again or
            inspect the sources in the comparison below.
          </p>
        )}
        {ready && visitor?.liveBinding && (
          <EvidenceAnswer
            key={ready.request}
            binding={visitor.liveBinding}
            policy={visitor.policy}
            packet={packet}
            question={ready.question}
            references={ready.references}
            onSource={onSource}
            answer={ready.answer}
            onAnswer={(answer) =>
              setState((prev) =>
                prev.status === "ready" && prev.request === ready.request
                  ? { ...prev, answer }
                  : prev,
              )
            }
          />
        )}
      </div>
      {resultsFirst && suggestions}
      {ready && count > 0 && (
        <>
          <ol
            className={styles.matches}
            aria-label="Passages ranked by relevance"
          >
            {matches
              .slice(0, ready.expanded ? count : previewCount)
              .map(({ reference, title, text }) => (
                <li key={`${reference.source_id}:${reference.span_id}`}>
                  <div className={styles.source}>
                    <strong>{title}</strong>
                    <button
                      type="button"
                      className="source-link"
                      aria-label={`Inspect ${reference.span_id} in ${title}`}
                      onClick={() => onSource(reference)}
                    >
                      Inspect {reference.span_id}
                    </button>
                  </div>
                  <blockquote>{text}</blockquote>
                </li>
              ))}
          </ol>
          {count > previewCount && (
            <button
              type="button"
              aria-expanded={ready.expanded}
              onClick={() =>
                setState((prior) =>
                  prior.status === "ready"
                    ? { ...prior, expanded: !prior.expanded }
                    : prior,
                )
              }
            >
              {ready.expanded
                ? "Show fewer passages"
                : `Show all ${count} passages`}
            </button>
          )}
        </>
      )}
      {inspectedSmoke && (
        <details className="journey-method">
          <summary>What an earlier AI review found</summary>
          <p>
            The AI reviewer flagged a drop in successful complex cases despite
            the higher overall average. Compare{" "}
            <button
              type="button"
              className="source-link"
              onClick={() =>
                onSource({ source_id: "pilot-data", span_id: "m2" })
              }
            >
              92 of 100 in the baseline
            </button>{" "}
            with{" "}
            <button
              type="button"
              className="source-link"
              onClick={() =>
                onSource({ source_id: "pilot-data", span_id: "m4" })
              }
            >
              80 of 100 in the pilot
            </button>
            . It recommended a limited evaluation of routine cases only.
          </p>
          <p>
            Summary of one inspected gpt-6.2-sol run on this packet, December 2,
            2026. The model reviewed the supplied evidence separately from this
            search. Your decision stays yours.{" "}
            <a
              href="https://github.com/FelipeF2310/ai-investment-lab/blob/0f988349e1a973c4a49b8841516fb1f0da1830b2/tasks/B04-B05_live_review.md#subsequent-actual-acceptance-december-2-2026"
              target="_blank"
              rel="noopener noreferrer"
            >
              Read the run notes ↗
            </a>
          </p>
        </details>
      )}
    </section>
  );
}
