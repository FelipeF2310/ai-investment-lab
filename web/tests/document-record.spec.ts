import { expect, test as base, type Page, type Route } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { loadApprovedPacket } from "../lib/server/approved-packet";
import type { Review } from "../lib/domain";
import type { DocumentRecordedReview } from "../lib/domain/document-review";
import type { ExtractedPassage } from "../lib/domain/evidence-context";

// Independent public software fixtures, not private corpus text, evaluator
// answers or evidence of model quality. All API responses below are controlled.
const hash = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
function controlledRecord(
  caseId: string,
  suffix = "current",
): DocumentRecordedReview {
  const packId = `controlled-${caseId}`;
  const passages: ExtractedPassage[] = [
    {
      pack_id: packId,
      passage_id: `passage-${hash([caseId, "pdf"])}`,
      locator: {
        document_id: "controlled-outcomes",
        document_version: "test-1",
        document_sha256: hash("controlled-pdf"),
        kind: "pdf_page",
        physical_page: 2,
      },
      text: "Controlled supplied passage. Observed quality and complete outcome coverage are distinct; no semantic conclusion is asserted by this test.",
    },
    {
      pack_id: packId,
      passage_id: `passage-${hash([caseId, "csv"])}`,
      locator: {
        document_id: "controlled-work",
        document_version: "test-1",
        document_sha256: hash("controlled-csv"),
        kind: "csv_row",
        data_row: 4,
        metric_id: "controlled-metric",
        columns: ["review_minutes", "fallback_minutes"],
      },
      text: "Controlled CSV row. review_minutes=Unknown; fallback_minutes=Unknown. Unknown is not zero.",
    },
  ];
  const binding = {
    case_id: caseId,
    case_digest: loadApprovedPacket(caseId, "1.0")!.evidenceDigest,
    pack_id: packId,
    corpus_version: "controlled-corpus-1",
    index_digest: hash("controlled-index"),
    context_digest: hash(passages),
    prompt_version: "controlled-document-prompt",
    configuration_digest: hash("controlled-configuration"),
  };
  const runId = `controlled-document-${caseId}-${suffix}`;
  const review: Review = {
    schema_version: "1.0",
    packet_id: packId,
    packet_version: binding.corpus_version,
    findings: ["quality", "human-work", "economics", "scope"].map(
      (claim_id, i) => ({
        id: `controlled-finding-${i}`,
        claim_id,
        status: "incomplete",
        materiality: "material",
        explanation: `Controlled ${claim_id} finding; this is software-test content.`,
        supports: [
          {
            source_id: passages[i % 2].locator.document_id,
            span_id: passages[i % 2].passage_id,
          },
        ],
        contradicts: [],
        missing_evidence: ["Unknown staff work remains unresolved."],
      }),
    ),
    proposed_action: "test_more",
    action_rationale: `Controlled rationale ${suffix}. Inspect the limited supplied evidence before making a human decision.`,
    next_evidence: {
      uncertainty: "Unknown effort and missing support.",
      evidence_needed: "Complete comparable observations.",
      decision_change_condition:
        "A human reviewer confirms the needed evidence.",
      owner_role: "Test owner",
    },
    unresolved_questions: ["What is not represented in the supplied passages?"],
    provenance: {
      mode: "live_model",
      model_id: "controlled-test-model",
      prompt_version: binding.prompt_version,
      run_id: runId,
    },
  };
  const checks = {
    schema: "valid" as const,
    references: "resolved" as const,
    policy: "not_checked" as const,
    semantic_support: "not_evaluated" as const,
    errors: [],
  };
  const requestId = `controlled-request-${caseId}-${suffix}`;
  const run = {
    schema_version: "1.0" as const,
    run_id: runId,
    request_id: requestId,
    binding,
    provider: "openai" as const,
    requested_model: review.provenance.model_id!,
    started_at: "2026-12-02T12:00:00.000Z",
    ended_at: "2026-12-02T12:00:00.100Z",
    elapsed_ms: 100,
    max_calls: 2 as const,
    max_output_tokens: 4000,
    timeout_ms: 30000,
    status: "ready" as const,
    attempts: [
      {
        kind: "initial" as const,
        raw_output: JSON.stringify(review),
        review,
        checks,
        provider_response_id: "controlled-response",
        model_id: review.provenance.model_id,
        usage: { input_tokens: 20, output_tokens: 30, total_tokens: 50 },
        elapsed_ms: 100,
        error_code: null,
      },
    ],
  };
  return {
    record_version: "document-record-1",
    recording_digest: hash([runId, binding]),
    execution_mode: "controlled",
    recorded_at: run.ended_at,
    source: { head: "c".repeat(40), dirty: false, patch_sha256: hash("") },
    binding,
    result: {
      request_id: requestId,
      binding,
      status: "ready",
      review,
      checks,
      run,
      error: null,
      content_digest: hash({ review, run }),
      limits:
        "Schema validity and supplied-reference resolution only; policy, semantic support and human approval are not established.",
    },
    evidence: {
      mode: "retrieved_documents",
      query: "Controlled question about scope, quality and unknown work.",
      corpus_version: binding.corpus_version,
      index_digest: binding.index_digest,
      context_digest: binding.context_digest,
      pack_id: packId,
      passage_ids: passages.map((entry) => entry.passage_id),
      passages,
      retrieval_config: { version: "controlled-test", top_k: 2 },
    },
    semantic_review: "not_evaluated",
    human_approval: null,
  };
}

