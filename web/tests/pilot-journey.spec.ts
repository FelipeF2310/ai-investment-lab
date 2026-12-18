import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test, expect, type Page } from "@playwright/test";

const header =
  "variant,slice,eligible,observed,successful,handling_minutes,review_minutes,correction_minutes,fallback_minutes";
const clean = [
  header,
  "baseline,routine,900,900,864,5400,1800,720,180",
  "baseline,complex,100,100,96,900,90,10,0",
  "candidate,routine,900,900,882,3300,1300,400,70",
  "candidate,complex,100,100,96,650,80,10,0",
].join("\n");
const regression = clean.replace("100,100,96,650", "100,100,80,650");
const missing = clean.replace("100,100,96,650,80", "100,60,59,650,");
const marker = "Triage LOCAL-82571";
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const enter = (page: Page) => button(page, "Use your own CSV").click();
const file = (page: Page, data: string) =>
  page.getByLabel("Pilot results CSV").setInputFiles({
    name: "private-example.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(data),
  });
async function define(page: Page) {
  await page.getByLabel("Initiative name").fill(marker);
  await page
    .getByLabel("Decision requested")
    .fill("Expand the triage pilot to all queues?");
  await page
    .getByLabel("What counts as success?")
    .fill("Correct queue on the first attempt.");
  await page.getByLabel("Were the baseline").selectOption("true");
}
async function openReview(page: Page, csv: string) {
  await define(page);
  await file(page, csv);
  await button(page, "Review my evidence").click();
  await expect(
    page.getByRole("heading", { name: "Observed quality and coverage" }),
  ).toBeVisible();
}
async function fits(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
}
async function download(page: Page) {
  const result = page.waitForEvent("download");
  await button(page, "Export JSON record").click();
  const download = await result;
  expect(download.suggestedFilename()).toBe("pilot-decision.json");
  return JSON.parse(await readFile(await download.path(), "utf8"));
}

test("public review stays local from template to an independent, scenario-bound export", async ({
  page,
}) => {
  await page.goto("/demo");
  await enter(page);
  const requests: string[] = [];
  await page.route("**/*", (route) => {
    requests.push(route.request().url());
    return route.abort();
  });
  const template = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download CSV template" }).click();
  const skeleton = await readFile(await (await template).path(), "utf8");
  expect(skeleton).toContain(header + "\r\nbaseline,routine,,,,,,,");
  await openReview(page, regression);
  await page.getByText("Preview AI inputs", { exact: true }).click();
  await expect(page.getByText(/Sending is unavailable here/)).toBeVisible();
  await expect(button(page, "Send for AI analysis")).toHaveCount(0);
  await expect(page.getByText(/Hold expansion/)).toContainText("complex");
  const disclosure = page
    .getByText("Inspect CSV rows", { exact: false })
    .first();
  await disclosure.focus();
  await page.keyboard.press("Enter");
  await expect(
    page.locator("code").filter({ hasText: "candidate,complex" }),
  ).toHaveText(regression.split("\n")[4]);
  await button(page, "Continue to value scenario").click();
  for (const [label, value] of [
    ["Monthly cases", "30000"],
    ["Released minutes per case", "1.5"],
    ["Hourly value (USD)", "60"],
    ["Incremental monthly cost (USD)", "12000"],
    ["Useful realization (%)", "40"],
  ]) {
    await page.getByLabel(label, { exact: true }).fill(value);
  }
  await expect(page.getByText("$6,000", { exact: true })).toBeVisible();
  await button(page, "Continue to decision brief").click();
  const next = page.getByLabel("Next step", { exact: true });
  await expect(next.locator('option[value="expand"]')).toBeDisabled();
  await next.selectOption("revise");
  await page
    .getByLabel("Rationale", { exact: true })
    .fill("Protect complex cases despite $6,000.");
  await page
    .getByLabel("What would change your decision?")
    .fill("Resolve the regression.");
  await page.getByLabel("Next review owner role").fill("Operations");
  await page.getByLabel("Next review date").fill("2027-02-12");
  const first = await download(page);
  await expect(
    page.getByText(/Look for/).filter({ hasText: "pilot-decision.json" }),
  ).toBeVisible();
  expect(first.input.initiative.title).toBe(marker);
  expect(first.input_sha256).toBe(
    createHash("sha256").update(JSON.stringify(first.input)).digest("hex"),
  );
  expect(first.provenance).toMatchObject({
    mode: "browser_rules",
    model: null,
  });
  expect(JSON.stringify(first)).not.toContain("private-example.csv");
  expect(first.input.csv.rows[3].raw).toBe(regression.split("\n")[4]);
  expect(first.assessment.quality.totals.candidate.quality_rate).toBe(0.962);
  expect(
    first.assessment.checks.gates.find(
      (g: { id: string }) => g.id === "decline:complex",
    ).source_refs,
  ).toContainEqual({ source_id: "pilot-csv", span_id: "line-5" });
  expect(first.scenario.results.value_less_incremental_cost).toBe(6000);
  await button(page, "Value scenario").click();
  await page.getByLabel("Useful realization (%)").fill("25");
  await button(page, "Decision brief").click();
  await expect(button(page, "Export JSON record")).toBeDisabled();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "$6,000",
  );
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "-$750",
  );
  await button(page, "Keep rationale for this scenario").click();
  const revised = await download(page);
  expect(revised.input_sha256).toBe(first.input_sha256);
  expect(revised.scenario.results.value_less_incremental_cost).toBe(-750);
  expect(revised.rationale_affirmation.scenario_fields.realization_rate).toBe(
    "25",
  );
  expect(revised.decision.rationale).toBe(first.decision.rationale);
  expect(requests).toEqual([]);
  expect(page.url()).not.toContain(marker);
  expect(
    await page.evaluate(() => [localStorage.length, sessionStorage.length]),
  ).toEqual([0, 0]);
  await page.unrouteAll();
  await page.reload();
  await enter(page);
  await expect(page.getByLabel("Initiative name")).toHaveValue("");
});

