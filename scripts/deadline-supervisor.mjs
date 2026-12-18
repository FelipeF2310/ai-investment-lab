import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { appendFile, lstat, mkdir, open, readFile, realpath, rename, rm } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { sourceIdentity, planFor } from "./verify.mjs";
import { repositoryIdentity, ledgerDigest } from "./milestone-state.mjs";
import { validateAcceptanceEvidence } from "./deadline-evidence.mjs";

export const TASKS = Object.freeze({
  "thursday-delivery-2026-12-03": "tasks/thursday-delivery-2026-12-03.json",
  "thursday-canary": "tasks/thursday-canary.json",
});
const ENGINE_PATHS = ["scripts/deadline-supervisor.mjs", "scripts/deadline-evidence.mjs", "scripts/count-reconciliation.mjs", "scripts/deadline-cli.mjs", "scripts/task-hook.mjs", ".codex/hooks.json"];
const statuses = new Set(["queued", "running", "needs_review", "verified", "repair_pending", "human_pending", "blocked", "paused_by_user", "packaged"]);
const hash = (value) => createHash("sha256").update(value).digest("hex");
const canonical = (value) => JSON.stringify(value, (_, item) => item && typeof item === "object" && !Array.isArray(item) ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);
const same = (a, b) => canonical(a) === canonical(b);
const fail = (message) => { throw new Error(message); };
const identifier = (value) => typeof value === "string" && /^[A-Za-z0-9_-]{1,120}$/.test(value);
const stamp = (now) => new Date(now).toISOString();
const seal = ({ integrity, ...body }) => ({ ...body, integrity: hash(canonical(body)) });
const boundedString = (value, maximum = 500) => typeof value === "string" && value.length > 0 && value.length <= maximum && !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(value);
const pathWithin = (file, owned) => file === owned || (owned.endsWith("/") && file.startsWith(owned));
const relativePath = (path) => typeof path === "string" && path.length < 500 && !isAbsolute(path) && !path.includes("\\") && !path.split("/").some((part) => part === ".." || part === "");

async function safePath(root, path) {
  if (!relativePath(path)) fail("Unsafe artifact path");
  const full = resolve(root, path);
  if (relative(root, await realpath(full)).startsWith("..")) fail("Artifact symlink escapes repository");
  return full;
}
async function readBounded(path, max = 2 * 1024 * 1024) {
  const stat = await lstat(path);
  if (!stat.isFile() || stat.size > max) fail("Artifact is not a bounded regular file");
  return readFile(path);
}
async function readJson(root, path) { return JSON.parse(await readBounded(await safePath(root, path))); }
async function atomicJson(path, value) {
  const temp = `${path}.${randomUUID()}.tmp`;
  const file = await open(temp, "wx", 0o600);
  try { await file.writeFile(`${JSON.stringify(value, null, 2)}\n`); await file.sync(); } finally { await file.close(); }
  await rename(temp, path);
  const directory = await open(dirname(path), "r");
  try { await directory.sync(); } finally { await directory.close(); }
}
async function artifactReceipt(root, path) {
  if (!path.startsWith(".artifacts/") && !path.startsWith("evaluation/runs/")) fail("Evidence must be a local artifact");
  const bytes = await readBounded(await safePath(root, path), 32 * 1024 * 1024);
  return { path, sha256: hash(bytes) };
}
const boundsOf = (config) => ({ max_continuations: config.max_continuations, packaging_reserve: config.packaging_reserve, max_repairs_per_stage: config.max_repairs_per_stage });

export async function deadlineConfiguration(root, task = "thursday-delivery-2026-12-03") {
  if (!Object.hasOwn(TASKS, task)) fail("Task is not allowlisted");
  const bytes = await readBounded(await safePath(root, TASKS[task]));
  const config = JSON.parse(bytes);
  const canary = task === "thursday-canary";
  if (config.schema_version !== 1 || config.task_id !== task || config.mode !== (canary ? "canary" : "delivery") || !relativePath(config.task_path)) fail("Invalid task configuration");
  if (config.max_continuations !== (canary ? 2 : 24) || config.packaging_reserve !== (canary ? 0 : 6) || config.max_repairs_per_stage !== 2) fail("Invalid immutable operating bounds");
  if (!Number.isSafeInteger(config.audit_interval_ms) || config.audit_interval_ms < 1000 || config.audit_interval_ms > 1_800_000 || !Number.isSafeInteger(config.checkpoint_stale_ms) || config.checkpoint_stale_ms < 1000 || config.checkpoint_stale_ms > 2_700_000 || config.max_events !== 512) fail("Invalid audit or journal bounds");
  if (!Array.isArray(config.goal) || !config.goal.length || config.goal.length > 16 || config.goal.some((goal) => !identifier(goal.id) || !boundedString(goal.description, 2000)) || new Set(config.goal.map(({ id }) => id)).size !== config.goal.length) fail("Invalid fixed goal");
  const goals = new Set(config.goal.map(({ id }) => id));
  const ids = new Set();
  if (!Array.isArray(config.stages) || !config.stages.length || config.stages.length > 32) fail("Invalid task stages");
  for (const stage of config.stages) {
    if (!identifier(stage.id) || ids.has(stage.id) || !["implementation", "verification", "provider", "human", "delivery"].includes(stage.kind) || !Array.isArray(stage.dependencies) || stage.dependencies.some((id) => !ids.has(id)) || !Array.isArray(stage.acceptance_ids) || !stage.acceptance_ids.length || stage.acceptance_ids.some((id) => !goals.has(id)) || !Array.isArray(stage.paths) || stage.paths.some((path) => !relativePath(path.replace(/\/$/, ""))) || (stage.scope && !["core", "web", "full"].includes(stage.scope)) || (stage.requires && (!Array.isArray(stage.requires) || stage.requires.some((gate) => !identifier(gate))))) fail("Invalid stage contract");
    ids.add(stage.id);
  }
  if ([...goals].some((goal) => !config.stages.some((stage) => stage.acceptance_ids.includes(goal)))) fail("Fixed goal has no stage");
  let previous = 0;
  for (const key of ["feature_freeze", "demo_freeze", "package_check", "final"]) {
    const time = Date.parse(config.deadlines?.[key]);
    if (!Number.isFinite(time) || time < previous) fail("Invalid ordered deadline");
    previous = time;
  }
  if (canary && config.campaign != null) fail("Canary cannot access campaign");
  if (!canary && (!isAbsolute(config.campaign?.root ?? "") || config.campaign.path !== "evaluation/runs/campaign-felipe-ail-2026-12-01" || config.campaign.config_path !== "evaluation/campaign.v1.json")) fail("Canonical campaign required");
  const hashes = [];
  for (const path of ENGINE_PATHS) hashes.push([path, hash(await readBounded(await safePath(root, path)))]);
  return { config, config_sha256: hash(bytes), goal_sha256: hash(canonical(config.goal)), engine_sha256: hash(canonical(hashes)), engine_files: hashes };
}

