import { test, expect } from "@playwright/test";
import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { tmpdir } from "node:os";
import { mock } from "node:test";
import {
  CampaignLedger,
  type CampaignConfig,
} from "../evaluation/campaign-ledger";
import {
  loadDevelopmentInput,
  DEVELOPMENT_IDS,
} from "../evaluation/development-loader";
import type { PreparedRequest } from "../lib/server/provider-readiness";
import { runLiveBatch, capturedStageGate } from "../evaluation/live-runner";
import { loadLiveConfig } from "../lib/server/live-config";
import { loadApprovedPacket } from "../lib/server/approved-packet";
import {
  providerPayload,
  ProviderFault,
  unknownUsage,
  type ReviewProvider,
} from "../lib/server/live-provider";
const campaign = (): CampaignConfig => ({
  campaign_id: "controlled-campaign-test",
  authorized: true,
  model: "gpt-6.2-sol",
  service_tier: "default",
  reasoning_effort: "medium",
  max_calls: 200,
  budget_microusd: 10_000_000,
  max_input_tokens: 20_000,
  max_output_tokens: 4000,
  max_calls_per_review: 2,
  timeout_ms: 30_000,
  pricing: {
    version: "controlled-pricing",
    input_usd_per_million: 2,
    output_usd_per_million: 10,
    verified_at: "2026-12-02T00:00:00Z",
    source_url: "https://developers.openai.com/api/docs/models/gpt-6.2-sol",
  },
  token_accounting: {
    method: "provider_input_tokens",
    verified: true,
  },
});
const source = {
  head: "a".repeat(40),
  dirty: false,
  patch_sha256: "b".repeat(64),
};
const config = () => ({
  ...loadLiveConfig({ NODE_ENV: "test" }),
  enabled: true,
  model: campaign().model,
  apiKey: "SECRET-NEVER-CAPTURE",
  instructions: "Controlled test instructions.",
  correctionInstructions: "Controlled correction.",
  serviceTier: "default" as const,
  reasoningEffort: "medium" as const,
});
const temporary = () => mkdtemp(resolve(tmpdir(), "ail-live-ledger-"));
const observed = {
  outcome: "failed" as const,
  usage: unknownUsage(),
  error_code: "provider_error",
  output: null,
};
const draft: ReviewProvider = async (input) => ({
  raw: JSON.stringify({
    findings: input.approved.packet.claims.map((claim, index) => ({
      id: `test-${index}`,
      claim_id: claim.id,
      status: "needs_domain_review",
      materiality: "material",
      explanation: "Controlled test, not model evidence.",
      supports: [],
      contradicts: [],
      missing_evidence: ["Unperformed semantic review"],
    })),
    proposed_action: "test_more",
    action_rationale: "Controlled mechanics only.",
    next_evidence: {
      uncertainty: "Not evaluated",
      evidence_needed: "Human source inspection",
      decision_change_condition: "Supported material findings",
      owner_role: "Reviewer",
    },
    unresolved_questions: [],
  }),
  model: campaign().model,
  responseId: "controlled-response",
  usage: { input_tokens: 100, output_tokens: 100, total_tokens: 200 },
});

