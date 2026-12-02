import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const root = fileURLToPath(new URL("..", import.meta.url));
const command = process.argv[2] ?? "preflight";
if (process.argv.length > 3 || !["preflight", "status", "readiness-count", "smoke", "development"].includes(command)) {
  console.error("Usage: npm run evaluate:live -- preflight|status|readiness-count|smoke|development");
  process.exit(2);
}
// Local-only configuration; never print or serialize environment values.
const localEnv = resolve(root, ".env.local");
if (existsSync(localEnv)) process.loadEnvFile(localEnv);
const result = spawnSync(process.execPath, [
  resolve(root, "web/node_modules/@playwright/test/cli.js"),
  "test", "--config", "evaluation/live-command.config.ts", "--pass-with-no-tests",
], {
  cwd: resolve(root, "web"),
  env: { ...process.env, AIL_LIVE_COMMAND: command },
  stdio: "inherit",
});
process.exitCode = result.status ?? 1;
