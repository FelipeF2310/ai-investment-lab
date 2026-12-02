import { expect, test as base, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import missingPacket from "../../data/demo/missing-evidence.json" with { type: "json" };
import missingReview from "../../data/example-reviews/missing-evidence.json" with { type: "json" };
import policy from "../../config/demo-policy-v1.json" with { type: "json" };

// Public authored cases. These reproduce observed walkthrough defects; they
// do not assess a model or dispatch an application-provider request.
const test = base.extend<{ noProviderRequests: void }>({
  noProviderRequests: [
    async ({ page }, use) => {
      const requests: string[] = [];
      await page.route("**/api/review", async (route) => {
        requests.push(route.request().method());
        await route.abort();
      });
      await use();
      expect(
        requests,
        "Local rationale review must not dispatch AI review",
      ).toEqual([]);
    },
    { auto: true },
  ],
});
const rationale25 =
  "At 25% useful realization the scenario is -$750/month; decline broad expansion because complex quality regresses.";
const rationale40 =
  "At 40%, modeled value is $6,000/month; the complex quality decline still blocks broad expansion.";
const key = (id = "quality-regression") => `ai-investment-lab:v1:${id}`;
const reviewRegion = (page: Page) =>
  page.getByRole("region", {
    name: "Review rationale after scenario changes",
    exact: true,
  });
const saveButton = (page: Page) =>
  page.getByRole("button", { name: "Save local draft", exact: true });
const exportButton = (page: Page) =>
  page.getByRole("button", { name: "Export JSON record", exact: true });

async function view(
  page: Page,
  name: "Overview" | "Evidence" | "Value scenario" | "Decision brief",
) {
  await page
    .getByRole("navigation", { name: "Review views" })
    .getByRole("button", { name, exact: true })
    .click();
}
async function scenario(page: Page, rate: string) {
  await view(page, "Value scenario");
  await page.getByLabel("Useful realization (%)", { exact: true }).fill(rate);
}
async function decision(
  page: Page,
  rationale = rationale25,
  action = "Revise the candidate",
) {
  await view(page, "Decision brief");
  await page.getByRole("radio", { name: action, exact: true }).check();
  await page.getByLabel("Rationale", { exact: true }).fill(rationale);
  await page
    .getByLabel("What would change your decision?")
    .fill(
      "Comparable new outcomes, complete work measurements and verified useful capacity.",
    );
  await page
    .getByLabel("Next review owner role")
    .fill("Operations quality owner");
  await page.getByLabel("Next review date").fill("2027-01-15");
}
async function save(page: Page) {
  await saveButton(page).click();
  await expect(page.locator(".save-status")).toContainText("Saved locally");
  await expect(exportButton(page)).toBeEnabled();
}
async function stored(page: Page, id = "quality-regression") {
  return page.evaluate(
    (storageKey) => JSON.parse(localStorage.getItem(storageKey)!),
    key(id),
  );
}
async function exported(page: Page) {
  const pending = page.waitForEvent("download");
  await exportButton(page).click();
  const download = await pending;
  return JSON.parse(await readFile((await download.path())!, "utf8"));
}
async function blocked(page: Page, id = "quality-regression") {
  const before = await page.evaluate(
    (storageKey) => localStorage.getItem(storageKey),
    key(id),
  );
  await expect(reviewRegion(page)).toBeVisible();
  await expect(exportButton(page)).toBeDisabled();
  // Either disabled submit or explicit validation may implement the guard.
  if (await saveButton(page).isEnabled()) await saveButton(page).click();
  expect(
    await page.evaluate(
      (storageKey) => localStorage.getItem(storageKey),
      key(id),
    ),
  ).toBe(before);
  await expect(exportButton(page)).toBeDisabled();
}
async function reaffirm(page: Page) {
  await page
    .getByRole("button", {
      name: "Keep rationale for this scenario",
      exact: true,
    })
    .click();
  await expect(reviewRegion(page)).toHaveCount(0);
}

test("25% to 40% preserves rationale, exposes both scenarios and blocks a new record until explicit reaffirmation", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await scenario(page, "25");
  await decision(page);
  await save(page);
  const first = await stored(page);
  expect(first.economics.value_less_incremental_cost).toBe(-750);
  expect(first.rationale_affirmation.scenario_fields.realization_rate).toBe(
    "25",
  );
  await scenario(page, "40");
  await view(page, "Decision brief");
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue(
    rationale25,
  );
  await blocked(page);
  const region = reviewRegion(page);
  const realization = region
    .getByRole("row")
    .filter({ hasText: "Useful realization (%)" });
  await expect(realization.getByRole("cell")).toHaveText(["25", "40"]);
  await expect(region).toContainText(/[-−]\$750/);
  await expect(region).toContainText("$6,000");
  await page
    .getByLabel("Next review owner role")
    .fill("Finance and operations");
  await blocked(page);
  await testInfo.attach("rationale-review-sign-change", {
    body: await page.screenshot({ fullPage: true }),
    contentType: "image/png",
  });
  await page.setViewportSize({ width: 390, height: 844 });
  const narrowLayout = await region.evaluate((element) => ({
    pageWidth: document.documentElement.scrollWidth,
    viewport: window.innerWidth,
    cells: Array.from(element.querySelectorAll("th, td"), (cell) => {
      const bounds = cell.getBoundingClientRect();
      return { left: bounds.left, right: bounds.right };
    }),
  }));
  expect(narrowLayout.pageWidth).toBeLessThanOrEqual(narrowLayout.viewport);
  for (const cell of narrowLayout.cells) {
    expect(cell.left).toBeGreaterThanOrEqual(0);
    expect(cell.right).toBeLessThanOrEqual(narrowLayout.viewport);
  }
  await testInfo.attach("narrow-rationale-review-sign-change", {
    body: await region.screenshot(),
    contentType: "image/png",
  });
  await reaffirm(page);
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue(
    rationale25,
  );
  await save(page);
  const record = await exported(page);
  expect(record.assumptions.realization_rate).toBe(0.4);
  expect(record.economics.value_less_incremental_cost).toBe(6000);
  expect(record.decision.rationale).toBe(rationale25);
  expect(record.rationale_affirmation).toMatchObject({
    version: "1.0",
    rationale: rationale25,
    method: "explicit_reaffirmation",
    scenario_fields: { realization_rate: "40" },
  });
  expect(record.previous_records).toHaveLength(1);
  expect(
    record.previous_records[0].rationale_affirmation.scenario_fields
      .realization_rate,
  ).toBe("25");
  expect(record.previous_records[0].economics.value_less_incremental_cost).toBe(
    -750,
  );
});

