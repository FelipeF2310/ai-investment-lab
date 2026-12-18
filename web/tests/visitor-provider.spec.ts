import { test, expect } from "@playwright/test";
import { loadApprovedPacket } from "../lib/server/approved-packet";
import { createLiveBinding } from "../lib/server/live-config";
import { handleLiveReview } from "../lib/server/live-endpoint";
import {
  visitorOrigin,
  visitorModel,
  visitorConfig,
} from "../lib/server/visitor-config";
import {
  visitorProvider,
  reservationMicros,
  type VisitorStore,
} from "../lib/server/visitor-provider";
import { type ProviderInput } from "../lib/server/live-provider";
import example from "../../data/example-reviews/quality-regression.json" with { type: "json" };

const config = visitorConfig(
  "test-only",
  "controlled instructions",
  "controlled repair",
);
const approved = loadApprovedPacket("quality-regression", "1.0")!;
type Snapshot = Awaited<ReturnType<VisitorStore["read"]>>;
const limits = { requests: 4, micros: 2 * reservationMicros };
function setup(allocation = limits) {
  let snapshot: Snapshot = {
    etag: "1",
    state: { version: 1, model: visitorModel, allocation, entries: [] },
  };
  const calls: string[] = [];
  const store: VisitorStore = {
    async read() {
      return structuredClone(snapshot);
    },
    async replace(state, etag) {
      if (snapshot.etag !== etag) throw Error("precondition failed");
      snapshot = {
        state: structuredClone(state),
        etag: String(Number(etag) + 1),
      };
      return snapshot.etag;
    },
  };
  const { provenance, packet_id, packet_version, schema_version, ...draft } =
    example;
  const transport: typeof fetch = async (url, options) => {
    const row = snapshot.state.entries.at(-1)!;
    const count = String(url).endsWith("/input_tokens");
    calls.push(count ? "count" : "generation");
    expect(row.phase).toBe(count ? "count_reserved" : "generation_reserved");
    const body = JSON.parse(String(options!.body));
    expect(body.model).toBe(visitorModel);
    const payload = JSON.parse(body.input[0].content[0].text);
    expect(payload.evidence_packet).toEqual(approved.packet);
    expect(payload.authored_review).toBeUndefined();
    expect(payload.review).toBeUndefined();
    if (count)
      return Response.json({
        object: "response.input_tokens",
        input_tokens: 4100,
      });
    expect(body.store).toBe(false);
    expect(body.max_output_tokens).toBe(4000);
    return Response.json({
      id: "controlled-" + calls.length,
      model: visitorModel,
      status: "completed",
      usage: { input_tokens: 4100, output_tokens: 900, total_tokens: 5000 },
      output: [
        {
          type: "message",
          content: [
            {
              type: "output_text",
              text: JSON.stringify(
                payload.correction ? draft : { bad: "controlled" },
              ),
            },
          ],
        },
      ],
    });
  };
  const input = (id = "request-1"): ProviderInput => ({
    requestId: id,
    approved,
    config,
    signal: new AbortController().signal,
  });
  return {
    calls,
    store,
    input,
    transport,
    read: () => snapshot,
    provider: () => visitorProvider(store, allocation, transport),
  };
}
const send = (
  provider: ReturnType<typeof visitorProvider>,
  extra: object = {},
) =>
  handleLiveReview(
    new Request(visitorOrigin + "/api/review", {
      method: "POST",
      headers: {
        origin: visitorOrigin,
        "Content-Type": "application/json",
        "X-Review-Request": "1",
      },
      body: JSON.stringify({
        request_version: "1.0",
        request_id: "controlled",
        binding: createLiveBinding(approved, config),
        ...extra,
      }),
    }),
    { provider, config },
  );

test("visitor endpoint uses the original packet, counts each attempt and reserves before both calls", async () => {
  const h = setup();
  for (const other of [
    { instructions: "untrusted" },
    { query: "private" },
    {
      binding: { ...createLiveBinding(approved, config), packet_id: "unknown" },
    },
  ]) {
    expect((await send(h.provider(), other)).ok).toBe(false);
  }
  expect(h.calls).toEqual([]);
  const response = await send(h.provider());
  const result = await response.json();
  expect(result.status).toBe("ready");
  expect(result.run.attempts).toHaveLength(2);
  expect(h.calls).toEqual(["count", "generation", "count", "generation"]);
  const rows = h.read().state.entries;
  expect(rows.map((row) => row.phase)).toEqual(["observed", "observed"]);
  expect(rows[1].payload).not.toBe(rows[0].payload);
  expect(JSON.stringify(rows)).not.toMatch(
    /test-only|untrusted|controlled|instructions/,
  );
});