const counter = async (prepared: PreparedRequest) => ({
  payload_digest: prepared.payloadDigest,
  input_tokens: 100,
  counted_at: new Date().toISOString(),
  request_id: null,
});
async function counted(
  ledger: CampaignLedger,
  trial: string,
  attempt = 1,
  payload: unknown = {},
  tokens = 100,
) {
  const c = await ledger.reserveCount(trial, attempt, payload);
  await ledger.observeCount(c, {
    payload_digest: c.payload_digest,
    input_tokens: tokens,
    counted_at: new Date().toISOString(),
    request_id: null,
  });
  return ledger.reserve(trial, attempt, payload, c.dispatch_id);
}
test("ledger preserves crash reservations, ownership and configuration; cannot replay", async () => {
  const dir = await temporary(),
    c = campaign(),
    ledger = await CampaignLedger.acquire(dir, c);
  await expect(CampaignLedger.acquire(dir, c)).rejects.toThrow();
  const first = await counted(ledger, "trial-one");
  expect(first.reserved_microusd).toBe(40200);
  await ledger.close();
  const resumed = await CampaignLedger.acquire(dir, c);
  expect((await resumed.summary()).unresolved_dispatch_ids).toEqual([
    "call-002",
  ]);
  await expect(resumed.reserveCount("trial-two", 1, {})).rejects.toThrow(
    "reconciliation",
  );
  await resumed.observe(first, observed);
  await expect(resumed.observe(first, observed)).rejects.toThrow();
  await expect(resumed.reserveCount("trial-one", 1, {})).rejects.toThrow(
    "reconciliation",
  );
  expect((await resumed.summary()).unknown_usage_reservation_microusd).toBe(
    40200,
  );
  await resumed.close();
  await expect(
    CampaignLedger.acquire(dir, { ...c, max_calls: 199 }),
  ).rejects.toThrow("configuration changed");
});
test("count and generation share request ceiling; failed counts and races consume slots", async () => {
  const c = campaign();
  c.max_calls = 1;
  const ledger = await CampaignLedger.acquire(await temporary(), c);
  const attempts = await Promise.allSettled([
    ledger.reserveCount("trial-one", 1, {}),
    ledger.reserveCount("trial-two", 1, {}),
  ]);
  expect(attempts.filter((a) => a.status === "fulfilled")).toHaveLength(1);
  const r = (await ledger.summary()).reservations[0];
  await ledger.observeCount(r, null, {
    http_status: 400,
    request_id: null,
    error_code: null,
    error_type: null,
    error_param: null,
    category: "invalid_parameter",
  });
  await expect(ledger.reserveCount("trial-three", 1, {})).rejects.toThrow(
    "ceiling",
  );
  expect((await ledger.summary()).count_requests).toBe(1);
  expect((await ledger.summary()).generation_requests).toBe(0);
  await ledger.close();
  const noMoney = await CampaignLedger.acquire(await temporary(), {
    ...campaign(),
    budget_microusd: 1,
  });
  await expect(counted(noMoney, "trial-one")).rejects.toThrow("ceiling");
  expect((await noMoney.summary()).generation_requests).toBe(0);
  await noMoney.close();
});
test("exact input ceiling and fresh immutable count binding reject generation", async () => {
  const ledger = await CampaignLedger.acquire(await temporary(), campaign());
  await expect(counted(ledger, "over-limit", 1, {}, 20001)).rejects.toThrow(
    "token ceiling",
  );
  const c = await ledger.reserveCount("mismatch", 1, { text: "a" });
  await ledger.observeCount(c, {
    payload_digest: c.payload_digest,
    input_tokens: 0,
    counted_at: new Date().toISOString(),
    request_id: null,
  });
  await expect(
    ledger.reserve("mismatch", 1, { text: "b" }, c.dispatch_id),
  ).rejects.toThrow("exact request");
  await expect(ledger.reserve("mismatch", 1, { text: "a" })).rejects.toThrow(
    "exact request",
  );
  const r = await ledger.reserve("mismatch", 1, { text: "a" }, c.dispatch_id);
  expect(r.reserved_microusd).toBe(40000);
  expect((await ledger.summary()).count_requests).toBe(2);
  await ledger.close();
  // Real durable writes must not consume this fixture's 10ms policy window.
  // Advance only its clock after the successful count has been observed.
  mock.timers.enable({ apis: ["Date"], now: Date.now() });
  let stale: CampaignLedger | undefined;
  try {
    stale = await CampaignLedger.acquire(await temporary(), {
      ...campaign(),
      timeout_ms: 10,
    });
    const old = await stale.reserveCount("stale", 1, {});
    await stale.observeCount(old, {
      payload_digest: old.payload_digest,
      input_tokens: 100,
      counted_at: new Date().toISOString(),
      request_id: null,
    });
    mock.timers.tick(20);
    await expect(
      stale.reserve("stale", 1, {}, old.dispatch_id),
    ).rejects.toThrow("fresh");
  } finally {
    try {
      await stale?.close();
    } finally {
      mock.timers.reset();
    }
  }
});
test("unauthorized config and any counted/actual mismatch stop; evidence survives", async () => {
  await expect(
    CampaignLedger.acquire(await temporary(), {
      ...campaign(),
      authorized: false,
    }),
  ).rejects.toThrow("unauthorized");
  await expect(
    CampaignLedger.acquire(await temporary(), {
      ...campaign(),
      max_calls: 201,
    }),
  ).rejects.toThrow("unauthorized");
  const c = campaign();
  c.token_accounting.verified = false;
  const blocked = await CampaignLedger.acquire(await temporary(), c);
  await expect(blocked.reserveCount("trial-one", 1, {})).rejects.toThrow(
    "not verified",
  );
  await blocked.close();
  for (const tokens of [99, 101]) {
    const directory = await temporary(),
      ledger = await CampaignLedger.acquire(directory, campaign());
    const r = await counted(ledger, "trial-one");
    await ledger.observe(r, {
      ...observed,
      usage: {
        input_tokens: tokens,
        output_tokens: 2,
        total_tokens: tokens + 2,
      },
    });
    expect((await ledger.summary()).accounting_violation_dispatch_ids).toEqual([
      "call-002",
    ]);
    await expect(ledger.reserveCount("trial-two", 1, {})).rejects.toThrow(
      "observation preserved",
    );
    await ledger.close();
    await writeFile(
      resolve(directory, "dispatches/call-001.reservation.json"),
      "broken",
    );
    await expect(
      CampaignLedger.acquire(directory, campaign()),
    ).rejects.toThrow();
  }
});
test("development loader rejects D10/D18 and acceptance IDs; provider input excludes wrapper metadata", async () => {
  let valid = 0;
  for (const id of DEVELOPMENT_IDS) {
    if (["D10", "D18"].includes(id)) {
      await expect(loadDevelopmentInput(id)).rejects.toThrow();
      continue;
    }
    const approved = await loadDevelopmentInput(id);
    valid++;
    const payload = JSON.stringify(
      providerPayload({
        approved,
        config: config(),
        signal: new AbortController().signal,
      }),
    );
    expect(payload).not.toContain('"family"');
    expect(payload).not.toContain('"description"');
    expect(payload).not.toContain("expected_findings");
    expect(payload).not.toContain("authored_example");
    expect(loadApprovedPacket(approved.packet.packet_id, "1.0")).toBeNull();
  }
  expect(valid).toBe(16);
  await expect(loadDevelopmentInput("A01")).rejects.toThrow("allowed");
});
test("controlled smoke preserves paired corrections, secrecy, genuine gate and no overwrite", async () => {
  let calls = 0;
  const directory = await temporary();
  const result = await runLiveBatch({
    campaign: campaign(),
    config: config(),
    directory,
    kind: "smoke",
    source: async () => source,
    controlledCounter: counter,
    controlledProvider: async (input) => {
      calls++;
      return calls === 1
        ? {
            raw: "not JSON",
            model: campaign().model,
            responseId: "controlled-invalid",
            usage: { input_tokens: 100, output_tokens: 100, total_tokens: 200 },
          }
        : draft(input);
    },
  });
  expect(calls).toBe(2);
  expect(result.summary.ledger.dispatches).toBe(4);
  expect(result.summary.ledger.generation_requests).toBe(2);
  const id = result.summary.completed_trial_ids[0],
    raw = await readFile(
      resolve(result.directory, `${id}.result.json`),
      "utf8",
    ),
    capture = JSON.parse(raw);
  expect(capture.execution_mode).toBe("controlled");
  expect(capture.result.run.attempts).toHaveLength(2);
  expect(capture.result.status).toBe("ready");
  expect(capture.comparison_valid).toBe(true);
  for (const name of await readdir(result.directory))
    expect(
      await readFile(resolve(result.directory, name), "utf8"),
    ).not.toContain("SECRET-NEVER-CAPTURE");
  await expect(
    runLiveBatch({
      campaign: campaign(),
      config: config(),
      directory,
      kind: "smoke",
      source: async () => source,
      controlledCounter: counter,
      controlledProvider: draft,
    }),
  ).rejects.toThrow();
  await expect(
    runLiveBatch({
      campaign: campaign(),
      config: config(),
      directory,
      kind: "development",
      source: async () => source,
      controlledCounter: counter,
      controlledProvider: draft,
    }),
  ).rejects.toThrow();
});
test("network failure and source changes retain observations without retries", async () => {
  let calls = 0;
  const result = await runLiveBatch({
    campaign: campaign(),
    config: config(),
    directory: await temporary(),
    kind: "smoke",
    source: async () => source,
    controlledCounter: counter,
    controlledProvider: async () => {
      calls++;
      throw new ProviderFault("provider_error");
    },
  });
  expect(calls).toBe(1);
  expect(result.summary.stopped).toBe("provider_error");
  expect(
    result.summary.ledger.unknown_usage_reservation_microusd,
  ).toBeGreaterThan(0);
  let sources = 0;
  const changed = await runLiveBatch({
    campaign: campaign(),
    config: config(),
    directory: await temporary(),
    kind: "smoke",
    source: async () => (sources++ ? { ...source, dirty: true } : source),
    controlledCounter: counter,
    controlledProvider: draft,
  });
  expect(changed.summary.stopped).toBe("source_changed_or_unavailable");
  const capture = JSON.parse(
    await readFile(
      resolve(
        changed.directory,
        `${changed.summary.completed_trial_ids[0]}.result.json`,
      ),
      "utf8",
    ),
  );
  expect(capture.comparison_valid).toBe(false);
  expect(capture.result.status).toBe("ready");
});

