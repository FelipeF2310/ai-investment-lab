// Exercise the published static entry, including the actual quantized model.
// Run against the loopback preview or an explicitly supplied public URL.
import { createRequire } from "node:module";
import { mkdir, readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const { chromium, expect } = createRequire(
  new URL("../web/package.json", import.meta.url),
)("@playwright/test");
const origin = new URL(process.argv[2] || "http://127.0.0.1:3220").origin;
const output = ".artifacts/public-demo/screens";
await mkdir(output, { recursive: true });
const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
  });
  page.setDefaultTimeout(12000);
  const issues = [];
  let models = 0;
  page.on("pageerror", (e) => issues.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") issues.push(m.text().slice(0, 180));
  });
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname === "/models/potion-8m-v1.bin") models++;
    if (
      url.protocol !== "blob:" &&
      (url.origin !== origin ||
        request.method() !== "GET" ||
        /\/api\/|budget|expenses|draftcheck/i.test(url.href))
    )
      issues.push("Unexpected request " + url.pathname);
  });
  const view = (name) =>
    page
      .getByRole("navigation", { name: "Review views" })
      .getByRole("button", { name, exact: true })
      .click();
  const select = page.getByLabel("Example case", { exact: true });
  const capture = async (name) => {
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      true,
      "Overflow at " + name,
    );
    await page.screenshot({
      path: output + "/" + name + ".png",
      animations: "disabled",
    });
  };
  const panel = page.getByRole("region", { name: "Search case documents" });
  const search = async (query, expected) => {
    const input = panel.getByRole("textbox", { name: "Search documents" });
    await input.fill(query);
    await input.press("Enter");
    await expect(panel.getByRole("status")).toContainText("On-device AI", {
      timeout: 22000,
    });
    const matches = panel
      .getByRole("listitem")
      .getByRole("button", { name: /^Inspect / });
    const refs = (await matches.allTextContents()).map((s) =>
      s.split(" ").pop(),
    );
    console.log(query, refs);
    if (expected.length === 0) assert.deepEqual(refs, []);
    else
      for (const ref of expected)
        assert.ok(refs.includes(ref), "Expected " + ref);
    return matches;
  };
  const { headers } = JSON.parse(
    await readFile(
      new URL("../web/showcase/vercel.json", import.meta.url),
      "utf8",
    ),
  );
  const local = new URL(origin).hostname === "127.0.0.1";
  if (local)
    await page.route(origin + "/**", async (route) => {
      if (route.request().resourceType() !== "document")
        return route.continue();
      const response = await route.fetch();
      const values = response.headers();
      for (const { key, value } of headers[0].headers)
        values[key.toLowerCase()] = value;
      return route.fulfill({ response, headers: values });
    });
  const response = await page.goto(origin);
  for (const { key, value } of headers[0].headers)
    assert.equal(await response.headerValue(key), value, key);
  await expect(select).toHaveValue("quality-regression");
  await capture("01-overview");
  await view("Evidence");
  await expect(panel).toBeVisible();
  assert.equal(models, 0);
  const matches = await search("How many complex cases were successful?", [
    "m2",
    "m4",
  ]);
  await capture("02-evidence");
  await matches.filter({ hasText: "m4" }).click();
  await expect(page.getByRole("dialog").locator(".cited p")).toContainText(
    "successful=80",
  );
  await capture("03-source");
  await page.keyboard.press("Escape");
  await search("Did AI quality fall for complex cases?", ["m2", "m4"]);
  await search("budget expenses", ["e2"]);
  await search("galaxies tennis", []);
  await select.selectOption("missing-evidence");
  await view("Evidence");
  await search("missing evidence", ["m3", "m4", "r4"]);
  await search("Which reviews remain unresolved?", ["r4"]);
  await view("Decision brief");
  await expect(page.getByRole("radio", { name: /^Expand/ })).toBeDisabled();
  await select.selectOption("supported-pilot");
  await view("Value scenario");
  await page.getByLabel("Useful realization (%)", { exact: true }).fill("25");
  await capture("04-scenario");
  await view("Decision brief");
  await page.getByRole("radio", { name: "Retain the current process" }).check();
  const rationale = page.getByLabel("Rationale", { exact: true });
  const reason = "DraftCheck — capacity value does not cover this cost at 25%.";
  await rationale.fill(reason);
  await page
    .getByLabel("What would change your decision?")
    .fill("Confirm a better use for the time.");
  await page.getByLabel("Next review owner role").fill("Operations");
  await page.getByLabel("Next review date").fill("2030-01-01");
  await page.getByRole("button", { name: "Save local draft" }).click();
  await expect(page.locator(".save-status")).toContainText("Saved locally");
  await capture("05-decision");
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export JSON record" }).click();
  const record = JSON.parse(
    await readFile(await (await downloading).path(), "utf8"),
  );
  assert.equal(record.binding.packet_id, "supported-pilot");
  assert.equal(record.mode, "scripted_example");
  assert.equal(record.live_run, undefined);
  assert.equal(record.authored_review.proposed_action, "expand");
  assert.equal(record.decision.action, "retain");
  assert.equal(record.decision.rationale, reason);
  assert.equal(record.economics.value_less_incremental_cost, -750);
  assert.equal(models, 1);
  await page.reload();
  await expect(select).toHaveValue("supported-pilot");
  await view("Decision brief");
  await page.getByRole("button", { name: "Restore stored draft" }).click();
  await expect(rationale).toHaveValue(reason);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(origin + "/?packet=missing-evidence");
  await expect(select).toHaveValue("missing-evidence");
  await capture("06-mobile");
  await view("Evidence");
  await search("Which reviews remain unresolved?", ["r4"]);
  await capture("07-mobile-search");
  await page.goto(origin + "/?packet=unlisted");
  await expect(
    page.getByRole("heading", { name: "Case unavailable" }),
  ).toBeVisible();
  for (const path of [
    "/api/review",
    "/api/document-search",
    "/api/document-recording",
    "/evaluation/campaign.v1.json",
    "/fixtures/document-corpus/corpus/manifest.json",
  ]) {
    const response = await page.request.get(origin + path);
    assert.equal(response.status(), 404, path);
  }
  assert.deepEqual(issues, []);
  console.log(
    "Passed",
    origin,
    "· 3 cases, real local search, citation, scenario, decision, save, export, restore, mobile, unavailable routes and request checks",
  );
} finally {
  await browser.close();
}
