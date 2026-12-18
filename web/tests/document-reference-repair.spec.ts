import { test, expect } from "@playwright/test";
import type { ExtractedPassage } from "../lib/domain/evidence-context";
import { loadApprovedPacket } from "../lib/server/approved-packet";
import { loadLiveConfig } from "../lib/server/live-config";
import { buildCountedRequest } from "../lib/server/provider-readiness";
import {
  createDocumentBinding,
  executeDocumentReview,
  validateDocumentDraft,
} from "../lib/server/document-execution";
import {
  DOCUMENT_DIMENSIONS,
  DOCUMENT_INSTRUCTIONS,
  DOCUMENT_PROMPT_VERSION,
  documentProviderContext,
} from "../lib/server/document-context";
import {
  documentDigest,
  selectDocumentContext,
  type RuntimeDocumentIndex,
  type DocumentContext,
} from "../lib/server/document-retrieval";

const provenance = {
  mode: "live_model" as const,
  model_id: "controlled-model",
  prompt_version: "server-owned-controlled-version",
  run_id: "controlled-run",
};
function draft(context: DocumentContext) {
  return {
    findings: DOCUMENT_DIMENSIONS.map(({ id }, i) => ({
      id: `finding-${i}`,
      claim_id: id,
      status: "incomplete" as "incomplete" | "supported",
      materiality: "material",
      explanation:
        "Controlled mechanics only; missing evidence remains unknown.",
      supports: [
        {
          source_id: context.passages[0].locator.document_id,
          span_id: context.passages[0].passage_id,
        },
      ],
      contradicts: [],
      missing_evidence: ["Additional effort and cost evidence"],
    })),
    proposed_action: "test_more",
    action_rationale:
      "Controlled fixture; measure remaining unknowns before deciding.",
    next_evidence: {
      uncertainty: "Costs are unknown",
      evidence_needed: "Measured complete workflow cost",
      decision_change_condition: "Evidence supports a defined limited scope",
      owner_role: "Reviewer",
    },
    unresolved_questions: ["What is the complete human effort?"],
  };
}

// Independently authored software fixtures; no private corpus or model results.
function fixture() {
  const passage = (name: string, text: string): ExtractedPassage => {
    const locator = {
      document_id: `controlled-${name}`,
      document_version: "1.0",
      document_sha256: "a".repeat(64),
      kind: "pdf_page" as const,
      physical_page: 1,
    };
    return {
      passage_id: `passage-${documentDigest({ locator, text })}`,
      pack_id: "controlled-pack",
      locator,
      text,
    };
  };
  const passages = [
    passage(
      "quality-one",
      "Observed quality: 8 of 10 reviewed records passed.",
    ),
    passage("quality-two", "Observed quality: two records remain unresolved."),
    passage("unselected", "UNSELECTED_PRIVATE_STYLE_CANARY"),
  ];
  const index: RuntimeDocumentIndex = {
    corpus_version: "controlled-reference-repair-1",
    index_digest: "b".repeat(64),
    manifest_sha256: "c".repeat(64),
    pack_ids: ["controlled-pack"],
    passages,
    unavailable_documents: [],
  };
  const context = selectDocumentContext(index, {
    mode: "retrieved_documents",
    packId: "controlled-pack",
    query: "observed quality",
    topK: 2,
  });
  return { context, index };
}

test("every supplied passage exposes the exact copyable canonical citation pair", () => {
  const { context } = fixture();
  const original = structuredClone(context);
  const projected = documentProviderContext(context);
  expect(projected.supplied_passages).toHaveLength(2);
  projected.supplied_passages.forEach((passage, i) => {
    expect(passage).toHaveProperty("citation", {
      source_id: context.passages[i].locator.document_id,
      span_id: context.passages[i].passage_id,
    });
    expect(passage.passage_id).toBe(context.passages[i].passage_id);
    expect(passage.locator).toEqual(context.passages[i].locator);
    expect(passage.text).toBe(context.passages[i].text);
  });
  expect(context).toEqual(original);
  expect(DOCUMENT_PROMPT_VERSION).toBe("document-review-1.1");
});

