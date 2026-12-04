import { test, expect } from "@playwright/test";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import campaignFile from "../../evaluation/campaign.v1.json" with { type: "json" };
import {
  CampaignLedger,
  type CampaignConfig,
} from "../evaluation/campaign-ledger";
import { runDocumentBatch } from "../evaluation/document-runner";
import { assertFreshReconciliation } from "../evaluation/document-cli";
import {
  documentDigest,
  selectDocumentContext,
  type DocumentContext,
} from "../lib/server/document-retrieval";
import { DOCUMENT_DIMENSIONS } from "../lib/server/document-context";
import { loadLiveConfig } from "../lib/server/live-config";
import {
  ProviderFault,
  type ReviewProvider,
} from "../lib/server/live-provider";

// Public, independently authored software fixtures. No reserved corpus, actual
// provider captures, canonical campaign or model-quality observations are used.
type Options = Parameters<typeof runDocumentBatch>[0];
const namespace = "document-assessment-followup-1";
const evidenceRoot = fileURLToPath(
  new URL(
    "../../.artifacts/thursday/assessment-followup/tests",
    import.meta.url,
  ),
);
const campaign = {
  ...campaignFile,
  campaign_id: "controlled-assessment-followup",
} as CampaignConfig;
const source = {
  head: "a".repeat(40),
  dirty: false,
  patch_sha256: "b".repeat(64),
};
const developmentPack = "controlled-development";
const reservedPacks: [string, string] = [
  "controlled-reserved-one",
  "controlled-reserved-two",
];
const sha = (value: string | Buffer) =>
  createHash("sha256").update(value).digest("hex");
