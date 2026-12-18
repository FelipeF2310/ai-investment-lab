import { test, expect, type Page, type Route } from "@playwright/test";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import authoredReview from "../../data/example-reviews/quality-regression.json" with { type: "json" };
import type { Review } from "../lib/domain";
import {
  LIVE_MAX_OUTPUT_TOKENS,
  LIVE_TIMEOUT_MS,
  type LiveRequest,
  type LiveResult,
  type LiveRun,
} from "../lib/domain/live-review";
import { liveTransition } from "../lib/domain/live-state";

// Controlled browser responses prove UI lifecycle behavior, not live provider quality.
const key = "ai-investment-lab:v1:quality-regression";
function controlled(
  request: LiveRequest,
  runId = "controlled-browser-run",
): Extract<LiveResult, { status: "ready" }> {
  const review: Review = {
    ...structuredClone(authoredReview),
    action_rationale: `Controlled browser response: ${runId}. Not a live model observation.`,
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
    timeout_ms: LIVE_TIMEOUT_MS,
    max_output_tokens: LIVE_MAX_OUTPUT_TOKENS,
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
        provider_response_id: "controlled-response",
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
async function fulfill(route: Route, body: LiveResult, status = 200) {
  await route.fulfill({
    status,
    contentType: "application/json",
    body: JSON.stringify(body),
  });
}
async function stage(page: Page, name: string) {
  await page
    .getByRole("navigation", { name: "Review stages" })
    .getByRole("button", { name, exact: true })
    .click();
}
async function fillDecision(page: Page) {
  await stage(page, "Record decision");
  await page
    .getByRole("radio", { name: "Revise the candidate", exact: true })
    .check();
  await page
    .getByLabel("Rationale", { exact: true })
    .fill("Preserve my human rationale across review attempts.");
  await page
    .getByLabel("What would change your decision?")
    .fill("A new comparable complex-case review.");
  await page.getByLabel("Next review owner role").fill("Operations owner");
  await page.getByLabel("Next review date").fill("2027-01-15");
}
async function liveMode(page: Page) {
  await page
    .getByRole("radio", { name: "Live AI review", exact: true })
    .check();
}
const liveStatus = (page: Page) =>
  page.getByRole("status", { name: "Live review status" });

test("live reducer ignores superseded completions and cannot accept results outside a pending request", () => {
  const request: LiveRequest = {
    request_version: "1.0",
    request_id: "current",
    binding: {
      packet_id: "quality-regression",
      packet_version: "1.0",
      policy_id: "demo-policy-v1",
      policy_version: "1.0",
      evidence_digest: "evidence",
      prompt_version: "prompt",
      configuration_digest: "config",
    },
  };
  const idle = liveTransition(
    { mode: "example" },
    { type: "mode", mode: "live" },
  );
  const pending = liveTransition(idle, { type: "start", request });
  expect(
    liveTransition(pending, {
      type: "complete",
      requestId: "old",
      result: controlled(request),
    }),
  ).toEqual(pending);
  const cancelled = liveTransition(pending, { type: "cancel" });
  expect(
    liveTransition(cancelled, {
      type: "complete",
      requestId: request.request_id,
      result: controlled(request),
    }),
  ).toEqual(cancelled);
  const example = liveTransition(pending, { type: "mode", mode: "example" });
  expect(
    liveTransition(example, {
      type: "complete",
      requestId: request.request_id,
      result: controlled(request),
    }),
  ).toEqual(example);
});

test("live failure and retry preserve human work, expose run history and export only the accepted binding", async ({
  page,
}, testInfo) => {
  let calls = 0;
  await page.route("**/api/review", async (route) => {
    const request = route.request().postDataJSON() as LiveRequest;
    expect(route.request().headers()["x-review-request"]).toBe("1");
    calls++;
    if (calls === 1) {
      const failed: LiveRun = controlled(request, "controlled-failed-run").run;
      failed.status = "failed";
      failed.attempts[0] = {
        ...failed.attempts[0],
        raw_output: null,
        review: null,
        checks: {
          schema: "not_checked",
          references: "not_checked",
          policy: "not_checked",
          semantic_support: "not_evaluated",
          errors: [],
        },
        error_code: "provider_error",
      };
      await fulfill(
        route,
        {
          request_version: "1.0",
          request_id: request.request_id,
          status: "failed",
          error: {
            code: "provider_error",
            message: "Controlled provider failure.",
            retryable: true,
          },
          run: failed,
        },
        502,
      );
    } else
      await fulfill(route, controlled(request, `controlled-ready-${calls}`));
  });
  await page.goto("/review");
  await stage(page, "Test assumptions");
  await page.getByRole("button", { name: "Use 25% realization" }).click();
  await fillDecision(page);
  await liveMode(page);
  expect(calls).toBe(0);
  await expect(
    page.getByRole("button", { name: "Save local draft", exact: true }),
  ).toBeDisabled();
  await page
    .getByRole("button", { name: "Request live review", exact: true })
    .click();
  await expect(liveStatus(page)).toContainText("Controlled provider failure");
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue(
    "Preserve my human rationale across review attempts.",
  );
  await expect(
    page.getByRole("button", { name: "Export JSON record" }),
  ).toBeDisabled();
  await expect(
    page.getByText(
      "Edited local assumptions; live requests use the original packet scenario.",
      { exact: true },
    ),
  ).toBeVisible();
  const failurePath = testInfo.outputPath("live-failure-preserved-form.png");
  await page.screenshot({ path: failurePath, fullPage: true });
  await testInfo.attach("Controlled live failure and preserved form", {
    path: failurePath,
    contentType: "image/png",
  });
  await page
    .getByRole("button", { name: "Retry live review", exact: true })
    .click();
  await expect(liveStatus(page)).toContainText("Live review available");
  await expect(
    page.getByText("Inspect review execution history (2)", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Save local draft", exact: true })
    .click();
  await expect(page.locator(".save-status")).toContainText("Saved locally");
  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export JSON record" }).click();
  const record = JSON.parse(
    await fs.readFile((await (await downloadEvent).path())!, "utf8"),
  );
  expect(record.mode).toBe("live_model");
  expect(record.authored_review).toBeUndefined();
  expect(record.live_review.provenance.run_id).toBe("controlled-ready-2");
  expect(record.live_run.run_id).toBe(record.binding.live_run.run_id);
  expect(record.live_run.attempts[0].raw_output).toContain(
    "Controlled browser response",
  );
  expect(record.assumptions.realization_rate).toBe(0.25);
  await page
    .getByLabel("Rationale", { exact: true })
    .fill("Temporary changed form");
  await page.getByRole("button", { name: "Restore stored draft" }).click();
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue(
    "Preserve my human rationale across review attempts.",
  );
  await expect(
    page.getByRole("button", { name: "Export JSON record" }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Request new live review" }).click();
  await expect(page.getByText(/Run: controlled-ready-3/)).toBeVisible();
  await page.getByRole("button", { name: "Restore stored draft" }).click();
  await expect(page.locator(".save-status")).toContainText(
    "different evidence, review, or policy version",
  );
  await page
    .getByRole("button", { name: "Save local draft", exact: true })
    .click();
  await expect(page.locator(".save-status")).toContainText("Saved locally");
  const stored = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!),
    key,
  );
  expect(stored.previous_records[0].live_run.run_id).toBe("controlled-ready-2");
  await stage(page, "Review evidence");
  const readyPath = testInfo.outputPath("live-ready-controlled-response.png");
  await page.screenshot({ path: readyPath, fullPage: true });
  await testInfo.attach("Controlled live ready review", {
    path: readyPath,
    contentType: "image/png",
  });
  await page.reload();
  await fillDecision(page);
  await page.getByRole("button", { name: "Restore stored draft" }).click();
  await expect(page.locator(".save-status")).toContainText(
    "Historical live runs cannot become current",
  );
  expect(calls).toBe(3);
});

test("out-of-order responses cannot replace a newer run even when transport ignores cancellation", async ({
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
  let oldRoute: Route | undefined;
  let oldRequest: LiveRequest | undefined;
  let calls = 0;
  await page.route("**/api/review", async (route) => {
    const request = route.request().postDataJSON() as LiveRequest;
    if (++calls === 1) {
      oldRoute = route;
      oldRequest = request;
      return;
    }
    await fulfill(route, controlled(request, "controlled-newest"));
  });
  await page.goto("/review");
  await liveMode(page);
  await page
    .getByRole("button", { name: "Request live review", exact: true })
    .click();
  await expect.poll(() => calls).toBe(1);
  await expect(
    page.getByRole("heading", { name: "Authored findings", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByText("No accepted live recommendation.", { exact: false }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Cancel live review" }).click();
  await page
    .getByRole("button", { name: "Retry live review", exact: true })
    .click();
  await expect(page.getByText(/Run: controlled-newest/)).toBeVisible();
  await fulfill(oldRoute!, controlled(oldRequest!, "controlled-obsolete"));
  await expect(page.getByText(/Run: controlled-newest/)).toBeVisible();
  await expect(page.getByText(/Run: controlled-obsolete/)).toHaveCount(0);
  await expect(
    page.getByText("Inspect review execution history (1)", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("radio", { name: "Authored example", exact: true })
    .check();
  await expect(
    page.getByRole("heading", { name: "Authored findings", exact: true }),
  ).toBeVisible();
});

test("wrong response binding is rejected and switching mode invalidates a waiting save", async ({
  page,
}) => {
  await page.route("**/api/review", async (route) => {
    const request = route.request().postDataJSON() as LiveRequest;
    const response = controlled(request);
    response.run.binding = {
      ...request.binding,
      configuration_digest: "wrong-config",
    };
    await fulfill(route, response);
  });
  await page.goto("/review");
  await fillDecision(page);
  await page.evaluate(async (key) => {
    await new Promise<void>((ready) => {
      void navigator.locks.request(key, async () => {
        ready();
        await new Promise<void>((release) => {
          (window as unknown as { releaseSave: () => void }).releaseSave =
            release;
        });
      });
    });
  }, key);
  await page
    .getByRole("button", { name: "Save local draft", exact: true })
    .click();
  await expect(page.locator(".save-status")).toContainText(
    "Saving local draft",
  );
  await liveMode(page);
  await page.evaluate(() =>
    (window as unknown as { releaseSave: () => void }).releaseSave(),
  );
  await page
    .getByRole("button", { name: "Request live review", exact: true })
    .click();
  await expect(liveStatus(page)).toContainText("could not be accepted");
  expect(
    await page.evaluate((key) => localStorage.getItem(key), key),
  ).toBeNull();
  await expect(
    page.getByRole("button", { name: "Save local draft", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Export JSON record" }),
  ).toBeDisabled();
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue(
    "Preserve my human rationale across review attempts.",
  );
});

test("the client deadline terminates a hung response and mode switch ignores its late completion", async ({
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
  await page.route("**/api/review", (route) => {
    pending = route;
  });
  await page.goto("/review");
  await page.clock.install();
  await fillDecision(page);
  await liveMode(page);
  await page
    .getByRole("button", { name: "Request live review", exact: true })
    .click();
  await expect.poll(() => !!pending).toBe(true);
  await page.clock.fastForward(35_001);
  await expect(liveStatus(page)).toContainText("timed out");
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue(
    "Preserve my human rationale across review attempts.",
  );
  await page
    .getByRole("radio", { name: "Authored example", exact: true })
    .check();
  await fulfill(
    pending!,
    controlled(pending!.request().postDataJSON(), "controlled-too-late"),
  );
  await expect(
    page.getByText("Authored example · synthetic data", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/Run: controlled-too-late/)).toHaveCount(0);
});

test("disabled live configuration yields an explicit real endpoint failure without an example fallback", async ({
  page,
}) => {
  await page.goto("/review");
  await liveMode(page);
  const response = page.waitForResponse((response) =>
    response.url().endsWith("/api/review"),
  );
  await page
    .getByRole("button", { name: "Request live review", exact: true })
    .click();
  expect((await (await response).json()).error.code).toBe("not_configured");
  await expect(liveStatus(page)).toContainText("Live review unavailable");
  await expect(
    page.getByRole("heading", { name: "Authored findings", exact: true }),
  ).toHaveCount(0);
});

test("unresolved live findings never receive a success treatment", async ({
  page,
}) => {
  await page.route("**/api/review", async (route) => {
    const result = controlled(
      route.request().postDataJSON(),
      "controlled-unresolved-findings",
    );
    for (const [index, status] of [
      "incomplete",
      "incomparable",
      "needs_domain_review",
    ].entries()) {
      result.review.findings[index].status = status;
    }
    result.run.attempts[0].raw_output = JSON.stringify(result.review);
    result.content_digest = createHash("sha256")
      .update(JSON.stringify({ review: result.review, run: result.run }))
      .digest("hex");
    await fulfill(route, result);
  });
  await page.goto("/review");
  await liveMode(page);
  await page
    .getByRole("button", { name: "Request live review", exact: true })
    .click();
  await expect(liveStatus(page)).toContainText("Live review available");
  for (const status of ["incomplete", "incomparable", "needs_domain_review"]) {
    const label = page
      .locator(".finding .pill")
      .filter({ hasText: new RegExp(`^${status}$`) });
    await expect(label).toBeVisible();
    await expect(label).not.toHaveClass(/success/);
  }
});

test("unresolved corrected output remains inspectable but cannot become a human decision record", async ({
  page,
}, testInfo) => {
  await page.route("**/api/review", async (route) => {
    const request = route.request().postDataJSON() as LiveRequest;
    const run: LiveRun = controlled(request, "controlled-unresolved").run;
    run.status = "unresolved";
    const invalid = {
      ...run.attempts[0],
      raw_output: "Controlled invalid initial output",
      review: null,
      checks: {
        schema: "invalid" as const,
        references: "not_checked" as const,
        policy: "not_checked" as const,
        semantic_support: "not_evaluated" as const,
        errors: [
          {
            path: "$",
            code: "invalid_json",
            message: "Controlled malformed JSON.",
          },
        ],
      },
      error_code: "invalid_output" as const,
    };
    run.attempts = [
      invalid,
      {
        ...invalid,
        kind: "correction",
        raw_output: "Controlled invalid correction output",
      },
    ];
    await fulfill(route, {
      request_version: "1.0",
      request_id: request.request_id,
      status: "unresolved",
      error: {
        code: "invalid_output",
        message: "The single correction did not pass checks.",
        retryable: true,
      },
      run,
    });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/review");
  await fillDecision(page);
  await liveMode(page);
  await page
    .getByRole("button", { name: "Request live review", exact: true })
    .click();
  await expect(liveStatus(page)).toContainText("Live review unresolved");
  await expect(
    page.getByRole("button", { name: "Save local draft", exact: true }),
  ).toBeDisabled();
  await page
    .getByText("Inspect review execution history (1)", { exact: true })
    .click();
  await page
    .getByText("controlled-unresolved · unresolved · 2 calls", { exact: true })
    .click();
  await page
    .getByText(
      "initial · schema invalid · references not_checked · policy not_checked",
      { exact: true },
    )
    .click();
  await page
    .getByText(
      "correction · schema invalid · references not_checked · policy not_checked",
      { exact: true },
    )
    .click();
  await expect(
    page.getByText("Controlled invalid initial output", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Controlled invalid correction output", { exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  const screenshot = testInfo.outputPath("live-unresolved-mobile.png");
  await page.screenshot({ path: screenshot, fullPage: true });
  await testInfo.attach("Controlled unresolved live run at narrow width", {
    path: screenshot,
    contentType: "image/png",
  });
});