test("shared timeout preserves unknown generation cost; over-limit count blocks generation", async () => {
  const c = campaign();
  c.timeout_ms = 1000;
  let calls = 0;
  const result = await runLiveBatch({
    campaign: c,
    config: { ...config(), timeoutMs: 1000 },
    directory: await temporary(),
    kind: "smoke",
    source: async () => source,
    controlledCounter: counter,
    controlledProvider: async () => {
      calls++;
      return new Promise(() => {});
    },
  });
  expect(calls).toBe(1);
  expect(result.summary.stopped).toBe("timeout");
  expect(result.summary.ledger.dispatches).toBe(2);
  expect(
    result.summary.ledger.unknown_usage_reservation_microusd,
  ).toBeGreaterThan(0);
  const oversized = await runLiveBatch({
    campaign: campaign(),
    config: config(),
    directory: await temporary(),
    kind: "smoke",
    source: async () => source,
    controlledCounter: async (p) => ({
      ...(await counter(p)),
      input_tokens: 20001,
    }),
    controlledProvider: draft,
  });
  expect(oversized.summary.ledger.dispatches).toBe(1);
  expect(oversized.summary.ledger.generation_requests).toBe(0);
  const id = oversized.summary.completed_trial_ids[0];
  const refusal = JSON.parse(
    await readFile(
      resolve(oversized.directory, `${id}.blocked-1.json`),
      "utf8",
    ),
  );
  expect(refusal.reason).toBe("input_ceiling");
  expect(refusal.generation_dispatched).toBe(false);
  expect(refusal.count_request_reserved).toBe(true);
  expect(refusal.count_dispatch_id).toBe("call-001");
});

