import { test, expect } from "@playwright/test";
import { loadApprovedPacket } from "../lib/server/approved-packet";
import {
  localDocumentRequest,
  searchDocuments,
} from "../lib/server/document-search";
import { isSearchResult } from "../lib/domain/document-search";
import {
  documentDigest,
  type RuntimeDocumentIndex,
} from "../lib/server/document-retrieval";

const query = "workload";
const requestFor = (case_id: string) => ({
  case_id,
  case_digest: loadApprovedPacket(case_id, "1.0")!.evidenceDigest,
  query,
});
const ids = ["pilot-104", "pilot-207", "pilot-318", "pilot-429"];
const index: RuntimeDocumentIndex = {
  corpus_version: "controlled",
  index_digest: "a".repeat(64),
  manifest_sha256: "b".repeat(64),
  pack_ids: ids,
  unavailable_documents: [],
  passages: ids.map((pack_id, i) => {
    const locator = {
      document_id: "controlled",
      document_version: "1",
      document_sha256: "c".repeat(64),
      kind: "pdf_page" as const,
      physical_page: 1,
    };
    const text = "workload controlled " + i;
    return {
      text,
      locator,
      pack_id,
      passage_id: "passage-" + documentDigest({ locator, text }),
    };
  }),
};

test("the current packet selects only its corresponding development sources", async () => {
  for (const [i, id] of [
    "quality-regression",
    "supported-pilot",
    "missing-evidence",
  ].entries()) {
    const req = requestFor(id);
    const result = await searchDocuments(req, async () => index);
    expect(result?.passages).toEqual([index.passages[i]]);
    expect(isSearchResult(result, req)).toBe(true);
    expect(result).not.toHaveProperty("ranked_passages");
    expect(
      isSearchResult({ ...result, passages: [index.passages[3]] }, req),
    ).toBe(false);
  }
  expect(
    (
      await searchDocuments(
        { ...requestFor("supported-pilot"), query: "zzzz" },
        async () => index,
      )
    )?.passages,
  ).toEqual([]);
});

test("caller-selected packs, stale evidence and extra instructions are refused before reading the index", async () => {
  const req = requestFor("quality-regression");
  const forbidden = async () => {
    throw new Error("unexpected read");
  };
  for (const change of [
    { case_id: "pilot-429" },
    { case_digest: "0".repeat(64) },
    { case_id: "toString" },
    { query: " " },
    { query: "q".repeat(201) },
    { pack_id: ids[1] },
    { path: "../" },
    { policy: {} },
  ])
    expect(await searchDocuments({ ...req, ...change }, forbidden)).toBeNull();
});

test("a rewritten request URL cannot authorize a cross-origin private read", async ({
  request,
}) => {
  const check = (host: string, origin: string) =>
    localDocumentRequest(
      new Request("http://127.0.0.1:3105/", { headers: { host, origin } }),
    );
  expect(check("localhost:3105", "http://localhost:3105")).toBe(true);
  expect(check("example.org", "http://example.org")).toBe(false);
  expect(check("127.0.0.1:3105", "http://localhost:3105")).toBe(false);
  const response = await request.post("/api/document-search", {
    data: requestFor("quality-regression"),
    headers: { origin: "http://127.0.0.1:3105" },
  });
  expect(response.status()).toBe(404);
  expect(response.headers()["cache-control"]).toContain("no-store");
});