test("editing rationale reconciles the new scenario without adopting the assessment or changing the chosen action", async ({
  page,
}) => {
  await page.goto("/");
  await scenario(page, "25");
  await decision(page, rationale25, "Retain the current process");
  await scenario(page, "40");
  await view(page, "Decision brief");
  await blocked(page);
  await page.getByLabel("Rationale", { exact: true }).fill(rationale40);
  await expect(reviewRegion(page)).toHaveCount(0);
  await expect(
    page.getByRole("radio", {
      name: "Retain the current process",
      exact: true,
    }),
  ).toBeChecked();
  await save(page);
  const record = await exported(page);
  expect(record.decision.rationale).toBe(rationale40);
  expect(record.rationale_affirmation.method).toBe("rationale_updated");
  expect(record.rationale_affirmation.scenario_fields.realization_rate).toBe(
    "40",
  );
  expect(record.economics.value_less_incremental_cost).toBe(6000);
});

test("reload, explicit restore, undo restore and undo adoption preserve affirmation state", async ({
  page,
}) => {
  await page.goto("/");
  await scenario(page, "25");
  await decision(page);
  await save(page);
  await scenario(page, "40");
  await view(page, "Decision brief");
  await blocked(page);
  await page
    .getByRole("button", { name: "Restore stored draft", exact: true })
    .click();
  await expect(reviewRegion(page)).toHaveCount(0);
  await expect(exportButton(page)).toBeDisabled();
  await page.getByRole("button", { name: "Undo restore", exact: true }).click();
  await blocked(page);
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue(
    rationale25,
  );
  await page
    .getByRole("button", { name: "Use authored recommendation", exact: true })
    .click();
  await page
    .getByRole("button", {
      name: "Replace with authored recommendation",
      exact: true,
    })
    .click();
  await expect(reviewRegion(page)).toHaveCount(0);
  await page
    .getByRole("button", { name: "Undo adoption", exact: true })
    .click();
  await blocked(page);
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue(
    rationale25,
  );
  await page.reload();
  await view(page, "Decision brief");
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue("");
  await page
    .getByRole("button", { name: "Restore stored draft", exact: true })
    .click();
  await expect(reviewRegion(page)).toHaveCount(0);
  await scenario(page, "25");
  await view(page, "Decision brief");
  await save(page);
  expect(
    (await exported(page)).rationale_affirmation.scenario_fields
      .realization_rate,
  ).toBe("25");
});

