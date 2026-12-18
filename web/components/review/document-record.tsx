"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { Review, SourceRef } from "@/lib/domain";
import { actionLabels, type Action } from "@/lib/domain/decision";
import {
  recordingMatchesCase,
  type DocumentRecordedReview,
} from "@/lib/domain/document-review";
import type { ExtractedPassage } from "@/lib/domain/evidence-context";
import { StatusLabel } from "./primitives";

type LoadState = {
  identity: string;
  status: "idle" | "loading" | "ready" | "unavailable" | "error";
  record: DocumentRecordedReview | null;
};
const dimensionLabels: Record<string, string> = {
  quality: "Observed quality and coverage",
  "human-work": "Total human work",
  economics: "Value assumptions and costs",
  scope: "Scope of the next step",
};

// A page can establish a measurement while contradicting a sponsor claim.
// Keep the model's roles intact in the export and show each passage only once.
function RecordedReferences({
  finding,
  passages,
  onInspect,
}: {
  finding: Review["findings"][number];
  passages: ExtractedPassage[];
  onInspect: (ref: SourceRef) => void;
}) {
  const listed = (refs: SourceRef[], ref: SourceRef) =>
    refs.some(
      (other) =>
        other.source_id === ref.source_id && other.span_id === ref.span_id,
    );
  const both = finding.supports.filter((ref) =>
    listed(finding.contradicts, ref),
  );
  const group = (refs: SourceRef[], heading: string) =>
    refs.length > 0 && (
      <>
        <p className="fine">{heading}</p>
        <div className="source-links">
          {refs.map((ref) => {
            const locator = passages.find(
              (p) =>
                p.passage_id === ref.span_id &&
                p.locator.document_id === ref.source_id,
            )!.locator;
            return (
              <button
                type="button"
                className="source-link"
                key={ref.span_id}
                aria-label={`View source ${ref.source_id} / ${ref.span_id}`}
                onClick={() => onInspect(ref)}
              >
                {locator.document_id} ·{" "}
                {locator.kind === "pdf_page"
                  ? `PDF page ${locator.physical_page}`
                  : `CSV row ${locator.data_row}`}
              </button>
            );
          })}
        </div>
      </>
    );
  return (
    <>
      {group(
        finding.supports.filter((ref) => !listed(both, ref)),
        "Cited as supporting evidence",
      )}
      {group(
        finding.contradicts.filter((ref) => !listed(both, ref)),
        "Cited as contrary evidence",
      )}
      {group(
        both,
        "Cited as both supporting and contrary evidence. Check which claim each passage addresses. Each shared passage is listed once.",
      )}
    </>
  );
}

function RecordedSource({
  passage,
  onClose,
}: {
  passage: ExtractedPassage | null;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  useEffect(() => {
    if (!passage) return;
    const trigger = document.activeElement as HTMLElement | null;
    const element = dialog.current;
    element?.showModal();
    heading.current?.focus();
    return () => {
      element?.close();
      if (trigger?.isConnected) trigger.focus();
    };
  }, [passage]);
  return (
    <dialog
      ref={dialog}
      className="source-drawer"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === "Tab") {
          event.preventDefault();
          closeButton.current?.focus();
        }
      }}
    >
      <header className="drawer-header">
        <p className="eyebrow">Recorded document source · synthetic</p>
        <button type="button" ref={closeButton} onClick={onClose}>
          Close document source
        </button>
      </header>
      <h2 id={titleId} ref={heading} tabIndex={-1}>
        {passage?.locator.document_id ?? "Document source"}
      </h2>
      {passage && (
        <>
          <dl className="review-mode-controls">
            <dt>Document version</dt>
            <dd>{passage.locator.document_version}</dd>
            <dt>Document SHA-256</dt>
            <dd>{passage.locator.document_sha256}</dd>
            <dt>Exact location</dt>
            <dd>
              {passage.locator.kind === "pdf_page"
                ? `PDF physical page ${passage.locator.physical_page}`
                : `CSV data row ${passage.locator.data_row} · metric ${passage.locator.metric_id}`}
            </dd>
            {passage.locator.kind === "csv_row" && (
              <>
                <dt>CSV columns</dt>
                <dd>{passage.locator.columns.join(", ")}</dd>
              </>
            )}
            <dt>Passage identity</dt>
            <dd>{passage.passage_id}</dd>
          </dl>
          <section className="source-span cited">
            <h3>Supplied passage</h3>
            <p>{passage.text}</p>
          </section>
          <p className="notice">
            This reference resolves within the passages supplied to this
            recorded review. Resolution does not establish that the passage
            supports the model’s interpretation. Other document content may not
            have been supplied.
          </p>
        </>
      )}
    </dialog>
  );
}

