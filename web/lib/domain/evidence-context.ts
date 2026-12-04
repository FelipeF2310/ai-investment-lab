// Evidence identities shared by extraction and the bounded document runner.
// Canonical-packet and supplied-document acceptance remain distinct.
export type EvidenceContext =
  | {
      mode: "canonical_packet";
      packet_digest: string;
    }
  | {
      mode: "full_documents" | "retrieved_documents";
      packet_digest: string;
      corpus_version: string;
      index_digest: string;
      pack_id: string;
      passage_ids: string[];
    };
export type DocumentLocator = {
  document_id: string;
  document_version: string;
  document_sha256: string;
} & (
  | { kind: "pdf_page"; physical_page: number }
  | {
      kind: "csv_row";
      data_row: number;
      metric_id: string;
      columns: string[];
    }
);
export type ExtractedPassage = {
  passage_id: string;
  pack_id: string;
  locator: DocumentLocator;
  text: string;
};