const test = base.extend<{ generationRequests: string[] }>({
  generationRequests: [
    async ({ page }, use) => {
      const requests: string[] = [];
      await page.route("**/api/review", async (route) => {
        requests.push(route.request().method());
        await route.abort();
      });
      await use(requests);
      expect(
        requests,
        "Recorded inspection must never dispatch generation",
      ).toEqual([]);
    },
    { auto: true },
  ],
});
const region = (page: Page) =>
  page.getByRole("region", {
    name: "Inspect a recorded document review",
    exact: true,
  });
const view = (page: Page, name: string) =>
  page
    .getByRole("navigation", { name: "Review views" })
    .getByRole("button", { name, exact: true })
    .click();
const inspect = (page: Page) =>
  region(page)
    .getByRole("button", {
      name: "Inspect recorded document review",
      exact: true,
    })
    .click();
async function fulfill(route: Route, record: DocumentRecordedReview) {
  expect(route.request().method()).toBe("GET");
  expect(route.request().postData()).toBeNull();
  await route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify(record),
  });
}

test("recorded review is explicitly loaded, separately checked, source-inspectable and exported with its original identities", async ({
  page,
}, testInfo) => {
  const record = controlledRecord("quality-regression");
  let calls = 0;
  await page.route("**/api/document-recording?**", async (route) => {
    calls++;
    expect(new URL(route.request().url()).searchParams.get("case_id")).toBe(
      "quality-regression",
    );
    await fulfill(route, record);
  });
  await page.goto("/");
  expect(calls).toBe(0);
  await view(page, "Evidence");
  await expect(region(page)).toBeVisible();
  expect(calls).toBe(0);
  await inspect(page);
  const panel = region(page);
  await expect(
    panel.getByText("Controlled test response — not model evidence", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(panel).toContainText("Not checked");
  await expect(panel).toContainText("Not evaluated");
  await expect(panel).toContainText("This proposal has not been adopted");
  await expect(panel).toContainText(record.result.review!.action_rationale);
  for (const [index, dimension] of [
    "Observed quality and coverage",
    "Total human work",
  ].entries()) {
    const finding = panel
      .locator("details.finding")
      .filter({ hasText: dimension });
    await finding.locator("summary").click();
    await expect(finding).toContainText(
      "Unknown staff work remains unresolved.",
    );
    const passage = record.evidence.passages[index];
    const source = finding.getByRole("button", {
      name: `View source ${passage.locator.document_id} / ${passage.passage_id}`,
      exact: true,
    });
    await source.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", {
      name: passage.locator.document_id,
      exact: true,
    });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(passage.text);
    await expect(dialog).toContainText(passage.locator.document_version);
    await expect(dialog).toContainText(passage.locator.document_sha256);
    await expect(dialog).toContainText(passage.passage_id);
    await expect(dialog).toContainText(
      index === 0
        ? "PDF physical page 2"
        : "CSV data row 4 · metric controlled-metric",
    );
    await expect(dialog.getByRole("heading", { level: 2 })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(
      dialog.getByRole("button", {
        name: "Close document source",
        exact: true,
      }),
    ).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).not.toBeVisible();
    await expect(source).toBeFocused();
  }
  await view(page, "Overview");
  await view(page, "Value scenario");
  await page.getByLabel("Useful realization (%)", { exact: true }).fill("50");
  await view(page, "Evidence");
  await expect(panel).toContainText(
    "Controlled test response — not model evidence",
  );
  expect(calls).toBe(1);
  await panel
    .getByText("Recorded inputs and identity", { exact: true })
    .click();
  await expect(panel).toContainText(record.evidence.query);
  await expect(panel).toContainText(record.evidence.retrieval_config.version);
  await expect(panel).toContainText(record.binding.context_digest);
  const downloadPromise = page.waitForEvent("download");
  await panel
    .getByRole("button", { name: "Export document-review JSON", exact: true })
    .click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(
    /^document-review-quality-regression-/,
  );
  const exported = JSON.parse(await readFile((await download.path())!, "utf8"));
  expect(exported).toEqual(record);
  expect(exported.result.run.run_id).toBe(
    exported.result.review.provenance.run_id,
  );
  expect(exported.binding.case_digest).toBe(
    loadApprovedPacket("quality-regression", "1.0")!.evidenceDigest,
  );
  expect(exported.human_approval).toBeNull();
  expect(exported.human_decision).toBeUndefined();
  await view(page, "Decision brief");
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue("");
  await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
  await view(page, "Evidence");
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath("recorded-document-narrow.png"),
    fullPage: true,
  });
});

