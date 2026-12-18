import { test, expect, type Page, type Route } from "@playwright/test";
import fs from "node:fs/promises";
import { createHash } from "node:crypto";
import regression from "../../data/demo/quality-regression.json" with { type: "json" };
import supported from "../../data/demo/supported-pilot.json" with { type: "json" };
import missing from "../../data/demo/missing-evidence.json" with { type: "json" };
import type { Review } from "../lib/domain";
import type { LiveRequest, LiveResult } from "../lib/domain/live-review";

const packets = {
  "quality-regression": regression,
  "supported-pilot": supported,
  "missing-evidence": missing,
};
const key = (id: string) => `ai-investment-lab:v1:${id}`;
const stage = async (page: Page, name: string) =>
  page
    .getByRole("navigation", { name: "Review stages" })
    .getByRole("button", { name, exact: true })
    .click();
const choose = async (page: Page, id: string) => {
  await page.getByLabel("Example case", { exact: true }).selectOption(id);
  await expect(page).toHaveURL(new RegExp(`packet=${id}`));
};
async function fillDecision(
  page: Page,
  rationale: string,
  action = "Test further",
) {
  await stage(page, "Record decision");
  await page.getByRole("radio", { name: action, exact: true }).check();
  await page.getByLabel("Rationale", { exact: true }).fill(rationale);
  await page
    .getByLabel("What would change your decision?")
    .fill("Complete comparable evidence and agreed monitoring conditions.");
  await page.getByLabel("Next review owner role").fill("Operations owner");
  await page.getByLabel("Next review date").fill("2027-01-15");
}
async function save(page: Page) {
  await page
    .getByRole("button", { name: "Save local draft", exact: true })
    .click();
  await expect(page.locator(".save-status")).toContainText("Saved locally");
}
async function downloadRecord(page: Page) {
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Export JSON record", exact: true })
    .click();
  return JSON.parse(
    await fs.readFile((await (await download).path())!, "utf8"),
  );
}
function controlled(
  request: LiveRequest,
  runId: string,
): Extract<LiveResult, { status: "ready" }> {
  const packet = packets[request.binding.packet_id as keyof typeof packets];
  const review: Review = {
    schema_version: "1.0",
    packet_id: packet.packet_id,
    packet_version: packet.packet_version,
    findings: packet.claims.map((claim, index) => ({
      id: `controlled-${index}`,
      claim_id: claim.id,
      status: "needs_domain_review",
      materiality: "material",
      explanation: "Controlled browser output; not live model evidence.",
      supports: [],
      contradicts: [],
      missing_evidence: ["Human assessment remains necessary."],
    })),
    proposed_action: "test_more",
    action_rationale: `Controlled case result ${runId}; no measured model claim.`,
    next_evidence: {
      uncertainty: "Support",
      evidence_needed: "Human review",
      decision_change_condition: "Supported evidence",
      owner_role: "Operations",
    },
    unresolved_questions: ["This is a deterministic browser double."],
    provenance: {
      mode: "live_model",
      model_id: "controlled-browser-double",
      prompt_version: request.binding.prompt_version,
      run_id: runId,
    },
  };
  const run = {
    run_id: runId,
    request_id: request.request_id,
    binding: request.binding,
    status: "ready" as const,
    provider: "openai" as const,
    requested_model: "controlled-browser-double",
    started_at: "2026-12-02T00:00:00.000Z",
    ended_at: "2026-12-02T00:00:00.100Z",
    elapsed_ms: 100,
    max_calls: 2 as const,
    timeout_ms: 30000,
    max_output_tokens: 4000,
    attempts: [
      {
        kind: "initial" as const,
        raw_output: JSON.stringify(review),
        review,
        checks: {
          schema: "valid" as const,
          references: "resolved" as const,
          policy: "compliant" as const,
          semantic_support: "not_evaluated" as const,
          errors: [],
        },
        provider_response_id: `response-${runId}`,
        model_id: "controlled-browser-double",
        usage: { input_tokens: 20, output_tokens: 30, total_tokens: 50 },
        elapsed_ms: 100,
        error_code: null,
      },
    ],
  };
  return {
    request_version: "1.0",
    request_id: request.request_id,
    status: "ready",
    review,
    run,
    content_digest: createHash("sha256")
      .update(JSON.stringify({ review, run }))
      .digest("hex"),
  };
}
const fulfill = async (route: Route, result: LiveResult) =>
  route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify(result),
  });

