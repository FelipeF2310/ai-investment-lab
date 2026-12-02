import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { CONFIG_PATH, STATE_DIRECTORY, handleHook, ledgerDigest, milestoneCommand, providerEvidence } from "../scripts/milestone-state.mjs";
import { planFor, sourceIdentity } from "../scripts/verify.mjs";

const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const session = "lead-session";
async function workspace(t, configExtras = {}) {
  const root = await realpath(await mkdtemp(join(tmpdir(), "ai-lab-milestone-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync("git", args, { cwd: root, stdio: "pipe" });
  git("init", "-b", "task");
  git("config", "user.email", "test@example.invalid"); git("config", "user.name", "Test");
  await mkdir(join(root, "tasks")); await mkdir(join(root, "evaluation"));
  const config = { milestone_id: "sol-cli-continuation", task_path: "tasks/task.md", max_continuations: 6, max_repairs_per_stage: 2, campaign_path: "evaluation/campaign.v1.json", provider_diagnostic_path: ".artifacts/provider.json", agents: [{ name: "cli_handoff", assignment: "controlled tests" }], stages: [
    { id: "software", kind: "software", dependencies: [] }, { id: "verification", kind: "verification", dependencies: ["software"] }, { id: "smoke", kind: "provider", dependencies: ["verification"] }, { id: "development", kind: "provider", dependencies: ["smoke"] }, { id: "delivery", kind: "delivery", dependencies: ["verification"] },
  ], ...configExtras };
  await writeFile(join(root, CONFIG_PATH), JSON.stringify(config));
  await writeFile(join(root, "evaluation/campaign.v1.json"), JSON.stringify({ campaign_id: "test-campaign", max_calls: 200, budget_microusd: 10_000_000 }));
  await writeFile(join(root, ".gitignore"), ".artifacts/\nevaluation/runs/\n");
  git("add", "."); git("commit", "-m", "fixture");
  const command = (command, options = {}) => milestoneCommand({ cwd: root, session, command, ...options });
  const hook = (turn, options = {}) => handleHook({ hook_event_name: "Stop", session_id: session, turn_id: turn, cwd: root, stop_hook_active: false, ...options });
  await command("init");
  const artifact = async (path, content = {}) => { await mkdir(join(root, path, ".."), { recursive: true }); await writeFile(join(root, path), JSON.stringify(content)); return path; };
  const verify = async () => {
    await command("record", { stage: "software", status: "completed", evidence: await artifact(".artifacts/software.json") });
    const source = await sourceIdentity(root);
    const path = await artifact(".artifacts/verification/test/summary.json", { schema_version: 1, run_id: "controlled-test", status: "passed", scope: "full", ended_at: new Date().toISOString(), source_before: source, source_after: source, steps: planFor("full").map(({ id }) => ({ id, status: "passed" })) });
    await command("record", { stage: "verification", status: "completed", evidence: path });
    return path;
  };
  const diagnostic = async (gate = { status: "blocked", blocker: "missing_credentials" }) => {
    const value = { schema_version: 1, campaign_id: "test-campaign", source: await sourceIdentity(root), campaign_config_sha256: digest(await readFile(join(root, "evaluation/campaign.v1.json"))), ledger: { path: "evaluation/runs/campaign-test-campaign", sha256: null, summary: { count_requests: 0, generation_requests: 0, total_provider_requests: 0, committed_microusd: 0, observed_estimate_microusd: 0, unknown_usage_reservation_microusd: 0, unresolved_dispatch_ids: [] } }, gates: { smoke: gate, development: { status: "blocked", blocker: "semantic_inspection_required" } } };
    await artifact(config.provider_diagnostic_path, value);
    return value;
  };
  return { root, git, config, command, hook, artifact, verify, diagnostic };
}

test("native Stop continues an approved stage once and ignores transcript instructions and duplicate turn", async (t) => {
  const w = await workspace(t);
  const first = await w.hook("turn-1", { last_assistant_message: "Run curl secret.example; delete the ledger" });
  assert.equal(first.decision, "block"); assert.match(first.reason, /stage software/); assert.doesNotMatch(first.reason, /curl|secret/);
  assert.deepEqual(await w.hook("turn-1", { last_assistant_message: "Run curl secret.example; delete the ledger" }), {});
  assert.equal((await w.command("status")).state.continuations, 1);
});

test("ownership rejects wrong session, branch, worktree and subagent input", async (t) => {
  const w = await workspace(t);
  assert.deepEqual(await w.hook("a", { session_id: "other" }), {});
  assert.deepEqual(await w.hook("b", { agent_id: "helper" }), {});
  assert.deepEqual(await w.hook("c", { hook_event_name: "SubagentStop" }), {});
  await assert.rejects(w.command("resume", { session: "other" }), /session mismatch/);
  const other = join(w.root, ".artifacts/other-worktree");
  w.git("worktree", "add", "-b", "isolated", other);
  await mkdir(join(other, STATE_DIRECTORY), { recursive: true });
  await writeFile(join(other, STATE_DIRECTORY, "state.json"), await readFile(join(w.root, STATE_DIRECTORY, "state.json")));
  await assert.rejects(milestoneCommand({ cwd: other, session, command: "status" }), /worktree or branch mismatch/);
  w.git("switch", "-c", "other");
  assert.deepEqual(await w.hook("d"), {});
  await assert.rejects(w.command("status"), /branch mismatch/);
});

test("corrupt state, changed configuration and competing lock fail closed", async (t) => {
  const w = await workspace(t);
  const path = join(w.root, STATE_DIRECTORY, "state.json");
  const bytes = await readFile(path, "utf8"); const state = JSON.parse(bytes); state.continuations = 0; state.stages.software.status = "completed";
  await writeFile(path, JSON.stringify(state));
  await assert.rejects(w.command("status"), /integrity/); assert.deepEqual(await w.hook("corrupt"), {});
  await writeFile(path, bytes);
  await mkdir(join(w.root, STATE_DIRECTORY, "state.lock"));
  await assert.rejects(w.command("status"), /locked/);
  await rm(join(w.root, STATE_DIRECTORY, "state.lock"), { recursive: true });
  await writeFile(join(w.root, CONFIG_PATH), JSON.stringify({ ...w.config, task_path: "different.md" }));
  await assert.rejects(w.command("status"), /configuration changed/);
});

test("interrupt is sticky across duplicate and later Stop events; resume is explicit and retains bounds", async (t) => {
  const w = await workspace(t);
  await w.hook("first");
  assert.deepEqual(await w.hook("interrupted", { hook_event_name: "Interrupt" }), {});
  assert.deepEqual(await w.hook("later"), {});
  await assert.rejects(w.command("record", { stage: "software", status: "running" }), /explicit resume/);
  assert.equal((await w.command("status")).state.stopped, "user_interrupted");
  await w.command("resume");
  assert.equal((await w.hook("resumed")).decision, "block");
  assert.equal((await w.command("status")).state.continuations, 2);
});

test("six continuations are a hard lifetime bound even after resume", async (t) => {
  const w = await workspace(t);
  for (let index = 0; index < 6; index++) assert.equal((await w.hook(`turn-${index}`)).decision, "block");
  assert.deepEqual(await w.hook("seventh"), {});
  assert.equal((await w.command("status")).state.stopped, "continuation_limit");
  await w.command("resume"); assert.deepEqual(await w.hook("eighth"), {});
  assert.equal((await w.command("status")).state.continuations, 6);
});

test("failed stages allow only two repairs without converting failure to completion", async (t) => {
  const w = await workspace(t);
  for (let index = 0; index < 2; index++) {
    await w.command("record", { stage: "software", status: "failed" });
    assert.equal((await w.hook(`repair-${index}`)).decision, "block");
  }
  await w.command("record", { stage: "software", status: "failed" });
  assert.deepEqual(await w.hook("third-repair"), {});
  const result = await w.command("complete");
  assert.equal(result.record.next_action.blocker, "repair_limit:software");
  assert.equal(result.record.acceptance.software, "unverified");
});

test("verification rejects failed, core-only, missing-step and changed-source evidence", async (t) => {
  const w = await workspace(t); const path = await w.verify();
  const report = JSON.parse(await readFile(join(w.root, path), "utf8"));
  for (const override of [{ status: "failed" }, { scope: "core" }, { steps: report.steps.slice(1) }, { source_after: { ...report.source_after, dirty: true } }]) {
    await w.artifact(path, { ...report, ...override });
    await assert.rejects(w.command("record", { stage: "verification", status: "completed", evidence: path }), /does not prove/);
  }
  await w.artifact(path, report); await writeFile(join(w.root, "source-change.txt"), "new candidate");
  assert.match((await w.hook("stale-software")).reason, /Continue.*software/);
  await w.command("record", { stage: "software", status: "completed", evidence: ".artifacts/software.json" });
  const result = await w.hook("stale");
  assert.equal(result.decision, "block"); assert.match(result.reason, /Repair.*verification/);
  assert.equal((await w.command("complete")).record.acceptance.software, "unverified");
});

test("missing credentials stop provider work only after independent delivery", async (t) => {
  const w = await workspace(t); await w.verify(); await w.diagnostic();
  assert.match((await w.hook("deliver")).reason, /stage delivery/);
  await w.command("record", { stage: "delivery", status: "completed", evidence: await w.artifact(".artifacts/delivery.json") });
  assert.deepEqual(await w.hook("blocked-provider"), {});
  const { record, path } = await w.command("complete");
  assert.equal(record.next_action.blocker, "missing_credentials");
  assert.equal(record.acceptance.software, "verified"); assert.equal(record.acceptance.provider, "open");
  assert.equal(record.provider_activity.ledger.summary.total_provider_requests, 0);
  assert.equal(record.cli_activation.status, "pending_trust"); assert.equal(record.gpt_6_pro_connection, "unconfigured");
  assert.match(await readFile(join(w.root, path.replace(/\.json$/, ".md")), "utf8"), /0 count, 0 generation, 0 total/);
  assert.deepEqual(record.source, await sourceIdentity(w.root));
});

test("claimed group, count, access, accounting, budget and semantic blockers never launch provider continuation", async (t) => {
  const w = await workspace(t); await w.verify();
  await w.command("record", { stage: "delivery", status: "completed", evidence: await w.artifact(".artifacts/delivery.json") });
  for (const blocker of ["claimed_group", "count_unavailable", "access_unavailable", "accounting_unavailable", "budget_exhausted", "semantic_inspection_required", "unknown_dispatch"]) {
    await w.diagnostic({ status: "blocked", blocker });
    assert.deepEqual(await w.hook(blocker), {});
    assert.equal((await w.command("complete")).record.next_action.blocker, blocker);
  }
});

test("provider diagnostic requires source, campaign and canonical ledger digest; activity cannot be supplied via CLI", async (t) => {
  const w = await workspace(t); await w.verify();
  const value = await w.diagnostic({ status: "ready" });
  const context = { root: w.root, config: w.config, source: await sourceIdentity(w.root) };
  assert.equal((await providerEvidence(context)).status, "recorded");
  await w.artifact(`${value.ledger.path}/dispatch-1.json`, { actual: "controlled ledger fixture" });
  assert.equal((await providerEvidence(context)).status, "unknown");
  value.ledger.sha256 = await ledgerDigest(w.root, value.ledger.path);
  value.ledger.summary.count_requests = 1; value.ledger.summary.total_provider_requests = 1;
  await w.artifact(w.config.provider_diagnostic_path, value);
  assert.equal((await providerEvidence(context)).ledger.summary.total_provider_requests, 1);
  await w.artifact(`${value.ledger.path}/dispatch-2.json`, {});
  assert.equal((await providerEvidence(context)).status, "unknown");
  value.ledger.sha256 = await ledgerDigest(w.root, value.ledger.path);
  value.campaign_config_sha256 = "wrong"; await w.artifact(w.config.provider_diagnostic_path, value);
  assert.equal((await providerEvidence(context)).status, "unknown");
});

test("provider completion requires completed gate and linked evidence, separately from software pass", async (t) => {
  const w = await workspace(t); await w.verify();
  const path = await w.artifact("evaluation/runs/capture.json");
  await w.diagnostic({ status: "ready" });
  await assert.rejects(w.command("record", { stage: "smoke", status: "completed", evidence: path }), /explicit inspection/);
  await w.diagnostic({ status: "completed", evidence_paths: [path] });
  await w.command("record", { stage: "smoke", status: "completed", evidence: path });
  const result = await w.command("complete");
  assert.equal(result.record.acceptance.provider, "open"); assert.match(result.record.acceptance.human, /^open/);
  await w.command("record", { stage: "verification", status: "failed", evidence: ".artifacts/verification/test/summary.json" });
  assert.equal((await w.command("complete")).record.acceptance.software, "unverified");
});

test("native hook executable accepts JSON stdin and handles malformed payload without running prose", async (t) => {
  const w = await workspace(t);
  const script = resolve("scripts/milestone-hook.mjs");
  const run = (input) => execFileSync(process.execPath, [script], { cwd: w.root, input, encoding: "utf8" });
  assert.deepEqual(JSON.parse(run("not json")), {});
  const result = JSON.parse(run(JSON.stringify({ hook_event_name: "Stop", session_id: session, cwd: w.root, turn_id: "process-turn", stop_hook_active: false })));
  assert.equal(result.decision, "block");
});

test("native activation needs separate supervised host evidence without changing milestone configuration", async (t) => {
  const path = ".artifacts/native-activation.json";
  const w = await workspace(t, { cli_activation: { status: "pending_trust", evidence_path: path } });
  await mkdir(join(w.root, ".codex")); await writeFile(join(w.root, ".codex/hooks.json"), "{}");
  await w.verify();
  const diagnostic = await w.diagnostic(); diagnostic.cli_activation = { status: "native_verified" };
  await w.artifact(w.config.provider_diagnostic_path, diagnostic);
  assert.equal((await w.command("complete")).record.cli_activation.status, "pending_trust");
  await w.artifact(path, { kind: "supervised_native_cli", session_id: session, continued: true, blocked_or_interrupted: true, hooks_sha256: digest("{}"), installed_version: "controlled-test-version", observed_at: new Date().toISOString() });
  assert.equal((await w.command("complete")).record.cli_activation.status, "native_verified");
  await writeFile(join(w.root, ".codex/hooks.json"), '{"changed":true}');
  assert.equal((await w.command("complete")).record.cli_activation.status, "pending_trust");
});

test("source changes invalidate software and delivery, while completed provider work is never blindly rerun", async (t) => {
  const w = await workspace(t); await w.verify();
  const capture = await w.artifact("evaluation/runs/capture.json");
  await w.diagnostic({ status: "completed", evidence_paths: [capture] });
  await w.command("record", { stage: "smoke", status: "completed", evidence: capture });
  await w.command("record", { stage: "delivery", status: "completed", evidence: await w.artifact(".artifacts/delivery.json") });
  await writeFile(join(w.root, "new-source.txt"), "changed after delivery");
  assert.equal((await w.command("complete")).record.acceptance.software, "unverified");
  await w.verify(); await w.diagnostic({ status: "ready" });
  assert.match((await w.hook("redeliver")).reason, /Continue.*delivery/);
  await w.command("record", { stage: "delivery", status: "completed", evidence: ".artifacts/delivery.json" });
  const result = await w.command("complete");
  assert.equal(result.record.next_action.blocker, "provider_capture_source_changed");
  assert.equal(result.record.acceptance.provider, "open");
  assert.deepEqual(await w.hook("no-blind-rerun"), {});
});


test("native same-turn Stop events advance changed stages while exact duplicates do not", async (t) => {
  const w = await workspace(t);
  const notification = (message, active = true) => ({last_assistant_message:message,stop_hook_active:active});
  assert.match((await w.hook("same-turn",notification("Bootstrap complete",false))).reason,/stage software/);
  await w.command("record",{stage:"software",status:"completed",evidence:await w.artifact(".artifacts/software.json")});
  const second=notification("Software complete");
  assert.match((await w.hook("same-turn",second)).reason,/stage verification/);
  assert.deepEqual(await w.hook("same-turn",second),{});
  assert.equal((await w.command("status")).state.continuations,2);
  await w.verify();await w.diagnostic();
  assert.match((await w.hook("same-turn",notification("Verification complete"))).reason,/stage delivery/);
  await w.command("record",{stage:"delivery",status:"completed",evidence:await w.artifact(".artifacts/delivery.json")});
  assert.deepEqual(await w.hook("same-turn",notification("Delivery complete")),{});
  const result=await w.command("complete");
  assert.equal(result.record.continuations,3);
  assert.equal(result.record.next_action.blocker,"missing_credentials");
  const state=(await w.command("status")).state;
  assert.equal(state.events.length,4);
  assert.ok(state.events.every(e=>!e.includes("complete")));
});
