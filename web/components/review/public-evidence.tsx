"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import type { Packet, SourceRef } from "@/lib/domain";
import { searchPublicEvidence } from "@/lib/domain/public-search";
import styles from "./public-evidence.module.css";

type Props = {
  packet: Packet;
  active: boolean;
  inspectedSmoke?: true;
  onSource: (reference: SourceRef) => void;
};
type SearchState =
  | { status: "idle" | "loading" | "error" }
  | {
      status: "ready";
      result: Awaited<ReturnType<typeof searchPublicEvidence>>;
      expanded: boolean;
    };

const previewCount = 3;

export function PublicEvidence(props: Props) {
  const { packet } = props;
  return (
    <CaseSearch
      key={`${packet.packet_id}:${packet.packet_version}`}
      {...props}
    />
  );
}

function CaseSearch({ packet, active, onSource, inspectedSmoke }: Props) {
  const heading = useId();
  const help = useId();
  const input = useRef<HTMLInputElement>(null);
  const pending = useRef<AbortController | null>(null);
  const [query, setQuery] = useState("");
  const [state, setState] = useState<SearchState>({ status: "idle" });

  // Keep the question and completed matches when navigating between views.
  useLayoutEffect(() => {
    if (!active)
      setState((prior) =>
        prior.status === "loading" ? { status: "idle" } : prior,
      );
    return () => pending.current?.abort();
  }, [active]);

  function edit(value: string) {
    pending.current?.abort();
    setQuery(value);
    setState({ status: "idle" });
  }

  async function search(value: string) {
    const question = value.trim();
    if (!active || !question || question.length > 200) return;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setQuery(question);
    setState({ status: "loading" });
    try {
      const result = await searchPublicEvidence(
        packet,
        question,
        controller.signal,
      );
      if (!controller.signal.aborted)
        setState({ status: "ready", result, expanded: false });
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
  ];

  return (
    <section
      id="case-document-search"
      tabIndex={-1}
      className={styles.search}
      aria-labelledby={heading}
    >
      <h2 id={heading}>Search case documents</h2>
      <p id={help} className={styles.help}>
        Search this synthetic case with an on-device AI model (8 MB on first
        use). Your question stays in this browser. Results are original
        passages.
      </p>
      <form
        className={styles.controls}
        onSubmit={(event) => {
          event.preventDefault();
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
      <p role="status" className={styles.status}>
        {state.status === "loading" &&
          "Searching… The first search may take a moment to load the on-device model."}
        {ready && (
          <>
            <strong>
              {ready.result.mode === "hybrid"
                ? "On-device AI and keywords."
                : "Keyword search only. The on-device AI model is unavailable."}
            </strong>{" "}
            {count
              ? `${count === 5 ? "Top 5 passages" : count === 1 ? "1 matching passage" : count + " matching passages"}. Inspect the source to check what it supports.`
              : "No matching passages. Try a different keyword."}
          </>
        )}
      </p>
      {state.status === "error" && (
        <p role="alert" className={styles.error}>
          Search couldn’t load this case’s sources. Try Search again or inspect
          the sources in the comparison below.
        </p>
      )}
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
              onClick={() => setState({ ...ready, expanded: !ready.expanded })}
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
              href="https://github.com/FelipeF2310/ai-investment-lab/blob/codex/public-demo/tasks/B04-B05_live_review.md#subsequent-actual-acceptance-december-2-2026"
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