function context(
  pack: string,
  mode: DocumentContext["mode"] = "retrieved_documents",
) {
  const passages = [
    "quality outcomes remain incomplete",
    "staff effort and cost remain unknown",
  ].map((text, i) => {
    const locator = {
      document_id: `${pack}-document-${i}`,
      document_version: "1.0",
      document_sha256: "c".repeat(64),
      kind: "pdf_page" as const,
      physical_page: 1,
    };
    return {
      pack_id: pack,
      locator,
      text,
      passage_id: `passage-${documentDigest({ locator, text })}`,
    };
  });
  return selectDocumentContext(
    {
      corpus_version: "controlled-followup-1",
      index_digest: "d".repeat(64),
      manifest_sha256: "e".repeat(64),
      pack_ids: [pack],
      passages,
      unavailable_documents: [],
    },
    { packId: pack, mode, query: "quality outcomes", topK: 1 },
  );
}
function trial(
  id: string,
  pack = developmentPack,
  mode: DocumentContext["mode"] = "retrieved_documents",
) {
  return {
    trial_id: `doc-${id}`,
    case_id: "quality-regression",
    context: context(pack, mode),
  };
}
function assessment(options: Options): Options {
  return {
    ...options,
    kind: "assessment",
    trials: reservedPacks.flatMap((pack, i) => [
      trial(`reserved-${i}-full`, pack, "full_documents"),
      trial(`reserved-${i}-retrieved`, pack, "retrieved_documents"),
    ]),
  };
}
function changeContext(
  value: DocumentContext,
  change: (body: Omit<DocumentContext, "context_digest">) => void,
) {
  const { context_digest: ignored, ...body } = structuredClone(value);
  void ignored;
  change(body);
  return { ...body, context_digest: documentDigest(body) };
}
const response: ReviewProvider = async (input) => {
  const supplied = input.documentContext!.passages[0];
  return {
    raw: JSON.stringify({
      findings: DOCUMENT_DIMENSIONS.map(({ id }, i) => ({
        id: `controlled-${i}`,
        claim_id: id,
        status: "needs_domain_review",
        materiality: "material",
        explanation:
          "Controlled mechanics only; semantic support is not evaluated.",
        supports: [
          {
            source_id: supplied.locator.document_id,
            span_id: supplied.passage_id,
          },
        ],
        contradicts: [],
        missing_evidence: ["Human source inspection"],
      })),
      proposed_action: "test_more",
      action_rationale: "Controlled response, not a model observation.",
      next_evidence: {
        uncertainty: "Not evaluated",
        evidence_needed: "Inspect source support",
        decision_change_condition: "Evidence supports the scope",
        owner_role: "Reviewer",
      },
      unresolved_questions: [],
    }),
    model: input.config.model,
    responseId: "controlled-followup-response",
    usage: { input_tokens: 100, output_tokens: 100, total_tokens: 200 },
  };
};
async function write(directory: string, name: string, raw: string) {
  const path = resolve(directory, name);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, raw);
}
async function setup() {
  await mkdir(evidenceRoot, { recursive: true });
  const directory = await mkdtemp(resolve(evidenceRoot, "controlled-"));
  const originals = {
    "document-study-plan.json":
      JSON.stringify(
        {
          study_plan_digest: "1".repeat(64),
          source: { ...source, head: "9".repeat(40) },
          configuration_digest: "2".repeat(64),
        },
        null,
        2,
      ) + "\n",
    "document-development.claimed.json":
      '{"batch_id":"controlled-prior-development"}\n',
    "document-development-old/prior.result.json":
      JSON.stringify({
        kind: "development",
        execution_mode: "controlled",
        context: context(developmentPack),
        result: { status: "ready" },
      }) + "\n",
    // Planning is not observation. Neither fresh pack has an intent or result.
    "document-assessment-old/plan.json":
      JSON.stringify({
        trials: reservedPacks.map((pack, i) =>
          trial(`old-unattempted-${i}`, pack),
        ),
      }) + "\n",
  };
  for (const [name, raw] of Object.entries(originals))
    await write(directory, name, raw);
  const calls = { counts: 0, generations: 0 };
  const options: Options = {
    kind: "smoke",
    campaign,
    directory,
    config: {
      ...loadLiveConfig({ NODE_ENV: "test" }),
      enabled: true,
      model: campaign.model,
      apiKey: "CONTROLLED_FOLLOWUP_SECRET_NEVER_CAPTURE",
      serviceTier: "default",
      reasoningEffort: "medium",
    },
    trials: [trial("followup-smoke")],
    studyPlanDigest: "f".repeat(64),
    freshAssessment: {
      version: 1,
      predecessor_sha256: sha(originals["document-study-plan.json"]),
      pack_ids: reservedPacks,
    },
    source: async () => source,
    controlledCounter: async (prepared) => {
      calls.counts++;
      return {
        payload_digest: prepared.payloadDigest,
        input_tokens: 100,
        counted_at: new Date().toISOString(),
        request_id: null,
      };
    },
    controlledProvider: async (input) => {
      calls.generations++;
      return response(input);
    },
  };
  return { directory, options, originals, calls };
}
async function retained(directory: string, originals: Record<string, string>) {
  for (const [name, raw] of Object.entries(originals))
    expect(await readFile(resolve(directory, name), "utf8")).toBe(raw);
}
async function allocated(directory: string) {
  const files: Record<string, string> = {};
  for (const name of await readdir(directory))
    if (name.startsWith(namespace))
      files[name] = await readFile(resolve(directory, name), "utf8");
  return files;
}

test("independent reconciliation binds the exact rubric bytes as well as the same index and packs", () => {
  const v1 = sha("Controlled rubric v1: original scoring definitions.\n");
  const v2 = sha("Controlled rubric v2: revised scoring definitions.\n");
  const plan = {
    assessment_pack_ids: [...reservedPacks],
    assessment_index: { indexDigest: "d".repeat(64) },
    rubric: { sha256: v2 },
  };
  const receipt = {
    status: "passed",
    pack_ids: [...reservedPacks].reverse(),
    index_digest: plan.assessment_index.indexDigest,
    rubric_sha256: v2,
  };
  expect(() => assertFreshReconciliation(receipt, plan)).not.toThrow();
  // Keep the same passed status, index and packs: only rubric identity changes.
  expect(() =>
    assertFreshReconciliation(receipt, { ...plan, rubric: { sha256: v1 } }),
  ).toThrow(/exact-rubric reconciliation/);
  expect(() =>
    assertFreshReconciliation({ ...receipt, rubric_sha256: v1 }, plan),
  ).toThrow(/exact-rubric reconciliation/);
  const { rubric_sha256: ignored, ...missingRubric } = receipt;
  void ignored;
  expect(() => assertFreshReconciliation(missingRubric, plan)).toThrow(
    /exact-rubric reconciliation/,
  );
  expect(() =>
    assertFreshReconciliation(
      { ...receipt, rubric_sha256: "invalid-but-matching" },
      { ...plan, rubric: { sha256: "invalid-but-matching" } },
    ),
  ).toThrow(/exact-rubric reconciliation/);
});