test("malformed usage is preserved before accounting stops subsequent dispatch", async () => {
  const directory = await temporary(),
    ledger = await CampaignLedger.acquire(directory, campaign());
  const r = await counted(ledger, "trial-one");
  await ledger.observe(r, {
    ...observed,
    usage: { input_tokens: -1, output_tokens: 2, total_tokens: 1 },
  });
  const o = JSON.parse(
    await readFile(
      resolve(directory, "dispatches/call-002.observation.json"),
      "utf8",
    ),
  );
  expect(o.accounting_violation).toBe("invalid_provider_usage");
  expect(o.usage.input_tokens).toBe(-1);
  await expect(ledger.reserve("trial-two", 1, {})).rejects.toThrow(
    "observation preserved",
  );
  await ledger.close();
});

test("smoke inspection is bound to current evidence, policy and source; partial provider failure IDs survive", async () => {
  const directory = await temporary();
  const produced = await runLiveBatch({
    campaign: campaign(),
    config: config(),
    directory,
    kind: "smoke",
    source: async () => source,
    controlledCounter: counter,
    controlledProvider: draft,
  });
  const trial = produced.summary.completed_trial_ids[0];
  const path = resolve(produced.directory, `${trial}.result.json`);
  const capture = JSON.parse(await readFile(path, "utf8"));
  // Deliberately constructed local test fixture, not an actual-provider observation.
  capture.execution_mode = "actual_provider";
  await writeFile(path, JSON.stringify(capture));
  const { digest } = await import("../lib/server/approved-packet");
  const { assertSmokeInspected } = await import("../evaluation/live-runner");
  const inspection = {
    status: "supported",
    batch_id: capture.batch_id,
    trial_id: trial,
    capture_digest: digest(capture),
    configuration_digest: capture.request.binding.configuration_digest,
    binding: capture.request.binding,
    source,
    claims: [
      {
        claim: "Controlled inspection fixture",
        source_refs: ["proposal:p1"],
        judgment: "supported",
      },
    ],
  };
  await writeFile(
    resolve(directory, "smoke-inspection.json"),
    JSON.stringify(inspection),
  );
  await assertSmokeInspected(directory, capture.request.binding, source);
  const context = {
    directory,
    campaign: campaign(),
    config: config(),
    source,
    baseBlocker: null,
    ledgerPath: "controlled-ledger",
  };
  const gate = await capturedStageGate(context, "smoke");
  expect(gate).toEqual({
    status: "completed",
    blocker: null,
    evidence_paths: ["controlled-ledger/smoke-inspection.json"],
  });
  expect(
    (
      await capturedStageGate(
        { ...context, source: { ...source, head: "c".repeat(40) } },
        "smoke",
      )
    ).blocker,
  ).toBe("claimed_group");

  await expect(
    assertSmokeInspected(
      directory,
      { ...capture.request.binding, evidence_digest: "changed" },
      source,
    ),
  ).rejects.toThrow();
  await expect(
    assertSmokeInspected(
      directory,
      { ...capture.request.binding, policy_version: "changed" },
      source,
    ),
  ).rejects.toThrow();
  let calls = 0;
  await expect(
    runLiveBatch({
      campaign: campaign(),
      config: config(),
      directory,
      kind: "development",
      source: async () => ({ ...source, head: "c".repeat(40) }),
      controlledCounter: counter,
      controlledProvider: async (input) => {
        calls++;
        return draft(input);
      },
    }),
  ).rejects.toThrow();
  expect(calls).toBe(0);
  const failed = await runLiveBatch({
    campaign: campaign(),
    config: config(),
    directory: await temporary(),
    kind: "smoke",
    source: async () => source,
    controlledCounter: counter,
    controlledProvider: async () => {
      throw new ProviderFault("incomplete", {
        model: campaign().model,
        responseId: "partial-response-id",
        usage: unknownUsage(),
      });
    },
  });
  expect(
    failed.summary.ledger.observations.find((o) => o.output)?.output
      ?.responseId,
  ).toBe("partial-response-id");
  expect(
    failed.summary.ledger.observations.find((o) => o.output)?.output?.raw,
  ).toBeNull();
});