test("failure, unavailable and mismatched records can retry without substituting the authored assessment", async ({
  page,
}) => {
  const record = controlledRecord("missing-evidence");
  const wrong = structuredClone(record);
  wrong.binding.case_digest = hash("different-evidence");
  let calls = 0;
  await page.route("**/api/document-recording?**", async (route) => {
    calls++;
    if (calls === 1) await route.fulfill({ status: 503, body: "Unavailable" });
    else if (calls === 2)
      await route.fulfill({ status: 404, body: "No record" });
    else if (calls === 4)
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ...record,
          result: { ...record.result, review: {} },
        }),
      });
    else await fulfill(route, calls === 3 ? wrong : record);
  });
  await page.goto("/?packet=missing-evidence");
  await view(page, "Evidence");
  await inspect(page);
  await expect(region(page).getByRole("alert")).toContainText(
    "could not be loaded or did not match",
  );
  await region(page)
    .getByRole("button", {
      name: "Retry recorded document review",
      exact: true,
    })
    .click();
  await expect(region(page)).toContainText(
    "No recorded document review is available",
  );
  await region(page)
    .getByRole("button", {
      name: "Retry recorded document review",
      exact: true,
    })
    .click();
  await expect(region(page).getByRole("alert")).toBeVisible();
  await expect(
    region(page).getByRole("button", {
      name: "Export document-review JSON",
      exact: true,
    }),
  ).toHaveCount(0);
  await region(page)
    .getByRole("button", {
      name: "Retry recorded document review",
      exact: true,
    })
    .click();
  await expect(region(page).getByRole("alert")).toBeVisible();
  await region(page)
    .getByRole("button", {
      name: "Retry recorded document review",
      exact: true,
    })
    .click();
  await expect(region(page)).toContainText(
    "Controlled test response — not model evidence",
  );
  await view(page, "Decision brief");
  await expect(page.getByRole("radio", { name: /^Expand/ })).toBeDisabled();
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue("");
  expect(calls).toBe(5);
});

