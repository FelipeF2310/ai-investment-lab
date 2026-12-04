import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const root = fileURLToPath(new URL("..", import.meta.url));
const command = process.argv[2] ?? "preflight";
const reconciliation = command === "reconcile-count";
const dispatchId = reconciliation ? process.argv[3] : "";
const apply = reconciliation && process.argv[4] === "--apply";
if (reconciliation
  ? !/^call-\d{3}$/.test(dispatchId ?? "") || process.argv.length > 5 || (process.argv.length === 5 && !apply)
  : process.argv.length > 3 || !["preflight", "status", "readiness-count", "smoke", "development"].includes(command)) {
  console.error("Usage: npm run evaluate:live -- preflight|status|readiness-count|smoke|development OR reconcile-count call-NNN [--apply]");
  process.exit(2);
}
// Local-only configuration; never print or serialize environment values.
const localEnv = resolve(root, ".env.local");
if (!reconciliation && existsSync(localEnv)) process.loadEnvFile(localEnv);
const result = spawnSync(process.execPath, [
  resolve(root, "web/node_modules/@playwright/test/cli.js"),
  "test", "--config", "evaluation/live-command.config.ts", "--pass-with-no-tests",
], {
  cwd: resolve(root, "web"),
  env: { ...process.env, AIL_LIVE_COMMAND: command,
    AIL_RECONCILE_DISPATCH: dispatchId ?? "", AIL_RECONCILE_APPLY: apply ? "true" : "false" },
  stdio: "inherit",
});
process.exitCode = result.status ?? 1;