test("narrow review preserves unknown work, source and both drafts until deliberate clear", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?packet=missing-evidence");
  await button(page, "Decision brief").click();
  await page.getByLabel("Rationale", { exact: true }).fill("Example text only");
  await enter(page);
  await fits(page);
  await openReview(page, missing);
  await expect(
    page.getByText("40 unresolved", { exact: false }).first(),
  ).toBeVisible();
  await expect(page.getByText(/Missing complex review minutes/)).toBeVisible();
  await page.getByText("Inspect CSV rows", { exact: false }).first().click();
  await fits(page);
  await button(page, "Value scenario").click();
  await page.getByLabel("Monthly cases").fill("200");
  await fits(page);
  await button(page, "Decision brief").click();
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue("");
  await page
    .getByLabel("Rationale", { exact: true })
    .fill("Collect outcome data.");
  await fits(page);
  await button(page, "Back to examples").click();
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue(
    "Example text only",
  );
  await expect(page.getByText(marker)).toHaveCount(0);
  await button(page, "Resume local review").click();
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue(
    "Collect outcome data.",
  );
  await button(page, "Value scenario").click();
  await expect(page.getByLabel("Monthly cases")).toHaveValue("200");
  page.once("dialog", (d) => d.dismiss());
  await button(page, "Clear my data").click();
  await expect(page.getByLabel("Monthly cases")).toHaveValue("200");
  page.once("dialog", (d) => d.accept());
  await button(page, "Clear my data").click();
  await expect(page.getByLabel("Initiative name")).toHaveValue("");
  await expect(button(page, "Review my evidence")).toBeDisabled();
});

test("invalid and superseded reads cannot reuse an earlier CSV or override the replacement", async ({
  page,
}) => {
  await page.goto("/demo");
  await enter(page);
  await define(page);
  await file(page, regression);
  await expect(button(page, "Review my evidence")).toBeEnabled();
  await file(page, missing.replace("100,60,59", "100,60,61"));
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "Line 5",
  );
  await expect(button(page, "Review my evidence")).toBeDisabled();
  await expect(page.getByLabel("Initiative name")).toHaveValue(marker);
  await button(page, "Use previous CSV").click();
  await expect(button(page, "Review my evidence")).toBeEnabled();
  await page.evaluate(() => {
    const read = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = function () {
      File.prototype.arrayBuffer = read;
      return new Promise<ArrayBuffer>((resolve) => {
        Object.assign(window, { finishFile: () => resolve(read.call(this)) });
      });
    };
  });
  await file(page, regression);
  await expect(page.getByText("Checking rows…")).toBeVisible();
  await file(page, clean);
  await expect(button(page, "Review my evidence")).toBeEnabled();
  await page.evaluate(() =>
    (window as Window & { finishFile?: () => void }).finishFile?.(),
  );
  await expect(page.getByLabel("Were the baseline")).toHaveValue("unknown");
  await page.getByLabel("Were the baseline").selectOption("true");
  await button(page, "Review my evidence").click();
  await expect(page.getByText(/meet the illustrative criteria/)).toBeVisible();
  await button(page, "Decision brief").click();
  await expect(
    page
      .getByLabel("Next step", { exact: true })
      .locator('option[value="expand"]'),
  ).toBeEnabled();
  await button(page, "Value scenario").click();
  await page.getByLabel("Useful realization (%)").fill("101");
  await expect(page.getByLabel("Useful realization (%)")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(
    page.getByText(/Enter useful realization between 0 and 100%/),
  ).toBeVisible();
  await page.getByLabel("Useful realization (%)").fill("40");
  await page.getByLabel("Monthly cases").fill("0x20");
  await expect(button(page, "Continue to decision brief")).toBeDisabled();
  await button(page, "Decision brief").click();
  await expect(button(page, "Export JSON record")).toBeDisabled();
  await page.getByLabel("Rationale", { exact: true }).fill("Check the scope");
  await button(page, "Value scenario").click();
  await page.getByLabel("Monthly cases").fill("100");
  await button(page, "Decision brief").click();
  await button(page, "Keep rationale for this scenario").click({
    timeout: 2500,
  });
  await expect(button(page, "Export JSON record")).toBeEnabled();
});

