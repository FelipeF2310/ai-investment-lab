import { expect, test, type Page } from "@playwright/test";
import {
  addMonth,
  checkMonth,
  matches,
  projection,
  readBook,
  serializeBook,
  type Book,
} from "../lib/domain/pilot-outcomes";
import { readFile } from "node:fs/promises";

const basis: Book["basis"] = {
  title: "Shipping",
  model: "time",
  input_sha256: "b".repeat(64),
  fields: {
    monthly_cases: "30000",
    minutes_saved_per_case: "1.5",
    hourly_value: "60",
    realization_rate: "40",
    monthly_incremental_cost: "12000",
  },
};
const fresh: Book = { version: "pilot-outcomes/1", basis, months: [] };
const january = {
  month: "2025-01",
  benefit: "14500",
  cost: "13200",
  source: "Operations ledger",
};
test("reopened projections are recomputed and actuals are distinct, correctable and bounded", () => {
  const one = addMonth(fresh, january);
  const two = addMonth(one, {
    ...january,
    month: "2025-02",
    benefit: "0.01",
    cost: "0.03",
  });
  const restored = readBook(serializeBook(two));
  expect(restored).toEqual(two);
  expect(projection(restored.basis)).toMatchObject({
    benefit: 1800000,
    cost: 1200000,
    net: 600000,
  });
  expect(checkMonth(restored.months[1]).net).toBe(130000);
  expect(checkMonth(restored.months[0]).net).toBe(-2);
  expect(
    addMonth(two, { ...january, benefit: "-5.35" }, "2025-01").months,
  ).toHaveLength(2);
  expect(() => addMonth(two, january)).toThrow(/already/);
  expect(() => addMonth(two, january, "2025-02")).toThrow(/already/);
  expect(
    matches(restored.basis, { ...basis, input_sha256: "a".repeat(64) }),
  ).toBe(false);
  expect(
    matches(restored.basis, {
      ...basis,
      fields: { ...basis.fields, realization_rate: "25" },
    }),
  ).toBe(false);
  expect(one.months).toHaveLength(1);
});
test("tracker reads reject malformed records, hidden fields, contradictory totals and invalid amounts", () => {
  for (const value of [
    null,
    [],
    { ...fresh, net: 99 },
    { ...fresh, version: "2" },
    { ...fresh, basis: { ...basis, model: "constructor" } },
    {
      ...fresh,
      basis: { ...basis, fields: { ...basis.fields, realization_rate: "" } },
    },
    { ...fresh, months: [january, january] },
    { ...fresh, months: [null] },
    ...["", "10,000", "-1", "0.005", "1e3", true, NaN].map((cost) => ({
      ...fresh,
      months: [{ ...january, cost }],
    })),
  ]) {
    expect(() => readBook(JSON.stringify(value))).toThrow();
  }
  for (const patch of [
    { month: "9999-12" },
    { month: "2025-13" },
    { source: " " },
    { benefit: "" },
  ])
    expect(() => checkMonth({ ...january, ...patch })).toThrow();
  expect(() =>
    readBook(
      JSON.stringify({
        ...fresh,
        months: [{ ...january, benefit: "1" + " ".repeat(2000) }],
      }),
    ),
  ).toThrow();
  expect(() => readBook(" ".repeat(131073))).toThrow(/128 KiB/);
});
const click = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true }).click();
const field = (p: Page, name: string) => p.getByLabel(name, { exact: true });
const chat = "Chat about results";
async function enter(p: Page) {
  await p.goto("/demo");
  await click(p, "Use your own CSV");
  await p.getByLabel("Pilot results CSV").setInputFiles({
    name: "data.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "phase,group,outcome,invoice_id\nBefore,Freight,pass,IN001\nBefore,Returns,fail,IN002\nAfter,Freight,fail,IN003\nAfter,Freight,,IN003\nAfter,Returns,pass,IN004",
    ),
  });
  for (const [name, val] of [
    ["Initiative name", "Invoice pilot"],
    ["Decision requested", "Extend to other partners?"],
    ["What counts as success?", "Accurate coding."],
  ])
    await field(p, name).fill(val);
  await p.getByLabel(/I confirm the mapping/).check();
  await click(p, "Review my evidence");
}
test("mobile tracker, accountable report, changing assumptions and a return visit without reupload", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await enter(page);
  await page.getByText("Data readiness", { exact: true }).click();
  await expect(page.getByText(/repeated entries total/)).toContainText(
    "lines 4 and 5",
  );
  await click(page, "Value scenario");
  await field(page, "Value model").selectOption("error");
  for (const [name, v] of [
    ["Cases per month", "1000"],
    ["Baseline error rate (%)", "8"],
    ["Pilot error rate (%)", "5"],
    ["Avoidable cost per error (USD)", "20"],
    ["Incremental monthly cost (USD)", "300"],
  ])
    await field(page, name).fill(v);
  await page
    .getByText("What would change the decision?", { exact: true })
    .click();
  await expect(
    page.getByText("Evidence targets", { exact: true }),
  ).toBeVisible();
  await page.locator("summary").filter({ hasText: "Track outcomes" }).click();
  await click(page, "Start tracking this scenario");
  for (const [key, text] of [
    ["Reporting month", "2025-01"],
    ["Actual benefit (USD)", "250"],
    ["Actual cost (USD)", "300"],
    ["Source of reported amounts", "January accounts"],
  ])
    await field(page, key).fill(text);
  await click(page, "Record month");
  await expect(page.getByText("-$350 vs. projection")).toBeVisible();
  const pending = page.waitForEvent("download");
  await click(page, "Download outcome tracker");
  const text = await readFile(await (await pending).path(), "utf8");
  expect(text).not.toMatch(/IN003|Freight/);
  expect(readBook(text).months[0].source).toBe("January accounts");
  await click(page, "Decision brief");
  await field(page, "Next step").selectOption("test_more");
  for (const [key, text] of [
    ["Rationale", "Validate <script> before expansion."],
    ["Next review owner role", "Finance"],
    ["Next review date", "2027-01-31"],
    ["What would change your decision?", "A clean comparison."],
  ])
    await field(page, key).fill(text);
  await click(page, "Preview executive report");
  const modal = page.getByRole("dialog", { name: "Executive report" });
  await expect(modal).toContainText("January accounts");
  await expect(modal).toContainText("-$350 vs. plan");
  await expect(modal).toContainText("Validate <script>");
  await expect(modal).toContainText("$300");
  await expect(modal).not.toContainText("IN003");
  expect(
    await modal.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBeTruthy();
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("main")).toBeHidden();
  const bytes = await page.pdf({
    format: "Letter",
    margin: { top: "16mm", bottom: "16mm", left: "16mm", right: "16mm" },
  });
  expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
  expect(bytes.length).toBeGreaterThan(12000);
  await page.emulateMedia({ media: "screen" });
  await click(page, "Close report");
  await click(page, "Review assumptions");
  await field(page, "Pilot error rate (%)").fill("6");
  await expect(page.getByText(/different review or scenario/)).toBeVisible();
  await click(page, "Decision brief");
  await expect(
    page.getByRole("button", { name: "Preview executive report" }),
  ).toBeDisabled();
  await click(page, "Keep rationale for this scenario");
  await click(page, "Preview executive report");
  await expect(modal).not.toContainText("January accounts");
  await expect(modal).toContainText("$100");
  await page.keyboard.press("Escape");
  await page.reload();
  await click(page, "Use your own CSV");
  await page.locator("summary").filter({ hasText: "Track outcomes" }).click();
  const open = (content: string) =>
    page.getByLabel("Open outcome tracker").setInputFiles({
      name: "outcomes.json",
      mimeType: "application/json",
      buffer: Buffer.from(content),
    });
  await open(text);
  await expect(page.getByText("-$350 vs. projection")).toBeVisible();
  await open("{}");
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "outcome tracker",
  );
  await expect(page.getByText("-$350 vs. projection")).toBeVisible();
  await click(page, "Edit 2025-01");
  await field(page, "Actual benefit (USD)").fill("600");
  await click(page, "Save correction");
  await expect(
    page.getByText("$0 vs. projection", { exact: true }),
  ).toBeVisible();
});
test("chat follows each result, disambiguates groups and keeps example and local conversations separate", async ({
  page,
}) => {
  await page.goto("/demo");
  const question = field(page, "Question about these measures");
  const dialog = page.getByRole("dialog", { name: chat });
  await click(page, chat);
  await expect(question).toBeFocused();
  await click(page, "Which group lost the most quality?");
  await expect(dialog).toContainText("complex");
  await click(page, "Inspect complex evidence");
  await expect(
    dialog.getByRole("button", { name: "View candidate complex source" }),
  ).toBeVisible();
  await question.fill("What about its coverage?");
  await page.keyboard.press("Escape");
  await click(page, "Value scenario");
  await click(page, chat);
  await expect(question).toHaveValue("What about its coverage?");
  await click(page, "Ask");
  await expect(dialog).toContainText("100.00% coverage");
  await click(page, "Close chat");
  await page.getByLabel("Example case").selectOption("missing-evidence");
  await click(page, chat);
  await expect(dialog.getByText(/Earlier questions/)).toHaveCount(0);
  await click(page, "Close chat");
  await page.getByLabel("Example case").selectOption("quality-regression");
  await click(page, "Decision brief");
  await click(page, chat);
  await expect(dialog).toContainText("Earlier questions (1)");
  await click(page, "Close chat");
  await click(page, "Use your own CSV");
  await expect(page.getByRole("button", { name: chat })).toHaveCount(0);
});
test("a mapped citation opens the right evidence from the brief without changing the decision or sharing the conversation", async ({
  page,
}) => {
  await enter(page);
  await click(page, "Decision brief");
  await field(page, "Rationale").fill("Keep this draft");
  await click(page, chat);
  await click(page, "Where are outcomes missing?");
  await click(page, "Inspect Freight evidence");
  await expect(
    page.getByRole("region", { name: "Source records" }),
  ).toContainText("IN003");
  await click(page, "Overview");
  await click(page, chat);
  await expect(page.getByRole("dialog")).toContainText("Freight");
  await click(page, "Close chat");
  await click(page, "Decision brief");
  await expect(field(page, "Rationale")).toHaveValue("Keep this draft");
});

