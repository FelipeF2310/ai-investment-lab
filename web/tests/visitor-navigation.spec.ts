import { expect, test, type Page } from "@playwright/test";

const allowsDiscard = (page: Page) =>
  page.evaluate(() =>
    window.dispatchEvent(new Event("beforeunload", { cancelable: true })),
  );

test("Back and Forward keep the same example and the private CSV draft in this tab", async ({
  page,
}) => {
  await page.goto("/demo");
  const example = page.getByLabel("Example case", { exact: true });
  await example.selectOption("supported-pilot");
  const url = page.url();
  await page.getByRole("button", { name: "Use your own CSV" }).click();
  const name = page.getByLabel("Initiative name");
  await expect(name).toBeVisible();
  expect(await allowsDiscard(page)).toBe(true);
  const marker = "unsubmitted-LOCAL-4627";
  await name.fill(marker);
  await expect.poll(() => allowsDiscard(page)).toBe(false);
  expect(page.url()).toBe(url);
  expect(
    await page.evaluate(() =>
      JSON.stringify([history.state, localStorage, sessionStorage]),
    ),
  ).not.toContain(marker);
  await page.goBack();
  await expect(example).toHaveValue("supported-pilot");
  await expect(example).toBeFocused();
  expect(await allowsDiscard(page)).toBe(false);
  await page.goForward();
  await expect(name).toHaveValue(marker);
  await page.getByRole("button", { name: "Back to examples" }).click();
  await page.getByRole("button", { name: "Resume local review" }).click();
  await expect(name).toHaveValue(marker);
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Clear my data" }).click();
  await expect(name).toHaveValue("");
  await expect.poll(() => allowsDiscard(page)).toBe(true);
  await page.goBack();
  await expect(example).toHaveValue("supported-pilot");
  await page.goBack();
  await expect(example).toHaveValue("quality-regression");
});

test("switching from a long case starts the next case at its heading", async ({
  page,
}) => {
  await page.setViewportSize({ width: 768, height: 900 });
  await page.goto("/demo");
  await page.getByRole("button", { name: "Review this proposal" }).click();
  await page.evaluate(() =>
    window.scrollTo(0, document.documentElement.scrollHeight),
  );
  const example = page.getByLabel("Example case", { exact: true });
  await example.selectOption("supported-pilot");
  await expect(example).toHaveValue("supported-pilot");
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await expect(page.locator("main h1").first()).toBeInViewport();
  await page.goBack();
  await expect(example).toHaveValue("quality-regression");
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
});

test("narrow evidence has both directions within reach, with scenario edits retained", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/demo");
  const selector = page.getByLabel("Example case", { exact: true });
  await expect(selector).toBeVisible();
  expect(
    await selector.evaluate((el) => el.getBoundingClientRect().height),
  ).toBeGreaterThanOrEqual(44);
  const open = page.getByRole("button", { name: "Review this proposal" });
  await expect(open).toBeInViewport({ ratio: 1 });
  await open.click();
  await page.evaluate(() =>
    window.scrollTo(0, document.documentElement.scrollHeight / 2),
  );
  const back = page.getByRole("button", {
    name: "Back to overview",
    exact: true,
  });
  const next = page.getByRole("button", { name: "Continue to value scenario" });
  await expect(back).toBeInViewport({ ratio: 1 });
  await expect(next).toBeInViewport({ ratio: 1 });
  await back.click();
  await open.click();
  await next.click();
  const realization = page.getByLabel("Useful realization (%)", {
    exact: true,
  });
  await realization.fill("25");
  await page
    .getByRole("button", { name: "Back to evidence", exact: true })
    .click();
  await next.click();
  await expect(realization).toHaveValue("25");
  await expect(page.locator(".section-intro .pill")).toBeInViewport({
    ratio: 1,
  });
  await page.getByRole("button", { name: "Continue to your decision" }).click();
  await expect(page.locator(".section-intro .pill")).toBeInViewport({
    ratio: 1,
  });
});

test("reopening CSV after reload takes only one Back to examples", async ({
  page,
}) => {
  await page.goto("/demo");
  const open = page.getByRole("button", { name: "Use your own CSV" });
  const back = page.getByRole("button", { name: "Back to examples" });
  await open.click();
  await expect(back).toBeVisible();
  await page.reload();
  await open.click();
  await back.click();
  await expect(open).toBeVisible();
});