test("initial, targeted correction and count projections carry identical selected canonical citation pairs", async () => {
  const { context } = fixture();
  const approved = loadApprovedPacket("quality-regression", "1.0")!;
  approved.packet.claims[0].text = "CANONICAL_CASE_ANSWER_CANARY";
  const config = {
    ...loadLiveConfig({ NODE_ENV: "test" }),
    enabled: true,
    apiKey: "CONTROLLED-NOT-A-CREDENTIAL",
    model: "controlled-reference-model",
    instructions: "CANONICAL_INSTRUCTIONS_CANARY",
    correctionInstructions: "CANONICAL_CORRECTION_CANARY",
  };
  const bad = draft(context);
  const originalSpan = bad.findings[0].supports[0].span_id;
  bad.findings[0].supports[0].span_id =
    originalSpan.slice(0, -1) + (originalSpan.endsWith("a") ? "b" : "a");
  const prepared: ReturnType<typeof buildCountedRequest>[] = [];
  const result = await executeDocumentReview(
    {
      request_id: "controlled-reference-correction",
      binding: createDocumentBinding(approved, context, config),
    },
    approved,
    context,
    {
      config,
      provider: async (input) => {
        prepared.push(buildCountedRequest(input));
        return {
          raw: JSON.stringify(prepared.length === 1 ? bad : draft(context)),
          model: config.model,
          responseId: `controlled-response-${prepared.length}`,
          usage: { input_tokens: 100, output_tokens: 80, total_tokens: 180 },
        };
      },
    },
  );
  expect(result.status).toBe("ready");
  expect(prepared).toHaveLength(2);
  expect(result.run?.attempts.map(({ kind }) => kind)).toEqual([
    "initial",
    "correction",
  ]);
  const initial = JSON.parse(prepared[0].payload.input[0].content[0].text);
  const correction = JSON.parse(prepared[1].payload.input[0].content[0].text);
  expect(correction.supplied_passages).toEqual(initial.supplied_passages);
  expect(correction.correction.original_output).toBe(JSON.stringify(bad));
  expect(correction.correction.errors).toEqual([
    expect.objectContaining({ code: "reference_not_supplied" }),
  ]);
  for (const request of prepared) {
    expect(request.countPayload.input).toEqual(request.payload.input);
    expect(request.countPayload.instructions).toEqual(
      request.payload.instructions,
    );
    const input = JSON.parse(request.payload.input[0].content[0].text);
    expect(
      input.supplied_passages.map(
        (passage: { citation: unknown }) => passage.citation,
      ),
    ).toEqual(
      context.passages.map((passage) => ({
        source_id: passage.locator.document_id,
        span_id: passage.passage_id,
      })),
    );
    for (const forbidden of [
      "CANONICAL_CASE_ANSWER_CANARY",
      "CANONICAL_INSTRUCTIONS_CANARY",
      "CANONICAL_CORRECTION_CANARY",
      "UNSELECTED_PRIVATE_STYLE_CANARY",
      "CONTROLLED-NOT-A-CREDENTIAL",
      "expected_findings",
      "evaluator_labels",
      "ranked_passages",
      "trusted_calculations",
    ])
      expect(JSON.stringify(request)).not.toContain(forbidden);
  }
  expect(result.binding.prompt_version).toBe("document-review-1.1");
});

test("a single changed character in a long passage hash remains rejected without repair or fuzzy matching", () => {
  const { context } = fixture();
  const value = draft(context);
  const original = value.findings[0].supports[0].span_id;
  expect(original).toMatch(/^passage-[a-f0-9]{64}$/);
  const mutated = original.slice(0, -1) + (original.endsWith("a") ? "b" : "a");
  value.findings[0].supports[0].span_id = mutated;
  const checked = validateDocumentDraft(
    JSON.stringify(value),
    context,
    provenance,
  );
  expect(checked.checks.schema).toBe("valid");
  expect(checked.checks.references).toBe("invalid");
  expect(checked.checks.errors).toContainEqual(
    expect.objectContaining({ code: "reference_not_supplied" }),
  );
  expect(checked.review?.findings[0].supports[0].span_id).toBe(mutated);
  expect(context.passages[0].passage_id).toBe(original);
});

