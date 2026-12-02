import { test, expect } from "@playwright/test";
import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { tmpdir } from "node:os";
import {
  CampaignLedger,
  type CampaignConfig,
} from "../evaluation/campaign-ledger";
import {
  loadDevelopmentInput,
  DEVELOPMENT_IDS,
} from "../evaluation/development-loader";
import { runLiveBatch } from "../evaluation/live-runner";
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
  model: "gpt-5.4-mini-2026-03-17",
  service_tier: "default",
  max_calls: 200,
  budget_microusd: 10_000_000,
  max_input_tokens: 20_000,
  max_output_tokens: 4000,
  max_calls_per_review: 2,
  timeout_ms: 30_000,
  pricing: {
    version: "controlled-pricing",
    input_usd_per_million: 0.75,
    output_usd_per_million: 4.5,
    verified_at: "2026-12-02T00:00:00Z",
    source_url: "https://developers.openai.com/api/docs/models/gpt-5.4-mini",
  },
  token_accounting: {
    method: "utf8_bytes_plus_envelope",
    overhead_tokens: 1024,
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
  reasoningEffort: "none" as const,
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

test("ledger enforces ownership, crash reservations, duplicate refusal and frozen configuration", async () => {
  const dir = await temporary(),
    c = campaign(),
    ledger = await CampaignLedger.acquire(dir, c);
  await expect(CampaignLedger.acquire(dir, c)).rejects.toThrow();
  const first = await ledger.reserve("trial-one", 1, { text: "hello" });
  expect(first.reserved_microusd).toBeLessThanOrEqual(33000);
  await ledger.close();
  const resumed = await CampaignLedger.acquire(dir, c);
  expect((await resumed.summary()).unresolved_dispatch_ids).toEqual([
    "call-001",
  ]);
  await expect(resumed.reserve("trial-two", 1, {})).rejects.toThrow(
    "reconciliation",
  );
  await resumed.observe(first, observed);
  await expect(resumed.observe(first, observed)).rejects.toThrow();
  await expect(resumed.reserve("trial-one", 1, {})).rejects.toThrow(
    "Duplicate",
  );
  expect((await resumed.summary()).unknown_usage_reservation_microusd).toBe(
    first.reserved_microusd,
  );
  await resumed.close();
  await expect(
    CampaignLedger.acquire(dir, { ...c, max_calls: 199 }),
  ).rejects.toThrow("configuration changed");
});
test("call, dollar and conservative input ceilings refuse before dispatch, including concurrency", async () => {
  const c = campaign();
  c.max_calls = 1;
  const ledger = await CampaignLedger.acquire(await temporary(), c);
  const attempts = await Promise.allSettled([
    ledger.reserve("trial-one", 1, {}),
    ledger.reserve("trial-two", 1, {}),
  ]);
  expect(attempts.filter((a) => a.status === "fulfilled")).toHaveLength(1);
  const r = (await ledger.summary()).reservations[0];
  await ledger.observe(r, observed);
  await expect(ledger.reserve("trial-three", 1, {})).rejects.toThrow("ceiling");
  await ledger.close();
  const small = campaign();
  small.budget_microusd = 1;
  const noMoney = await CampaignLedger.acquire(await temporary(), small);
  await expect(noMoney.reserve("trial-one", 1, {})).rejects.toThrow("ceiling");
  expect((await noMoney.summary()).dispatches).toBe(0);
  await noMoney.close();
  const oversized = await CampaignLedger.acquire(await temporary(), campaign());
  await expect(
    oversized.reserve("trial-one", 1, { text: "é".repeat(11000) }),
  ).rejects.toThrow("token ceiling");
  expect((await oversized.summary()).dispatches).toBe(0);
  await oversized.close();
});
test("authorization, accounting and malformed ledger stop; overrun observation survives", async () => {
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
  await expect(blocked.reserve("trial-one", 1, {})).rejects.toThrow(
    "not verified",
  );
  await blocked.close();
  const directory = await temporary(),
    ledger = await CampaignLedger.acquire(directory, campaign());
  const r = await ledger.reserve("trial-one", 1, {});
  await ledger.observe(r, {
    ...observed,
    usage: { input_tokens: 19000, output_tokens: 2, total_tokens: 19002 },
  });
  expect(
    JSON.parse(
      await readFile(
        resolve(directory, "dispatches/call-001.observation.json"),
        "utf8",
      ),
    ).usage.input_tokens,
  ).toBe(19000);
  await expect(ledger.reserve("trial-two", 1, {})).rejects.toThrow(
    "observation preserved",
  );
  await ledger.close();
  await writeFile(
    resolve(directory, "dispatches/call-001.reservation.json"),
    "broken",
  );
  await expect(CampaignLedger.acquire(directory, campaign())).rejects.toThrow();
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
    controlledProvider: async (input) => {
      calls++;
      return calls === 1
        ? {
            raw: "not JSON",
            model: campaign().model,
            responseId: "controlled-invalid",
            usage: unknownUsage(),
          }
        : draft(input);
    },
  });
  expect(calls).toBe(2);
  expect(result.summary.ledger.dispatches).toBe(2);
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

test("timeout preserves one dispatched unknown-cost observation; oversized payload records a zero-call block", async () => {
  const c = campaign();
  c.timeout_ms = 20;
  let calls = 0;
  const result = await runLiveBatch({
    campaign: c,
    config: { ...config(), timeoutMs: 20 },
    directory: await temporary(),
    kind: "smoke",
    source: async () => source,
    controlledProvider: async () => {
      calls++;
      return new Promise(() => {});
    },
  });
  expect(calls).toBe(1);
  expect(result.summary.stopped).toBe("timeout");
  expect(result.summary.ledger.dispatches).toBe(1);
  expect(
    result.summary.ledger.unknown_usage_reservation_microusd,
  ).toBeGreaterThan(0);
  const oversized = await runLiveBatch({
    campaign: campaign(),
    config: { ...config(), instructions: "x".repeat(22000) },
    directory: await temporary(),
    kind: "smoke",
    source: async () => source,
    controlledProvider: draft,
  });
  expect(oversized.summary.ledger.dispatches).toBe(0);
  const id = oversized.summary.completed_trial_ids[0];
  const refusal = JSON.parse(
    await readFile(
      resolve(oversized.directory, `${id}.blocked-1.json`),
      "utf8",
    ),
  );
  expect(refusal.reason).toBe("input_ceiling");
  expect(refusal.provider_dispatched).toBe(false);
});

test("malformed usage is preserved before accounting stops subsequent dispatch", async () => {
  const directory = await temporary(),
    ledger = await CampaignLedger.acquire(directory, campaign());
  const r = await ledger.reserve("trial-one", 1, {});
  await ledger.observe(r, {
    ...observed,
    usage: { input_tokens: -1, output_tokens: 2, total_tokens: 1 },
  });
  const o = JSON.parse(
    await readFile(
      resolve(directory, "dispatches/call-001.observation.json"),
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
    controlledProvider: async () => {
      throw new ProviderFault("incomplete", {
        model: campaign().model,
        responseId: "partial-response-id",
        usage: unknownUsage(),
      });
    },
  });
  expect(failed.summary.ledger.observations[0].output?.responseId).toBe(
    "partial-response-id",
  );
  expect(failed.summary.ledger.observations[0].output?.raw).toBeNull();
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
