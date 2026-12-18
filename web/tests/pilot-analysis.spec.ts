import { expect, test } from "@playwright/test";
import { affirmRationale } from "../lib/domain/decision";
import {
  blankScenario,
  pilotRecord,
  reviewPilot,
} from "../lib/domain/pilot-review";
import { parsePilotCsv, PILOT_HEADERS } from "../lib/domain/pilot-csv";
import {
  parsePilotResult,
  pilotRequest,
  pilotVersion,
} from "../lib/domain/pilot-analysis";
import {
  ProviderFault,
  VisitorLimit,
  providerPayload,
  type PilotProvider,
  type ProviderOutput,
} from "../lib/server/live-provider";
import { analyzePilot } from "../lib/server/pilot-analysis";
import { visitorConfig } from "../lib/server/visitor-config";

// In-memory contract tests. No uploads, storage or model requests.
const config = visitorConfig("test-key", "example-review", "example-repair");
const draft = {
  analysis:
    "The pilot has no observed complex outcomes. The routine results cannot establish complex quality.",
  next_check: "Resolve the missing complex outcomes and check case mix.",
  citations: [
    "baseline-routine",
    "baseline-complex",
    "candidate-routine",
    "candidate-complex",
  ],
};
const output: ProviderOutput = {
  raw: JSON.stringify(draft),
  responseId: "private-provider-id",
  model: config.model,
  usage: { input_tokens: 100, output_tokens: 20, total_tokens: 120 },
};

function request() {
  return pilotRequest({
    comparable: null,
    rows: [
      {
        variant: "baseline",
        slice: "routine",
        eligible: 50,
        observed: 50,
        successful: 49,
      },
      {
        variant: "baseline",
        slice: "complex",
        eligible: 10,
        observed: 10,
        successful: 10,
      },
      {
        variant: "candidate",
        slice: "routine",
        eligible: 50,
        observed: 50,
        successful: 50,
      },
      {
        variant: "candidate",
        slice: "complex",
        eligible: 10,
        observed: 0,
        successful: 0,
      },
    ],
  });
}

async function run(
  value: unknown,
  reply: PilotProvider = async () => output,
  signal = new AbortController().signal,
  settings = config,
) {
  const calls: Parameters<PilotProvider>[0][] = [];
  const response = await analyzePilot(
    value,
    signal,
    settings,
    async (input) => {
      calls.push(input);
      return reply(input);
    },
  );
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(calls.length).toBeLessThanOrEqual(1);
  return { status: response.status, body: await response.json(), calls };
}

test("pilot consent, four distinct groups and count bounds are required before spending", async () => {
  const input = await request();
  const { evidence } = input;
  const { rows } = evidence;
  const replaceFirst = (change: object) => ({
    evidence: {
      ...evidence,
      rows: [{ ...rows[0], ...change }, ...rows.slice(1)],
    },
  });
  for (const invalid of [
    { consent: false },
    { consent: undefined },
    { version: "unknown" },
    { policy: "override" },
    { model: config.model },
    { title: "private initiative" },
    { evidence: { ...evidence, proposal: "private notes" } },
    { evidence: { ...evidence, rows: rows.slice(1) } },
    replaceFirst(rows[1]),
    replaceFirst({ human_minutes: 300 }),
    replaceFirst({ raw: "private row" }),
    replaceFirst({ eligible: 1_000_000_000_000 }),
    replaceFirst({ eligible: 0, observed: 0, successful: 0 }),
    replaceFirst({ observed: 51 }),
    replaceFirst({ observed: 48 }),
    replaceFirst({ successful: -1 }),
    replaceFirst({ successful: 1.5 }),
    replaceFirst({ successful: "1" }),
  ]) {
    expect(await run({ ...input, ...invalid })).toEqual({
      status: 400,
      body: { error: "invalid_request" },
      calls: [],
    });
  }
});

test("pilot consent is bound to both counts and case mix, with server-controlled configuration", async () => {
  const input = await request();
  const updated = structuredClone(input.evidence);
  updated.rows[0].successful--;
  for (const evidence of [updated, { ...input.evidence, comparable: true }]) {
    expect(await run({ ...input, evidence })).toEqual({
      status: 409,
      body: { error: "stale" },
      calls: [],
    });
  }
  for (const change of [{ enabled: false }, { model: "different-model" }]) {
    expect(
      await run(input, undefined, undefined, { ...config, ...change }),
    ).toEqual({
      status: 503,
      body: { error: "unavailable" },
      calls: [],
    });
  }
});