test("valid passage IDs paired with another selected document, and unselected valid pairs, remain rejected", () => {
  const { context, index } = fixture();
  const wrongDocument = draft(context);
  wrongDocument.findings[0].supports[0].source_id =
    context.passages[1].locator.document_id;
  const unselected = draft(context);
  const hidden = index.passages[2];
  expect(context.passage_ids).not.toContain(hidden.passage_id);
  unselected.findings[0].supports[0] = {
    source_id: hidden.locator.document_id,
    span_id: hidden.passage_id,
  };
  for (const value of [wrongDocument, unselected]) {
    const checked = validateDocumentDraft(
      JSON.stringify(value),
      context,
      provenance,
    );
    expect(checked.checks.schema).toBe("valid");
    expect(checked.checks.references).toBe("invalid");
    expect(checked.checks.errors).toContainEqual(
      expect.objectContaining({ code: "reference_not_supplied" }),
    );
  }
});

test("copied canonical pairs resolve mechanically but do not certify semantic support or policy compliance", () => {
  const { context } = fixture();
  const projected = documentProviderContext(context);
  const value = draft(context);
  value.findings[0].supports = [
    structuredClone(projected.supplied_passages[0].citation),
  ];
  value.findings[0].status = "supported";
  value.findings[0].explanation =
    "CONTROLLED UNSUPPORTED ASSERTION: every future record will pass.";
  const checked = validateDocumentDraft(
    JSON.stringify(value),
    context,
    provenance,
  );
  expect(checked.checks).toMatchObject({
    schema: "valid",
    references: "resolved",
    semantic_support: "not_evaluated",
    policy: "not_checked",
    errors: [],
  });
  expect(checked.review?.findings[0].supports).toEqual([
    {
      source_id: context.passages[0].locator.document_id,
      span_id: context.passages[0].passage_id,
    },
  ]);
  expect(checked.review?.provenance).toEqual(provenance);
});

test("instructions define distinct action meanings and local citations without prescribing a case answer", () => {
  expect(DOCUMENT_INSTRUCTIONS).toMatch(
    /retain[^\n]*current (?:approved )?(?:process|workflow)/i,
  );
  expect(DOCUMENT_INSTRUCTIONS).toMatch(
    /retain[^\n]*(?:not|does not)[^\n]*candidate/i,
  );
  expect(DOCUMENT_INSTRUCTIONS).toMatch(
    /test_more[^\n]*(?:bounded|limited)[^\n]*(?:pilot|measurement)/i,
  );
  expect(DOCUMENT_INSTRUCTIONS).toMatch(
    /revise\s*=\s*(?:revise|change)[^\n]*candidate/i,
  );
  expect(DOCUMENT_INSTRUCTIONS).toMatch(
    /expand[^\n]*(?:supported|evidence)[^\n]*scope/i,
  );
  expect(DOCUMENT_INSTRUCTIONS).toMatch(
    /every consequential factual clause[^\n]*cite[^\n]*finding's own reference arrays/i,
  );
  expect(DOCUMENT_INSTRUCTIONS).toMatch(/concise/i);
  for (const forbidden of [
    "quality-regression",
    "supported-pilot",
    "missing-evidence",
    "expected_findings",
    "evaluator_labels",
    "CANONICAL_CASE_ANSWER_CANARY",
  ])
    expect(DOCUMENT_INSTRUCTIONS).not.toContain(forbidden);
});

test("projection allowlist excludes additional evaluator and authored-answer metadata", () => {
  const { context } = fixture();
  const { context_digest, ...body } = context;
  const annotated = {
    ...body,
    evaluator_labels: ["CONTROLLED_EVALUATOR_ANSWER_CANARY"],
    expected_findings: ["CONTROLLED_EXPECTED_FINDING_CANARY"],
    authored_answer: "CONTROLLED_AUTHORED_ANSWER_CANARY",
  };
  const projected = documentProviderContext({
    ...annotated,
    context_digest: documentDigest(annotated),
  });
  expect(context.context_digest).toBe(context_digest);
  expect(projected.supplied_passages).toEqual(
    documentProviderContext(context).supplied_passages,
  );
  for (const forbidden of [
    "evaluator_labels",
    "expected_findings",
    "authored_answer",
    "CONTROLLED_EVALUATOR_ANSWER_CANARY",
    "CONTROLLED_EXPECTED_FINDING_CANARY",
    "CONTROLLED_AUTHORED_ANSWER_CANARY",
  ])
    expect(JSON.stringify(projected)).not.toContain(forbidden);
});
