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
import {
  runDocumentBatch,
  assertDocumentSmokeInspection,
} from "../evaluation/document-runner";
import { projectDocumentRecording } from "../lib/server/document-recordings";
import { recordingMatchesCase } from "../lib/domain/document-review";
import { loadApprovedPacket } from "../lib/server/approved-packet";
import { createCampaignProvider } from "../evaluation/campaign-provider";
import { campaignDirectory } from "../evaluation/live-runner";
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
import type { PreparedRequest } from "../lib/server/provider-readiness";

const campaign = {
  ...campaignFile,
  campaign_id: "controlled-document-campaign",
} as CampaignConfig;
const source = {
  head: "a".repeat(40),
  dirty: false,
  patch_sha256: "b".repeat(64),
};
const config = {
  ...loadLiveConfig({ NODE_ENV: "test" }),
  enabled: true,
  model: campaign.model,
  apiKey: "NEVER_CAPTURE_DOCUMENT_SECRET",
  serviceTier: "default" as const,
  reasoningEffort: "medium" as const,
};
const locator = {
  document_id: "doc-observations",
  document_version: "1.0",
  document_sha256: "a".repeat(64),
  kind: "pdf_page" as const,
  physical_page: 1,
};
const text = "CONTROLLED_SUPPLIED_EVIDENCE Quality outcomes remain incomplete.";
const passage = {
  passage_id: `passage-${documentDigest({ locator, text })}`,
  pack_id: "test-pack",
  locator,
  text,
};
const context = selectDocumentContext(
  {
    corpus_version: "controlled-1",
    index_digest: "b".repeat(64),
    manifest_sha256: "c".repeat(64),
    pack_ids: ["test-pack"],
    passages: [passage],
    unavailable_documents: [],
  },
  {
    packId: "test-pack",
    query: "quality outcomes",
    mode: "retrieved_documents",
    topK: 1,
  },
);
const counter = async (prepared: PreparedRequest) => ({
  payload_digest: prepared.payloadDigest,
  input_tokens: 100,
  counted_at: new Date().toISOString(),
  request_id: null,
});
const provider: ReviewProvider = async (input) => ({
  raw: JSON.stringify({
    findings: DOCUMENT_DIMENSIONS.map(({ id }, i) => ({
      id: `f-${i}`,
      claim_id: id,
      status: "needs_domain_review",
      materiality: "material",
      explanation: "Controlled software response, not model evidence.",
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
      evidence_needed: "Source inspection",
      decision_change_condition: "Support confirmed",
      owner_role: "Reviewer",
    },
    unresolved_questions: [],
  }),
  model: input.config.model,
  responseId: "controlled-response",
  usage: { input_tokens: 100, output_tokens: 100, total_tokens: 200 },
});
async function setup() {
  const directory = await mkdtemp(resolve(tmpdir(), "ail-doc-campaign-"));
  return {
    kind: "smoke" as const,
    campaign,
    config,
    directory,
    trials: [
      { trial_id: "doc-controlled-1", case_id: "quality-regression", context },
    ],
    controlledProvider: provider,
    controlledCounter: counter,
    source: async () => source,
  };
}

test("document requests share persistent counting, generation reservations and private exact payload capture", async () => {
  const options = await setup();
  const result = await runDocumentBatch(options);
  expect(result.summary.stopped).toBeNull();
  expect(result.summary.execution_mode).toBe("controlled");
  expect(result.summary.ledger.total_provider_requests).toBe(2);
  expect(result.summary.ledger.committed_microusd).toBe(40200);
  const capture = JSON.parse(
    await readFile(
      resolve(result.directory, "doc-controlled-1.result.json"),
      "utf8",
    ),
  );
  const recording = projectDocumentRecording(
    capture,
    "d".repeat(64),
    "quality-regression",
  );
  expect(
    recordingMatchesCase(
      recording,
      "quality-regression",
      capture.request.binding.case_digest,
    ),
  ).toBe(true);
  expect(
    recordingMatchesCase(
      recording,
      "supported-pilot",
      capture.request.binding.case_digest,
    ),
  ).toBe(false);
  expect(
    recordingMatchesCase(
      { ...recording, result: { ...recording.result, review: null } },
      "quality-regression",
      capture.request.binding.case_digest,
    ),
  ).toBe(false);
  const corrupt = structuredClone(capture);
  corrupt.context.passages[0].text = "Changed evidence";
  expect(() =>
    projectDocumentRecording(corrupt, "d".repeat(64), "quality-regression"),
  ).toThrow();
  const requestText = await readFile(
    resolve(result.directory, "doc-controlled-1.request-1.json"),
    "utf8",
  );
  const request = JSON.parse(requestText);
  expect(requestText).not.toContain(config.apiKey);
  expect(requestText).toContain(text);
  expect(request.binding).toEqual(capture.request.binding);
  expect(capture.result.checks.policy).toBe("not_checked");
  expect(request.payload_digest).toBe(
    result.summary.ledger.reservations[1].payload_digest,
  );
  expect(result.summary.ledger.reservations[1].count_request_id).toBe(
    result.summary.ledger.reservations[0].dispatch_id,
  );
  await expect(runDocumentBatch(options)).rejects.toThrow();
  expect(
    (await CampaignLedger.inspect(options.directory, campaign))
      .total_provider_requests,
  ).toBe(2);
});

test("legacy live routing and smoke claim coverage cannot bypass preserved campaign or cited output", async () => {
  expect(
    campaignDirectory({ ...campaign, campaign_id: "felipe-ail-2026-12-01" }),
  ).toBe(
    "/Users/felipefurtado/Projects/ai-investment-lab/evaluation/runs/campaign-felipe-ail-2026-12-01",
  );
  const options = await setup();
  const result = await runDocumentBatch(options);
  const capturePath = resolve(result.directory, "doc-controlled-1.result.json");
  const capture = JSON.parse(await readFile(capturePath, "utf8"));
  // Deliberately actual-shaped software fixture in a temporary controlled ledger.
  // This is a gate-rejection test and is never retained as real model evidence.
  capture.execution_mode = "actual_provider";
  const bytes = JSON.stringify(capture);
  await writeFile(capturePath, bytes);
  const inspection = {
    kind: "document_cited_claim_inspection",
    review_type: "agent_assisted_developer_semantic_review",
    status: "supported_at_inspected_scope",
    capture_path: `${result.summary.batch_id}/doc-controlled-1.result.json`,
    capture_sha256: createHash("sha256").update(bytes).digest("hex"),
    scope: "all_findings_action_and_next_evidence",
    claims: [
      {
        target: "invented",
        claim: "unrelated claim",
        passage_ids: [passage.passage_id],
        judgment: "supported",
        observation: "Controlled test",
      },
    ],
  };
  const path = resolve(result.directory, "inspection.json");
  await writeFile(path, JSON.stringify(inspection));
  await expect(
    assertDocumentSmokeInspection(
      path,
      options.directory,
      source,
      capture.request.binding.configuration_digest,
    ),
  ).rejects.toThrow("cover every");
  inspection.claims = [
    ...capture.result.review.findings.map(
      (f: { id: string; explanation: string }) => ({
        target: `finding:${f.id}`,
        claim: f.explanation,
        passage_ids: [passage.passage_id],
        judgment: "supported",
        observation: "Controlled mechanics test only",
      }),
    ),
    {
      target: "action_rationale",
      claim: capture.result.review.action_rationale,
      passage_ids: [passage.passage_id],
      judgment: "supported",
      observation: "Controlled test",
    },
    {
      target: "next_evidence",
      claim: JSON.stringify(capture.result.review.next_evidence),
      passage_ids: [passage.passage_id],
      judgment: "supported",
      observation: "Controlled test",
    },
  ];
  await writeFile(path, JSON.stringify(inspection));
  await expect(
    assertDocumentSmokeInspection(
      path,
      options.directory,
      source,
      capture.request.binding.configuration_digest,
    ),
  ).resolves.toMatchObject({
    path: `${result.summary.batch_id}/inspection.json`,
  });
  inspection.claims[0].claim = "Different unsupported claim";
  await writeFile(path, JSON.stringify(inspection));
  await expect(
    assertDocumentSmokeInspection(
      path,
      options.directory,
      source,
      capture.request.binding.configuration_digest,
    ),
  ).rejects.toThrow("bind every");
});

test("one correction is freshly counted and captured, preserving the original output", async () => {
  const options = await setup();
  let calls = 0;
  options.controlledProvider = async (input) =>
    ++calls === 1
      ? { ...(await provider(input)), raw: "not JSON" }
      : provider(input);
  const result = await runDocumentBatch(options);
  expect(result.summary.ledger.total_provider_requests).toBe(4);
  const capture = JSON.parse(
    await readFile(
      resolve(result.directory, "doc-controlled-1.result.json"),
      "utf8",
    ),
  );
  expect(capture.result.run.attempts).toHaveLength(2);
  expect(capture.result.run.attempts[0].raw_output).toBe("not JSON");
  const repaired = await readFile(
    resolve(result.directory, "doc-controlled-1.request-2.json"),
    "utf8",
  );
  expect(repaired).toContain("not JSON");
  expect(repaired).not.toContain(config.apiKey);
});

test("count failure preserves its dispatched request and prevents generation", async () => {
  const options = await setup();
  let generated = 0;
  options.controlledCounter = async () => {
    throw new Error("transport failure");
  };
  options.controlledProvider = async (input) => {
    generated++;
    return provider(input);
  };
  const result = await runDocumentBatch(options);
  expect(generated).toBe(0);
  expect(result.summary.ledger.total_provider_requests).toBe(1);
  expect(result.summary.ledger.unresolved_dispatch_ids).toEqual(["call-001"]);
  expect(result.summary.stopped).toBe("provider_error");
});

test("unknown generation usage stays reserved and halts later trials", async () => {
  const options = await setup();
  options.trials.push({ ...options.trials[0], trial_id: "doc-controlled-2" });
  options.kind = "development" as "smoke";
  options.controlledProvider = async () => {
    throw new ProviderFault("provider_error");
  };
  const result = await runDocumentBatch(options);
  expect(result.summary.ledger.total_provider_requests).toBe(2);
  expect(result.summary.unattempted_trial_ids).toEqual(["doc-controlled-2"]);
  expect(result.summary.ledger.unknown_usage_reservation_microusd).toBe(40200);
});

test("source mutation preserves captured evidence but stops comparison", async () => {
  const options = await setup();
  let changed = false;
  options.source = async () => (changed ? { ...source, dirty: true } : source);
  options.controlledProvider = async (input) => {
    changed = true;
    return provider(input);
  };
  const result = await runDocumentBatch(options);
  expect(result.summary.stopped).toBe("source_changed");
  const capture = JSON.parse(
    await readFile(
      resolve(result.directory, "doc-controlled-1.result.json"),
      "utf8",
    ),
  );
  expect(capture.comparison_valid).toBe(false);
  expect(capture.result.status).toBe("ready");
});

test("bounded capacity and invalid inputs fail before dispatch", async () => {
  const options = await setup();
  options.campaign = { ...campaign, max_calls: 3 };
  await expect(runDocumentBatch(options)).rejects.toThrow("capacity");
  expect(
    (await CampaignLedger.inspect(options.directory, options.campaign))
      .total_provider_requests,
  ).toBe(0);
  const other = await setup();
  other.trials[0].context = { ...context, context_digest: "c".repeat(64) };
  await expect(runDocumentBatch(other)).rejects.toThrow("identity changed");
  expect(await readdir(other.directory)).toEqual([]);
});

test("an earlier count deadline retains its own cancellation and cannot generate", async () => {
  const { directory } = await setup();
  const ledger = await CampaignLedger.acquire(directory, {
    ...campaign,
    timeout_ms: 50,
  });
  const signal = new AbortController().signal;
  let generated = false;
  try {
    const counted = createCampaignProvider({
      ledger,
      directory,
      trialId: "doc-inner-timeout",
      controlledProvider: async (input) => {
        generated = true;
        return provider(input);
      },
      controlledCounter: async () => new Promise(() => {}),
    });
    await expect(
      counted.provider({
        signal,
        config: { ...config, timeoutMs: 90000 },
        documentContext: context,
        approved: loadApprovedPacket("quality-regression", "1.0")!,
      }),
    ).rejects.toThrow();
    await counted.settle();
    expect(signal.aborted).toBe(false);
    expect(generated).toBe(false);
    const status = await ledger.summary();
    expect(status.observations[0].diagnostic?.category).toBe("cancelled");
    expect(status.dispatch_blocker_ids).toEqual(["call-001"]);
  } finally {
    await ledger.close();
  }
});
