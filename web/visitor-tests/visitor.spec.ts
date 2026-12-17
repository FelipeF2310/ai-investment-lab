import { expect, test as base, type Page, type Route } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import policy from "../../config/demo-policy-v1.json" with { type: "json" };
import packet from "../../data/demo/quality-regression.json" with { type: "json" };
import example from "../../data/example-reviews/quality-regression.json" with { type: "json" };
import hosting from "../showcase/vercel.json" with { type: "json" };
import type { Review } from "../lib/domain";
import {
  LIVE_MAX_OUTPUT_TOKENS,
  LIVE_TIMEOUT_MS,
  type LiveRequest,
  type LiveResult,
  type LiveRun,
} from "../lib/domain/live-review";

// Only loopback static assets can pass. Hold every review request until the test
// supplies an explicit controlled response. No provider or model evidence.
const test = base.extend<{ posts: Route[] }>({
  posts: async ({ context, baseURL }, use) => {
    const origin = new URL(baseURL!).origin;
    expect(new URL(origin).hostname).toBe("127.0.0.1");
    const posts: Route[] = [];
    const unexpected: string[] = [];
    await context.route("**/*", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.href === origin + "/api/review" && request.method() === "POST") {
        posts.push(route);
        return;
      }
      if (
        url.origin !== origin ||
        request.method() !== "GET" ||
        url.pathname.startsWith("/api/") ||
        /VisitorDraft|VisitorQuery/.test(url.href)
      ) {
        unexpected.push(request.method() + " " + url.pathname);
        return route.abort();
      }
      if (request.resourceType() === "document") {
        const response = await route.fetch();
        const headers = response.headers();
        for (const { key, value } of hosting.headers[0].headers)
          headers[key.toLowerCase()] = value;
        return route.fulfill({ response, headers });
      }
      return route.continue();
    });
    await use(posts);
    expect(unexpected).toEqual([]);
  },
});

const digest = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");

async function request(page: Page, posts: Route[], name: string) {
  const index = posts.length;
  await page.getByRole("button", { name, exact: true }).click();
  await expect.poll(() => posts.length).toBe(index + 1);
  const post = posts[index].request();
  expect(post.headers()["x-review-request"]).toBe("1");
  const body: LiveRequest = post.postDataJSON();
  expect(body).toEqual({
    request_version: "1.0",
    request_id: expect.stringMatching(/^[a-z0-9-]+$/i),
    binding: {
      packet_id: packet.packet_id,
      packet_version: packet.packet_version,
      policy_id: policy.policy_id,
      policy_version: policy.version,
      prompt_version: expect.stringMatching(/\S/),
      evidence_digest: digest({ packet, policy }),
      configuration_digest: expect.stringMatching(/^[a-f0-9]{64}$/),
    },
  });
  expect(post.postData()).not.toMatch(/VisitorDraft|VisitorQuery/);
  return body;
}

function ready(
  input: LiveRequest,
  id: string,
  rationale = "Controlled visitor response " + id,
): Extract<LiveResult, { status: "ready" }> {
  const model = "controlled-browser-double";
  const review: Review = {
    ...structuredClone(example),
    proposed_action: "test_more",
    action_rationale: rationale,
    provenance: {
      mode: "live_model",
      run_id: id,
      model_id: model,
      prompt_version: input.binding.prompt_version,
    },
  };
  review.findings[0].explanation = "Controlled finding on complex cases.";
  const run: LiveRun = {
    run_id: id,
    request_id: input.request_id,
    binding: input.binding,
    status: "ready",
    provider: "openai",
    requested_model: model,
    started_at: "2026-12-17T00:00:00.000Z",
    ended_at: "2026-12-17T00:00:00.100Z",
    elapsed_ms: 100,
    max_calls: 2,
    timeout_ms: LIVE_TIMEOUT_MS,
    max_output_tokens: LIVE_MAX_OUTPUT_TOKENS,
    attempts: [
      {
        kind: "initial",
        raw_output: JSON.stringify(review),
        review,
        checks: {
          schema: "valid",
          references: "resolved",
          policy: "compliant",
          semantic_support: "not_evaluated",
          errors: [],
        },
        provider_response_id: "controlled-response",
        model_id: model,
        usage: { input_tokens: 20, output_tokens: 30, total_tokens: 50 },
        elapsed_ms: 100,
        error_code: null,
      },
    ],
  };
  return {
    request_version: input.request_version,
    request_id: input.request_id,
    status: "ready",
    review,
    run,
    content_digest: digest({ review, run }),
  };
}
const view = (page: Page, name: string) =>
  page
    .getByRole("navigation", { name: "Review views" })
    .getByRole("button", { name, exact: true })
    .click();
const live = (page: Page) =>
  page.getByRole("radio", { name: "Live AI review", exact: true });
const assessment = (page: Page) =>
  page.getByRole("region", { name: "Current assessment" });

