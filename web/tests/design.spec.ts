import { test, expect } from "@playwright/test";
import fs from "node:fs/promises";

for (const direction of ["decision-brief", "evidence-workspace"]) {
  for (const width of [1440, 390]) {
    test(`${direction} ${width}: exact evidence, coverage and keyboard return`, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      const requests: string[] = [];
      page.on("request", r => { if (r.url().includes("/api/review")) requests.push(r.url()); });
      await page.goto(`/design/${direction}`);
      await expect(page.getByText("Authored example · synthetic data", { exact: true })).toBeVisible();
      const complex = page.getByRole("region", { name: "complex quality comparison" });
      await expect(complex).toContainText("92.0%");
      await expect(complex).toContainText("80.0%");
      await expect(complex).toContainText("100 / 100 eligible");
      const source = complex.getByRole("button", { name: "Inspect pilot-data m4", exact: true });
      await source.focus(); await page.keyboard.press("Enter");
      const surface = direction === "decision-brief" ? page.getByRole("dialog") : page.getByRole("complementary", { name: "Contextual source pane" });
      await expect(surface).toContainText("successful=80");
      await expect(surface).toContainText("1.0");
      await page.keyboard.press("Escape");
      await expect(source).toBeFocused();
      await page.getByLabel("Example case", { exact: true }).selectOption("missing-evidence");
      const overall = page.getByRole("region", { name: "overall quality comparison" });
      await expect(overall).toContainText("940 / 960 observed");
      await expect(overall).toContainText("960 / 1,000 eligible");
      await expect(overall).toContainText("40 unresolved");
      await expect(page.locator(".design-work")).toContainText("Unknown");
      await expect(page.locator(".design-work")).toContainText("correction");
      await page.getByLabel("Example case", { exact: true }).selectOption("supported-pilot");
      await expect(page.getByRole("heading", { name: "A supervised next step is supported" })).toBeVisible();
      await expect(page.locator(".design-implication")).toContainText("same-team pilot");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      expect(requests).toEqual([]);
    });
  }
  test(`${direction}: inherited stages preserve per-case work and bound export`, async ({ page }) => {
    await page.goto(`/design/${direction}`);
    const stages = page.getByRole("navigation", { name: "Review stages" });
    await stages.getByRole("button", { name: "Record decision", exact: true }).click();
    await expect(page.getByText(/this decision screen uses the inherited design/)).toBeVisible();
    await page.getByRole("radio", { name: "Revise the candidate", exact: true }).check();
    await page.getByLabel("Rationale", { exact: true }).fill("Complex quality fell; retain baseline handling pending revision.");
    await page.getByLabel("What would change your decision?").fill("Comparable complex outcomes meet the stated conditions.");
    await page.getByLabel("Next review owner role").fill("Operations reviewer");
    await page.getByLabel("Next review date").fill("2027-01-15");
    await page.getByLabel("Example case", { exact: true }).selectOption("supported-pilot");
    await stages.getByRole("button", { name: "Record decision", exact: true }).click();
    await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue("");
    await page.getByLabel("Example case", { exact: true }).selectOption("quality-regression");
    await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue(/Complex quality fell/);
    await page.getByRole("button", { name: "Save local draft", exact: true }).click();
    const downloadEvent = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export JSON record", exact: true }).click();
    const download = await downloadEvent;
    const record = JSON.parse(await fs.readFile((await download.path())!, "utf8"));
    expect(record.binding.packet_id).toBe("quality-regression");
    expect(record.mode).toBe("scripted_example");
    expect(record.synthetic).toBe(true);
    expect(JSON.stringify(record)).not.toContain('"packet_id":"supported-pilot"');
  });
}
