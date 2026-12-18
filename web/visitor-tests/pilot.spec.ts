import { expect, type Page, type Route } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { test } from "./intercept";
import { pilotDigest, type PilotRequest } from "../lib/domain/pilot-analysis";

const csv = [
  "variant,slice,eligible,observed,successful,handling_minutes,review_minutes,correction_minutes,fallback_minutes",
  "baseline,routine,900,900,864,654321,2,3,4",
  "baseline,complex,100,100,96,365,8,6,0",
  "candidate,routine,900,900,882,3300,1300,400,70",
  "candidate,complex,100,100,80,650,80,10,0",
].join("\n");
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const consent = (page: Page) =>
  page.getByRole("checkbox", { name: /I agree to share/ });
const send = (page: Page) => button(page, "Send for AI analysis");
const panel = (page: Page) =>
  page.getByText("Optional AI analysis", { exact: true });
async function start(page: Page) {
  await page.goto("/");
  await button(page, "Use your own CSV").click();
  await page.getByLabel("Initiative name").fill("VisitorDraft private title");
  await page.getByLabel("Decision requested").fill("VisitorDraft expand?");
  await page
    .getByLabel("What counts as success?")
    .fill("VisitorDraft correct queue.");
  await page.getByLabel("Pilot results CSV").setInputFiles({
    name: "VisitorDraft.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv),
  });
  await button(page, "Review my evidence").click();
  await panel(page).click();
  await expect(consent(page)).not.toBeChecked();
  await expect(send(page)).toBeDisabled();
}
async function submit(page: Page, posts: Route[]) {
  const index = posts.length;
  await consent(page).check();
  expect(posts).toHaveLength(index);
  await send(page).click();
  await expect.poll(() => posts.length).toBe(index + 1);
  await expect(send(page)).toBeDisabled();
  return posts[index];
}
function controlled(route: Route) {
  const { request_id, version, evidence_sha256 } = route
    .request()
    .postDataJSON() as PilotRequest;
  return {
    request_id,
    version,
    evidence_sha256,
    model: "gpt-6.2-sol",
    usage: { input_tokens: 1390, output_tokens: 110, total_tokens: 1500 },
    elapsed_ms: 1450,
    analysis:
      "Controlled result. Complex quality fell by 16 percentage points. Case mix is unknown.",
    next_check: "Compare the distribution of complex cases.",
    citations: [
      "baseline-routine",
      "baseline-complex",
      "candidate-routine",
      "candidate-complex",
    ],
  };
}

test("CSV preview, explicit consent, minimal payload, source inspection and independent export", async ({
  page,
  posts,
}) => {
  await start(page);
  const table = page.getByRole("table", {
    name: "Outcome counts to share with OpenAI",
  });
  await expect(table.getByRole("row")).toHaveCount(5);
  await expect(table).toContainText("80");
  await expect(table).not.toContainText("654321");
  await expect(page.getByText("Case mix · Unknown")).toBeVisible();
  await consent(page).check();
  await panel(page).click();
  await expect(consent(page)).toBeHidden();
  await panel(page).click();
  await expect(consent(page)).not.toBeChecked();
  expect(posts).toHaveLength(0);
  const route = await submit(page, posts);
  expect(route.request().headers()["x-pilot-analysis"]).toBe("1");
  expect(route.request().headers()["x-review-request"]).toBe("1");
  const body = route.request().postDataJSON();
  const evidence = {
    comparable: null,
    rows: csv
      .split("\n")
      .slice(1)
      .map((row) => {
        const [variant, slice, eligible, observed, successful] = row.split(",");
        return {
          variant,
          slice,
          eligible: +eligible,
          observed: +observed,
          successful: +successful,
        };
      }),
  };
  expect(body).toEqual({
    consent: true,
    version: "pilot-quality-v1",
    request_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
    evidence,
    evidence_sha256: await pilotDigest(body.evidence),
  });
  const result = controlled(route);
  await route.fulfill({ json: result });
  await expect(page.getByText(result.analysis)).toBeVisible();
  await page.getByText("Inspect cited CSV rows").click();
  await expect(
    page.getByRole("region", { name: "AI analysis" }).locator("code").last(),
  ).toHaveText(csv.split("\n")[4]);
  await button(page, "Decision brief").click();
  const rationale = page.getByLabel("Rationale", { exact: true });
  await expect(rationale).toHaveValue("");
  const next = page.getByLabel("Next step", { exact: true });
  await expect(next.locator('option[value="expand"]')).toBeDisabled();
  await next.selectOption("revise");
  await rationale.fill("VisitorDraft investigate the change.");
  await page
    .getByLabel("What would change your decision?")
    .fill("Stable quality.");
  await page.getByLabel("Next review owner role").fill("Operations");
  await page.getByLabel("Next review date").fill("2027-12-01");
  const down = page.waitForEvent("download");
  await button(page, "Export JSON record").click();
  const exported = JSON.parse(
    await readFile(await (await down).path(), "utf8"),
  );
  expect(exported.ai_analysis).toMatchObject({
    shared_evidence: evidence,
    result,
    semantic_support: "not_evaluated",
  });
  expect(exported.provenance.mode).toBe("browser_rules");
  expect(exported.decision.rationale).toBe(
    "VisitorDraft investigate the change.",
  );
  await button(page, "Evidence").click();
  await expect(page.getByText(result.analysis)).toBeVisible();
  await button(page, "Overview").click();
  await button(page, "Edit inputs").click();
  await page
    .getByLabel("Initiative name")
    .fill("Another proposal, same counts");
  page.once("dialog", (d) => d.accept());
  await button(page, "Review my evidence").click();
  await expect(panel(page)).toBeVisible();
  await expect(page.getByText(result.analysis)).toHaveCount(0);
  expect(posts).toHaveLength(1);
  expect(
    await page.evaluate(() => [localStorage.length, sessionStorage.length]),
  ).toEqual([0, 0]);
});

