import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: ".",
  testMatch: "*.spec.ts",
  workers: 1,
  retries: 0,
  forbidOnly: true,
  use: {
    baseURL: "http://127.0.0.1:3221",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command:
      "python3 -m http.server 3221 --bind 127.0.0.1 --directory ../showcase/out",
    url: "http://127.0.0.1:3221",
    reuseExistingServer: false,
    stdout: "ignore",
    stderr: "ignore",
  },
});
