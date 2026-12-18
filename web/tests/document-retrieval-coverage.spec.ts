import { expect, test } from "@playwright/test";
import type {
  DocumentLocator,
  ExtractedPassage,
} from "../lib/domain/evidence-context";
import {
  DOCUMENT_RETRIEVAL_VERSION,
  documentDigest,
  selectDocumentContext,
  validateDocumentCitation,
  type DocumentContext,
  type RuntimeDocumentIndex,
} from "../lib/server/document-retrieval";
import { documentProviderContext } from "../lib/server/document-context";

// Public, independently authored software fixtures. No evaluation corpus,
// expected answer, model transport or private source is used by these tests.
const pack = "controlled-coverage";
const query = "quality outcomes work scope cost";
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
function passage(
  document: string,
  text: string,
  location = 1,
  kind: "pdf_page" | "csv_row" = "pdf_page",
  packId = pack,
): ExtractedPassage {
  const locator: DocumentLocator = {
    document_id: `${packId}-${document}`,
    document_version: "1.0",
    document_sha256: "a".repeat(64),
    ...(kind === "pdf_page"
      ? { kind, physical_page: location }
      : { kind, data_row: location, metric_id: `metric-${location}`, columns }),
  };
  return {
    passage_id: `passage-${documentDigest({ locator, text })}`,
    pack_id: packId,
    locator,
    text,
  };
}
function index(passages: ExtractedPassage[]): RuntimeDocumentIndex {
  return {
    corpus_version: "controlled-coverage-1",
    index_digest: documentDigest(passages),
    manifest_sha256: "b".repeat(64),
    pack_ids: [...new Set(passages.map((p) => p.pack_id))],
    passages,
    unavailable_documents: [],
  };
}
function repeated(label: string, copies: number) {
  return `${label}: ${"quality outcomes work scope ".repeat(copies)}`;
}
function crowded() {
  const rows = [1, 2, 3, 4].map((row) =>
    passage("metrics", repeated(`CONTROLLED_ROW_${row}`, 8), row, "csv_row"),
  );
  const costs = passage(
    "worksheet",
    "CONTROLLED_COST_PAGE: cost assumption is hypothetical, with implementation effort still unknown.",
  );
  const passages = [
    passage("outcomes", repeated("CONTROLLED_OUTCOME_TABLE", 25)),
    passage("outcomes", repeated("CONTROLLED_WORK_TABLE", 24), 2),
    passage("proposal", repeated("CONTROLLED_REQUEST", 18)),
    passage("protocol", repeated("CONTROLLED_DEFINITIONS", 15)),
    ...rows,
    costs,
  ];
  return { index: index(passages), costs, rows };
}
const selected = (
  input: RuntimeDocumentIndex,
  topK = 8,
  question = query,
  excluded: string[] = [],
) =>
  selectDocumentContext(input, {
    packId: pack,
    mode: "retrieved_documents",
    query: question,
    topK,
    excludePassageIds: excluded,
  });
const documents = (passages: ExtractedPassage[]) =>
  [...new Set(passages.map((p) => p.locator.document_id))].sort();

test("redundant rows cannot crowd out a lower-ranked matching source within the same eight-passage budget", () => {
  const fixture = crowded();
  const context = selected(fixture.index);
  expect(context.ranked_passages.at(-1)?.passage_id).toBe(
    fixture.costs.passage_id,
  );
  expect(context.ranked_passages.at(-1)?.score).toBeGreaterThan(0);
  expect(context.passages).toHaveLength(8);
  expect(context.passage_ids).toContain(fixture.costs.passage_id);
  expect(documents(context.passages)).toEqual(
    documents(fixture.index.passages),
  );
  expect(
    context.passages.filter((p) => p.locator.kind === "csv_row"),
  ).toHaveLength(3);
  expect(
    context.passages.filter(
      (p) => p.locator.document_id === `${pack}-outcomes`,
    ),
  ).toHaveLength(2);
  expect(
    Buffer.byteLength(JSON.stringify(context.passages)),
  ).toBeLessThanOrEqual(128_000);
});

test("every positively matching source is represented when its count fits the budget, then capacity is filled in rank order", () => {
  const fixture = crowded();
  const sourceCount = documents(fixture.index.passages).length;
  for (const topK of [sourceCount, sourceCount + 1, 8]) {
    const context = selected(fixture.index, topK);
    expect(context.passages).toHaveLength(topK);
    expect(documents(context.passages)).toEqual(
      documents(fixture.index.passages),
    );
    expect(context.passage_ids).toEqual(
      context.ranked_passages
        .filter((p) => context.passage_ids.includes(p.passage_id))
        .map((p) => p.passage_id),
    );
    // The first result is the best outcome page, including at the exact
    // source-count budget; extra slots can then retain the next best page.
    expect(context.passage_ids[0]).toBe(context.ranked_passages[0].passage_id);
    if (topK > sourceCount) {
      expect(context.passage_ids).toContain(
        context.ranked_passages[1].passage_id,
      );
    }
  }
});

