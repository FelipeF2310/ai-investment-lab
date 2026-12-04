import { test, expect } from "@playwright/test";
import { createHash } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  symlink,
  writeFile,
} from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { mock } from "node:test";
import {
  CampaignLedger,
  type CampaignConfig,
} from "../evaluation/campaign-ledger";
import { runLiveBatch } from "../evaluation/live-runner";
import { loadLiveConfig } from "../lib/server/live-config";
import { unknownUsage } from "../lib/server/live-provider";
import { providerDiagnostic } from "../lib/server/provider-diagnostics";

// These are controlled local ledger fixtures. No credentials, actual provider
// captures, canonical campaign, network transport, or browser server is used.
const artifactRoot = fileURLToPath(
  new URL("../../.artifacts/count-recovery/test-worker", import.meta.url),
);
const campaign = (changes: Partial<CampaignConfig> = {}): CampaignConfig => ({
  campaign_id: "controlled-count-reconciliation",
  authorized: true,
  model: "gpt-6.2-sol",
  service_tier: "default",
  reasoning_effort: "medium",
  max_calls: 200,
  budget_microusd: 10_000_000,
  max_input_tokens: 20_000,
  max_output_tokens: 4000,
  max_calls_per_review: 2,
  timeout_ms: 80,
  pricing: {
    version: "controlled-reconciliation-pricing",
    input_usd_per_million: 2,
    output_usd_per_million: 10,
    verified_at: "2026-12-02T00:00:00Z",
    source_url: "https://developers.openai.com/api/docs/models/gpt-6.2-sol",
  },
  token_accounting: { method: "provider_input_tokens", verified: true },
  ...changes,
});
const owners: CampaignLedger[] = [];
test.beforeEach(() => {
  // Durable writes and CI scheduling are real; only the test's deadline clock
  // advances explicitly. They must not expire an 80ms policy fixture by chance.
  mock.timers.enable({
    apis: ["Date", "setTimeout"],
    now: new Date("2026-12-03T12:00:00.000Z"),
  });
});
const temporary = async () => {
  await mkdir(artifactRoot, { recursive: true });
  return mkdtemp(resolve(artifactRoot, "controlled-"));
};
async function acquire(config = campaign(), directory?: string) {
  const ledger = await CampaignLedger.acquire(
    directory ?? (await temporary()),
    config,
  );
  owners.push(ledger);
  return ledger;
}
test.afterEach(async () => {
  try {
    const closed = await Promise.allSettled(
      owners.splice(0).map((ledger) => ledger.close()),
    );
    for (const result of closed)
      if (result.status === "rejected") throw result.reason;
  } finally {
    mock.timers.reset();
  }
});
const waitForDeadline = async (
  ledger: CampaignLedger,
  reservation: { created_at: string },
) => {
  const remaining =
    Date.parse(reservation.created_at) + ledger.config.timeout_ms - Date.now();
  if (remaining >= 0) mock.timers.tick(remaining + 1);
};
async function failedCount(ledger: CampaignLedger, trial = "abandoned-trial") {
  const reservation = await ledger.reserveCount(trial, 1, {});
  await ledger.observeCount(reservation, null);
  await waitForDeadline(ledger, reservation);
  return reservation;
}
async function successfulCount(
  ledger: CampaignLedger,
  trial = "fresh-trial",
  tokens = 100,
) {
  const reservation = await ledger.reserveCount(trial, 1, {});
  await ledger.observeCount(reservation, {
    payload_digest: reservation.payload_digest,
    input_tokens: tokens,
    counted_at: new Date().toISOString(),
    request_id: null,
  });
  return reservation;
}
async function snapshot(directory: string, prefix = "") {
  const files: Record<string, string> = {};
  for (const entry of await readdir(resolve(directory, prefix), {
    withFileTypes: true,
  })) {
    const name = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.name === "owner.lock") continue;
    if (entry.isDirectory())
      Object.assign(files, await snapshot(directory, name));
    else
      files[name] = createHash("sha256")
        .update(await readFile(resolve(directory, name)))
        .digest("hex");
  }
  return files;
}
const receiptPath = (ledger: CampaignLedger, dispatch = "call-001") =>
  resolve(ledger.directory, "reconciliations", `${dispatch}.json`);

