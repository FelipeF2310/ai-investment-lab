import { createHash } from "node:crypto";
import { lstat, readFile, realpath } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import Ajv2020 from "ajv/dist/2020.js";
import type {
  DocumentLocator,
  ExtractedPassage,
} from "../domain/evidence-context";

// Server-only source loading. This module does not import canonical packets,
// authored reviews, evaluator answers, source maps or reconciliation reports.
const HASH = "^[a-f0-9]{64}$";
const ID = "^[a-z0-9]+(?:-[a-z0-9]+)*$";
const id = { type: "string", pattern: ID, maxLength: 160 };
const hash = { type: "string", pattern: HASH };
const version = { type: "string", minLength: 1, maxLength: 80 };
const count = { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER };
const columns = [
  "pack_id",
  "metric_id",
  "variant",
  "slice",
  "eligible",
  "observed",
  "successful",
  "unresolved",
  "handling_minutes",
  "review_minutes",
  "correction_minutes",
  "fallback_minutes",
  "null_encoding",
  "synthetic",
  "source_document_id",
  "source_span_id",
];
const objectSchema = (
  properties: Record<string, unknown>,
  optional: string[] = [],
) => ({
  type: "object",
  additionalProperties: false,
  properties,
  required: Object.keys(properties).filter((key) => !optional.includes(key)),
});
const locatorIdentity = {
  document_id: id,
  document_version: version,
  document_sha256: hash,
};
const locatorSchema = {
  oneOf: [
    objectSchema({
      ...locatorIdentity,
      kind: { const: "pdf_page" },
      physical_page: { type: "integer", minimum: 1, maximum: 10_000 },
    }),
    objectSchema({
      ...locatorIdentity,
      kind: { const: "csv_row" },
      data_row: { type: "integer", minimum: 1, maximum: 10_000 },
      metric_id: id,
      columns: { const: columns },
    }),
  ],
};
const passageSchema = objectSchema({
  passage_id: { type: "string", pattern: "^passage-[a-f0-9]{64}$" },
  pack_id: id,
  locator: locatorSchema,
  text: { type: "string", minLength: 1, maxLength: 64_000 },
});
const recordSchema = objectSchema({
  pack_id: id,
  locator: locatorSchema,
  data_row: { type: "integer", minimum: 1 },
  metric_id: id,
  variant: { enum: ["baseline", "candidate"] },
  slice: { enum: ["routine", "complex"] },
  ...Object.fromEntries(
    ["eligible", "observed", "successful", "unresolved"].map((key) => [
      key,
      count,
    ]),
  ),
  ...Object.fromEntries(
    [
      "handling_minutes",
      "review_minutes",
      "correction_minutes",
      "fallback_minutes",
    ].map((key) => [
      key,
      {
        anyOf: [
          { type: "null" },
          { type: "number", minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
        ],
      },
    ]),
  ),
  source_hint: objectSchema({
    document_id: id,
    span_id: { type: "string", minLength: 1, maxLength: 100 },
    verified_pdf_location: { const: false },
  }),
});
const indexSchema = objectSchema({
  schema_version: { const: "1.0" },
  extractor_version: { const: "native-corpus-1" },
  corpus_version: version,
  manifest_sha256: hash,
  index_digest: hash,
  extraction_config: objectSchema({
    extractor_sha256: hash,
    pdf_parser: { const: "pypdf" },
    pdf_parser_version: { anyOf: [version, { type: "null" }] },
    pdf_mode: { const: "native_layout" },
    ocr: { const: false },
    csv_parser: { const: "python_csv_strict" },
    csv_schema_version: { const: "aggregate-metrics-1" },
    empty_work_cells: { const: "null" },
  }),
  chunking_config: objectSchema({
    version: { const: "page-row-1" },
    pdf: { const: "one_complete_physical_page" },
    csv: { const: "one_complete_data_row" },
    overlap: { const: 0 },
    truncation: { const: false },
  }),
  documents: {
    type: "array",
    minItems: 1,
    maxItems: 1_000,
    items: objectSchema(
      {
        pack_id: id,
        document_id: id,
        document_version: version,
        path: {
          type: "string",
          pattern: "^corpus/[a-z0-9-]+/[a-z0-9-]+\\.(pdf|csv)$",
          maxLength: 400,
        },
        media_type: { enum: ["application/pdf", "text/csv"] },
        sha256: hash,
        status: { enum: ["extracted", "failed"] },
        error: {
          anyOf: [
            { type: "null" },
            { type: "string", minLength: 1, maxLength: 200 },
          ],
        },
        pages: { type: "integer", minimum: 0, maximum: 10_000 },
        rows: { type: "integer", minimum: 0, maximum: 10_000 },
        actual_sha256: hash,
      },
      ["actual_sha256"],
    ),
  },
  passages: { type: "array", maxItems: 10_000, items: passageSchema },
  records: { type: "array", maxItems: 10_000, items: recordSchema },
  status: { enum: ["extracted", "partial_failure"] },
});
const ajv = new Ajv2020({
  strict: true,
  allErrors: false,
  coerceTypes: false,
  removeAdditional: false,
  useDefaults: false,
});
const validIndex = ajv.compile(indexSchema);
const validCitation = ajv.compile(
  objectSchema({
    passage_id: { type: "string", pattern: "^passage-[a-f0-9]{64}$" },
    locator: locatorSchema,
  }),
);
function fail(code: string): never {
  throw new Error(`Document evidence: ${code}`);
}

// Mirrors scripts/corpus/extract.py: sorted compact JSON, UTF-8, no NaN.
// The extractor normalizes integral numeric cells to integers. Python switches
// nonintegral values below 1e-4 to scientific notation with a two-digit exponent.
export function documentCanonicalJson(value: unknown): string {
  if (value === null || typeof value === "boolean")
    return JSON.stringify(value);
  if (typeof value === "string") {
    if (!value.isWellFormed()) fail("invalid_unicode");
    return JSON.stringify(value);
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER)
      fail("invalid_number");
    if (value !== 0 && Math.abs(value) < 0.0001) {
      const [mantissa, exponent] = value.toExponential().split("e");
      const power = Number(exponent);
      return `${mantissa}e${power < 0 ? "-" : "+"}${Math.abs(power).toString().padStart(2, "0")}`;
    }
    return JSON.stringify(value);
  }
  if (Array.isArray(value))
    return `[${value.map(documentCanonicalJson).join(",")}]`;
  if (
    value &&
    typeof value === "object" &&
    Object.getPrototypeOf(value) === Object.prototype
  ) {
    return `{${Object.keys(value)
      .sort()
      .map(
        (key) =>
          `${documentCanonicalJson(key)}:${documentCanonicalJson((value as Record<string, unknown>)[key])}`,
      )
      .join(",")}}`;
  }
  return fail("non_json_value");
}
export const documentDigest = (value: unknown) =>
  createHash("sha256").update(documentCanonicalJson(value)).digest("hex");