test("one known development smoke and two fresh paired packs preserve original and unattempted-plan evidence", async () => {
  const { options, originals, calls } = await setup();
  const smoke = await runDocumentBatch(options);
  const result = await runDocumentBatch(assessment(options));
  expect(smoke.summary.stopped).toBeNull();
  expect(result.summary.stopped).toBeNull();
  expect(result.summary.completed_trial_ids).toEqual(
    assessment(options).trials.map((t) => t.trial_id),
  );
  expect(result.summary.unattempted_trial_ids).toEqual([]);
  expect(result.summary.ledger.total_provider_requests).toBe(10);
  expect(calls).toEqual({ counts: 5, generations: 5 });
  expect(Object.keys(await allocated(options.directory)).sort()).toEqual([
    `${namespace}-assessment.claimed.json`,
    `${namespace}-smoke.claimed.json`,
    `${namespace}-study-plan.json`,
  ]);
  const study = JSON.parse(
    await readFile(
      resolve(options.directory, `${namespace}-study-plan.json`),
      "utf8",
    ),
  );
  expect(study).toMatchObject({
    fresh_assessment: options.freshAssessment,
    source,
    study_plan_digest: options.studyPlanDigest,
  });
  for (const batch of [smoke, result]) {
    const claim = JSON.parse(
      await readFile(
        resolve(
          options.directory,
          `${namespace}-${batch.summary.kind}.claimed.json`,
        ),
        "utf8",
      ),
    );
    expect(claim).toMatchObject({
      batch_id: batch.summary.batch_id,
      source,
      configuration_digest: study.configuration_digest,
      study_plan_digest: options.studyPlanDigest,
    });
    const plan = JSON.parse(
      await readFile(resolve(batch.directory, "plan.json"), "utf8"),
    );
    expect(plan).toMatchObject({
      fresh_assessment: options.freshAssessment,
      evaluation_purpose: "fresh_assessment_followup",
      execution_mode: "controlled",
    });
    for (const id of batch.summary.completed_trial_ids) {
      const raw = await readFile(
        resolve(batch.directory, `${id}.result.json`),
        "utf8",
      );
      const capture = JSON.parse(raw);
      expect(capture).toMatchObject({
        fresh_assessment: options.freshAssessment,
        evaluation_purpose: "fresh_assessment_followup",
        execution_mode: "controlled",
        semantic_support: "not_evaluated",
        human_observations: 0,
      });
      expect(capture.request.binding.configuration_digest).toBe(
        study.configuration_digest,
      );
      expect(raw).not.toContain(options.config.apiKey);
    }
  }
  await retained(options.directory, originals);
});

test("fixed claims prohibit repeat stages and renamed trials or replacement allocation", async () => {
  const { options, originals, calls } = await setup();
  await runDocumentBatch(options);
  await runDocumentBatch(assessment(options));
  const immutable = { ...originals, ...(await allocated(options.directory)) };
  const replacements: Options[] = [
    { ...options, trials: [trial("renamed-smoke")] },
    {
      ...assessment(options),
      trials: assessment(options).trials.map((t, i) => ({
        ...t,
        trial_id: `doc-renamed-${i}`,
      })),
    },
    {
      ...options,
      freshAssessment: {
        ...options.freshAssessment!,
        pack_ids: ["replacement-one", "replacement-two"],
      },
      trials: [trial("replacement-allocation")],
    },
  ];
  for (const replacement of replacements)
    await expect(runDocumentBatch(replacement)).rejects.toThrow();
  expect(calls).toEqual({ counts: 5, generations: 5 });
  expect(
    (await CampaignLedger.inspect(options.directory, campaign))
      .total_provider_requests,
  ).toBe(10);
  await retained(options.directory, immutable);
});