test("delayed case and view responses cannot replace current records or unsaved scenario and decision work", async ({
  page,
}) => {
  let release!: () => void;
  let pending!: () => void;
  const started = new Promise<void>((resolve) => {
    pending = resolve;
  });
  const delayed = new Promise<void>((resolve) => {
    release = resolve;
  });
  let calls = 0;
  await page.route("**/api/document-recording?**", async (route) => {
    const id = new URL(route.request().url()).searchParams.get("case_id")!;
    calls++;
    if (calls === 1) {
      pending();
      await delayed;
      await fulfill(route, controlledRecord(id, "obsolete"));
    } else await fulfill(route, controlledRecord(id));
  });
  await page.goto("/");
  await view(page, "Value scenario");
  await page.getByLabel("Useful realization (%)", { exact: true }).fill("50");
  await view(page, "Decision brief");
  await page
    .getByLabel("Rationale", { exact: true })
    .fill("Keep my human draft during document inspection.");
  await view(page, "Evidence");
  await inspect(page);
  await started;
  await expect(region(page)).toContainText("Loading the local record");
  await page
    .getByLabel("Example case", { exact: true })
    .selectOption("supported-pilot");
  await view(page, "Evidence");
  await inspect(page);
  await expect(region(page)).toContainText(
    "controlled-document-supported-pilot-current",
  );
  release();
  await expect(region(page)).not.toContainText("obsolete");
  await page
    .getByLabel("Example case", { exact: true })
    .selectOption("quality-regression");
  await view(page, "Decision brief");
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue(
    "Keep my human draft during document inspection.",
  );
  await view(page, "Value scenario");
  await expect(
    page.getByLabel("Useful realization (%)", { exact: true }),
  ).toHaveValue("50");
  await view(page, "Evidence");
  await expect(region(page)).not.toContainText("obsolete");
  await expect(
    region(page).getByRole("button", {
      name: "Inspect recorded document review",
      exact: true,
    }),
  ).toBeVisible();
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
  expect(calls).toBe(2);
});

test("leaving Evidence aborts a pending inspection and requires another explicit request on return", async ({
  page,
}) => {
  let release!: () => void;
  let pending!: () => void;
  const started = new Promise<void>((resolve) => {
    pending = resolve;
  });
  const delayed = new Promise<void>((resolve) => {
    release = resolve;
  });
  let calls = 0;
  await page.route("**/api/document-recording?**", async (route) => {
    calls++;
    if (calls === 1) {
      pending();
      await delayed;
    }
    await fulfill(
      route,
      controlledRecord(
        "quality-regression",
        calls === 1 ? "obsolete-view" : "current",
      ),
    );
  });
  await page.goto("/");
  await view(page, "Evidence");
  await inspect(page);
  await started;
  await view(page, "Overview");
  release();
  await view(page, "Evidence");
  await expect(
    region(page).getByRole("button", {
      name: "Inspect recorded document review",
      exact: true,
    }),
  ).toBeVisible();
  await expect(region(page)).not.toContainText("obsolete-view");
  await inspect(page);
  await expect(region(page)).toContainText(
    "controlled-document-quality-regression-current",
  );
  expect(calls).toBe(2);
});

test("a passage assigned both roles is inspectable once and exported in its original roles", async ({
  page,
}) => {
  const record = controlledRecord("quality-regression");
  const finding = record.result.review!.findings[0];
  finding.contradicts = [...finding.supports];
  record.result.run!.attempts[0].raw_output = JSON.stringify(
    record.result.review,
  );
  record.result.content_digest = hash({
    review: record.result.review,
    run: record.result.run,
  });
  await page.route("**/api/document-recording?**", (route) =>
    fulfill(route, record),
  );
  await page.goto("/");
  await view(page, "Evidence");
  await inspect(page);
  const row = region(page).locator("details.finding").first();
  await row.locator("summary").click();
  await expect(row).toContainText("Cited as both supporting and contrary");
  const link = row.getByRole("button", { name: /View source/ });
  await expect(link).toHaveCount(1);
  await expect(link).toContainText("PDF page 2");
  await link.click();
  await expect(page.getByRole("dialog")).toContainText(
    record.evidence.passages[0].text,
  );
  await page.getByRole("button", { name: "Close document source" }).click();
  const download = page.waitForEvent("download");
  await region(page)
    .getByRole("button", { name: "Export document-review JSON" })
    .click();
  expect(
    JSON.parse(await readFile(await (await download).path(), "utf8")),
  ).toEqual(record);
});