test("working views and per-case navigation preserve pending rationale review independently", async ({
  page,
}) => {
  await page.goto("/");
  await scenario(page, "25");
  await decision(page);
  await scenario(page, "40");
  await view(page, "Overview");
  await view(page, "Evidence");
  await view(page, "Decision brief");
  await blocked(page);
  await page
    .getByLabel("Example case", { exact: true })
    .selectOption("supported-pilot");
  await scenario(page, "33");
  await decision(page, "Continue only a monitored same-team pilot.", "Expand");
  await expect(reviewRegion(page)).toHaveCount(0);
  await save(page);
  await page
    .getByLabel("Example case", { exact: true })
    .selectOption("quality-regression");
  await view(page, "Decision brief");
  await blocked(page);
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue(
    rationale25,
  );
  expect(
    (await stored(page, "supported-pilot")).rationale_affirmation
      .scenario_fields.realization_rate,
  ).toBe("33");
  expect(
    await page.evaluate(
      (storageKey) => localStorage.getItem(storageKey),
      key(),
    ),
  ).toBeNull();
});

test("a legacy record without affirmation restores text and assumptions but cannot silently become newly affirmed", async ({
  page,
}) => {
  await page.goto("/");
  await scenario(page, "25");
  await decision(page);
  await save(page);
  await page.evaluate((storageKey) => {
    const old = JSON.parse(localStorage.getItem(storageKey)!);
    delete old.rationale_affirmation;
    localStorage.setItem(storageKey, JSON.stringify(old));
  }, key());
  await page.reload();
  await view(page, "Decision brief");
  await page
    .getByRole("button", { name: "Restore stored draft", exact: true })
    .click();
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue(
    rationale25,
  );
  await blocked(page);
  await reaffirm(page);
  await save(page);
  const record = await exported(page);
  expect(record.assumptions.realization_rate).toBe(0.25);
  expect(record.rationale_affirmation.method).toBe("explicit_reaffirmation");
  expect(record.previous_records[0].rationale_affirmation).toBeUndefined();
});

const exactProposal =
  "Expand the candidate throughout the same team based on the available quality and speed figures.";
