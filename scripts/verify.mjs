import { spawn, execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { lstat, mkdir, readFile, readlink, writeFile } from "node:fs/promises";
import { resolve, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { inspectReadiness, parseScope, repositoryRoot } from "./doctor.mjs";

export async function sourceIdentity(root) {
  const git = (...args) => execFileSync("git", args, { cwd: root, timeout: 10_000, maxBuffer: 32 * 1024 * 1024 });
  const head = git("rev-parse", "HEAD").toString().trim();
  const status = git("status", "--porcelain=v1", "-z", "--untracked-files=all");
  const hash = createHash("sha256");
  hash.update(git("diff", "--no-ext-diff", "--no-textconv", "--binary", "HEAD", "--"));
  const untracked = git("ls-files", "--others", "--exclude-standard", "-z").toString().split("\0").filter(Boolean).sort();
  for (const path of untracked) {
    const fullPath = resolve(root, path);
    const stat = await lstat(fullPath);
    hash.update(`\0${path}\0${stat.mode}\0`);
    hash.update(stat.isSymbolicLink() ? await readlink(fullPath) : await readFile(fullPath));
  }
  return { head, dirty: status.length > 0, patch_sha256: hash.digest("hex") };
}

export function planFor(scope) {
  const core = [
    { id: "core_tests", command: "npm", args: ["test"], directory: ".", requires: ["node"], timeout_ms: 120_000 },
    { id: "fixtures", command: "npm", args: ["run", "check"], directory: ".", requires: ["node"], timeout_ms: 120_000 },
  ];
  const web = [
    { id: "web_typecheck", command: "npm", args: ["run", "typecheck"], directory: "web", requires: ["node", "web_dependencies"], timeout_ms: 300_000 },
    { id: "web_build", command: "npm", args: ["run", "build"], directory: "web", requires: ["node", "web_dependencies"], timeout_ms: 300_000 },
    { id: "web_tests", command: "npm", args: ["test"], directory: "web", requires: ["node", "web_dependencies", "browser"], timeout_ms: 300_000 },
  ];
  return scope === "core" ? core : scope === "web" ? web : [...core, ...web];
}

export async function runCommand(step, { root, directory, signal, echo = true }) {
  const outputPath = resolve(directory, `${step.id}.log`);
  const log = createWriteStream(outputPath, { flags: "wx" });
  const started = Date.now();
  let timedOut = false;
  let aborted = signal?.aborted ?? false;
  let killTimer;
  let timer;
  let child;
  let failure;
  const stop = () => {
    if (!child?.pid) return;
    try {
      if (process.platform === "win32") {
        spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
      } else process.kill(-child.pid, "SIGTERM");
    } catch { /* The process may have already exited. */ }
    killTimer = setTimeout(() => {
      try { process.platform === "win32" ? child.kill("SIGKILL") : process.kill(-child.pid, "SIGKILL"); } catch { /* Already stopped. */ }
    }, 3000);
    killTimer.unref();
  };
  const onAbort = () => { aborted = true; stop(); };
  const write = (chunk) => {
    log.write(chunk);
    if (echo) process.stdout.write(chunk);
  };
  let code = null;
  let endedSignal = null;
  try {
    if (aborted) throw new Error("Verification interrupted before command launch.");
    const command = process.platform === "win32" && step.command === "npm" ? "npm.cmd" : step.command;
    child = spawn(command, step.args, {
      cwd: resolve(root, step.directory), stdio: ["ignore", "pipe", "pipe"],
      detached: process.platform !== "win32",
      shell: process.platform === "win32" && command === "npm.cmd",
      env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1", PLAYWRIGHT_HTML_OPEN: "never", ...step.env },
    });
    signal?.addEventListener("abort", onAbort, { once: true });
    child.stdout.on("data", write);
    child.stderr.on("data", write);
    timer = setTimeout(() => { timedOut = true; stop(); }, step.timeout_ms);
    [code, endedSignal] = await new Promise((accept, reject) => {
      child.once("error", reject);
      child.once("close", (...result) => accept(result));
    });
  } catch (error) {
    failure = error.message;
    write(`${failure}\n`);
  } finally {
    clearTimeout(timer);
    clearTimeout(killTimer);
    if ((timedOut || aborted) && child?.pid && process.platform !== "win32") {
      try { process.kill(-child.pid, "SIGKILL"); } catch { /* No surviving group. */ }
    }
    signal?.removeEventListener("abort", onAbort);
    await new Promise((accept) => log.end(accept));
  }
  return {
    status: code === 0 && !timedOut && !aborted && !failure ? "passed" : "failed",
    exit_code: code, signal: endedSignal, duration_ms: Date.now() - started,
    started_at: new Date(started).toISOString(), ended_at: new Date().toISOString(),
    log: relative(root, outputPath),
    ...(timedOut ? { reason: `Timed out after ${step.timeout_ms} ms; process group stopped.` } : {}),
    ...(aborted ? { reason: "Interrupted; process group stopped." } : {}),
    ...(failure ? { reason: failure } : {}),
  };
}

export async function runVerification({
  root = repositoryRoot, scope = "full", steps = planFor(scope),
  readiness = inspectReadiness, identity = sourceIdentity, command = runCommand,
  signal, echo = true,
} = {}) {
  if (!["core", "web", "full"].includes(scope)) throw new Error("Invalid verification scope.");
  const runId = `${new Date().toISOString().replaceAll(":", "-")}-${randomUUID().slice(0, 8)}`;
  const directory = resolve(root, ".artifacts/verification", runId);
  await mkdir(directory, { recursive: true });
  const report = {
    schema_version: 1, run_id: runId, scope, status: "running",
    started_at: new Date().toISOString(), ended_at: null,
    node_version: process.versions.node, platform: process.platform,
    source_before: null, source_after: null, readiness: [],
    steps: steps.map((step) => ({ id: step.id, command: [step.command, ...step.args], directory: step.directory, status: "not_run" })),
    limits: "Software verification only. Does not establish model quality, semantic support, user usefulness or business outcomes. Ignored files and installed package bytes are not part of the source fingerprint.",
  };
  const save = () => writeFile(resolve(directory, "summary.json"), `${JSON.stringify(report, null, 2)}\n`);
  await save();
  try {
    report.source_before = await identity(root);
    report.readiness = await readiness(root, scope);
    await writeFile(resolve(directory, "readiness.json"), `${JSON.stringify(report.readiness, null, 2)}\n`);
    await save();
    for (let index = 0; index < steps.length; index++) {
      if (signal?.aborted) {
        report.steps[index].reason = "Interrupted before this step.";
        report.status = "failed";
        break;
      }
      const step = steps[index];
      const blocked = step.requires.filter((id) => report.readiness.find((check) => check.id === id)?.status !== "ready");
      if (blocked.length) {
        Object.assign(report.steps[index], { status: "blocked", reason: `Unavailable prerequisites: ${blocked.join(", ")}. See readiness.json.` });
      } else {
        if (echo) console.log(`\nVERIFY ${scope}: ${step.id}`);
        const executed = step.id === "web_tests" ? {
          ...step,
          args: [...step.args, "--", "--output", resolve(directory, "browser-results")],
          env: { PLAYWRIGHT_HTML_OUTPUT_DIR: resolve(directory, "browser-report") },
        } : step;
        report.steps[index].command = [executed.command, ...executed.args];
        if (step.id === "web_tests") {
          report.steps[index].artifact_directories = ["browser-report", "browser-results"].map((path) => relative(root, resolve(directory, path)));
        }
        Object.assign(report.steps[index], await command(executed, { root, directory, signal, echo }));
      }
      await save();
      if (report.steps[index].status === "failed") {
        for (const remaining of report.steps.slice(index + 1)) remaining.reason = `Not run after ${step.id} failed.`;
        break;
      }
    }
    report.source_after = await identity(root);
    if (report.status !== "failed") {
      report.status = report.steps.some((step) => step.status === "failed") ? "failed"
        : report.steps.some((step) => step.status !== "passed") ? "blocked" : "passed";
    }
    if (JSON.stringify(report.source_before) !== JSON.stringify(report.source_after)) {
      report.source_changed_during_run = true;
      if (report.status === "passed") report.status = "stale";
    }
  } catch (error) {
    report.status = report.status === "failed" || report.steps.some((step) => step.status === "failed") ? "failed" : "blocked";
    report.error = error.message;
  } finally {
    report.ended_at = new Date().toISOString();
    await save();
  }
  const summaryPath = relative(root, resolve(directory, "summary.json"));
  if (echo) {
    console.log(`\n${report.status.toUpperCase()} verification scope=${scope}; ${summaryPath}`);
    for (const step of report.steps) console.log(`  ${step.status}: ${step.id}${step.reason ? ` — ${step.reason}` : ""}`);
    if (report.source_changed_during_run) console.log("Sources changed during verification. Repeat on the final integrated patch.");
    console.log(report.limits);
  }
  return { report, summaryPath, exitCode: report.status === "passed" ? 0 : 1 };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const controller = new AbortController();
  const stop = () => controller.abort();
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  try {
    const scope = parseScope(process.argv.slice(2));
    const result = await runVerification({ scope, signal: controller.signal });
    process.exitCode = result.exitCode;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  } finally {
    process.removeListener("SIGINT", stop);
    process.removeListener("SIGTERM", stop);
  }
}