test("real-dispatch entry refuses alternate ledger roots or campaign configuration before network", async () => {
  let calls = 0;
  const original = globalThis.fetch;
  globalThis.fetch = async () => {
    calls++;
    throw Error("Unexpected provider dispatch");
  };
  try {
    await expect(
      runLiveBatch({
        campaign: campaign(),
        config: config(),
        directory: await temporary(),
        kind: "smoke",
        source: async () => source,
      }),
    ).rejects.toThrow("canonical campaign root");
    const { campaignDirectory } = await import("../evaluation/live-runner");
    await expect(
      runLiveBatch({
        campaign: campaign(),
        config: config(),
        directory: campaignDirectory(campaign()),
        kind: "smoke",
        source: async () => source,
      }),
    ).rejects.toThrow("checked-in campaign configuration");
    expect(calls).toBe(0);
  } finally {
    globalThis.fetch = original;
  }
});

test("unknown count outcomes and generation usage block fresh trials without freeing reservations", async () => {
  const ledger = await CampaignLedger.acquire(await temporary(), campaign());
  const request = await ledger.reserveCount("lost-count", 1, {});
  await ledger.observeCount(request, null);
  expect((await ledger.summary()).unresolved_dispatch_ids).toEqual([
    request.dispatch_id,
  ]);
  await expect(ledger.reserveCount("new-trial", 1, {})).rejects.toThrow(
    "reconciliation",
  );
  await ledger.close();
  const paid = await CampaignLedger.acquire(await temporary(), campaign());
  const reservation = await counted(paid, "lost-generation");
  await paid.observe(reservation, observed);
  await expect(paid.reserveCount("new-trial", 1, {})).rejects.toThrow(
    "reconciliation",
  );
  expect((await paid.summary()).unknown_usage_reservation_microusd).toBe(40200);
  await paid.close();
});
test("count timeout consumes the shared review deadline and never generates", async () => {
  let generated = 0;
  const c = { ...campaign(), timeout_ms: 40 };
  const result = await runLiveBatch({
    campaign: c,
    config: { ...config(), timeoutMs: 40 },
    directory: await temporary(),
    kind: "smoke",
    source: async () => source,
    controlledCounter: async () => new Promise(() => {}),
    controlledProvider: async (input) => {
      generated++;
      return draft(input);
    },
  });
  expect(generated).toBe(0);
  expect(result.summary.stopped).toBe("timeout");
  expect(result.summary.ledger.count_requests).toBe(1);
  expect(result.summary.ledger.generation_requests).toBe(0);
  expect(result.summary.ledger.unresolved_dispatch_ids).toHaveLength(1);
});
test("unfamiliar returned model is retained and stops all further dispatch", async () => {
  const directory = await temporary();
  const result = await runLiveBatch({
    campaign: campaign(),
    config: config(),
    directory,
    kind: "smoke",
    source: async () => source,
    controlledCounter: counter,
    controlledProvider: async (input) => ({
      ...(await draft(input)),
      model: "unfamiliar-sol-snapshot",
    }),
  });
  expect(result.summary.stopped).toBe("provider_error");
  const observed = result.summary.ledger.observations.find((o) => o.output);
  expect(observed?.output?.model).toBe("unfamiliar-sol-snapshot");
  expect(observed?.estimated_microusd).toBe(1200);
  const ledger = await CampaignLedger.acquire(directory, campaign());
  await expect(ledger.reserveCount("later-trial", 1, {})).rejects.toThrow(
    "observation preserved",
  );
  await ledger.close();
});

