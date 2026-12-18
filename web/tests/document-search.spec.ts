import { expect, test as base, type Page, type Route } from "@playwright/test";
import type {
  DocumentSearchRequest,
  DocumentSearchResult,
} from "../lib/domain/document-search";
import { casePack } from "../lib/domain/document-search";
import { digest, loadApprovedPacket } from "../lib/server/approved-packet";

// Controlled browser responses only. These are independent of the local corpus,
// recordings, evaluator answers and provider.
const endpoint = "**/api/document-search";
const test = base.extend<{ forbiddenRequests: string[] }>({
  forbiddenRequests: [
    async ({ page }, use) => {
      const requests: string[] = [];
      await page.route(
        /\/api\/(review|document-recording)\b|api\.openai\.com\//,
        async (route) => {
          requests.push(route.request().url());
          await route.abort();
        },
      );
      await use(requests);
      expect(
        requests,
        "Search must not initiate reviews or load recordings",
      ).toEqual([]);
    },
    { auto: true },
  ],
});

function controlled(
  caseId: string,
  query: string,
  version = "current",
): DocumentSearchResult {
  const pack = casePack(caseId)!;
  const passages: DocumentSearchResult["passages"] = [
    {
      pack_id: pack,
      passage_id: `passage-${digest([pack, version, "outcomes"])}`,
      locator: {
        document_id: "controlled-outcomes",
        document_version: version,
        document_sha256: digest([pack, version, "pdf"]),
        kind: "pdf_page",
        physical_page: 2,
      },
      text: `Controlled ${version} outcomes for ${caseId}.`,
    },
    {
      pack_id: pack,
      passage_id: `passage-${digest([pack, version, "work"])}`,
      locator: {
        document_id: "controlled-work",
        document_version: version,
        document_sha256: digest([pack, version, "csv"]),
        kind: "csv_row",
        data_row: 4,
        metric_id: "controlled-work",
        columns: ["review_minutes", "fallback_minutes"],
      },
      text: "review_minutes=Unknown; fallback_minutes=Unknown",
    },
  ];
  return {
    case_id: caseId,
    case_digest: loadApprovedPacket(caseId, "1.0")!.evidenceDigest,
    query,
    pack_id: pack,
    corpus_version: "controlled-1",
    index_digest: digest("controlled-index"),
    context_digest: digest([query, passages]),
    retrieval_version: "controlled-v2",
    passages,
  };
}

const view = (page: Page, name: string) =>
  page
    .getByRole("navigation", { name: "Review views" })
    .getByRole("button", { name, exact: true })
    .click();
const panel = (page: Page) =>
  page.getByRole("region", { name: "Search case documents" });
const input = (page: Page) =>
  panel(page).getByRole("textbox", { name: "Search documents" });
const submit = (page: Page) =>
  panel(page).getByRole("button", { name: "Search", exact: true }).click();

test("explicit search sends only the current case identity and trimmed query and exposes exact sources", async ({
  page,
}) => {
  const result = controlled("quality-regression", "outcomes and work");
  const requests: DocumentSearchRequest[] = [];
  await page.route(endpoint, async (route) => {
    expect(route.request().method()).toBe("POST");
    requests.push(route.request().postDataJSON());
    await route.fulfill({ json: result });
  });
  await page.goto("/");
  await view(page, "Evidence");
  await page.getByRole("link", { name: "Search case documents" }).click();
  await expect(panel(page)).toBeInViewport();
  await input(page).fill(`  ${result.query}  `);
  expect(requests).toEqual([]);
  await input(page).press("Enter");
  const { case_id, case_digest, query } = result;
  for (const [index, label] of ["PDF page 2", "CSV row 4"].entries()) {
    const source = result.passages[index];
    const details = panel(page).locator("details").filter({ hasText: label });
    await details.locator("summary").press("Enter");
    await expect(details.getByText(source.text)).toBeVisible();
    await expect(details).toContainText(source.locator.document_id);
    await expect(details).toContainText(source.locator.document_version);
    await expect(details).toContainText(source.locator.document_sha256);
    await expect(details).toContainText(source.passage_id);
  }
  await panel(page).getByText("About this search").click();
  await expect(panel(page).getByText(result.context_digest)).toBeVisible();
  await expect(panel(page).getByText(result.index_digest)).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  await input(page).fill("different query");
  await expect(panel(page)).not.toContainText(result.passages[0].text);
  expect(requests).toEqual([{ case_id, case_digest, query }]);
});

