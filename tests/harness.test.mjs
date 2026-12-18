import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseScope } from "../scripts/doctor.mjs";
import { planFor, runVerification, sourceIdentity } from "../scripts/verify.mjs";

const stableSource = async () => ({ head: "test-head", dirty: false, patch_sha256: "test-patch" });
const ready = async () => [{ id: "node", status: "ready" }];
const step = (id, code, extra = {}) => ({ id, command: process.execPath, args: ["-e", code], directory: ".", requires: ["node"], timeout_ms: 5000, ...extra });
async function workspace(t) {
  const root = await mkdtemp(join(tmpdir(), "ai-lab-harness-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

test("harness rejects unknown options and keeps core scope independent of browser readiness", () => {
  assert.equal(parseScope([]), "full");
  assert.equal(parseScope(["--scope", "core"]), "core");
  for (const args of [["--scope", "all"], ["--skip-browser"], ["--scope", "core", "extra"]]) {
    assert.throws(() => parseScope(args), /Usage/);
  }
  assert.ok(planFor("core").every((item) => item.requires.every((id) => id === "node")));
});

test("harness propagates a command failure and records later checks as not run", async (t) => {
  const root = await workspace(t);
  const result = await runVerification({ root, scope: "core", readiness: ready, identity: stableSource, echo: false,
    steps: [step("bad", "console.log('intentional fault'); process.exit(7)"), step("later", "process.exit(0)")] });
  assert.equal(result.exitCode, 1);
  assert.equal(result.report.status, "failed");
  assert.equal(result.report.steps[0].exit_code, 7);
  assert.equal(result.report.steps[1].status, "not_run");
  assert.match(await readFile(join(root, result.report.steps[0].log), "utf8"), /intentional fault/);
  const saved = JSON.parse(await readFile(join(root, result.summaryPath), "utf8"));
  assert.equal(saved.status, "failed");
  assert.ok(saved.ended_at);
});

test("harness records unavailable browser as blocked while retaining completed checks", async (t) => {
  const root = await workspace(t);
  const result = await runVerification({ root, scope: "full", identity: stableSource, echo: false,
    readiness: async () => [...await ready(), { id: "browser", status: "blocked", detail: "No binary installed" }],
    steps: [step("available", "process.exit(0)"), step("browser", "process.exit(0)", { requires: ["node", "browser"] })] });
  assert.equal(result.exitCode, 1);
  assert.equal(result.report.status, "blocked");
  assert.deepEqual(result.report.steps.map((item) => item.status), ["passed", "blocked"]);
  assert.equal(result.report.steps[1].exit_code, undefined);
});

test("a source-capture fault after a failed check cannot relabel that failure as blocked", async (t) => {
  const root = await workspace(t);
  let captures = 0;
  const result = await runVerification({ root, scope: "core", readiness: ready, echo: false,
    identity: async () => {
      if (captures++) throw new Error("Synthetic final identity fault");
      return stableSource();
    },
    steps: [step("bad", "process.exit(7)")] });
  assert.equal(result.report.status, "failed");
  assert.equal(result.report.steps[0].exit_code, 7);
  assert.match(result.report.error, /identity fault/);
  assert.equal(result.exitCode, 1);
});

test("browser artifact paths belong to their verification run and survive a subsequent run", async (t) => {
  const root = await workspace(t);
  const writeArtifacts = `
    const fs = require('node:fs');
    const path = require('node:path');
    const html = process.env.PLAYWRIGHT_HTML_OUTPUT_DIR;
    const output = process.argv[process.argv.indexOf('--output') + 1];
    for (const directory of [html, output]) fs.mkdirSync(directory, { recursive: true });
    fs.writeFileSync(path.join(html, 'index.html'), 'synthetic browser reporter output');
    fs.writeFileSync(path.join(output, 'failure.txt'), 'synthetic artifact');
  `;
  const options = { root, scope: "web", readiness: ready, identity: stableSource, echo: false,
    steps: [step("web_tests", writeArtifacts)] };
  const first = await runVerification(options);
  const second = await runVerification(options);
  const [reportPath, resultsPath] = first.report.steps[0].artifact_directories;
  assert.equal(first.report.status, "passed");
  assert.equal(second.report.status, "passed");
  assert.notDeepEqual(first.report.steps[0].artifact_directories, second.report.steps[0].artifact_directories);
  assert.match(await readFile(join(root, reportPath, "index.html"), "utf8"), /synthetic browser/);
  assert.match(await readFile(join(root, resultsPath, "failure.txt"), "utf8"), /synthetic artifact/);
});

test("harness creates distinct reports and never promotes changed-source evidence to success", async (t) => {
  const root = await workspace(t);
  let captures = 0;
  const options = { root, scope: "core", readiness: ready, echo: false, steps: [step("ok", "process.exit(0)")] };
  const stable = await runVerification({ ...options, identity: stableSource });
  const changed = await runVerification({ ...options, identity: async () => ({ ...await stableSource(), patch_sha256: String(captures++) }) });
  assert.equal(stable.report.scope, "core");
  assert.equal(stable.report.status, "passed");
  assert.equal(changed.report.status, "stale");
  assert.equal(changed.exitCode, 1);
  assert.equal(changed.report.source_changed_during_run, true);
  assert.notEqual(stable.summaryPath, changed.summaryPath);
  assert.equal(JSON.parse(await readFile(join(root, stable.summaryPath), "utf8")).status, "passed");
});

test("source binding notices tracked and untracked edits while excluding generated evidence", async (t) => {
  const root = await workspace(t);
  const git = (...args) => execFileSync("git", args, { cwd: root, stdio: "ignore" });
  git("init", "-q");
  await writeFile(join(root, ".gitignore"), ".artifacts/\n");
  await writeFile(join(root, "subject.txt"), "before\n");
  git("add", ".");
  git("-c", "user.name=Harness Test", "-c", "user.email=harness@example.invalid", "commit", "-qm", "Synthetic test fixture");
  const clean = await sourceIdentity(root);
  await mkdir(join(root, ".artifacts"));
  await writeFile(join(root, ".artifacts", "result.json"), "{}\n");
  assert.deepEqual(await sourceIdentity(root), clean);
  await writeFile(join(root, "subject.txt"), "after\n");
  const changed = await sourceIdentity(root);
  assert.equal(changed.dirty, true);
  assert.notEqual(changed.patch_sha256, clean.patch_sha256);
  await writeFile(join(root, "new-source.txt"), "new file\n");
  assert.notEqual((await sourceIdentity(root)).patch_sha256, changed.patch_sha256);
});

test("harness bounds a hung command and does not run subsequent checks", async (t) => {
  const root = await workspace(t);
  const result = await runVerification({ root, scope: "core", readiness: ready, identity: stableSource, echo: false,
    steps: [step("hang", "setInterval(() => {}, 1000)", { timeout_ms: 150 }), step("later", "process.exit(0)")] });
  assert.equal(result.report.status, "failed");
  assert.match(result.report.steps[0].reason, /Timed out/);
  assert.equal(result.report.steps[1].status, "not_run");
});

test("harness preserves interrupted status and stops a running command", async (t) => {
  const root = await workspace(t);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 150);
  t.after(() => clearTimeout(timer));
  const result = await runVerification({ root, scope: "core", readiness: ready, identity: stableSource, echo: false,
    signal: controller.signal, steps: [step("hang", "setInterval(() => {}, 1000)")] });
  assert.equal(result.exitCode, 1);
  assert.equal(result.report.status, "failed");
  assert.match(result.report.steps[0].reason, /Interrupted/);
});
