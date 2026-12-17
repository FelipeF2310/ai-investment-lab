import Ajv2020 from "ajv/dist/2020.js";
import {
  answerDraftSchema,
  questionSchema,
  answerResultSchema,
  evidenceForQuestion,
  validAnswer,
  answerVersion,
  type QuestionRequest,
  type Answer,
} from "../domain/visitor-question";
import { sameLiveBinding } from "../domain/live-review";
import {
  createLiveBinding,
  isConfigured,
  type LiveConfig,
} from "./live-config";
import { loadApprovedPacket } from "./approved-packet";
import { withAbort } from "./live-execution";
import { VisitorLimit, type ReviewProvider } from "./live-provider";

const ajv = new Ajv2020({ strict: true });
const checkRequest = ajv.compile<QuestionRequest>(questionSchema);
const checkDraft = ajv.compile<Answer>(answerDraftSchema);
const checkResult = ajv.compile(answerResultSchema);
const respond = (body: unknown, status = 200) =>
  Response.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });

// This operation uses the visitor function's origin, size, timeout and reservation
// gates. No correction, decision, review history or evaluator context.
export async function answerQuestion(
  value: unknown,
  signal: AbortSignal,
  config: LiveConfig,
  provider: ReviewProvider,
) {
  const start = Date.now();
  if (
    !checkRequest(value) ||
    value.question.trim() !== value.question ||
    !value.question
  )
    return respond({ error: "invalid_request" }, 400);
  const { binding, request_id, question } = value;
  if (!isConfigured(config)) return respond({ error: "unavailable" }, 503);
  const approved = loadApprovedPacket(
    binding.packet_id,
    binding.packet_version,
  );
  if (
    !approved ||
    !sameLiveBinding(binding, createLiveBinding(approved, config))
  )
    return respond({ error: "stale" }, 409);
  let passages;
  try {
    passages = evidenceForQuestion(approved.packet, value).map(
      ({ id, text }) => ({ id, text }),
    );
  } catch {
    return respond({ error: "invalid_request" }, 400);
  }
  const questionContext = { question, passages };
  try {
    const output = await withAbort(signal, () =>
      provider({
        requestId: request_id,
        config,
        approved,
        signal,
        questionContext,
      }),
    );
    let draft: unknown;
    try {
      draft = JSON.parse(output.raw);
    } catch {
      return respond({ error: "invalid_answer" }, 422);
    }
    if (
      !checkDraft(draft) ||
      !validAnswer(
        draft,
        passages.map((row) => row.id),
      )
    )
      return respond({ error: "invalid_answer" }, 422);
    const result = {
      ...draft,
      request_id,
      binding,
      answer_version: answerVersion,
      model: output.model,
      usage: output.usage,
      elapsed_ms: Date.now() - start,
    };
    if (
      !checkResult(result) ||
      Number(output.usage.input_tokens) + Number(output.usage.output_tokens) !==
        output.usage.total_tokens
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