test("equal-score selection is deterministic under index permutations", () => {
  const passages = [
    passage("rows", "quality", 1, "csv_row"),
    passage("rows", "quality", 2, "csv_row"),
    passage("rows", "quality", 3, "csv_row"),
    passage("report-a", "quality"),
    passage("report-b", "quality"),
  ];
  const baseline = selected(index(passages), 3, "quality");
  expect(new Set(baseline.ranked_passages.map((p) => p.score)).size).toBe(1);
  expect(baseline.ranked_passages.map((p) => p.passage_id)).toEqual(
    passages.map((p) => p.passage_id).sort(),
  );
  const firstRow = passages
    .filter((p) => p.locator.document_id === `${pack}-rows`)
    .map((p) => p.passage_id)
    .sort()[0];
  expect(baseline.passage_ids).toContain(firstRow);
  expect(documents(baseline.passages)).toEqual(documents(passages));
  for (const permutation of [
    [...passages].reverse(),
    [...passages.slice(2), ...passages.slice(0, 2)],
  ]) {
    const context = selected(index(permutation), 3, "quality");
    expect(context.ranked_passages).toEqual(baseline.ranked_passages);
    expect(context.passage_ids).toEqual(baseline.passage_ids);
    expect(context.passages).toEqual(baseline.passages);
  }
});

test("narrow or unmatched queries never force unrelated documents into context", () => {
  const fixture = crowded();
  const context = selected(fixture.index, 8, "cost");
  expect(context.passage_ids).toEqual([fixture.costs.passage_id]);
  expect(context.status).toBe("supplied");
  const noMatch = selected(fixture.index, 8, "unmatchedterm");
  expect(noMatch.passages).toEqual([]);
  expect(noMatch.passage_ids).toEqual([]);
  expect(noMatch.status).toBe("no_matching_evidence");
});

test("more matching sources than slots selects the highest-ranked representatives without exceeding the bound", () => {
  const bestRow = passage("rows", "quality ".repeat(100), 1, "csv_row");
  const secondRow = passage("rows", "quality ".repeat(99), 2, "csv_row");
  const bestOtherSource = passage("report-a", "quality ".repeat(10));
  const input = index([
    bestRow,
    secondRow,
    bestOtherSource,
    passage("report-b", "quality ".repeat(5)),
    passage("report-c", "quality"),
  ]);
  const context = selected(input, 2, "quality");
  expect(context.passage_ids).toEqual([
    bestRow.passage_id,
    bestOtherSource.passage_id,
  ]);
  expect(context.passages).toHaveLength(2);
  expect(documents(context.passages)).toHaveLength(2);
  expect(context.retrieval_config.top_k).toBe(2);
});

test("coverage respects pack and exclusion boundaries while preserving selected source identities and text", () => {
  const fixture = crowded();
  const outside = passage(
    "outside",
    "cost ".repeat(100),
    1,
    "pdf_page",
    "other-controlled-pack",
  );
  const input = index([...fixture.index.passages, outside]);
  const before = structuredClone(input);
  const context = selected(input, 8, query, [fixture.rows[0].passage_id]);
  expect(context.passage_ids).not.toContain(fixture.rows[0].passage_id);
  expect(context.ranked_passages.map((p) => p.passage_id)).not.toContain(
    outside.passage_id,
  );
  expect(context.passages).toHaveLength(8);
  expect(context.passage_ids).toContain(fixture.costs.passage_id);
  const projection = documentProviderContext(context);
  for (const [position, source] of context.passages.entries()) {
    expect(source).toEqual(
      before.passages.find((p) => p.passage_id === source.passage_id),
    );
    expect(source.pack_id).toBe(pack);
    expect(Object.isFrozen(source)).toBe(true);
    expect(Object.isFrozen(source.locator)).toBe(true);
    expect(projection.supplied_passages[position]).toEqual({
      passage_id: source.passage_id,
      citation: {
        source_id: source.locator.document_id,
        span_id: source.passage_id,
      },
      locator: source.locator,
      text: source.text,
    });
    expect(
      validateDocumentCitation(context, {
        passage_id: source.passage_id,
        locator: source.locator,
      }).valid,
    ).toBe(true);
  }
  expect(input).toEqual(before);
  expect(
    selected(input, 8, "cost", [fixture.costs.passage_id]).passages,
  ).toEqual([]);
});

test("full documents remain complete and historical v1 contexts still project without rewritten identity", () => {
  const fixture = crowded();
  const full = selectDocumentContext(fixture.index, {
    packId: pack,
    mode: "full_documents",
    query,
    topK: 1,
  });
  expect(full.passages).toEqual(
    [...fixture.index.passages].sort((a, b) =>
      a.passage_id.localeCompare(b.passage_id),
    ),
  );
  expect(full.passages).toHaveLength(9);
  expect(full.retrieval_config.version).toBe(DOCUMENT_RETRIEVAL_VERSION);
  expect(selected(fixture.index).retrieval_config.version).toBe(
    DOCUMENT_RETRIEVAL_VERSION,
  );

  // Controlled historical-format fixture, not a relabeled provider observation.
  const { context_digest: currentDigest, ...legacyBody } =
    structuredClone(full);
  expect(currentDigest).toBe(documentDigest(legacyBody));
  legacyBody.retrieval_config.version = "lexical-tfidf-1";
  const historical: DocumentContext = {
    ...legacyBody,
    context_digest: documentDigest(legacyBody),
  };
  const before = JSON.stringify(historical);
  const projection = documentProviderContext(historical);
  expect(projection.evidence_identity.context_digest).toBe(
    historical.context_digest,
  );
  expect(projection.supplied_passages.map((p) => p.passage_id)).toEqual(
    full.passage_ids,
  );
  expect(JSON.stringify(historical)).toBe(before);
});

test("source coverage does not relax the byte cap or silently truncate a selected passage", () => {
  const input = index([
    passage("small", "quality quality"),
    passage("large", `quality ${"x".repeat(128_000)}`),
  ]);
  expect(() => selected(input, 2, "quality")).toThrow("context_too_large");
});
