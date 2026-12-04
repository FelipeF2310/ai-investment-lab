import { test, expect } from "@playwright/test";
import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import campaignFile from "../../evaluation/campaign.v1.json" with { type: "json" };
import {
  CampaignLedger,
  type CampaignConfig,
} from "../evaluation/campaign-ledger";
import { runDocumentBatch } from "../evaluation/document-runner";
import {
  documentDigest,
  selectDocumentContext,
} from "../lib/server/document-retrieval";
import { DOCUMENT_DIMENSIONS } from "../lib/server/document-context";
import { loadLiveConfig } from "../lib/server/live-config";
import {
  ProviderFault,
  type ReviewProvider,
} from "../lib/server/live-provider";

type RunOptions = Parameters<typeof runDocumentBatch>[0];
const campaign = {
  ...campaignFile,
  campaign_id: "controlled-document-targeted",
} as CampaignConfig;
const source = {
  head: "a".repeat(40),
  dirty: false,
  patch_sha256: "b".repeat(64),
};
const locator = {
  document_id: "controlled-targeted-observations",
  document_version: "1.0",
  document_sha256: "a".repeat(64),
  kind: "pdf_page" as const,
  physical_page: 1,
};
const text = "CONTROLLED_TARGETED_EVIDENCE: outcomes remain incomplete.";
const passage = {
  passage_id: `passage-${documentDigest({ locator, text })}`,
  pack_id: "controlled-targeted-pack",
  locator,
  text,
};
const context = selectDocumentContext(
  {
    corpus_version: "controlled-targeted-1",
    index_digest: "b".repeat(64),
    manifest_sha256: "c".repeat(64),
    pack_ids: [passage.pack_id],
    passages: [passage],
    unavailable_documents: [],
  },
  {
    packId: passage.pack_id,
    query: "quality outcomes",
    mode: "retrieved_documents",
    topK: 1,
  },
);
const response: ReviewProvider = async (input) => ({
  raw: JSON.stringify({
    findings: DOCUMENT_DIMENSIONS.map(({ id }, i) => ({
      id: `controlled-finding-${i}`,
      claim_id: id,
      status: "needs_domain_review",
      materiality: "material",
      explanation: "Controlled response, not model evidence.",
      supports: [
        { source_id: locator.document_id, span_id: passage.passage_id },
      ],
      contradicts: [],
      missing_evidence: ["Semantic inspection"],
    })),
    proposed_action: "test_more",
    action_rationale: "Controlled mechanics only.",
    next_evidence: {
      uncertainty: "Not evaluated",
      evidence_needed: "Inspect sources",
      decision_change_condition: "Support confirmed",
      owner_role: "Reviewer",
    },
    unresolved_questions: [],
  }),
  model: input.config.model,
  responseId: "controlled-targeted-response",
  usage: { input_tokens: 100, output_tokens: 100, total_tokens: 200 },
});
const trial = (id: string) => ({
  trial_id: `doc-${id}`,
  case_id: "quality-regression",
  context,
});
const sha = (bytes: string | Buffer) =>
  createHash("sha256").update(bytes).digest("hex");