test("shared count timeout generates nothing; explicit abandonment preserves evidence and requires a fresh count", async () => {
  const config = campaign();
  const directory = await temporary();
  let generationCalls = 0;
  let countCalls = 0;
  let countSignal: AbortSignal | undefined;
  let reportCountStarted!: () => void;
  const countStarted = new Promise<void>((resolve) => {
    reportCountStarted = resolve;
  });
  const running = runLiveBatch({
    campaign: config,
    config: {
      ...loadLiveConfig({ NODE_ENV: "test" }),
      enabled: true,
      apiKey: "CONTROLLED-NOT-A-CREDENTIAL",
      model: config.model,
      timeoutMs: config.timeout_ms,
      serviceTier: "default",
      reasoningEffort: "medium",
    },
    directory,
    kind: "smoke",
    source: async () => ({
      head: "a".repeat(40),
      dirty: false,
      patch_sha256: "b".repeat(64),
    }),
    controlledCounter: async (_prepared, signal) => {
      countCalls++;
      countSignal = signal;
      reportCountStarted();
      return new Promise(() => {});
    },
    controlledProvider: async () => {
      generationCalls++;
      throw new Error("Generation must not follow an expired count.");
    },
  });
  await Promise.race([
    countStarted,
    running.then(() => {
      throw new Error("The batch ended before its controlled counter started.");
    }),
  ]);
  mock.timers.tick(config.timeout_ms - 1);
  expect(countCalls).toBe(1);
  expect(generationCalls).toBe(0);
  expect(countSignal?.aborted).toBe(false);
  mock.timers.tick(1);
  expect(countSignal?.aborted).toBe(true);
  const result = await running;
  expect(countCalls).toBe(1);
  expect(generationCalls).toBe(0);
  expect(result.summary.stopped).toBe("timeout");
  const ledger = await acquire(config, directory);
  const before = await snapshot(directory);
  expect(
    Object.keys(before).some((name) => name.endsWith(".claimed.json")),
  ).toBe(true);
  const original = (await ledger.summary()).reservations[0];
  expect((await ledger.summary()).unresolved_dispatch_ids).toEqual([
    original.dispatch_id,
  ]);
  await expect(ledger.reserveCount("fresh-trial", 1, {})).rejects.toThrow();
  const plan = await ledger.planCountReconciliation(original.dispatch_id);
  expect(plan.policy.provider_outcome).toBe("unknown");
  expect(plan.policy.usable_count).toBe(false);
  expect(await snapshot(directory)).toEqual(before);
  await expect(ledger.reserveCount("fresh-trial", 1, {})).rejects.toThrow();
  await ledger.reconcileCount(original.dispatch_id);
  const after = await ledger.summary();
  expect(after.total_provider_requests).toBe(1);
  expect(after.generation_requests).toBe(0);
  expect(after.unknown_count_outcome_ids).toEqual([original.dispatch_id]);
  expect(after.reconciled_count_dispatch_ids).toEqual([original.dispatch_id]);
  expect(after.abandoned_trial_ids).toEqual([original.trial_id]);
  expect(after.unresolved_dispatch_ids).toEqual([]);
  expect(after.observations[0].count).toBeNull();
  expect(after.committed_microusd).toBe(0);
  const saved = await snapshot(directory);
  for (const [name, hash] of Object.entries(before))
    expect(saved[name]).toBe(hash);
  expect(Object.keys(saved).filter((name) => !(name in before))).toEqual([
    `reconciliations/${original.dispatch_id}.json`,
  ]);
  for (const attempt of [1, 2])
    await expect(
      ledger.reserveCount(original.trial_id, attempt, {}),
    ).rejects.toThrow(/abandoned/i);
  await expect(
    ledger.reserve("fresh-trial", 1, {}, original.dispatch_id),
  ).rejects.toThrow(/fresh successful provider count/i);
  const fresh = await successfulCount(ledger);
  const generation = await ledger.reserve(
    "fresh-trial",
    1,
    {},
    fresh.dispatch_id,
  );
  expect(fresh.dispatch_id).toBe("call-002");
  expect(generation.dispatch_id).toBe("call-003");
  expect((await ledger.summary()).total_provider_requests).toBe(3);
});

test("pending counts and unknown generation outcomes cannot use free-count abandonment", async () => {
  const pending = await acquire();
  const count = await pending.reserveCount("pending", 1, {});
  await waitForDeadline(pending, count);
  await expect(
    pending.planCountReconciliation(count.dispatch_id),
  ).rejects.toThrow();
  await expect(pending.reconcileCount(count.dispatch_id)).rejects.toThrow();
  expect((await pending.summary()).unresolved_dispatch_ids).toEqual([
    count.dispatch_id,
  ]);

  const paid = await acquire();
  const counted = await successfulCount(paid);
  const generation = await paid.reserve(
    "fresh-trial",
    1,
    {},
    counted.dispatch_id,
  );
  await paid.observe(generation, {
    outcome: "failed",
    usage: unknownUsage(),
    error_code: "provider_error",
    output: null,
  });
  await waitForDeadline(paid, counted);
  await expect(paid.reconcileCount(generation.dispatch_id)).rejects.toThrow();
  await expect(paid.reconcileCount(counted.dispatch_id)).rejects.toThrow();
  await expect(paid.reserveCount("later", 1, {})).rejects.toThrow(
    /reconciliation/i,
  );
  expect((await paid.summary()).unknown_usage_reservation_microusd).toBe(40200);
});

