import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";
import {
  affirmBusiness,
  blankValue,
  businessExport,
  valueIssue,
  valueRecord,
  type ValueDraft,
} from "../lib/domain/business-value";

const fields = {
  volume: "10000",
  baseline: "8",
  pilot: "10",
  unit_value_usd: "40",
  monthly_cost_usd: "1000",
};
function model(
  kind: Exclude<ValueDraft["kind"], "time">,
  edits: Partial<typeof fields> = {},
): ValueDraft {
  return { kind, drafts: { [kind]: { ...fields, ...edits } } };
}

test("conversion and retention use contribution, while errors and fraud cost less when incidents fall", () => {
  for (const kind of ["conversion", "retention", "error", "fraud"] as const) {
    const benefit = kind === "conversion" || kind === "retention";
    const record = valueRecord(model(kind))!;
    expect(record.status).toBe("available");
    expect(record.results.incremental_units).toBe(benefit ? 200 : -200);
    expect(record.results.value_less_incremental_cost).toBe(
      benefit ? 7000 : -9000,
    );
    const revised = valueRecord(model(kind, { baseline: "10", pilot: "8" }))!;
    expect(revised.results.gross_value).toBe(-record.results.gross_value!);
    expect(revised.results.value_less_incremental_cost).toBe(
      benefit ? -9000 : 7000,
    );
  }
  expect(
    valueRecord(model("fraud", { baseline: "0.0101", pilot: "0.0100" }))!
      .results.gross_value,
  ).toBeCloseTo(0.4, 9);
});

test("throughput monetizes completed work up to monthly demand, including declines", () => {
  const net = (baseline: string, pilot: string) =>
    valueRecord(model("throughput", { baseline, pilot }))!.results
      .value_less_incremental_cost;
  expect(net("9000", "12000")).toBe(39000);
  expect(net("11000", "12000")).toBe(-1000);
  expect(net("11000", "9000")).toBe(-41000);
  expect(
    valueRecord(model("throughput", { volume: "0" }))!.results
      .value_less_incremental_cost,
  ).toBe(-1000);
});

test("unknown, zero and invalid assumptions stay distinct and only current-model fields leave the draft", () => {
  for (const key of Object.keys(fields)) {
    const unknown = valueRecord(model("conversion", { [key]: " " }))!;
    expect(unknown.status).toBe("unavailable");
    expect(unknown.results.value_less_incremental_cost).toBeNull();
    expect(unknown.results.missing_fields).toEqual([key]);
    expect(valueIssue(model("conversion", { [key]: "0" }))).toBeUndefined();
    expect(valueIssue(model("conversion", { [key]: "1e-3" }))).toBeTruthy();
  }
  expect(valueIssue(model("throughput", { baseline: "1.2" }))).toBeTruthy();
  expect(valueIssue(model("conversion", { pilot: "100.0001" }))).toBeTruthy();
  expect(valueIssue(model("error", { unit_value_usd: "2.444" }))).toBeTruthy();
  expect(
    valueIssue(
      model("conversion", {
        volume: "9999999999",
        pilot: "100",
        unit_value_usd: "9999999999.99",
      }),
    ),
  ).toBeTruthy();
  // Three sales at ten cents each exactly cover thirty cents of cost.
  expect(
    valueRecord(
      model("conversion", {
        volume: "150",
        unit_value_usd: "0.10",
        monthly_cost_usd: "0.30",
      }),
    )!.results.value_less_incremental_cost,
  ).toBe(0);
  const draft = model("retention");
  draft.drafts.fraud = { ...fields, unit_value_usd: "-1" };
  const confirmation = affirmBusiness(
    draft,
    "Review again.",
    "rationale_updated",
  );
  const record = businessExport(draft, "Review again.", confirmation);
  expect(JSON.stringify([record, confirmation])).not.toContain("fraud");
  expect(
    businessExport(
      model("retention", { pilot: "10.00" }),
      "Review again.",
      confirmation,
    ),
  ).toEqual(record);
  expect(() =>
    businessExport(model("conversion"), "Review again.", confirmation),
  ).toThrow();
  expect(() =>
    businessExport(blankValue, "Review again.", confirmation),
  ).toThrow();
  expect(() =>
    businessExport(draft, "Different reason", confirmation),
  ).toThrow();
  // Same dollar value as the original. The business assumptions changed.
  expect(() =>
    businessExport(
      model("retention", { baseline: "6", pilot: "8" }),
      "Review again.",
      confirmation,
    ),
  ).toThrow();
});

