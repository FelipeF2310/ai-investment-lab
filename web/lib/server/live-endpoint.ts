import { LIVE_TIMEOUT_MS, type LiveResult } from "../domain/live-review";
import {
  executeLiveReview,
  failureResult,
  withAbort,
  type ExecutionOptions,
} from "./live-execution";

const MAX_REQUEST_BYTES = 8_192;
async function requestBody(request: Request, signal: AbortSignal) {
  const reader = request.body?.getReader();
  if (!reader) throw new Error("Missing request body");
  const stop = () => {
    void reader.cancel().catch(() => {});
  };
  signal.addEventListener("abort", stop, { once: true });
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      if (signal.aborted) throw new Error("Aborted");
      const { done, value } = await withAbort(signal, () => reader.read());
      if (done) break;
      length += value.byteLength;
      if (length > MAX_REQUEST_BYTES) {
        stop();
        throw new Error("Body too large");
      }
      chunks.push(value);
    }
    const data = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
      data.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return JSON.parse(new TextDecoder().decode(data));
  } finally {
    signal.removeEventListener("abort", stop);
    reader.releaseLock();
  }
}
function responseFor(result: LiveResult) {
  const status =
    result.status === "ready"
      ? 200
      : {
          invalid_request: 400,
          binding_mismatch: 409,
          not_configured: 503,
          provider_error: 502,
          refused: 422,
          incomplete: 502,
          timeout: 504,
          cancelled: 499,
          invalid_output: 422,
          internal_error: 500,
        }[result.error.code];
  return Response.json(result, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
export async function handleLiveReview(
  request: Request,
  options: ExecutionOptions = {},
  answer?: (body: unknown, signal: AbortSignal) => Promise<Response>,
) {
  const deadlineAt = Date.now() + LIVE_TIMEOUT_MS;
  const invalid = () =>
    responseFor(failureResult("invalid-request", "invalid_request"));
  // Browser cross-origin requests cannot supply this header without a denied preflight.
  if (
    request.method !== "POST" ||
    request.headers.get("X-Review-Request") !== "1" ||
    request.headers.get("content-type")?.split(";")[0].trim() !==
      "application/json"
  )
    return invalid();
  const origin = request.headers.get("origin");
  // Next's internal request URL can normalize a loopback hostname. The browser's
  // Host/Origin pair is the boundary; forwarded-host headers are not consulted.
  const requestUrl = new URL(request.url);
  const expectedOrigin = `${requestUrl.protocol}//${request.headers.get("host") ?? requestUrl.host}`;
  if (
    !origin ||
    origin !== expectedOrigin ||
    request.headers.get("sec-fetch-site") === "cross-site"
  )
    return invalid();
  const length = request.headers.get("content-length");
  if (
    length !== null &&
    (!/^\d+$/.test(length) || Number(length) > MAX_REQUEST_BYTES)
  )
    return invalid();
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, LIVE_TIMEOUT_MS);
  const cancel = () => controller.abort();
  request.signal.addEventListener("abort", cancel, { once: true });
  options.signal?.addEventListener("abort", cancel, { once: true });
  if (request.signal.aborted || options.signal?.aborted) controller.abort();
  try {
    let value: unknown;
    try {
      value = await requestBody(request, controller.signal);
    } catch {
      return responseFor(
        failureResult(
          "invalid-request",
          timedOut
            ? "timeout"
            : controller.signal.aborted
              ? "cancelled"
              : "invalid_request",
        ),
      );
    }
    if (answer) return await answer(value, controller.signal);
    return responseFor(
      await executeLiveReview(value, {
        ...options,
        signal: controller.signal,
        deadlineAt,
      }),
    );
  } catch {
    return responseFor(failureResult("invalid-request", "internal_error"));
  } finally {
    clearTimeout(timer);
    request.signal.removeEventListener("abort", cancel);
    options.signal?.removeEventListener("abort", cancel);
    controller.abort();
  }
}
