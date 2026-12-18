import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  workers: 2,
  use: {
    baseURL: "http://127.0.0.1:3105",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    // All application-driver runs are deterministic; never spend inherited provider credentials.
    env: {
      REVIEW_LIVE_ENABLED: "false",
      AIL_LOCAL_DOCUMENT_SEARCH: "controlled",
      AIL_LOCAL_DOCUMENT_RECORDINGS: "false",
    },
    command: "npm run start -- --port 3105",
    url: "http://127.0.0.1:3105",
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
