import { test, expect } from "@playwright/test";
import { prepareDevelopmentCaptures } from "./runner";

test("prepare controlled development captures; not model evaluation", async () => {
  const { directory, summary } = await prepareDevelopmentCaptures();
  expect(summary.trials).toBe(12);
  expect(summary.controlled_calls).toBe(18);
  expect(summary.provider_calls).toBe(0);
  console.log(JSON.stringify({ directory, ...summary }, null, 2));
});