test("separate instances cannot reserve the same last pair, replay a review, or exceed either ceiling", async () => {
  const h = setup();
  const outcomes = await Promise.allSettled([
    h.provider()(h.input("a")),
    h.provider()(h.input("b")),
  ]);
  expect(outcomes.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(h.calls).toEqual(["count", "generation"]);
  await expect(h.provider()(h.input("another"))).rejects.toThrow();
  h.read().state.entries[0].at -= 61_000;
  await expect(h.provider()(h.input("a"))).rejects.toThrow();
  expect(h.calls).toHaveLength(2);
  for (const cap of [
    { requests: 2, micros: limits.micros },
    { requests: 4, micros: reservationMicros },
  ]) {
    const last = setup(cap);
    await last.provider()(last.input());
    last.read().state.entries[0].at -= 61_000;
    await expect(last.provider()(last.input("next"))).rejects.toThrow();
    expect(last.calls).toHaveLength(2);
  }
});

test("missing, interrupted or incompatible accounting cannot dispatch another request", async () => {
  const h = setup();
  for (const denied of [
    { ...limits, requests: 6 },
    { ...limits, micros: 0 },
    { ...limits, requests: Infinity },
  ]) {
    await expect(
      visitorProvider(h.store, denied, h.transport)(h.input()),
    ).rejects.toThrow();
  }
  const broken = {
    ...h.store,
    replace: async () => {
      throw Error("offline");
    },
  };
  await expect(
    visitorProvider(broken, limits, h.transport)(h.input()),
  ).rejects.toThrow();
  const stopped = h.input();
  stopped.signal = AbortSignal.abort();
  await expect(h.provider()(stopped)).rejects.toThrow();
  expect(h.calls).toEqual([]);
  const lost: typeof fetch = async () => {
    throw new Error("unknown count outcome");
  };
  await expect(
    visitorProvider(h.store, limits, lost)(h.input()),
  ).rejects.toThrow();
  expect(h.read().state.entries[0].phase).toBe("count_reserved");
  h.read().state.entries[0].at -= 61_000;
  await expect(h.provider()(h.input("later"))).rejects.toThrow();
  expect(h.calls).toEqual([]);
});

test("a lost generation, unknown model or changed token usage stops without refund", async () => {
  for (const failure of ["lost", "model", "usage"]) {
    const h = setup();
    const send: typeof fetch = async (url, options) => {
      const response = await h.transport(url, options);
      const json = await response.json();
      if (!json.object) {
        if (failure === "lost") throw Error("network");
        if (failure === "model") json.model = "unexpected";
        if (failure === "usage") json.usage.input_tokens++;
      }
      return Response.json(json);
    };
    await expect(
      visitorProvider(h.store, limits, send)(h.input()),
    ).rejects.toThrow();
    expect(h.read().state.entries[0].phase).toBe("generation_reserved");
    h.read().state.entries[0].at -= 61_000;
    await expect(h.provider()(h.input("other"))).rejects.toThrow();
    expect(h.calls).toHaveLength(2);
  }
});

test("known rejections remain charged but release the gate after cooldown", async () => {
  for (const outcome of ["refused", "incomplete", "oversized"]) {
    const h = setup();
    const rejected: typeof fetch = async (url, options) => {
      const json = await (await h.transport(url, options)).json();
      if (json.object && outcome === "oversized") json.input_tokens = 20001;
      if (!json.object && outcome === "incomplete") json.status = "incomplete";
      if (!json.object && outcome === "refused")
        json.output[0].content = [{ type: "refusal", refusal: "controlled" }];
      return Response.json(json);
    };
    await expect(
      visitorProvider(h.store, limits, rejected)(h.input()),
    ).rejects.toThrow();
    const first = h.read().state.entries[0];
    expect(first.phase).toBe(
      outcome === "oversized" ? "count_rejected" : "observed",
    );
    expect(h.calls).toHaveLength(outcome === "oversized" ? 1 : 2);
    await expect(h.provider()(h.input("new"))).rejects.toMatchObject({
      reason: "cooldown",
    });
    first.at -= 61_000;
    await h.provider()(h.input("new"));
    await expect(h.provider()(h.input("third"))).rejects.toMatchObject({
      reason: "exhausted",
    });
  }
});
