import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test, expect, type Page } from "@playwright/test";

// Same four cases per arm, with dates and a second breakdown. The note
// belongs to source inspection only and must stay out of the decision export.
const records = [
  "Phase,Segment,Channel,Result,Date,Staff Minutes,Note",
  'Before,Returns,Phone,Pass,2026-11-01,5,"ROW-ONLY, A"',
  "Before,Returns,Web,Pass,2026-11-01,4,ROW-ONLY B",
  "Before,Orders,Phone,Pass,2026-11-02,2,ROW-ONLY C",
  "Before,Orders,Web,Fail,2026-11-02,8,ROW-ONLY D",
  "After,Returns,Phone,Pass,2026-11-01,4,ROW-ONLY E",
  "After,Returns,Web,Fail,2026-11-01,2,ROW-ONLY F",
  "After,Orders,Phone,Pass,2026-11-02,3,ROW-ONLY G",
  "After,Orders,Web,Awaiting QA,2026-11-02,7,ROW-ONLY H",
].join("\r\n");
const totals = [
  "variant,slice,eligible,observed,successful,handling_minutes,review_minutes,correction_minutes,fallback_minutes",
  ...["baseline", "candidate"].flatMap((arm) =>
    ["web", "phone", "chat", "email"].map((channel) =>
      [
        arm,
        channel,
        100,
        100,
        arm === "baseline" ? 95 : 94,
        500,
        20,
        30,
        10,
      ].join(","),
    ),
  ),
].join("\n");
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const confirmMapping = (page: Page) =>
  page.getByRole("checkbox", { name: /I confirm the mapping/ });
const reason = (page: Page) => page.getByLabel("Rationale", { exact: true });
const next = (page: Page) => page.getByLabel("Next step", { exact: true });
const digest = (text: string) =>
  createHash("sha256").update(text).digest("hex");

async function start(page: Page, csv: string) {
  await page.goto("/demo");
  await button(page, "Use your own CSV").click();
  const requests: string[] = [];
  await page.route("**/*", (route) => {
    requests.push(route.request().url());
    return route.abort();
  });
  await page.getByLabel("Pilot results CSV").setInputFiles({
    name: "triage.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv),
  });
  await expect(page.getByText("8 rows checked")).toBeVisible();
  await page.getByLabel("Initiative name").fill("Custom support review");
  await page
    .getByLabel("Decision requested")
    .fill("Extend the pilot to all queues?");
  await page
    .getByLabel("What counts as success?")
    .fill("Correct routing at first contact.");
  await page.getByLabel("Were the baseline").selectOption("true");
  await expect(confirmMapping(page)).not.toBeChecked();
  await expect(button(page, "Review my evidence")).toBeDisabled();
  return requests;
}

async function review(page: Page) {
  await confirmMapping(page).check();
  await button(page, "Review my evidence").click();
  await expect(
    page.getByRole("heading", { name: "Custom support review" }),
  ).toBeVisible();
}

async function exportDecision(page: Page, csv: string) {
  await next(page).selectOption("test_more");
  await reason(page).fill("Investigate the channel mix before expanding.");
  await page
    .getByLabel("What would change your decision?")
    .fill("Verify the outcomes.");
  await page.getByLabel("Next review owner role").fill("Operations");
  await page.getByLabel("Next review date").fill("2027-02-12");
  const pending = page.waitForEvent("download");
  await button(page, "Export JSON record").click();
  const text = await readFile(await (await pending).path(), "utf8");
  expect(text).not.toContain("ROW-ONLY");
  const record = JSON.parse(text);
  expect(record.schema).toBe("mapped-pilot-decision/1");
  expect(record.input.file_sha256).toBe(digest(csv));
  expect(record.input_sha256).toBe(digest(JSON.stringify(record.input)));
  expect(record.input.records).toBe(8);
  expect(record.ai_analysis).toBeUndefined();
  expect(record.decision.action).toBe("test_more");
  return record;
}