test("invalid allocation options, smoke scopes and predecessor identities dispatch nothing", async () => {
  const mutations: Array<(o: Options) => Options> = [
    (o) => ({
      ...o,
      freshAssessment: { ...o.freshAssessment!, version: 2 as 1 },
    }),
    (o) => ({
      ...o,
      freshAssessment: {
        ...o.freshAssessment!,
        pack_ids: [reservedPacks[0], reservedPacks[0]],
      },
    }),
    (o) => ({
      ...o,
      freshAssessment: { ...o.freshAssessment!, predecessor_sha256: "bad" },
    }),
    (o) => ({
      ...o,
      freshAssessment: {
        ...o.freshAssessment!,
        predecessor_sha256: "0".repeat(64),
      },
    }),
    (o) => ({
      ...o,
      targeted: {
        cycle: 1,
        predecessor_sha256: o.freshAssessment!.predecessor_sha256,
      },
    }),
    (o) => ({ ...o, kind: "development" }),
    (o) => ({ ...o, kind: "ablation" }),
    (o) => ({ ...o, trials: [trial("smoke-a"), trial("smoke-b")] }),
    (o) => ({ ...o, trials: [trial("reserved-smoke", reservedPacks[0])] }),
    (o) => ({
      ...o,
      trials: [trial("unknown-smoke", "controlled-never-observed")],
    }),
    (o) => ({
      ...o,
      trials: [
        {
          ...trial("changed-known-smoke"),
          context: changeContext(context(developmentPack), (body) => {
            body.query = "different development question";
          }),
        },
      ],
    }),
  ];
  for (const mutation of mutations) {
    const { options, originals, calls } = await setup();
    await expect(runDocumentBatch(mutation(options))).rejects.toThrow();
    expect(calls).toEqual({ counts: 0, generations: 0 });
    expect(await allocated(options.directory)).toEqual({});
    await retained(options.directory, originals);
  }
});

test("assessment requires exactly two comparable full and retrieved pairs with no exclusions", async () => {
  const mutations: Array<(o: Options) => Options> = [
    (o) => ({ ...o, trials: o.trials.slice(0, 3) }),
    (o) => ({
      ...o,
      trials: o.trials.map((t, i) =>
        i === 1
          ? { ...t, context: context(reservedPacks[0], "full_documents") }
          : t,
      ),
    }),
    (o) => ({
      ...o,
      trials: o.trials.map((t, i) =>
        i >= 2
          ? { ...t, context: context(reservedPacks[0], t.context.mode) }
          : t,
      ),
    }),
    (o) => ({
      ...o,
      trials: o.trials.map((t, i) =>
        i === 1 ? { ...t, case_id: "supported-pilot" } : t,
      ),
    }),
    ...[
      "query",
      "corpus_version",
      "index_digest",
      "retrieval",
      "excluded",
      "subset",
    ].map((change): ((o: Options) => Options) => (o) => ({
      ...o,
      trials: o.trials.map((t, i) =>
        i !== (change === "subset" ? 0 : 1)
          ? t
          : {
              ...t,
              context: changeContext(t.context, (body) => {
                if (change === "query") body.query = "different question";
                if (change === "corpus_version")
                  body.corpus_version = "different-corpus";
                if (change === "index_digest")
                  body.index_digest = "0".repeat(64);
                if (change === "retrieval") body.retrieval_config.top_k = 2;
                if (change === "excluded")
                  body.retrieval_config.excluded_passage_ids = [
                    body.passage_ids[0],
                  ];
                if (change === "subset") {
                  const retrievedId = o.trials[1].context.passage_ids[0];
                  body.passages = body.passages.filter(
                    (p) => p.passage_id !== retrievedId,
                  );
                  body.passage_ids = body.passages.map((p) => p.passage_id);
                }
              }),
            },
      ),
    })),
  ];
  for (const mutation of mutations) {
    const { options, calls } = await setup();
    await runDocumentBatch(options);
    await expect(
      runDocumentBatch(mutation(assessment(options))),
    ).rejects.toThrow();
    expect(calls).toEqual({ counts: 1, generations: 1 });
    expect(await readdir(options.directory)).not.toContain(
      `${namespace}-assessment.claimed.json`,
    );
  }
});

