import { test, expect } from "@playwright/test";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { mock } from "node:test";
import {
  CampaignLedger,
  type CampaignConfig,
  type GenerationContinuation,
  type Observation,
  type RemainingReview,
  type Reservation,
} from "../evaluation/campaign-ledger";
import { digest } from "../lib/server/approved-packet";
import { unknownUsage } from "../lib/server/live-provider";

// Controlled ledgers only: no transport, credentials, canonical campaign,
// private documents or evaluator labels are read by this suite.
const artifactRoot = fileURLToPath(
  new URL("../../.artifacts/rag-live-followup/tests/ledgers", import.meta.url),
);
const sha = (value: string | Buffer) =>
  createHash("sha256").update(value).digest("hex");
const config = (changes: Partial<CampaignConfig> = {}): CampaignConfig => ({
  campaign_id: "controlled-generation-continuation",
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
  token_accounting: { method: "provider_input_tokens", verified: true },
  ...changes,
});
const owners: CampaignLedger[] = [];
test.beforeEach(() => {
  // Real durable filesystem writes must not consume the fixture's deadline.
  mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-04T04:00:00Z") });
});
test.afterEach(async () => {
  try {
    for (const ledger of owners.splice(0)) await ledger.close();
  } finally {
    mock.timers.reset();
  }
});
async function acquire(campaign = config(), directory?: string) {
  await mkdir(artifactRoot, { recursive: true });
  const ledger = await CampaignLedger.acquire(
    directory ?? (await mkdtemp(resolve(artifactRoot, "controlled-"))),
    campaign,
  );
  owners.push(ledger);
  return ledger;
}
const evidencePath = (
  ledger: CampaignLedger,
  reservation: Reservation,
  kind: "reservation" | "observation",
) =>
  resolve(
    ledger.directory,
    "dispatches",
    `${reservation.dispatch_id}.${kind}.json`,
  );
const receiptPath = (ledger: CampaignLedger, dispatch = "call-002") =>
  resolve(ledger.directory, "continuations", `${dispatch}.json`);
async function counted(
  ledger: CampaignLedger,
  trial: string,
  attempt = 1,
  tokens = 100,
  payload: unknown = {},
) {
  const count = await ledger.reserveCount(trial, attempt, payload);
  await ledger.observeCount(count, {
    payload_digest: count.payload_digest,
    input_tokens: tokens,
    counted_at: new Date().toISOString(),
    request_id: null,
  });
  return count;
}
async function approvalFor(
  ledger: CampaignLedger,
  old: Reservation,
): Promise<GenerationContinuation> {
  return {
    schema_version: 1,
    purpose: "two_targeted_reviews_with_retained_unknown_usage",
    campaign_id: ledger.config.campaign_id,
    campaign_config_digest: digest(ledger.config),
    authorization_basis:
      "Controlled test permission for exactly two fresh document reviews; not actual spending authorization.",
    authorized_at: new Date().toISOString(),
    source: {
      head: "a".repeat(40),
      dirty: false,
      patch_sha256: "b".repeat(64),
    },
    plan_digest: "c".repeat(64),
    dispatch_id: old.dispatch_id,
    reservation_sha256: sha(
      await readFile(evidencePath(ledger, old, "reservation")),
    ),
    observation_sha256: sha(
      await readFile(evidencePath(ledger, old, "observation")).catch(() =>
        Buffer.from("missing"),
      ),
    ),
    baseline_requests: (await ledger.summary()).total_provider_requests,
    approved_trials: [
      {
        trial_id: "doc-controlled-smoke",
        case_id: "quality-regression",
        context_digest: "d".repeat(64),
      },
      {
        trial_id: "doc-controlled-followup",
        case_id: "supported-pilot",
        context_digest: "e".repeat(64),
      },
    ],
    max_additional_requests: 8,
    max_additional_generations: 4,
    max_additional_reserved_microusd: 320000,
  };
}
async function setup(
  options: {
    campaign?: CampaignConfig;
    advance?: boolean;
    pending?: boolean;
    observation?: Partial<
      Pick<Observation, "outcome" | "usage" | "error_code" | "output">
    >;
  } = {},
) {
  const ledger = await acquire(options.campaign);
  const count = await counted(ledger, "old-controlled-trial");
  const old = await ledger.reserve(
    "old-controlled-trial",
    1,
    {},
    count.dispatch_id,
  );
  if (!options.pending)
    await ledger.observe(old, {
      outcome: "failed",
      usage: unknownUsage(),
      error_code: "cancelled",
      output: null,
      ...options.observation,
    });
  if (options.advance !== false) mock.timers.tick(ledger.config.timeout_ms + 1);
  return { ledger, old, approval: await approvalFor(ledger, old) };
}
async function completed(
  ledger: CampaignLedger,
  trial: string,
  attempt = 1,
  tokens = 100,
) {
  const count = await counted(ledger, trial, attempt, tokens);
  const generation = await ledger.reserve(
    trial,
    attempt,
    {},
    count.dispatch_id,
  );
  await ledger.observe(generation, {
    outcome: "completed",
    usage: {
      input_tokens: tokens,
      output_tokens: 10,
      total_tokens: tokens + 10,
    },
    error_code: null,
    output: null,
  });
  return generation;
}