test("completed counts and explicit HTTP failures are not unknown-count candidates", async () => {
  const completed = await acquire();
  const count = await successfulCount(completed);
  await waitForDeadline(completed, count);
  await expect(completed.reconcileCount(count.dispatch_id)).rejects.toThrow();
  const failed = await acquire();
  const httpCount = await failed.reserveCount("http-failed", 1, {});
  await failed.observeCount(
    httpCount,
    null,
    providerDiagnostic("rate_limit", new Response(null, { status: 429 })),
  );
  await waitForDeadline(failed, httpCount);
  await expect(failed.reconcileCount(httpCount.dispatch_id)).rejects.toThrow();
  expect((await failed.summary()).unknown_count_outcome_ids).toEqual([]);
  expect((await failed.summary()).reconciled_count_dispatch_ids).toEqual([]);
});

test("the full trial deadline must elapse and read-only planning never activates recovery", async () => {
  const ledger = await acquire(campaign({ timeout_ms: 1000 }));
  const count = await ledger.reserveCount("still-running", 1, {});
  await ledger.observeCount(count, null);
  const before = await snapshot(ledger.directory);
  await expect(ledger.reconcileCount(count.dispatch_id)).rejects.toThrow(
    /deadline/i,
  );
  expect(await snapshot(ledger.directory)).toEqual(before);
  await waitForDeadline(ledger, count);
  await ledger.planCountReconciliation(count.dispatch_id);
  expect(await snapshot(ledger.directory)).toEqual(before);
  await expect(ledger.reserveCount("other", 1, {})).rejects.toThrow();
  await ledger.close();
  await expect(ledger.reconcileCount(count.dispatch_id)).rejects.toThrow(
    /ownership/i,
  );
});

test("concurrent or duplicate reconciliation appends at most one immutable receipt", async () => {
  const ledger = await acquire();
  const count = await failedCount(ledger);
  const results = await Promise.allSettled([
    ledger.reconcileCount(count.dispatch_id),
    ledger.reconcileCount(count.dispatch_id),
  ]);
  expect(
    results.filter((result) => result.status === "fulfilled"),
  ).toHaveLength(1);
  expect(results.filter((result) => result.status === "rejected")).toHaveLength(
    1,
  );
  const bytes = await readFile(receiptPath(ledger));
  await expect(ledger.reconcileCount(count.dispatch_id)).rejects.toThrow();
  expect(await readFile(receiptPath(ledger))).toEqual(bytes);
  expect(await readdir(resolve(ledger.directory, "reconciliations"))).toEqual([
    "call-001.json",
  ]);
  expect((await ledger.summary()).total_provider_requests).toBe(1);
});

test("receipt tampering cannot manufacture a known outcome, recovered slot, or usable count", async () => {
  for (const mutate of [
    (receipt: any) => {
      receipt.policy.provider_outcome = "completed";
    },
    (receipt: any) => {
      receipt.policy.usable_count = true;
    },
    (receipt: any) => {
      receipt.policy.retained_request_slots = 0;
    },
    (receipt: any) => {
      receipt.reservation_sha256 = "f".repeat(64);
    },
    (receipt: any) => {
      receipt.extra_authority = true;
    },
  ]) {
    const ledger = await acquire();
    const count = await failedCount(ledger);
    await ledger.reconcileCount(count.dispatch_id);
    const receipt = JSON.parse(await readFile(receiptPath(ledger), "utf8"));
    mutate(receipt);
    await writeFile(receiptPath(ledger), JSON.stringify(receipt));
    await expect(ledger.summary()).rejects.toThrow();
    await expect(ledger.reserveCount("tampered", 1, {})).rejects.toThrow();
  }
});

test("changed original bytes or campaign configuration invalidate a saved receipt", async () => {
  for (const filename of [
    "dispatches/call-001.reservation.json",
    "dispatches/call-001.observation.json",
    "campaign.json",
  ]) {
    const ledger = await acquire();
    const count = await failedCount(ledger);
    await ledger.reconcileCount(count.dispatch_id);
    const path = resolve(ledger.directory, filename);
    if (filename === "campaign.json") {
      const changed = JSON.parse(await readFile(path, "utf8"));
      changed.campaign_id = "different-controlled-campaign";
      await writeFile(path, JSON.stringify(changed));
    } else {
      // Semantically identical JSON must still fail the immutable byte binding.
      await writeFile(path, `${await readFile(path, "utf8")}\n`);
    }
    await expect(ledger.summary()).rejects.toThrow();
    await expect(
      ledger.reserveCount("stale-originals", 1, {}),
    ).rejects.toThrow();
  }
});

