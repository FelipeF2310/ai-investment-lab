import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: ".",
  testMatch: "run.spec.ts",
  workers: 1,
  retries: 0,
  reporter: "list",
  outputDir: "../../.artifacts/b09-evaluation/driver-results",
  // No browser, webServer, live endpoint or ambient model configuration.
});