test("explicit continuation permits only two fresh trials while retaining unknown usage and original bytes", async () => {
  const { ledger, old, approval } = await setup();
  const reservation = await readFile(evidencePath(ledger, old, "reservation"));
  const observation = await readFile(evidencePath(ledger, old, "observation"));
  const before = await ledger.summary();
  await expect(
    ledger.reserveCount(approval.approved_trials[0].trial_id, 1, {}),
  ).rejects.toThrow();
  await ledger.authorizeGenerationContinuation(approval);
  const active = await ledger.summary();
  expect(active.dispatch_blocker_ids).toEqual([]);
  expect(active.unresolved_dispatch_ids).toEqual([old.dispatch_id]);
  expect(active.unknown_usage_reservation_microusd).toBe(
    before.unknown_usage_reservation_microusd,
  );
  expect(active.observed_estimate_microusd).toBe(
    before.observed_estimate_microusd,
  );
  expect(active.total_provider_requests).toBe(2);
  await expect(
    ledger.reserveCount("old-controlled-trial", 2, {}),
  ).rejects.toThrow();
  await expect(
    ledger.reserveCount("foreign-controlled-trial", 1, {}),
  ).rejects.toThrow();
  for (const trial of approval.approved_trials)
    await completed(ledger, trial.trial_id);
  const after = await ledger.summary();
  expect(after.total_provider_requests).toBe(6);
  expect(after.generation_requests).toBe(3);
  expect(after.committed_microusd).toBe(before.committed_microusd + 80400);
  expect(after.observed_estimate_microusd).toBe(600);
  expect(after.unknown_usage_reservation_microusd).toBe(
    before.unknown_usage_reservation_microusd,
  );
  expect(after.unresolved_dispatch_ids).toEqual([old.dispatch_id]);
  expect(await readFile(evidencePath(ledger, old, "reservation"))).toEqual(
    reservation,
  );
  expect(await readFile(evidencePath(ledger, old, "observation"))).toEqual(
    observation,
  );
  expect(JSON.parse(await readFile(receiptPath(ledger), "utf8"))).toEqual(
    approval,
  );
});

test("inspection and reopening never activate permission; identical explicit activation retains cumulative allowance", async () => {
  const { ledger, old, approval } = await setup();
  const inspectedBefore = await CampaignLedger.inspect(
    ledger.directory,
    ledger.config,
  );
  expect(inspectedBefore.dispatch_blocker_ids).toEqual([old.dispatch_id]);
  await ledger.authorizeGenerationContinuation(approval);
  const receiptBytes = await readFile(receiptPath(ledger));
  await completed(ledger, approval.approved_trials[0].trial_id, 1, 20_000);
  await completed(ledger, approval.approved_trials[0].trial_id, 2, 20_000);
  await ledger.close();
  const inspected = await CampaignLedger.inspect(
    ledger.directory,
    ledger.config,
  );
  expect(inspected.dispatch_blocker_ids).toEqual([old.dispatch_id]);
  expect(inspected.total_provider_requests).toBe(6);
  const reopened = await acquire(ledger.config, ledger.directory);
  await expect(
    reopened.reserveCount(approval.approved_trials[1].trial_id, 1, {}),
  ).rejects.toThrow();
  await reopened.authorizeGenerationContinuation(approval);
  await completed(reopened, approval.approved_trials[1].trial_id, 1, 20_000);
  await completed(reopened, approval.approved_trials[1].trial_id, 2, 20_000);
  const exhausted = await reopened.summary();
  expect(exhausted.total_provider_requests).toBe(
    approval.baseline_requests + 8,
  );
  expect(exhausted.generation_requests).toBe(5);
  expect(exhausted.committed_microusd).toBe(40200 + 320000);
  expect(exhausted.unknown_usage_reservation_microusd).toBe(40200);
  await reopened.close();
  const finalOwner = await acquire(ledger.config, ledger.directory);
  await finalOwner.authorizeGenerationContinuation(approval);
  await expect(
    finalOwner.reserveCount(approval.approved_trials[1].trial_id, 3, {}),
  ).rejects.toThrow();
  await expect(finalOwner.reserveCount("doc-extra", 1, {})).rejects.toThrow();
  await expect(
    finalOwner.authorizeGenerationContinuation({
      ...approval,
      baseline_requests: 10,
    }),
  ).rejects.toThrow();
  expect((await finalOwner.summary()).total_provider_requests).toBe(10);
  expect(await readFile(receiptPath(ledger))).toEqual(receiptBytes);
  expect(await readdir(resolve(ledger.directory, "continuations"))).toEqual([
    `${old.dispatch_id}.json`,
  ]);
});