test("a visitor explicitly requests a review, retries a failure and exports the bound result without adopting its advice", async ({
  page,
  posts,
}) => {
  await page.goto("/");
  await view(page, "Value scenario");
  await page.getByLabel("Useful realization (%)", { exact: true }).fill("25");
  await view(page, "Decision brief");
  const choice = page.getByRole("radio", {
    name: "Retain the current process",
  });
  const rationale = page.getByLabel("Rationale", { exact: true });
  const reason = "VisitorDraft — retain the existing workflow at 25%.";
  await choice.check();
  await rationale.fill(reason);
  await page
    .getByLabel("What would change your decision?")
    .fill("Check the complex-case failures.");
  await page.getByLabel("Next review owner role").fill("Operations");
  await page.getByLabel("Next review date").fill("2030-01-15");
  await view(page, "Evidence");
  await page
    .getByLabel("Search documents", { exact: true })
    .fill("VisitorQuery");
  await live(page).check();
  await expect(assessment(page)).toContainText("No live review requested");
  expect(posts).toHaveLength(0);

  const first = await request(page, posts, "Request live review");
  const findings = page.getByRole("region", {
    name: "Claims and supporting evidence",
  });
  await expect(
    page.getByRole("button", { name: "Cancel live review" }),
  ).toBeVisible();
  await expect(assessment(page)).toContainText("Live review in progress");
  await expect(assessment(page)).not.toContainText(
    "Revise before broad expansion",
  );
  await expect(findings).toHaveCount(0);
  const failure: LiveResult = {
    request_version: first.request_version,
    request_id: first.request_id,
    status: "failed",
    run: null,
    error: {
      code: "provider_error",
      message: "Controlled visitor failure.",
      retryable: true,
    },
  };
  await posts[0].fulfill({ status: 502, json: failure });
  await expect(
    page.getByRole("status", { name: "Live review status" }),
  ).toContainText(failure.error.message);
  await expect(assessment(page)).toContainText("No accepted live review");
  await expect(findings).toHaveCount(0);
  await view(page, "Decision brief");
  await expect(
    page.getByText(example.action_rationale, { exact: false }),
  ).toHaveCount(0);
  await expect(rationale).toHaveValue(reason);
  const save = page.getByRole("button", { name: "Save local draft" });
  const exporting = page.getByRole("button", { name: "Export JSON record" });
  await expect(save).toBeDisabled();
  await expect(exporting).toBeDisabled();

  await view(page, "Evidence");
  const retry = await request(page, posts, "Retry live review");
  expect(retry.request_id).not.toBe(first.request_id);
  const accepted = ready(retry, "controlled-current");
  await posts[1].fulfill({ json: accepted });
  await expect(assessment(page)).toContainText(
    accepted.review.action_rationale,
  );
  await expect(assessment(page)).toContainText("Test further");
  await expect(assessment(page)).toContainText(accepted.run.requested_model);
  const quality = findings
    .locator("details")
    .filter({ hasText: accepted.review.findings[0].explanation });
  await quality.locator("summary").click();
  await expect(quality).toContainText("Live AI finding");
  await expect(quality).not.toContainText("Authored finding");
  await quality
    .getByRole("button", { name: "View source pilot-data / m4" })
    .click();
  await expect(page.getByRole("dialog").locator(".cited p")).toContainText(
    "successful=80",
  );
  await page.keyboard.press("Escape");
  await view(page, "Decision brief");
  await expect(choice).toBeChecked();
  await expect(rationale).toHaveValue(reason);
  await expect(
    page.getByRole("button", { name: "Use live recommendation" }),
  ).toBeEnabled();
  await save.click();
  await expect(page.locator(".save-status")).toContainText("Saved locally");
  const download = page.waitForEvent("download");
  await exporting.click();
  const record = JSON.parse(
    await readFile(await (await download).path(), "utf8"),
  );
  expect(record.mode).toBe("live_model");
  expect(record.authored_review).toBeUndefined();
  expect(record.live_review).toEqual(accepted.review);
  expect(record.live_run).toEqual(accepted.run);
  expect(record.binding.live_run).toEqual({
    run_id: accepted.run.run_id,
    request_id: retry.request_id,
    binding: retry.binding,
  });
  expect(record.evidence_snapshot).toEqual(packet);
  expect(record.decision).toMatchObject({
    action: "retain",
    rationale: reason,
  });
  expect(record.rationale_affirmation.method).toBe("rationale_updated");
  expect(record.economics.value_less_incremental_cost).toBe(-750);
  expect(posts).toHaveLength(2);
});

