import type { Review } from "./index";
import type { LiveAttempt, LiveError, LiveChecks } from "./live-review";
import type { ExtractedPassage } from "./evidence-context";
import { validateDocumentRecording } from "./document-record-schema";

export type DocumentReviewBinding = {
  case_id: string;
  case_digest: string;
  pack_id: string;
  corpus_version: string;
  index_digest: string;
  context_digest: string;
  prompt_version: string;
  configuration_digest: string;
};
export type DocumentReviewRequest = {
  request_id: string;
  binding: DocumentReviewBinding;
};

// Separate envelope: a document review cannot silently masquerade as a
// canonical-packet review or inherit canonical source/policy check results.
export type DocumentReviewRun = {
  schema_version: "1.0";
  run_id: string;
  request_id: string;
  binding: DocumentReviewBinding;
  provider: "openai";
  requested_model: string;
  started_at: string;
  ended_at: string;
  elapsed_ms: number;
  max_calls: 2;
  max_output_tokens: number;
  timeout_ms: number;
  attempts: LiveAttempt[];
  status: "ready" | "unresolved" | "failed";
};
export type DocumentReviewResult = {
  request_id: string;
  binding: DocumentReviewBinding;
  status: "ready" | "unresolved" | "failed";
  review: Review | null;
  checks: LiveChecks;
  run: DocumentReviewRun | null;
  error: LiveError | null;
  content_digest: string | null;
  limits: string;
};

// Local recorded evidence, never presented as a new live dispatch or substituted
// for the canonical assessment/decision. Only the server projects this envelope.
export type DocumentRecordedReview = {
  record_version: "document-record-1";
  recording_digest: string;
  execution_mode: "actual_provider" | "controlled";
  recorded_at: string;
  source: { head: string; dirty: boolean; patch_sha256: string };
  binding: DocumentReviewBinding;
  result: DocumentReviewResult;
  evidence: {
    mode: "full_documents" | "retrieved_documents";
    query: string;
    corpus_version: string;
    index_digest: string;
    context_digest: string;
    pack_id: string;
    passage_ids: string[];
    passages: ExtractedPassage[];
    retrieval_config: { version: string; top_k: number };
  };
  semantic_review: "not_evaluated";
  human_approval: null;
};

export function recordingMatchesCase(
  record: DocumentRecordedReview,
  caseId: string,
  caseDigest: string,
): boolean {
  if (!validateDocumentRecording(record)) return false;
  const binding = record?.binding;
  const run = record.result.run!;
  const review = record.result.review!;
  const last = run.attempts.at(-1);
  const ids = new Set(record.evidence.passage_ids);
  return (
    !!last &&
    !!last.raw_output &&
    last.error_code === null &&
    last.checks.schema === "valid" &&
    last.checks.references === "resolved" &&
    last.checks.policy === "not_checked" &&
    !last.checks.errors.length &&
    JSON.stringify(last.review) === JSON.stringify(review) &&
    run.request_id === record.result.request_id &&
    review.provenance.mode === "live_model" &&
    review.provenance.model_id === run.requested_model &&
    last.model_id === run.requested_model &&
    review.provenance.prompt_version === binding.prompt_version &&
    review.packet_id === binding.pack_id &&
    review.packet_version === binding.corpus_version &&
    Number.isFinite(Date.parse(run.started_at)) &&
    Number.isFinite(Date.parse(run.ended_at)) &&
    Date.parse(run.ended_at) >= Date.parse(run.started_at) &&
    run.attempts.every(
      (attempt, i) => attempt.kind === (i ? "correction" : "initial"),
    ) &&
    record.evidence.passages.length === ids.size &&
    record.evidence.passages.every(
      (passage, i) =>
        passage.pack_id === binding.pack_id &&
        passage.passage_id === record.evidence.passage_ids[i],
    ) &&
    review.findings.every((finding) =>
      [...finding.supports, ...finding.contradicts].every((ref) =>
        record.evidence.passages.some(
          (passage) =>
            passage.passage_id === ref.span_id &&
            passage.locator.document_id === ref.source_id,
        ),
      ),
    ) &&
    !!binding &&
    record.record_version === "document-record-1" &&
    ["actual_provider", "controlled"].includes(record.execution_mode) &&
    binding.case_id === caseId &&
    binding.case_digest === caseDigest &&
    record.result?.status === "ready" &&
    !!record.result.review &&
    !!record.result.run &&
    record.result.run.status === "ready" &&
    record.result.run.run_id === record.result.review.provenance.run_id &&
    Object.keys(binding).every(
      (key) =>
        record.result.binding[key as keyof DocumentReviewBinding] ===
          binding[key as keyof DocumentReviewBinding] &&
        record.result.run!.binding[key as keyof DocumentReviewBinding] ===
          binding[key as keyof DocumentReviewBinding],
    ) &&
    record.evidence?.context_digest === binding.context_digest &&
    record.evidence.index_digest === binding.index_digest &&
    record.evidence.corpus_version === binding.corpus_version &&
    record.evidence.pack_id === binding.pack_id &&
    Array.isArray(record.evidence.passages)
  );
}
