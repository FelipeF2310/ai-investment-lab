import { expect, test as base, type Page } from "@playwright/test";
import hosting from "../showcase/vercel.json" with { type: "json" };
import { readFile } from "node:fs/promises";
import regression from "../../data/demo/quality-regression.json" with { type: "json" };
import missing from "../../data/demo/missing-evidence.json" with { type: "json" };
import supported from "../../data/demo/supported-pilot.json" with { type: "json" };

// Even with no model download, a visitor must be able to find public sources
// and complete a decision. Keep all traffic inside the local production app.
const test = base.extend<{ modelRequests: string[] }>({
  modelRequests: [
    async ({ context, baseURL }, use) => {
      const origin = new URL(baseURL!).origin;
      const models: string[] = [];
      const forbidden: string[] = [];
      await context.route("**/*", async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        if (
          url.origin !== origin ||
          request.method() !== "GET" ||
          /\/(api|evaluation|fixtures|\.artifacts|\.env)(\/|$)/.test(
            url.pathname,
          ) ||
          /localquerycheck|localdraftcheck/i.test(url.href)
        ) {
          forbidden.push(`${request.method()} ${url.origin}${url.pathname}`);
          return route.abort();
        }
        // Exercise the deployed CSP on the local build too. Eager Ajv
        // compilation used to prevent the public client from hydrating.
        if (request.resourceType() === "document") {
          const response = await route.fetch();
          const headers = response.headers();
          for (const { key, value } of hosting.headers[0].headers)
            headers[key.toLowerCase()] = value;
          return route.fulfill({ response, headers });
        }
        if (url.pathname.startsWith("/models/")) {
          models.push(url.pathname);
          return route.fulfill({ status: 404, body: "Model unavailable" });
        }
        return route.continue();
      });
      await use(models);
      expect(forbidden, "Visitor data and search stay local").toEqual([]);
    },
    { auto: true },
  ],
});

const view = (page: Page, name: string) =>
  page
    .getByRole("navigation", { name: "Review views" })
    .getByRole("button", { name, exact: true })
    .click();

test("public search degrades to keywords and inspects the selected case's exact source on mobile", async ({
  page,
  modelRequests,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/demo");
  const select = page.getByLabel("Example case", { exact: true });
  const panel = page.getByRole("region", { name: "Search case documents" });
  const input = panel.getByRole("textbox", { name: "Search documents" });
  let previous = "";
  for (const [packet, successes] of [
    [regression, 80],
    [missing, 78],
  ] as const) {
    if (previous) {
      await select.selectOption(packet.packet_id);
      await expect(page).toHaveURL(/packet=missing-evidence/);
    }
    await expect(select).toHaveValue(packet.packet_id);
    await expect(
      page.getByRole("radio", { name: "Live AI review" }),
    ).toHaveCount(0);
    await view(page, "Evidence");
    await expect(page.locator("#evidence-highlights-title")).toBeFocused();
    await expect(
      panel.getByRole("heading", { name: "Search case documents" }),
    ).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(input).toBeFocused();
    await expect(
      page.getByRole("radio", { name: "Live AI review" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", {
        name: /live review|recorded document review/i,
      }),
    ).toHaveCount(0);
    const historical = page.getByText("What an earlier AI review found");
    if (previous) await expect(historical).toHaveCount(0);
    else {
      await historical.click();
      await page
        .getByRole("button", { name: "80 of 100 in the pilot" })
        .click();
      await expect(page.getByRole("dialog").locator(".cited p")).toContainText(
        "successful=80",
      );
      await page.keyboard.press("Escape");
      await historical.click();
    }
    await expect(input).toHaveValue("");
    const attempts = modelRequests.length;
    await input.fill(
      `candidate complex successful ${successes} localquerycheck`,
    );
    expect(modelRequests).toHaveLength(previous ? 1 : 0);
    await expect(panel.getByRole("button", { name: /^Inspect / })).toHaveCount(
      0,
    );
    await panel.getByRole("button", { name: "Search", exact: true }).click();
    await expect(panel.getByRole("status")).toContainText(
      /keyword search only/i,
    );
    expect(modelRequests.slice(attempts)).toEqual(["/models/potion-8m-v1.bin"]);
    const source = packet.sources.find(({ id }) => id === "pilot-data")!;
    const span = source.spans.find(({ id }) => id === "m4")!;
    const match = panel.getByRole("listitem").filter({ hasText: span.text });
    await expect(match).toBeVisible();
    if (previous) await expect(panel).not.toContainText(previous);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    ).toBe(true);
    const inspect = match.getByRole("button", {
      name: `Inspect ${span.id} in ${source.title}`,
      exact: true,
    });
    await inspect.press("Enter");
    const drawer = page.getByRole("dialog", { name: source.title });
    await expect(drawer.locator(".cited p")).toHaveText(span.text);
    await page.keyboard.press("Escape");
    await expect(inspect).toBeFocused();
    previous = span.text;
  }
  await view(page, "Decision brief");
  await expect(page.getByRole("radio", { name: /^Expand/ })).toBeDisabled();
  await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
});