test("empty results, unavailable search and mismatched responses remain distinct and recoverable", async ({
  page,
}) => {
  const result = controlled("missing-evidence", "work");
  const responses = [
    {
      json: {
        ...result,
        query: "unmatched",
        passages: [],
        context_digest: digest([]),
      },
    },
    { status: 503, body: "Unavailable" },
    { json: controlled("supported-pilot", result.query) },
    { json: { ...result, case_digest: digest("old") } },
    { json: { ...result, query: "earlier" } },
    { json: { ...result, pack_id: "controlled-wrong-pack" } },
    {
      json: {
        ...controlled("supported-pilot", result.query),
        case_id: result.case_id,
        case_digest: result.case_digest,
      },
    },
    { json: result },
  ];
  let calls = 0;
  await page.route(endpoint, (route) => route.fulfill(responses[calls++]));
  await page.goto("/?packet=missing-evidence");
  await view(page, "Evidence");
  const region = panel(page);
  await input(page).fill("unmatched");
  await submit(page);
  await expect(region.getByRole("status")).toContainText(
    "No matching passages",
  );
  await input(page).fill(result.query);
  await submit(page);
  for (let i = 1; i < responses.length - 1; ++i) {
    await expect(region.getByRole("alert")).toBeVisible();
    await expect(
      region.locator("summary").filter({ hasText: "PDF page 2" }),
    ).toHaveCount(0);
    await expect(input(page)).toHaveValue(result.query);
    await region.getByRole("button", { name: "Try again" }).click();
  }
  await expect(region).toContainText(result.passages[0].text);
  expect(calls).toBe(responses.length);
  await view(page, "Decision brief");
  await expect(page.getByRole("radio", { name: /^Expand/ })).toBeDisabled();
  await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
});

for (const change of ["case", "view"]) {
  test(`a delayed search cannot replace newer results across a ${change} change or alter human work`, async ({
    page,
  }) => {
    // Model a transport that delivers the late response despite cancellation.
    await page.addInitScript(() => {
      const fetch = window.fetch.bind(window);
      window.fetch = (input, init) =>
        fetch(
          input,
          String(input).includes("/api/document-search")
            ? { ...init, signal: undefined }
            : init,
        );
    });
    const old = controlled("quality-regression", "outcomes", "obsolete");
    const current = controlled(
      change === "case" ? "supported-pilot" : old.case_id,
      old.query,
    );
    let pending!: Route;
    let calls = 0;
    await page.route(endpoint, async (route) => {
      if (++calls === 1) {
        pending = route;
        return;
      }
      expect(route.request().postDataJSON()).toEqual({
        case_id: current.case_id,
        case_digest: current.case_digest,
        query: current.query,
      });
      await route.fulfill({ json: current });
    });
    await page.goto("/");
    const caseSelector = page.getByLabel("Example case", { exact: true });
    const realization = page.getByLabel("Useful realization (%)", {
      exact: true,
    });
    const rationale = page.getByLabel("Rationale", { exact: true });
    await view(page, "Value scenario");
    await realization.fill("25");
    await view(page, "Decision brief");
    await rationale.fill("Keep this unsaved human rationale.");
    await view(page, "Evidence");
    await input(page).fill(old.query);
    await submit(page);
    await expect.poll(() => calls).toBe(1);
    if (change === "case") await caseSelector.selectOption(current.case_id);
    else await view(page, "Overview");
    await view(page, "Evidence");
    await input(page).fill(current.query);
    await submit(page);
    await expect(panel(page)).toContainText(current.passages[0].text);
    const finished = page.waitForEvent(
      "requestfinished",
      (request) => request === pending.request(),
    );
    await pending.fulfill({ json: old });
    await finished;
    await expect(panel(page)).toContainText(current.passages[0].text);
    await expect(panel(page)).not.toContainText(old.passages[0].text);
    if (change === "case") await caseSelector.selectOption(old.case_id);
    await expect(panel(page)).toBeVisible();
    await expect(panel(page)).not.toContainText(old.passages[0].text);
    await view(page, "Decision brief");
    await expect(rationale).toHaveValue("Keep this unsaved human rationale.");
    await view(page, "Value scenario");
    await expect(realization).toHaveValue("25");
    expect(await page.evaluate(() => localStorage.length)).toBe(0);
    expect(calls).toBe(2);
  });
}