const freeze = <T>(value: T): T => {
  if (value && typeof value === "object") {
    for (const item of Object.values(value)) freeze(item);
    Object.freeze(value);
  }
  return value;
};

export type DocumentIndexApproval = {
  indexDigest: string;
  corpusVersion: string;
  allowedPackIds: readonly string[];
};
type ExtractedDocument = {
  pack_id: string;
  document_id: string;
  document_version: string;
  sha256: string;
  path: string;
  media_type: "application/pdf" | "text/csv";
  status: "extracted" | "failed";
  error: string | null;
  pages: number;
  rows: number;
  actual_sha256?: string;
};
export type RuntimeDocumentIndex = {
  corpus_version: string;
  index_digest: string;
  manifest_sha256: string;
  pack_ids: string[];
  passages: ExtractedPassage[];
  unavailable_documents: { pack_id: string; document_id: string }[];
};
type RawIndex = {
  corpus_version: string;
  index_digest: string;
  manifest_sha256: string;
  documents: ExtractedDocument[];
  passages: ExtractedPassage[];
  records: {
    pack_id: string;
    locator: DocumentLocator;
    data_row: number;
    metric_id: string;
    eligible: number;
    observed: number;
    successful: number;
    unresolved: number;
  }[];
  status: string;
};

export function validateDocumentIndex(
  value: unknown,
  approval: DocumentIndexApproval,
): RuntimeDocumentIndex {
  if (
    !new RegExp(HASH).test(approval.indexDigest) ||
    !approval.corpusVersion ||
    !approval.allowedPackIds.length ||
    approval.allowedPackIds.length > 100 ||
    approval.allowedPackIds.some((pack) => !new RegExp(ID).test(pack)) ||
    new Set(approval.allowedPackIds).size !== approval.allowedPackIds.length
  )
    fail("invalid_approval");
  if (!validIndex(value)) fail("invalid_index_schema");
  const raw = value as RawIndex;
  const { index_digest: indexDigest, ...content } = raw;
  if (
    raw.corpus_version !== approval.corpusVersion ||
    indexDigest !== approval.indexDigest ||
    documentDigest(content) !== indexDigest
  )
    fail("index_identity_mismatch");
  const documents = new Map<string, ExtractedDocument>();
  const paths = new Set<string>();
  for (const doc of raw.documents) {
    if (
      !approval.allowedPackIds.includes(doc.pack_id) ||
      !doc.document_id.startsWith(`${doc.pack_id}-`) ||
      !doc.path.startsWith(`corpus/${doc.pack_id}/`) ||
      documents.has(doc.document_id) ||
      paths.has(doc.path)
    )
      fail("document_scope_or_identity");
    if ((doc.media_type === "application/pdf") !== doc.path.endsWith(".pdf"))
      fail("document_media_mismatch");
    if (
      doc.status === "extracted" &&
      (doc.error !== null ||
        doc.actual_sha256 !== doc.sha256 ||
        (doc.media_type === "application/pdf"
          ? doc.pages < 1 || doc.rows !== 0
          : doc.rows < 1 || doc.pages !== 0))
    )
      fail("document_extraction_invalid");
    if (doc.status === "failed" && doc.error === null)
      fail("failed_document_without_error");
    documents.set(doc.document_id, doc);
    paths.add(doc.path);
  }
  const byId = new Map<string, ExtractedPassage>();
  const byLocation = new Map<string, ExtractedPassage>();
  for (const passage of raw.passages) {
    const doc = documents.get(passage.locator.document_id);
    if (
      !doc ||
      doc.status !== "extracted" ||
      doc.pack_id !== passage.pack_id ||
      passage.locator.document_sha256 !== doc.sha256 ||
      passage.locator.document_version !== doc.document_version
    )
      fail("passage_document_mismatch");
    const locator = passage.locator;
    if (
      (locator.kind === "pdf_page" &&
        (doc.media_type !== "application/pdf" ||
          locator.physical_page > doc.pages)) ||
      (locator.kind === "csv_row" &&
        (doc.media_type !== "text/csv" || locator.data_row > doc.rows))
    )
      fail("passage_locator_mismatch");
    if (
      passage.passage_id !==
        `passage-${documentDigest({ locator, text: passage.text })}` ||
      byId.has(passage.passage_id) ||
      !passage.text.trim()
    )
      fail("passage_identity_mismatch");
    const location = `${doc.document_id}:${locator.kind === "pdf_page" ? locator.physical_page : locator.data_row}`;
    if (byLocation.has(location)) fail("duplicate_passage_location");
    byId.set(passage.passage_id, passage);
    byLocation.set(location, passage);
  }
  for (const doc of documents.values()) {
    const supplied = raw.passages.filter(
      (p) => p.locator.document_id === doc.document_id,
    ).length;
    if (
      supplied !==
      (doc.status === "failed"
        ? 0
        : doc.media_type === "application/pdf"
          ? doc.pages
          : doc.rows)
    )
      fail("incomplete_document_passages");
  }
  const recordLocations = new Set<string>();
  for (const row of raw.records) {
    const locator = row.locator;
    const location = `${locator.document_id}:${row.data_row}`;
    const passage = byLocation.get(location);
    if (
      locator.kind !== "csv_row" ||
      !passage ||
      passage.pack_id !== row.pack_id ||
      row.data_row !== locator.data_row ||
      row.metric_id !== locator.metric_id ||
      documentCanonicalJson(passage.locator) !==
        documentCanonicalJson(locator) ||
      recordLocations.has(location) ||
      row.successful > row.observed ||
      row.observed > row.eligible ||
      row.unresolved !== row.eligible - row.observed
    )
      fail("invalid_record_binding");
    recordLocations.add(location);
  }
  if (
    recordLocations.size !==
    raw.passages.filter((p) => p.locator.kind === "csv_row").length
  )
    fail("incomplete_csv_records");
  if (
    (raw.status === "extracted") !==
    raw.documents.every((doc) => doc.status === "extracted")
  )
    fail("index_status_mismatch");
  return freeze({
    corpus_version: raw.corpus_version,
    index_digest: indexDigest,
    manifest_sha256: raw.manifest_sha256,
    pack_ids: [...new Set(raw.documents.map((doc) => doc.pack_id))].sort(),
    passages: structuredClone(raw.passages),
    unavailable_documents: raw.documents
      .filter((doc) => doc.status === "failed")
      .map((doc) => ({ pack_id: doc.pack_id, document_id: doc.document_id })),
  });
}