test("missing evidence carries the actual expansion request across views while keeping the authored test-more assessment distinct", async ({
  page,
}, testInfo) => {
  expect(
    missingPacket.sources
      .find((source) => source.id === "proposal")!
      .spans.find((span) => span.id === "p1")!.text,
  ).toBe(exactProposal);
  expect(missingPacket.decision.proposed_scope).toMatch(/^Expand/);
  expect(missingReview.proposed_action).toBe("test_more");
  await page.goto("/?packet=missing-evidence");
  await expect(
    page.getByText(missingPacket.decision.proposed_scope, { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", {
      name: "Complete the evidence before expansion.",
      exact: true,
    }),
  ).toBeVisible();
  await view(page, "Evidence");
  await expect(
    page
      .locator(".journey-request")
      .getByText(missingPacket.decision.proposed_scope, { exact: true }),
  ).toBeVisible();
  const scopeClaim = page
    .locator("details")
    .filter({ has: page.locator("summary").filter({ hasText: /^scope/i }) });
  await scopeClaim.locator("summary").click();
  await scopeClaim
    .getByRole("button", { name: "View source proposal / p1", exact: true })
    .click();
  await expect(page.getByRole("dialog").locator(".cited")).toContainText(
    exactProposal,
  );
  await page.keyboard.press("Escape");
  await view(page, "Decision brief");
  await expect(
    page.getByRole("article", { name: "Decision brief preview" }),
  ).toContainText(missingPacket.decision.proposed_scope);
  await expect(page.getByRole("radio", { name: /^Expand/ })).toBeDisabled();
  await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue("");
  await page.setViewportSize({ width: 390, height: 844 });
  await testInfo.attach("missing-evidence-proposal-and-human-decision", {
    body: await page.screenshot({ fullPage: true }),
    contentType: "image/png",
  });
});

test("the exact old missing-evidence scope draft can be recovered without weakening arbitrary evidence binding", async ({
  page,
}) => {
  await page.goto("/?packet=missing-evidence");
  const rationale =
    "Resolve the forty missing outcomes before reconsidering the proposed expansion.";
  await decision(page, rationale, "Test further");
  await save(page);
  const historical = await stored(page, "missing-evidence");
  const oldPacket = structuredClone(missingPacket);
  oldPacket.decision.proposed_scope =
    "A further supervised pilot in the same service team and eligible population.";
  historical.binding.content_digest = createHash("sha256")
    .update(
      JSON.stringify({ packet: oldPacket, review: missingReview, policy }),
    )
    .digest("hex");
  historical.evidence_snapshot = oldPacket;
  delete historical.rationale_affirmation;
  await page.evaluate(
    ({ storageKey, value }) =>
      localStorage.setItem(storageKey, JSON.stringify(value)),
    { storageKey: key("missing-evidence"), value: historical },
  );
  await page.reload();
  await view(page, "Decision brief");
  await page
    .getByRole("button", { name: "Restore stored draft", exact: true })
    .click();
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue(
    rationale,
  );
  await expect(
    page.getByRole("article", { name: "Decision brief preview" }),
  ).toContainText(missingPacket.decision.proposed_scope);
  await blocked(page, "missing-evidence");
  await reaffirm(page);
  await save(page);
  const record = await exported(page);
  expect(record.binding.content_digest).not.toBe(
    historical.binding.content_digest,
  );
  expect(record.evidence_snapshot.decision.proposed_scope).toBe(
    missingPacket.decision.proposed_scope,
  );
  expect(record.previous_records.at(-1).binding.content_digest).toBe(
    historical.binding.content_digest,
  );
  expect(
    record.previous_records.at(-1).evidence_snapshot.decision.proposed_scope,
  ).toBe(oldPacket.decision.proposed_scope);
  await page.evaluate((storageKey) => {
    const tampered = JSON.parse(localStorage.getItem(storageKey)!);
    tampered.binding.content_digest = "unrelated-new-evidence";
    localStorage.setItem(storageKey, JSON.stringify(tampered));
  }, key("missing-evidence"));
  await page.reload();
  await decision(page, "Keep this unsaved human draft.", "Test further");
  await page
    .getByRole("button", { name: "Restore stored draft", exact: true })
    .click();
  await expect(page.locator(".save-status")).toContainText(
    "different evidence",
  );
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue(
    "Keep this unsaved human draft.",
  );
});
