import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs/promises";
async function stage(page: Page, name: string) {
  await page
    .getByRole("navigation", { name: "Review stages" })
    .getByRole("button", { name, exact: true })
    .click();
}
async function decision(page: Page) {
  await stage(page, "Record decision");
  await page
    .getByRole("radio", { name: "Revise the candidate", exact: true })
    .check();
  await page
    .getByLabel("Rationale", { exact: true })
    .fill(
      "Complex quality fell from 92% to 80%; investigate before expansion.",
    );
  await page
    .getByLabel("What would change your decision?")
    .fill("New comparable complex cases meet the quality criteria.");
  await page
    .getByLabel("Next review owner role")
    .fill("Operations quality owner");
  await page.getByLabel("Next review date").fill("2027-01-15");
}
test("regression evidence, exact totals, source focus and keyboard stages", async ({
  page,
}, testInfo) => {
  const failures: string[] = [];
  page.on("pageerror", (error) => failures.push(error.message));
  await page.goto("/review");
  await expect(
    page.getByText("Authored example · synthetic data", { exact: true }),
  ).toBeVisible();
  const complex = page.getByRole("row").filter({
    has: page.getByRole("rowheader", { name: "complex Criteria unmet" }),
  });
  const desktopPath = testInfo.outputPath("review-desktop.png");
  await page.screenshot({
    path: desktopPath,
    fullPage: true,
  });
  await testInfo.attach("Desktop review", {
    path: desktopPath,
    contentType: "image/png",
  });
  await expect(complex).toContainText("92.0%");
  await expect(complex).toContainText("80.0%");
  await expect(complex).toContainText("-12.0 pp");
  await expect(complex).toContainText("100 / 100 eligible");
  await expect(complex).toContainText("0 unresolved");
  const overall = page.getByRole("row").filter({
    has: page.getByRole("rowheader", { name: "overall", exact: true }),
  });
  await expect(overall).toContainText("95.6%");
  await expect(overall).toContainText("96.2%");
  await expect(page.getByText("9,000 min", { exact: true })).toBeVisible();
  await expect(page.getByText("6,900 min", { exact: true })).toBeVisible();
  const source = complex.getByRole("button", {
    name: "View source pilot-data / m4",
    exact: true,
  });
  await source.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("heading", { level: 2 })).toBeFocused();
  await expect(dialog.locator(".cited")).toContainText("successful=80");
  await expect(dialog.locator(".cited")).toBeInViewport();
  const sourcePath = testInfo.outputPath("source-drawer.png");
  await page.screenshot({ path: sourcePath });
  await testInfo.attach("Source drawer", {
    path: sourcePath,
    contentType: "image/png",
  });
  await page.keyboard.press("Tab");
  await expect(
    dialog.getByRole("button", { name: "Close source" }),
  ).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(
    dialog.getByRole("button", { name: "Close source" }),
  ).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(
    dialog.getByRole("button", { name: "Close source" }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(source).toBeFocused();
  const assumptions = page
    .getByRole("navigation")
    .getByRole("button", { name: "Test assumptions" });
  await assumptions.focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("heading", { name: "Test assumptions", exact: true }),
  ).toBeFocused();
  expect(failures).toEqual([]);
});
test("scenario sensitivity, missing/invalid inputs, overflow and retained edits", async ({
  page,
}) => {
  await page.goto("/review");
  await stage(page, "Test assumptions");
  await expect(page.locator("output")).toHaveText("$6,000");
  await page.getByRole("button", { name: "Use 25% realization" }).click();
  await expect(page.locator("output")).toHaveText("-$750");
  await page.getByLabel("Monthly cases", { exact: true }).fill("");
  await expect(page.locator("output")).toHaveText("Not available");
  await expect(
    page.getByText(/Unknown assumptions: Monthly cases/),
  ).toBeVisible();
  await page.getByLabel("Monthly cases", { exact: true }).fill("-1");
  await expect(
    page.getByLabel("Monthly cases", { exact: true }),
  ).toHaveAttribute("aria-invalid", "true");
  await page.getByLabel("Monthly cases", { exact: true }).fill("40000");
  await page.getByLabel("Hourly value (USD)", { exact: true }).fill("1e308");
  await expect(page.locator("output")).toHaveText("Not available");
  await page.getByLabel("Hourly value (USD)", { exact: true }).fill("45");
  await stage(page, "Review evidence");
  await stage(page, "Test assumptions");
  await expect(
    page.getByLabel("Useful realization (%)", { exact: true }),
  ).toHaveValue("25");
  await page.getByLabel("Monthly cases", { exact: true }).fill("0");
  await expect(
    page.getByText(/Undefined with zero potential value/),
  ).toBeVisible();
});
test("human decision saves, exports full provenance, restores and invalidates after edits", async ({
  page,
}) => {
  await page.goto("/review");
  await stage(page, "Test assumptions");
  await page.getByRole("button", { name: "Use 25% realization" }).click();
  await decision(page);
  await expect(page.getByRole("radio", { name: /^Expand/ })).toBeDisabled();
  await page.getByRole("button", { name: "Save local draft" }).click();
  await expect(page.getByRole("status")).toContainText(
    "Saved locally: Revise the candidate",
  );
  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export JSON record" }).click();
  const download = await downloadEvent;
  const record = JSON.parse(
    await fs.readFile((await download.path())!, "utf8"),
  );
  expect(record.synthetic).toBe(true);
  expect(record.mode).toBe("scripted_example");
  expect(record.authored_review.provenance.model_id).toBeNull();
  expect(record.economics.value_less_incremental_cost).toBe(-750);
  expect(record.assumptions.realization_rate).toBe(0.25);
  expect(record.assumptions_changed_since_review).toBe(true);
  expect(record.evidence_snapshot.sources).toHaveLength(4);
  expect(record.binding.policy_version).toBe("1.0");
  expect(record.deterministic_checks.blocked_actions).toEqual(["expand"]);
  expect(record.quality.totals.candidate.successful).toBe(962);
  expect(record.unresolved_questions.length).toBeGreaterThan(0);
  await page.reload();
  await stage(page, "Record decision");
  await page.getByRole("button", { name: "Restore stored draft" }).click();
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue(
    record.decision.rationale,
  );
  await expect(
    page.getByRole("button", { name: "Export JSON record" }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Save local draft" }).click();
  await expect(page.getByRole("status")).toContainText("Saved locally");
  await stage(page, "Test assumptions");
  await page.getByRole("button", { name: "Use 40% realization" }).click();
  await stage(page, "Record decision");
  await expect(
    page.getByRole("button", { name: "Export JSON record" }),
  ).toBeDisabled();
  await page
    .getByRole("button", { name: "Clear stored draft and history" })
    .click();
  await expect(page.getByRole("status")).toContainText("Stored draft cleared");
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});
test("malformed, stale and blocked-action drafts cannot replace current work", async ({
  page,
}) => {
  await page.goto("/review");
  await decision(page);
  await page.getByRole("button", { name: "Save local draft" }).click();
  await expect(page.getByRole("status")).toContainText("Saved locally");
  const key = "ai-investment-lab:v1:quality-regression";
  const original = await page.evaluate(
    (key) => localStorage.getItem(key)!,
    key,
  );
  for (const mutation of ["version", "action", "malformed"]) {
    await page.evaluate(
      ({ key, original, mutation }) => {
        const record = JSON.parse(original);
        if (mutation === "version") record.binding.packet_version = "stale";
        if (mutation === "action") record.decision.action = "expand";
        localStorage.setItem(
          key,
          mutation === "malformed" ? "{bad json" : JSON.stringify(record),
        );
      },
      { key, original, mutation },
    );
    await page.getByRole("button", { name: "Restore stored draft" }).click();
    await expect(page.getByRole("status")).not.toContainText("Draft restored.");
    await expect(
      page.getByRole("radio", { name: "Revise the candidate", exact: true }),
    ).toBeChecked();
  }
});
test("storage failure preserves work and permits honest export", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new Error("Storage disabled");
    };
  });
  await page.goto("/review");
  await decision(page);
  await page.getByRole("button", { name: "Save local draft" }).click();
  await expect(page.getByRole("status")).toContainText(
    "Browser storage failed",
  );
  await expect(
    page.getByRole("button", { name: "Export JSON record" }),
  ).toBeEnabled();
  await expect(page.getByLabel("Rationale", { exact: true })).not.toBeEmpty();
});
test("required decision fields and invalid assumptions prevent a misleading record; unknown stays null", async ({
  page,
}) => {
  await page.goto("/review");
  await stage(page, "Record decision");
  await page.getByRole("button", { name: "Save local draft" }).click();
  await expect(
    page.getByRole("alert", { name: "Decision validation errors" }),
  ).toContainText("Choose a human action.");
  await expect(
    page.getByRole("alert", { name: "Decision validation errors" }),
  ).toBeFocused();
  await decision(page);
  await stage(page, "Test assumptions");
  await page.getByLabel("Useful realization (%)", { exact: true }).fill("101");
  await expect(
    page.getByLabel("Useful realization (%)", { exact: true }),
  ).toHaveAttribute("aria-invalid", "true");
  await stage(page, "Record decision");
  const rationaleReview = page.getByRole("region", {
    name: "Review rationale after scenario changes",
    exact: true,
  });
  const keepRationale = page.getByRole("button", {
    name: "Keep rationale for this scenario",
    exact: true,
  });
  await expect(rationaleReview).toBeVisible();
  await expect(rationaleReview).toContainText(
    "Correct invalid scenario inputs before affirming this rationale.",
  );
  await expect(keepRationale).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Save local draft" }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Export JSON record" }),
  ).toBeDisabled();
  expect(
    await page.evaluate(() =>
      localStorage.getItem("ai-investment-lab:v1:quality-regression"),
    ),
  ).toBeNull();
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue(
    "Complex quality fell from 92% to 80%; investigate before expansion.",
  );
  await stage(page, "Test assumptions");
  await page.getByLabel("Useful realization (%)", { exact: true }).fill("");
  await stage(page, "Record decision");
  await expect(rationaleReview).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Save local draft" }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Export JSON record" }),
  ).toBeDisabled();
  await expect(keepRationale).toBeEnabled();
  await keepRationale.click();
  await expect(rationaleReview).toHaveCount(0);
  await page.getByRole("button", { name: "Save local draft" }).click();
  await expect(page.getByRole("status")).toContainText("Saved locally");
  const record = await page.evaluate(() =>
    JSON.parse(
      localStorage.getItem("ai-investment-lab:v1:quality-regression")!,
    ),
  );
  expect(record.assumptions.realization_rate).toBeNull();
  expect(record.economics.status).toBe("unavailable");
  expect(record.rationale_affirmation.method).toBe("explicit_reaffirmation");
  expect(record.rationale_affirmation.scenario_fields.realization_rate).toBe(
    "",
  );
  await expect(page.getByRole("radio", { name: /^Expand/ })).toBeDisabled();
});
test("narrow layout confines overflow and all stages remain usable", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/review");
  for (const name of [
    "Review evidence",
    "Test assumptions",
    "Record decision",
  ]) {
    await stage(page, name);
    const screenshotPath = testInfo.outputPath(
      `mobile-${name.replaceAll(" ", "-")}.png`,
    );
    await page.screenshot({
      path: screenshotPath,
      fullPage: true,
    });
    await testInfo.attach(`Mobile: ${name}`, {
      path: screenshotPath,
      contentType: "image/png",
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await expect(page.getByRole("heading", { level: 2 }).first()).toBeVisible();
  }
  await decision(page);
  await page.getByRole("button", { name: "Save local draft" }).click();
  await expect(page.getByRole("status")).toContainText("Saved locally");
});
test("unapproved packets and private fixture paths are not served", async ({
  page,
  request,
}) => {
  await page.goto("/review?packet=unapproved-case");
  await expect(
    page.getByRole("heading", { name: "Review unavailable" }),
  ).toBeVisible();
  await page.goto("/review?packet=quality-regression&packet_version=outdated");
  await expect(
    page.getByRole("heading", { name: "Review unavailable" }),
  ).toBeVisible();
  for (const path of [
    "/evaluation/expected.private.json",
    "/evaluation/acceptance.json",
    "/data/demo/missing-evidence.json",
  ]) {
    const response = await request.get(path);
    expect(response.status()).toBe(404);
  }
});

test("errors identify their fields and restoration is reversible", async ({
  page,
}) => {
  await page.goto("/review");
  await stage(page, "Record decision");
  await page.getByRole("button", { name: "Save local draft" }).click();
  await page
    .getByRole("alert", { name: "Decision validation errors" })
    .getByRole("button", { name: "Add a rationale for your action." })
    .click();
  await expect(page.getByLabel("Rationale", { exact: true })).toBeFocused();
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(
    page.getByLabel("Rationale", { exact: true }),
  ).toHaveAccessibleDescription("Add a rationale for your action.");
  await decision(page);
  await page.getByRole("button", { name: "Save local draft" }).click();
  await expect(page.getByRole("status")).toContainText("Saved locally");
  await page
    .getByLabel("Rationale", { exact: true })
    .fill("My unsaved alternative rationale");
  await page.getByRole("button", { name: "Restore stored draft" }).click();
  await page.getByRole("button", { name: "Undo restore" }).click();
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue(
    "My unsaved alternative rationale",
  );
  await expect(
    page.getByRole("button", { name: "Export JSON record" }),
  ).toBeDisabled();
});
test("competing tabs cannot overwrite a newer draft; explicit reconciliation retains history", async ({
  page,
  context,
}) => {
  const second = await context.newPage();
  await page.goto("/review");
  await second.goto("/review");
  await decision(page);
  await decision(second);
  await second
    .getByLabel("Rationale", { exact: true })
    .fill("Second tab perspective");
  await page.getByRole("button", { name: "Save local draft" }).click();
  await expect(page.getByRole("status")).toContainText("Saved locally");
  await expect(second.getByRole("status")).toContainText("another tab");
  await second.getByRole("button", { name: "Save local draft" }).click();
  await expect(second.getByRole("status")).toContainText(
    "Browser storage failed",
  );
  await expect(second.getByLabel("Rationale", { exact: true })).toHaveValue(
    "Second tab perspective",
  );
  const key = "ai-investment-lab:v1:quality-regression";
  const original = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!),
    key,
  );
  expect(original.decision.rationale).not.toBe("Second tab perspective");
  await second.getByRole("button", { name: "Restore stored draft" }).click();
  await second.getByRole("button", { name: "Undo restore" }).click();
  await second.getByRole("button", { name: "Save local draft" }).click();
  await expect(second.getByRole("status")).toContainText("Saved locally");
  const current = await second.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!),
    key,
  );
  expect(current.decision.rationale).toBe("Second tab perspective");
  expect(current.previous_records).toHaveLength(1);
  expect(current.previous_records[0].decision).toEqual(original.decision);
});
test("edits while a save waits for its lock cannot produce a stale saved state", async ({
  page,
}) => {
  await page.goto("/review");
  await decision(page);
  await page.evaluate(async () => {
    await new Promise<void>((ready) => {
      void navigator.locks.request(
        "ai-investment-lab:v1:quality-regression",
        () => {
          ready();
          return new Promise<void>((release) => {
            (
              window as unknown as { releaseDraftLock: () => void }
            ).releaseDraftLock = release;
          });
        },
      );
    });
  });
  await page.getByRole("button", { name: "Save local draft" }).click();
  await expect(
    page.getByRole("button", { name: "Saving local draft…" }),
  ).toBeDisabled();
  await page
    .getByLabel("Rationale", { exact: true })
    .fill("Edited while the save waited");
  await page.evaluate(() =>
    (window as unknown as { releaseDraftLock: () => void }).releaseDraftLock(),
  );
  await expect(page.getByRole("status")).toContainText("Unsaved changes");
  expect(
    await page.evaluate(() =>
      localStorage.getItem("ai-investment-lab:v1:quality-regression"),
    ),
  ).toBeNull();
  await expect(
    page.getByRole("button", { name: "Export JSON record" }),
  ).toBeDisabled();
});
test("explicit check scopes do not conflate structural validity with semantics or human judgment", async ({
  page,
}) => {
  await page.goto("/review");
  await page.getByText("What these checks establish", { exact: true }).click();
  await expect(
    page.getByText(
      "Not independently evaluated. Findings are authored examples.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(
    page.getByText(
      "Not granted by these checks. You record your own judgment in the final stage.",
      { exact: true },
    ),
  ).toBeVisible();
});

test("browsers without locks preserve work and offer export instead of unsafe storage", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "locks", { get: () => undefined }),
  );
  await page.goto("/review");
  await decision(page);
  await page.getByRole("button", { name: "Save local draft" }).click();
  await expect(page.getByRole("status")).toContainText(
    "Safe browser storage is unavailable",
  );
  await expect(
    page.getByRole("button", { name: "Export JSON record" }),
  ).toBeEnabled();
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});
test("a blocked lock wait terminates and exposes recovery without discarding work", async ({
  page,
}) => {
  await page.goto("/review");
  await decision(page);
  await page.evaluate(async () => {
    await new Promise<void>((ready) => {
      void navigator.locks.request(
        "ai-investment-lab:v1:quality-regression",
        () => {
          ready();
          return new Promise<void>(() => {});
        },
      );
    });
  });
  await page.getByRole("button", { name: "Save local draft" }).click();
  await expect(page.getByRole("status")).toContainText(
    "Browser storage is busy in another tab",
    { timeout: 8000 },
  );
  await expect(
    page.getByRole("button", { name: "Export JSON record" }),
  ).toBeEnabled();
  await expect(page.getByLabel("Rationale", { exact: true })).not.toBeEmpty();
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});