test("wrong evidence, configuration, baseline, scope and raised limits cannot authorize continuation", async () => {
  const { ledger, approval } = await setup();
  const changes: Array<
    (value: GenerationContinuation) => GenerationContinuation
  > = [
    (value) => ({ ...value, reservation_sha256: "0".repeat(64) }),
    (value) => ({ ...value, observation_sha256: "0".repeat(64) }),
    (value) => ({ ...value, campaign_config_digest: "0".repeat(64) }),
    (value) => ({ ...value, campaign_id: "other-controlled-campaign" }),
    (value) => ({ ...value, baseline_requests: 1 }),
    (value) => ({ ...value, baseline_requests: 3 }),
    (value) => ({
      ...value,
      authorized_at: new Date(Date.now() + 1).toISOString(),
    }),
    (value) => ({ ...value, source: { ...value.source, dirty: true } }),
    (value) => ({
      ...value,
      approved_trials: [value.approved_trials[0], value.approved_trials[0]],
    }),
    (value) => ({
      ...value,
      approved_trials: [
        { ...value.approved_trials[0], trial_id: "old-controlled-trial" },
        value.approved_trials[1],
      ],
    }),
    (value) => ({
      ...value,
      approved_trials: [
        { ...value.approved_trials[0], context_digest: "not-a-digest" },
        value.approved_trials[1],
      ],
    }),
    (value) =>
      ({
        ...value,
        max_additional_requests: 9,
      }) as unknown as GenerationContinuation,
    (value) =>
      ({
        ...value,
        max_additional_generations: 5,
      }) as unknown as GenerationContinuation,
    (value) =>
      ({
        ...value,
        max_additional_reserved_microusd: 320001,
      }) as unknown as GenerationContinuation,
  ];
  for (const change of changes) {
    await expect(
      ledger.authorizeGenerationContinuation(change(structuredClone(approval))),
    ).rejects.toThrow();
    expect((await ledger.summary()).total_provider_requests).toBe(2);
    expect((await ledger.summary()).dispatch_blocker_ids).toEqual([
      approval.dispatch_id,
    ]);
  }
});

test("pending, unelapsed, wrong-error, known-usage and violating generations remain ineligible", async () => {
  const variants: Array<Parameters<typeof setup>[0]> = [
    { pending: true },
    { advance: false },
    { observation: { error_code: "provider_error" } },
    {
      observation: {
        usage: { input_tokens: 100, output_tokens: 10, total_tokens: 110 },
      },
    },
    {
      observation: {
        usage: { input_tokens: 100, output_tokens: 10, total_tokens: 999 },
      },
    },
    { observation: { outcome: "completed" } },
  ];
  for (const variant of variants) {
    const { ledger, approval } = await setup(variant);
    await expect(
      ledger.authorizeGenerationContinuation(approval),
    ).rejects.toThrow();
    expect((await ledger.summary()).total_provider_requests).toBe(2);
  }
});

