import { expect, type Page, type Route } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import policy from "../../config/demo-policy-v1.json" with { type: "json" };
import packet from "../../data/demo/quality-regression.json" with { type: "json" };
import example from "../../data/example-reviews/quality-regression.json" with { type: "json" };
import { test } from "./intercept";
import type { Review } from "../lib/domain";
import {
  LIVE_MAX_OUTPUT_TOKENS,
  LIVE_TIMEOUT_MS,
  type LiveRequest,
  type LiveResult,
  type LiveRun,
} from "../lib/domain/live-review";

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

// No question request leaves this isolated browser test. Keep the wire
// format and allowed source identities explicit.
const askButton = (page: Page) =>
  page.getByRole("button", { name: "Ask the evidence", exact: true });
const exampleQuestion = "How many complex cases were successful?";
async function prepareQuestion(page: Page) {
  await page.goto("/");
  await view(page, "Evidence");
  await page
    .getByRole("button", { name: exampleQuestion, exact: true })
    .click();
  await expect(askButton(page)).toBeVisible();
}
function answerDouble(route: Route) {
  const body = route.request().postDataJSON();
  return {
    request_id: body.request_id,
    answer_version: body.answer_version,
    binding: body.binding,
    model: "gpt-6.2-sol",
    elapsed_ms: 52,
    usage: { input_tokens: 90, output_tokens: 10, total_tokens: 100 },
    status: "answered",
    answer: "Controlled answer about the complex subgroup.",
    citations: ["pilot-data/m2", "pilot-data/m4"],
  };
}

