import {
  expect,
  test as base,
  type Page,
  type TestInfo,
} from "@playwright/test";
import fs from "node:fs/promises";
import regression from "../../data/demo/quality-regression.json" with { type: "json" };
import supported from "../../data/demo/supported-pilot.json" with { type: "json" };
import missing from "../../data/demo/missing-evidence.json" with { type: "json" };
import regressionReview from "../../data/example-reviews/quality-regression.json" with { type: "json" };
import supportedReview from "../../data/example-reviews/supported-pilot.json" with { type: "json" };
import missingReview from "../../data/example-reviews/missing-evidence.json" with { type: "json" };

// Public authored cases only. These browser checks are not model evaluation.
const cases = [
  {
    packet: regression,
    review: regressionReview,
    action: "Revise the candidate",
    entry: "Review this proposal",
    assessment: "Revise before broad expansion.",
  },
  {
    packet: supported,
    review: supportedReview,
    action: "Expand",
    entry: "Review the supported pilot",
    assessment: "A supervised next step is supported.",
  },
  {
    packet: missing,
    review: missingReview,
    action: "Test further",
    entry: "Inspect the missing evidence",
    assessment: "Complete the evidence before expansion.",
  },
];
type View = "Overview" | "Evidence" | "Value scenario" | "Decision brief";

// Abort any accidental dispatch before it reaches the server; fail the test even
// if the interface recovers. Viewing and editing this authored journey is local.
const test = base.extend<{ providerRequests: string[] }>({
  providerRequests: [
    async ({ page }, use) => {
      const requests: string[] = [];
      await page.route("**/api/review", async (route) => {
        requests.push(route.request().method());
        await route.abort();
      });
      await use(requests);
      expect(
        requests,
        "Authored navigation or typing dispatched a review",
      ).toEqual([]);
    },
    { auto: true },
  ],
});

async function view(page: Page, name: View) {
  const button = page
    .getByRole("navigation", { name: "Review views" })
    .getByRole("button", { name, exact: true });
  await button.click();
  await expect(button).toHaveAttribute("aria-current", /page|step/);
}

async function choose(page: Page, id: string) {
  await page.getByLabel("Example case", { exact: true }).selectOption(id);
  await expect(page).toHaveURL(new RegExp(`packet=${id}`));
}

async function fillDecision(page: Page, action: string, rationale: string) {
  await view(page, "Decision brief");
  await page.getByRole("radio", { name: action, exact: true }).check();
  await page.getByLabel("Rationale", { exact: true }).fill(rationale);
  await page
    .getByLabel("What would change your decision?")
    .fill("New comparable outcomes and complete work measurement.");
  await page
    .getByLabel("Next review owner role")
    .fill("Operations review owner");
  await page.getByLabel("Next review date").fill("2027-01-15");
}

async function capture(page: Page, testInfo: TestInfo, name: string) {
  const path = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path, fullPage: true });
  await testInfo.attach(name, { path, contentType: "image/png" });
}

async function noPageOverflow(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
}

async function downloadRecord(page: Page) {
  const downloaded = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Export JSON record", exact: true })
    .click();
  const file = await downloaded;
  return {
    name: file.suggestedFilename(),
    record: JSON.parse(await fs.readFile((await file.path())!, "utf8")),
  };
}

