import { get, put } from "@vercel/blob";
import { digest } from "./approved-packet";
import { visitorModel } from "./visitor-config";
import { buildCountedRequest, countProviderInput } from "./provider-readiness";
import {
  ProviderFault,
  VisitorLimit,
  type ProviderOutput,
  openAIProvider,
  type CountedProvider,
} from "./live-provider";
import { LIVE_MAX_OUTPUT_TOKENS, LIVE_TIMEOUT_MS } from "../domain/live-review";

// A pair reserves one count and one generation before any dispatch. No
// refunds on failure. Reserve $5/M for every input token (including cache
// writes) and $10/M for output at the pinned model's standard tier.
const maxInput = 20_000;
export const reservationMicros = maxInput * 5 + LIVE_MAX_OUTPUT_TOKENS * 10;
const path = "visitor-reviews/allowance-v1.json";
type Allocation = { requests: number; micros: number };
type Entry = {
  request: string;
  packet: string;
  payload: string;
  at: number;
  kind: "initial" | "correction";
  phase:
    "count_reserved" | "generation_reserved" | "observed" | "count_rejected";
  outcome?: "returned" | "refused" | "incomplete";
  input?: number;
  output?: number;
  response?: string;
};
type Journal = {
  version: 1;
  model: string;
  allocation: Allocation;
  entries: Entry[];
};
export type VisitorStore = {
  read: (signal: AbortSignal) => Promise<{ state: Journal; etag: string }>;
  replace: (
    state: Journal,
    etag: string,
    signal: AbortSignal,
  ) => Promise<string>;
};

export function privateStore(token: string): VisitorStore {
  return {
    async read(signal) {
      const item = await get(path, {
        access: "private",
        useCache: false,
        // Compression can turn the stored revision into a weak ETag. Read
        // the original bytes so If-Match protects the exact journal we saw.
        headers: { "Accept-Encoding": "identity" },
        token,
        abortSignal: signal,
      });
      if (
        item?.statusCode !== 200 ||
        !item.blob.etag ||
        item.blob.etag.startsWith("W/") ||
        item.blob.size > 64_000
      )
        throw new Error("Visitor ledger unavailable");
      return {
        state: (await new Response(item.stream).json()) as Journal,
        etag: item.blob.etag,
      };
    },
    async replace(state, etag, signal) {
      if (!etag) throw new Error("No visitor ledger revision");
      const item = await put(path, JSON.stringify(state), {
        access: "private",
        token,
        allowOverwrite: true,
        addRandomSuffix: false,
        ifMatch: etag,
        contentType: "application/json",
        abortSignal: signal,
      });
      if (!item.etag || item.etag === etag)
        throw new Error("Visitor ledger write unconfirmed");
      return item.etag;
    },
  };
}
function requireGate(condition: unknown): asserts condition {
  if (!condition) throw new ProviderFault("not_configured");
}
const validHash = (value: string) => /^[a-f\d]{64}$/.test(value);
function within(value: unknown, maximum: number): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value > 0 &&
    value <= maximum
  );
}

