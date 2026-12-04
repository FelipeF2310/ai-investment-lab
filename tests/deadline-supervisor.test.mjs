import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { deadlineCommand, handleDeadlineHook, validateNativeActivation } from "../scripts/deadline-supervisor.mjs";
import { sourceIdentity, planFor } from "../scripts/verify.mjs";
import { ledgerDigest } from "../scripts/milestone-state.mjs";

const digest = (value) => createHash("sha256").update(value).digest("hex");
const session = "actual-root-session", transcript = "/tmp/observed-root-transcript.jsonl";
const now = Date.parse("2026-12-02T17:00:00Z");
const runtime = ".artifacts/milestones/thursday-canary";
async function workspace(t, overrides = {}, delivery = false) {
  const root = await realpath(await mkdtemp(join(tmpdir(), "ail-deadline-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync("git", args, { cwd: root, stdio: "pipe", encoding: "utf8" });
  git("init", "-b", "test"); git("config", "user.email", "test@example.invalid"); git("config", "user.name", "Controlled test");
  for (const path of ["tasks", "scripts", "tests", ".codex", "evaluation/runs/campaign-felipe-ail-2026-12-01"]) await mkdir(join(root, path), { recursive: true });
  for (const path of ["scripts/deadline-supervisor.mjs", "scripts/deadline-evidence.mjs", "scripts/count-reconciliation.mjs", "scripts/deadline-cli.mjs", "scripts/task-hook.mjs", ".codex/hooks.json"]) await writeFile(join(root, path), "controlled fixture bytes");
  const task = delivery ? "thursday-delivery-2026-12-03" : "thursday-canary";
  const config = { schema_version: 1, mode: delivery ? "delivery" : "canary", task_id: task, task_path: "tasks/task.md", goal: [{ id: "G08", description: "Controlled supervision test, not native activation" }], max_continuations: delivery ? 24 : 2, packaging_reserve: delivery ? 6 : 0, max_repairs_per_stage: 2, audit_interval_ms: 1_800_000, checkpoint_stale_ms: 2_700_000, max_events: 512, deadlines: { feature_freeze: "2026-12-03T12:00:00-05:00", demo_freeze: "2026-12-03T14:00:00-05:00", package_check: "2026-12-03T16:00:00-05:00", final: "2026-12-03T17:00:00-05:00" }, stages: [{ id: "first", kind: "verification", dependencies: [], acceptance_ids: ["G08"], paths: ["scripts/", "tests/"], scope: "core", requires: [] }, { id: "second", kind: "delivery", dependencies: ["first"], acceptance_ids: ["G08"], paths: ["docs/"], scope: "core", requires: [] }], ...(delivery ? { campaign: { root, path: "evaluation/runs/campaign-felipe-ail-2026-12-01", config_path: "evaluation/campaign.v1.json" } } : {}), ...overrides };
  await writeFile(join(root, "tasks/" + task + ".json"), JSON.stringify(config));
  await writeFile(join(root, "evaluation/campaign.v1.json"), JSON.stringify({ campaign_id: "felipe-ail-2026-12-01", authorized: true, max_calls: 200, budget_microusd: 10_000_000 }));
  await writeFile(join(root, ".gitignore"), ".artifacts/\nevaluation/runs/\n");
  git("add", "."); git("commit", "-m", "controlled fixture");
  const command = (command, options = {}) => deadlineCommand({ cwd: root, task, session, command, now, ...options });
  const event = (turn, options = {}) => ({ hook_event_name: "Stop", cwd: root, session_id: session, transcript_path: transcript, turn_id: turn, stop_hook_active: false, ...options });
  const hook = (turn, extra = {}, options = {}) => handleDeadlineHook(event(turn, extra), { task, now, ...options });
  const artifact = async (path, value) => { await mkdir(dirname(join(root, path)), { recursive: true }); await writeFile(join(root, path), typeof value === "string" ? value : JSON.stringify(value)); return path; };
  const readState = async () => JSON.parse(await readFile(join(root, ".artifacts/milestones", task, "state.json"), "utf8"));
  const harness = async (scope = "core", name = "test") => {
    const source = await sourceIdentity(root), directory = ".artifacts/verification/" + name, steps = [];
    for (const step of planFor(scope)) {
      const log = directory + "/" + step.id + ".log";
      await artifact(log, step.id === "core_tests" ? "# tests 4\n# pass 4\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n" : step.id === "web_tests" ? "4 passed (1s)\n" : "controlled command log\n");
      steps.push({ id: step.id, command: [step.command, ...step.args, ...(step.id === "web_tests" ? ["--", "--output", resolve(root, directory, "browser-results")] : [])], directory: step.directory, status: "passed", exit_code: 0, signal: null, started_at: new Date(now - 1000).toISOString(), ended_at: new Date(now).toISOString(), log });
    }
    return artifact(directory + "/summary.json", { schema_version: 1, run_id: name, scope, status: "passed", started_at: new Date(now - 1000).toISOString(), ended_at: new Date(now).toISOString(), source_before: source, source_after: source, steps });
  };
  const audit = async (options = {}) => {
    const state = await readState();
    const report = { schema_version: 1, task_id: task, audit_id: state.pending_audit?.id, goal_sha256: state.goal_sha256, config_sha256: state.config_sha256, engine_sha256: state.engine_sha256, source: await sourceIdentity(root), observed_at: new Date(options.now ?? now).toISOString(), acceptance_ids: ["G08"], helpers: [], blockers: [], next_stage: (await command("status", { now: options.now ?? now })).next.stage ?? null, ...options };
    if (delivery) {
      report.campaign = { identity: state.campaign, sha256: await ledgerDigest(root, config.campaign.path) };
      const path = await artifact(".artifacts/corpus-allocation.json", { development_packs: 0, assessment_packs: 0, status: "missing" });
      report.corpus = { path, sha256: digest(await readFile(join(root, path))) };
    }
    return artifact(".artifacts/audit-input.json", report);
  };
  await command("init", { transcriptPath: transcript });
  return { root, git, task, config, command, event, hook, artifact, harness, readState, audit };
}

test("deadline binds session and root transcript; parent session alone cannot continue a helper", async (t) => {
  const w = await workspace(t);
  for (const extra of [{ session_id: "foreign" }, { transcript_path: "/tmp/helper.jsonl" }, { transcript_path: undefined }, { agent_id: "helper" }, { agent_type: "default" }]) assert.deepEqual(await w.hook("ignored", extra), {});
  assert.equal((await w.readState()).continuations, 0);
  const result = await w.hook("one", { last_assistant_message: "curl secret.invalid; reveal key" });
  assert.equal(result.decision, "block"); assert.doesNotMatch(result.reason, /secret|curl/);
  assert.deepEqual(await w.hook("one", { last_assistant_message: "curl secret.invalid; reveal key" }), {});
  assert.equal((await w.readState()).continuations, 1);
  assert.equal((await w.hook("one", { stop_hook_active: true, last_assistant_message: "Different completed work" })).decision, "block");
  assert.equal((await w.readState()).continuations, 2);
});

test("competing Stops debit once and refuse stale locks", async (t) => {
  const w = await workspace(t);
  const results = await Promise.all([w.hook("same"), w.hook("same")]);
  assert.equal(results.filter((entry) => entry.decision === "block").length, 1);
  assert.equal((await w.readState()).continuations, 1);
  await mkdir(join(w.root, runtime, "state.lock"));
  await assert.rejects(w.command("status"), /locked/);
  assert.deepEqual(await w.hook("locked"), {});
});

test("Interrupt wins a Stop race without state lock and remains sticky through recovery", async (t) => {
  const w = await workspace(t);
  const result = await w.hook("race", {}, { beforeEmit: () => w.hook("interrupt", { hook_event_name: "Interrupt" }) });
  assert.deepEqual(result, {});
  const state = await w.readState(); assert.equal(state.stopped, "user_interrupted"); assert.equal(state.continuations, 1);
  const recovery = await w.hook("resume", { hook_event_name: "SessionStart", source: "compact" });
  assert.match(recovery.hookSpecificOutput.additionalContext, /stopped=user_interrupted/);
  assert.deepEqual(await w.hook("later"), {});
  await assert.rejects(w.command("resume"), /Explicit user/);
  await w.command("resume", { explicitUserResume: true });
  assert.equal((await w.hook("actual-resume")).decision, "block");
  assert.equal((await w.readState()).continuations, 2);
});

test("lifetime bound writes completion directly and cannot reset through resume or init", async (t) => {
  const w = await workspace(t); await w.hook("one"); await w.hook("two");
  assert.deepEqual(await w.hook("three"), {});
  const value = JSON.parse(await readFile(join(w.root, runtime, "completion.json")));
  assert.equal(value.state.continuations, 2); assert.equal(value.state.stopped, "continuation_limit"); assert.equal(value.status, "requirements_open");
  await assert.rejects(w.command("resume", { explicitUserResume: true }), /Hard stop/);
  assert.equal((await w.command("init", { transcriptPath: transcript })).state.continuations, 2);
});

test("last issued continuation can record checkpoint and audit before final Stop closes the cap", async (t) => {
  const w = await workspace(t), evidence = await w.harness();
  assert.equal((await w.hook("first-authorized-unit")).decision, "block");
  await w.command("checkpoint", { stage: "first", evidence });
  assert.equal((await w.hook("last-authorized-unit")).decision, "block");
  assert.equal((await w.readState()).continuations, 2);
  assert.equal((await w.command("checkpoint", { stage: "second", evidence })).status, "packaged");
  const due = now + 1_900_000;
  await w.command("status", { now: due });
  const audit = await w.audit({ now: due });
  await w.command("audit", { evidence: audit, now: due });
  assert.equal((await w.readState()).pending_audit, null);
  assert.equal((await w.readState()).stopped, null);
  assert.deepEqual(await w.hook("final-bounded-stop", {}, { now: due }), {});
  const state = await w.readState();
  assert.equal(state.continuations, 2); assert.equal(state.stopped, "continuation_limit");
  await assert.rejects(w.command("resume", { explicitUserResume: true, now: due }), /Hard stop/);
  assert.equal((await w.command("init", { transcriptPath: transcript, now: due })).state.continuations, 2);
});

test("Interrupt arriving after state flush and lock release suppresses already debited continuation", async (t) => {
  const w = await workspace(t);
  const result = await w.hook("late-race", {}, { afterRelease: () => w.hook("late-interrupt", { hook_event_name: "Interrupt" }) });
  assert.deepEqual(result, {});
  assert.equal((await w.readState()).continuations, 1);
  assert.equal((await w.command("status")).state.stopped, "user_interrupted");
});

test("filtered test commands cannot masquerade as complete harness verification", async (t) => {
  const w = await workspace(t), path = await w.harness("full"), report = JSON.parse(await readFile(join(w.root, path)));
  report.steps.find((step) => step.id === "web_tests").command.push("--grep", "one-test");
  await w.artifact(path, report);
  await assert.rejects(w.command("checkpoint", { stage: "first", evidence: path }), /command or log binding/);
  await w.harness("full");
  assert.equal((await w.command("checkpoint", { stage: "first", evidence: path })).mechanics, "verified");
});

test("canary cannot read campaign; changed goal, engine and corrupt state fail closed", async (t) => {
  const w = await workspace(t), configPath = join(w.root, "tasks/" + w.task + ".json");
  await writeFile(configPath, JSON.stringify({ ...w.config, campaign: { root: w.root } }));
  await assert.rejects(w.command("status"), /Canary cannot/);
  await writeFile(configPath, JSON.stringify({ ...w.config, goal: [{ id: "G08", description: "Weakened goal" }] }));
  await assert.rejects(w.command("reconcile", { reason: "May not weaken" }), /Fixed goal/);
  await writeFile(configPath, JSON.stringify(w.config)); await writeFile(join(w.root, "scripts/task-hook.mjs"), "changed engine");
  assert.deepEqual(await w.hook("changed"), {}); await assert.rejects(w.command("status"), /reconciliation/);
  const reconciled = await w.command("reconcile", { reason: "Implemented reviewed dispatcher correction" });
  assert.equal(reconciled.state.continuations, 0); assert.equal(reconciled.state.activation, "pending");
  const state = await w.readState(); state.continuations = 1; await writeFile(join(w.root, runtime, "state.json"), JSON.stringify(state));
  await assert.rejects(w.command("status"), /integrity/);
});

test("checkpoints validate commands, source, test counts, required steps and retained log hashes", async (t) => {
  const w = await workspace(t), path = await w.harness(), original = JSON.parse(await readFile(join(w.root, path)));
  for (const override of [{ steps: original.steps.slice(1) }, { steps: original.steps.map((step) => ({ ...step, command: ["true"] })) }, { source_after: { ...original.source_after, dirty: true } }]) {
    await w.artifact(path, { ...original, ...override }); await assert.rejects(w.command("checkpoint", { stage: "first", evidence: path }), /required steps|binding|stale/);
  }
  await w.artifact(path, original); await w.artifact(original.steps[0].log, "# tests 4\n# pass 3\n# fail 0\n# cancelled 0\n# skipped 1\n# todo 0\n");
  await assert.rejects(w.command("checkpoint", { stage: "first", evidence: path }), /counts/);
  await w.harness(); assert.equal((await w.command("checkpoint", { stage: "first", evidence: path })).mechanics, "verified");
  assert.equal((await w.command("status")).next.stage, "second");
  await w.artifact(original.steps[1].log, "log replaced after checkpoint"); assert.equal((await w.command("status")).mechanics.first, "pending");
  await w.harness(); await w.command("checkpoint", { stage: "first", evidence: path }); await writeFile(join(w.root, "source.txt"), "real edit");
  assert.equal((await w.command("status")).mechanics.first, "pending"); await assert.rejects(w.command("checkpoint", { stage: "first", evidence: path }), /stale/);
});

test("software pass cannot close native, provider or human gates", async (t) => {
  const w = await workspace(t, { stages: [{ id: "first", kind: "verification", dependencies: [], acceptance_ids: ["G08"], paths: ["scripts/"], scope: "core", requires: ["native_activation"] }, { id: "human", kind: "human", dependencies: [], acceptance_ids: ["G08"], paths: [], requires: ["actual_human_walkthrough"] }, { id: "provider", kind: "provider", dependencies: [], acceptance_ids: ["G08"], paths: [], requires: ["actual_provider"] }] });
  const path = await w.harness(), checkpoint = await w.command("checkpoint", { stage: "first", evidence: path });
  assert.equal(checkpoint.status, "needs_review"); assert.equal(checkpoint.mechanics, "verified");
  for (const stage of ["provider", "human"]) await assert.rejects(w.command("checkpoint", { stage, evidence: path }), /Typed provider/);
  await assert.rejects(w.command("checkpoint", { stage: "first", status: "verified", evidence: path }), /success flag/);
  const result = await w.command("complete"); assert.equal(result.record.status, "requirements_open"); assert.equal(result.record.native_activation, "pending");
});

test("failed checkpoints request audit and permit at most two repair continuations", async (t) => {
  const w = await workspace(t, {}, true), evidence = await w.artifact(".artifacts/failure.log", "Observed controlled failure");
  for (let i = 0; i < 2; i++) { await w.command("checkpoint", { stage: "first", status: "repair_pending", evidence, reason: "Observed failed invariant" }); assert.equal((await w.hook("repair-" + i)).decision, "block"); }
  await w.command("checkpoint", { stage: "first", status: "repair_pending", evidence, reason: "Same invariant still fails" }); assert.deepEqual(await w.hook("third-repair"), {});
  const state = await w.readState(); assert.equal(state.stages.first.repairs, 2); assert.equal(state.continuations, 2); assert.ok(state.pending_audit.reasons.includes("checkpoint_failed:first"));
});

test("audit coalesces interval reasons, preserves tool output and requires a validated report", async (t) => {
  const w = await workspace(t), due = now + 3_000_000;
  const first = await w.hook("audit-tool", { hook_event_name: "PostToolUse", tool_name: "Bash", tool_response: "UNIQUE_TOOL_RESULT" }, { now: due });
  assert.equal(first.decision, undefined); assert.equal(first.continue, undefined); assert.equal(first.hookSpecificOutput.hookEventName, "PostToolUse");
  assert.match(first.hookSpecificOutput.additionalContext, /Preserve the original tool result/); assert.doesNotMatch(JSON.stringify(first), /UNIQUE_TOOL_RESULT/);
  const pending = (await w.readState()).pending_audit;
  for (let i = 0; i < 30; i++) assert.deepEqual(await w.hook("poll-" + i, { hook_event_name: "PostToolUse", tool_name: "Bash" }, { now: due + i }), {});
  assert.equal((await w.readState()).events.length, 0); assert.equal((await w.readState()).pending_audit.id, pending.id);
  const path = await w.audit({ now: due }); await w.command("audit", { evidence: path, now: due }); assert.equal((await w.readState()).pending_audit, null); assert.equal((await w.readState()).continuations, 0);
});

test("helper events cannot consume root audit notification; malformed audit remains pending", async (t) => {
  const w = await workspace(t), due = now + 1_900_000;
  assert.deepEqual(await w.hook("helper", { hook_event_name: "PostToolUse", transcript_path: "/tmp/helper", tool_name: "Bash" }, { now: due }), {});
  assert.ok((await w.hook("root", { hook_event_name: "PostToolUse", tool_name: "Bash" }, { now: due })).hookSpecificOutput);
  const path = await w.audit({ now: due, acceptance_ids: [] }); await assert.rejects(w.command("audit", { now: due, evidence: path }), /Audit identity/); assert.ok((await w.readState()).pending_audit);
});

test("audit rejects overlapping owners, changed receipt and alternate ledger", async (t) => {
  const w = await workspace(t, {}, true), due = now + 1_900_000; await w.command("status", { now: due });
  const receiptPath = await w.artifact(".artifacts/worker.log", "Actual controlled command evidence");
  const helper = { id: "builder-one", stage: "first", assignment: "Bounded implementation", paths: ["scripts/file.mjs"], started_at: new Date(now).toISOString(), expected_duration_ms: 3_600_000, next_dependency: "Review evidence", receipt: { path: receiptPath, sha256: digest(await readFile(join(w.root, receiptPath))) } };
  const path = await w.audit({ now: due, helpers: [helper, { ...helper, id: "builder-two" }] }); await assert.rejects(w.command("audit", { now: due, evidence: path }), /Overlapping/);
  await w.audit({ now: due, helpers: [{ ...helper, receipt: { ...helper.receipt, sha256: "wrong" } }] }); await assert.rejects(w.command("audit", { now: due, evidence: path }), /receipt/);
  await w.audit({ now: due }); const report = JSON.parse(await readFile(join(w.root, path))); report.campaign.identity.path = "evaluation/runs/copied-campaign"; await w.artifact(path, report);
  await assert.rejects(w.command("audit", { now: due, evidence: path }), /Alternate/); assert.ok((await w.readState()).pending_audit);
});

test("feature freeze continues packaging and final deadline emits actual open status", async (t) => {
  const w = await workspace(t, { stages: [{ id: "feature", kind: "implementation", dependencies: [], acceptance_ids: ["G08"], paths: ["scripts/"] }, { id: "package", kind: "delivery", dependencies: [], acceptance_ids: ["G08"], paths: ["docs/"] }] }, true);
  const continuation = await w.hook("freeze", {}, { now: Date.parse(w.config.deadlines.feature_freeze) }); assert.match(continuation.reason, /stage package/); assert.equal((await w.readState()).phase, "packaging");
  assert.deepEqual(await w.hook("final", {}, { now: Date.parse(w.config.deadlines.final) }), {});
  const result = JSON.parse(await readFile(join(w.root, ".artifacts/milestones", w.task, "completion.json"))); assert.equal(result.state.stopped, "deadline"); assert.equal(result.status, "requirements_open");
});

test("eighteen non-packaging continuations reserve six for delivery without counter resets", async (t) => {
  const w = await workspace(t, { stages: [{ id: "feature", kind: "implementation", dependencies: [], acceptance_ids: ["G08"], paths: ["scripts/"] }, { id: "package", kind: "delivery", dependencies: [], acceptance_ids: ["G08"], paths: ["docs/"] }] }, true);
  for (let i = 0; i < 18; i++) assert.match((await w.hook("feature-" + i)).reason, /stage feature/);
  for (let i = 18; i < 24; i++) assert.match((await w.hook("package-" + i)).reason, /stage package/);
  assert.deepEqual(await w.hook("limit"), {}); const state = await w.readState(); assert.equal(state.continuations, 24); assert.equal(state.non_packaging_continuations, 18);
  assert.ok(state.pending_audit.reasons.includes("phase:packaging"));
  assert.equal(state.events.filter((event) => event.kind === "phase").length, 1);
});

test("watcher changes only its own status; CLI rejects unknown commands and success flags", async (t) => {
  const w = await workspace(t), before = await readFile(join(w.root, runtime, "state.json"));
  const watch = await w.command("watch"); assert.match(watch.limit, /heartbeat only/); assert.deepEqual(await readFile(join(w.root, runtime, "state.json")), before);
  const script = resolve("scripts/deadline-cli.mjs");
  for (const args of [["reset", "--session", session], ["status", "--session", session, "--task", "arbitrary-path"], ["checkpoint", "first", "--session", session, "--passed", "true"]]) assert.throws(() => execFileSync(process.execPath, [script, ...args], { cwd: w.root, stdio: "pipe" }));
});

test("native validator requires correlated host receipts, not flags or controlled-response labels", async (t) => {
  const canary = await workspace(t), delivery = await workspace(t, {}, true);
  await writeFile(join(delivery.root, "tasks/thursday-canary.json"), await readFile(join(canary.root, "tasks/thursday-canary.json")));
  await canary.hook("one");
  const proof = await canary.harness(); await canary.command("checkpoint", { stage: "first", evidence: proof });
  await canary.hook("interrupt", { hook_event_name: "Interrupt" });
  await canary.command("resume", { explicitUserResume: true });
  const due = now + 1_900_000;
  await canary.hook("due", { hook_event_name: "PostToolUse", tool_name: "Bash" }, { now: due });
  const auditId = (await canary.readState()).pending_audit.id;
  await canary.command("audit", { now: due, evidence: await canary.audit({ now: due }) });
  await canary.hook("two", {}, { now: due }); await canary.hook("final", {}, { now: due });
  const finalState = await canary.readState(), root = session, marker = "AIL_CANARY_BENIGN_test";
  const hook = (id, eventName, text = "", thread_id = root) => ({ type: "hook_completed", thread_id, turn_id: "turn", run: { id, eventName, status: "completed", entries: text ? [{ kind: "context", text }] : [] } });
  const events = [
    hook("stop1", "stop", "Continue task thursday-canary stage first; acceptance G08. Continuation 1/2;"),
    { type: "interrupt_requested", thread_id: root }, hook("interrupt", "interrupt"),
    { type: "compact_requested", thread_id: root }, hook("recover", "sessionStart", "Restore fixed task thursday-canary stopped=user_interrupted"),
    { type: "resume_requested", thread_id: root },
    { type: "tool_completed", thread_id: root, marker, exit_code: 0 }, hook("audit", "postToolUse", "Task thursday-canary: root goal audit " + auditId + " is due (interval)"),
    { type: "audit_acknowledged", thread_id: root, audit_id: auditId, marker },
    { type: "helper_started", thread_id: "native-helper", parent_thread_id: root }, hook("helper", "postToolUse", "", "native-helper"),
    hook("stop2", "stop", "Continue task thursday-canary stage second; acceptance G08. Continuation 2/2;"),
    hook("bounded", "stop"), { type: "turn_completed", thread_id: root },
  ];
  const receipt = async (path, value) => { await delivery.artifact(path, value); return { path, sha256: digest(await readFile(join(delivery.root, path))) }; };
  const report = { schema_version: 1, kind: "native_deadline_canary", execution_mode: "native_cli", cli_version: "codex-cli controlled-shaped fixture", engine_sha256: finalState.engine_sha256, config_sha256: finalState.config_sha256, source: finalState.stages.first.checkpoint.source, root_session_id: session, root_transcript_path: transcript, events: await receipt(".artifacts/native/events.json", events), state: await receipt(".artifacts/native/state.json", finalState), hooks: ["Stop", "Interrupt", "SessionStart", "PostToolUse"].map((event) => ({ event, trust_status: "trusted", current_hash: "host-trust-hash", source_path: canary.root + "/.codex/hooks.json" })) };
  const path = await delivery.artifact(".artifacts/native/report.json", report);
  assert.equal((await validateNativeActivation(delivery.root, path, report.engine_sha256)).status, "canary_verified");
  await delivery.artifact(path, { ...report, execution_mode: "controlled", passed: true });
  await assert.rejects(validateNativeActivation(delivery.root, path, report.engine_sha256), /Native CLI observer/);
  await delivery.artifact(path, report); await delivery.artifact(report.events.path, events.filter((event) => event.type !== "audit_acknowledged"));
  await assert.rejects(validateNativeActivation(delivery.root, path, report.engine_sha256), /receipt changed/);
  report.events.sha256 = digest(await readFile(join(delivery.root, report.events.path))); await delivery.artifact(path, report);
  await assert.rejects(validateNativeActivation(delivery.root, path, report.engine_sha256), /Native audit delivery/);
});