test("narrow CSV review rejects a mixed response and requires new consent for every retry", async ({
  page,
  posts,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await start(page);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  const first = await submit(page, posts);
  await first.fulfill({ status: 429, json: { error: "cooldown" } });
  await expect(page.locator("main").getByRole("alert")).toContainText(
    "Wait a minute",
  );
  await expect(send(page)).toBeDisabled();
  const next = await submit(page, posts);
  await next.fulfill({ json: controlled(first) });
  await expect(page.locator("main").getByRole("alert")).toContainText(
    "No AI analysis was added",
  );
  await expect(send(page)).toBeDisabled();
  const third = await submit(page, posts);
  await third.fulfill({ json: controlled(third) });
  await expect(
    page.getByRole("heading", { name: "AI analysis", exact: true }),
  ).toBeVisible();
  expect(posts).toHaveLength(3);
});

test("cancel, timeout and switching to examples discard a delayed CSV analysis", async ({
  page,
  posts,
}) => {
  await page.addInitScript(() => {
    const fetch = window.fetch;
    window.fetch = (url, opts) =>
      String(url) === "/api/review"
        ? fetch(url, { ...opts, signal: undefined })
        : fetch(url, opts);
  });
  await page.clock.install();
  await start(page);
  async function late(route: Route) {
    const response = page.waitForResponse((r) =>
      r.url().endsWith("/api/review"),
    );
    await route.fulfill({ json: controlled(route) });
    await response;
    await expect(page.getByText(controlled(route).analysis)).toHaveCount(0);
  }
  const first = await submit(page, posts);
  await button(page, "Cancel request").click();
  await late(first);
  await expect(send(page)).toBeDisabled();
  const timed = await submit(page, posts);
  await page.clock.fastForward(36000);
  await expect(page.locator("main").getByRole("alert")).toContainText(
    "took too long",
  );
  await late(timed);
  const switched = await submit(page, posts);
  await button(page, "Back to examples").click();
  await button(page, "Resume local review").click();
  await late(switched);
  await panel(page).click();
  await expect(send(page)).toBeDisabled();
  expect(posts).toHaveLength(3);
});

test("an exhausted allowance leaves a visible route past AI on mobile", async ({
  page,
  posts,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await start(page);
  await consent(page).check();
  // Reproduce sending just above the sticky Continue bar.
  await send(page).evaluate((el) => el.scrollIntoView({ block: "end" }));
  await page.evaluate(() => window.scrollBy(0, 96));
  await send(page).click();
  await expect.poll(() => posts.length).toBe(1);
  await posts[0].fulfill({ status: 429, json: { error: "exhausted" } });
  const alert = page.getByRole("main").getByRole("alert");
  await expect(alert).toContainText("shared AI allowance is used up");
  await expect(alert).toContainText(
    "continue to the value scenario without AI",
  );
  await expect(alert).toBeInViewport({ ratio: 1 });
  const next = button(page, "Continue to value scenario");
  const message = (await alert.boundingBox())!;
  expect(message.y + message.height).toBeLessThanOrEqual(
    (await next.boundingBox())!.y,
  );
  await expect(consent(page)).toBeDisabled();
  await expect(send(page)).toBeDisabled();
  await next.click();
  await expect(page.getByLabel("Monthly cases", { exact: true })).toBeVisible();
  await button(page, "Back to evidence").click();
  await panel(page).click();
  await expect(alert).toContainText("shared AI allowance is used up");
  await expect(consent(page)).toBeDisabled();
  await expect(send(page)).toBeDisabled();
  expect(posts).toHaveLength(1);
});