test("a delayed visitor response cannot reappear after leaving and returning to a case", async ({
  page,
  posts,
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
  await page.goto("/");
  await view(page, "Evidence");
  await live(page).check();
  const old = await request(page, posts, "Request live review");
  const select = page.getByLabel("Example case", { exact: true });
  await select.selectOption("missing-evidence");
  await view(page, "Evidence");
  await expect(live(page)).not.toBeChecked();
  await select.selectOption("quality-regression");
  await expect(
    page.getByRole("status", { name: "Live review status" }),
  ).toContainText(/cancelled/i);
  const current = await request(page, posts, "Retry live review");
  const accepted = ready(current, "controlled-newer");
  await posts[1].fulfill({ json: accepted });
  await expect(assessment(page)).toContainText(
    accepted.review.action_rationale,
  );
  const finished = page.waitForEvent(
    "requestfinished",
    (r) => r === posts[0].request(),
  );
  await posts[0].fulfill({ json: ready(old, "controlled-stale") });
  await finished;
  await view(page, "Decision brief");
  await expect(assessment(page)).toContainText(
    accepted.review.action_rationale,
  );
  await view(page, "Evidence");
  await expect(page.getByText(/controlled-stale/)).toHaveCount(0);
  await expect(
    page.getByText("Inspect review execution history (1)"),
  ).toBeVisible();
  expect(posts).toHaveLength(2);
});

// A valid binding alone must not bypass the standalone schema validator built
// for hosts that prohibit runtime JavaScript compilation.
test("the hosted validator rejects an otherwise valid result with extra fields", async ({
  page,
  posts,
}) => {
  await page.goto("/");
  await view(page, "Evidence");
  await live(page).check();
  const input = await request(page, posts, "Request live review");
  const invalid = ready(input, "controlled-invalid");
  await posts[0].fulfill({ json: { ...invalid, unexpected_field: true } });
  await expect(
    page.getByRole("status", { name: "Live review status" }),
  ).toContainText("could not be accepted");
  await expect(assessment(page)).toContainText("No accepted live review");
  await expect(page.getByText(invalid.review.action_rationale)).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Retry live review" }),
  ).toBeEnabled();
  expect(posts).toHaveLength(1);
});

test("adopted wording stays bound through mode changes, a new run and both undo paths", async ({
  page,
  posts,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const save = button("Save local draft");
  const exporting = button("Export JSON record");
  const rationale = page.getByLabel("Rationale", { exact: true });
  const keep = button("Keep as my rationale");
  const blocked = async (text: string) => {
    await expect(rationale).toHaveValue(text);
    await expect(keep).toBeVisible();
    await expect(save).toBeDisabled();
    await expect(exporting).toBeDisabled();
  };
  const wording = "Controlled visitor response across two runs.";
  await page.goto("/");
  await view(page, "Decision brief");
  await button("Use authored recommendation").click();
  await page.getByLabel("Next review date").fill("2030-01-15");
  await save.click();
  await expect(exporting).toBeEnabled();

  await view(page, "Evidence");
  await live(page).check();
  const first = await request(page, posts, "Request live review");
  await posts[0].fulfill({
    json: ready(first, "controlled-adoption-1", wording),
  });
  await expect(assessment(page)).toContainText(wording);
  await view(page, "Decision brief");
  await blocked(example.action_rationale);
  await button("Use live recommendation").click();
  await button("Replace with live recommendation").click();
  await expect(rationale).toHaveValue(wording);
  await expect(save).toBeEnabled();
  await button("Undo adoption").click();
  await blocked(example.action_rationale);
  await button("Use live recommendation").click();
  await button("Replace with live recommendation").click();

  // Identical text from a different run still cannot inherit adoption.
  await view(page, "Evidence");
  const next = await request(page, posts, "Request new live review");
  await posts[1].fulfill({
    json: ready(next, "controlled-adoption-2", wording),
  });
  await expect(
    page.getByRole("region", { name: "Review mode and execution" }),
  ).toContainText("controlled-adoption-2");
  await view(page, "Decision brief");
  await blocked(wording);
  await button("Use live recommendation").click();
  await button("Replace with live recommendation").click();
  await expect(save).toBeEnabled();

  await view(page, "Evidence");
  await page
    .getByRole("radio", { name: "Authored example", exact: true })
    .check();
  await view(page, "Decision brief");
  await blocked(wording);
  await button("Restore stored draft").click();
  await expect(rationale).toHaveValue(example.action_rationale);
  await expect(keep).toHaveCount(0);
  await button("Undo restore").click();
  await blocked(wording);
  await keep.click();
  await save.click();
  await expect(exporting).toBeEnabled();
  const downloading = page.waitForEvent("download");
  await exporting.click();
  const record = JSON.parse(
    await readFile(await (await downloading).path(), "utf8"),
  );
  expect(record.mode).toBe("scripted_example");
  expect(record.authored_review).toEqual(example);
  expect(record.live_run).toBeUndefined();
  expect(record.decision).toMatchObject({
    action: "test_more",
    rationale: wording,
  });
  expect(record.rationale_affirmation).toMatchObject({
    method: "explicit_reaffirmation",
    rationale: wording,
  });
  expect(posts).toHaveLength(2);
});