test("replacing a confirmed file never carries over the old comparability claim", async ({
  page,
}) => {
  await enter(page);
  await click(page, "Overview");
  await click(page, "Edit inputs");
  await page.getByLabel("Were the baseline").selectOption("true");
  await page.getByLabel(/I confirm the mapping/).check();
  page.once("dialog", (d) => d.accept());
  await click(page, "Review my evidence");
  await click(page, "Overview");
  await click(page, "Edit inputs");
  await expect(page.getByLabel("Were the baseline")).toHaveValue("true");
  await page.getByLabel("Pilot results CSV").setInputFiles({
    name: "replacement.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "phase,group,outcome\nBefore,Central,pass\nAfter,Central,pass",
    ),
  });
  await expect(page.getByText("2 rows checked")).toBeVisible();
  await expect(page.getByLabel("Were the baseline")).toHaveValue("unknown");
  await expect(page.getByLabel(/I confirm the mapping/)).not.toBeChecked();
  await click(page, "Cancel edits");
  await expect(
    page.getByText(/marked the case mix as comparable/),
  ).toBeVisible();
});

test("monthly comparisons round the final modeled net once, even with fractional cents", () => {
  const result = projection({
    ...basis,
    model: "conversion",
    fields: {
      volume: "1",
      baseline: "0",
      pilot: "50",
      unit_value_usd: "0.01",
      monthly_cost_usd: "0.01",
    },
  });
  expect(result?.net).toBe(-1);
});
test("leaving Value scenario invalidates a pending tracker import", async ({
  page,
}) => {
  await enter(page);
  await click(page, "Value scenario");
  await page.locator("summary").filter({ hasText: "Track outcomes" }).click();
  await page.evaluate(() => {
    const original = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = async function () {
      await new Promise<void>((resolve) => {
        window.addEventListener("finish-test-read", () => resolve(), {
          once: true,
        });
      });
      return original.call(this);
    };
  });
  await page.getByLabel("Open outcome tracker").setInputFiles({
    name: "delayed.json",
    mimeType: "application/json",
    buffer: Buffer.from(serializeBook(fresh)),
  });
  await expect(page.getByText("Checking tracker…")).toBeVisible();
  await click(page, "Decision brief");
  await page.evaluate(() =>
    window.dispatchEvent(new Event("finish-test-read")),
  );
  await expect(page.getByText("Checking tracker…")).toHaveCount(0);
  await click(page, "Value scenario");
  await expect(
    page.locator("summary").filter({ hasText: "Track outcomes" }),
  ).toHaveText("Track outcomes");
});