async function setup() {
  const directory = await mkdtemp(resolve(tmpdir(), "ail-document-targeted-"));
  const originals = {
    "document-study-plan.json":
      JSON.stringify(
        {
          study_plan_digest: "d".repeat(64),
          source: { ...source, head: "9".repeat(40) },
          configuration_digest: "e".repeat(64),
        },
        null,
        2,
      ) + "\n",
    "document-development.claimed.json":
      '{"batch_id":"controlled-preserved-original"}\n',
    "historical-controlled.result.json":
      '{"execution_mode":"controlled","observation":"preserve original bytes"}\n',
  };
  for (const [name, raw] of Object.entries(originals))
    await writeFile(resolve(directory, name), raw);
  const calls = { counts: 0, generations: 0 };
  const options: RunOptions = {
    kind: "smoke",
    campaign,
    directory,
    config: {
      ...loadLiveConfig({ NODE_ENV: "test" }),
      enabled: true,
      model: campaign.model,
      apiKey: "CONTROLLED_TARGETED_SECRET_NEVER_CAPTURE",
      serviceTier: "default",
      reasoningEffort: "medium",
    },
    trials: [trial("cycle-1-smoke")],
    studyPlanDigest: "f".repeat(64),
    targeted: {
      cycle: 1,
      predecessor_sha256: sha(originals["document-study-plan.json"]),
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
  return { options, originals, calls };
}

async function retained(directory: string, files: Record<string, string>) {
  for (const [name, raw] of Object.entries(files))
    expect(await readFile(resolve(directory, name), "utf8")).toBe(raw);
}
const development = (options: RunOptions, prefix = "cycle-1"): RunOptions => ({
  ...options,
  kind: "development",
  trials: [trial(`${prefix}-full`), trial(`${prefix}-retrieved`)],
});

test("invalid targeted cycles, kinds, predecessor hashes and stage sizes dispatch nothing", async () => {
  const changes: Array<(options: RunOptions) => RunOptions> = [
    (o) => ({ ...o, targeted: { ...o.targeted!, cycle: 0 as 1 } }),
    (o) => ({ ...o, targeted: { ...o.targeted!, cycle: 3 as 1 } }),
    (o) => ({ ...o, kind: "assessment" }),
    (o) => ({ ...o, kind: "ablation" }),
    (o) => ({
      ...o,
      targeted: { ...o.targeted!, predecessor_sha256: "bad-digest" },
    }),
    (o) => ({ ...o, trials: [trial("smoke-a"), trial("smoke-b")] }),
    (o) => ({
      ...development(o),
      trials: [trial("dev-a"), trial("dev-b"), trial("dev-c")],
    }),
  ];
  for (const change of changes) {
    const { options, originals, calls } = await setup();
    await expect(runDocumentBatch(change(options))).rejects.toThrow(
      /Invalid targeted|bounded document/,
    );
    expect(calls).toEqual({ counts: 0, generations: 0 });
    expect((await readdir(options.directory)).sort()).toEqual(
      Object.keys(originals).sort(),
    );
    await retained(options.directory, originals);
  }
});

test("targeted smoke preserves the original study and captures, and its immutable claim prevents replay", async () => {
  const { options, originals, calls } = await setup();
  const result = await runDocumentBatch(options);
  expect(result.summary.stopped).toBeNull();
  expect(result.summary.execution_mode).toBe("controlled");
  expect(result.summary.ledger.total_provider_requests).toBe(2);
  const plan = JSON.parse(
    await readFile(resolve(result.directory, "plan.json"), "utf8"),
  );
  const captureRaw = await readFile(
    resolve(result.directory, "doc-cycle-1-smoke.result.json"),
    "utf8",
  );
  const capture = JSON.parse(captureRaw);
  for (const record of [plan, capture]) {
    expect(record.evaluation_purpose).toBe(
      "targeted_development_regression_not_fresh_assessment",
    );
    expect(record.targeted).toEqual(options.targeted);
    expect(record.execution_mode).toBe("controlled");
  }
  expect(capture.semantic_support).toBe("not_evaluated");
  expect(capture.human_observations).toBe(0);
  expect(captureRaw).not.toContain(options.config.apiKey);
  const files = {
    ...originals,
    "document-targeted-1-study-plan.json": await readFile(
      resolve(options.directory, "document-targeted-1-study-plan.json"),
      "utf8",
    ),
    "document-targeted-1-smoke.claimed.json": await readFile(
      resolve(options.directory, "document-targeted-1-smoke.claimed.json"),
      "utf8",
    ),
  };
  await expect(
    runDocumentBatch({ ...options, trials: [trial("replacement-smoke")] }),
  ).rejects.toThrow(/EEXIST/);
  expect(calls).toEqual({ counts: 1, generations: 1 });
  await retained(options.directory, files);
  expect(
    await readFile(
      resolve(result.directory, "doc-cycle-1-smoke.result.json"),
      "utf8",
    ),
  ).toBe(captureRaw);
});

test("development requires its own cycle smoke and rejects changed predecessor bytes, plan, source and configuration", async () => {
  const missing = await setup();
  await expect(runDocumentBatch(development(missing.options))).rejects.toThrow(
    /ENOENT/,
  );
  expect(missing.calls).toEqual({ counts: 0, generations: 0 });
  for (const change of [
    "predecessor",
    "plan",
    "source",
    "configuration",
  ] as const) {
    const { options, originals, calls } = await setup();
    await runDocumentBatch(options);
    let next = development(options);
    if (change === "predecessor") {
      // Semantically identical JSON with different immutable bytes must fail.
      await writeFile(
        resolve(options.directory, "document-study-plan.json"),
        originals["document-study-plan.json"] + " ",
      );
    } else if (change === "plan")
      next = { ...next, studyPlanDigest: "1".repeat(64) };
    else if (change === "source")
      next = {
        ...next,
        source: async () => ({ ...source, head: "c".repeat(40) }),
      };
    else {
      const path = resolve(
        options.directory,
        "document-targeted-1-study-plan.json",
      );
      const study = JSON.parse(await readFile(path, "utf8"));
      await writeFile(
        path,
        JSON.stringify({ ...study, configuration_digest: "2".repeat(64) }),
      );
    }
    await expect(runDocumentBatch(next)).rejects.toThrow(
      /predecessor identity|Frozen document study/,
    );
    expect(calls).toEqual({ counts: 1, generations: 1 });
    expect(await readdir(options.directory)).not.toContain(
      "document-targeted-1-development.claimed.json",
    );
    expect(
      (await CampaignLedger.inspect(options.directory, campaign))
        .total_provider_requests,
    ).toBe(2);
  }
});

test("changed execution limits cannot enter targeted development", async () => {
  const { options, calls } = await setup();
  await runDocumentBatch(options);
  await expect(
    runDocumentBatch({
      ...development(options),
      config: {
        ...options.config,
        maxOutputTokens: options.config.maxOutputTokens - 1,
      },
    }),
  ).rejects.toThrow(/does not match/);
  expect(calls).toEqual({ counts: 1, generations: 1 });
});

test("cycle two requires cycle one and a distinct source, with at most six reviews across both immutable stages", async () => {
  const missing = await setup();
  await expect(
    runDocumentBatch({
      ...missing.options,
      targeted: { ...missing.options.targeted!, cycle: 2 },
    }),
  ).rejects.toThrow(/ENOENT/);
  expect(missing.calls).toEqual({ counts: 0, generations: 0 });
  const { options, originals, calls } = await setup();
  await runDocumentBatch(options);
  const firstDevelopment = await runDocumentBatch(development(options));
  expect(firstDevelopment.summary.completed_trial_ids).toHaveLength(2);
  const sameSource = {
    ...options,
    targeted: { ...options.targeted!, cycle: 2 as const },
    trials: [trial("cycle-2-smoke")],
  };
  await expect(runDocumentBatch(sameSource)).rejects.toThrow(
    /second repair cycle requires/,
  );
  expect(calls.generations).toBe(3);
  const second = {
    ...sameSource,
    studyPlanDigest: "3".repeat(64),
    source: async () => ({ ...source, head: "c".repeat(40) }),
  };
  await runDocumentBatch(second);
  const secondDevelopment = await runDocumentBatch(
    development(second, "cycle-2"),
  );
  expect(secondDevelopment.summary.completed_trial_ids).toHaveLength(2);
  expect(secondDevelopment.summary.ledger.total_provider_requests).toBe(12);
  expect(calls).toEqual({ counts: 6, generations: 6 });
  for (const base of [options, second]) {
    await expect(
      runDocumentBatch({
        ...base,
        trials: [trial(`extra-smoke-${base.targeted!.cycle}`)],
      }),
    ).rejects.toThrow(/EEXIST/);
    await expect(
      runDocumentBatch({
        ...development(base),
        trials: [trial(`extra-dev-${base.targeted!.cycle}`)],
      }),
    ).rejects.toThrow(/EEXIST/);
  }
  await expect(
    runDocumentBatch({
      ...second,
      targeted: { ...second.targeted!, cycle: 3 as 1 },
    }),
  ).rejects.toThrow(/Invalid targeted/);
  expect(calls).toEqual({ counts: 6, generations: 6 });
  await retained(options.directory, originals);
  const claims = (await readdir(options.directory)).filter((name) =>
    /^document-targeted-[12]-(smoke|development)\.claimed\.json$/.test(name),
  );
  expect(claims).toHaveLength(4);
});

test("failed targeted development preserves the consumed request, capture and unattempted remainder without replay", async () => {
  const { options, originals, calls } = await setup();
  await runDocumentBatch(options);
  const next = development(options);
  next.controlledProvider = async () => {
    calls.generations++;
    throw new ProviderFault("provider_error");
  };
  const result = await runDocumentBatch(next);
  expect(result.summary.stopped).toBe("provider_error");
  expect(result.summary.completed_trial_ids).toEqual(["doc-cycle-1-full"]);
  expect(result.summary.unattempted_trial_ids).toEqual([
    "doc-cycle-1-retrieved",
  ]);
  expect(result.summary.ledger.total_provider_requests).toBe(4);
  expect(result.summary.ledger.unresolved_dispatch_ids).toEqual(["call-004"]);
  expect(result.summary.ledger.unknown_usage_reservation_microusd).toBe(40200);
  const path = resolve(result.directory, "doc-cycle-1-full.result.json");
  const raw = await readFile(path, "utf8");
  const capture = JSON.parse(raw);
  expect(capture.result.status).toBe("failed");
  expect(capture.result.run.attempts).toHaveLength(1);
  expect(capture.evaluation_purpose).toBe(
    "targeted_development_regression_not_fresh_assessment",
  );
  const preserved = await Promise.all(
    [
      resolve(result.directory, "doc-cycle-1-full.request-1.json"),
      resolve(options.directory, "dispatches/call-004.reservation.json"),
      resolve(options.directory, "dispatches/call-004.observation.json"),
      resolve(
        options.directory,
        "document-targeted-1-development.claimed.json",
      ),
    ].map(async (file) => ({ file, bytes: await readFile(file) })),
  );
  await expect(runDocumentBatch(next)).rejects.toThrow(/unresolved accounting/);
  expect(calls).toEqual({ counts: 2, generations: 2 });
  expect(await readFile(path, "utf8")).toBe(raw);
  for (const { file, bytes } of preserved)
    expect(await readFile(file)).toEqual(bytes);
  await retained(options.directory, originals);
});