test("finished development capture unlocks completion while invalid cases use zero requests", async () => {
  const directory = await temporary();
  const smoke = await runLiveBatch({
    campaign: campaign(),
    config: config(),
    directory,
    kind: "smoke",
    source: async () => source,
    controlledCounter: counter,
    controlledProvider: draft,
  });
  const trial = smoke.summary.completed_trial_ids[0];
  const capturePath = resolve(smoke.directory, `${trial}.result.json`);
  const capture = JSON.parse(await readFile(capturePath, "utf8"));
  // These mutated local fixtures exercise the gate, not genuine model acceptance.
  capture.execution_mode = "actual_provider";
  await writeFile(capturePath, JSON.stringify(capture));
  const { digest } = await import("../lib/server/approved-packet");
  await writeFile(
    resolve(directory, "smoke-inspection.json"),
    JSON.stringify({
      status: "supported",
      batch_id: capture.batch_id,
      trial_id: trial,
      capture_digest: digest(capture),
      configuration_digest: capture.request.binding.configuration_digest,
      binding: capture.request.binding,
      source,
      claims: [
        {
          claim: "Controlled gate fixture only",
          source_refs: ["proposal:p1"],
          judgment: "supported",
        },
      ],
    }),
  );
  let counts = 0,
    generations = 0;
  const development = await runLiveBatch({
    campaign: campaign(),
    config: config(),
    directory,
    kind: "development",
    source: async () => source,
    controlledCounter: async (p) => {
      counts++;
      return counter(p);
    },
    controlledProvider: async (input) => {
      generations++;
      return draft(input);
    },
  });
  expect(counts).toBe(16);
  expect(generations).toBe(16);
  expect(development.summary.completed_trial_ids).toHaveLength(18);
  const files = await readdir(development.directory);
  expect(files.filter((f) => f.endsWith(".rejected.json"))).toHaveLength(2);
  const context = {
    directory,
    campaign: campaign(),
    config: config(),
    source,
    baseBlocker: null,
    ledgerPath: "controlled-ledger",
  };
  expect((await capturedStageGate(context, "development")).blocker).toBe(
    "claimed_group",
  );
  for (const name of files.filter(
    (f) =>
      f.endsWith(".result.json") || ["plan.json", "summary.json"].includes(f),
  )) {
    const path = resolve(development.directory, name),
      value = JSON.parse(await readFile(path, "utf8"));
    value.execution_mode = "actual_provider";
    await writeFile(path, JSON.stringify(value));
  }
  expect((await capturedStageGate(context, "development")).status).toBe(
    "completed",
  );
});

test("insufficient worst-case batch capacity refuses before claim or provider requests", async () => {
  let requests = 0;
  const directory = await temporary();
  await expect(
    runLiveBatch({
      campaign: { ...campaign(), max_calls: 3 },
      config: config(),
      directory,
      kind: "smoke",
      source: async () => source,
      controlledCounter: async (p) => {
        requests++;
        return counter(p);
      },
      controlledProvider: async (input) => {
        requests++;
        return draft(input);
      },
    }),
  ).rejects.toThrow("Batch capacity unavailable");
  expect(requests).toBe(0);
  expect(await readdir(directory)).not.toContain("smoke.claimed.json");
});