test("supported pilot is positive only for its scope, with usable sources, assumptions and decision export", async ({
  page,
}, testInfo) => {
  await page.goto("/review?packet=supported-pilot&packet_version=1.0");
  await expect(page.getByLabel("Example case", { exact: true })).toHaveValue(
    "supported-pilot",
  );
  await expect(
    page.getByRole("heading", {
      name: "The supplied evidence supports a supervised next step",
    }),
  ).toBeVisible();
  await expect(
    page.getByText("Broad expansion unsupported", { exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByText(
      "Quality criteria remain unmet. Modeled value does not override them.",
      { exact: true },
    ),
  ).toHaveCount(0);
  const complex = page.getByRole("row").filter({
    has: page.getByRole("rowheader", { name: "complex", exact: true }),
  });
  await expect(complex).toContainText("97.0%");
  await expect(complex).not.toContainText("Criteria unmet");
  await expect(complex).not.toHaveClass(/risk-row/);
  await expect(page.locator("aside")).not.toContainText(
    "Revise before broad expansion",
  );
  await expect(page.locator("aside")).not.toContainText(
    "Demonstration criteria are unmet",
  );
  await expect(
    page.locator("aside").getByRole("heading", { name: "Expand", exact: true }),
  ).toBeVisible();
  const overall = page.getByRole("row").filter({
    has: page.getByRole("rowheader", { name: "overall", exact: true }),
  });
  await expect(overall).toContainText("979 / 1,000 observed");
  await expect(overall).toContainText("100.0% coverage");
  await complex
    .getByRole("button", { name: "View source pilot-data / m4", exact: true })
    .click();
  await expect(page.getByRole("dialog").locator(".cited")).toContainText(
    "successful=97",
  );
  await page.keyboard.press("Escape");
  const path = testInfo.outputPath("supported-pilot.png");
  await page.screenshot({ path, fullPage: true });
  await testInfo.attach("Supported pilot with bounded positive assessment", {
    path,
    contentType: "image/png",
  });
  await stage(page, "Test assumptions");
  await expect(page.locator("output")).toHaveText("$6,000");
  await expect(page.getByText(/Quality criteria remain unmet/)).toHaveCount(0);
  await fillDecision(
    page,
    "Extend only the supervised pilot in the same team; monitor all groups.",
    "Expand",
  );
  await expect(
    page.getByRole("radio", { name: "Expand", exact: true }),
  ).toBeEnabled();
  await save(page);
  const record = await downloadRecord(page);
  expect(record.binding.packet_id).toBe("supported-pilot");
  expect(record.evidence_snapshot.decision.proposed_scope).toContain(
    "supervised pilot",
  );
  expect(record.authored_review.packet_id).toBe("supported-pilot");
  expect(record.authored_review.provenance.mode).toBe("scripted_example");
  expect(record.deterministic_checks.status).toBe("pass");
  expect(record.decision.action).toBe("expand");
  expect(record.live_run).toBeUndefined();
});

test("missing evidence separates observed success from coverage and keeps unknown work and assumptions", async ({
  page,
}, testInfo) => {
  await page.goto("/review?packet=missing-evidence");
  await expect(
    page.getByRole("heading", {
      name: "Incomplete measurement limits the decision",
    }),
  ).toBeVisible();
  const overall = page.getByRole("row").filter({
    has: page.getByRole("rowheader", { name: "overall", exact: true }),
  });
  await expect(overall).toContainText("940 / 960 observed");
  await expect(overall).toContainText("97.9%");
  await expect(overall).toContainText("960 / 1,000 eligible · 96.0% coverage");
  await expect(overall).toContainText("40 unresolved");
  const work = page
    .locator("section")
    .filter({
      has: page.getByRole("heading", { name: "Total human work", exact: true }),
    })
    .last();
  await expect(work).toContainText("Not available");
  await expect(work).toContainText(/routine review/i);
  await expect(work).toContainText(/routine correction/i);
  await expect(work).toContainText(/complex correction/i);
  const candidateWork = work.locator(".work-summary > div").filter({
    has: page.getByText("candidate", { exact: true }),
  });
  await expect(candidateWork.locator("strong")).toHaveText("Not available");
  await expect(candidateWork).toContainText(
    "Total minutes per eligible case unknown",
  );
  await expect(
    page.getByText("Broad expansion unsupported", { exact: true }),
  ).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  const unknownGate = page
    .locator(".gates li")
    .filter({ has: page.getByText("human work", { exact: true }) });
  const badge = await unknownGate.locator(".pill").boundingBox();
  const title = await unknownGate.locator("strong").boundingBox();
  expect(badge).not.toBeNull();
  expect(title).not.toBeNull();
  expect(badge!.x + badge!.width).toBeLessThanOrEqual(title!.x);
  const path = testInfo.outputPath("missing-evidence-narrow.png");
  await page.screenshot({ path, fullPage: true });
  await testInfo.attach(
    "Missing evidence narrow layout and explicit unknowns",
    { path, contentType: "image/png" },
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  await stage(page, "Test assumptions");
  await page.getByLabel("Monthly cases", { exact: true }).fill("");
  await expect(page.locator("output")).toHaveText("Not available");
  await fillDecision(
    page,
    "Complete the 40 unresolved reviews and missing human-work measurements.",
  );
  await expect(page.getByRole("radio", { name: /^Expand/ })).toBeDisabled();
  await save(page);
  const record = await downloadRecord(page);
  expect(record.binding.packet_id).toBe("missing-evidence");
  expect(record.evidence_snapshot.packet_id).toBe("missing-evidence");
  expect(record.authored_review.packet_id).toBe("missing-evidence");
  expect(record.quality.totals.candidate.unresolved).toBe(40);
  expect(record.human_work.totals.candidate.total_minutes).toBeNull();
  expect(record.assumptions.monthly_cases).toBeNull();
});

test("case switches and browser history preserve unsaved forms separately without claiming a stored draft", async ({
  page,
}) => {
  await page.goto("/review");
  await stage(page, "Test assumptions");
  await page.getByLabel("Useful realization (%)", { exact: true }).fill("25");
  await fillDecision(
    page,
    "Unsaved regression rationale.",
    "Revise the candidate",
  );
  await choose(page, "supported-pilot");
  await fillDecision(page, "Unsaved pilot rationale.", "Expand");
  await stage(page, "Test assumptions");
  await page.getByLabel("Useful realization (%)", { exact: true }).fill("30");
  await choose(page, "missing-evidence");
  await stage(page, "Record decision");
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue("");
  await page.goBack();
  await expect(page.getByLabel("Example case", { exact: true })).toHaveValue(
    "supported-pilot",
  );
  await stage(page, "Test assumptions");
  await expect(
    page.getByLabel("Useful realization (%)", { exact: true }),
  ).toHaveValue("30");
  await stage(page, "Record decision");
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue(
    "Unsaved pilot rationale.",
  );
  await choose(page, "quality-regression");
  await stage(page, "Record decision");
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue(
    "Unsaved regression rationale.",
  );
  await stage(page, "Test assumptions");
  await expect(
    page.getByLabel("Useful realization (%)", { exact: true }),
  ).toHaveValue("25");
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
  const duplicateIds = await page.evaluate(() => {
    const ids = [...document.querySelectorAll("[id]")].map((node) => node.id);
    return ids.filter((id, index) => ids.indexOf(id) !== index);
  });
  expect(duplicateIds).toEqual([]);
  const selector = page.getByLabel("Example case", { exact: true });
  await selector.focus();
  // Native type-ahead is keyboard interaction without a platform popup.
  await page.keyboard.press("s");
  await expect(selector).toHaveValue("supported-pilot");
});

test("saved drafts and their history remain per-case, with explicit restore after reload", async ({
  page,
}) => {
  await page.goto("/review");
  await fillDecision(page, "Regression saved version one.");
  await save(page);
  await page
    .getByLabel("Rationale", { exact: true })
    .fill("Regression saved version two.");
  await save(page);
  await choose(page, "supported-pilot");
  await fillDecision(page, "Pilot saved rationale.", "Expand");
  await save(page);
  await choose(page, "missing-evidence");
  await fillDecision(page, "Missing evidence saved rationale.");
  await save(page);
  await page.reload();
  await stage(page, "Record decision");
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue("");
  await page.getByRole("button", { name: "Restore stored draft" }).click();
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue(
    "Missing evidence saved rationale.",
  );
  await expect(
    page.getByRole("button", { name: "Export JSON record" }),
  ).toBeDisabled();
  await choose(page, "supported-pilot");
  await stage(page, "Record decision");
  await page.getByRole("button", { name: "Restore stored draft" }).click();
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue(
    "Pilot saved rationale.",
  );
  await choose(page, "quality-regression");
  await stage(page, "Record decision");
  await page.getByRole("button", { name: "Restore stored draft" }).click();
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue(
    "Regression saved version two.",
  );
  const records = await page.evaluate(() =>
    Object.fromEntries(
      Object.keys(localStorage).map((key) => [
        key,
        JSON.parse(localStorage.getItem(key)!),
      ]),
    ),
  );
  expect(Object.keys(records)).toHaveLength(3);
  expect(records[key("quality-regression")].previous_records).toHaveLength(1);
  for (const id of Object.keys(packets)) {
    expect(records[key(id)].binding.packet_id).toBe(id);
    expect(records[key(id)].evidence_snapshot.packet_id).toBe(id);
    for (const previous of records[key(id)].previous_records)
      expect(previous.binding.packet_id).toBe(id);
  }
});

test("case departure rejects a delayed live response and exported live runs stay bound to their packet", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    window.fetch = (input, init) =>
      original(
        input,
        String(input).includes("/api/review")
          ? { ...init, signal: undefined }
          : init,
      );
  });
  let pending: Route | undefined;
  let oldRequest: LiveRequest | undefined;
  let calls = 0;
  await page.route("**/api/review", async (route) => {
    const request = route.request().postDataJSON() as LiveRequest;
    if (++calls === 1) {
      pending = route;
      oldRequest = request;
      return;
    }
    await fulfill(
      route,
      controlled(request, `controlled-${request.binding.packet_id}`),
    );
  });
  await page.goto("/review");
  await fillDecision(page, "Keep regression draft during delayed call.");
  await page
    .getByRole("radio", { name: "Live AI review", exact: true })
    .check();
  await page
    .getByRole("button", { name: "Request live review", exact: true })
    .click();
  await expect.poll(() => calls).toBe(1);
  await choose(page, "supported-pilot");
  await choose(page, "quality-regression");
  await fulfill(
    pending!,
    controlled(oldRequest!, "controlled-obsolete-regression"),
  );
  await expect(
    page.getByText(/Run: controlled-obsolete-regression/),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Save local draft", exact: true }),
  ).toBeDisabled();
  await choose(page, "supported-pilot");
  await page
    .getByRole("radio", { name: "Live AI review", exact: true })
    .check();
  await expect(
    page.getByRole("heading", {
      name: "Demo criteria met; review the evidence and scope",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", {
      name: "The supplied evidence supports a supervised next step",
      exact: true,
    }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Request live review", exact: true })
    .click();
  await expect(
    page.getByRole("status", { name: "Live review status" }),
  ).toContainText("Live review available");
  await expect(
    page.getByRole("heading", {
      name: "Demo criteria met; review the evidence and scope",
      exact: true,
    }),
  ).toBeVisible();
  await fillDecision(page, "Human decision based on controlled test response.");
  await save(page);
  const record = await downloadRecord(page);
  expect(record.mode).toBe("live_model");
  expect(record.authored_review).toBeUndefined();
  expect(record.binding.packet_id).toBe("supported-pilot");
  expect(record.live_review.packet_id).toBe("supported-pilot");
  expect(record.evidence_snapshot.packet_id).toBe("supported-pilot");
  expect(record.live_run.binding.packet_id).toBe("supported-pilot");
  expect(record.live_run.binding.evidence_digest).toBe(
    record.binding.live_run.binding.evidence_digest,
  );
  expect(record.live_run.run_id).toBe("controlled-supported-pilot");
  expect(record.live_run.run_id).toBe(record.live_review.provenance.run_id);
  expect(record.live_run.request_id).toBe(record.binding.live_run.request_id);
  await choose(page, "quality-regression");
  await stage(page, "Record decision");
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue(
    "Keep regression draft during delayed call.",
  );
  await expect(
    page.getByText(/Run: controlled-obsolete-regression/),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Save local draft", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Export JSON record", exact: true }),
  ).toBeDisabled();
  expect(calls).toBe(2);
});

