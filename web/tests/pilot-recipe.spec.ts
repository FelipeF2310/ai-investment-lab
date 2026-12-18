import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { importDataset, suggestMapping } from "../lib/domain/adaptive-import";
import { prepareStudy } from "../lib/domain/adaptive-review";
import { blankScenario } from "../lib/domain/pilot-review";
import { blankValue } from "../lib/domain/business-value";
import { previewRecipe, serializeRecipe } from "../lib/domain/pilot-recipe";

const csv =
  "Phase,Group,Outcome,Notes\nBefore,Books,pass,PRIVATE-ONE\nAfter,Books,fail,PRIVATE-TWO";
const next =
  "Outcome,Phase,Group,Region\npass,Before,Games,North\npass,After,Games,North";
const source = (text: string) => importDataset(new File([text], "private.csv"));
const initiative = {
  title: "Order check",
  proposal: "Extend the order check?",
  success: "Correct item",
  comparable: true,
};
const targets = { floor: 87.5, coverage: 96, decline: 0.75 };
async function pilot(text = csv) {
  const data = await source(text);
  const study = await prepareStudy(
    data,
    { criteria: targets, initiative, mapping: suggestMapping(data) },
    new AbortController().signal,
  );
  if (!("data" in study)) throw Error();
  return study;
}

test("recipe round trip matches exact headers across reordering and prompts review of new labels", async () => {
  const saved = await pilot();
  const json = serializeRecipe(
    saved,
    { ...blankScenario, realization_rate: "0" },
    blankValue,
  );
  expect(json).not.toMatch(
    /PRIVATE|Books|private.csv|comparable|input_sha256|candidate_count/,
  );
  const data = await source(next.replace("pass,After", "pending,After"));
  const preview = previewRecipe(json, data);
  expect(preview.mapping).toMatchObject({
    mode: "records",
    group: 2,
    outcome: 0,
    variant: 1,
    successes: ["pass"],
    failures: [],
    unresolved: [],
  });
  expect(preview.criteria).toEqual(targets);
  expect(preview.scenario.fields).toMatchObject({
    realization_rate: "0",
    monthly_cases: "",
  });
  expect(preview.initiative.comparable).toBeNull();
  expect(preview.changes.join(" ")).toMatch(
    /Region.*Notes.*order.*pending.*fail/,
  );
  await expect(
    prepareStudy(data, preview, new AbortController().signal),
  ).rejects.toThrow(/Classify/);
  preview.mapping.unresolved.push("pending");
  const review = await prepareStudy(
    data,
    preview,
    new AbortController().signal,
  );
  if (!("data" in review)) throw Error();
  expect(review.overall.candidate?.unresolved).toBe(1);
  expect(review.input_sha256).not.toBe(saved.input_sha256);
});

test("recipe round trip keeps only the selected business model and rechecks aggregate counts", async () => {
  const totals =
    "phase,eligible,observed,successful\nBefore,10,9,8\nAfter,10,10,9";
  const saved = await pilot(totals);
  const fields = {
    baseline: "5",
    pilot: "2",
    unit_value_usd: "20",
    monthly_cost_usd: "",
    volume: "400",
  };
  const json = serializeRecipe(
    saved,
    { ...blankScenario, hourly_value: "789" },
    {
      kind: "error",
      drafts: { error: fields, fraud: { ...fields, volume: "8888" } },
    },
  );
  expect(json).not.toMatch(/fraud|8888|789/);
  const preview = previewRecipe(json, saved.data);
  expect(preview.scenario).toEqual({
    fields: blankScenario,
    valueDraft: { kind: "error", drafts: { error: fields } },
  });
  const changed = await source(totals.replace("10,10,9", "10,9,10"));
  await expect(
    prepareStudy(
      changed,
      previewRecipe(json, changed),
      new AbortController().signal,
    ),
  ).rejects.toThrow(/successful cannot exceed/);
});

