export type DiagnosticCategory =
  | "authentication"
  | "access"
  | "invalid_parameter"
  | "rate_limit"
  | "provider_unavailable"
  | "http_error"
  | "network_error"
  | "cancelled"
  | "invalid_response"
  | "response_too_large"
  | "request_mismatch";

export type ProviderDiagnostic = {
  http_status: number | null;
  request_id: string | null;
  error_code: string | null;
  error_type: string | null;
  error_param: string | null;
  category: DiagnosticCategory;
};

const object = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

// Never retain arbitrary provider prose or arbitrary identifiers: either can
// echo request content or credentials. Unknown codes remain diagnosable by HTTP
// category/request ID without broadening the capture surface.
const safeCodes = new Set([
  "invalid_api_key",
  "invalid_request",
  "invalid_request_error",
  "invalid_parameter",
  "unsupported_parameter",
  "unsupported_value",
  "missing_required_parameter",
  "model_not_found",
  "model_not_available",
  "permission_denied",
  "insufficient_permissions",
  "insufficient_quota",
  "rate_limit_exceeded",
  "context_length_exceeded",
  "server_error",
  "internal_server_error",
  "service_unavailable",
  "billing_hard_limit_reached",
]);
const safeTypes = new Set([
  "invalid_request_error",
  "authentication_error",
  "permission_error",
  "rate_limit_error",
  "server_error",
  "api_error",
  "insufficient_quota",
]);
const safeParams = new Set([
  "model",
  "input",
  "instructions",
  "reasoning",
  "reasoning.effort",
  "text",
  "text.format",
  "text.format.schema",
  "text.format.name",
  "text.format.strict",
  "max_output_tokens",
  "store",
  "service_tier",
]);
const allowed = (value: unknown, values: Set<string>) =>
  typeof value === "string" && values.has(value) ? value : null;

export function providerDiagnostic(
  category: DiagnosticCategory,
  response?: Response,
  body?: unknown,
): ProviderDiagnostic {
  const error = object(object(body)?.error);
  const requestId = response?.headers.get("x-request-id");
  return {
    http_status: response?.status ?? null,
    request_id:
      requestId && /^req_[a-zA-Z0-9]{1,96}$/.test(requestId) ? requestId : null,
    error_code: allowed(error?.code, safeCodes),
    error_type: allowed(error?.type, safeTypes),
    error_param: allowed(error?.param, safeParams),
    category,
  };
}

export class ProviderReadFault extends Error {
  constructor(public readonly category: DiagnosticCategory) {
    super(category);
  }
}

// Race explicitly as well as passing the signal to fetch: callers and stream
// mocks need not implement cancellation themselves. No detached rejection leaks.
export async function withProviderAbort<T>(
  work: Promise<T>,
  signal: AbortSignal,
): Promise<T> {
  let stop: (() => void) | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        stop = () => reject(new ProviderReadFault("cancelled"));
        if (signal.aborted) stop();
        else signal.addEventListener("abort", stop, { once: true });
      }),
    ]);
  } finally {
    if (stop) signal.removeEventListener("abort", stop);
  }
}

export async function boundedProviderText(
  response: Response,
  signal: AbortSignal,
  maxBytes: number,
): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) throw new ProviderReadFault("invalid_response");
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      if (signal.aborted) throw new ProviderReadFault("cancelled");
      const { done, value } = await withProviderAbort(reader.read(), signal);
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) throw new ProviderReadFault("response_too_large");
      chunks.push(value);
    }
    if (signal.aborted) throw new ProviderReadFault("cancelled");
    const joined = new Uint8Array(bytes);
    let offset = 0;
    for (const chunk of chunks) {
      joined.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return new TextDecoder().decode(joined);
  } catch (error) {
    void reader.cancel().catch(() => {});
    if (error instanceof ProviderReadFault) throw error;
    throw new ProviderReadFault("network_error");
  } finally {
    reader.releaseLock();
  }
}

export async function readProviderDiagnostic(
  response: Response,
  signal: AbortSignal,
): Promise<ProviderDiagnostic> {
  const category: DiagnosticCategory =
    response.status === 401
      ? "authentication"
      : response.status === 403 || response.status === 404
        ? "access"
        : response.status === 400 || response.status === 422
          ? "invalid_parameter"
          : response.status === 429
            ? "rate_limit"
            : response.status >= 500
              ? "provider_unavailable"
              : "http_error";
  try {
    return providerDiagnostic(
      category,
      response,
      JSON.parse(await boundedProviderText(response, signal, 16_384)),
    );
  } catch {
    return providerDiagnostic(
      signal.aborted ? "cancelled" : category,
      response,
    );
  }
}