// The journal is provisioned once, outside request handling. Never recreate
// missing state or let retries, deployments or per-instance memory reset it.
export function visitorProvider(
  store: VisitorStore,
  limits: Allocation,
  transport: typeof fetch = fetch,
): CountedProvider {
  let initial: string | undefined;
  return async (input) => {
    const { config, signal, requestId } = input;
    const evidenceDigest =
      "evidenceDigest" in input
        ? input.evidenceDigest
        : input.approved.evidenceDigest;
    requireGate(
      requestId &&
        !input.documentContext &&
        !signal.aborted &&
        config.model === visitorModel &&
        config.reasoningEffort === "medium" &&
        config.serviceTier === "default" &&
        config.timeoutMs === LIVE_TIMEOUT_MS &&
        config.maxOutputTokens === LIVE_MAX_OUTPUT_TOKENS,
    );
    const prepared = buildCountedRequest(input);
    const { state, etag } = await store.read(signal);
    requireGate(
      within(limits.requests, 60) &&
        within(limits.micros, 5_000_000) &&
        state.version === 1 &&
        state.model === visitorModel &&
        state.allocation.requests === limits.requests &&
        state.allocation.micros === limits.micros &&
        Array.isArray(state.entries),
    );
    const rows = state.entries;
    if (
      (rows.length + 1) * 2 > limits.requests ||
      (rows.length + 1) * reservationMicros > limits.micros
    )
      throw new VisitorLimit("exhausted");
    if (
      rows.some(
        (e) =>
          e.phase === "count_reserved" || e.phase === "generation_reserved",
      )
    )
      throw new VisitorLimit("pending");
    // An indeterminate count/generation or interrupted commit closes the gate.
    requireGate(
      rows.every(
        (e) =>
          validHash(e.request) &&
          validHash(e.payload) &&
          validHash(e.packet) &&
          within(e.at, Date.now()) &&
          (e.phase === "count_rejected"
            ? within(e.input, Number.MAX_SAFE_INTEGER) && e.input > maxInput
            : e.phase === "observed" &&
              validHash(e.response ?? "") &&
              within(e.input, maxInput) &&
              within(e.output, LIVE_MAX_OUTPUT_TOKENS) &&
              ["returned", "refused", "incomplete"].includes(
                e.outcome ?? "",
              )) &&
          ["initial", "correction"].includes(e.kind),
      ),
    );
    const request = digest(requestId);
    const last = rows.at(-1);
    if (input.correction) {
      requireGate(
        initial &&
          last?.payload === initial &&
          last.request === request &&
          last.packet === evidenceDigest &&
          last.kind === "initial",
      );
    } else {
      // One new review per minute globally. Corrections share the original ticket.
      requireGate(!initial && !rows.some((row) => row.request === request));
      if (last && Date.now() - last.at < 60_000)
        throw new VisitorLimit("cooldown");
    }
    const entry: Entry = {
      request,
      packet: evidenceDigest,
      payload: prepared.payloadDigest,
      at: Date.now(),
      kind: input.correction ? "correction" : "initial",
      phase: "count_reserved",
    };
    rows.push(entry);
    signal.throwIfAborted();
    let current = await store.replace(state, etag, signal);
    signal.throwIfAborted();
    const count = await countProviderInput(
      prepared,
      { apiKey: config.apiKey, signal },
      transport,
    );
    requireGate(
      count.payload_digest === entry.payload &&
        within(count.input_tokens, Number.MAX_SAFE_INTEGER),
    );
    entry.input = count.input_tokens;
    if (entry.input > maxInput) {
      entry.phase = "count_rejected";
      await store.replace(state, current, signal);
      throw new ProviderFault("invalid_request");
    }
    entry.phase = "generation_reserved";
    current = await store.replace(state, current, signal);
    signal.throwIfAborted();
    requireGate(Date.now() - Date.parse(count.counted_at) < LIVE_TIMEOUT_MS);
    let result: ProviderOutput | undefined;
    let failure: ProviderFault | undefined;
    try {
      result = await openAIProvider(transport, prepared.payload)(input);
      entry.outcome = "returned";
    } catch (error) {
      if (
        !(error instanceof ProviderFault) ||
        (error.code !== "refused" && error.code !== "incomplete")
      )
        throw error;
      failure = error;
      entry.outcome = error.code;
    }
    const observation = result ?? failure?.observation;
    requireGate(observation?.usage && observation.responseId);
    const { input_tokens, output_tokens, total_tokens } = observation.usage;
    requireGate(
      observation.model === visitorModel &&
        input_tokens === entry.input &&
        within(output_tokens, LIVE_MAX_OUTPUT_TOKENS) &&
        total_tokens === input_tokens + output_tokens,
    );
    entry.output = output_tokens;
    entry.response = digest(observation.responseId);
    entry.phase = "observed";
    await store.replace(state, current, signal);
    if (!result) throw failure;
    if (!input.correction) initial = entry.payload;
    return result;
  };
}