test("generation continuation cannot dispose of an unknown free count or weaken its original reconciliation path", async () => {
  const ledger = await acquire();
  const failed = await ledger.reserveCount("old-count-trial", 1, {});
  await ledger.observeCount(failed, null);
  mock.timers.tick(ledger.config.timeout_ms + 1);
  const approval = await approvalFor(ledger, failed);
  await expect(
    ledger.authorizeGenerationContinuation(approval),
  ).rejects.toThrow();
  const before = await ledger.summary();
  expect(before.dispatch_blocker_ids).toEqual([failed.dispatch_id]);
  await ledger.reconcileCount(failed.dispatch_id);
  const after = await ledger.summary();
  expect(after.total_provider_requests).toBe(1);
  expect(after.reconciled_count_dispatch_ids).toEqual([failed.dispatch_id]);
  expect(after.unknown_count_outcome_ids).toEqual([failed.dispatch_id]);
  expect(after.dispatch_blocker_ids).toEqual([]);
  await expect(ledger.reserveCount("old-count-trial", 2, {})).rejects.toThrow();
});

test("any newly unknown count or generation blocks the remaining approved work", async () => {
  for (const kind of ["count", "generation"]) {
    const { ledger, old, approval } = await setup();
    await ledger.authorizeGenerationContinuation(approval);
    const trial = approval.approved_trials[0].trial_id;
    let unknown: Reservation;
    if (kind === "count") {
      unknown = await ledger.reserveCount(trial, 1, {});
      await ledger.observeCount(unknown, null);
    } else {
      const count = await counted(ledger, trial);
      unknown = await ledger.reserve(trial, 1, {}, count.dispatch_id);
      await ledger.observe(unknown, {
        outcome: "failed",
        usage: unknownUsage(),
        error_code: "cancelled",
        output: null,
      });
    }
    const summary = await ledger.summary();
    expect(summary.unresolved_dispatch_ids).toEqual([
      old.dispatch_id,
      unknown.dispatch_id,
    ]);
    expect(summary.dispatch_blocker_ids).toEqual([unknown.dispatch_id]);
    await expect(
      ledger.reserveCount(approval.approved_trials[1].trial_id, 1, {}),
    ).rejects.toThrow();
    await expect(
      ledger.authorizeGenerationContinuation(approval),
    ).rejects.toThrow();
    expect((await ledger.summary()).total_provider_requests).toBe(
      kind === "count" ? 3 : 4,
    );
  }
});

test("changed receipt bytes, original evidence or campaign configuration fail closed after activation", async () => {
  for (const target of [
    "receipt",
    "reservation",
    "observation",
    "configuration",
  ] as const) {
    const { ledger, old, approval } = await setup();
    await ledger.authorizeGenerationContinuation(approval);
    const path =
      target === "receipt"
        ? receiptPath(ledger)
        : target === "configuration"
          ? resolve(ledger.directory, "campaign.json")
          : evidencePath(ledger, old, target);
    if (target === "configuration") {
      const changed = JSON.parse(await readFile(path, "utf8"));
      changed.campaign_id = "changed-controlled-campaign";
      await writeFile(path, JSON.stringify(changed));
    } else {
      // Even semantically identical evidence cannot silently change bytes.
      await writeFile(path, `${await readFile(path, "utf8")}\n`);
    }
    await expect(ledger.summary()).rejects.toThrow();
    await expect(
      ledger.reserveCount(approval.approved_trials[0].trial_id, 1, {}),
    ).rejects.toThrow();
    await expect(
      ledger.authorizeGenerationContinuation(approval),
    ).rejects.toThrow();
  }
});

test("original cumulative request, dollar and input-token ceilings still govern approved trials", async () => {
  const calls = await setup({ campaign: config({ max_calls: 4 }) });
  await calls.ledger.authorizeGenerationContinuation(calls.approval);
  await completed(calls.ledger, calls.approval.approved_trials[0].trial_id);
  await expect(
    calls.ledger.reserveCount(
      calls.approval.approved_trials[1].trial_id,
      1,
      {},
    ),
  ).rejects.toThrow();
  expect((await calls.ledger.summary()).total_provider_requests).toBe(4);

  const dollars = await setup({ campaign: config({ budget_microusd: 80399 }) });
  await dollars.ledger.authorizeGenerationContinuation(dollars.approval);
  const trial = dollars.approval.approved_trials[0].trial_id;
  const count = await counted(dollars.ledger, trial);
  await expect(
    dollars.ledger.reserve(trial, 1, {}, count.dispatch_id),
  ).rejects.toThrow();
  expect((await dollars.ledger.summary()).committed_microusd).toBe(40200);

  const tokens = await setup({ campaign: config({ max_input_tokens: 100 }) });
  await tokens.ledger.authorizeGenerationContinuation(tokens.approval);
  const tokenTrial = tokens.approval.approved_trials[0].trial_id;
  const excess = await counted(tokens.ledger, tokenTrial, 1, 101);
  await expect(
    tokens.ledger.reserve(tokenTrial, 1, {}, excess.dispatch_id),
  ).rejects.toThrow();
  expect((await tokens.ledger.summary()).generation_requests).toBe(1);
});