test("map custom records, inspect a second grouping and export only the confirmed analysis", async ({
  page,
}) => {
  const requests = await start(page, records);
  await expect(page.getByLabel("Each row represents")).toHaveValue("records");
  await expect(page.getByLabel("Baseline value")).toHaveValue("Before");
  await expect(page.getByLabel("Pilot value")).toHaveValue("After");
  await expect(page.getByLabel("Primary group")).toHaveValue("1");
  const waiting = page.getByLabel("Awaiting QA", { exact: true });
  await expect(waiting).toHaveValue("");
  await confirmMapping(page).check();
  await waiting.selectOption("unresolved");
  await expect(confirmMapping(page)).not.toBeChecked();
  await review(page);
  await expect(page.getByText(/Hold expansion/).first()).toBeVisible();
  await page.getByLabel("Explore by").selectOption({ label: "Channel" });
  await button(page, "Chat about results").click();
  await button(page, "Where are outcomes missing?").click();
  await expect(
    page.getByText(/Web has the most missing outcomes/),
  ).toBeVisible();
  await button(page, "Inspect Web evidence").click();
  await expect(
    page.getByText("Inspect source rows", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("checkbox", { name: /Only rows with unresolved/ })
    .check();
  const source = page.getByRole("region", { name: "Source records" });
  await expect(source.getByRole("rowheader")).toHaveText("9");
  await expect(source).toContainText("ROW-ONLY H");
  await button(page, "Chat about results").click();
  await page
    .getByLabel("Question about these measures")
    .fill("How much revenue did this generate?");
  await button(page, "Ask").click();
  await expect(
    page.getByText(/can’t establish that from these measures/),
  ).toBeVisible();
  await expect(button(page, "Inspect Web evidence")).toHaveCount(0);
  await button(page, "Close chat").click();
  await button(page, "Continue to value scenario").click();
  await page.getByLabel("Monthly cases").fill("30000");
  await button(page, "Continue to decision brief").click();
  await expect(next(page).locator('option[value="expand"]')).toBeDisabled();
  const record = await exportDecision(page, records);
  expect(record.input.mapping).toMatchObject({
    mode: "records",
    group: 1,
    unresolved: ["Awaiting QA"],
  });
  expect(record.assessment.primary.column).toBe(1);
  expect(record.assessment.overall.candidate).toMatchObject({
    eligible: 4,
    observed: 3,
    successful: 2,
    unresolved: 1,
    total_minutes: 16,
  });
  expect(record.scenario.assumptions.monthly_cases).toBe(30000);
  await button(page, "Back to examples").click();
  await expect(page.getByText("Custom support review")).toHaveCount(0);
  await button(page, "Resume local review").click();
  await expect(reason(page)).toHaveValue(record.decision.rationale);
  await button(page, "Value scenario").click();
  await page.getByLabel("Monthly cases").fill("20000");
  await button(page, "Decision brief").click();
  await expect(button(page, "Export JSON record")).toBeDisabled();
  await button(page, "Keep rationale for this scenario").click();
  await expect(button(page, "Export JSON record")).toBeEnabled();
  expect(requests).toEqual([]);
  expect(
    await page.evaluate(() => [localStorage.length, sessionStorage.length]),
  ).toEqual([0, 0]);
});

test("four-channel totals honor custom criteria and protect the earlier decision during edits", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const requests = await start(page, totals);
  await expect(page.getByLabel("Each row represents")).toHaveValue("totals");
  const floor = page.getByLabel("Minimum pilot success (%)");
  await floor.fill("94");
  await review(page);
  await expect(
    page.getByText(/Your selected checks passed/).first(),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  await button(page, "Decision brief").click();
  await expect(next(page).locator('option[value="expand"]')).toBeEnabled();
  const first = await exportDecision(page, totals);
  expect(first.input.criteria.floor).toBe(94);
  expect(first.assessment.primary.groups).toHaveLength(4);
  expect(first.assessment.overall.candidate).toMatchObject({
    eligible: 400,
    observed: 400,
    successful: 376,
  });
  await button(page, "Overview").click();
  await button(page, "Edit inputs").click();
  await expect(floor).toHaveValue("94");
  await confirmMapping(page).check();
  await floor.fill("95");
  await expect(confirmMapping(page)).not.toBeChecked();
  page.once("dialog", (dialog) => dialog.dismiss());
  await confirmMapping(page).check();
  await button(page, "Review my evidence").click();
  await button(page, "Cancel edits").click();
  await button(page, "Decision brief").click();
  await expect(reason(page)).toHaveValue(first.decision.rationale);
  await button(page, "Overview").click();
  await button(page, "Edit inputs").click();
  await floor.fill("95");
  page.once("dialog", (dialog) => dialog.accept());
  await review(page);
  await expect(page.getByText(/Hold expansion/).first()).toBeVisible();
  await button(page, "Decision brief").click();
  await expect(reason(page)).toHaveValue("");
  await expect(next(page).locator('option[value="expand"]')).toBeDisabled();
  const revised = await exportDecision(page, totals);
  expect(revised.input.criteria.floor).toBe(95);
  expect(revised.input_sha256).not.toBe(first.input_sha256);
  expect(requests).toEqual([]);
});

test("semicolon-separated template columns open mapping instead of failing a comma parser", async ({
  page,
}) => {
  const text = totals
    .split("\n")
    .filter((_, i) => [0, 1, 2, 5, 6].includes(i))
    .join("\n")
    .replaceAll(",", ";")
    .replaceAll("web", "routine")
    .replaceAll("phone", "complex");
  await page.goto("/demo");
  await button(page, "Use your own CSV").click();
  await page.getByLabel("Pilot results CSV").setInputFiles({
    name: "alternate.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(text),
  });
  await expect(page.getByLabel("Each row represents")).toHaveValue("totals");
  await expect(confirmMapping(page)).toBeVisible();
});
