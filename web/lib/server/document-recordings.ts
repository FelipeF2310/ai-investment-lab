import { readFile, lstat, realpath } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve, relative } from "node:path";
import { digest, loadApprovedPacket } from "./approved-packet";
import { casePack } from "../domain/document-search";
import { documentProviderContext } from "./document-context";
import { validateDocumentDraft } from "./document-execution";
import {
  recordingMatchesCase,
  type DocumentRecordedReview,
  type DocumentReviewResult,
} from "../domain/document-review";
import type { DocumentContext } from "./document-retrieval";

// Supported Next commands run with web/ as cwd. Avoid treating a directory URL
// as a bundled module; the ignored local manifest is read only at runtime.
const root = resolve(process.cwd(), "..");
const canonical =
  "/Users/felipefurtado/Projects/ai-investment-lab/evaluation/runs/campaign-felipe-ail-2026-12-01";
const sha = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");
type Capture = {
  schema_version: number;
  execution_mode: "actual_provider" | "controlled";
  source_before: DocumentRecordedReview["source"];
  source_after: DocumentRecordedReview["source"];
  comparison_valid: boolean;
  context: DocumentContext;
  result: DocumentReviewResult;
  request: { binding: DocumentRecordedReview["binding"] };
};

export function projectDocumentRecording(
  capture: Capture,
  recordingDigest: string,
  caseId: string,
): DocumentRecordedReview {
  const approved = loadApprovedPacket(caseId, "1.0");
  if (
    !approved ||
    capture.schema_version !== 1 ||
    !capture.comparison_valid ||
    digest(capture.source_before) !== digest(capture.source_after) ||
    !/^[a-f0-9]{64}$/.test(recordingDigest)
  )
    throw new Error("Recorded source identity is unavailable.");
  documentProviderContext(capture.context);
  const { result, context } = capture;
  if (
    !result.review ||
    !result.run ||
    !result.run.attempts.length ||
    result.run.attempts.length > 2 ||
    digest(capture.request.binding) !== digest(result.binding) ||
    result.content_digest !==
      digest({
        binding: result.binding,
        review: result.review,
        run: result.run,
      })
  )
    throw new Error("Recorded result identity changed.");
  const final = result.run.attempts.at(-1)!;
  if (
    !final.raw_output ||
    final.model_id !== result.run.requested_model ||
    final.error_code !== null
  )
    throw new Error("Recorded provider observation is unavailable.");
  const checked = validateDocumentDraft(
    final.raw_output,
    context,
    result.review.provenance,
  );
  if (
    checked.checks.errors.length ||
    digest(checked.review) !== digest(result.review) ||
    digest(checked.checks) !== digest(result.checks)
  )
    throw new Error(
      "Recorded content/citations no longer match the supplied passages.",
    );
  const record: DocumentRecordedReview = {
    record_version: "document-record-1",
    recording_digest: recordingDigest,
    execution_mode: capture.execution_mode,
    recorded_at: result.run.ended_at,
    source: capture.source_before,
    binding: result.binding,
    result,
    evidence: {
      mode: context.mode,
      query: context.query,
      corpus_version: context.corpus_version,
      index_digest: context.index_digest,
      context_digest: context.context_digest,
      pack_id: context.pack_id,
      passage_ids: context.passage_ids,
      passages: context.passages,
      retrieval_config: context.retrieval_config,
    },
    semantic_review: "not_evaluated",
    human_approval: null,
  };
  if (!recordingMatchesCase(record, caseId, approved.evidenceDigest))
    throw new Error("Recorded review belongs to different case inputs.");
  return record;
}

export async function loadDocumentRecording(
  caseId: string,
): Promise<DocumentRecordedReview | null> {
  if (
    process.env.AIL_LOCAL_DOCUMENT_RECORDINGS !== "true" ||
    !loadApprovedPacket(caseId, "1.0")
  )
    return null;
  const manifestPath = resolve(
    root,
    ".artifacts/thursday/document-study/recordings.json",
  );
  const manifest = JSON.parse(
    await readFile(/* turbopackIgnore: true */ manifestPath, "utf8"),
  );
  if (manifest.schema_version !== 1 || manifest.local_only !== true)
    throw new Error("Local recording manifest required.");
  const entry = manifest.cases?.[caseId];
  if (!entry) return null;
  if (
    typeof entry.path !== "string" ||
    !/^document-(?:smoke|development|ablation)-[a-f0-9-]{36}\/doc-[A-Za-z0-9-]+\.result\.json$/.test(
      entry.path,
    )
  )
    throw new Error("Unapproved recording path.");
  const path = resolve(canonical, entry.path);
  if (
    relative(canonical, await realpath(/* turbopackIgnore: true */ path)) !==
      entry.path ||
    (await lstat(/* turbopackIgnore: true */ path)).isSymbolicLink() ||
    (await lstat(/* turbopackIgnore: true */ path)).size > 2_000_000
  )
    throw new Error("Recording location/size changed.");
  const bytes = await readFile(/* turbopackIgnore: true */ path);
  if (sha(bytes) !== entry.sha256)
    throw new Error("Recording changed since selection.");
  const capture: Capture = JSON.parse(bytes.toString("utf8"));
  if (
    capture.context.pack_id !== casePack(caseId) ||
    capture.execution_mode !== "actual_provider"
  )
    throw new Error(
      "Recording is not a selected provider review for this case.",
    );
  return projectDocumentRecording(capture, entry.sha256, caseId);
}
