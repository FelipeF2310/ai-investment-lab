import { resolve } from "node:path";
import { loadApprovedPacket } from "./approved-packet";
import type { ApprovedCaseId } from "../domain/cases";
import type {
  DocumentSearchRequest,
  DocumentSearchResult,
} from "../domain/document-search";
import {
  createDocumentIndexLoader,
  selectDocumentContext,
} from "./document-retrieval";

// The other development packs have evaluation anchors only. They are never
// evidence for these public cases, even when a capture shares a case ID.
const packs: Record<ApprovedCaseId, string> = {
  "quality-regression": "pilot-104",
  "supported-pilot": "pilot-207",
  "missing-evidence": "pilot-318",
};
export const casePack = (id: string) =>
  Object.hasOwn(packs, id) ? packs[id as ApprovedCaseId] : null;

// Runtime-only, source-only development index. No evaluator plan, answers,
// supplemental recordings or unselected passage text cross the boundary.
const loadIndex = createDocumentIndexLoader({
  repositoryRoot: resolve(process.cwd(), ".."),
  extractionDirectory: "native-corpus-1-92d232bcfdff4e89a1aef7c6230cca31",
  indexDigest:
    "72a755482db59c3421d1a4cbf0401f66ce80e4f9a37259c630286d816afd48cb",
  corpusVersion: "thursday-v1",
  allowedPackIds: [
    ...Object.values(packs),
    "pilot-429",
    "pilot-536",
    "pilot-647",
  ],
});

export async function searchDocuments(
  value: unknown,
  load = loadIndex,
): Promise<DocumentSearchResult | null> {
  const input = value as DocumentSearchRequest;
  if (
    !input ||
    Object.keys(input).sort().join() !== "case_digest,case_id,query" ||
    typeof input.case_id !== "string" ||
    typeof input.query !== "string" ||
    !input.query ||
    input.query.trim() !== input.query ||
    input.query.length > 200
  )
    return null;
  const packId = casePack(input.case_id);
  if (
    !packId ||
    input.case_digest !==
      loadApprovedPacket(input.case_id, "1.0")?.evidenceDigest
  )
    return null;
  const context = selectDocumentContext(await load(), {
    mode: "retrieved_documents",
    packId,
    query: input.query,
    topK: 8,
  });
  if (context.unavailable_document_ids.length)
    throw new Error("Incomplete local index");
  return {
    case_id: input.case_id,
    case_digest: input.case_digest,
    query: input.query,
    pack_id: packId,
    corpus_version: context.corpus_version,
    index_digest: context.index_digest,
    context_digest: context.context_digest,
    retrieval_version: context.retrieval_config.version,
    passages: context.passages,
  };
}

export function localDocumentRequest(request: Request) {
  const url = new URL(request.url);
  const host = request.headers.get("host");
  const origin = request.headers.get("origin");
  return (
    !!host &&
    /^(localhost|127\.0\.0\.1|\[::1\])(:[0-9]+)?$/.test(host) &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
    (!origin || origin === url.protocol + "//" + host) &&
    !["cross-site", "same-site"].includes(
      request.headers.get("sec-fetch-site") ?? "",
    )
  );
}