async function campaignIdentity(config) {
  if (config.mode === "canary") return null;
  const root = await realpath(config.campaign.root);
  const bytes = await readBounded(await safePath(root, config.campaign.config_path));
  const campaign = JSON.parse(bytes);
  if (campaign.campaign_id !== "felipe-ail-2026-12-01" || campaign.max_calls !== 200 || campaign.budget_microusd !== 10_000_000 || !campaign.authorized) fail("Canonical campaign configuration mismatch");
  const path = await realpath(await safePath(root, config.campaign.path));
  if (path !== resolve(root, config.campaign.path)) fail("Alternate ledger is not allowed");
  return { root, path: config.campaign.path, config_path: config.campaign.config_path, config_sha256: hash(bytes) };
}
function validateState(state, identity, loaded, session, reconcile = false) {
  if (state?.schema_version !== 1 || !same(seal(state), state)) fail("Task state integrity failure");
  if (!same(state.repository, identity)) fail("Task repository, worktree or branch mismatch");
  if (state.task_id !== loaded.config.task_id || state.goal_sha256 !== loaded.goal_sha256 || !same(state.bounds, boundsOf(loaded.config))) fail("Fixed goal or bounds changed; user decision required");
  if (!reconcile && (state.config_sha256 !== loaded.config_sha256 || state.engine_sha256 !== loaded.engine_sha256)) fail("Task configuration or engine changed; explicit reconciliation required");
  if (!identifier(session) || state.lead_session !== session) fail("Task lead session mismatch");
  if (!isAbsolute(state.root_transcript_path ?? "") || !Number.isSafeInteger(state.continuations) || state.continuations < 0 || state.continuations > loaded.config.max_continuations || !Number.isSafeInteger(state.non_packaging_continuations) || state.non_packaging_continuations < 0 || state.non_packaging_continuations > state.continuations || !Array.isArray(state.events) || state.events.length > loaded.config.max_events) fail("Invalid task state bounds");
  if (Object.keys(state.stages).sort().join() !== loaded.config.stages.map(({ id }) => id).sort().join() || Object.values(state.stages).some((stage) => !statuses.has(stage.status) || !Number.isSafeInteger(stage.repairs) || stage.repairs < 0 || stage.repairs > 2)) fail("Invalid stage state");
}
async function marker(context) {
  try {
    const value = JSON.parse(await readBounded(resolve(context.directory, "interrupt.json")));
    if (value.task_id !== context.state.task_id || value.lead_session !== context.state.lead_session || value.root_transcript_path !== context.state.root_transcript_path || !same(value.repository, context.state.repository)) fail("Invalid interruption marker");
    return value;
  } catch (error) { if (error.code === "ENOENT") return null; throw error; }
}
async function saveState(context) {
  context.state.updated_at = stamp(context.now);
  await atomicJson(resolve(context.directory, "state.json"), seal(context.state));
}
async function journal(context, kind, detail = {}) {
  if (context.state.events.length >= context.config.max_events) { context.state.stopped = "journal_limit"; return; }
  const record = { id: randomUUID(), at: stamp(context.now), kind, ...detail };
  await atomicJson(resolve(context.directory, "events", `${record.id}.json`), record);
  context.state.events.push(record);
}
function auditDue(context, reason) {
  const { state } = context;
  if (!state.pending_audit) state.pending_audit = { id: randomUUID(), requested_at: stamp(context.now), reasons: [] };
  if (!state.pending_audit.reasons.includes(reason)) state.pending_audit.reasons.push(reason);
}
async function reconcileClock(context) {
  const { config, state, now } = context;
  for (const [key, value] of Object.entries(config.deadlines)) if (now >= Date.parse(value) && !state.crossed_deadlines.includes(key)) { state.crossed_deadlines.push(key); auditDue(context, `deadline:${key}`); await journal(context, "deadline", { phase: key }); }
  if (now >= Date.parse(config.deadlines.final)) state.stopped ??= "deadline";
  if (state.phase !== "packaging" && (now >= Date.parse(config.deadlines.feature_freeze) || state.non_packaging_continuations >= config.max_continuations - config.packaging_reserve)) {
    state.phase = "packaging"; auditDue(context, "phase:packaging"); await journal(context, "phase", { phase: "packaging" });
  }
  if (now - Date.parse(state.last_audit_at ?? state.created_at) >= config.audit_interval_ms) auditDue(context, "interval");
  if (now - Date.parse(state.last_checkpoint_at ?? state.created_at) >= config.checkpoint_stale_ms) auditDue(context, "checkpoint_age");
  if (await marker(context)) state.stopped = "user_interrupted";
}
async function locked(options, operation) {
  const identity = await repositoryIdentity(options.cwd ?? process.cwd());
  const loaded = await deadlineConfiguration(identity.root, options.task);
  const directory = resolve(identity.root, ".artifacts/milestones", loaded.config.task_id);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  if (await realpath(directory) !== directory) fail("Task runtime must not be a symlink");
  const lock = resolve(directory, "state.lock");
  try { await mkdir(lock, { mode: 0o700 }); } catch (error) { if (error.code === "EEXIST") fail("Task is locked; inspect owner before explicit recovery"); throw error; }
  try {
    await atomicJson(resolve(lock, "owner.json"), { pid: process.pid, session: options.session, at: stamp(options.now ?? Date.now()) });
    const now = options.now ?? Date.now();
    let state;
    try { state = JSON.parse(await readBounded(resolve(directory, "state.json"))); } catch (error) { if (error.code !== "ENOENT" || options.command !== "init") throw error; }
    if (state) validateState(state, identity, loaded, options.session, options.command === "reconcile");
    else {
      if (!identifier(options.session) || !isAbsolute(options.transcriptPath ?? "") || options.transcriptPath.length > 1000) fail("Actual root session and observed transcript path required");
      state = { schema_version: 1, task_id: loaded.config.task_id, repository: identity, config_sha256: loaded.config_sha256, goal_sha256: loaded.goal_sha256, engine_sha256: loaded.engine_sha256, bounds: boundsOf(loaded.config), lead_session: options.session, root_transcript_path: resolve(options.transcriptPath), created_at: stamp(now), updated_at: stamp(now), campaign: await campaignIdentity(loaded.config), continuations: 0, non_packaging_continuations: 0, phase: "implementation", stopped: null, events: [], crossed_deadlines: [], pending_audit: null, last_audit_at: null, last_checkpoint_at: null, helpers: [], activation: "pending", stages: Object.fromEntries(loaded.config.stages.map((stage) => [stage.id, { status: stage.kind === "human" ? "human_pending" : "queued", mechanics: "pending", repairs: 0, checkpoint: null, blocker: null }])) };
    }
    for (const path of ["events", "checkpoints", "audits"]) await mkdir(resolve(directory, path), { recursive: true });
    const context = { ...loaded, root: identity.root, directory, state, now, source: options.fast ? null : await sourceIdentity(identity.root) };
    await reconcileClock(context);
    const result = await operation(context);
    await saveState(context);
    return result;
  } finally { await rm(lock, { recursive: true }); }
}