for (const { packet, review, entry, assessment } of cases) {
  test(`${packet.packet_id}: Overview explains the request before analysis, and canonical sources remain inspectable`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(`/?packet=${packet.packet_id}`);
    await expect(
      page.getByRole("heading", {
        name: "From AI pilot results to a decision you can defend.",
      }),
    ).toBeVisible();
    await expect(
      page.getByText("Decision requested", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(packet.decision.proposed_scope, { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("Current assessment", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: assessment, exact: true }),
    ).toBeVisible();
    await expect(
      page
        .getByRole("banner")
        .getByText("Authored example · synthetic data", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("radio", { name: "Live AI review", exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Request live review", exact: true }),
    ).toHaveCount(0);
    await expect(page.getByRole("table")).toHaveCount(0);
    await capture(page, testInfo, `${packet.packet_id}-desktop-overview`);

    await page.getByRole("button", { name: entry, exact: true }).click();
    await expect(
      page
        .getByRole("navigation", { name: "Review views" })
        .getByRole("button", { name: "Evidence", exact: true }),
    ).toHaveAttribute("aria-current", /page|step/);
    const source = page
      .getByRole("button", { name: "View source pilot-data / m4", exact: true })
      .first();
    await expect(source).toBeVisible();
    const comparison = page.getByRole("table", {
      name: "Quality, accepted outcomes, change and outcome coverage by case group",
      exact: true,
    });
    if (packet.packet_id === "quality-regression") {
      const complex = comparison
        .getByRole("row")
        .filter({ has: page.getByRole("rowheader", { name: /^Complex/ }) });
      await expect(complex).toContainText("92.0%");
      await expect(complex).toContainText("80.0%");
      await expect(complex).toContainText("-12.0 pp");
    } else if (packet.packet_id === "supported-pilot") {
      await expect(comparison).toContainText("97.0%");
      await expect(comparison).not.toContainText("Quality condition unmet");
    } else {
      const overall = comparison
        .getByRole("row")
        .filter({ has: page.getByRole("rowheader", { name: /^Overall/ }) });
      await expect(overall).toContainText("97.9%");
      await expect(overall).toContainText("96.0%");
      await expect(overall).toContainText("40 unresolved");
      await expect(
        page.getByRole("region", { name: "Total recorded staff work" }),
      ).toContainText("Unknown");
    }
    await capture(page, testInfo, `${packet.packet_id}-desktop-evidence`);
    await source.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog");
    const canonicalSource = packet.sources.find(
      (entry) => entry.id === "pilot-data",
    )!;
    const canonicalSpan = canonicalSource.spans.find(
      (entry) => entry.id === "m4",
    )!;
    await expect(dialog).toBeVisible();
    await expect(dialog.locator(".cited")).toContainText(canonicalSpan.text);
    await expect(dialog).toContainText(`Version ${canonicalSource.version}`);
    await expect(dialog.getByRole("heading", { level: 2 })).toBeFocused();
    await capture(page, testInfo, `${packet.packet_id}-desktop-source`);
    await page.keyboard.press("Escape");
    await expect(dialog).not.toBeVisible();
    await expect(source).toBeFocused();

    await view(page, "Decision brief");
    const expansion = page.getByRole("radio", { name: /^Expand/ });
    if (review.proposed_action === "expand")
      await expect(expansion).toBeEnabled();
    else await expect(expansion).toBeDisabled();
    await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue("");
    await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
  });
}

test("working views and case switches retain separate unsaved scenarios and human decisions", async ({
  page,
}) => {
  await page.goto("/");
  await view(page, "Value scenario");
  await page.getByLabel("Useful realization (%)", { exact: true }).fill("50");
  await expect(page.locator("output")).toHaveText("$10,500");
  await fillDecision(
    page,
    "Retain the current process",
    "Keep the approved process while the complex failures are investigated.",
  );
  const brief = page.getByRole("article", { name: "Decision brief preview" });
  await expect(brief).toContainText(
    "Keep the approved process while the complex failures are investigated.",
  );
  await expect(brief).toContainText("$10,500");
  await view(page, "Overview");
  await view(page, "Evidence");
  await view(page, "Decision brief");
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue(
    "Keep the approved process while the complex failures are investigated.",
  );
  await expect(
    page.getByRole("radio", {
      name: "Retain the current process",
      exact: true,
    }),
  ).toBeChecked();
  await choose(page, "supported-pilot");
  await fillDecision(
    page,
    "Expand",
    "Continue the supervised pilot in the same team with monitoring.",
  );
  await view(page, "Value scenario");
  await page.getByLabel("Useful realization (%)", { exact: true }).fill("30");
  await choose(page, "missing-evidence");
  await view(page, "Decision brief");
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue("");
  await page.goBack();
  await expect(page.getByLabel("Example case", { exact: true })).toHaveValue(
    "supported-pilot",
  );
  await view(page, "Decision brief");
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue(
    "Continue the supervised pilot in the same team with monitoring.",
  );
  await view(page, "Value scenario");
  await expect(
    page.getByLabel("Useful realization (%)", { exact: true }),
  ).toHaveValue("30");
  await choose(page, "quality-regression");
  await view(page, "Value scenario");
  await expect(
    page.getByLabel("Useful realization (%)", { exact: true }),
  ).toHaveValue("50");
  await view(page, "Decision brief");
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue(
    "Keep the approved process while the complex failures are investigated.",
  );
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});

test("typing updates the brief locally; recommendation adoption requires an explicit replacement of human edits", async ({
  page,
}) => {
  await page.goto("/");
  await view(page, "Decision brief");
  await expect(
    page.getByText(/Choose an action, explain why it fits this scope/),
  ).toBeVisible();
  await expect(
    page.getByText(/Typing does not run an AI review or adopt the assessment/),
  ).toBeVisible();
  await expect(
    page.getByText(/stores a valid record in this browser/),
  ).toBeVisible();
  await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
  await page
    .getByLabel("Rationale", { exact: true })
    .fill("My own rationale, before selecting an action.");
  const brief = page.getByRole("article", { name: "Decision brief preview" });
  await expect(brief).toContainText(
    "My own rationale, before selecting an action.",
  );
  await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Export JSON record", exact: true }),
  ).toBeDisabled();
  await fillDecision(
    page,
    "Retain the current process",
    "Human rationale to preserve.",
  );
  await page
    .getByRole("button", { name: "Use authored recommendation", exact: true })
    .click();
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue(
    "Human rationale to preserve.",
  );
  await expect(
    page.getByRole("radio", {
      name: "Retain the current process",
      exact: true,
    }),
  ).toBeChecked();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue(
    "Human rationale to preserve.",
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
  await expect(
    page.getByRole("radio", { name: "Revise the candidate", exact: true }),
  ).toBeChecked();
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue(
    regressionReview.action_rationale,
  );
  await expect(page.getByLabel("What would change your decision?")).toHaveValue(
    regressionReview.next_evidence.decision_change_condition,
  );
  await expect(page.getByLabel("Next review owner role")).toHaveValue(
    "Operations review owner",
  );
  await expect(page.getByLabel("Next review date")).toHaveValue("2027-01-15");
  await expect(
    page.getByRole("button", { name: "Export JSON record", exact: true }),
  ).toBeDisabled();
  await page
    .getByRole("button", { name: "Undo adoption", exact: true })
    .click();
  await expect(
    page.getByRole("radio", {
      name: "Retain the current process",
      exact: true,
    }),
  ).toBeChecked();
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue(
    "Human rationale to preserve.",
  );
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});

test("unknown and invalid scenarios survive Overview without clearing the independent quality restriction", async ({
  page,
}) => {
  await page.goto("/?packet=missing-evidence");
  await fillDecision(
    page,
    "Test further",
    "Complete unresolved outcomes and missing staff-work measurements.",
  );
  await view(page, "Value scenario");
  await page.getByLabel("Monthly cases", { exact: true }).fill("");
  await expect(page.locator("output")).toHaveText("Not available");
  await expect(
    page.getByText(/Unknown assumptions: Monthly cases/),
  ).toBeVisible();
  await view(page, "Overview");
  await view(page, "Value scenario");
  await expect(page.getByLabel("Monthly cases", { exact: true })).toHaveValue(
    "",
  );
  await view(page, "Decision brief");
  await expect(page.getByRole("radio", { name: /^Expand/ })).toBeDisabled();
  const rationaleReview = page.getByRole("region", {
    name: "Review rationale after scenario changes",
    exact: true,
  });
  const keepRationale = page.getByRole("button", {
    name: "Keep rationale for this scenario",
    exact: true,
  });
  await expect(rationaleReview).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Save local draft", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Export JSON record", exact: true }),
  ).toBeDisabled();
  await expect(keepRationale).toBeEnabled();
  await keepRationale.click();
  await expect(rationaleReview).toHaveCount(0);
  await page
    .getByRole("button", { name: "Save local draft", exact: true })
    .click();
  await expect(page.locator(".save-status")).toContainText("Saved locally");
  const { record } = await downloadRecord(page);
  expect(record.assumptions.monthly_cases).toBeNull();
  expect(record.economics.status).toBe("unavailable");
  expect(record.rationale_affirmation.method).toBe("explicit_reaffirmation");
  expect(record.rationale_affirmation.scenario_fields.monthly_cases).toBe("");
  expect(record.quality.totals.candidate.unresolved).toBe(40);
  expect(record.quality.totals.candidate.coverage_rate).toBe(0.96);
  expect(record.human_work.totals.candidate.total_minutes).toBeNull();
  await view(page, "Value scenario");
  await page.getByLabel("Monthly cases", { exact: true }).fill("-1");
  await expect(
    page.getByLabel("Monthly cases", { exact: true }),
  ).toHaveAttribute("aria-invalid", "true");
  await view(page, "Overview");
  await view(page, "Decision brief");
  await expect(rationaleReview).toBeVisible();
  await expect(rationaleReview).toContainText(
    "Correct invalid scenario inputs before affirming this rationale.",
  );
  await expect(keepRationale).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Save local draft", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Export JSON record", exact: true }),
  ).toBeDisabled();
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue(
    "Complete unresolved outcomes and missing staff-work measurements.",
  );
  await expect(page.getByRole("radio", { name: /^Expand/ })).toBeDisabled();
  const retained = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("ai-investment-lab:v1:missing-evidence")!),
  );
  expect(retained.assumptions.monthly_cases).toBeNull();
  expect(retained.rationale_affirmation).toEqual(record.rationale_affirmation);
});

