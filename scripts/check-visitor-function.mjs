// Exercise the bundled handler, including the real SDK's conditional write
// header. The provider and storage here are controlled doubles in an isolated
// process. Neither transport can make network requests.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(new URL("../web/package.json", import.meta.url));
const { MockAgent, setGlobalDispatcher } = require("undici");
const agent = new MockAgent();
agent.disableNetConnect();
setGlobalDispatcher(agent);
const url = "https://ai-investment-lab-felipe.vercel.app";
const blob =
  "https://test.private.blob.vercel-storage.com/visitor-reviews/allowance-v1.json";
const { packet_id, packet_version, provenance, schema_version, ...draft } =
  JSON.parse(
    readFileSync("data/example-reviews/quality-regression.json", "utf8"),
  );
const binding = JSON.parse(
  readFileSync("web/showcase/out/index.txt", "utf8").match(
    /"liveBinding":(\{[^}]+\})/,
  )[1],
);
assert.equal(binding.packet_id, "quality-regression");
const model = "gpt-6.2-sol";
const ledger = {
  version: 1,
  model,
  allocation: { micros: 700000, requests: 10 },
  entries: [],
};
let revision = 1;
let events = [];
let counted;
let questionMode = false;
let pilotMode = false;
let guideMode;
const pilotDraft = {
  analysis: "Controlled comparison of the four groups.",
  next_check: "Inspect complex outcomes.",
  citations: [
    "baseline-routine",
    "baseline-complex",
    "candidate-routine",
    "candidate-complex",
  ],
};
// A larger journal can arrive compressed with a weak ETag. The Blob API
// accepts only the original strong revision for the conditional write.
let forceWeak = false;
function readTag(headers) {
  const identity = new Headers(headers).get("accept-encoding") === "identity";
  const tag = `"${revision}"`;
  return forceWeak || (questionMode && !identity) ? "W/" + tag : tag;
}
agent
  .get(new URL(blob).origin)
  .intercept({ path: new URL(blob).pathname + "?cache=0", method: "GET" })
  .reply((opts) => {
    events.push("read");
    return {
      statusCode: 200,
      data: JSON.stringify(ledger),
      responseOptions: {
        headers: {
          etag: readTag(opts.headers),
          "content-length": String(JSON.stringify(ledger).length),
        },
      },
    };
  })
  .persist();