test("case departure and return invalidate a queued save before its lock becomes available", async ({
  page,
}) => {
  await page.goto("/review");
  await fillDecision(
    page,
    "Unsaved form must survive a cancelled queued save.",
  );
  const storageKey = key("quality-regression");
  await page.evaluate(async (storageKey) => {
    await new Promise<void>((ready) => {
      void navigator.locks.request(storageKey, async () => {
        ready();
        await new Promise<void>((release) => {
          (
            window as unknown as { releaseCaseSave: () => void }
          ).releaseCaseSave = release;
        });
      });
    });
  }, storageKey);
  await page
    .getByRole("button", { name: "Save local draft", exact: true })
    .click();
  await expect(page.locator(".save-status")).toContainText(
    "Saving local draft",
  );
  await choose(page, "supported-pilot");
  await choose(page, "quality-regression");
  await page.evaluate(async (storageKey) => {
    (window as unknown as { releaseCaseSave: () => void }).releaseCaseSave();
    // This lock is queued after the pending write: wait for that write to settle.
    await navigator.locks.request(storageKey, () => undefined);
  }, storageKey);
  expect(
    await page.evaluate(
      (storageKey) => localStorage.getItem(storageKey),
      storageKey,
    ),
  ).toBeNull();
  await stage(page, "Record decision");
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue(
    "Unsaved form must survive a cancelled queued save.",
  );
  await expect(
    page.getByRole("button", { name: "Export JSON record", exact: true }),
  ).toBeDisabled();
  await expect(page.locator(".save-status")).not.toContainText("Saved locally");
});