test("approved generation still requires its exact successful count within the original deadline", async () => {
  const { ledger, approval } = await setup();
  await ledger.authorizeGenerationContinuation(approval);
  const trial = approval.approved_trials[0].trial_id;
  const count = await counted(ledger, trial);
  await expect(
    ledger.reserve(trial, 1, { changed: true }, count.dispatch_id),
  ).rejects.toThrow();
  mock.timers.tick(ledger.config.timeout_ms + 1);
  await expect(
    ledger.reserve(trial, 1, {}, count.dispatch_id),
  ).rejects.toThrow();
  expect((await ledger.summary()).total_provider_requests).toBe(3);
});

async function timedOut(ledger: CampaignLedger, trial: string, attempt = 1) {
  const count = await counted(ledger, trial, attempt);
  const generation = await ledger.reserve(
    trial,
    attempt,
    {},
    count.dispatch_id,
  );
  await ledger.observe(generation, {
    outcome: "failed",
    usage: unknownUsage(),
    error_code: "cancelled",
    output: null,
  });
  mock.timers.tick(ledger.config.timeout_ms + 1);
  return generation;
}

async function remainingSetup(interveningGeneration = false) {
  const { ledger: prior, old, approval: first } = await setup();
  await prior.authorizeGenerationContinuation(first);
  const [smoke, remaining] = first.approved_trials;
  if (interveningGeneration) await completed(prior, smoke.trial_id);
  const second = await timedOut(
    prior,
    smoke.trial_id,
    interveningGeneration ? 2 : 1,
  );
  await prior.close();
  const ledger = await acquire(prior.config, prior.directory);
  const approval: RemainingReview = {
    ...(await approvalFor(ledger, second)),
    schema_version: 2,
    purpose: "remaining_retrieval_smoke",
    authorization_basis:
      "Controlled single remaining review with both unknowns retained.",
    source: { ...first.source, head: "f".repeat(40) },
    plan_digest: first.plan_digest,
    previous_dispatch_id: old.dispatch_id,
    previous_receipt_sha256: sha(
      await readFile(receiptPath(ledger, old.dispatch_id)),
    ),
    approved_trials: [remaining],
    timeout_ms: 90_000,
    max_additional_requests: 4,
    max_additional_generations: 2,
    max_additional_reserved_microusd: 160_000,
  };
  return { ledger, first, old, second, approval, remaining };
}

test("remaining review permits only the unused trial and one correction without releasing either reservation", async () => {
  const { ledger, first, old, second, approval, remaining } =
    await remainingSetup();
  const blocked = [old.dispatch_id, second.dispatch_id];
  const before = await ledger.summary();
  expect(before.dispatch_blocker_ids).toEqual(blocked);
  expect(before.unknown_usage_reservation_microusd).toBe(80_400);
  await expect(ledger.authorizeGenerationContinuation(first)).rejects.toThrow();
  await ledger.authorizeGenerationContinuation(approval);
  expect((await ledger.summary()).dispatch_blocker_ids).toEqual([]);
  await expect(
    ledger.reserveCount(first.approved_trials[0].trial_id, 2, {}),
  ).rejects.toThrow();
  await expect(ledger.reserveCount("doc-unrelated", 1, {})).rejects.toThrow();
  await completed(ledger, remaining.trial_id, 1, 20_000);
  await completed(ledger, remaining.trial_id, 2, 20_000);
  const after = await ledger.summary();
  expect(after.unresolved_dispatch_ids).toEqual(blocked);
  expect(after.unknown_usage_reservation_microusd).toBe(
    before.unknown_usage_reservation_microusd,
  );
  expect(after.total_provider_requests).toBe(
    before.total_provider_requests + 4,
  );
  expect(after.committed_microusd).toBe(before.committed_microusd + 160_000);
  expect(after.observed_estimate_microusd).toBe(80_200);
  expect(sha(await readFile(receiptPath(ledger)))).toBe(
    approval.previous_receipt_sha256,
  );
  expect(
    JSON.parse(await readFile(receiptPath(ledger, second.dispatch_id), "utf8")),
  ).toEqual(approval);
  await ledger.close();
  const reopened = await acquire(ledger.config, ledger.directory);
  expect((await reopened.summary()).dispatch_blocker_ids).toEqual(blocked);
  await expect(
    reopened.reserveCount(remaining.trial_id, 3, {}),
  ).rejects.toThrow();
});

