import { expect, type Page, type Route } from "@playwright/test";
import { test } from "./intercept";
import { guideDigest } from "../lib/domain/pilot-guide";
import { readFile } from "node:fs/promises";
const click = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true }).click();
const consent = (p: Page) => p.getByLabel(/I agree to share this preview/);
const question = (p: Page) => p.getByLabel("Question about these measures");
async function setup(page: Page) {
  await page.goto("/");
  await click(page, "Use your own CSV");
  await page.getByLabel("Pilot results CSV").setInputFiles({
    name: "VisitorDraft.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "phase,group,outcome,invoice_id\nBefore,Freight,pass,IN001\nBefore,Returns,fail,IN002\nAfter,Freight,fail,IN003\nAfter,Freight,,IN003\nAfter,Returns,pass,IN004",
    ),
  });
  await expect(page.getByText(/1 repeated entry/)).toBeVisible();
  for (const key of [
    "Initiative name",
    "Decision requested",
    "What counts as success?",
  ])
    await page.getByLabel(key).fill("VisitorDraft");
}
async function start(page: Page) {
  await page.getByLabel(/I confirm the mapping/).check();
  await click(page, "Review my evidence");
  await click(page, "Ask a follow-up");
  await expect(question(page)).toBeFocused();
}
async function send(page: Page) {
  await consent(page).check();
  await click(page, "Send follow-up to AI");
}
function result(route: Route, patch: Record<string, unknown> = {}) {
  const { request_id, evidence_sha256, version } = route
    .request()
    .postDataJSON();
  return {
    request_id,
    evidence_sha256,
    version,
    model: "gpt-6.2-sol",
    usage: { input_tokens: 150, output_tokens: 20, total_tokens: 170 },
    elapsed_ms: 250,
    status: "answered",
    answer: "Controlled answer about G1.",
    citations: ["G1"],
    suggestions: [],
    ...patch,
  };
}
test("optional column advice never auto-confirms or shares data values, and follow-ups bind to the preview", async ({
  page,
  posts,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page);
  await page.getByLabel("Primary group").selectOption("-1");
  await page.getByLabel(/I confirm the mapping/).check();
  await click(page, "Get a second opinion on columns");
  await expect(consent(page)).not.toBeChecked();
  expect(posts).toHaveLength(0);
  await consent(page).check();
  await click(page, "Request AI suggestions");
  await expect.poll(() => posts.length).toBe(1);
  const request = posts[0].request().postDataJSON();
  expect(request.context.kind).toBe("setup");
  expect(JSON.stringify(request)).not.toMatch(
    /Freight|Returns|IN00|VisitorDraft/,
  );
  expect(request.evidence_sha256).toBe(await guideDigest(request.context));
  await posts[0].fulfill({
    json: result(posts[0], {
      answer: "Compare groups.",
      citations: ["c1"],
      suggestions: [{ role: "group", column: "c1" }],
    }),
  });
  await expect(page.getByLabel("Primary group")).toHaveValue("-1");
  await click(page, "Use suggested columns");
  await expect(page.getByLabel("Primary group")).toHaveValue("1");
  await expect(page.getByLabel(/I confirm the mapping/)).not.toBeChecked();
  await start(page);
  await click(page, "Where are outcomes missing?");
  await question(page).fill("How does that affect the result?");
  await click(page, "Ask AI instead");
  await consent(page).check();
  await page.getByLabel(/Last question and answer/).check();
  await expect(consent(page)).not.toBeChecked();
  await expect(page.locator("pre")).toContainText("Freight");
  await page.getByLabel(/Last question and answer/).uncheck();
  await send(page);
  await expect.poll(() => posts.length).toBe(2);
  const body = posts[1].request().postDataJSON();
  expect(JSON.stringify(body)).not.toMatch(
    /IN00|Freight|Returns|VisitorDraft|invoice_id|Before|After/,
  );
  expect(body.context.previous).toBe("");
  expect(
    body.context.facts.find((f: { id: string }) => f.id === "G1").candidate
      .observed,
  ).toBe(1);
  await posts[1].fulfill({ json: result(posts[1]) });
  await expect(page.getByText("Controlled answer about G1.")).toBeVisible();
  await click(page, "Inspect Freight evidence");
  await expect(
    page.getByRole("region", { name: "Source records" }),
  ).toContainText("IN003");
  await question(page).fill("What about its coverage?");
  await click(page, "Ask");
  await expect(page.getByText(/Freight · Pilot/)).toContainText(
    "50.00% coverage",
  );
  await click(page, "Decision brief");
  await page.getByLabel("Next step", { exact: true }).selectOption("revise");
  for (const label of [
    "Rationale",
    "Next review owner role",
    "What would change your decision?",
  ])
    await page.getByLabel(label, { exact: true }).fill("Reviewer text");
  await page.getByLabel("Next review date").fill("2027-02-12");
  const download = page.waitForEvent("download");
  await click(page, "Export JSON record");
  const record = await readFile(await (await download).path(), "utf8");
  expect(record).toContain("Reviewer text");
  expect(record).not.toMatch(
    /IN003|Controlled answer|affect the result|Where are outcomes missing/,
  );
  await click(page, "Evidence");
  await expect(page.getByText("Earlier questions (2)")).toBeVisible();
  await click(page, "Clear chat");
  await expect(page.getByText("Earlier questions (2)")).toHaveCount(0);
  expect(posts.length).toBe(2);
});
test("stale responses, navigation, cancellation and refusal retain work without retries", async ({
  page,
  posts,
}) => {
  await setup(page);
  await start(page);
  await question(page).fill("How much revenue?");
  await click(page, "Ask AI instead");
  await send(page);
  await expect.poll(() => posts.length).toBe(1);
  await posts[0].fulfill({ json: result(posts[0], { request_id: "stale" }) });
  await expect(page.getByText(/did not pass the source/)).toBeVisible();
  await expect(consent(page)).not.toBeChecked();
  await send(page);
  await expect.poll(() => posts.length).toBe(2);
  await click(page, "Cancel request");
  await posts[1].fulfill({ json: result(posts[1]) });
  await expect(page.getByText(/Cancelled/)).toBeVisible();
  await send(page);
  await expect.poll(() => posts.length).toBe(3);
  await click(page, "Value scenario");
  await posts[2].fulfill({ json: result(posts[2]) });
  await click(page, "Evidence");
  await expect(question(page)).toHaveValue("How much revenue?");
  await expect(page.getByText("Controlled answer about G1.")).toHaveCount(0);
  await click(page, "Ask AI instead");
  await expect(consent(page)).not.toBeChecked();
  await send(page);
  await expect.poll(() => posts.length).toBe(4);
  await posts[3].fulfill({
    json: result(posts[3], {
      status: "insufficient",
      answer: "",
      citations: [],
    }),
  });
  await expect(page.getByText(/shared evidence is insufficient/)).toBeVisible();
  expect(posts.length).toBe(4);
});
