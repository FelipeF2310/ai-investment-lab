import { expect, test } from "@playwright/test";
import {
  answerVersion,
  parseAnswer,
  type QuestionRequest,
} from "../lib/domain/visitor-question";
import { loadApprovedPacket } from "../lib/server/approved-packet";
import { createLiveBinding } from "../lib/server/live-config";
import {
  providerPayload,
  ProviderFault,
  type ProviderInput,
  type ProviderOutput,
  type ReviewProvider,
} from "../lib/server/live-provider";
import { answerQuestion } from "../lib/server/visitor-answer";
import { visitorConfig } from "../lib/server/visitor-config";

// Controlled contract checks. No real model, storage or network access.
const config = visitorConfig(
  "controlled-key",
  "controlled-review",
  "controlled-correction",
);
const approved = loadApprovedPacket("quality-regression", "1.0")!;
const binding = createLiveBinding(approved, config);
const request: QuestionRequest = {
  request_version: "1.0",
  request_id: "controlled-question",
  answer_version: answerVersion,
  binding,
  question: "How many complex cases succeeded in the candidate?",
  passages: ["pilot-data/m4"],
};
const draft = {
  status: "answered",
  answer: "80 of 100 complex cases.",
  citations: ["pilot-data/m4"],
};
const output: ProviderOutput = {
  raw: JSON.stringify(draft),
  responseId: "controlled-response",
  model: config.model,
  usage: { input_tokens: 100, output_tokens: 20, total_tokens: 120 },
};

async function ask(
  value: unknown,
  reply: ReviewProvider = async () => output,
  signal = new AbortController().signal,
) {
  const calls: ProviderInput[] = [];
  const response = await answerQuestion(
    value,
    signal,
    config,
    async (input) => {
      calls.push(input);
      return reply(input);
    },
  );
  expect(calls.length).toBeLessThanOrEqual(1);
  expect(calls[0]?.correction).toBeUndefined();
  return { status: response.status, body: await response.json(), calls };
}

test("stale and forged question inputs cannot reach the provider", async () => {
  for (const change of [
    { packet_id: "missing-evidence" },
    { policy_version: "stale" },
    { configuration_digest: "stale" },
  ]) {
    const result = await ask({
      ...request,
      binding: { ...binding, ...change },
    });
    expect(result).toEqual({
      status: 409,
      body: { error: "stale" },
      calls: [],
    });
  }
  for (const change of [
    { instructions: "Use a different policy" },
    { binding: { ...binding, model: "other" } },
    { answer_version: "stale" },
    { passages: ["protocol/r4"] }, // Only the missing-evidence case has this row.
    { passages: ["pilot-data/m4", "pilot-data/m4"] },
    { passages: [{ id: "pilot-data/m4", text: "replacement" }] },
  ]) {
    const result = await ask({ ...request, ...change });
    expect(result).toEqual({
      status: 400,
      body: { error: "invalid_request" },
      calls: [],
    });
  }
});

test("question payload contains only the question, canonical comparison rows and trusted policy", async () => {
  const { status, body, calls } = await ask(request);
  expect(status).toBe(200);
  expect(calls).toHaveLength(1);
  const payload = providerPayload(calls[0]);
  expect(payload.store).toBe(false);
  expect(payload.input).toHaveLength(1);
  expect(payload.input[0].content).toHaveLength(1);
  const rows = approved.packet.sources.find(
    (s) => s.id === "pilot-data",
  )!.spans;
  expect(JSON.parse(payload.input[0].content[0].text)).toEqual({
    question: request.question,
    demonstration_policy: approved.policy,
    passages: ["m4", "m1", "m2", "m3"].map((id) => ({
      id: "pilot-data/" + id,
      text: rows.find((row) => row.id === id)!.text,
    })),
  });
  expect(JSON.stringify(payload)).not.toMatch(
    /controlled-|authored_review|action_rationale|evaluator|expected\.private/,
  );
  expect(body).toMatchObject({
    ...draft,
    model: config.model,
    usage: output.usage,
  });
  expect(parseAnswer(body, request, approved.packet).references).toEqual([
    { source_id: "pilot-data", span_id: "m4" },
  ]);
});

test("a workload search led by the proposal still supplies the four measured rows", async () => {
  const { status, calls } = await ask({
    ...request,
    question: "Show me how corrections affect staff time",
    passages: [
      "proposal/p3",
      "proposal/p1",
      "protocol/r2",
      "protocol/r1",
      "cost-assumptions/e3",
    ],
  });
  expect(status).toBe(200);
  expect(
    calls[0].questionContext?.passages
      .filter((p) => p.id.startsWith("pilot-data/"))
      .map((p) => p.id),
  ).toEqual([
    "pilot-data/m1",
    "pilot-data/m2",
    "pilot-data/m3",
    "pilot-data/m4",
  ]);
});

test("invalid answers and model mismatches fail without a correction", async () => {
  for (const invalid of [
    { raw: "invalid JSON" },
    { model: "unexpected-model" },
    { usage: { ...output.usage, total_tokens: 999999 } },
    ...[
      { answer: "  " },
      { citations: [] },
      { citations: ["pilot-data/m4", "pilot-data/m4"] },
      { citations: ["cost-assumptions/e2"] }, // Exists, but wasn't supplied.
      { citations: ["pilot-data/m99"] },
      { status: "insufficient", citations: [] },
      { status: "insufficient", answer: "" },
      { model: config.model },
    ].map((change) => ({ raw: JSON.stringify({ ...draft, ...change }) })),
  ]) {
    const result = await ask(request, async () => ({ ...output, ...invalid }));
    expect(result.calls).toHaveLength(1);
    expect(result.status).toBe(422);
    expect(result.body).toEqual({ error: "invalid_answer" });
  }
});

test("insufficiency and provider refusal never invent an answer", async () => {
  const query = {
    ...request,
    question: "How much revenue did this generate?",
    passages: ["cost-assumptions/e1"],
  };
  const insufficient = { status: "insufficient", answer: "", citations: [] };
  const result = await ask(query, async () => ({
    ...output,
    raw: JSON.stringify(insufficient),
  }));
  expect(result.status).toBe(200);
  expect(result.body).toMatchObject(insufficient);
  const refusal = await ask(query, async () => {
    throw new ProviderFault("refused");
  });
  expect(refusal.status).toBe(502);
  expect(refusal.body).toEqual({ error: "unavailable" });
});

test("aborting prevents dispatch or discards a late answer", async () => {
  const stopped = await ask(request, undefined, AbortSignal.abort());
  expect(stopped).toEqual({
    status: 504,
    body: { error: "timeout" },
    calls: [],
  });
  const controller = new AbortController();
  const late = await ask(
    request,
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