test("a linked public case keeps the human decision separate from the example through save, export and restore", async ({
  page,
}) => {
  await page.goto("/demo?packet=supported-pilot");
  const select = page.getByLabel("Example case", { exact: true });
  await expect(select).toHaveValue(supported.packet_id);
  await view(page, "Value scenario");
  await page.getByLabel("Useful realization (%)", { exact: true }).fill("25");
  await view(page, "Decision brief");
  const humanChoice = page.getByRole("radio", {
    name: "Retain the current process",
  });
  await humanChoice.check();
  const rationale = page.getByLabel("Rationale", { exact: true });
  const reason = "LocalDraftCheck — wait for a credible capacity plan.";
  await rationale.fill(reason);
  await page
    .getByLabel("What would change your decision?")
    .fill("Validate the monthly cost assumptions.");
  await page.getByLabel("Next review owner role").fill("Operations");
  await page.getByLabel("Next review date").fill("2027-01-15");
  await page.getByRole("button", { name: "Save local draft" }).click();
  await expect(page.locator(".save-status")).toContainText("Saved locally");
  const exporting = page.getByRole("button", { name: "Export JSON record" });
  const pending = page.waitForEvent("download");
  await exporting.click();
  const file = await pending;
  const record = JSON.parse(await readFile(await file.path(), "utf8"));
  expect(record.mode).toBe("scripted_example");
  expect(record.synthetic).toBe(true);
  expect(record.live_run).toBeUndefined();
  expect(record.binding.packet_id).toBe(supported.packet_id);
  expect(record.evidence_snapshot).toEqual(supported);
  expect(record.authored_review.proposed_action).toBe("expand");
  expect(record.decision).toMatchObject({
    action: "retain",
    rationale: reason,
  });
  expect(record.assumptions.realization_rate).toBe(0.25);
  expect(record.economics.value_less_incremental_cost).toBe(-750);
  await page.reload();
  await expect(select).toHaveValue(supported.packet_id);
  await view(page, "Decision brief");
  await expect(rationale).toHaveValue("");
  await page.getByRole("button", { name: "Restore stored draft" }).click();
  await expect(humanChoice).toBeChecked();
  await expect(rationale).toHaveValue(reason);
  await expect(exporting).toBeDisabled();
  await view(page, "Value scenario");
  await expect(
    page.getByLabel("Useful realization (%)", { exact: true }),
  ).toHaveValue("25");
});

test("a late, invalid model cannot replace a new query or supply unverified results", async ({
  page,
}) => {
  const pending = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();
  let downloads = 0;
  await page.route("**/models/potion-8m-v1.bin", async (route) => {
    downloads++;
    started.resolve();
    await pending.promise;
    await route.fulfill({ status: 200, body: "corrupt model" });
  });
  await page.goto("/demo");
  await view(page, "Evidence");
  const panel = page.getByRole("region", { name: "Search case documents" });
  const input = panel.getByRole("textbox");
  await input.fill("complex cases");
  await input.press("Enter");
  await started.promise;
  await expect(panel.getByRole("progressbar")).toBeVisible();
  await input.fill("costs");
  await expect(panel.getByRole("progressbar")).toHaveCount(0);
  await input.press("Enter");
  pending.resolve();
  await expect(panel.getByRole("status")).toContainText(/keyword search only/i);
  await expect(panel.getByRole("status")).toContainText("integrity check");
  expect(downloads).toBe(1);
  await expect(panel.getByRole("listitem")).toHaveCount(1);
  await expect(panel.getByRole("listitem")).toContainText(
    "incremental monthly operating cost",
  );
  await view(page, "Overview");
  await view(page, "Evidence");
  await expect(input).toHaveValue("costs");
  await expect(panel.getByRole("listitem")).toHaveCount(1);
});