for (const { packet, review, action } of cases) {
  test(`${packet.packet_id}: narrow connected journey exports the selected case, edited scenario and human choice`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/?packet=${packet.packet_id}`);
    await noPageOverflow(page);
    await capture(page, testInfo, `${packet.packet_id}-narrow-overview`);
    await view(page, "Evidence");
    await noPageOverflow(page);
    for (const coverage of await page.locator("td.journey-coverage").all()) {
      await expect(
        coverage.getByText("Outcome coverage", { exact: true }),
      ).toBeVisible();
    }
    expect(
      await page
        .locator(".journey-count, .journey-coverage small")
        .evaluateAll((nodes) =>
          nodes.every(
            (node) => parseFloat(getComputedStyle(node).fontSize) >= 14,
          ),
        ),
    ).toBe(true);
    await capture(page, testInfo, `${packet.packet_id}-narrow-evidence`);
    const source = page
      .getByRole("button", { name: "View source pilot-data / m4", exact: true })
      .first();
    await source.click();
    await expect(page.getByRole("dialog").locator(".cited")).toBeVisible();
    await noPageOverflow(page);
    await capture(page, testInfo, `${packet.packet_id}-narrow-source`);
    await page.keyboard.press("Escape");
    await expect(source).toBeFocused();
    await view(page, "Value scenario");
    await page.getByLabel("Useful realization (%)", { exact: true }).fill("50");
    await expect(page.locator("output")).toHaveText("$10,500");
    await noPageOverflow(page);
    await capture(page, testInfo, `${packet.packet_id}-narrow-scenario`);
    const rationale = `Human review of ${packet.packet_id}: keep the next step within the measured scope.`;
    await fillDecision(page, action, rationale);
    const brief = page.getByRole("article", { name: "Decision brief preview" });
    await expect(brief).toContainText(rationale);
    await expect(brief).toContainText(packet.decision.proposed_scope);
    await expect(brief).toContainText("$10,500");
    await noPageOverflow(page);
    await capture(page, testInfo, `${packet.packet_id}-narrow-decision`);
    await page
      .getByRole("button", { name: "Save local draft", exact: true })
      .click();
    await expect(page.locator(".save-status")).toContainText("Saved locally");
    const { name, record } = await downloadRecord(page);
    expect(name).toBe(`${packet.packet_id}-decision.json`);
    expect(record.mode).toBe("scripted_example");
    expect(record.synthetic).toBe(true);
    expect(record.binding.packet_id).toBe(packet.packet_id);
    expect(record.binding.packet_version).toBe(packet.packet_version);
    expect(record.binding.content_digest).toMatch(/^[a-f0-9]{64}$/);
    expect(record.binding.review.run_id).toBe(review.provenance.run_id);
    expect(record.binding.source_versions).toEqual(
      packet.sources.map(({ id, version }) => ({ id, version })),
    );
    expect(record.evidence_snapshot).toEqual(packet);
    expect(record.authored_review).toEqual(review);
    expect(record.live_run).toBeUndefined();
    expect(record.decision.rationale).toBe(rationale);
    expect(record.decision.action).toBe(review.proposed_action);
    expect(record.assumptions.realization_rate).toBe(0.5);
    expect(record.economics.value_less_incremental_cost).toBe(10500);
    expect(record.assumptions_changed_since_review).toBe(true);
    await testInfo.attach(`${packet.packet_id}-export.json`, {
      body: JSON.stringify(record, null, 2),
      contentType: "application/json",
    });
    await view(page, "Overview");
    await view(page, "Decision brief");
    await expect(
      page.getByRole("button", { name: "Export JSON record", exact: true }),
    ).toBeEnabled();
    await page
      .getByLabel("Rationale", { exact: true })
      .fill(`${rationale} Edited after save.`);
    await expect(
      page.getByRole("button", { name: "Export JSON record", exact: true }),
    ).toBeDisabled();
  });
}

test("reload returns to Overview and restores a saved bound draft only on explicit request", async ({
  page,
}) => {
  await page.goto("/?packet=supported-pilot");
  await view(page, "Value scenario");
  await page.getByLabel("Useful realization (%)", { exact: true }).fill("25");
  await fillDecision(
    page,
    "Expand",
    "Continue only the scoped supervised pilot.",
  );
  await page
    .getByRole("button", { name: "Save local draft", exact: true })
    .click();
  await expect(page.locator(".save-status")).toContainText("Saved locally");
  await page.reload();
  await expect(
    page.getByRole("heading", {
      name: "From AI pilot results to a decision you can defend.",
    }),
  ).toBeVisible();
  await view(page, "Decision brief");
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue("");
  await page
    .getByRole("button", { name: "Restore stored draft", exact: true })
    .click();
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue(
    "Continue only the scoped supervised pilot.",
  );
  await expect(
    page.getByRole("button", { name: "Export JSON record", exact: true }),
  ).toBeDisabled();
  await view(page, "Overview");
  await view(page, "Value scenario");
  await expect(
    page.getByLabel("Useful realization (%)", { exact: true }),
  ).toHaveValue("25");
});

test("Overview navigation and edits during a queued save cannot publish an obsolete draft", async ({
  page,
}) => {
  const key = "ai-investment-lab:v1:quality-regression";
  await page.goto("/");
  await fillDecision(
    page,
    "Revise the candidate",
    "Rationale before the queued save.",
  );
  await page.evaluate(async (key) => {
    await new Promise<void>((ready) => {
      void navigator.locks.request(key, async () => {
        ready();
        await new Promise<void>((release) => {
          (
            window as unknown as { releaseDraftLock: () => void }
          ).releaseDraftLock = release;
        });
      });
    });
  }, key);
  await page
    .getByRole("button", { name: "Save local draft", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Saving local draft…", exact: true }),
  ).toBeDisabled();
  await view(page, "Overview");
  await view(page, "Decision brief");
  await page
    .getByLabel("Rationale", { exact: true })
    .fill("New human rationale after returning from Overview.");
  await page.evaluate(async (key) => {
    (window as unknown as { releaseDraftLock: () => void }).releaseDraftLock();
    // Queue after the pending write, so the assertions observe its completion.
    await navigator.locks.request(key, () => undefined);
  }, key);
  await expect(page.locator(".save-status")).toContainText("Unsaved changes");
  expect(
    await page.evaluate((key) => localStorage.getItem(key), key),
  ).toBeNull();
  await expect(
    page.getByRole("button", { name: "Export JSON record", exact: true }),
  ).toBeDisabled();
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue(
    "New human rationale after returning from Overview.",
  );
  await expect(
    page.getByRole("article", { name: "Decision brief preview" }),
  ).toContainText("New human rationale after returning from Overview.");
});

test("connected restore rejects changed evidence and review bindings without replacing current human work", async ({
  page,
}) => {
  const key = "ai-investment-lab:v1:quality-regression";
  await page.goto("/");
  await fillDecision(
    page,
    "Revise the candidate",
    "Previously saved rationale.",
  );
  await page
    .getByRole("button", { name: "Save local draft", exact: true })
    .click();
  await expect(page.locator(".save-status")).toContainText("Saved locally");
  const original = await page.evaluate(
    (key) => localStorage.getItem(key)!,
    key,
  );
  await fillDecision(
    page,
    "Retain the current process",
    "Keep my new unsaved judgment.",
  );

  for (const mutation of ["evidence", "review"] as const) {
    await page.evaluate(
      ({ key, original, mutation }) => {
        const record = JSON.parse(original);
        if (mutation === "evidence")
          record.binding.content_digest = "0".repeat(64);
        else record.binding.review.run_id = "example-from-a-different-review";
        localStorage.setItem(key, JSON.stringify(record));
      },
      { key, original, mutation },
    );
    await view(page, "Overview");
    await view(page, "Decision brief");
    await page
      .getByRole("button", { name: "Restore stored draft", exact: true })
      .click();
    await expect(page.locator(".save-status")).toContainText(
      "different evidence, review, or policy version",
    );
    await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue(
      "Keep my new unsaved judgment.",
    );
    await expect(
      page.getByRole("radio", {
        name: "Retain the current process",
        exact: true,
      }),
    ).toBeChecked();
    await expect(
      page.getByRole("button", { name: "Export JSON record", exact: true }),
    ).toBeDisabled();
  }
});