test("local skip and overview links cannot switch back to synthetic data", async ({
  page,
}) => {
  await page.goto("/demo");
  await enter(page);
  await openReview(page, clean);
  await page.getByRole("link", { name: "Skip to review" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: marker })).toBeVisible({
    timeout: 2200,
  });
  await page.getByRole("link", { name: /AI Investment Lab/ }).click();
  await expect(
    page.getByRole("heading", { name: "Review inputs" }),
  ).toBeVisible({ timeout: 2200 });
});

test("mobile entry makes the next step, template, and largest quality problem visible before scrolling", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/demo");
  await expect(button(page, "Review this proposal")).toBeInViewport({
    ratio: 1,
  });
  await button(page, "Review this proposal").click();
  await expect(
    page
      .getByRole("navigation", { name: "Review views" })
      .getByRole("button", { name: "Evidence" }),
  ).toHaveAttribute("aria-current", "page");
  await enter(page);
  await expect(
    page.getByRole("link", { name: "Download CSV template" }),
  ).toBeInViewport({ ratio: 1 });
  await page.getByLabel("Initiative name").fill(marker);
  await button(page, "Back to examples").click();
  await button(page, "Resume local review").click();
  await expect(page.getByLabel("Initiative name")).toHaveValue(marker);
  await openReview(page, regression);
  const finding = page.getByText(/complex cases fell by 16 percentage points/);
  await expect(finding).toContainText("No outcomes are unresolved");
  await expect(finding).toBeInViewport({ ratio: 1 });
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    const back = await button(page, "Back to overview").boundingBox();
    const next = await button(page, "Continue to value scenario").boundingBox();
    expect(back?.y).toBe(next?.y);
    await fits(page);
  }
  await fits(page);
});

test("edits preserve a decision on cancel or unchanged inputs and isolate a confirmed new review", async ({
  page,
}) => {
  await page.goto("/");
  await enter(page);
  await openReview(page, regression);
  await button(page, "Value scenario").click();
  await page.getByLabel("Monthly cases").fill("245");
  await button(page, "Decision brief").click();
  const reason = page.getByLabel("Rationale", { exact: true });
  await reason.fill("The original data needs work.");
  await button(page, "Overview").click();
  await button(page, "Edit inputs").click();
  await expect(page.getByLabel("Initiative name")).toHaveValue(marker);
  await expect(button(page, "Evidence")).toBeDisabled();
  await file(page, clean);
  page.once("dialog", (d) => d.dismiss());
  await button(page, "Review my evidence").click();
  await button(page, "Cancel edits").click();
  await button(page, "Edit inputs").click();
  await button(page, "Review my evidence").click();
  await expect(page.getByText(/Hold expansion/)).toBeVisible();
  await button(page, "Decision brief").click();
  await expect(reason).toHaveValue("The original data needs work.");
  await button(page, "Value scenario").click();
  await expect(page.getByLabel("Monthly cases")).toHaveValue("245");
  await button(page, "Overview").click();
  await button(page, "Edit inputs").click();
  await file(page, clean);
  await expect(page.getByLabel("Were the baseline")).toHaveValue("unknown");
  await page.getByLabel("Were the baseline").selectOption("true");
  page.once("dialog", (d) => d.accept());
  await button(page, "Review my evidence").click();
  await expect(page.getByText(/meet the illustrative criteria/)).toBeVisible();
  await button(page, "Decision brief").click();
  await expect(reason).toHaveValue("");
  await button(page, "Value scenario").click();
  await expect(page.getByLabel("Monthly cases")).toHaveValue("");
});

test("a narrow review explains missing time, focuses a blank rationale and reveals export feedback", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/demo");
  await enter(page);
  await expect(
    page.getByText(/expansion requires all four time columns/),
  ).toBeVisible();
  await openReview(page, clean.replace("650,80,10,0", "650,,10,0"));
  await expect(page.getByText(/Complete the staff time records/)).toBeVisible();
  await button(page, "Decision brief").click();
  const action = page.getByLabel("Next step", { exact: true });
  await expect(action.locator('option[value="expand"]')).toBeDisabled();
  await action.selectOption("retain");
  const reason = page.getByLabel("Rationale", { exact: true });
  await reason.fill("   ");
  await page
    .getByLabel("What would change your decision?")
    .fill("Verify staff time.");
  await page.getByLabel("Next review owner role").fill("Operations");
  await page.getByLabel("Next review date").fill("2027-01-20");
  await button(page, "Export JSON record").focus();
  await page.keyboard.press("Enter");
  await expect(reason).toBeFocused();
  await expect(reason).toHaveAccessibleDescription(
    "Add a rationale for your action.",
  );
  await reason.fill("Missing review minutes.");
  const record = await download(page);
  expect(record.decision.rationale).toBe("Missing review minutes.");
  // The browser may still cancel a requested download.
  expect(
    await page.evaluate(() =>
      window.dispatchEvent(new Event("beforeunload", { cancelable: true })),
    ),
  ).toBe(false);
  await expect(page.getByText(/Download requested/)).toBeInViewport({
    ratio: 1,
  });
});
