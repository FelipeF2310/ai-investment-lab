import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, open, readFile, readdir, realpath, rename, rm } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { sourceIdentity, planFor } from "./verify.mjs";

export const CONFIG_PATH = "tasks/sol-cli-continuation.json";
export const STATE_DIRECTORY = ".artifacts/milestones/sol-cli-continuation";
const statuses = new Set(["pending", "running", "completed", "failed", "blocked"]);
const blockers = new Set(["missing_credentials", "count_unavailable", "access_unavailable", "accounting_unavailable", "budget_exhausted", "claimed_group", "unknown_dispatch", "semantic_inspection_required", "provider_failure", "decision_required"]);
const hash = (value) => createHash("sha256").update(value).digest("hex");
const canonical = (value) => JSON.stringify(value, (_, item) => item && typeof item === "object" && !Array.isArray(item) ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);
const same = (a, b) => canonical(a) === canonical(b);
const fail = (message) => { throw new Error(message); };
const identifier = (value) => typeof value === "string" && /^[A-Za-z0-9_-]{1,120}$/.test(value);

export async function repositoryIdentity(cwd) {
  const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8", timeout: 3000, stdio: ["ignore", "pipe", "pipe"] }).trim();
  const root = await realpath(git("rev-parse", "--show-toplevel"));
  return { root, worktree: root, git_common_dir: await realpath(resolve(cwd, git("rev-parse", "--git-common-dir"))), branch: git("symbolic-ref", "--quiet", "--short", "HEAD") };
}

async function safePath(root, path, { existing = true } = {}) {
  if (typeof path !== "string" || isAbsolute(path) || path.includes("\\") || path.split("/").includes("..")) fail("Unsafe evidence path");
  const full = resolve(root, path);
  if (!relative(root, full) || relative(root, full).startsWith("..")) fail("Unsafe evidence path");
  if (existing && relative(root, await realpath(full)).startsWith("..")) fail("Evidence symlink escapes repository");
  return full;
}

async function jsonFile(root, path) { return JSON.parse(await readFile(await safePath(root, path), "utf8")); }