test("a remaining approval must bind the exact unused input, both timeouts, and original two-trial allocation", async () => {
  const { ledger, first, approval, remaining } = await remainingSetup();
  for (const change of [
    { previous_dispatch_id: approval.dispatch_id },
    { previous_receipt_sha256: "0".repeat(64) },
    { reservation_sha256: first.reservation_sha256 },
    { observation_sha256: first.observation_sha256 },
    { baseline_requests: first.baseline_requests },
    { source: { ...approval.source, dirty: true } },
    { plan_digest: "0".repeat(64) },
    { approved_trials: first.approved_trials },
    { approved_trials: [first.approved_trials[0]] },
    { approved_trials: [{ ...remaining, trial_id: "doc-fresh" }] },
    { approved_trials: [{ ...remaining, case_id: "missing-evidence" }] },
    { approved_trials: [{ ...remaining, context_digest: "1".repeat(64) }] },
    { timeout_ms: 90_001 },
    { max_additional_requests: 5 },
    { max_additional_generations: 3 },
    { max_additional_reserved_microusd: 160_001 },
  ]) {
    await expect(
      ledger.authorizeGenerationContinuation({
        ...approval,
        ...change,
      } as RemainingReview),
    ).rejects.toThrow();
  }
  expect((await ledger.summary()).total_provider_requests).toBe(4);
  expect(await readdir(resolve(ledger.directory, "continuations"))).toEqual([
    "call-002.json",
  ]);
  const intervening = await remainingSetup(true);
  await expect(
    intervening.ledger.authorizeGenerationContinuation(intervening.approval),
  ).rejects.toThrow();
});

test("an extended review still requires a fresh count and intact earlier receipt and generation records", async () => {
  const { ledger, approval, remaining } = await remainingSetup();
  await ledger.authorizeGenerationContinuation(approval);
  const count = await counted(ledger, remaining.trial_id);
  mock.timers.tick(30_001);
  await expect(
    ledger.reserve(remaining.trial_id, 1, {}, count.dispatch_id),
  ).rejects.toThrow();
  expect((await ledger.summary()).total_provider_requests).toBe(5);

  for (const target of [
    "first receipt",
    "second receipt",
    "first observation",
    "second observation",
  ]) {
    const run = await remainingSetup();
    await run.ledger.authorizeGenerationContinuation(run.approval);
    const record = target.startsWith("first") ? run.old : run.second;
    const path = target.endsWith("receipt")
      ? receiptPath(run.ledger, record.dispatch_id)
      : evidencePath(run.ledger, record, "observation");
    await writeFile(path, `${await readFile(path, "utf8")}\n`);
    await expect(
      run.ledger.reserveCount(run.remaining.trial_id, 1, {}),
    ).rejects.toThrow();
  }
});

test("a third timeout stays unknown and stops the remaining review before any correction", async () => {
  const { ledger, approval, remaining, old, second } = await remainingSetup();
  await ledger.authorizeGenerationContinuation(approval);
  const third = await timedOut(ledger, remaining.trial_id);
  mock.timers.tick(90_001);
  const stopped = await ledger.summary();
  expect(stopped.dispatch_blocker_ids).toEqual([third.dispatch_id]);
  expect(stopped.unresolved_dispatch_ids).toEqual([
    old.dispatch_id,
    second.dispatch_id,
    third.dispatch_id,
  ]);
  expect(stopped.unknown_usage_reservation_microusd).toBe(120_600);
  await expect(
    ledger.reserveCount(remaining.trial_id, 2, {}),
  ).rejects.toThrow();
  await expect(
    ledger.authorizeGenerationContinuation(approval),
  ).rejects.toThrow();
  expect((await ledger.summary()).total_provider_requests).toBe(6);
});
