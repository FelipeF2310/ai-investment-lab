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
  allocation: { micros: 140000, requests: 2 },
  entries: [],
};
let revision = 1;
let events = [];
agent
  .get(new URL(blob).origin)
  .intercept({ path: new URL(blob).pathname + "?cache=0", method: "GET" })
  .reply(() => {
    events.push("read");
    return {
      statusCode: 200,
      data: JSON.stringify(ledger),
      responseOptions: {
        headers: {
          etag: String(revision),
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
    const value = JSON.parse(opts.body);
    const tag = opts.headers["x-if-match"];
    if (tag !== String(revision))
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
        etag: String(++revision),
      },
    };
  })
  .persist();
globalThis.fetch = async (target, options) => {
  const addr = String(target);
  if (addr === blob + "?cache=0") {
    events.push("read");
    return Response.json(ledger, { headers: { etag: String(revision) } });
  }
  if (addr === "https://api.openai.com/v1/responses/input_tokens") {
    events.push("controlled-count");
    return Response.json({
      object: "response.input_tokens",
      input_tokens: 100,
    });
  }
  if (addr === "https://api.openai.com/v1/responses") {
    events.push("controlled-generation");
    return Response.json({
      id: "controlled-response",
      model,
      status: "completed",
      usage: { input_tokens: 100, output_tokens: 100, total_tokens: 200 },
      output: [
        {
          type: "message",
          content: [{ type: "output_text", text: JSON.stringify(draft) }],
        },
      ],
    });
  }
  throw Error("unexpected url");
};
process.env.AIL_VISITOR_REVIEW_KEY = "";
process.env.AIL_VISITOR_BLOB_TOKEN = "";
const { default: entry } = await import("../web/showcase/.visitor/review.mjs");
function send(origin = url) {
  return entry.fetch(
    new Request(url + "/api/review", {
      method: "POST",
      headers: {
        host: new URL(url).host,
        origin,
        "Content-Type": "application/json",
        "X-Review-Request": "1",
      },
      body: JSON.stringify({
        request_version: "1.0",
        request_id: "test-1",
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
  AIL_VISITOR_REQUEST_LIMIT: "2",
  AIL_VISITOR_BUDGET_MICROUSD: "140000",
});
assert.equal((await send("https://example.invalid")).status, 403);
const resp = await send();
const json = await resp.json();

assert.equal(json.status, "ready");
assert.equal(revision, 4);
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
]);
await agent.close();
console.info(
  "Controlled visitor bundle passed. No external model or storage requests.",
);
