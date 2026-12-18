import { expect } from "@playwright/test";
import { test } from "./intercept";
import { pilotDigest } from "../lib/domain/pilot-analysis";
import { readFile } from "node:fs/promises";
test("mapped visitor review with anonymous groups, explicit consent, citations and bound export", async ({
  page,
  posts,
}) => {
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.goto("/");
  await click("Use your own CSV");
  const data =
    "phase,group,outcome\nBefore,PrivateA,pass\nBefore,PrivateB,fail\nAfter,PrivateA,pass\nAfter,PrivateB,pass";
  await page
    .getByLabel("Pilot results CSV")
    .setInputFiles({
      name: "VisitorDraft.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(data),
    });
  for (const key of [
    "Initiative name",
    "Decision requested",
    "What counts as success?",
  ])
    await page.getByLabel(key).fill("VisitorDraft");
  await page.getByLabel(/I confirm the mapping/).check();
  await click("Review my evidence");
  await page.getByText("Optional AI analysis", { exact: true }).click();
  const consent = page.getByLabel(/I agree to share/);
  await expect(consent).not.toBeChecked();
  await consent.check();
  expect(posts.length).toBe(0);
  await click("Send for AI analysis");
  await expect.poll(() => posts.length).toBe(1);
  const body = posts[0].request().postDataJSON();
  expect(JSON.stringify(body)).not.toMatch(/Private|VisitorDraft|Before|After/);
  expect(body.version).toEqual("mapped-quality-v1");
  expect(body.evidence_sha256).toBe(await pilotDigest(body.evidence));
  const result = {
    request_id: body.request_id,
    evidence_sha256: body.evidence_sha256,
    version: body.version,
    model: "gpt-6.2-sol",
    analysis: "Controlled comparison of G1 and G2.",
    elapsed_ms: 1500,
    usage: { input_tokens: 1000, output_tokens: 120, total_tokens: 1120 },
    citations: ["baseline-G1", "candidate-G1", "baseline-G2", "candidate-G2"],
    next_check: "Verify coverage.",
  };
  await posts[0].fulfill({ json: result });
  await page.getByText("Inspect cited CSV rows").click();
  await expect(page.getByRole("region", { name: "AI analysis" })).toContainText(
    "PrivateA",
  );
  await click("Decision brief");
  await page.getByLabel("Next step", { exact: true }).selectOption("revise");
  for (const label of [
    "Rationale",
    "Next review owner role",
    "What would change your decision?",
  ])
    await page.getByLabel(label, { exact: true }).fill("Reviewer text");
  await page.getByLabel("Next review date").fill("2027-02-12");
  const dl = page.waitForEvent("download");
  await click("Export JSON record");
  const record = JSON.parse(await readFile(await (await dl).path(), "utf8"));
  expect(record.ai_analysis.shared_evidence).toEqual(body.evidence);
  expect(record.ai_analysis.result).toEqual(result);
  expect(posts).toHaveLength(1);
});