export async function ledgerDigest(root, path) {
  const directory = await safePath(root, path);
  const entries = [];
  async function walk(current, prefix = "") {
    for (const entry of (await readdir(current, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      const name = prefix + entry.name;
      if (name === "owner.lock") continue;
      if (entry.isSymbolicLink()) fail("Ledger symlink is not supported");
      if (entry.isDirectory()) await walk(resolve(current, entry.name), name + "/");
      else if (entry.isFile()) entries.push([name, hash(await readFile(resolve(current, entry.name)))]);
      else fail("Invalid ledger entry");
    }
  }
  await walk(directory);
  return hash(JSON.stringify(entries));
}

export async function loadConfiguration(root) {
  const bytes = await readFile(await safePath(root, CONFIG_PATH), "utf8");
  const config = JSON.parse(bytes);
  if (config.milestone_id !== "sol-cli-continuation" || config.max_continuations !== 6 || config.max_repairs_per_stage !== 2 || !Array.isArray(config.stages) || !config.stages.length) fail("Invalid milestone configuration");
  const ids = new Set();
  for (const stage of config.stages) {
    if (!identifier(stage.id) || ids.has(stage.id) || !["software", "verification", "provider", "delivery"].includes(stage.kind) || !Array.isArray(stage.dependencies) || stage.dependencies.some((id) => !ids.has(id))) fail("Invalid approved stage sequence");
    ids.add(stage.id);
  }
  if (config.stages.filter((stage) => stage.kind === "verification").length !== 1) fail("Exactly one verification stage is required");
  return { config, checksum: hash(bytes) };
}

async function atomicJson(path, value) {
  const temporary = `${path}.${randomUUID()}.tmp`;
  const handle = await open(temporary, "wx", 0o600);
  try { await handle.writeFile(JSON.stringify(value, null, 2) + "\n"); await handle.sync(); } finally { await handle.close(); }
  await rename(temporary, path);
  const directory = await open(dirname(path), "r");
  try { await directory.sync(); } finally { await directory.close(); }
}

function seal(state) { const { integrity, ...body } = state; return { ...body, integrity: hash(canonical(body)) }; }
function validateState(state, identity, checksum, session) {
  if (state.schema_version !== 1 || !same(seal(state), state)) fail("Milestone state integrity failure");
  if (!same(state.repository, identity)) fail("Milestone repository, worktree or branch mismatch");
  if (state.config_sha256 !== checksum) fail("Milestone configuration changed; explicit reconciliation required");
  if (!identifier(session) || state.lead_session !== session) fail("Milestone lead session mismatch");
  if (!Number.isSafeInteger(state.continuations) || state.continuations < 0 || state.continuations > 6 || !Array.isArray(state.events)) fail("Invalid milestone bounds");
}

async function locked(cwd, session, operation, { initialize = false } = {}) {
  const identity = await repositoryIdentity(cwd);
  const { config, checksum } = await loadConfiguration(identity.root);
  const directory = resolve(identity.root, STATE_DIRECTORY);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  if (await realpath(directory) !== directory) fail("Milestone state directory must not be a symlink");
  const lock = resolve(directory, "state.lock");
  try { await mkdir(lock, { mode: 0o700 }); } catch (error) { if (error.code === "EEXIST") fail("Milestone is locked by another operation; inspect owner before recovery"); throw error; }
  try {
    await atomicJson(resolve(lock, "owner.json"), { pid: process.pid, session, created_at: new Date().toISOString() });
    const path = resolve(directory, "state.json");
    let state;
    try { state = JSON.parse(await readFile(path, "utf8")); } catch (error) { if (error.code !== "ENOENT" || !initialize) throw error; }
    if (state) validateState(state, identity, checksum, session);
    else {
      if (!identifier(session)) fail("A lead session ID is required");
      state = { schema_version: 1, milestone_id: config.milestone_id, repository: identity, config_sha256: checksum, lead_session: session, created_at: new Date().toISOString(), continuations: 0, events: [], stopped: null, stages: Object.fromEntries(config.stages.map((stage) => [stage.id, { status: "pending", repairs: 0, evidence: null, blocker: null }])) };
    }
    const context = { root: identity.root, directory, config, state, source: await sourceIdentity(identity.root) };
    const result = await operation(context);
    state.updated_at = new Date().toISOString();
    await atomicJson(path, seal(state));
    return result;
  } finally { await rm(lock, { recursive: true }); }
}

export async function verificationEvidence(root, path, source) {
  try {
    if (!path?.startsWith(".artifacts/verification/") || !path.endsWith("/summary.json")) return { valid: false, reason: "verification_missing" };
    const report = await jsonFile(root, path);
    const required = planFor("full").map(({ id }) => id);
    if (report.schema_version !== 1 || report.scope !== "full" || report.status !== "passed" || !report.ended_at || !same(report.source_before, source) || !same(report.source_after, source) || !Array.isArray(report.steps) || required.some((id) => !report.steps.some((step) => step.id === id && step.status === "passed")) || report.steps.some((step) => step.status !== "passed")) return { valid: false, reason: "verification_stale_or_failed" };
    return { valid: true, path, run_id: report.run_id, source };
  } catch { return { valid: false, reason: "verification_unreadable" }; }
}

// This is a diagnostic snapshot of the existing ledger, never another ledger.
// The lead writes it after reading the canonical campaign and immutable records.
export async function providerEvidence(context) {
  const { root, config, source } = context;
  if (!config.provider_diagnostic_path) return { status: "unknown", blocker: "accounting_unavailable" };
  try {
    const diagnostic = await jsonFile(root, config.provider_diagnostic_path);
    const campaignPath = config.campaign_path ?? "evaluation/campaign.v1.json";
    const campaignBytes = await readFile(await safePath(root, campaignPath), "utf8");
    const campaign = JSON.parse(campaignBytes);
    if (diagnostic.schema_version !== 1 || diagnostic.campaign_id !== campaign.campaign_id || diagnostic.campaign_config_sha256 !== hash(campaignBytes) || !same(diagnostic.source, source)) fail("Stale provider diagnostic");
    const summary = diagnostic.ledger?.summary;
    for (const field of ["count_requests", "generation_requests", "total_provider_requests", "committed_microusd", "observed_estimate_microusd", "unknown_usage_reservation_microusd"]) if (!Number.isSafeInteger(summary?.[field]) || summary[field] < 0) fail("Invalid provider summary");
    if (summary.total_provider_requests !== summary.count_requests + summary.generation_requests || !Array.isArray(summary.unresolved_dispatch_ids)) fail("Invalid provider accounting");
    const ledgerPath = diagnostic.ledger.path;
    if (ledgerPath !== `evaluation/runs/campaign-${campaign.campaign_id}`) fail("Invalid campaign ledger binding");
    try {
      if (diagnostic.ledger.sha256 !== await ledgerDigest(root, ledgerPath)) fail("Stale campaign ledger diagnostic");
    } catch (error) {
      if (error.code !== "ENOENT" || diagnostic.ledger.sha256 !== null || summary.total_provider_requests !== 0 || summary.committed_microusd !== 0 || summary.observed_estimate_microusd !== 0 || summary.unknown_usage_reservation_microusd !== 0 || summary.unresolved_dispatch_ids.length) throw error;
      let absent = false;
      try { await lstat(resolve(root, ledgerPath)); } catch (missing) { absent = missing.code === "ENOENT"; }
      if (!absent) fail("Campaign ledger is not absent");
    }
    return { status: "recorded", path: config.provider_diagnostic_path, campaign_path: campaignPath, campaign_id: campaign.campaign_id, limits: { requests: campaign.max_calls, microusd: campaign.budget_microusd }, ledger: diagnostic.ledger, gates: diagnostic.gates ?? {} };
  } catch { return { status: "unknown", blocker: "accounting_unavailable" }; }
}

async function snapshot(context) {
  const stage = context.config.stages.find((stage) => stage.kind === "verification");
  const verification = await verificationEvidence(context.root, context.state.stages[stage.id].evidence, context.source);
  const provider = await providerEvidence(context);
  return { verification, provider };
}

function providerGate(provider, stage) {
  if (provider.status !== "recorded") return "accounting_unavailable";
  const summary = provider.ledger.summary;
  if (summary.unresolved_dispatch_ids.length) return "unknown_dispatch";
  if (summary.total_provider_requests >= provider.limits.requests || summary.committed_microusd >= provider.limits.microusd) return "budget_exhausted";
  const gate = provider.gates[stage.id];
  if (!gate || !["ready", "completed"].includes(gate.status)) return blockers.has(gate?.blocker) ? gate.blocker : "decision_required";
  return null;
}

function stageSatisfied(context, id, evidence) {
  const definition = context.config.stages.find((stage) => stage.id === id);
  const current = context.state.stages[id];
  if (current.status !== "completed" || !same(current.recorded_source, context.source)) return false;
  if (definition.kind === "verification" && !evidence.verification.valid) return false;
  if (definition.kind === "provider" && evidence.provider.gates?.[id]?.status !== "completed") return false;
  return definition.dependencies.every((dependency) => stageSatisfied(context, dependency, evidence));
}

function nextStage(context, evidence) {
  const { config, state } = context;
  if (state.stopped) return { blocker: state.stopped };
  let blocker = null;
  for (const stage of config.stages) {
    const current = state.stages[stage.id];
    if (stage.kind === "provider" && current.status === "completed" && !same(current.recorded_source, context.source)) { blocker ??= "provider_capture_source_changed"; continue; }
    if (stage.kind === "provider" && current.status === "completed" && evidence.provider.gates?.[stage.id]?.status !== "completed") { blocker ??= providerGate(evidence.provider, stage) ?? "semantic_inspection_required"; continue; }
    const stale = current.status === "completed" && (stage.kind === "verification" ? !evidence.verification.valid : ["software", "delivery"].includes(stage.kind) && !same(current.recorded_source, context.source));
    if (current.status === "completed" && !stale) continue;
    if (!stage.dependencies.every((id) => stageSatisfied(context, id, evidence))) continue;
    if (stage.kind !== "software" && stage.kind !== "verification" && !evidence.verification.valid) { blocker ??= "verification_stale_or_failed"; continue; }
    if (stage.kind === "provider") {
      const gate = providerGate(evidence.provider, stage);
      if (gate) { blocker ??= gate; continue; }
    }
    if (current.status === "blocked") { blocker ??= current.blocker ?? "decision_required"; continue; }
    const repair = current.status === "failed" || (stale && stage.kind === "verification");
    if (repair && current.repairs >= config.max_repairs_per_stage) { blocker ??= `repair_limit:${stage.id}`; continue; }
    return { stage: stage.id, repair, reason: stale ? "source_changed" : current.status };
  }
  return { blocker, complete: !blocker && config.stages.every((stage) => stageSatisfied(context, stage.id, evidence)) && evidence.verification.valid };
}

async function completion(context, evidence = null) {
  evidence ??= await snapshot(context);
  const next = nextStage(context, evidence);
  const record = {
    schema_version: 1, milestone_id: context.config.milestone_id, task_path: context.config.task_path,
    created_at: new Date().toISOString(), source: context.source, repository: context.state.repository,
    config_sha256: context.state.config_sha256, lead_session: context.state.lead_session,
    pull_requests: context.config.pull_requests ?? [], agents: context.config.agents ?? [],
    continuations: context.state.continuations, stages: context.state.stages,
    verification: evidence.verification, provider_activity: evidence.provider,
    acceptance: { software: evidence.verification.valid && context.config.stages.filter((stage) => ["software", "verification"].includes(stage.kind)).every((stage) => stageSatisfied(context, stage.id, evidence)) ? "verified" : "unverified", provider: context.config.stages.filter((stage) => stage.kind === "provider").every((stage) => stageSatisfied(context, stage.id, evidence)) && evidence.provider.status === "recorded" ? "recorded; inspect linked capture and claims" : "open", human: "open; actual walkthrough evidence required" },
    next_action: next.stage ? { stage: next.stage, reason: next.reason } : { blocker: next.blocker, complete: next.complete === true },
    cli_activation: await activationEvidence(context),
    gpt_6_pro_connection: "unconfigured",
  };
  const stamp = `${context.source.head.slice(0, 12)}-${context.source.patch_sha256.slice(0, 12)}-${randomUUID()}`;
  const jsonPath = resolve(context.directory, `completion-${stamp}.json`);
  await atomicJson(jsonPath, record);
  const markdown = `# AI Investment Lab completion\n\nMilestone: ${record.milestone_id}\n\nSource: ${record.source.head}; patch ${record.source.patch_sha256}; dirty ${record.source.dirty}.\n\nSoftware: ${record.acceptance.software}. Provider: ${record.acceptance.provider}. Human: ${record.acceptance.human}.\n\nVerification: ${record.verification.path ?? record.verification.reason}.\n\nProvider activity: ${record.provider_activity.status === "recorded" ? `${record.provider_activity.ledger.summary.count_requests} count, ${record.provider_activity.ledger.summary.generation_requests} generation, ${record.provider_activity.ledger.summary.total_provider_requests} total requests; committed ${record.provider_activity.ledger.summary.committed_microusd} microUSD; usage estimate ${record.provider_activity.ledger.summary.observed_estimate_microusd} microUSD; see ${record.provider_activity.path}` : "unknown; canonical accounting diagnostic required"}.\n\nNext: ${next.stage ?? next.blocker ?? (next.complete ? "approved stages completed" : "decision required")}.\n\nCLI activation: ${record.cli_activation.status}. GPT-6 Pro connection: unconfigured.\n\nMachine-readable record: ${relative(context.root, jsonPath)}\n`;
  const handle = await open(jsonPath.replace(/\.json$/, ".md"), "wx", 0o600);
  try { await handle.writeFile(markdown); await handle.sync(); } finally { await handle.close(); }
  return { record, path: relative(context.root, jsonPath) };
}

async function activationEvidence(context) {
  const pending = { status: "pending_trust", evidence_path: null };
  const config = context.config.cli_activation;
  if (!config?.evidence_path?.startsWith(".artifacts/")) return pending;
  try {
    const evidence = await jsonFile(context.root, config.evidence_path);
    const hooks = await readFile(await safePath(context.root, ".codex/hooks.json"));
    if (evidence.kind !== "supervised_native_cli" || evidence.session_id !== context.state.lead_session || evidence.continued !== true || evidence.blocked_or_interrupted !== true || evidence.hooks_sha256 !== hash(hooks) || typeof evidence.installed_version !== "string" || !Number.isFinite(Date.parse(evidence.observed_at))) return pending;
    return { status: "native_verified", evidence_path: config.evidence_path, installed_version: evidence.installed_version, basis: "lead-recorded supervised host exercise" };
  } catch { return pending; }
}

export async function milestoneCommand({ cwd = process.cwd(), session, command, stage, status, evidence: evidencePath, blocker }) {
  return locked(cwd, session, async (context) => {
    const { state, config } = context;
    if (command === "init" || command === "status") return { state: seal(state), source: context.source, next: nextStage(context, await snapshot(context)) };
    if (command === "cancel") { state.stopped = "user_cancelled"; return completion(context); }
    if (command === "resume") { state.stopped = null; return { resumed: true, continuations: state.continuations }; }
    if (command === "complete") return completion(context);
    if (command !== "record" || !statuses.has(status)) fail("Invalid milestone command or status");
    const definition = config.stages.find((item) => item.id === stage);
    if (!definition) fail("Unapproved stage");
    if (state.stopped) fail("Milestone is stopped; explicit resume required");
    const pendingEvidence = await snapshot(context);
    if (!definition.dependencies.every((id) => stageSatisfied(context, id, pendingEvidence))) fail("Stage dependency is incomplete or stale");
    if (status === "blocked" && !blockers.has(blocker)) fail("A recognized blocker is required");
    if (status === "completed") {
      if (!evidencePath) fail("Completion evidence is required");
      if (!evidencePath.startsWith(".artifacts/") && !evidencePath.startsWith("evaluation/runs/")) fail("Evidence must be a local execution artifact");
      await safePath(context.root, evidencePath);
      if (definition.kind === "verification" && !(await verificationEvidence(context.root, evidencePath, context.source)).valid) fail("Verification does not prove this candidate");
      if (["provider", "delivery"].includes(definition.kind)) {
        const evidence = await snapshot(context);
        if (!evidence.verification.valid) fail("Current full verification required");
        if (definition.kind === "provider" && (providerGate(evidence.provider, definition) || evidence.provider.gates[stage]?.status !== "completed" || !evidence.provider.gates[stage].evidence_paths?.includes(evidencePath))) fail("Provider completion requires bound capture and explicit inspection evidence");
      }
    }
    state.stages[stage] = { ...state.stages[stage], status, evidence: evidencePath ?? null, blocker: status === "blocked" ? blocker : null, recorded_source: context.source };
    return { stage, ...state.stages[stage] };
  }, { initialize: command === "init" });
}

export async function handleHook(input) {
  if (!input || !["Stop", "Interrupt"].includes(input.hook_event_name) || !identifier(input.session_id) || !identifier(input.turn_id) || typeof input.cwd !== "string" || input.agent_id || input.agent_type || input.agent_transcript_path) return {};
  if (input.hook_event_name === "Stop" && typeof input.stop_hook_active !== "boolean") return {};
  try {
    return await locked(input.cwd, input.session_id, async (context) => {
      const { state, config } = context;
      const legacyEvent = `${input.hook_event_name}:${input.turn_id}`;
      // The native CLI can issue multiple Stop events inside one turn. Hash
      // the notification content, never execute or retain assistant prose.
      const event = input.hook_event_name === "Stop"
        ? `${legacyEvent}:${hash(canonical({ active: input.stop_hook_active, message: input.last_assistant_message ?? null }))}`
        : legacyEvent;
      if (state.events.includes(event) || state.events.includes(legacyEvent)) return {};
      if (state.events.length >= 256) { state.stopped = "event_limit"; await completion(context); return {}; }
      state.events.push(event);
      if (input.hook_event_name === "Interrupt") { state.stopped = "user_interrupted"; state.updated_at = new Date().toISOString(); await atomicJson(resolve(context.directory, "state.json"), seal(state)); await completion(context); return {}; }
      const evidence = await snapshot(context);
      const next = nextStage(context, evidence);
      if (!next.stage) { await completion(context, evidence); return {}; }
      if (state.continuations >= config.max_continuations) { state.stopped = "continuation_limit"; await completion(context, evidence); return {}; }
      state.continuations++;
      if (next.repair) state.stages[next.stage].repairs++;
      state.stages[next.stage].status = "running";
      const action = next.repair ? "Repair" : "Continue";
      return { decision: "block", reason: `${action} approved milestone sol-cli-continuation stage ${next.stage}. Read ${CONFIG_PATH} and its task_path; preserve the existing provider limits and stage dependencies. Record actual evidence through milestone-cli.mjs. This is continuation ${state.continuations} of ${config.max_continuations}; no new spending authority is granted.` };
    });
  } catch { return {}; }
}
