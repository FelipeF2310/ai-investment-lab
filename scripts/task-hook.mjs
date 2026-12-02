import { createHash, randomUUID } from "node:crypto";
import { mkdir, open, readFile, realpath, rename, unlink } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const SELECTION_PATH = ".artifacts/milestones/active.json";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const tasks = new Set(["sol-cli-continuation", "thursday-delivery-2026-12-03", "thursday-canary"]);
const events = new Set(["Stop", "Interrupt", "SessionStart", "PostToolUse"]);
const id = (value) => typeof value === "string" && /^[A-Za-z0-9_-]{1,120}$/.test(value);
const digest = (value) => createHash("sha256").update(value).digest("hex");

export function validSelection(value, repositoryRoot) {
  return value && Object.keys(value).sort().join(",") === "repository_root,schema_version,session_id,task_id"
    && value.schema_version === 1 && tasks.has(value.task_id)
    && value.repository_root === repositoryRoot && id(value.session_id);
}

async function readSelection(repositoryRoot) {
  const path = resolve(repositoryRoot, SELECTION_PATH);
  if (await realpath(path) !== path) throw new Error("selection_symlink");
  const bytes = await readFile(path);
  if (bytes.length > 4096) throw new Error("selection_too_large");
  const value = JSON.parse(bytes);
  if (!validSelection(value, repositoryRoot)) throw new Error("selection_invalid");
  return value;
}

// Fixed imports, never a module or command supplied by runtime state or evidence.
async function invoke(task, input) {
  if (task === "sol-cli-continuation") {
    if (!["Stop", "Interrupt"].includes(input.hook_event_name)) return {};
    return (await import("./milestone-state.mjs")).handleHook(input);
  }
  return (await import("./deadline-supervisor.mjs")).handleDeadlineHook(input, { task });
}

export async function dispatchHook(input, {
  repositoryRoot = root, selectionReader = readSelection, handler = invoke, cwdResolver = realpath,
  diagnostic = (code) => process.stderr.write(`Task hook: ${code}; no continuation.\n`),
} = {}) {
  if (!input || !events.has(input.hook_event_name) || !id(input.session_id)) return {};
  try {
    if (typeof input.cwd !== "string" || await cwdResolver(input.cwd) !== repositoryRoot) return {};
    const selection = await selectionReader(repositoryRoot);
    if (!validSelection(selection, repositoryRoot)) throw new Error("selection_invalid");
    if (input.session_id !== selection.session_id) return {};
    return await handler(selection.task_id, input);
  } catch {
    // Do not print exception text: it can contain private evidence or input.
    diagnostic("selection_or_handler_unavailable");
    return {};
  }
}

export async function selectTask({ task, session, repositoryRoot = root }) {
  if (!tasks.has(task) || !id(session)) throw new Error("Choose an allowlisted task and owning session.");
  repositoryRoot = await realpath(repositoryRoot);
  const directory = resolve(repositoryRoot, ".artifacts/milestones");
  await mkdir(directory, { recursive: true });
  if (await realpath(directory) !== directory) throw new Error("Runtime directory must not be a symlink.");
  const lockPath = resolve(directory, "selection.lock");
  const lock = await open(lockPath, "wx", 0o600);
  try {
    // Status performs the engine's own ownership, hash and initialization checks.
    if (task === "sol-cli-continuation") {
      await (await import("./milestone-state.mjs")).milestoneCommand({ cwd: repositoryRoot, command: "status", session });
    } else {
      await (await import("./deadline-supervisor.mjs")).deadlineCommand({ cwd: repositoryRoot, task, command: "status", session });
    }
    const selection = { schema_version: 1, task_id: task, repository_root: repositoryRoot, session_id: session };
    const path = resolve(repositoryRoot, SELECTION_PATH);
    let existing;
    try { existing = await readSelection(repositoryRoot); }
    catch (error) { if (error.code !== "ENOENT") throw error; }
    if (existing && JSON.stringify(existing) !== JSON.stringify(selection)) throw new Error("Existing selection retained; reconcile and quiesce its owner before changing it.");
    const temporary = resolve(directory, `selection-${randomUUID()}.tmp`);
    const file = await open(temporary, "wx", 0o600);
    try { await file.writeFile(JSON.stringify(selection) + "\n"); await file.sync(); } finally { await file.close(); }
    await rename(temporary, path);
    return { selection, sha256: digest(await readFile(path)) };
  } finally { await lock.close(); await unlink(lockPath); }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === "select") {
    const [task, flag, session, ...extra] = process.argv.slice(3);
    try {
      if (flag !== "--session" || extra.length) throw new Error("Usage: node scripts/task-hook.mjs select TASK --session SESSION");
      process.stdout.write(JSON.stringify(await selectTask({ task, session }), null, 2) + "\n");
    } catch (error) { process.stderr.write(`Task selection stopped: ${error.message}\n`); process.exitCode = 1; }
  } else {
    let bytes = "";
    try {
      for await (const chunk of process.stdin) {
        bytes += chunk;
        if (Buffer.byteLength(bytes) > 64 * 1024) throw new Error("Payload bound");
      }
      process.stdout.write(JSON.stringify(await dispatchHook(JSON.parse(bytes))) + "\n");
    } catch { process.stderr.write("Task hook: invalid bounded JSON input; no continuation.\n"); process.stdout.write("{}\n"); }
  }
}