export function createDocumentIndexLoader(
  config: DocumentIndexApproval & {
    repositoryRoot: string;
    extractionDirectory: string;
  },
) {
  // This configuration is supplied by the server allowlist, never a request.
  const pinned = structuredClone(config);
  if (!/^native-corpus-1-[a-f0-9]{32}$/.test(pinned.extractionDirectory))
    fail("unapproved_extraction_directory");
  return async (): Promise<RuntimeDocumentIndex> => {
    const root = await realpath(
      /* turbopackIgnore: true */ pinned.repositoryRoot,
    );
    const segments = [
      "fixtures",
      "document-corpus",
      "extracted",
      pinned.extractionDirectory,
      "index.json",
    ];
    let path = root;
    for (const segment of segments) {
      path = join(/* turbopackIgnore: true */ path, segment);
      const stat = await lstat(/* turbopackIgnore: true */ path);
      if (stat.isSymbolicLink()) fail("index_symlink");
    }
    const actual = await realpath(/* turbopackIgnore: true */ path);
    if (
      relative(resolve(root, "fixtures/document-corpus/extracted"), actual) !==
      `${pinned.extractionDirectory}/index.json`
    )
      fail("index_path_escape");
    const stat = await lstat(/* turbopackIgnore: true */ actual);
    if (!stat.isFile() || stat.size > 8_000_000) fail("index_file_size");
    const bytes = await readFile(/* turbopackIgnore: true */ actual, "utf8");
    if (Buffer.byteLength(bytes) > 8_000_000) fail("index_file_size");
    return validateDocumentIndex(JSON.parse(bytes), pinned);
  };
}

