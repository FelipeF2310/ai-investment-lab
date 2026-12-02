import { test, expect } from "@playwright/test";
import { loadApprovedPacket, digest } from "../lib/server/approved-packet";
import { loadLiveConfig } from "../lib/server/live-config";
import {
  modelDraftSchema,
  type ProviderInput,
} from "../lib/server/live-provider";
import {
  buildCountedRequest,
  countProviderInput,
  CountProviderFault,
  type PreparedRequest,
} from "../lib/server/provider-readiness";
import { readProviderDiagnostic } from "../lib/server/provider-diagnostics";

const input = (): ProviderInput => ({
  approved: loadApprovedPacket("quality-regression", "1.0")!,
  config: {
    ...loadLiveConfig({ NODE_ENV: "test" }),
    model: "gpt-6.2-sol",
    apiKey: "sk-test-SECRET-NEVER-CAPTURE",
    serviceTier: "default",
    reasoningEffort: "medium",
  },
  signal: new AbortController().signal,
});
const countResponse = (count = 123) =>
  Response.json(
    {
      object: "response.input_tokens",
      input_tokens: count,
    },
    { headers: { "x-request-id": "req_count123" } },
  );
const controlledFetch =
  (response: () => Response | Promise<Response>): typeof fetch =>
  async () =>
    response();
async function fault(work: Promise<unknown>): Promise<CountProviderFault> {
  try {
    await work;
  } catch (error) {
    expect(error).toBeInstanceOf(CountProviderFault);
    return error as CountProviderFault;
  }
  throw new Error("Expected count fault");
}

test("immutable count projection contains complete evidence/schema/reasoning and binds generation-only settings", async () => {
  const source = input(),
    prepared = buildCountedRequest(source);
  expect(prepared.countPayload).toEqual({
    model: "gpt-6.2-sol",
    input: prepared.payload.input,
    instructions: source.config.instructions,
    reasoning: { effort: "medium" },
    text: {
      format: {
        type: "json_schema",
        name: "evidence_review_draft",
        strict: true,
        schema: modelDraftSchema,
      },
    },
  });
  expect(Object.keys(prepared.countPayload).sort()).toEqual([
    "input",
    "instructions",
    "model",
    "reasoning",
    "text",
  ]);
  expect(prepared.payload.store).toBe(false);
  expect(prepared.payload.max_output_tokens).toBe(4000);
  expect(prepared.payload.service_tier).toBe("default");
  const original = JSON.stringify(prepared);
  source.config.instructions = "Changed instructions";
  source.approved.packet.claims[0].text = "Changed source";
  expect(JSON.stringify(prepared)).toBe(original);
  expect(Object.isFrozen(prepared.payload.text.format.schema.properties)).toBe(
    true,
  );
  expect(Object.isFrozen(prepared.payload.input[0].content)).toBe(true);
  expect(Object.isFrozen(modelDraftSchema)).toBe(false);
  const changed = input();
  changed.config.maxOutputTokens = 1000;
  const other = buildCountedRequest(changed);
  expect(other.countPayload).toEqual(prepared.countPayload);
  expect(other.payloadDigest).not.toBe(prepared.payloadDigest);
});

test("transport sends exact projection once with redirects rejected; observed counts may exceed campaign cap", async () => {
  const source = input(),
    prepared = buildCountedRequest(source);
  let calls = 0;
  const fetcher: typeof fetch = async (url, options) => {
    calls++;
    expect(url).toBe("https://api.openai.com/v1/responses/input_tokens");
    expect(options?.method).toBe("POST");
    expect(options?.redirect).toBe("error");
    expect(options?.signal).toBe(source.signal);
    expect(JSON.parse(String(options?.body))).toEqual(prepared.countPayload);
    return countResponse(20_001);
  };
  const result = await countProviderInput(
    prepared,
    { apiKey: source.config.apiKey, signal: source.signal },
    fetcher,
  );
  expect(calls).toBe(1);
  expect(result).toMatchObject({
    payload_digest: prepared.payloadDigest,
    input_tokens: 20_001,
    request_id: "req_count123",
  });
  expect(Number.isFinite(Date.parse(result.counted_at))).toBe(true);
});

