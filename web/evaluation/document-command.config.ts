import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: ".",
  testMatch: /never-a-document-test/,
  globalSetup: "./document-cli.ts",
  workers: 1,
  retries: 0,
  reporter: "list",
  outputDir: "../../.artifacts/document-command",
});