export type DocumentSelection = {
  packId: string;
  query: string;
  mode: "full_documents" | "retrieved_documents";
  topK?: number;
  excludePassageIds?: string[];
};
// Historical recordings retain v1; new selections identify their changed
// retrieval policy without rewriting prior contexts or provider observations.
export const DOCUMENT_RETRIEVAL_VERSION = "lexical-tfidf-source-coverage-2" as const;
export type DocumentContext = {
  mode: DocumentSelection["mode"];
  corpus_version: string;
  index_digest: string;
  pack_id: string;
  query: string;
  retrieval_config: {
    version: "lexical-tfidf-1" | typeof DOCUMENT_RETRIEVAL_VERSION;
    top_k: number;
    excluded_passage_ids: string[];
    max_context_bytes: number;
  };
  ranked_passages: { passage_id: string; score: number }[];
  passage_ids: string[];
  passages: ExtractedPassage[];
  unavailable_document_ids: string[];
  status: "supplied" | "no_matching_evidence";
  context_digest: string;
};
const stopwords = new Set(
  "a an and are as at be by for from how in is it of on or that the this to was were what which with".split(
    " ",
  ),
);
const tokens = (text: string) =>
  (
    text
      .normalize("NFKC")
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? []
  ).filter((token) => !stopwords.has(token));