test("local search, consent, inspectable answer and returning without another billable request", async ({
  page,
  posts,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await prepareQuestion(page);
  const assessmentBefore = await assessment(page).innerText();
  expect(posts).toHaveLength(0);
  await askButton(page).click();
  await expect.poll(() => posts.length).toBe(1);
  const request = posts[0].request();
  const body = request.postDataJSON();
  expect(request.headers()["x-evidence-question"]).toBe("1");
  expect(body).toEqual({
    request_id: expect.any(String),
    request_version: "1.0",
    answer_version: "case-answer-v1",
    question: exampleQuestion,
    binding: expect.objectContaining({
      evidence_digest: digest({ packet, policy }),
    }),
    passages: expect.arrayContaining(["pilot-data/m4"]),
  });
  const answer = answerDouble(posts[0]);
  await posts[0].fulfill({ json: answer });
  await expect(page.getByText(answer.answer)).toBeVisible();
  const inspect = page.getByRole("button", {
    name: "Inspect answer source pilot-data/m4",
  });
  await inspect.click();
  await expect(page.getByRole("dialog").locator(".cited p")).toContainText(
    "successful=80",
  );
  await page.keyboard.press("Escape");
  await expect(inspect).toBeFocused();
  await page.getByText("What the AI used", { exact: true }).click();
  await expect(
    page.getByRole("button", {
      name: "Inspect supplied passage pilot-data/m4",
    }),
  ).toBeVisible();
  expect(await assessment(page).innerText()).toBe(assessmentBefore);
  await view(page, "Value scenario");
  await view(page, "Evidence");
  await expect(page.getByText(answer.answer)).toBeVisible();
  await expect(askButton(page)).toHaveCount(0);
  await page
    .getByLabel("Search documents", { exact: true })
    .fill("What costs are included?");
  await expect(page.getByText(answer.answer)).toHaveCount(0);
  expect(posts).toHaveLength(1);
});

test("invalid citations, cooldown and insufficient evidence keep passages available", async ({
  page,
  posts,
}) => {
  await prepareQuestion(page);
  const next = async () => {
    const before = posts.length;
    await askButton(page).click();
    await expect.poll(() => posts.length).toBe(before + 1);
    return posts[before];
  };
  const first = await next();
  await first.fulfill({
    json: { ...answerDouble(first), citations: ["pilot-data/unseen"] },
  });
  await expect(page.getByText(/No AI answer is available/)).toBeVisible();
  await expect(page.getByText(answerDouble(first).answer)).toHaveCount(0);
  await (await next()).fulfill({ status: 429, json: { error: "cooldown" } });
  await expect(page.getByText(/Wait a minute/)).toBeVisible();
  const last = await next();
  await last.fulfill({
    json: {
      ...answerDouble(last),
      status: "insufficient",
      citations: [],
      answer: "",
    },
  });
  await expect(page.getByText(/No conclusion was drawn/)).toBeVisible();
  await expect(
    page.getByRole("button", { name: /^Inspect m4 in/ }),
  ).toBeVisible();
  expect(posts).toHaveLength(3);
});

test("a late answer cannot override an edited question, case switch or timed-out request", async ({
  page,
  posts,
}) => {
  await page.addInitScript(() => {
    const actual = window.fetch;
    window.fetch = (url, opts) =>
      String(url) === "/api/review"
        ? actual(url, { ...opts, signal: undefined })
        : actual(url, opts);
  });
  await page.clock.install();
  await prepareQuestion(page);
  const search = page.getByRole("button", {
    name: exampleQuestion,
    exact: true,
  });
  const ask = async () => {
    const before = posts.length;
    await askButton(page).click();
    await expect.poll(() => posts.length).toBe(before + 1);
    return posts[before];
  };
  async function deliver(route: Route) {
    const pending = page.waitForResponse(
      (r) =>
        r.request().postDataJSON()?.request_id ===
        route.request().postDataJSON().request_id,
    );
    await route.fulfill({ json: answerDouble(route) });
    await pending;
    await expect(page.getByText(answerDouble(route).answer)).toHaveCount(0);
  }
  const first = await ask();
  await page
    .getByLabel("Search documents", { exact: true })
    .fill("different question");
  await deliver(first);
  await search.click();
  const second = await ask();
  await page
    .getByLabel("Example case", { exact: true })
    .selectOption("supported-pilot");
  await deliver(second);
  await page
    .getByLabel("Example case", { exact: true })
    .selectOption("quality-regression");
  await view(page, "Evidence");
  await search.click();
  const third = await ask();
  await page.clock.fastForward(36000);
  await expect(page.getByText(/answer took too long/)).toBeVisible();
  await deliver(third);
  await expect(askButton(page)).toBeEnabled();
  expect(posts).toHaveLength(3);
});

test("live shortcuts focus the right controls and explain execution without implying approval", async ({
  page,
  posts,
}) => {
  await page.goto("/");
  await view(page, "Evidence");
  await page.getByRole("link", { name: "Try live AI review" }).click();
  const title = page.getByRole("heading", { name: "Review this case" });
  await expect(title).toBeFocused();
  await view(page, "Overview");
  const explore = page.getByRole("button", { name: "Explore live AI review" });
  await explore.click();
  await expect(title).toBeFocused();
  await expect(page.getByText(/Selecting a mode sends nothing/)).toBeVisible();
  await live(page).check();
  await view(page, "Overview");
  await expect(explore).toHaveCount(0);
  expect(posts).toHaveLength(0);
  await page.getByRole("button", { name: "Go to review controls" }).click();
  await expect(title).toBeFocused();
  const input = await request(page, posts, "Request live review");
  await posts[0].fulfill({ json: ready(input, "controlled-review") });
  await page.getByText("How this AI review was produced").click();
  await expect(page.getByText("50 (20 in, 30 out)")).toBeVisible();
  await expect(page.getByText(/Only you can record a decision/)).toBeVisible();
  const details = page.locator("details").filter({
    has: page.getByText("How this AI review was produced"),
  });
  await expect(details).toContainText("Quality regression · v1.0");
  await expect(details).toContainText("0 of 1 allowed");
  await expect(details).toContainText("Allows “Test further”");
  await expect(details).toContainText("Expansion blocked");
  await expect(details).toContainText("Outside this app");
  await expect(details.getByText("Unavailable", { exact: true })).toBeVisible();
  await view(page, "Value scenario");
  await page.getByRole("button", { name: "Use 25% realization" }).click();
  const comparison = page.getByRole("region", {
    name: "Compare with the original case",
  });
  await expect(comparison).toContainText(/live AI review.*40%.*25%/i);
  await expect(comparison).toContainText("-$750");
  expect(posts).toHaveLength(1);
  await view(page, "Overview");
  await page.getByRole("button", { name: "Inspect AI review details" }).click();
  await expect(page.getByText("How this AI review was produced")).toBeFocused();
  await expect(details.getByText("Expansion blocked")).toBeVisible();
  await view(page, "Overview");
  await page.getByRole("button", { name: "Inspect the live findings" }).click();
  await expect(page.locator("#findings-title")).toBeFocused();
  expect(posts).toHaveLength(1);
});

test("the live panel includes correction usage and withholds partial totals on a new run", async ({
  page,
  posts,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await view(page, "Evidence");
  const disclosure = page.getByText("How this AI review was produced");
  await expect(disclosure).toHaveCount(0);
  await live(page).check();
  const input = await request(page, posts, "Request live review");
  function controlledRun(request: LiveRequest, id: string) {
    const result = ready(request, id);
    const last = result.run.attempts[0];
    result.run.requested_model = "gpt-6.2-sol";
    result.review.provenance.model_id = result.run.requested_model;
    last.model_id = result.run.requested_model;
    last.raw_output = JSON.stringify(result.review);
    return result;
  }
  const result = controlledRun(input, "controlled-corrected");
  const { run, review } = result;
  const last = run.attempts[0];
  last.kind = "correction";
  run.attempts.unshift({
    ...last,
    kind: "initial",
    provider_response_id: "controlled-first-response",
    raw_output: "{}",
    review: null,
    checks: {
      schema: "invalid",
      references: "not_checked",
      policy: "not_checked",
      semantic_support: "not_evaluated",
      errors: [{ code: "required", path: "$", message: "Missing fields" }],
    },
    usage: { input_tokens: 1000, output_tokens: 100, total_tokens: 1100 },
  });
  run.elapsed_ms = 200;
  run.ended_at = "2026-12-17T00:00:00.200Z";
  result.content_digest = digest({ binding: input.binding, review, run });
  await posts[0].fulfill({ json: result });
  await disclosure.click();
  const details = page.locator("details").filter({ has: disclosure });
  await expect(details).toContainText("GPT-6.2 Sol");
  await expect(details).toContainText("0.2 seconds");
  await expect(details).toContainText("1 of 1 allowed");
  await expect(details).toContainText("1,150 (1,020 in, 130 out)");
  await expect(details).toContainText("$0.00334");
  await expect(details).toContainText("Matches the required format");
  await expect(details).toContainText("All resolve to case passages");
  await expect(details).toContainText("Not independently verified");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);

  const next = await request(page, posts, "Request new live review");
  await expect(disclosure).toHaveCount(0);
  const partial = controlledRun(next, "controlled-partial");
  partial.run.attempts[0].usage = {
    input_tokens: 20,
    output_tokens: null,
    total_tokens: null,
  };
  partial.content_digest = digest({
    binding: next.binding,
    review: partial.review,
    run: partial.run,
  });
  await posts[1].fulfill({ json: partial });
  await disclosure.click();
  await expect(details.getByText("Unavailable", { exact: true })).toHaveCount(
    2,
  );
  await expect(details).not.toContainText("$0.00334");
  expect(posts).toHaveLength(2);
});

test("the two portfolio questions separate citations from context and can be revisited without another request", async ({
  page,
  posts,
}) => {
  // A fresh checkout and a browser with a failed download both lack the encoder.
  await page.route("**/models/potion-8m-v1.bin", (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByText("How we tested it", { exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "A failure we fixed" }),
  ).toBeVisible();
  await expect(page.getByText(/Structured walkthroughs/)).toBeVisible();
  await expect(
    page.getByRole("link", { name: /Inspect the CSV analysis results/ }),
  ).toHaveAttribute("href", /#hosted-pilot-analysis$/);
  await expect(askButton(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Search this case" }).click();
  await expect(page.locator("#case-document-search")).toBeFocused();
  await expect(askButton(page)).toHaveCount(0);
  const question = "Why shouldn’t we expand if overall quality improved?";
  const revenue = "How much revenue did this generate?";
  const previous = page.getByRole("button", {
    name: /Return to previous answer/,
  });
  const choose = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await choose(question);
  await expect(askButton(page)).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: question })).toBeFocused();
  const ask = await askButton(page).boundingBox();
  const next = await page
    .getByRole("button", { name: "Continue to value scenario" })
    .boundingBox();
  expect(ask!.y + ask!.height).toBeLessThan(next!.y);
  expect(posts).toHaveLength(0);
  await askButton(page).click();
  await expect.poll(() => posts.length).toBe(1);
  const first = answerDouble(posts[0]);
  await posts[0].fulfill({ json: first });
  await expect(page.getByText(first.answer)).toBeVisible();
  await expect(
    page.getByRole("button", {
      name: /Inspect answer source .*Baseline complex cases · m2/,
    }),
  ).toBeVisible();
  await page.getByText(/Decision policy · v/).click();
  await expect(page.getByText(/at least 95% quality/)).toBeVisible();
  await page.getByText("What the AI used").click();
  await expect(page.getByText("Retrieved by search")).toBeVisible();
  await expect(page.getByText("Added for context")).toBeVisible();
  await choose(revenue);
  await expect(
    page.getByRole("status", { name: "Search status" }),
  ).toContainText("Keyword search only");
  await expect(askButton(page)).toBeVisible();
  expect(posts).toHaveLength(1);
  await askButton(page).click();
  await expect.poll(() => posts.length).toBe(2);
  expect(posts[1].request().postDataJSON().question).toBe(revenue);
  const related = posts[1].request().postDataJSON().passages as string[];
  expect(related).toContain("cost-assumptions/e2");
  expect(related.every((id) => id.startsWith("cost-assumptions/"))).toBe(true);
  expect(posts[1].request().postData()).not.toContain(question);
  await posts[1].fulfill({
    json: {
      ...answerDouble(posts[1]),
      status: "insufficient",
      answer: "",
      citations: [],
    },
  });
  await expect(
    page.getByText(/does not establish realized revenue or cash savings/),
  ).toBeVisible();
  await expect(page.getByText("Check the citations")).toHaveCount(0);
  await page.getByText("What the AI used").click();
  await expect(page.getByText(/cited no passages/)).toBeVisible();
  await page
    .getByRole("button", {
      name: /Inspect supplied passage cost-assumptions\/e2/,
    })
    .click();
  await expect(page.getByRole("dialog").locator(".cited")).toContainText(
    "e2 · selected passage",
  );
  await page.keyboard.press("Escape");
  await previous.click();
  await expect(page.getByText(first.answer)).toBeVisible();
  await expect(
    page.getByLabel("Search documents", { exact: true }),
  ).toHaveValue(question);
  await choose(question);
  await expect(askButton(page)).toHaveCount(0);
  await previous.click();
  await expect(
    page.getByRole("heading", { name: /Insufficient evidence/ }),
  ).toBeVisible();
  await choose("Clear search");
  await expect(previous).toHaveCount(0);
  await expect(page.getByText("What the AI used")).toHaveCount(0);
  expect(posts).toHaveLength(2);
});

test("a missing startup script leaves a working retry for the same case", async ({
  page,
  posts,
}) => {
  const scripts = "**/_next/static/chunks/*.js";
  await page.route(scripts, (route) => route.abort("connectionreset"));
  await page.goto("/?packet=missing-evidence");
  const retry = page.getByRole("link", { name: "reload this page" });
  await expect(retry).toBeVisible();
  await page.unroute(scripts);
  await retry.click();
  await expect(page.getByLabel("Example case", { exact: true })).toHaveValue(
    "missing-evidence",
  );
  expect(posts).toHaveLength(0);
});

test("a short screen keeps the typed search and optional send visible during keyword fallback", async ({
  page,
  posts,
}) => {
  await page.route("**/models/potion-8m-v1.bin", (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/");
  await page.getByRole("button", { name: "Search this case" }).click();
  const input = page.getByLabel("Search documents", { exact: true });
  await input.fill("What costs are included?");
  await input.press("Enter");
  await expect(askButton(page)).toBeInViewport({ ratio: 1 });
  await expect(input).toBeFocused();
  await expect(input).toBeInViewport({ ratio: 1 });
  const ask = (await askButton(page).boundingBox())!;
  const next = (await page
    .getByRole("button", { name: "Continue to value scenario" })
    .boundingBox())!;
  expect(ask.y + ask.height).toBeLessThanOrEqual(next.y);
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(askButton(page)).toHaveCount(0);
  await expect(input).toBeFocused();
  expect(posts).toHaveLength(0);
});