export async function validateHarnessEvidence(root, path, source, requiredScope = "full") {
  if (!/^\.artifacts\/verification\/[^/]+\/summary\.json$/.test(path ?? "")) fail("Harness summary evidence required");
  const report = await readJson(root, path);
  if (report.schema_version !== 1 || ![requiredScope, "full"].includes(report.scope) || !Number.isFinite(Date.parse(report.ended_at)) || !same(report.source_before, source) || !same(report.source_after, source) || !Array.isArray(report.steps)) fail("Harness evidence is stale or incomplete");
  const expected = planFor(report.scope);
  if (report.steps.length !== expected.length || new Set(report.steps.map(({ id }) => id)).size !== expected.length) fail("Harness required steps missing");
  const artifacts = [await artifactReceipt(root, path)];
  const summaries = [];
  for (const definition of expected) {
    const step = report.steps.find(({ id }) => id === definition.id);
    if (!step || step.directory !== definition.directory || !Array.isArray(step.command)) fail("Harness command or log binding invalid");
    const expectedCommand = [definition.command, ...definition.args];
    if (["not_run", "blocked"].includes(step.status)) {
      if (report.status === "passed" || !same(step.command, expectedCommand) || !boundedString(step.reason, 2000)) fail("Harness unexecuted step is invalid");
      summaries.push({ id: step.id, status: step.status, reason: step.reason, command: step.command });
      continue;
    }
    if (definition.id === "web_tests") expectedCommand.push("--", "--output", resolve(root, dirname(path), "browser-results"));
    if (!same(step.command, expectedCommand) || !step.log?.startsWith(`${dirname(path)}/`) || !Number.isFinite(Date.parse(step.ended_at))) fail("Harness command or log binding invalid");
    const receipt = await artifactReceipt(root, step.log);
    const log = (await readBounded(await safePath(root, step.log), 32 * 1024 * 1024)).toString().replace(/\x1b\[[0-9;]*m/g, "");
    let summary = { id: step.id, status: step.status, exit_code: step.exit_code, command: step.command, log: receipt };
    if (step.id === "core_tests" && step.status === "passed") {
      const value = (key) => { const matches = [...log.matchAll(new RegExp(`(?:ℹ|#) ${key} (\\d+)`, "g"))]; return matches.length ? Number(matches.at(-1)[1]) : null; };
      const tests = value("tests"), passed = value("pass");
      if (!tests || passed !== tests || ["fail", "cancelled", "skipped", "todo"].some((key) => value(key) !== 0)) fail("Core test counts do not establish a complete pass");
      summary = { ...summary, tests, passed };
    }
    if (step.id === "web_tests" && step.status === "passed") {
      const matches = [...log.matchAll(/^\s*(\d+) passed(?: |\()/gm)];
      if (!matches.length || Number(matches.at(-1)[1]) < 1 || /^\s*\d+ (?:failed|skipped|flaky|interrupted|did not run)/m.test(log)) fail("Browser counts do not establish a complete pass");
      summary = { ...summary, passed: Number(matches.at(-1)[1]) };
    }
    artifacts.push(receipt); summaries.push(summary);
  }
  const passed = report.status === "passed" && report.steps.every((step) => step.status === "passed" && step.exit_code === 0 && !step.signal);
  return { path, run_id: report.run_id, scope: report.scope, source, passed, summaries, artifacts, established: ["software_mechanics"], limits: "Not semantic support, native activation, human observation or provider acceptance." };
}
async function checkpointCurrent(context, stage) {
  const checkpoint = context.state.stages[stage.id].checkpoint;
  if (!checkpoint || !same(checkpoint.source, context.source)) return false;
  try { for (const receipt of checkpoint.artifacts) if (!same(await artifactReceipt(context.root, receipt.path), receipt)) return false; } catch { return false; }
  return checkpoint.passed === true;
}
async function activationCurrent(context) {
  const evidence = context.state.activation_evidence;
  if (!evidence || context.state.activation === "pending") return false;
  try {
    if (evidence.engine_sha256 !== context.engine_sha256) return false;
    for (const receipt of [evidence.report, evidence.events, evidence.state]) if (!same(await artifactReceipt(context.root, receipt.path), receipt)) return false;
    return true;
  } catch { return false; }
}
async function acceptanceCurrent(context, definition) {
  const acceptance = context.state.stages[definition.id].acceptance;
  if (!acceptance || !same(acceptance.source, context.source) || acceptance.engine_sha256 !== context.engine_sha256 || acceptance.config_sha256 !== context.config_sha256) return false;
  try {
    for (const receipt of acceptance.receipts) {
      const root = receipt.scope === "campaign" ? resolve(context.config.campaign.root, context.config.campaign.path) : context.root;
      if (hash(await readBounded(await safePath(root, receipt.path), 32 * 1024 * 1024)) !== receipt.sha256) return false;
    }
    return definition.requires.every(gate => acceptance.established.includes(gate));
  } catch { return false; }
}
async function gatesSatisfied(context, definition) {
  return !definition.requires?.length || (definition.requires.every(gate => gate === "native_activation")
    ? context.state.activation === "native_verified" && await activationCurrent(context)
    : await acceptanceCurrent(context, definition));
}
async function nextStage(context) {
  const { state, config } = context;
  if (state.stopped) return { blocker: state.stopped };
  const current = new Map();
  const accepted = new Map();
  for (const definition of config.stages) { current.set(definition.id, await checkpointCurrent(context, definition)); accepted.set(definition.id, await gatesSatisfied(context, definition)); }
  const blockers = [];
  for (const definition of config.stages) {
    const stage = state.stages[definition.id];
    if (["verified", "packaged", "needs_review"].includes(stage.status) && current.get(definition.id) && accepted.get(definition.id)) continue;
    if (stage.status === "needs_review" && current.get(definition.id)) { blockers.push(`${definition.id}:acceptance_review`); continue; }
    if (definition.kind === "human") { blockers.push(`${definition.id}:actual_human_observation`); continue; }
    if (definition.kind === "provider") { blockers.push(`${definition.id}:provider_gate_not_validated`); continue; }
    if (stage.status === "blocked") { blockers.push(`${definition.id}:${stage.blocker}`); continue; }
    if (!definition.dependencies.every((id) => current.get(id) && ["verified", "packaged", "needs_review"].includes(state.stages[id].status))) continue;
    const repair = stage.status === "repair_pending" || stage.mechanics === "failed" || (!!stage.checkpoint && !current.get(definition.id));
    if (repair && stage.repairs >= config.max_repairs_per_stage) { blockers.push(`${definition.id}:repair_limit`); continue; }
    if (state.phase === "packaging" && definition.kind === "implementation" && !repair) continue;
    return { stage: definition.id, repair, acceptance_ids: definition.acceptance_ids, paths: definition.paths };
  }
  return { blocker: blockers.join(", ") || "no_eligible_work", complete: config.stages.every((definition) => current.get(definition.id) && ["verified", "packaged", "needs_review"].includes(state.stages[definition.id].status) && accepted.get(definition.id)) };
}
async function view(context) {
  const mechanics = {};
  for (const stage of context.config.stages) mechanics[stage.id] = await checkpointCurrent(context, stage) ? "verified" : context.state.stages[stage.id].mechanics === "failed" ? "failed" : "pending";
  return { task_id: context.state.task_id, source: context.source, state: seal(context.state), mechanics, next: await nextStage(context), native_activation: await activationCurrent(context) ? context.state.activation : "pending", human_walkthrough: "pending", gpt_6_pro_connection: "unconfigured" };
}
async function completion(context) {
  const result = await view(context);
  const record = { schema_version: 1, created_at: stamp(context.now), ...result, status: result.next.complete ? "requirements_verified" : "requirements_open", limits: "Local awake Mac and running authenticated CLI required; no automatic process restart. Evidence dimensions remain separate." };
  await atomicJson(resolve(context.directory, "completion.json"), record);
  const text = `# Thursday delivery status\n\nTask: ${record.task_id}\nSource: ${context.source.head}; patch ${context.source.patch_sha256}.\n\n${record.status}. Continuations ${context.state.continuations}/${context.config.max_continuations}; phase ${context.state.phase}.\n\nNext: ${result.next.stage ?? result.next.blocker}. Native activation: ${context.state.activation}. Human walkthrough: pending. GPT-6 Pro connection: unconfigured.\n\n${record.limits}\n`;
  const file = await open(resolve(context.directory, "completion.md"), "w", 0o600); try { await file.writeFile(text); await file.sync(); } finally { await file.close(); }
  return { record, path: relative(context.root, resolve(context.directory, "completion.json")) };
}
async function appendDecision(context, stage, reason, evidence, result, next) {
  const clean = (value) => String(value ?? "").replace(/[\t\r\n]/g, " ").slice(0, 500);
  await appendFile(resolve(context.directory, "decisions.tsv"), [stamp(context.now), stage, reason, evidence, result, next].map(clean).join("\t") + "\n", { mode: 0o600 });
}
async function validateAudit(context, path) {
  const report = await readJson(context.root, path);
  if (report.schema_version !== 1 || report.task_id !== context.config.task_id || report.audit_id !== context.state.pending_audit?.id || report.goal_sha256 !== context.goal_sha256 || report.config_sha256 !== context.config_sha256 || report.engine_sha256 !== context.engine_sha256 || !same(report.source, context.source) || !same([...report.acceptance_ids ?? []].sort(), context.config.goal.map(({ id }) => id).sort()) || !Number.isFinite(Date.parse(report.observed_at)) || Math.abs(context.now - Date.parse(report.observed_at)) > 300_000) fail("Audit identity is incomplete or stale");
  if (!Array.isArray(report.helpers) || report.helpers.length > 2 || !Array.isArray(report.blockers) || report.blockers.some((entry) => !identifier(entry.stage) || !boundedString(entry.dependency))) fail("Invalid audit owners or blockers");
  const assigned = [];
  const receipts = [];
  for (const helper of report.helpers) {
    const stage = context.config.stages.find(({ id }) => id === helper.stage);
    if (!identifier(helper.id) || !stage || !boundedString(helper.assignment) || !boundedString(helper.next_dependency) || !Array.isArray(helper.paths) || !helper.paths.length || helper.paths.some((path) => !stage.paths.some((owned) => pathWithin(path, owned))) || !Number.isFinite(Date.parse(helper.started_at)) || !Number.isSafeInteger(helper.expected_duration_ms) || helper.expected_duration_ms < 1 || helper.expected_duration_ms > 7_200_000) fail("Invalid helper ownership or duration");
    for (const path of helper.paths) { if (assigned.some((prior) => pathWithin(path, prior) || pathWithin(prior, path))) fail("Overlapping helper ownership"); assigned.push(path); }
    if (!same(await artifactReceipt(context.root, helper.receipt?.path), helper.receipt)) fail("Helper receipt changed");
    receipts.push(helper.receipt);
  }
  if (new Set(report.helpers.map(({ id }) => id)).size !== report.helpers.length) fail("Duplicate helper identity");
  if (context.config.mode === "delivery") {
    const campaign = await campaignIdentity(context.config);
    if (!same(context.state.campaign, campaign) || !same(report.campaign?.identity, campaign) || report.campaign.sha256 !== await ledgerDigest(campaign.root, campaign.path)) fail("Alternate or stale canonical ledger");
    if (!same(await artifactReceipt(context.root, report.corpus?.path), report.corpus)) fail("Corpus allocation evidence changed");
    receipts.push(report.corpus);
  } else if (report.campaign != null || report.corpus != null) fail("Canary audit cannot access campaign or corpus");
  const next = await nextStage(context);
  if (report.next_stage !== (next.stage ?? null)) fail("Audit next action does not match eligible work");
  return { report, receipts, next };
}

// This validates a retained native observer package, not user-authored boolean
// claims. Hashes detect later replacement; they do not authenticate a hostile
// local writer. Controlled tests only establish this validator's mechanics.
export async function validateNativeActivation(root, path, engineSha256) {
  const report = await readJson(root, path);
  if (report.schema_version !== 1 || report.kind !== "native_deadline_canary" || report.execution_mode !== "native_cli" || !boundedString(report.cli_version, 120) || report.engine_sha256 !== engineSha256 || !identifier(report.root_session_id) || !isAbsolute(report.root_transcript_path ?? "")) fail("Native CLI observer evidence required");
  const canaryHash = hash(await readBounded(await safePath(root, TASKS["thursday-canary"])));
  if (report.config_sha256 !== canaryHash) fail("Native canary configuration changed");
  for (const receipt of [report.events, report.state]) if (!receipt || !same(await artifactReceipt(root, receipt.path), receipt)) fail("Native observer receipt changed");
  const state = await readJson(root, report.state.path), events = await readJson(root, report.events.path);
  if (!same(seal(state), state) || state.task_id !== "thursday-canary" || state.repository.root === root || state.config_sha256 !== canaryHash || state.engine_sha256 !== engineSha256 || state.lead_session !== report.root_session_id || state.root_transcript_path !== report.root_transcript_path || state.continuations !== 2 || state.stopped !== "continuation_limit" || !state.stages.first?.checkpoint?.passed || !same(state.stages.first.checkpoint.source, report.source)) fail("Native canary final state or source does not match");
  if (!Array.isArray(events) || events.length > 2000 || !Array.isArray(report.hooks)) fail("Invalid bounded native event journal");
  const normalize = (event) => String(event ?? "").replace(/[^a-z]/gi, "").toLowerCase();
  for (const event of ["stop", "interrupt", "sessionstart", "posttooluse"]) if (!report.hooks.some((hook) => normalize(hook.event) === event && hook.trust_status === "trusted" && boundedString(hook.current_hash, 300) && isAbsolute(hook.source_path ?? "") && hook.source_path.endsWith("/.codex/hooks.json"))) fail("Exact native hook trust evidence missing");
  const hook = (event, name, thread = report.root_session_id) => event.type === "hook_completed" && event.thread_id === thread && normalize(event.run?.eventName) === name && identifier(event.run.id) && typeof event.run.status === "string" && !/fail|error|cancel/i.test(event.run.status) && Array.isArray(event.run.entries);
  const content = (event) => (event.run?.entries ?? []).map((entry) => typeof entry.text === "string" ? entry.text : "").join("\n");
  const stops = events.filter((event) => hook(event, "stop"));
  const continuations = stops.map((event) => ({ event, match: content(event).match(/(?:Continue|Repair) task thursday-canary stage [a-z_-]+;[\s\S]*Continuation ([12])\/2;/) })).filter(({ match }) => match);
  if (continuations.length !== 2 || continuations.map(({ match }) => Number(match[1])).join() !== "1,2" || new Set(continuations.map(({ event }) => event.run.id)).size !== 2) fail("Two distinct native Stop continuations required");
  const lastStop = stops.at(-1);
  if (!lastStop || lastStop === continuations.at(-1).event || /(?:Continue|Repair) task thursday-canary/.test(content(lastStop))) fail("Actual bounded Stop must be final native Stop observation");
  const interruptRequest = events.findIndex((event) => event.type === "interrupt_requested" && event.thread_id === report.root_session_id);
  const interrupted = events.findIndex((event, index) => index > interruptRequest && hook(event, "interrupt"));
  const compact = events.findIndex((event, index) => index > interrupted && event.type === "compact_requested" && event.thread_id === report.root_session_id);
  const recovery = events.findIndex((event, index) => index > interrupted && hook(event, "sessionstart") && content(event).includes("stopped=user_interrupted"));
  if (interruptRequest < 0 || interrupted < 0 || compact < 0 || recovery < compact || !state.events.some((event) => event.kind === "explicit_resume") || !events.some((event, index) => index > interrupted && event.type === "resume_requested" && event.thread_id === report.root_session_id)) fail("Native sticky interruption and compact/resume recovery missing");
  const auditHooks = events.filter((event) => hook(event, "posttooluse") && /root goal audit [A-Za-z0-9_-]+ is due/.test(content(event)));
  const audit = auditHooks.find((event) => {
    const auditId = content(event).match(/root goal audit ([A-Za-z0-9_-]+) is due/)[1];
    const ack = events.find((item) => item.type === "audit_acknowledged" && item.thread_id === report.root_session_id && item.audit_id === auditId && /^AIL_CANARY_BENIGN_[A-Za-z0-9_-]+$/.test(item.marker ?? ""));
    return ack && events.indexOf(ack) > events.indexOf(event) && events.some((tool) => tool.type === "tool_completed" && tool.thread_id === report.root_session_id && tool.marker === ack.marker && tool.exit_code === 0 && events.indexOf(tool) < events.indexOf(ack)) && state.events.some((entry) => entry.kind === "audit_completed" && entry.audit_id === auditId) && state.pending_audit?.id !== auditId;
  });
  if (!audit) fail("Native audit delivery, preserved tool marker and validated audit report required");
  const helper = events.find((event) => event.type === "helper_started" && event.parent_thread_id === report.root_session_id && identifier(event.thread_id) && event.thread_id !== report.root_session_id && events.some((child) => hook(child, "posttooluse", event.thread_id) && !/Restore fixed task|root goal audit|Continue task thursday/.test(content(child))));
  if (!helper) fail("Observed native helper separation required");
  if (!events.some((event) => event.type === "turn_completed" && event.thread_id === report.root_session_id && events.indexOf(event) > events.indexOf(lastStop))) fail("Final bounded native turn completion required");
  return { status: "canary_verified", report: await artifactReceipt(root, path), events: report.events, state: report.state, engine_sha256: engineSha256, canary_config_sha256: canaryHash, root_session_id: report.root_session_id, root_transcript_path: report.root_transcript_path, cli_version: report.cli_version, observed_source: report.source, limits: "Native canary only. Delivery root SessionStart activation is a separate observation; local receipts are not an access-control boundary." };
}

export async function deadlineCommand(options) {
  if (options.command === "watch") return watchDeadline(options);
  return locked(options, async (context) => {
    const { state, config } = context;
    if (["init", "status"].includes(options.command)) return view(context);
    if (options.command === "complete") return completion(context);
    if (options.command === "activate") {
      if (config.mode !== "delivery") fail("Production activation must not overwrite canary status");
      state.activation_evidence = await validateNativeActivation(context.root, options.evidence, context.engine_sha256);
      state.activation = "canary_verified";
      await journal(context, "canary_verified", { evidence: options.evidence });
      return { activation: state.activation, production_root_activation: "pending actual root SessionStart", evidence: state.activation_evidence };
    }
    if (options.command === "cancel") {
      await atomicJson(resolve(context.directory, "interrupt.json"), { task_id: state.task_id, repository: state.repository, lead_session: state.lead_session, root_transcript_path: state.root_transcript_path, at: stamp(context.now), reason: "user_cancelled" });
      state.stopped = "user_interrupted"; await journal(context, "cancel"); return completion(context);
    }
    if (options.command === "resume") {
      if (options.explicitUserResume !== true) fail("Explicit user-directed resume required");
      if (state.stopped && !["user_interrupted", "user_cancelled"].includes(state.stopped)) fail("Hard stop cannot be resumed");
      await rm(resolve(context.directory, "interrupt.json"), { force: true }); state.stopped = null;
      await reconcileClock(context); await journal(context, "explicit_resume"); return view(context);
    }
    if (options.command === "reconcile") {
      if (!boundedString(options.reason)) fail("Reconciliation reason required");
      const previous = { config_sha256: state.config_sha256, engine_sha256: state.engine_sha256 };
      state.config_sha256 = context.config_sha256; state.engine_sha256 = context.engine_sha256; state.activation = "pending";
      for (const stage of Object.values(state.stages)) if (stage.checkpoint) { stage.status = "needs_review"; stage.mechanics = "pending"; }
      auditDue(context, "configuration_reconciled"); await journal(context, "reconcile", { previous, reason: options.reason }); return view(context);
    }
    if (state.stopped) fail("Task is stopped; explicit user resume required");
    if (options.command === "audit") {
      if (!state.pending_audit) fail("No audit request is pending");
      const { report, receipts, next } = await validateAudit(context, options.evidence);
      const artifact = { ...report, validated_at: stamp(context.now), due_reasons: state.pending_audit.reasons, receipts, mechanics: (await view(context)).mechanics };
      const path = resolve(context.directory, "audits", `${report.audit_id}.json`);
      await atomicJson(path, artifact); state.last_audit_at = stamp(context.now); state.last_audit = relative(context.root, path); state.helpers = report.helpers; state.pending_audit = null;
      await journal(context, "audit_completed", { audit_id: report.audit_id, evidence: state.last_audit });
      await appendDecision(context, "audit", "Validated goal, owners, receipts and dependencies", state.last_audit, "recorded", next.stage ?? next.blocker);
      return { audit: state.last_audit, next };
    }
    if (!["checkpoint", "acceptance"].includes(options.command)) fail("Unsupported deadline command");
    const definition = config.stages.find(({ id }) => id === options.stage);
    if (!definition) fail("Unapproved stage");
    const stage = state.stages[definition.id];
    if (options.command === "acceptance") {
      if (config.mode !== "delivery" || options.status) fail("Acceptance requires typed delivery evidence, not a success flag");
      if (definition.kind !== "provider" && !await checkpointCurrent(context, definition)) fail("Current mechanical checkpoint required before acceptance");
      const checked = await validateAcceptanceEvidence({ root: context.root, stage: definition, evidence: options.evidence, source: context.source, campaign: config.campaign });
      if (checked.requirements.length || !definition.requires.every(gate => checked.established.includes(gate))) fail("Required actual acceptance evidence remains open");
      const record = { ...checked, task_id: state.task_id, stage: definition.id, recorded_at: stamp(context.now), engine_sha256: context.engine_sha256, config_sha256: context.config_sha256, goal_sha256: context.goal_sha256 };
      const path = resolve(context.directory, "checkpoints", `${randomUUID()}.acceptance.json`);
      await atomicJson(path, record);
      stage.acceptance = { ...record, receipts: [...record.receipts, { scope: "root", ...await artifactReceipt(context.root, relative(context.root, path)) }] };
      if (definition.kind === "provider") stage.checkpoint = { source: context.source, passed: true, artifacts: [await artifactReceipt(context.root, relative(context.root, path))], outstanding_gates: [], basis: "validated historical provider receipts; no dispatch permission" };
      stage.status = "verified"; stage.blocker = null; state.last_checkpoint_at = stamp(context.now);
      await journal(context, "acceptance", { stage: definition.id, evidence: relative(context.root, path), established: checked.established });
      await appendDecision(context, definition.id, "Validated typed historical receipts; current dispatch eligibility remains separate", relative(context.root, path), stage.status, "No provider dispatch authorized by checkpoint");
      return { acceptance: relative(context.root, path), stage: definition.id, established: checked.established, limits: checked.limits };
    }
    if (options.status && !["running", "blocked", "repair_pending", "human_pending"].includes(options.status)) fail("Checkpoint cannot accept a success flag");
    if (options.status) {
      if (!boundedString(options.reason)) fail("Observed checkpoint reason required");
      const receipt = options.evidence ? await artifactReceipt(context.root, options.evidence) : null;
      if (["blocked", "repair_pending"].includes(options.status) && !receipt) fail("Failed checkpoint evidence required");
      stage.status = options.status; stage.blocker = options.status === "blocked" ? options.reason : null;
      if (options.status === "repair_pending") { stage.mechanics = "failed"; auditDue(context, `checkpoint_failed:${definition.id}`); }
      await journal(context, "checkpoint_state", { stage: definition.id, status: stage.status, reason: options.reason, receipt });
      await appendDecision(context, definition.id, options.reason, receipt?.path, stage.status, "Inspect dependency/actual evidence");
      return { stage: definition.id, status: stage.status };
    }
    if (["provider", "human"].includes(definition.kind)) fail("Typed provider/human evidence validator is required; gate remains open");
    const checked = await validateHarnessEvidence(context.root, options.evidence, context.source, definition.scope ?? "full");
    const dirtyTracked = execFileSync("git", ["diff", "--name-only", "HEAD", "--"], { cwd: context.root, encoding: "utf8", timeout: 3000 }).trim().split("\n").filter(Boolean);
    const dirtyUntracked = execFileSync("git", ["ls-files", "--others", "--exclude-standard"], { cwd: context.root, encoding: "utf8", timeout: 3000 }).trim().split("\n").filter(Boolean);
    const changed = [...new Set([...dirtyTracked, ...dirtyUntracked])].sort();
    const checkpoint = { ...checked, id: randomUUID(), task_id: state.task_id, stage: definition.id, acceptance_ids: definition.acceptance_ids, goal_sha256: state.goal_sha256, config_sha256: state.config_sha256, engine_sha256: state.engine_sha256, owner: state.lead_session, assigned_paths: definition.paths, changed_paths: changed.filter((path) => definition.paths.some((owned) => pathWithin(path, owned))), changed_paths_basis: "Observed tracked and untracked dirty paths relative to source.head; not a claim about historical committed changes", recorded_at: stamp(context.now), outstanding_gates: definition.requires ?? [] };
    const path = resolve(context.directory, "checkpoints", `${checkpoint.id}.json`);
    await atomicJson(path, checkpoint); stage.checkpoint = checkpoint; stage.mechanics = checked.passed ? "verified" : "failed";
    stage.status = checked.passed ? checkpoint.outstanding_gates.length ? "needs_review" : definition.kind === "delivery" ? "packaged" : "verified" : "repair_pending";
    stage.blocker = null; state.last_checkpoint_at = stamp(context.now);
    if (!checked.passed) auditDue(context, `checkpoint_failed:${definition.id}`);
    await journal(context, "checkpoint", { stage: definition.id, status: stage.status, evidence: relative(context.root, path) });
    await appendDecision(context, definition.id, "Validated actual harness steps and source", relative(context.root, path), stage.status, checkpoint.outstanding_gates.join(", ") || "Next eligible dependency");
    return { checkpoint: relative(context.root, path), stage: definition.id, status: stage.status, mechanics: stage.mechanics, outstanding_gates: checkpoint.outstanding_gates };
  });
}

function rootEvent(input, state) {
  return input.session_id === state.lead_session && typeof input.transcript_path === "string" && resolve(input.transcript_path) === state.root_transcript_path && !input.agent_id && !input.agent_type && !input.agent_transcript_path && !input.subagent_id;
}
// Interrupt bypasses the state lock and source scan. The immutable marker is
// checked by every subsequent transition and immediately before Stop output.
async function interrupt(input, task, now) {
  const identity = await repositoryIdentity(input.cwd);
  const directory = resolve(identity.root, ".artifacts/milestones", task);
  if (await realpath(directory) !== directory) return {};
  const state = JSON.parse(await readBounded(resolve(directory, "state.json")));
  if (!same(seal(state), state) || !same(state.repository, identity) || !rootEvent(input, state)) return {};
  const path = resolve(directory, "interrupt.json");
  const value = { task_id: task, repository: identity, lead_session: state.lead_session, root_transcript_path: state.root_transcript_path, at: stamp(now), reason: "native_interrupt", turn_id: identifier(input.turn_id) ? input.turn_id : null };
  try { const handle = await open(path, "wx", 0o600); try { await handle.writeFile(JSON.stringify(value)); await handle.sync(); } finally { await handle.close(); } } catch (error) { if (error.code !== "EEXIST") throw error; }
  return {};
}
export async function handleDeadlineHook(input, options = {}) {
  const task = options.task ?? "thursday-delivery-2026-12-03";
  if (!Object.hasOwn(TASKS, task) || !input || !["Stop", "Interrupt", "SessionStart", "PostToolUse"].includes(input.hook_event_name) || !identifier(input.session_id) || typeof input.cwd !== "string") return {};
  try {
    if (input.hook_event_name === "Interrupt") return await interrupt(input, task, options.now ?? Date.now());
    const result = await locked({ cwd: input.cwd, task, session: input.session_id, now: options.now }, async (context) => {
      const { state, config } = context;
      if (!rootEvent(input, state)) return {};
      if (input.hook_event_name === "SessionStart") {
        if (state.activation === "canary_verified" && !state.stopped && await activationCurrent(context)) {
          state.activation = "native_verified";
          await journal(context, "delivery_root_activation", { session: state.lead_session, transcript_path_sha256: hash(state.root_transcript_path) });
        }
        const next = await nextStage(context);
        return { hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: `Restore fixed task ${task} (${state.goal_sha256}) from ${TASKS[task]} and ${config.task_path}. Current phase ${state.phase}; continuations ${state.continuations}/${config.max_continuations}; stopped=${state.stopped ?? "no"}. Latest checkpoint ${state.last_checkpoint_at ?? "none"}; audit ${state.pending_audit?.id ?? "none"}; helpers ${state.helpers.map(({ id, stage }) => `${id}:${stage}`).join(", ") || "none"}. Next ${next.stage ?? next.blocker}. Read durable task status and decision trail; do not replay paid groups or reset counters. A sticky stop remains stopped until explicit user-directed resume.` } };
      }
      if (input.hook_event_name === "PostToolUse") {
        if (state.stopped || !state.pending_audit || !["Bash", "Edit", "Write", "exec_command", "write_stdin", "apply_patch", "functions.exec"].includes(input.tool_name) || state.pending_audit.notified) return {};
        state.pending_audit.notified = true;
        return { hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: `Task ${task}: root goal audit ${state.pending_audit.id} is due (${state.pending_audit.reasons.join(", ")}). Preserve the original tool result. Validate actual owner receipts, current source and goal, canonical campaign, blockers and next eligible work using deadline audit --evidence PATH. A notification is not a completed audit.` } };
      }
      if (!identifier(input.turn_id) || typeof input.stop_hook_active !== "boolean") return {};
      const event = hash(canonical({ turn: input.turn_id, active: input.stop_hook_active, message: input.last_assistant_message ?? null }));
      if (state.events.some((item) => item.kind === "stop" && item.event === event)) return {};
      await journal(context, "stop", { event });
      if (state.continuations >= config.max_continuations) state.stopped ??= "continuation_limit";
      const next = await nextStage(context);
      if (!next.stage || state.stopped) { await completion(context); return {}; }
      state.continuations++;
      if (state.phase !== "packaging") state.non_packaging_continuations++;
      if (next.repair) state.stages[next.stage].repairs++;
      state.stages[next.stage].status = "running";
      await saveState(context); // Debit durably before returning continuation.
      if (options.beforeEmit) await options.beforeEmit(); // Controlled race test, never CLI input.
      if (await marker(context)) { state.stopped = "user_interrupted"; await completion(context); return {}; }
      return { decision: "block", reason: `${next.repair ? "Repair" : "Continue"} task ${task} stage ${next.stage}; acceptance ${next.acceptance_ids.join(", ")}. Read ${TASKS[task]} and ${config.task_path}. ${state.pending_audit ? `First validate pending root audit ${state.pending_audit.id} (${state.pending_audit.reasons.join(", ")}), then the same bounded work unit. ` : ""}Continuation ${state.continuations}/${config.max_continuations}; phase ${state.phase}. Preserve fixed goals, ownership, failed evidence, canonical campaign and all limits. Record actual checkpoint evidence; no new spending authority, merge or deployment.` };
    });
    if (result.decision === "block") {
      if (options.afterRelease) await options.afterRelease(); // Controlled late-race injection only.
      // Check after the final state flush and lock release, not merely inside the
      // locked callback. A suppressed continuation keeps its durable debit.
      const identity = await repositoryIdentity(input.cwd);
      try { await lstat(resolve(identity.root, ".artifacts/milestones", task, "interrupt.json")); return {}; }
      catch (error) { if (error.code !== "ENOENT") return {}; }
    }
    return result;
  } catch (error) { options.onDiagnostic?.(error.message); return {}; }
}

export async function watchDeadline(options) {
  const identity = await repositoryIdentity(options.cwd ?? process.cwd());
  const loaded = await deadlineConfiguration(identity.root, options.task);
  const directory = resolve(identity.root, ".artifacts/milestones", loaded.config.task_id);
  const state = JSON.parse(await readBounded(resolve(directory, "state.json")));
  validateState(state, identity, loaded, options.session);
  const now = options.now ?? Date.now();
  const result = { observed_at: stamp(now), task_id: state.task_id, watcher_pid: process.pid, phase: state.phase, stopped: state.stopped, continuations: state.continuations, deadline_ms_remaining: Date.parse(loaded.config.deadlines.final) - now, checkpoint_age_ms: now - Date.parse(state.last_checkpoint_at ?? state.created_at), state_updated_at: state.updated_at, limit: "Watcher heartbeat only; coordinator progress and automatic restart are not established." };
  await atomicJson(resolve(directory, "watch-status.json"), result);
  return result;
}