test("offline search preserves the case and query, and retries only on request", async ({
  page,
  context,
  modelRequests,
}) => {
  await page.goto("/demo");
  await view(page, "Evidence");
  const panel = page.getByRole("region", { name: "Search case documents" });
  const status = panel.getByRole("status", { name: "Search status" });
  const input = panel.getByRole("textbox");
  await context.setOffline(true);
  await input.fill("costs");
  await input.press("Enter");
  await expect(status).toContainText(/keyword search only.*offline/i);
  await expect(panel.getByRole("listitem")).toContainText(
    "incremental monthly operating cost",
  );
  await context.setOffline(false);
  expect(modelRequests).toEqual([]);
  await panel.getByRole("button", { name: "Retry model download" }).click();
  await expect(status).toContainText("couldn’t be downloaded");
  await expect(input).toHaveValue("costs");
  await expect(input).toBeFocused();
  await expect(panel.getByRole("listitem")).toContainText(
    "incremental monthly operating cost",
  );
  expect(modelRequests).toEqual(["/models/potion-8m-v1.bin"]);
});

test("download reports actual bytes, treats compressed lengths as unknown and drops stale progress", async ({
  page,
}) => {
  // Hold each response between chunks so progress is observable even on fast CI.
  await page.addInitScript(() => {
    const nativeFetch = window.fetch.bind(window);
    let downloads = 0;
    window.fetch = (input, init) => {
      const url = new URL(
        input instanceof Request ? input.url : input.toString(),
        location.href,
      );
      if (url.pathname !== "/models/potion-8m-v1.bin")
        return nativeFetch(input, init);
      const headers = new Headers({ "content-length": "100000" });
      if (++downloads === 2) headers.set("content-encoding", "gzip");
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(new Uint8Array(25000));
          window.addEventListener(
            "finish-test-model",
            () => {
              controller.enqueue(new Uint8Array(75000));
              controller.close();
            },
            { once: true },
          );
        },
      });
      return Promise.resolve(new Response(stream, { headers }));
    };
  });
  await page.goto("/demo");
  await view(page, "Evidence");
  const panel = page.getByRole("region", { name: "Search case documents" });
  const progress = panel.getByRole("progressbar", {
    name: "Search model download",
  });
  const input = panel.getByRole("textbox");
  await input.fill("costs");
  await input.press("Enter");
  await expect(progress).toHaveJSProperty("value", 25000);
  await expect(progress).toHaveJSProperty("max", 100000);
  await expect(progress).toHaveAttribute(
    "aria-valuetext",
    "25% · 25 kB received",
  );
  await expect(panel).toContainText("25% · 25 kB received");
  await page.evaluate(() =>
    window.dispatchEvent(new Event("finish-test-model")),
  );
  await expect(panel.getByRole("status")).toContainText("integrity check");
  await panel.getByRole("button", { name: "Retry model download" }).click();
  await expect(panel).toContainText("25 kB received");
  await expect(progress).toHaveJSProperty("position", -1);
  await expect(progress).not.toHaveAttribute("aria-valuetext");
  await view(page, "Overview");
  await page.evaluate(() =>
    window.dispatchEvent(new Event("finish-test-model")),
  );
  await view(page, "Evidence");
  await expect(input).toHaveValue("costs");
  await expect(progress).toHaveCount(0);
  await expect(panel.getByRole("status")).toBeEmpty();
  await expect(panel.getByRole("listitem")).toHaveCount(0);
});
