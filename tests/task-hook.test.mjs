import test from "node:test";
import assert from "node:assert/strict";
import { dispatchHook, validSelection } from "../scripts/task-hook.mjs";

const repositoryRoot = "/repo";
const selection = { schema_version: 1, task_id: "thursday-delivery-2026-12-03", repository_root: repositoryRoot, session_id: "root-session" };
const input = { hook_event_name: "Stop", session_id: "root-session", cwd: repositoryRoot };
const cwdResolver = async (cwd) => cwd;

test("dispatcher requires explicit exact allowlist selection; never defaults to legacy", async () => {
  let calls = 0;
  const handler = async () => { calls++; return { decision: "block" }; };
  for (const value of [null, {}, { ...selection, task_id: "../../evil.mjs" }, { ...selection, repository_root: "/other" }, { ...selection, module: "evil" }]) {
    assert.deepEqual(await dispatchHook(input, { repositoryRoot, cwdResolver, selectionReader: async () => value, handler, diagnostic() {} }), {});
  }
  assert.deepEqual(await dispatchHook(input, { repositoryRoot, cwdResolver, selectionReader: async () => { throw new Error("missing"); }, handler, diagnostic() {} }), {});
  assert.equal(calls, 0);
});

test("dispatcher invokes exactly one selected handler and ignores foreign sessions", async () => {
  const calls = [];
  const options = { repositoryRoot, cwdResolver, selectionReader: async () => selection, handler: async (task, event) => { calls.push([task, event.hook_event_name]); return {}; } };
  await dispatchHook({ ...input, session_id: "foreign" }, options);
  await dispatchHook({ ...input, cwd: "/other-worktree" }, options);
  await dispatchHook(input, options);
  assert.deepEqual(calls, [[selection.task_id, "Stop"]]);
  assert.equal(validSelection({ ...selection, task_id: "sol-cli-continuation" }, repositoryRoot), true);
});

test("dispatch failure emits fixed safe diagnostic and cannot continue", async () => {
  const diagnostics = [];
  assert.deepEqual(await dispatchHook(input, { repositoryRoot, cwdResolver, selectionReader: async () => selection, handler: async () => { throw new Error("secret input must not be emitted"); }, diagnostic: (code) => diagnostics.push(code) }), {});
  assert.deepEqual(diagnostics, ["selection_or_handler_unavailable"]);
});
