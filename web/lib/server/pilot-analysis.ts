import Ajv2020 from "ajv/dist/2020.js";
import {
  pilotContext,
  pilotDigest,
  pilotDraftSchema,
  mappedDraftSchema,
  pilotRequestSchema,
  pilotResultSchema,
  validPilotDraft,
  validPilotEvidence,
  type PilotDraft,
  type PilotRequest,
  type PilotResult,
} from "../domain/pilot-analysis";
import { isConfigured, type LiveConfig } from "./live-config";
import { withAbort } from "./live-execution";
import { VisitorLimit, type PilotProvider } from "./live-provider";
import { visitorModel } from "./visitor-config";

const ajv = new Ajv2020({ strict: true, ownProperties: true });
const checkRequest = ajv.compile<PilotRequest>(pilotRequestSchema);
const checkDraft = ajv.compile<PilotDraft>(pilotDraftSchema);
const checkMapped = ajv.compile<PilotDraft>(mappedDraftSchema);
const checkResult = ajv.compile<PilotResult>(pilotResultSchema);
const respond = (body: unknown, status = 200) =>
  Response.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });

// handleLiveReview owns the request deadline. Only the validated projection
// can reach the visitor's single count/generation pair. No correction or retry.
export async function analyzePilot(
  value: unknown,
  signal: AbortSignal,
  config: LiveConfig,
  provider: PilotProvider,
) {
  const start = Date.now();
  if (!checkRequest(value) || !validPilotEvidence(value.evidence))
    return respond({ error: "invalid_request" }, 400);
  if (!isConfigured(config) || config.model !== visitorModel)
    return respond({ error: "unavailable" }, 503);

  const { request_id, evidence_sha256 } = value;
  const evidence = structuredClone(value.evidence);
  try {
    if ((await pilotDigest(evidence)) !== evidence_sha256)
      return respond({ error: "stale" }, 409);
    const output = await withAbort(signal, () =>
      provider({
        requestId: request_id,
        config,
        signal,
        evidenceDigest: evidence_sha256,
        pilotContext: pilotContext(evidence),
      }),
    );
    let draft: unknown;
    try {
      draft = JSON.parse(output.raw);
    } catch {
      return respond({ error: "invalid_answer" }, 422);
    }
    const validateDraft = evidence.targets ? checkMapped : checkDraft;
    if (!validateDraft(draft) || !validPilotDraft(draft, evidence))
      return respond({ error: "invalid_answer" }, 422);
    const result: unknown = {
      ...draft,
      request_id,
      version: value.version,
      evidence_sha256,
      model: output.model,
      elapsed_ms: Date.now() - start,
      usage: output.usage,
    };
    if (
      !checkResult(result) ||
      result.usage.input_tokens + result.usage.output_tokens !==
        result.usage.total_tokens
    )
      return respond({ error: "invalid_answer" }, 422);
    return respond(result);
  } catch (error) {
    if (error instanceof VisitorLimit)
      return respond({ error: error.reason }, 429);
    return signal.aborted
      ? respond({ error: "timeout" }, 504)
      : respond({ error: "unavailable" }, 502);
  }
}
