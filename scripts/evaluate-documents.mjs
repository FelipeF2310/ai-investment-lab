import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
const root = fileURLToPath(new URL("..", import.meta.url));
const command = process.argv[2] ?? "preflight";
if (process.argv.length > 3 || !["preflight", "smoke", "development", "ablation", "assessment", "targeted-smoke", "targeted-development", "retrieval-smoke", "retrieval-development", "retrieval-remaining", "assessment-followup-smoke", "assessment-followup"].includes(command)) {
  console.error("Usage: node scripts/evaluate-documents.mjs preflight|smoke|development|ablation|assessment|targeted-smoke|targeted-development|retrieval-smoke|retrieval-development|retrieval-remaining|assessment-followup-smoke|assessment-followup");
  process.exit(2);
}
// This CLI alone reads local credentials. Browser/build configuration stays off.
const env = "/Users/felipefurtado/Projects/ai-investment-lab/.env.local";
if (existsSync(env)) process.loadEnvFile(env);
const result = spawnSync(process.execPath, [resolve(root, "web/node_modules/@playwright/test/cli.js"), "test", "--config", "evaluation/document-command.config.ts", "--pass-with-no-tests"], {
  cwd: resolve(root, "web"), env: { ...process.env, AIL_DOCUMENT_COMMAND: command, REVIEW_LIVE_ENABLED: "false" }, stdio: "inherit",
});
process.exitCode = result.status ?? 1;