test("correction has its own digest and count including original output/check errors", async () => {
  const source = input();
  const first = buildCountedRequest(source);
  source.correction = {
    original_output: "Controlled failed output",
    errors: [],
  };
  const correction = buildCountedRequest(source);
  expect(correction.payloadDigest).not.toBe(first.payloadDigest);
  expect(correction.countPayload.instructions).toContain(
    source.config.correctionInstructions,
  );
  expect(
    JSON.parse(correction.countPayload.input[0].content[0].text).correction,
  ).toEqual(source.correction);
  let calls = 0;
  const fetcher: typeof fetch = async (_url, options) => {
    calls++;
    const body = JSON.parse(String(options?.body));
    return countResponse(
      body.instructions === first.countPayload.instructions ? 100 : 120,
    );
  };
  const options = { apiKey: source.config.apiKey, signal: source.signal };
  expect((await countProviderInput(first, options, fetcher)).input_tokens).toBe(
    100,
  );
  expect(
    (await countProviderInput(correction, options, fetcher)).input_tokens,
  ).toBe(120);
  expect(calls).toBe(2);
});

test("mismatched digest/projection or newly unprojected input refuses before dispatch", async () => {
  const source = input(),
    original = buildCountedRequest(source);
  let calls = 0;
  const fetcher = controlledFetch(() => {
    calls++;
    return countResponse();
  });
  const badDigest = { ...original, payloadDigest: "stale" };
  const badSchema = structuredClone(original);
  badSchema.countPayload.text.format.schema.required.pop();
  const future = structuredClone(original);
  Object.assign(future.payload, { tools: [{ type: "web_search" }] });
  const unsupported = { ...future, payloadDigest: digest(future.payload) };
  for (const candidate of [badDigest, badSchema, unsupported]) {
    expect(
      (
        await fault(
          countProviderInput(
            candidate,
            { apiKey: source.config.apiKey, signal: source.signal },
            fetcher,
          ),
        )
      ).code,
    ).toBe("count_mismatch");
  }
  expect(calls).toBe(0);
});

test("payload changed while count is pending cannot yield bound evidence", async () => {
  const source = input();
  const mutable: PreparedRequest = structuredClone(buildCountedRequest(source));
  const fetcher = controlledFetch(() => {
    mutable.payload.max_output_tokens = 100;
    return countResponse();
  });
  expect(
    (
      await fault(
        countProviderInput(
          mutable,
          { apiKey: source.config.apiKey, signal: source.signal },
          fetcher,
        ),
      )
    ).code,
  ).toBe("count_mismatch");
});

for (const [name, value] of [
  ["wrong response kind", { object: "response", input_tokens: 3 }],
  ["negative count", { object: "response.input_tokens", input_tokens: -1 }],
  ["fraction", { object: "response.input_tokens", input_tokens: 1.5 }],
  [
    "unsafe integer",
    {
      object: "response.input_tokens",
      input_tokens: Number.MAX_SAFE_INTEGER + 1,
    },
  ],
  ["string count", { object: "response.input_tokens", input_tokens: "100" }],
  ["missing count", { object: "response.input_tokens" }],
  ["array", []],
] as const) {
  test(`rejects malformed count: ${name}`, async () => {
    const source = input();
    const result = await fault(
      countProviderInput(
        buildCountedRequest(source),
        { apiKey: source.config.apiKey, signal: source.signal },
        controlledFetch(() => Response.json(value)),
      ),
    );
    expect(result.code).toBe("invalid_count");
    expect(result.diagnostic.category).toBe("invalid_response");
  });
}

test("zero is valid and malformed/oversize transport responses are bounded safe failures", async () => {
  const source = input(),
    options = { apiKey: source.config.apiKey, signal: source.signal };
  expect(
    (
      await countProviderInput(
        buildCountedRequest(source),
        options,
        controlledFetch(() => countResponse(0)),
      )
    ).input_tokens,
  ).toBe(0);
  for (const [body, category] of [
    ["not JSON", "invalid_response"],
    ["X".repeat(16_385), "response_too_large"],
  ]) {
    const result = await fault(
      countProviderInput(
        buildCountedRequest(source),
        options,
        controlledFetch(() => new Response(body)),
      ),
    );
    expect(result.diagnostic.category).toBe(category);
    expect(result.message).not.toContain(body);
  }
});