test("mapped pilot keeps per-model inputs and requires independent reaffirmation before exporting revised values", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const label = (name: string) => page.getByLabel(name, { exact: true });
  const choose = async (kind: string) =>
    label("Value model").selectOption(kind);
  const download = async () => {
    const pending = page.waitForEvent("download");
    await button("Export JSON record").click();
    return JSON.parse(await readFile(await (await pending).path(), "utf8"));
  };
  await page.goto("/demo");
  await button("Use your own CSV").click();
  await page.getByLabel("Pilot results CSV").setInputFiles({
    name: "sales.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "phase,segment,outcome\nBefore,Local,pass\nAfter,Local,fail",
    ),
  });
  await expect(page.getByText("2 rows checked")).toBeVisible();
  await label("Initiative name").fill("Synthetic checkout");
  await label("What counts as success?").fill("A confirmed sale.");
  await label("Decision requested").fill("Extend the checkout experiment?");
  await page.getByLabel("Were the baseline").selectOption("true");
  await page.getByLabel(/I confirm the mapping/).check();
  await button("Review my evidence").click();
  await button("Continue to value scenario").click();
  await expect(label("Value model")).toHaveValue("time");
  // An invalid hidden time model must not block the active alternative.
  await label("Useful realization (%)").fill("101");
  await choose("conversion");
  const rate = label("Pilot conversion rate (%)");
  await expect(rate).toHaveValue("");
  await label("Eligible prospects per month").fill(fields.volume);
  await label("Baseline conversion rate (%)").fill(fields.baseline);
  await rate.fill("101");
  await expect(button("Continue to decision brief")).toBeDisabled();
  await rate.fill(fields.pilot);
  await label("Contribution per conversion (USD)").fill(fields.unit_value_usd);
  await label("Incremental monthly cost (USD)").fill(fields.monthly_cost_usd);
  await expect(page.getByText("$7,000", { exact: true })).toBeVisible();
  await choose("fraud");
  await expect(label("Transactions per month")).toHaveValue("");
  await choose("conversion");
  await expect(rate).toHaveValue("10");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  await button("Continue to decision brief").click();
  await expect(
    label("Next step").locator('option[value="expand"]'),
  ).toBeDisabled();
  await label("Next step").selectOption("test_more");
  const reason = "Verify the increase in a matched sample.";
  await label("Rationale").fill(reason);
  await label("What would change your decision?").fill("Stable results");
  await label("Next review owner role").fill("Sales");
  await label("Next review date").fill("2027-03-05");
  const first = await download();
  expect(first.schema).toBe("mapped-pilot-decision/2");
  expect(first.assessment.scenario_context).toContain(
    "evidence still blocks expansion",
  );
  await expect(
    page.getByRole("region", { name: "Decision preview" }),
  ).toContainText(first.assessment.scenario_context);
  expect(first.scenario.model).toBe("conversion");
  expect(first.scenario.results.value_less_incremental_cost).toBe(7000);
  expect(first.scenario.assumptions.realization_rate).toBeUndefined();
  expect(first.rationale_affirmation.model).toBe("conversion");
  await button("Review assumptions").click();
  await rate.fill("7");
  await button("Decision brief").click();
  const alert = page.getByRole("main").getByRole("alert");
  await expect(alert).toContainText("$7,000");
  await expect(alert).toContainText("-$5,000");
  await expect(label("Rationale")).toHaveValue(reason);
  await expect(button("Export JSON record")).toBeDisabled();
  await button("Keep rationale for this scenario").click();
  const revised = await download();
  expect(revised.assessment.scenario_context).toContain("falls short");
  expect(revised.scenario.results.value_less_incremental_cost).toBe(-5000);
  expect(revised.rationale_affirmation.scenario_fields.pilot).toBe("7");
  expect(revised.rationale_affirmation.method).toBe("explicit_reaffirmation");
  await button("Review assumptions").click();
  await choose("retention");
  await button("Decision brief").click();
  await expect(alert).toContainText("Conversion contribution");
  await expect(alert).toContainText("Customer retention");
  await expect(button("Export JSON record")).toBeDisabled();
  await label("Rationale").fill("Repeat the experiment with retention data.");
  const unknown = await download();
  expect(unknown.scenario.model).toBe("retention");
  expect(unknown.scenario.results.value_less_incremental_cost).toBeNull();
  expect(unknown.rationale_affirmation.scenario_fields.pilot).toBe("");
  await button("Review assumptions").click();
  await choose("time");
  await expect(label("Useful realization (%)")).toHaveValue("101");
  await label("Useful realization (%)").fill("40");
  await button("Decision brief").click();
  await expect(button("Export JSON record")).toBeDisabled();
  await button("Keep rationale for this scenario").click();
  const original = await download();
  expect(original.schema).toBe("mapped-pilot-decision/1");
  expect(original.scenario.assumptions.realization_rate).toBe(0.4);
  expect(original.rationale_affirmation.version).toBe("1.0");
});