export function selectDocumentContext(
  index: RuntimeDocumentIndex,
  selection: DocumentSelection,
): DocumentContext {
  const topK = selection.topK ?? 8;
  if (
    !["full_documents", "retrieved_documents"].includes(selection.mode) ||
    !index.pack_ids.includes(selection.packId) ||
    typeof selection.query !== "string" ||
    !selection.query.trim() ||
    selection.query.length > 2_000 ||
    !Number.isInteger(topK) ||
    topK < 1 ||
    topK > 32
  )
    fail("invalid_selection");
  const scoped = index.passages.filter(
    (passage) => passage.pack_id === selection.packId,
  );
  const excluded = [...(selection.excludePassageIds ?? [])].sort();
  if (
    excluded.length > 100 ||
    new Set(excluded).size !== excluded.length ||
    excluded.some((id) => !scoped.some((p) => p.passage_id === id))
  )
    fail("invalid_passage_exclusion");
  const eligible = scoped.filter((p) => !excluded.includes(p.passage_id));
  const terms = [...new Set(tokens(selection.query))];
  if (terms.length > 64) fail("query_too_many_terms");
  const frequencies = eligible.map((passage) => {
    const counts = new Map<string, number>();
    for (const term of tokens(passage.text))
      if (terms.includes(term)) counts.set(term, (counts.get(term) ?? 0) + 1);
    return counts;
  });
  const documentFrequency = new Map(
    terms.map((term) => [
      term,
      frequencies.filter((counts) => counts.has(term)).length,
    ]),
  );
  const ranked = eligible
    .map((passage, index) => ({
      passage_id: passage.passage_id,
      score: terms.reduce((sum, term) => {
        const frequency = frequencies[index].get(term) ?? 0;
        return (
          sum +
          (frequency
            ? (1 + Math.log(frequency)) *
              Math.log(1 + eligible.length / (documentFrequency.get(term) ?? 1))
            : 0)
        );
      }, 0),
    }))
    .sort(
      (a, b) => b.score - a.score || (a.passage_id < b.passage_id ? -1 : 1),
    );
  let ids: string[];
  if (selection.mode === "full_documents") {
    ids = eligible.map((p) => p.passage_id).sort();
  } else {
    const positive = ranked.filter((p) => p.score > 0);
    const sourceByPassage = new Map(
      eligible.map((p) => [p.passage_id, p.locator.document_id]),
    );
    const selected = new Set<string>();
    const coveredSources = new Set<string>();
    // Cover positively matching sources before spending remaining slots on
    // additional passages from one source. Coverage is not semantic support.
    for (const candidate of positive) {
      if (selected.size === topK) break;
      const source = sourceByPassage.get(candidate.passage_id)!;
      if (coveredSources.has(source)) continue;
      coveredSources.add(source);
      selected.add(candidate.passage_id);
    }
    for (const candidate of positive) {
      if (selected.size === topK) break;
      selected.add(candidate.passage_id);
    }
    // Keep the existing global score/tie-break order in the supplied context.
    ids = positive
      .filter((p) => selected.has(p.passage_id))
      .map((p) => p.passage_id);
  }
  const passages = ids.map((id) =>
    structuredClone(eligible.find((p) => p.passage_id === id)!),
  );
  const context = {
    mode: selection.mode,
    corpus_version: index.corpus_version,
    index_digest: index.index_digest,
    pack_id: selection.packId,
    query: selection.query,
    retrieval_config: {
      version: DOCUMENT_RETRIEVAL_VERSION,
      top_k: topK,
      excluded_passage_ids: excluded,
      max_context_bytes: 128_000,
    },
    ranked_passages: ranked,
    passage_ids: ids,
    passages,
    unavailable_document_ids: index.unavailable_documents
      .filter((doc) => doc.pack_id === selection.packId)
      .map((doc) => doc.document_id)
      .sort(),
    status: passages.length
      ? ("supplied" as const)
      : ("no_matching_evidence" as const),
  };
  // No silent text truncation or implicit addition of zero-score evidence.
  if (
    Buffer.byteLength(JSON.stringify(passages)) >
    context.retrieval_config.max_context_bytes
  )
    fail("context_too_large");
  return freeze({ ...context, context_digest: documentDigest(context) });
}

export function validateDocumentCitation(
  context: DocumentContext,
  citation: unknown,
):
  | { valid: true; passage: ExtractedPassage }
  | {
      valid: false;
      reason: "invalid_citation" | "not_supplied" | "locator_mismatch";
    } {
  if (!validCitation(citation))
    return { valid: false, reason: "invalid_citation" };
  const input = citation as { passage_id: string; locator: DocumentLocator };
  const passage = context.passages.find(
    (item) => item.passage_id === input.passage_id,
  );
  if (!passage || !context.passage_ids.includes(input.passage_id))
    return { valid: false, reason: "not_supplied" };
  if (
    documentCanonicalJson(input.locator) !==
    documentCanonicalJson(passage.locator)
  )
    return { valid: false, reason: "locator_mismatch" };
  return { valid: true, passage };
}
