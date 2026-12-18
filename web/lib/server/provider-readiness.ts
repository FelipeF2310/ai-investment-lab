import { digest } from "./approved-packet";
import { providerPayload, type CountableInput } from "./live-provider";
import {
  boundedProviderText,
  providerDiagnostic,
  ProviderReadFault,
  readProviderDiagnostic,
  withProviderAbort,
  type ProviderDiagnostic,
} from "./provider-diagnostics";

type GenerationPayload = ReturnType<typeof providerPayload>;
export type CountPayload = Pick<
  GenerationPayload,
  "model" | "input" | "instructions" | "reasoning" | "text"
>;
export type PreparedRequest = {
  readonly payload: GenerationPayload;
  readonly payloadDigest: string;
  readonly countPayload: CountPayload;
};
export type ProviderInputCount = {
  payload_digest: string;
  input_tokens: number;
  counted_at: string;
  request_id: string | null;
};

export class CountProviderFault extends Error {
  constructor(
    public readonly code:
      "count_failed" | "invalid_count" | "count_mismatch" | "cancelled",
    public readonly diagnostic: ProviderDiagnostic,
  ) {
    super(code);
  }
}

function freeze<T>(value: T): T {
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

// Explicit supported projection from the Responses input-token endpoint.
// Generation-only controls remain in the digest but are not sent to counting.
// https://developers.openai.com/api/reference/resources/responses/subresources/input_tokens/methods/count
function project(payload: GenerationPayload): CountPayload {
  const supported = new Set([
    "model",
    "input",
    "instructions",
    "reasoning",
    "text",
    "store",
    "max_output_tokens",
    "service_tier",
  ]);
  if (Object.keys(payload).some((key) => !supported.has(key)))
    throw new CountProviderFault(
      "count_mismatch",
      providerDiagnostic("request_mismatch"),
    );
  return {
    model: payload.model,
    input: payload.input,
    instructions: payload.instructions,
    ...(payload.reasoning ? { reasoning: payload.reasoning } : {}),
    text: payload.text,
  };
}

export function buildCountedRequest(input: CountableInput): PreparedRequest {
  // Clone first: freezing must never mutate shared schema or caller state.
  const payload = freeze(structuredClone(providerPayload(input)));
  return freeze({
    payload,
    payloadDigest: digest(payload),
    countPayload: project(payload),
  });
}

export function assertCountedRequest(prepared: PreparedRequest): void {
  if (
    digest(prepared.payload) !== prepared.payloadDigest ||
    digest(prepared.countPayload) !== digest(project(prepared.payload))
  )
    throw new CountProviderFault(
      "count_mismatch",
      providerDiagnostic("request_mismatch"),
    );
}

// This transport does not reserve budget or dispatch generation. The campaign
// owner must persist a request slot before calling and apply its input ceiling
// to the returned observation (including a truthful over-limit count).
export async function countProviderInput(
  prepared: PreparedRequest,
  { apiKey, signal }: { apiKey: string; signal: AbortSignal },
  fetcher: typeof fetch = fetch,
): Promise<ProviderInputCount> {
  assertCountedRequest(prepared);
  if (signal.aborted)
    throw new CountProviderFault("cancelled", providerDiagnostic("cancelled"));
  let response: Response | undefined;
  try {
    response = await withProviderAbort(
      fetcher("https://api.openai.com/v1/responses/input_tokens", {
        method: "POST",
        redirect: "error",
        signal,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(prepared.countPayload),
      }),
      signal,
    );
    if (!response.ok) {
      const diagnostic = await readProviderDiagnostic(response, signal);
      throw new CountProviderFault(
        signal.aborted ? "cancelled" : "count_failed",
        diagnostic,
      );
    }
    const value: unknown = JSON.parse(
      await boundedProviderText(response, signal, 16_384),
    );
    if (
      !value ||
      typeof value !== "object" ||
      Array.isArray(value) ||
      !("object" in value) ||
      value.object !== "response.input_tokens" ||
      !("input_tokens" in value) ||
      typeof value.input_tokens !== "number" ||
      !Number.isSafeInteger(value.input_tokens) ||
      value.input_tokens < 0
    )
      throw new CountProviderFault(
        "invalid_count",
        providerDiagnostic("invalid_response", response),
      );
    assertCountedRequest(prepared);
    return {
      payload_digest: prepared.payloadDigest,
      input_tokens: value.input_tokens,
      counted_at: new Date().toISOString(),
      request_id: providerDiagnostic("invalid_response", response).request_id,
    };
  } catch (error) {
    if (error instanceof CountProviderFault) throw error;
    const category = signal.aborted
      ? "cancelled"
      : error instanceof ProviderReadFault
        ? error.category
        : response
          ? "invalid_response"
          : "network_error";
    throw new CountProviderFault(
      category === "cancelled"
        ? "cancelled"
        : response
          ? "invalid_count"
          : "count_failed",
      providerDiagnostic(category, response),
    );
  }
}