agent
  .get("https://vercel.com")
  .intercept({ path: /^\/api\/blob\//, method: "PUT" })
  .reply((opts) => {
    if (forceWeak) events.push("unsafe-write");
    const value = JSON.parse(opts.body);
    const tag = opts.headers["x-if-match"];
    if (tag !== `"${revision}"`)
      return {
        statusCode: 412,
        data: { error: { code: "precondition_failed" } },
      };
    ledger.entries = value.entries;
    events.push("write:" + value.entries.at(-1).phase);
    return {
      statusCode: 200,
      data: {
        url: blob,
        pathname: "visitor-reviews/allowance-v1.json",
        etag: `"${++revision}"`,
      },
    };
  })
  .persist();
globalThis.fetch = async (target, options) => {
  const addr = String(target);
  if (addr === blob + "?cache=0") {
    events.push("read");
    return Response.json(ledger, {
      headers: { etag: readTag(options.headers) },
    });
  }
  if (addr === "https://api.openai.com/v1/responses/input_tokens") {
    events.push("controlled-count");
    counted = JSON.parse(options.body);
    return Response.json({
      object: "response.input_tokens",
      input_tokens: 100,
    });
  }
  if (addr === "https://api.openai.com/v1/responses") {
    events.push("controlled-generation");
    const payload = JSON.parse(options.body);
    for (const key of Object.keys(counted))
      assert.deepEqual(payload[key], counted[key]);
    assert.equal(payload.store, false);
    assert.equal(
      payload.text.format.name,
      guideMode ??
        (pilotMode
          ? "pilot_quality"
          : questionMode
            ? "case_answer"
            : "evidence_review_draft"),
    );
    if (guideMode) {
      const context = JSON.parse(payload.input[0].content[0].text);
      if (guideMode === "pilot_columns")
        assert.equal(context.columns[0].name, "TestColumn");
      else assert.equal(context.facts[0].candidate.coverage, 0.8);
    } else if (pilotMode) {
      const context = JSON.parse(payload.input[0].content[0].text);
      assert.deepEqual(Object.keys(context).sort(), [
        "comparable",
        "illustrative_policy",
        "quality",
        "quality_gates",
      ]);
      assert.equal(context.quality.rows[3].unresolved, 2);
      assert.equal(
        context.quality_gates.find((g) => g.id === "coverage:complex").status,
        "fail",
      );
      assert.equal(context.comparable, null);
    } else if (questionMode) {
      const selection = JSON.parse(payload.input[0].content[0].text);
      assert.deepEqual(Object.keys(selection).sort(), [
        "demonstration_policy",
        "passages",
        "question",
      ]);
      assert.equal(selection.question, "How did complex quality change?");
      assert.deepEqual(selection.passages.map((p) => p.id).sort(), [
        "pilot-data/m1",
        "pilot-data/m2",
        "pilot-data/m3",
        "pilot-data/m4",
      ]);
    }
    return Response.json({
      id: "controlled-response",
      model,
      status: "completed",
      usage: { input_tokens: 100, output_tokens: 100, total_tokens: 200 },
      output: [
        {
          type: "message",
          content: [
            {
              type: "output_text",
              text: JSON.stringify(
                guideMode
                  ? {
                      status: "answered",
                      answer: "Controlled guide response.",
                      citations:
                        guideMode === "pilot_columns" ? ["c0"] : ["overall"],
                      suggestions: [],
                    }
                  : pilotMode
                    ? pilotDraft
                    : questionMode
                      ? {
                          status: "answered",
                          answer: "Controlled comparison.",
                          citations: ["pilot-data/m2", "pilot-data/m4"],
                        }
                      : draft,
              ),
            },
          ],
        },
      ],
    });
  }
  throw Error("unexpected url");
};
process.env.AIL_VISITOR_REVIEW_KEY = "";
process.env.AIL_VISITOR_BLOB_TOKEN = "";
const { default: entry } = await import("../web/showcase/.visitor/review.mjs");
function send(origin = url, question = false, requestId = "test-1") {
  return entry.fetch(
    new Request(url + "/api/review", {
      method: "POST",
      headers: {
        host: new URL(url).host,
        origin,
        "Content-Type": "application/json",
        "X-Review-Request": "1",
        ...(question ? { "X-Evidence-Question": "1" } : {}),
      },
      body: JSON.stringify({
        request_version: "1.0",
        request_id: requestId,
        ...(question
          ? {
              answer_version: "case-answer-v1",
              question: "How did complex quality change?",
              passages: ["pilot-data/m4"],
            }
          : {}),
        binding,
      }),
    }),
  );
}
process.env.AIL_VISITOR_LIVE_ENABLED = "false";
assert.equal((await send()).status, 403);
Object.assign(process.env, {
  VERCEL_ENV: "production",
  AIL_VISITOR_REVIEW_KEY: "controlled-fake",
  AIL_VISITOR_LIVE_ENABLED: "true",
  AIL_VISITOR_BLOB_TOKEN: "vercel_blob_rw_test_controlled",
  AIL_VISITOR_REQUEST_LIMIT: "10",
  AIL_VISITOR_BUDGET_MICROUSD: "700000",
});
assert.equal((await send("https://example.invalid")).status, 403);
const resp = await send();
const json = await resp.json();

assert.equal(json.status, "ready");
assert.equal(revision, 4);
questionMode = true;
assert.equal((await send("https://example.invalid", true, "ask")).status, 403);
assert.deepEqual(await (await send(url, true, "ask")).json(), {
  error: "cooldown",
});
// Advance only the in-process mock clock for the next visitor.
ledger.entries[0].at -= 61_000;
// Even if an intermediary ignores identity, never strip W/ or write unconditionally.
forceWeak = true;
const before = events.length;
assert.equal((await send(url, true, "weak-tag")).status, 502);
assert.deepEqual(events.slice(before), ["read"]);
forceWeak = false;
const question = await send(url, true, "ask");
assert.equal(
  question.status,
  200,
  "A growing journal must still accept questions",
);
const answered = await question.json();
assert.equal(answered.status, "answered");
assert.deepEqual(answered.citations, ["pilot-data/m2", "pilot-data/m4"]);
assert.equal(ledger.entries.length, 2);
assert.equal(revision, 7);
// A CSV analysis uses the same reservation and cooldown. The public client
// projection is reconstructed here from entirely synthetic group counts.
pilotMode = true;
const { pilotRequest } = require("../web/showcase/.visitor/pilot.cjs");
const comparison = await pilotRequest({
  comparable: null,
  rows: pilotDraft.citations.map((id, i) => {
    const [variant, slice] = id.split("-");
    return {
      variant,
      slice,
      eligible: 20,
      observed: i === 3 ? 18 : 20,
      successful: i === 3 ? 16 : 20,
    };
  }),
});
function pilot(body = comparison, headers = {}) {
  return entry.fetch(
    new Request(url + "/api/review", {
      method: "POST",
      headers: {
        host: new URL(url).host,
        origin: url,
        "content-type": "application/json",
        "X-Review-Request": "1",
        "X-Pilot-Analysis": "1",
        ...headers,
      },
      body: JSON.stringify(body),
    }),
  );
}
const checkpoint = events.length;
assert.equal((await pilot({ ...comparison, consent: false })).status, 400);
assert.equal(
  (await pilot({ ...comparison, initiative: "private text" })).status,
  400,
);
assert.equal(
  (await pilot(comparison, { "X-Evidence-Question": "1" })).status,
  400,
);
assert.equal(
  (await pilot(comparison, { origin: "https://example.invalid" })).status,
  403,
);
assert.equal(events.length, checkpoint);
assert.deepEqual(await (await pilot()).json(), { error: "cooldown" });
ledger.entries[1].at -= 61_000;
const compared = await pilot();
assert.equal(compared.status, 200);
const analysis = await compared.json();
assert.equal(analysis.evidence_sha256, comparison.evidence_sha256);
assert.equal(analysis.request_id, comparison.request_id);
assert.deepEqual(analysis.citations, pilotDraft.citations);
assert.equal(ledger.entries.length, 3);
assert.equal(ledger.entries.at(-1).packet, comparison.evidence_sha256);
assert.doesNotMatch(
  JSON.stringify(ledger),
  /successful|eligible|Controlled comparison|private text/,
);
// Both guide modes use the existing controlled ledger and exact-count path.
const { guideRequest } = require("../web/showcase/.visitor/guide.cjs");
const baseCounts = { eligible: 10, observed: 10, successful: 8, minutes: null };
const setup = await guideRequest({
  kind: "setup",
  records: 10,
  columns: ["TestColumn", "Result"].map((name, i) => ({
    name,
    id: "c" + i,
    kind: "text",
    truncated: false,
    distinct: 2,
    missing: 0,
  })),
});
const followup = await guideRequest({
  kind: "followup",
  comparable: null,
  question: "What is coverage?",
  purpose: "",
  previous: "",
  omittedPeriods: 0,
  targets: { floor: 95, decline: 2, coverage: 98 },
  facts: [
    {
      id: "overall",
      label: "",
      baseline: baseCounts,
      candidate: { ...baseCounts, observed: 8 },
    },
  ],
});
for (const [mode, body] of [
  ["pilot_columns", setup],
  ["pilot_followup", followup],
]) {
  guideMode = mode;
  const before = events.length;
  assert.equal((await pilot({ ...body, consent: false })).status, 400);
  assert.equal(
    (await pilot({ ...body, evidence_sha256: "d".repeat(64) })).status,
    409,
  );
  assert.equal(events.length, before);
  assert.deepEqual(await (await pilot(body)).json(), { error: "cooldown" });
  ledger.entries.at(-1).at -= 61_000;
  const res = await pilot(body);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).evidence_sha256, body.evidence_sha256);
  assert.doesNotMatch(
    JSON.stringify(ledger),
    /TestColumn|What is coverage|Controlled guide/,
  );
}
assert.deepEqual(await (await pilot(followup)).json(), { error: "exhausted" });
assert.deepEqual(await (await pilot()).json(), { error: "exhausted" });
const second = await send();
const failure = await second.json();
assert.match(failure.error.message, /allowance/);
assert.deepEqual(events, [
  "read",
  "write:count_reserved",
  "controlled-count",
  "write:generation_reserved",
  "controlled-generation",
  "write:observed",
  "read",
  "read",
  "read",
  "write:count_reserved",
  "controlled-count",
  "write:generation_reserved",
  "controlled-generation",
  "write:observed",
  "read",
  "read",
  "write:count_reserved",
  "controlled-count",
  "write:generation_reserved",
  "controlled-generation",
  "write:observed",
  ...Array(2)
    .fill([
      "read",
      "read",
      "write:count_reserved",
      "controlled-count",
      "write:generation_reserved",
      "controlled-generation",
      "write:observed",
    ])
    .flat(),
  "read",
  "read",
  "read",
]);
await agent.close();
console.info(
  "Controlled visitor bundle passed. No external model or storage requests.",
);