test("recipe rejects role collisions, changed process values, missing headers and untrusted fields", async () => {
  const saved = await pilot();
  const json = serializeRecipe(saved, blankScenario, blankValue);
  const obj = JSON.parse(json);
  for (const patch of [
    { version: "pilot-recipe/2" },
    { initiative: { ...obj.initiative, title: "Hidden\nnewline" } },
    { decision: "expand" },
    { criteria: { ...targets, coverage: 89.111 } },
    { initiative: { ...initiative, comparable: true } },
    { roles: { ...obj.roles, date: "Outcome" } },
    { roles: { ...obj.roles, eligible: "Notes" } },
    { failures: ["pass"] },
    { scenario: { ...obj.scenario, model: "__proto__" } },
    {
      scenario: {
        ...obj.scenario,
        fields: { ...blankScenario, realization_rate: "101" },
      },
    },
  ]) {
    expect(() =>
      previewRecipe(JSON.stringify({ ...obj, ...patch }), saved.data),
    ).toThrow();
  }
  const renamed = await source(csv.replace("Group", "NewGroup")),
    changed = await source(csv.replace("After", "now"));
  expect(() => previewRecipe(json, renamed)).toThrow(
    /missing the mapped column/,
  );
  expect(() => previewRecipe(json, changed)).toThrow(/Process values changed/);
  expect(() => previewRecipe(" ".repeat(262145), saved.data)).toThrow(
    /256 KiB/,
  );
  expect(() =>
    serializeRecipe(
      saved,
      { ...blankScenario, hourly_value: "-1" },
      blankValue,
    ),
  ).toThrow(/Correct/);
});

test("download and reuse a recipe locally without replacing the draft on preview or accepting earlier comparability", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  const upload = (content: string) =>
    page.getByLabel("Pilot results CSV").setInputFiles({
      name: "review.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(content),
    });
  const title = page.getByLabel("Initiative name");
  const mix = page.getByLabel("Were the baseline");
  const confirm = page.getByLabel(/I confirm the mapping/);
  await page.goto("/demo");
  await click("Use your own CSV");
  const requests: string[] = [];
  await page.route("**/*", (r) => {
    requests.push(r.request().method());
    return r.abort();
  });
  await upload(csv);
  await expect(confirm).toBeVisible();
  await title.fill(initiative.title);
  await page.getByLabel("What counts as success?").fill(initiative.success);
  await page.getByLabel("Decision requested").fill(initiative.proposal);
  await mix.selectOption("true");
  await confirm.check();
  await click("Review my evidence");
  await click("Value scenario");
  await page.getByLabel("Monthly cases").fill("5000");
  await click("Decision brief");
  await page
    .getByLabel("Rationale", { exact: true })
    .fill("My private rationale");
  await click("Overview");
  await page.getByText("Analysis recipe", { exact: true }).click();
  const pending = page.waitForEvent("download");
  await click("Download recipe");
  const raw = await readFile(await (await pending).path(), "utf8");
  expect(raw).not.toMatch(/PRIVATE|private rationale|comparable/);
  await click("Edit inputs");
  await upload(next);
  await expect(page.getByLabel("Primary group")).toHaveValue("2");
  await title.fill("Keep draft");
  await confirm.check();
  await page.getByText("Reuse an analysis recipe", { exact: true }).click();
  const recipeInput = page.getByLabel("Analysis recipe JSON");
  const read = (body: string) =>
    recipeInput.setInputFiles({
      name: "pilot-recipe.json",
      mimeType: "application/json",
      buffer: Buffer.from(body),
    });
  await read("{}");
  await expect(page.getByText(/Expected a pilot recipe/)).toBeVisible();
  await read(raw);
  await expect(page.getByText(/Column order changed/)).toBeVisible();
  await expect(title).toHaveValue("Keep draft");
  await expect(confirm).toBeChecked();
  await click("Apply recipe");
  await expect(title).toHaveValue(initiative.title);
  await expect(mix).toHaveValue("");
  await expect(confirm).not.toBeChecked();
  await confirm.check();
  await expect(
    page.getByRole("button", { name: "Review my evidence" }),
  ).toBeDisabled();
  await mix.selectOption("unknown");
  await confirm.check();
  page.once("dialog", (dialog) => dialog.accept());
  await click("Review my evidence");
  await click("Value scenario");
  await expect(page.getByLabel("Monthly cases")).toHaveValue("5000");
  await click("Decision brief");
  await expect(page.getByLabel("Rationale", { exact: true })).toHaveValue("");
  expect(requests).toEqual([]);
});
