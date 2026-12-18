import Ajv2020, { type ValidateFunction } from "ajv/dist/2020.js";
import { liveResultSchema } from "./live-response";
const text = { type: "string", minLength: 1, maxLength: 128_000 };
const hash = { type: "string", pattern: "^[a-f0-9]{64}$" };
const object = (properties: Record<string, unknown>) => ({
  type: "object",
  additionalProperties: false,
  required: Object.keys(properties),
  properties,
});
const binding = object(
  Object.fromEntries(
    [
      "case_id",
      "case_digest",
      "pack_id",
      "corpus_version",
      "index_digest",
      "context_digest",
      "prompt_version",
      "configuration_digest",
    ].map((key) => [key, key.endsWith("digest") ? hash : text]),
  ),
);
const locatorBase = {
  document_id: text,
  document_version: text,
  document_sha256: hash,
};
const locator = {
  oneOf: [
    object({
      ...locatorBase,
      kind: { const: "pdf_page" },
      physical_page: { type: "integer", minimum: 1 },
    }),
    object({
      ...locatorBase,
      kind: { const: "csv_row" },
      data_row: { type: "integer", minimum: 1 },
      metric_id: text,
      columns: { type: "array", minItems: 1, items: text },
    }),
  ],
};
const passage = object({ passage_id: text, pack_id: text, locator, text });
// Keep the same bounded attempt/check/usage schema as canonical runs. Document
// identity and policy acceptance remain a separate contract.
const originalRun = liveResultSchema.oneOf[0].properties.run as {
  properties: Record<string, unknown>;
};
const run = object({
  ...originalRun.properties,
  schema_version: { const: "1.0" },
  binding,
});
const checks = object({
  schema: { const: "valid" },
  references: { const: "resolved" },
  policy: { const: "not_checked" },
  semantic_support: { const: "not_evaluated" },
  errors: { type: "array", maxItems: 0 },
});
const recordingSchema = {
  $defs: liveResultSchema.$defs,
  ...object({
    record_version: { const: "document-record-1" },
    recording_digest: hash,
    execution_mode: { enum: ["actual_provider", "controlled"] },
    recorded_at: text,
    source: object({
      head: { type: "string", pattern: "^[a-f0-9]{40}$" },
      dirty: { type: "boolean" },
      patch_sha256: hash,
    }),
    binding,
    result: object({
      request_id: text,
      binding,
      status: { const: "ready" },
      review: { $ref: "#/$defs/review" },
      checks,
      run,
      error: { type: "null" },
      content_digest: hash,
      limits: text,
    }),
    evidence: object({
      mode: { enum: ["full_documents", "retrieved_documents"] },
      query: text,
      corpus_version: text,
      index_digest: hash,
      context_digest: hash,
      pack_id: text,
      passage_ids: { type: "array", uniqueItems: true, items: text },
      passages: { type: "array", maxItems: 256, items: passage },
      retrieval_config: { type: "object" },
    }),
    semantic_review: { const: "not_evaluated" },
    human_approval: { type: "null" },
  }),
};

// Recorded reviews are local-only. Do not compile this validator during
// startup of the public app, where runtime code generation is disabled.
let validate: ValidateFunction | undefined;
export function validateDocumentRecording(record: unknown) {
  validate ??= new Ajv2020({ strict: true, allErrors: true }).compile(
    recordingSchema,
  );
  return validate(record);
}