test("pilot context preserves unknown quality and keeps private identifiers out of model input", async () => {
  const input = await request();
  const { body, status, calls } = await run(input);
  expect(status).toBe(200);
  expect(calls).toHaveLength(1);
  const payload = providerPayload(calls[0]);
  expect(payload.store).toBe(false);
  const context = JSON.parse(payload.input[0].content[0].text);
  expect(context).toEqual(calls[0].pilotContext);
  expect(context.comparable).toBeNull();
  expect(context.quality.rows).toContainEqual(
    expect.objectContaining({
      metric_id: "candidate-complex",
      unresolved: 10,
      quality_rate: null,
      coverage_rate: 0,
    }),
  );
  expect(context.quality_gates).toContainEqual(
    expect.objectContaining({
      id: "case_mix",
      status: "unknown",
    }),
  );
  expect(JSON.stringify(payload)).not.toContain(input.request_id);
  expect(JSON.stringify(payload)).not.toContain(input.evidence_sha256);
  expect(JSON.stringify(payload)).not.toMatch(
    /test-key|example-review|example-repair|evidence_packet|authored_review|expected\.private/,
  );
  expect(body).toEqual({
    ...draft,
    request_id: input.request_id,
    version: pilotVersion,
    evidence_sha256: input.evidence_sha256,
    elapsed_ms: expect.any(Number),
    model: config.model,
    usage: output.usage,
  });
});

test("browser accepts only the response bound to this pilot request", async () => {
  const input = await request();
  const { body } = await run(input);
  expect(parsePilotResult(body, input)).toEqual(body);
  for (const change of [
    { version: "earlier" },
    { request_id: crypto.randomUUID() },
    { evidence_sha256: "a".repeat(64) },
    { model: "unapproved" },
    { usage: { ...output.usage, total_tokens: 121 } },
    { citations: [...draft.citations.slice(1), "candidate-routine"] },
  ]) {
    expect(() => parsePilotResult({ ...body, ...change }, input)).toThrow();
  }
});

test("pilot rejects invented sources, forged provenance and bad usage with no retries", async () => {
  const input = await request();
  for (const invalid of [
    { raw: "not JSON" },
    { model: "other-model" },
    { usage: { ...output.usage, total_tokens: 119 } },
    { usage: { input_tokens: null, output_tokens: 20, total_tokens: 20 } },
    ...[
      { analysis: "  " },
      { next_check: "" },
      { model: config.model },
      { decision: "expand" },
      { citations: draft.citations.slice(1) },
      { citations: [...draft.citations.slice(1), "candidate-complex"] },
      { citations: [...draft.citations.slice(1), "candidate-unlisted"] },
    ].map((change) => ({ raw: JSON.stringify({ ...draft, ...change }) })),
  ]) {
    const result = await run(input, async () => ({ ...output, ...invalid }));
    expect(result.calls).toHaveLength(1);
    expect(result.status).toBe(422);
    expect(result.body).toEqual({ error: "invalid_answer" });
  }
});

test("pilot passes through only safe limits, hides provider errors and discards late answers", async () => {
  const input = await request();
  for (const reason of ["cooldown", "pending", "exhausted"] as const) {
    const result = await run(input, async () => {
      throw new VisitorLimit(reason);
    });
    expect(result.status).toBe(429);
    expect(result.body).toEqual({ error: reason });
  }
  for (const error of [
    new ProviderFault("refused"),
    new Error("sensitive details"),
  ]) {
    const result = await run(input, async () => {
      throw error;
    });
    expect(result.status).toBe(502);
    expect(result.body).toEqual({ error: "unavailable" });
  }
  expect(await run(input, undefined, AbortSignal.abort())).toEqual({
    status: 504,
    body: { error: "timeout" },
    calls: [],
  });
  const controller = new AbortController();
  const late = await run(
    input,
    async () => {
      controller.abort();
      return output;
    },
    controller.signal,
  );
  expect(late.calls).toHaveLength(1);
  expect(late.status).toBe(504);
  expect(late.body).toEqual({ error: "timeout" });
});

test("the decision export rejects analysis from different counts even with valid references", async () => {
  const input = await request();
  const { body } = await run(input);
  const csv = parsePilotCsv(
    [
      PILOT_HEADERS.join(","),
      ...input.evidence.rows.map((row) =>
        [
          row.variant,
          row.slice,
          row.eligible,
          row.observed,
          row.successful,
          100,
          2,
          0,
          0,
        ].join(","),
      ),
    ].join("\n"),
  );
  const initiative = {
    title: "Example",
    proposal: "Expand?",
    success: "Correct routing",
    comparable: null,
  };
  const decision = {
    action: "revise" as const,
    rationale: "Scope is unclear",
    condition: "Complete measurements",
    owner: "Operations",
    reviewDate: "2027-01-20",
  };
  const exportReview = async (data: typeof csv) =>
    pilotRecord(
      await reviewPilot(initiative, data),
      blankScenario,
      decision,
      affirmRationale(decision.rationale, blankScenario, "rationale_updated"),
      body,
    );
  expect((await exportReview(csv)).ai_analysis?.result).toEqual(body);
  const changed = parsePilotCsv(
    [csv.header, ...csv.rows.map((row) => row.raw)]
      .join("\n")
      .replace("routine,50,50,49", "routine,50,50,43"),
  );
  await expect(exportReview(changed)).rejects.toThrow(/Unbound analysis/);
});
