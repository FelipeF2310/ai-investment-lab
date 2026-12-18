import { defineConfig } from "@playwright/test";
// Uses the installed TypeScript loader, with no tests/browser and no network retry.
export default defineConfig({
  testDir: ".",
  testMatch: /never-a-test-file/,
  globalSetup: "./live-cli.ts",
  workers: 1,
  retries: 0,
  reporter: "list",
  outputDir: "../../.artifacts/live-command",
});
