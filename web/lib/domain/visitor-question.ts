import type { Packet, SourceRef } from "./index";
import {
  liveRequestSchema,
  sameLiveBinding,
  type LiveRequest,
} from "./live-review";
import { validateAnswer } from "./live-validation";

export const answerVersion = "case-answer-v1";
export const answerModel = "gpt-6.2-sol";
export type QuestionRequest = LiveRequest & {
  answer_version: typeof answerVersion;
  question: string;
  passages: string[];
};
export type Answer = {
  status: "answered" | "insufficient";
  answer: string;
  citations: string[];
};
export type AnswerResult = Answer & {
  request_id: string;
  answer_version: string;
  binding: LiveRequest["binding"];
  model: string;
  elapsed_ms: number;
  usage: { input_tokens: number; output_tokens: number; total_tokens: number };
};

const object = (properties: Record<string, unknown>) => ({
  type: "object",
  required: Object.keys(properties),
  additionalProperties: false,
  properties,
});
const identity = {
  ...liveRequestSchema.properties,
  answer_version: { const: answerVersion },
};
const passage = {
  type: "string",
  pattern: "^[a-z0-9-]+/[a-z0-9-]+$",
  maxLength: 80,
};
export const questionSchema = object({
  ...identity,
  question: {
    type: "string",
    minLength: 1,
    maxLength: 200,
    pattern: "^[^\\u0000-\\u001F\\u007F]+$",
  },
  passages: {
    type: "array",
    items: passage,
    minItems: 1,
    maxItems: 5,
    uniqueItems: true,
  },
});
const answerFields = {
  status: { type: "string", enum: ["answered", "insufficient"] },
  answer: { type: "string", maxLength: 1200 },
  citations: { type: "array", items: passage, maxItems: 10 },
};
export const answerDraftSchema = object(answerFields);
const tokens = { type: "integer", minimum: 1 };
export const answerResultSchema = object({
  ...answerFields,
  answer_version: identity.answer_version,
  request_id: identity.request_id,
  binding: identity.binding,
  model: { const: answerModel },
  elapsed_ms: { type: "integer", minimum: 0 },
  usage: object({
    input_tokens: tokens,
    output_tokens: tokens,
    total_tokens: tokens,
  }),
});

export const passageKey = (ref: SourceRef) => ref.source_id + "/" + ref.span_id;

// Hydrate only packet-owned text. Bring comparison rows together so an
// aggregate claim cannot hide a missing denominator or a subgroup regression.
export function evidenceForQuestion(packet: Packet, request: QuestionRequest) {
  const available = new Map(
    packet.sources.flatMap((s) =>
      s.spans.map(
        (span) =>
          [
            s.id + "/" + span.id,
            {
              id: s.id + "/" + span.id,
              text: span.text,
              ref: { source_id: s.id, span_id: span.id },
            },
          ] as const,
      ),
    ),
  );
  if (!request.passages.every((id) => available.has(id)))
    throw Error("Unrecognized passage");
  const selected = new Set(request.passages);
  const measures =
    request.passages.some((id) => id.startsWith("pilot-data/")) ||
    /\b(quality|expand|expansion|successful|complex|routine|accuracy|unresolved|coverage|time|minutes?|effort|workload|handling|corrections?|fallback|productivity)\b/i.test(
      request.question,
    );
  for (const key of available.keys()) {
    if (measures && (key.startsWith("pilot-data/") || key === "protocol/r4"))
      selected.add(key);
    if (
      /\b(costs?|savings|capacity|revenue|expense|budget|value|realization)\b/i.test(
        request.question,
      ) &&
      key.startsWith("cost-assumptions/")
    )
      selected.add(key);
  }
  return [...selected].map((id) => available.get(id)!);
}

export function validAnswer(answer: Answer, ids: string[]) {
  if (answer.status === "insufficient")
    return answer.answer === "" && !answer.citations.length;
  return (
    !!answer.answer.trim() &&
    answer.citations.length > 0 &&
    new Set(answer.citations).size === answer.citations.length &&
    answer.citations.every((id) => ids.includes(id))
  );
}

export function parseAnswer(
  value: unknown,
  request: QuestionRequest,
  packet: Packet,
) {
  if (!validateAnswer(value, answerResultSchema)) throw Error("Invalid answer");
  const result = value as AnswerResult;
  const context = evidenceForQuestion(packet, request);
  if (
    result.request_id !== request.request_id ||
    !sameLiveBinding(request.binding, result.binding) ||
    result.usage.input_tokens + result.usage.output_tokens !==
      result.usage.total_tokens ||
    !validAnswer(
      result,
      context.map((row) => row.id),
    )
  )
    throw Error("Unbound answer");
  return {
    result,
    supplied: context.map((row) => row.ref),
    references: result.citations.map(
      (id) => context.find((row) => row.id === id)!.ref,
    ),
  };
}