test("symlinked receipt, receipt directory, or original evidence fail closed", async () => {
  for (const relative of [
    "reconciliations/call-001.json",
    "reconciliations",
    "dispatches/call-001.observation.json",
  ]) {
    const ledger = await acquire();
    const count = await failedCount(ledger);
    await ledger.reconcileCount(count.dispatch_id);
    const path = resolve(ledger.directory, relative);
    const destination = resolve(await temporary(), "moved-controlled-evidence");
    await rename(path, destination);
    await symlink(destination, path);
    await expect(ledger.summary()).rejects.toThrow(/symlink|directory/i);
    await expect(ledger.reserveCount("symlinked", 1, {})).rejects.toThrow();
  }
});

test("foreign receipts cannot reconcile a different campaign or dispatch", async () => {
  const first = await acquire();
  const count = await failedCount(first);
  await first.reconcileCount(count.dispatch_id);
  const foreign = await readFile(receiptPath(first));
  for (const config of [
    campaign(),
    campaign({ campaign_id: "other-campaign" }),
  ]) {
    const second = await acquire(config);
    await failedCount(second, "different-trial");
    await mkdir(resolve(second.directory, "reconciliations"));
    await writeFile(receiptPath(second), foreign);
    await expect(second.summary()).rejects.toThrow();
    await expect(
      second.reserveCount("foreign-receipt", 1, {}),
    ).rejects.toThrow();
  }
});

test("abandonment preserves cumulative request, spend, and input ceilings", async () => {
  const capped = await acquire(campaign({ max_calls: 2 }));
  const old = await failedCount(capped);
  await capped.reconcileCount(old.dispatch_id);
  const fresh = await successfulCount(capped);
  await expect(
    capped.reserve("fresh-trial", 1, {}, fresh.dispatch_id),
  ).rejects.toThrow(/ceiling/i);
  expect((await capped.summary()).total_provider_requests).toBe(2);
  expect((await capped.summary()).reconciled_count_dispatch_ids).toEqual([
    old.dispatch_id,
  ]);

  const cost = await acquire(campaign({ budget_microusd: 40199 }));
  const oldCost = await failedCount(cost);
  await cost.reconcileCount(oldCost.dispatch_id);
  const counted = await successfulCount(cost);
  await expect(
    cost.reserve("fresh-trial", 1, {}, counted.dispatch_id),
  ).rejects.toThrow(/ceiling/i);
  expect((await cost.summary()).generation_requests).toBe(0);

  const tokens = await acquire(campaign({ max_input_tokens: 99 }));
  const oldTokens = await failedCount(tokens);
  await tokens.reconcileCount(oldTokens.dispatch_id);
  const excess = await successfulCount(tokens);
  await expect(
    tokens.reserve("fresh-trial", 1, {}, excess.dispatch_id),
  ).rejects.toThrow(/token ceiling/i);
  expect((await tokens.summary()).total_provider_requests).toBe(2);
});

test("closed count and generation writers cannot bypass a new owner; active writes retain ownership", async () => {
  const config = campaign({ timeout_ms: 1000 });
  const first = await acquire(config);
  const count = await first.reserveCount("ownership-trial", 1, {});
  await first.close();
  const second = await acquire(config, first.directory);
  const beforeCount = await snapshot(first.directory);
  await expect(first.observeCount(count, null)).rejects.toThrow(/ownership/i);
  expect(await snapshot(first.directory)).toEqual(beforeCount);
  await second.observeCount(count, {
    payload_digest: count.payload_digest,
    input_tokens: 100,
    counted_at: new Date().toISOString(),
    request_id: null,
  });
  const generation = await second.reserve(
    "ownership-trial",
    1,
    {},
    count.dispatch_id,
  );
  await second.close();
  const third = await acquire(config, first.directory);
  const beforeGeneration = await snapshot(first.directory);
  const observation = {
    outcome: "completed" as const,
    usage: { input_tokens: 100, output_tokens: 10, total_tokens: 110 },
    error_code: null,
    output: null,
  };
  await expect(second.observe(generation, observation)).rejects.toThrow(
    /ownership/i,
  );
  expect(await snapshot(first.directory)).toEqual(beforeGeneration);
  const writing = third.observe(generation, observation);
  await expect(third.close()).rejects.toThrow(/during a ledger write/i);
  await writing;
  expect((await third.summary()).unresolved_dispatch_ids).toEqual([]);
  expect((await third.summary()).observed_estimate_microusd).toBe(300);
});
