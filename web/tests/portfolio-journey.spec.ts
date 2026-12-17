import { expect, test, type Page } from "@playwright/test";

const steps = ["Overview", "Evidence", "Value scenario", "Decision brief"];
const stage = (page: Page, name: string) =>
  page
    .getByRole("navigation", { name: "Review views" })
    .getByRole("button", { name, exact: true });

test("the public comparison leads with reviewed quality and separately identifies unresolved cases", async ({
  page,
}) => {
  for (const [id, direction, count, candidate] of [
    ["quality-regression", "fell 12.0 percentage points", "0", "80.0%"],
    ["supported-pilot", "rose 1.0 percentage point", "0", "97.0%"],
    ["missing-evidence", "rose 1.5 percentage points", "40", "97.5%"],
  ]) {
    await page.goto(`/demo?packet=${id}`);
    await stage(page, "Evidence").click();
    const highlights = page.getByRole("region", {
      name: `Observed quality in complex cases ${direction}`,
      exact: true,
    });
    await expect(highlights).toContainText(
      `${count} unresolved across 1,000 candidate cases`,
    );
    if (id === "missing-evidence")
      await expect(highlights).toContainText("including 20 complex cases");
    const complex = highlights
      .getByRole("figure")
      .filter({ hasText: "Complex" });
    await expect(complex).toContainText("Baseline");
    await expect(complex).toContainText("Candidate");
    await expect(complex).toContainText(candidate);
    const search = page.getByRole("region", { name: "Search case documents" });
    await expect(search).toBeVisible();
    expect((await highlights.boundingBox())!.y).toBeLessThan(
      (await search.boundingBox())!.y,
    );
  }
});

for (const width of [390, 1280]) {
  test(`numbered navigation and a reachable Continue at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 760 });
    await page.goto("/demo");
    for (const [index, name] of steps.entries()) {
      await expect(stage(page, name)).toHaveAccessibleDescription(
        `Step ${index + 1} of 4`,
      );
      await expect(
        stage(page, name).getByText(String(index + 1), { exact: true }),
      ).toBeVisible();
    }
    await stage(page, "Evidence").click();
    const next = page.getByRole("button", {
      name: "Continue to value scenario",
      exact: true,
    });
    await expect(next).toBeInViewport({ ratio: 1 });
    const source = page
      .getByRole("button", { name: "View source pilot-data / m4" })
      .first();
    await source.evaluate((element) =>
      element.scrollIntoView({ block: "end" }),
    );
    await source.focus();
    await expect(source).toBeFocused();
    const bounds = (await source.boundingBox())!;
    await expect(next).toBeInViewport({ ratio: 1 });
    expect(bounds.y + bounds.height).toBeLessThan(
      (await next.boundingBox())!.y,
    );
    await next.click();
    await expect(stage(page, "Value scenario")).toHaveAttribute(
      "aria-current",
      "page",
    );
    const impact = page.getByRole("group", { name: "Impact of your edits" });
    await expect(impact).toHaveCount(0);
    await page.getByRole("button", { name: "Use 25% realization" }).click();
    const comparison = page.getByRole("region", {
      name: "Compare with the original case",
    });
    const cells = (row: string) =>
      comparison.getByRole("row").filter({ hasText: row }).getByRole("cell");
    await expect(cells("Useful realization")).toHaveText(["40", "25"]);
    await expect(cells("Value less recurring cost")).toHaveText([
      "$6,000",
      "-$750",
    ]);
    await expect(comparison).toContainText("falls short of recurring cost");
    await expect(impact).toContainText(
      "The authored assessment used 40% realization. You now assume 25%.",
    );
    await expect(impact).toContainText("from +$6,000 to -$750");
    await expect(impact).toContainText("26.7% of released time to break even");
    await expect(impact).toContainText("Cash savings remain unproven");
    await expect(impact).toContainText(
      "Complex-case quality remains below the 95% minimum",
    );
    await expect(comparison).toContainText(
      "assessment stays tied to the original case",
    );
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    ).toBe(true);
    const input = page.getByLabel("Monthly cases", { exact: true });
    for (const invalid of ["", "-1"]) {
      await input.fill(invalid);
      await expect(cells("Value less recurring cost")).toHaveText([
        "$6,000",
        "Unknown",
      ]);
      await expect(comparison).toContainText(
        "current monthly value is unavailable",
      );
      await expect(impact).not.toContainText("-$750");
      await expect(impact).toContainText("Expansion remains blocked");
    }
    await input.fill("40000");
    await page.getByRole("button", { name: "Use 40% realization" }).click();
    await expect(impact).toHaveCount(0);
  });
}

test("editing cost changes break-even without changing the pilot scope or remedying missing evidence", async ({
  page,
}) => {
  for (const [id, evidence, blocked] of [
    ["supported-pilot", "supervised pilot in this team only", false],
    [
      "missing-evidence",
      "40 candidate outcomes remain unresolved and staff time is incomplete",
      true,
    ],
  ] as const) {
    await page.goto(`/demo?packet=${id}`);
    await stage(page, "Value scenario").click();
    const impact = page.getByRole("group", { name: "Impact of your edits" });
    const cost = page.getByLabel("Incremental monthly cost (USD)", {
      exact: true,
    });
    await cost.fill("18000");
    await expect(impact).toContainText("just covers recurring cost");
    await expect(impact).toContainText(evidence);
    await cost.fill("46000");
    await expect(impact).toContainText("Even 100% realization falls short");
    await expect(impact).toContainText(evidence);
    await cost.fill("10000");
    await expect(impact).toContainText("from +$6,000 to +$8,000");
    await expect(impact).toContainText(evidence);
    await stage(page, "Decision brief").click();
    const expand = page.getByRole("radio", { name: /^Expand/ });
    if (blocked) await expect(expand).toBeDisabled();
    else await expect(expand).toBeEnabled();
    await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
  }
});

test("break-even and a sub-dollar loss agree with the monthly result and decision brief", async ({
  page,
}) => {
  await page.goto("/demo");
  await stage(page, "Value scenario").click();
  const impact = page.getByRole("group", { name: "Impact of your edits" });
  const cost = page.getByLabel("Incremental monthly cost (USD)", {
    exact: true,
  });
  const row = page
    .getByRole("row")
    .filter({ hasText: "Value less recurring cost" })
    .getByRole("cell")
    .last();
  await page.getByLabel("Useful realization (%)", { exact: true }).fill("35");
  await cost.fill("15750");
  await expect(impact).toContainText("just covers recurring cost");
  await expect(impact).not.toContainText("falls short");
  await expect(row).toHaveText("$0");
  await expect(page.locator(".result output")).toHaveText("$0");
  await cost.fill("15750.49");
  await expect(impact).toContainText("falls short of recurring cost");
  await expect(row).toHaveText("-$0.49");
  await expect(page.locator(".result output")).toHaveText("-$0.49");
  await stage(page, "Decision brief").click();
  await expect(page.getByText(/-\$0\.49/).first()).toBeVisible();
});