// Mount once per workspace and pass active=false outside Evidence. Successful
// records remain local to this component; navigation never triggers a fetch.
export function DocumentRecord({
  caseId,
  caseDigest,
  active,
}: {
  caseId: string;
  caseDigest: string;
  active: boolean;
}) {
  const identity = `${caseId}:${caseDigest}`;
  const [state, setState] = useState<LoadState>({
    identity,
    status: "idle",
    record: null,
  });
  const [source, setSource] = useState<ExtractedPassage | null>(null);
  const [exportStatus, setExportStatus] = useState("");
  const epoch = useRef(0);
  const pending = useRef<AbortController | null>(null);
  const current = useRef({ identity, active });
  current.current = { identity, active };
  const headingId = useId();

  useEffect(() => {
    epoch.current += 1;
    pending.current?.abort();
    pending.current = null;
    setSource(null);
    setExportStatus("");
    setState((previous) =>
      previous.identity !== identity || previous.status === "loading"
        ? { identity, status: "idle", record: null }
        : previous,
    );
    return () => {
      epoch.current += 1;
      pending.current?.abort();
      pending.current = null;
    };
  }, [identity, active]);

  async function inspect() {
    if (!active) return;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    const ticket = ++epoch.current;
    const isCurrent = () =>
      ticket === epoch.current &&
      !controller.signal.aborted &&
      current.current.active &&
      current.current.identity === identity;
    setState({ identity, status: "loading", record: null });
    setExportStatus("");
    try {
      const response = await fetch(
        `/api/document-recording?case_id=${encodeURIComponent(caseId)}`,
        { method: "GET", cache: "no-store", signal: controller.signal },
      );
      if (!isCurrent()) return;
      if (response.status === 404) {
        setState({ identity, status: "unavailable", record: null });
        return;
      }
      if (!response.ok) throw new Error("Recording unavailable.");
      const record: DocumentRecordedReview = await response.json();
      if (!isCurrent()) return;
      if (!recordingMatchesCase(record, caseId, caseDigest))
        throw new Error("Recording does not match this evidence.");
      setState({ identity, status: "ready", record });
    } catch {
      if (isCurrent()) setState({ identity, status: "error", record: null });
    } finally {
      if (pending.current === controller) pending.current = null;
    }
  }

  const record = state.identity === identity ? state.record : null;
  const status = state.identity === identity ? state.status : "idle";
  const review = record?.result.review;
  const inspectSource = (reference: SourceRef) => {
    const passage = record?.evidence.passages.find(
      (entry) =>
        entry.passage_id === reference.span_id &&
        entry.locator.document_id === reference.source_id,
    );
    if (passage) setSource(passage);
  };
  function download() {
    if (!record || !active || !recordingMatchesCase(record, caseId, caseDigest))
      return;
    let url: string | null = null;
    try {
      url = URL.createObjectURL(
        new Blob([JSON.stringify(record, null, 2)], {
          type: "application/json",
        }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = `document-review-${caseId}-${record.recording_digest.slice(0, 12)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setExportStatus(
        "Document-review JSON prepared for download. Your human decision is not included.",
      );
    } catch {
      setExportStatus(
        "The document-review export could not be prepared. Try again.",
      );
    } finally {
      if (url) {
        const downloadUrl = url;
        setTimeout(() => URL.revokeObjectURL(downloadUrl), 0);
      }
    }
  }

  if (!active) return null;
  return (
    <section
      className="review-mode-controls document-record"
      aria-labelledby={headingId}
    >
      <p className="eyebrow">Supplemental document review</p>
      <h3 id={headingId}>Inspect a recorded document review</h3>
      <p>
        Read an existing local record and its original passages. A new document
        search does not change these sources. This action does not request a new
        AI review or change the authored assessment, your scenario, or your
        decision form.
      </p>
      {!record && (
        <button type="button" onClick={inspect} disabled={status === "loading"}>
          {status === "loading"
            ? "Loading recorded document review…"
            : status === "error" || status === "unavailable"
              ? "Retry recorded document review"
              : "Inspect recorded document review"}
        </button>
      )}
      {status === "loading" && (
        <p role="status">
          Loading the local record; no model request is being made.
        </p>
      )}
      {status === "unavailable" && (
        <p role="status">
          No recorded document review is available for this case and evidence.
          The authored review and your draft remain available.
        </p>
      )}
      {status === "error" && (
        <p role="alert">
          The recorded review could not be loaded or did not match the current
          evidence. Retry to read the local record. Your work is unchanged.
        </p>
      )}
      {record && review && (
        <>
          <p role="status">
            <strong>
              {record.execution_mode === "actual_provider"
                ? "Recorded model output — no new provider request"
                : "Controlled test response — not model evidence"}
            </strong>
          </p>
          <p className="fine">
            Recorded {record.recorded_at} · Model: {review.provenance.model_id}
            <span className="detail">Run: {record.result.run!.run_id}</span>
          </p>
          <dl>
            <dt>Schema validity</dt>
            <dd>{record.result.checks.schema}</dd>
            <dt>References in supplied passages</dt>
            <dd>{record.result.checks.references}</dd>
            <dt>Document policy compliance</dt>
            <dd>Not checked</dd>
            <dt>Semantic support</dt>
            <dd>Not evaluated</dd>
            <dt>Human approval</dt>
            <dd>Not recorded</dd>
          </dl>
          <p className="notice">{record.result.limits}</p>
          <h4>Recorded proposed action</h4>
          <p>
            <strong>
              {actionLabels[review.proposed_action as Action] ??
                review.proposed_action}
            </strong>
          </p>
          <p>{review.action_rationale}</p>
          <p className="fine">
            This proposal has not been adopted. Enter your own decision in
            Decision brief; this record does not replace it. Local scenario
            edits do not update this recorded review.
          </p>
          <div className="journey-findings">
            {review.findings.map((finding) => (
              <details className="finding" key={finding.id}>
                <summary>
                  <span>
                    {dimensionLabels[finding.claim_id] ?? finding.claim_id}
                  </span>
                  <StatusLabel>
                    {finding.status.replaceAll("_", " ")}
                  </StatusLabel>
                </summary>
                <p>{finding.explanation}</p>
                <RecordedReferences
                  finding={finding}
                  passages={record.evidence.passages}
                  onInspect={inspectSource}
                />
                {finding.missing_evidence.length > 0 && (
                  <>
                    <h5>Missing evidence</h5>
                    <ul>
                      {finding.missing_evidence.map((item, index) => (
                        <li key={index}>{item}</li>
                      ))}
                    </ul>
                  </>
                )}
              </details>
            ))}
          </div>
          <h4>Remaining uncertainty</h4>
          <p>{review.next_evidence.uncertainty}</p>
          <p>{review.next_evidence.evidence_needed}</p>
          <p>
            Reconsider when: {review.next_evidence.decision_change_condition}
          </p>
          {review.unresolved_questions.length > 0 && (
            <ul>
              {review.unresolved_questions.map((item, index) => (
                <li key={index}>{item}</li>
              ))}
            </ul>
          )}
          <details className="validation-scope">
            <summary>Recorded inputs and identity</summary>
            <dl>
              <dt>Review question</dt>
              <dd>{record.evidence.query}</dd>
              <dt>Evidence selection</dt>
              <dd>{record.evidence.mode.replaceAll("_", " ")}</dd>
              <dt>Recorded retrieval version</dt>
              <dd>{record.evidence.retrieval_config?.version ?? "Unknown"}</dd>
              <dt>Case and evidence digest</dt>
              <dd>
                {record.binding.case_id} · {record.binding.case_digest}
              </dd>
              <dt>Document pack</dt>
              <dd>{record.binding.pack_id}</dd>
              <dt>Corpus version</dt>
              <dd>{record.binding.corpus_version}</dd>
              <dt>Index digest</dt>
              <dd>{record.binding.index_digest}</dd>
              <dt>Supplied context digest</dt>
              <dd>{record.binding.context_digest}</dd>
              <dt>Recording digest</dt>
              <dd>{record.recording_digest}</dd>
              <dt>Supplied passages</dt>
              <dd>{record.evidence.passage_ids.length}</dd>
            </dl>
          </details>
          <div className="action-bar">
            <button type="button" onClick={download}>
              Export document-review JSON
            </button>
          </div>
          <p className="fine">
            Exports this document-review record, supplied passages, checks and
            execution history with their original identities. It is not a saved
            human decision and does not replace the Decision brief export.
          </p>
          {exportStatus && <p role="status">{exportStatus}</p>}
        </>
      )}
      <RecordedSource passage={source} onClose={() => setSource(null)} />
    </section>
  );
}
