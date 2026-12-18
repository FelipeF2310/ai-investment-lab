import { expect, type Page, type Route } from "@playwright/test";
import { test } from "./intercept";
import { guideDigest, validContext } from "../lib/domain/pilot-guide";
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
  await click(page, "Chat about results");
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
  await click(page, "Review for AI");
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
  await click(page, "Chat about results");
  await question(page).fill("What about its coverage?");
  await click(page, "Ask locally");
  await expect(page.getByText(/Freight · Pilot/)).toContainText(
    "50.00% coverage",
  );
  await click(page, "Close chat");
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
  await click(page, "Chat about results");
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
  await click(page, "Review for AI");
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
  await page.keyboard.press("Escape");
  await click(page, "Value scenario");
  await posts[2].fulfill({ json: result(posts[2]) });
  await click(page, "Evidence");
  await click(page, "Chat about results");
  await expect(question(page)).toHaveValue("How much revenue?");
  await expect(page.getByText("Controlled answer about G1.")).toHaveCount(0);
  await click(page, "Review for AI");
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

test("narrow chat in example and template reviews binds AI citations to the active inputs", async ({
  page,
  posts,
}) => {
  await page.setViewportSize({ width: 375, height: 720 });
  await page.goto("/");
  const modal = page.getByRole("dialog", { name: "Chat about results" });
  for (const template of [false, true]) {
    if (template) {
      await click(page, "Use your own CSV");
      await page.getByLabel("Pilot results CSV").setInputFiles({
        name: "VisitorDraft.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(
          [
            "variant,slice,eligible,observed,successful,handling_minutes,review_minutes,correction_minutes,fallback_minutes",
            "baseline,routine,900,900,864,5400,1800,720,180",
            "baseline,complex,100,100,96,900,90,10,0",
            "candidate,routine,900,900,882,3300,1300,400,70",
            "candidate,complex,100,100,96,650,80,10,0",
          ].join("\n"),
        ),
      });
      for (const key of [
        "Initiative name",
        "Decision requested",
        "What counts as success?",
      ])
        await page.getByLabel(key).fill("VisitorDraft");
      await page.getByLabel("Were the baseline").selectOption("true");
      await click(page, "Review my evidence");
    }
    await click(page, "Chat about results");
    await expect(modal).not.toContainText("Controlled answer");
    await question(page).fill("Which group declined most?");
    if (template) {
      await click(page, "Ask locally");
      await expect(modal).toContainText("No group with both rates declined.");
      await question(page).fill("Explain the second group");
    }
    await click(page, "Review for AI");
    await expect(consent(page)).not.toBeChecked();
    await send(page);
    await expect.poll(() => posts.length).toBe(template ? 2 : 1);
    const req = posts.at(-1)!;
    const body = req.request().postDataJSON();
    expect(validContext(body.context)).toBe(true);
    expect(JSON.stringify(body)).not.toMatch(
      /VisitorDraft|complex|routine|5400/,
    );
    expect(body.evidence_sha256).toBe(await guideDigest(body.context));
    await req.fulfill({
      json: result(req, {
        answer: "Controlled answer about G2.",
        citations: ["G2"],
      }),
    });
    await expect(modal).toContainText("Controlled answer about G2.");
    await click(page, "Close chat");
    await click(page, "Value scenario");
    await click(page, "Chat about results");
    await click(page, "Inspect complex evidence");
    if (template) {
      await expect(modal).toContainText("candidate,complex,100,100,96");
      expect(
        await modal.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      ).toBe(true);
      await click(page, "Close chat");
    } else {
      await click(page, "View candidate complex source");
      await expect(page.locator(".source-drawer")).toBeVisible();
      await expect(page.locator(".source-drawer")).not.toContainText(
        "Source unavailable",
      );
      await click(page, "Close source");
    }
  }
  expect(posts).toHaveLength(2);
});

test("the visitor build validates recipe downloads and imports under the hosted content security policy", async ({
  page,
  posts,
}) => {
  await setup(page);
  await page.getByLabel("Were the baseline").selectOption("true");
  await start(page);
  await click(page, "Close chat");
  await click(page, "Overview");
  await page.getByText("Analysis recipe", { exact: true }).click();
  const download = page.waitForEvent("download");
  await click(page, "Download recipe");
  const bytes = await readFile(await (await download).path());
  expect(bytes.toString()).not.toMatch(/IN00|comparable/);
  await click(page, "Edit inputs");
  await page.getByText("Reuse an analysis recipe", { exact: true }).click();
  await page.getByLabel("Analysis recipe JSON").setInputFiles({
    name: "recipe.json",
    mimeType: "application/json",
    buffer: bytes,
  });
  await click(page, "Apply recipe");
  await expect(page.getByLabel("Were the baseline")).toHaveValue("");
  await expect(page.locator("#pilot-mix option:checked")).toHaveText(
    "Choose for this CSV",
  );
  await expect(page.getByLabel(/I confirm the mapping/)).not.toBeChecked();
  expect(posts).toHaveLength(0);
});
