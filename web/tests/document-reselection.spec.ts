import { expect, test } from "@playwright/test";
import { reselectTargetedContext } from "../evaluation/document-cli";
import { runDocumentBatch } from "../evaluation/document-runner";
import type { GenerationContinuation } from "../evaluation/campaign-ledger";
import {
  DOCUMENT_RETRIEVAL_VERSION,
  documentDigest,
  selectDocumentContext,
  type DocumentContext,
  type RuntimeDocumentIndex,
} from "../lib/server/document-retrieval";
import { documentProviderContext } from "../lib/server/document-context";
import { loadLiveConfig } from "../lib/server/live-config";
import { mkdir, mkdtemp, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import campaignFile from "../../evaluation/campaign.v1.json" with { type: "json" };
import type { CampaignConfig } from "../evaluation/campaign-ledger";

// Public authored software evidence. This is not a private development pack
// or assessment output, and this suite never invokes any provider transport.
function fixture() {
  const pack = "controlled-reselection";
  const passages = Array.from({ length: 9 }, (_, position) => {
    const locator = {
      document_id: position < 8 ? "controlled-outcomes" : "controlled-costs",
      document_version: "1.0",
      document_sha256: "a".repeat(64),
      kind: "pdf_page" as const,
      physical_page: position + 1,
    };
    const text =
      position < 8
        ? `Controlled page ${position}: ${"quality outcomes ".repeat(10 - position)}`
        : "Controlled costs: cost assumptions remain hypothetical.";
    return {
      pack_id: pack,
      locator,
      text,
      passage_id: `passage-${documentDigest({ locator, text })}`,
    };
  });
  const index: RuntimeDocumentIndex = {
    corpus_version: "controlled-reselection-1",
    index_digest: "b".repeat(64),
    manifest_sha256: "c".repeat(64),
    pack_ids: [pack],
    passages,
    unavailable_documents: [],
  };
  const current = selectDocumentContext(index, {
    packId: pack,
    query: "quality outcomes cost",
    mode: "retrieved_documents",
    topK: 8,
  });
  const { context_digest: currentDigest, ...body } = structuredClone(current);
  expect(currentDigest).toBe(documentDigest(body));
  // Reconstruct the old top-eight format only as a controlled historical
  // input. This intentionally preserves its missing positive cost source.
  body.retrieval_config.version = "lexical-tfidf-1";
  body.passage_ids = body.ranked_passages
    .filter((item) => item.score > 0)
    .slice(0, 8)
    .map((item) => item.passage_id);
  body.passages = body.passage_ids.map((id) =>
    structuredClone(passages.find((item) => item.passage_id === id)!),
  );
  const prior: DocumentContext = {
    ...body,
    context_digest: documentDigest(body),
  };
  return { index, prior, costs: passages[8] };
}
const rebound = (
  context: DocumentContext,
  change: (body: Omit<DocumentContext, "context_digest">) => void,
): DocumentContext => {
  const { context_digest, ...body } = structuredClone(context);
  expect(context_digest).toBe(documentDigest(body));
  change(body);
  return { ...body, context_digest: documentDigest(body) };
};

test("whole-index reselection restores an omitted matching source without mutating the historical record or query", () => {
  const { index, prior, costs } = fixture();
  const original = JSON.stringify(prior);
  expect(prior.passage_ids).not.toContain(costs.passage_id);
  expect(documentProviderContext(prior).evidence_identity.context_digest).toBe(
    prior.context_digest,
  );
  const candidate = reselectTargetedContext(prior, index);
  expect(candidate.passage_ids).toContain(costs.passage_id);
  expect(candidate.passages).toHaveLength(8);
  expect(candidate.retrieval_config.version).toBe(DOCUMENT_RETRIEVAL_VERSION);
  expect(candidate.retrieval_config.top_k).toBe(8);
  expect(candidate.retrieval_config.excluded_passage_ids).toEqual([]);
  expect(candidate.query).toBe(prior.query);
  expect(candidate.index_digest).toBe(prior.index_digest);
  expect(candidate.pack_id).toBe(prior.pack_id);
  expect(candidate.context_digest).not.toBe(prior.context_digest);
  expect(JSON.stringify(prior)).toBe(original);
  expect(
    documentProviderContext(candidate).supplied_passages.find(
      (item) => item.passage_id === costs.passage_id,
    )?.text,
  ).toBe(costs.text);
});

test("reselection rejects changed historical identity and ineligible historical selection policies", () => {
  const { index, prior } = fixture();
  const changed = structuredClone(prior);
  changed.query = "changed without rebinding";
  expect(() => reselectTargetedContext(changed, index)).toThrow();
  const mutations: Array<
    (body: Omit<DocumentContext, "context_digest">) => void
  > = [
    (body) => {
      body.mode = "full_documents";
    },
    (body) => {
      body.retrieval_config.version = DOCUMENT_RETRIEVAL_VERSION;
    },
    (body) => {
      body.retrieval_config.top_k = 7;
    },
    (body) => {
      body.retrieval_config.excluded_passage_ids = [body.passage_ids[0]];
    },
    (body) => {
      body.index_digest = "d".repeat(64);
    },
    (body) => {
      body.corpus_version = "different-corpus";
    },
    (body) => {
      body.pack_id = "different-pack";
    },
  ];
  for (const mutate of mutations) {
    expect(() =>
      reselectTargetedContext(rebound(prior, mutate), index),
    ).toThrow();
  }
});

test("reselection requires the exact index and preserves positive-only selection for a narrow query", () => {
  const { index, prior, costs } = fixture();
  for (const changed of [
    { ...index, index_digest: "f".repeat(64) },
    { ...index, corpus_version: "different-corpus" },
    { ...index, pack_ids: [] },
  ])
    expect(() => reselectTargetedContext(prior, changed)).toThrow();
  const narrow = rebound(prior, (body) => {
    body.query = "cost";
  });
  const candidate = reselectTargetedContext(narrow, index);
  expect(candidate.query).toBe("cost");
  expect(candidate.passage_ids).toEqual([costs.passage_id]);
});

test("the runner rejects wrong continuation source, plan, context, stage and cycle before any dispatch or capture", async () => {
  const { prior } = fixture();
  const source = {
    head: "a".repeat(40),
    dirty: false,
    patch_sha256: "b".repeat(64),
  };
  const campaign = {
    ...campaignFile,
    campaign_id: "controlled-reselection-runner",
  } as CampaignConfig;
  const approval: GenerationContinuation = {
    schema_version: 1,
    purpose: "two_targeted_reviews_with_retained_unknown_usage",
    campaign_id: campaign.campaign_id,
    campaign_config_digest: "c".repeat(64),
    authorization_basis: "Controlled test only",
    authorized_at: new Date().toISOString(),
    source,
    plan_digest: "d".repeat(64),
    dispatch_id: "call-002",
    reservation_sha256: "e".repeat(64),
    observation_sha256: "f".repeat(64),
    baseline_requests: 2,
    approved_trials: [
      {
        trial_id: "doc-controlled-smoke",
        case_id: "quality-regression",
        context_digest: prior.context_digest,
      },
      {
        trial_id: "doc-controlled-development",
        case_id: "supported-pilot",
        context_digest: "1".repeat(64),
      },
    ],
    max_additional_requests: 8,
    max_additional_generations: 4,
    max_additional_reserved_microusd: 320000,
  };
  type Options = Parameters<typeof runDocumentBatch>[0];
  const root = fileURLToPath(
    new URL("../../.artifacts/rag-live-followup/tests/runner", import.meta.url),
  );
  await mkdir(root, { recursive: true });
  let dispatches = 0;
  const options: Options = {
    kind: "smoke",
    campaign,
    config: {
      ...loadLiveConfig({ NODE_ENV: "test" }),
      enabled: true,
      apiKey: "CONTROLLED_NOT_A_CREDENTIAL",
      model: campaign.model,
      serviceTier: "default",
      reasoningEffort: "medium",
    },
    directory: "replaced-by-each-test",
    trials: [
      {
        trial_id: approval.approved_trials[0].trial_id,
        case_id: "quality-regression",
        context: prior,
      },
    ],
    studyPlanDigest: approval.plan_digest,
    targeted: { cycle: 2, predecessor_sha256: "9".repeat(64) },
    generationContinuation: approval,
    source: async () => source,
    controlledCounter: async () => {
      dispatches++;
      throw new Error("Must not count");
    },
    controlledProvider: async () => {
      dispatches++;
      throw new Error("Must not generate");
    },
  };
  const changes: Array<(o: Options) => Options> = [
    (o) => ({
      ...o,
      source: async () => ({ ...source, head: "2".repeat(40) }),
    }),
    (o) => ({ ...o, studyPlanDigest: "3".repeat(64) }),
    (o) => ({
      ...o,
      generationContinuation: {
        ...approval,
        approved_trials: [
          { ...approval.approved_trials[0], context_digest: "4".repeat(64) },
          approval.approved_trials[1],
        ],
      },
    }),
    (o) => ({
      ...o,
      generationContinuation: {
        ...approval,
        approved_trials: [
          { ...approval.approved_trials[0], case_id: "supported-pilot" },
          approval.approved_trials[1],
        ],
      },
    }),
    (o) => ({ ...o, kind: "development" }),
    (o) => ({ ...o, targeted: { ...o.targeted!, cycle: 1 } }),
    (o) => ({
      ...o,
      trials: [...o.trials, { ...o.trials[0], trial_id: "doc-extra-trial" }],
    }),
  ];
  for (const change of changes) {
    const directory = await mkdtemp(resolve(root, "rejected-"));
    await expect(
      runDocumentBatch({ ...change(options), directory }),
    ).rejects.toThrow();
    expect(await readdir(directory)).toEqual([]);
    expect(dispatches).toBe(0);
  }
});
