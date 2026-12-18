"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import {
  isSearchResult,
  type DocumentSearchRequest,
  type DocumentSearchResult,
} from "@/lib/domain/document-search";
import type { ExtractedPassage } from "@/lib/domain/evidence-context";
import styles from "./document-search.module.css";

type Props = { caseId: string; caseDigest: string; active: boolean };
type SearchState =
  | { status: "idle" | "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; result: DocumentSearchResult };

function Passage({ passage }: { passage: ExtractedPassage }) {
  const { locator } = passage;
  return (
    <details className={styles.source}>
      <summary>
        {locator.document_id
          .replace(/^pilot-\d+-/, "")
          .replaceAll("-", " ")
          .replace(/^./, (ch) => ch.toUpperCase())}
        <span>
          {locator.kind === "pdf_page"
            ? `PDF page ${locator.physical_page}`
            : `CSV row ${locator.data_row} · ${locator.metric_id}`}
        </span>
      </summary>
      <blockquote>{passage.text}</blockquote>
      <dl>
        <dt>Document ID</dt>
        <dd>{locator.document_id}</dd>
        <dt>Document version</dt>
        <dd>{locator.document_version}</dd>
        {locator.kind === "csv_row" && (
          <>
            <dt>CSV columns</dt>
            <dd>{locator.columns.join(", ")}</dd>
          </>
        )}
        <dt>Document SHA-256</dt>
        <dd>{locator.document_sha256}</dd>
        <dt>Passage ID</dt>
        <dd>{passage.passage_id}</dd>
      </dl>
    </details>
  );
}

// Never reuse completed results or in-flight work for a new evidence identity.
export function DocumentSearch(props: Props) {
  return <CaseSearch key={`${props.caseId}:${props.caseDigest}`} {...props} />;
}

function CaseSearch({ caseId, caseDigest, active }: Props) {
  const heading = useId();
  const help = useId();
  const [query, setQuery] = useState("");
  const [state, setState] = useState<SearchState>({ status: "idle" });
  const pending = useRef<AbortController | null>(null);

  useLayoutEffect(() => {
    if (!active)
      setState((prior) =>
        prior.status === "loading" ? { status: "idle" } : prior,
      );
    return () => pending.current?.abort();
  }, [active]);

  async function search() {
    if (!active || !query.trim()) return;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    const request: DocumentSearchRequest = {
      case_id: caseId,
      case_digest: caseDigest,
      query: query.trim(),
    };
    setState({ status: "loading" });
    try {
      const response = await fetch("/api/document-search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
        cache: "no-store",
        signal: AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(15_000),
        ]),
      });
      if (controller.signal.aborted) return;
      if (!response.ok) {
        setState({
          status: "error",
          message:
            response.status === 400
              ? "Try a shorter search with a few specific keywords."
              : "Local document search is unavailable. Your work is unchanged.",
        });
        return;
      }
      const result: unknown = await response.json();
      if (controller.signal.aborted) return;
      setState(
        isSearchResult(result, request)
          ? { status: "ready", result }
          : {
              status: "error",
              message:
                "The results could not be verified for this case and search.",
            },
      );
    } catch {
      if (!controller.signal.aborted)
        setState({
          status: "error",
          message:
            "Search couldn’t load the local documents. Your work is unchanged.",
        });
    } finally {
      if (pending.current === controller) pending.current = null;
    }
  }

  if (!active) return null;
  const result = state.status === "ready" ? state.result : null;
  const count = result?.passages.length ?? 0;
  return (
    <section
      id="case-document-search"
      tabIndex={-1}
      className={styles.search}
      aria-labelledby={heading}
    >
      <p className="eyebrow">Local sources · synthetic</p>
      <h3 id={heading}>Search case documents</h3>
      <p id={help} className={styles.help}>
        Find keywords in this case’s indexed PDF pages and CSV rows. Search runs
        locally and leaves the recorded review and your decision unchanged.
      </p>
      <form
        className={styles.controls}
        onSubmit={(event) => {
          event.preventDefault();
          void search();
        }}
      >
        <input
          type="text"
          inputMode="search"
          enterKeyHint="search"
          aria-label="Search documents"
          aria-describedby={help}
          autoComplete="off"
          spellCheck={false}
          placeholder="Try correction minutes"
          maxLength={200}
          value={query}
          onChange={(event) => {
            pending.current?.abort();
            setQuery(event.target.value);
            setState({ status: "idle" });
          }}
        />
        <button
          type="submit"
          disabled={!query.trim() || state.status === "loading"}
        >
          {state.status === "error" ? "Try again" : "Search"}
        </button>
      </form>
      <p role="status" className={styles.status}>
        {state.status === "loading" && "Searching local documents…"}
        {result &&
          (count === 0
            ? "No matching passages. Try a different keyword."
            : `Showing ${count} matching ${count === 1 ? "passage" : "passages"}. Open a source to check whether it supports the claim.`)}
      </p>
      {state.status === "error" && (
        <p role="alert" className={styles.error}>
          {state.message}
        </p>
      )}
      {result && (
        <>
          {result.passages.map((passage) => (
            <Passage key={passage.passage_id} passage={passage} />
          ))}
          <details className={styles.about}>
            <summary>About this search</summary>
            <dl>
              <dt>Source pack</dt>
              <dd>{result.pack_id}</dd>
              <dt>Corpus version</dt>
              <dd>{result.corpus_version}</dd>
              <dt>Search version</dt>
              <dd>{result.retrieval_version}</dd>
              <dt>Index digest</dt>
              <dd>{result.index_digest}</dd>
              <dt>Context digest</dt>
              <dd>{result.context_digest}</dd>
            </dl>
          </details>
        </>
      )}
    </section>
  );
}