for (const [status, category] of [
  [400, "invalid_parameter"],
  [401, "authentication"],
  [403, "access"],
  [404, "access"],
  [429, "rate_limit"],
  [503, "provider_unavailable"],
] as const) {
  test(`HTTP ${status} retains useful safe diagnostics without raw messages or retries`, async () => {
    const source = input();
    let calls = 0;
    const result = await fault(
      countProviderInput(
        buildCountedRequest(source),
        { apiKey: source.config.apiKey, signal: source.signal },
        controlledFetch(() => {
          calls++;
          return Response.json(
            {
              error: {
                message: source.config.apiKey,
                code: "unsupported_value",
                type: "invalid_request_error",
                param: "reasoning.effort",
              },
            },
            { status, headers: { "x-request-id": "req_safe123" } },
          );
        }),
      ),
    );
    expect(result.code).toBe("count_failed");
    expect(result.diagnostic).toEqual({
      http_status: status,
      category,
      request_id: "req_safe123",
      error_code: "unsupported_value",
      error_type: "invalid_request_error",
      error_param: "reasoning.effort",
    });
    expect(JSON.stringify(result)).not.toContain(source.config.apiKey);
    expect(calls).toBe(1);
  });
}

test("unrecognized or credential-like diagnostic fields and provider messages are omitted", async () => {
  const secret = input().config.apiKey;
  const response = Response.json(
    {
      error: {
        code: secret,
        type: "SECRET",
        param: "input." + secret,
        message: secret,
      },
    },
    { status: 401, headers: { "x-request-id": secret } },
  );
  const result = await readProviderDiagnostic(
    response,
    new AbortController().signal,
  );
  expect(result).toEqual({
    http_status: 401,
    category: "authentication",
    request_id: null,
    error_code: null,
    error_type: null,
    error_param: null,
  });
  const huge = await readProviderDiagnostic(
    new Response(secret.repeat(2000), { status: 429 }),
    new AbortController().signal,
  );
  expect(huge.category).toBe("rate_limit");
  expect(JSON.stringify(huge)).not.toContain(secret);
});

test("network exception text never escapes and no retry is attempted", async () => {
  const source = input();
  let calls = 0;
  const result = await fault(
    countProviderInput(
      buildCountedRequest(source),
      { apiKey: source.config.apiKey, signal: source.signal },
      controlledFetch(() => {
        calls++;
        throw new Error(`Authorization: Bearer ${source.config.apiKey}`);
      }),
    ),
  );
  expect(result.code).toBe("count_failed");
  expect(result.diagnostic.category).toBe("network_error");
  expect(JSON.stringify(result)).not.toContain(source.config.apiKey);
  expect(result.stack).not.toContain(source.config.apiKey);
  expect(calls).toBe(1);
});

test("abort before dispatch makes zero requests; abort during fetch and body terminates without retry", async () => {
  const source = input();
  for (const stage of ["before", "fetch", "body"] as const) {
    const controller = new AbortController();
    let calls = 0;
    if (stage === "before") controller.abort("private reason");
    const fetcher: typeof fetch = async () => {
      calls++;
      if (stage === "fetch") {
        queueMicrotask(() => controller.abort("private reason"));
        return new Promise<Response>(() => {});
      }
      return new Response(
        new ReadableStream(
          {
            pull() {
              controller.abort("private reason");
            },
          },
          { highWaterMark: 0 },
        ),
      );
    };
    const result = await fault(
      countProviderInput(
        buildCountedRequest(source),
        { apiKey: source.config.apiKey, signal: controller.signal },
        fetcher,
      ),
    );
    expect(result.code).toBe("cancelled");
    expect(result.diagnostic.category).toBe("cancelled");
    expect(calls).toBe(stage === "before" ? 0 : 1);
    expect(JSON.stringify(result)).not.toContain("private reason");
  }
});

test("an aborted error body retains HTTP status and terminates even when its stream does not complete", async () => {
  const controller = new AbortController();
  const response = new Response(
    new ReadableStream(
      {
        pull() {
          controller.abort();
        },
      },
      { highWaterMark: 0 },
    ),
    { status: 429, headers: { "x-request-id": "req_slow" } },
  );
  expect(
    await readProviderDiagnostic(response, controller.signal),
  ).toMatchObject({
    category: "cancelled",
    http_status: 429,
    request_id: "req_slow",
  });
});
