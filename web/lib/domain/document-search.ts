import type { ExtractedPassage } from "./evidence-context";

import type { ApprovedCaseId } from "./cases";
// The other development packs have evaluation anchors only. They are never
// evidence for these public cases, even when a capture shares a case ID.
export const casePacks: Record<ApprovedCaseId, string> = {
  "quality-regression": "pilot-104",
  "supported-pilot": "pilot-207",
  "missing-evidence": "pilot-318",
};
export const casePack = (id: string) =>
  Object.hasOwn(casePacks, id) ? casePacks[id as ApprovedCaseId] : null;

export type DocumentSearchRequest = {
  case_id: string;
  case_digest: string;
  query: string;
};
export type DocumentSearchResult = DocumentSearchRequest & {
  pack_id: string;
  corpus_version: string;
  index_digest: string;
  context_digest: string;
  retrieval_version: string;
  passages: ExtractedPassage[];
};

const hash = (v: unknown) => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
const label = (v: unknown) => typeof v === "string" && !!v.trim();
const position = (n: number) => Number.isSafeInteger(n) && n > 0;

// UI guard for mismatched or malformed responses. The server independently
// validates the pinned index and selects from the case's approved pack.
export function isSearchResult(
  value: unknown,
  request: DocumentSearchRequest,
): value is DocumentSearchResult {
  const result = value as DocumentSearchResult;
  return (
    !!result &&
    result.case_id === request.case_id &&
    result.case_digest === request.case_digest &&
    result.query === request.query &&
    hash(result.index_digest) &&
    hash(result.context_digest) &&
    label(result.pack_id) &&
    result.pack_id === casePack(request.case_id) &&
    label(result.corpus_version) &&
    label(result.retrieval_version) &&
    Array.isArray(result.passages) &&
    result.passages.length <= 8 &&
    new Set(result.passages.map((p) => p?.passage_id)).size ===
      result.passages.length &&
    result.passages.every((p) => {
      const l = p?.locator;
      return (
        !!l &&
        p.pack_id === result.pack_id &&
        label(p.text) &&
        typeof p.passage_id === "string" &&
        /^passage-[a-f0-9]{64}$/.test(p.passage_id) &&
        label(l.document_id) &&
        label(l.document_version) &&
        hash(l.document_sha256) &&
        (l.kind === "pdf_page"
          ? position(l.physical_page)
          : l.kind === "csv_row" &&
            position(l.data_row) &&
            label(l.metric_id) &&
            Array.isArray(l.columns) &&
            l.columns.length > 0 &&
            l.columns.every(label))
      );
    })
  );
}