test("assessment cannot start without its own smoke or after source, plan, config or predecessor changes", async () => {
  const missing = await setup();
  await expect(runDocumentBatch(assessment(missing.options))).rejects.toThrow();
  expect(missing.calls).toEqual({ counts: 0, generations: 0 });
  for (const change of [
    "source",
    "plan",
    "configuration",
    "predecessor",
  ] as const) {
    const { options, originals, calls } = await setup();
    await runDocumentBatch(options);
    let next = assessment(options);
    if (change === "source")
      next = {
        ...next,
        source: async () => ({ ...source, head: "3".repeat(40) }),
      };
    if (change === "plan") next = { ...next, studyPlanDigest: "4".repeat(64) };
    if (change === "configuration")
      next = {
        ...next,
        config: {
          ...next.config,
          maxOutputTokens: next.config.maxOutputTokens - 1,
        },
      };
    if (change === "predecessor")
      await writeFile(
        resolve(options.directory, "document-study-plan.json"),
        originals["document-study-plan.json"] + " ",
      );
    await expect(runDocumentBatch(next)).rejects.toThrow();
    expect(calls).toEqual({ counts: 1, generations: 1 });
    expect(await readdir(options.directory)).not.toContain(
      `${namespace}-assessment.claimed.json`,
    );
  }
});

test("prior result or uncertain intent exposure disqualifies a pack before smoke", async () => {
  for (const extension of ["result", "intent"]) {
    const { options, originals, calls } = await setup();
    const name = `document-prior-exposure/attempt.${extension}.json`;
    const raw =
      JSON.stringify({
        context: context(reservedPacks[0]),
        result: { status: "failed" },
        execution_mode: "controlled",
      }) + "\n";
    await write(options.directory, name, raw);
    await expect(runDocumentBatch(options)).rejects.toThrow();
    expect(calls).toEqual({ counts: 0, generations: 0 });
    expect(await allocated(options.directory)).toEqual({});
    await retained(options.directory, { ...originals, [name]: raw });
  }
});

test("new exposure after the smoke is rechecked before claiming any assessment", async () => {
  const { options, calls } = await setup();
  await runDocumentBatch(options);
  const immutable = await allocated(options.directory);
  await write(
    options.directory,
    "document-intervening/uncertain.intent.json",
    JSON.stringify({ context: context(reservedPacks[1]) }),
  );
  await expect(runDocumentBatch(assessment(options))).rejects.toThrow();
  expect(calls).toEqual({ counts: 1, generations: 1 });
  expect(await allocated(options.directory)).toEqual(immutable);
});

test("the first provider failure preserves its unknown usage and leaves three trials unattempted without replay", async () => {
  const { options, originals, calls } = await setup();
  await runDocumentBatch(options);
  const next = assessment(options);
  next.controlledProvider = async () => {
    calls.generations++;
    throw new ProviderFault("provider_error");
  };
  const result = await runDocumentBatch(next);
  expect(result.summary.stopped).toBe("provider_error");
  expect(result.summary.completed_trial_ids).toEqual([next.trials[0].trial_id]);
  expect(result.summary.unattempted_trial_ids).toEqual(
    next.trials.slice(1).map((t) => t.trial_id),
  );
  expect(result.summary.ledger.total_provider_requests).toBe(4);
  expect(result.summary.ledger.unresolved_dispatch_ids).toEqual(["call-004"]);
  expect(result.summary.ledger.unknown_usage_reservation_microusd).toBe(40200);
  const capturePath = resolve(
    result.directory,
    `${next.trials[0].trial_id}.result.json`,
  );
  const raw = await readFile(capturePath, "utf8");
  const capture = JSON.parse(raw);
  expect(capture.result.status).toBe("failed");
  expect(capture.result.run.attempts).toHaveLength(1);
  expect(capture.fresh_assessment).toEqual(options.freshAssessment);
  const records = { ...originals, ...(await allocated(options.directory)) };
  await expect(
    runDocumentBatch({
      ...next,
      trials: next.trials.map((t, i) => ({
        ...t,
        trial_id: `doc-failure-rerun-${i}`,
      })),
    }),
  ).rejects.toThrow();
  expect(calls).toEqual({ counts: 2, generations: 2 });
  expect(await readFile(capturePath, "utf8")).toBe(raw);
  for (const t of next.trials.slice(1))
    expect(await readdir(result.directory)).not.toContain(
      `${t.trial_id}.intent.json`,
    );
  await retained(options.directory, records);
});
