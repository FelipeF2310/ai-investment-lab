import { readFile, realpath } from "node:fs/promises";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { digest } from "../lib/server/approved-packet";
import { loadApprovedPacket } from "../lib/server/approved-packet";
import { createDocumentBinding } from "../lib/server/document-execution";
import { sourceIdentity } from "../../scripts/verify.mjs";
import {
  createDocumentIndexLoader,
  selectDocumentContext,
  DOCUMENT_RETRIEVAL_VERSION,
  documentDigest,
} from "../lib/server/document-retrieval";
import { campaignExecutionConfig } from "./live-runner";
import { CampaignLedger } from "./campaign-ledger";
import type { CampaignConfig } from "./campaign-ledger";
import type { LiveConfig } from "../lib/server/live-config";
import type {
  DocumentContext,
  RuntimeDocumentIndex,
} from "../lib/server/document-retrieval";
import {
  canonicalDocumentCampaign,
  documentRepositoryRoot,
  runDocumentBatch,
  assertDocumentSmokeInspection,
} from "./document-runner";

// The private plan is frozen by the integration owner. It contains source
// allowlists and evaluation allocation, never model answers. No request/UI can
// choose a filesystem path or override this command's accounting destination.
export default async function main() {
  const command = process.env.AIL_DOCUMENT_COMMAND;
  const { campaign, directory } = await canonicalDocumentCampaign();
  const config = campaignExecutionConfig(campaign);
  const prior = await CampaignLedger.inspect(directory, campaign);
  if (command === "preflight") {
    console.info(
      JSON.stringify(
        {
          campaign_id: campaign.campaign_id,
          canonical_directory: directory,
          credentials_present: !!config.apiKey,
          total_provider_requests: prior.total_provider_requests,
          committed_microusd: prior.committed_microusd,
          observed_estimate_microusd: prior.observed_estimate_microusd,
          unresolved_dispatch_ids: prior.unresolved_dispatch_ids,
          unknown_count_outcome_ids: prior.unknown_count_outcome_ids,
          reconciled_count_dispatch_ids: prior.reconciled_count_dispatch_ids,
          abandoned_trial_ids: prior.abandoned_trial_ids,
          accounting_violation_dispatch_ids:
            prior.accounting_violation_dispatch_ids,
          provider_requests_this_command: 0,
          gates:
            "Frozen local allocation, current full verification and inspected document smoke required at dispatch.",
        },
        null,
        2,
      ),
    );
    return;
  }
  if (command === "targeted-smoke" || command === "targeted-development") {
    await targeted(command, campaign, config, directory);
    return;
  }
  if (command === "retrieval-remaining") {
    await targeted("targeted-smoke", campaign, config, directory, true, true);
    return;
  }
  if (command === "retrieval-smoke" || command === "retrieval-development") {
    await targeted(
      command === "retrieval-smoke" ? "targeted-smoke" : "targeted-development",
      campaign,
      config,
      directory,
      true,
    );
    return;
  }
  if (
    command === "assessment-followup-smoke" ||
    command === "assessment-followup"
  ) {
    await freshAssessment(command, campaign, config, directory);
    return;
  }
  if (
    !["smoke", "development", "ablation", "assessment"].includes(command ?? "")
  )
    throw new Error("Choose a bounded document execution command.");
  const plan = JSON.parse(
    await readFile(
      resolve(
        documentRepositoryRoot,
        ".artifacts/thursday/document-study/execution.json",
      ),
      "utf8",
    ),
  );
  if (
    plan.schema_version !== 1 ||
    plan.campaign_id !== campaign.campaign_id ||
    !Array.isArray(plan.development_pack_ids) ||
    plan.development_pack_ids.length !== 6 ||
    !Array.isArray(plan.assessment_pack_ids) ||
    plan.assessment_pack_ids.length !== 2 ||
    new Set([...plan.development_pack_ids, ...plan.assessment_pack_ids])
      .size !== 8
  )
    throw new Error(
      "Frozen six-development/two-assessment allocation required.",
    );
  const definition = plan.groups[command!];
  if (!definition || !Array.isArray(definition.trials))
    throw new Error("Missing bounded trial group.");
  const assessment = command === "assessment";
  const allowed = assessment
    ? plan.assessment_pack_ids
    : plan.development_pack_ids;
  const indexDefinition = assessment
    ? plan.assessment_index
    : plan.development_index;
  const corpusRoot = await realpath(indexDefinition.repositoryRoot);
  if (
    ![
      await realpath(documentRepositoryRoot),
      "/Users/felipefurtado/Projects/ai-investment-lab",
    ].includes(corpusRoot)
  )
    throw new Error("Unapproved local corpus root.");
  if (assessment) {
    // Assessment cannot be used to fill missing development observations. It
    // remains frozen until paired runs and their recorded inspection exist.
    const claim = JSON.parse(
      await readFile(
        resolve(directory, "document-development.claimed.json"),
        "utf8",
      ),
    );
    if (!/^document-development-[a-f0-9-]{36}$/.test(claim.batch_id))
      throw new Error("Development identity missing.");
    const summary = JSON.parse(
      await readFile(
        resolve(directory, claim.batch_id, "summary.json"),
        "utf8",
      ),
    );
    const batchPlan = JSON.parse(
      await readFile(resolve(directory, claim.batch_id, "plan.json"), "utf8"),
    );
    const recorded = JSON.parse(
      await readFile(
        resolve(directory, claim.batch_id, "semantic-review.json"),
        "utf8",
      ),
    );
    if (
      summary.execution_mode !== "actual_provider" ||
      summary.stopped !== null ||
      summary.completed_trial_ids.length !== 12 ||
      summary.unattempted_trial_ids.length ||
      recorded.kind !== "agent_assisted_developer_semantic_review" ||
      recorded.summary_digest !== digest(summary) ||
      recorded.trial_ids?.slice().sort().join() !==
        summary.completed_trial_ids.slice().sort().join()
    )
      throw new Error(
        "Paired development observations and their source inspection are required before assessment.",
      );
    if (
      batchPlan.study_plan_digest !== digest(plan) ||
      !Array.isArray(recorded.inspections) ||
      recorded.inspections.length !== 12
    )
      throw new Error("Frozen allocation and per-output inspections required.");
    const developmentIndex = await createDocumentIndexLoader({
      ...plan.development_index,
      allowedPackIds: plan.development_pack_ids,
    })();
    const source = await sourceIdentity(documentRepositoryRoot);
    for (const trial of plan.groups.development.trials) {
      const context = selectDocumentContext(developmentIndex, {
        packId: trial.pack_id,
        mode: trial.mode,
        query: trial.query,
        topK: plan.top_k,
      });
      const approved = loadApprovedPacket(trial.case_id, "1.0");
      if (!approved) throw new Error("Unapproved development case identity.");
      const binding = createDocumentBinding(approved, context, config);
      const planned = batchPlan.trials.find(
        (item: { trial_id: string }) => item.trial_id === trial.trial_id,
      );
      const capturePath = `${claim.batch_id}/${trial.trial_id}.result.json`;
      const capture = JSON.parse(
        await readFile(resolve(directory, capturePath), "utf8"),
      );
      const receipt = recorded.inspections.find(
        (item: { trial_id: string }) => item.trial_id === trial.trial_id,
      );
      if (
        !summary.completed_trial_ids.includes(trial.trial_id) ||
        !planned ||
        digest(planned.context) !== digest(context) ||
        digest(planned.request.binding) !== digest(binding) ||
        digest(capture.context) !== digest(context) ||
        digest(capture.request.binding) !== digest(binding) ||
        !receipt ||
        receipt.path !== `${claim.batch_id}/${trial.trial_id}.inspection.json`
      )
        throw new Error(
          "Development captures do not match frozen pack/query/configuration allocation.",
        );
      const inspectionPath = resolve(directory, receipt.path);
      const inspected = await assertDocumentSmokeInspection(
        inspectionPath,
        directory,
        source,
        binding.configuration_digest,
        "development",
      );
      const details = JSON.parse(await readFile(inspectionPath, "utf8"));
      if (
        details.capture_path !== capturePath ||
        inspected.sha256 !== receipt.sha256
      )
        throw new Error("Per-output inspection identity changed.");
    }
  }
  const index = await createDocumentIndexLoader({
    ...indexDefinition,
    allowedPackIds: allowed,
  })();
  const trials = definition.trials.map(
    (trial: {
      trial_id: string;
      case_id: string;
      pack_id: string;
      mode: "full_documents" | "retrieved_documents";
      query: string;
      exclude_passage_ids?: string[];
    }) => {
      if (
        !allowed.includes(trial.pack_id) ||
        (command !== "ablation" && trial.exclude_passage_ids?.length)
      )
        throw new Error("Trial falls outside its frozen allocation.");
      return {
        trial_id: trial.trial_id,
        case_id: trial.case_id,
        context: selectDocumentContext(index, {
          packId: trial.pack_id,
          mode: trial.mode,
          query: trial.query,
          topK: plan.top_k,
          excludePassageIds: trial.exclude_passage_ids,
        }),
      };
    },
  );
  if (command === "development" || command === "assessment") {
    if (trials.length !== allowed.length * 2)
      throw new Error(
        "Every allocated pack needs one full and one retrieved trial.",
      );
    for (const pack of allowed) {
      const pair = trials.filter(
        (t: { context: { pack_id: string } }) => t.context.pack_id === pack,
      );
      if (
        pair.length !== 2 ||
        new Set(pair.map((t: { context: { mode: string } }) => t.context.mode))
          .size !== 2 ||
        new Set(
          pair.map((t: { context: { query: string } }) => t.context.query),
        ).size !== 1
      )
        throw new Error("Paired same-question comparison required.");
    }
  }
  let smokeInspection: string | undefined;
  if (command !== "smoke") {
    const claim = JSON.parse(
      await readFile(resolve(directory, "document-smoke.claimed.json"), "utf8"),
    );
    if (!/^document-smoke-[a-f0-9-]{36}$/.test(claim.batch_id))
      throw new Error("Document smoke identity missing.");
    smokeInspection = resolve(directory, claim.batch_id, "inspection.json");
  }
  const result = await runDocumentBatch({
    kind: command as "smoke" | "development" | "ablation" | "assessment",
    campaign,
    config,
    directory,
    trials,
    verification: plan.verification,
    smokeInspection,
    studyPlanDigest: digest(plan),
  });
  const {
    reservations: ignoredReservations,
    observations: ignoredObservations,
    ...accounting
  } = result.summary.ledger;
  void ignoredReservations;
  void ignoredObservations;
  console.info(
    JSON.stringify(
      {
        directory: result.directory,
        kind: command,
        completed: result.summary.completed_trial_ids,
        unattempted: result.summary.unattempted_trial_ids,
        stopped: result.summary.stopped,
        accounting,
        semantic_support: "not_evaluated",
        human_observations: 0,
      },
      null,
      2,
    ),
  );
}

// One post-repair allocation. Prior observations remain historical and the
// runner enforces a fixed namespace, two fresh pairs and no exposed inputs.
async function freshAssessment(
  command: "assessment-followup-smoke" | "assessment-followup",
  campaign: CampaignConfig,
  config: LiveConfig,
  directory: string,
) {
  const plan = JSON.parse(
    await readFile(
      resolve(
        documentRepositoryRoot,
        ".artifacts/thursday/assessment-followup/execution.json",
      ),
      "utf8",
    ),
  );
  const kind = command === "assessment-followup-smoke" ? "smoke" : "assessment";
  const hash = (bytes: Uint8Array) =>
    createHash("sha256").update(bytes).digest("hex");
  if (
    plan.schema_version !== 1 ||
    plan.version !== 1 ||
    plan.purpose !== "fresh_assessment_followup" ||
    plan.campaign_id !== campaign.campaign_id ||
    !Array.isArray(plan.assessment_pack_ids) ||
    plan.assessment_pack_ids.length !== 2 ||
    new Set(plan.assessment_pack_ids).size !== 2 ||
    plan.top_k !== 8 ||
    !Array.isArray(plan.trials) ||
    plan.trials.length !== 4 ||
    new Set([
      plan.smoke?.trial_id,
      ...plan.trials.map((t: { trial_id: string }) => t.trial_id),
    ]).size !== 5
  )
    throw new Error("One frozen two-pack assessment allocation required.");
  // Rubric and source-reconciliation files are pinned local prerequisites,
  // never evidence passages or model input. Read their bytes only for hashing.
  for (const [key, prefix] of [
    ["rubric", "fixtures/document-corpus/assessment-followup-v1/evaluation/"],
    ["reconciliation", ".artifacts/thursday/assessment-followup/review/"],
    ["behavior_freeze", ".artifacts/thursday/assessment-followup/"],
  ]) {
    const item = plan[key];
    if (
      !item ||
      typeof item.path !== "string" ||
      !item.path.startsWith(prefix) ||
      item.path.split("/").includes("..") ||
      !/^[a-f0-9]{64}$/.test(item.sha256)
    )
      throw new Error("Frozen assessment prerequisite missing.");
    const full = resolve(documentRepositoryRoot, item.path);
    if (
      (await realpath(full)) !== full ||
      hash(await readFile(full)) !== item.sha256
    )
      throw new Error("Frozen assessment prerequisite changed.");
  }
  const freeze = JSON.parse(
    await readFile(
      resolve(documentRepositoryRoot, plan.behavior_freeze.path),
      "utf8",
    ),
  );
  for (const [file, expected] of Object.entries(freeze.files)) {
    if (
      hash(await readFile(resolve(documentRepositoryRoot, file))) !== expected
    )
      throw new Error(
        "Frozen model/retrieval behavior changed before assessment.",
      );
  }
  const reconciliation = JSON.parse(
    await readFile(
      resolve(documentRepositoryRoot, plan.reconciliation.path),
      "utf8",
    ),
  );
  assertFreshReconciliation(reconciliation, plan);
  if (
    !Array.isArray(plan.readiness) ||
    plan.readiness.length !== 3 ||
    new Set(
      plan.readiness.map((item: { capture_path: string }) => item.capture_path),
    ).size !== 3
  )
    throw new Error(
      "Inspected repaired-candidate smoke and two regressions required.",
    );
  const development = plan.development_prerequisite;
  if (!/^document-development-[a-f0-9-]{36}$/.test(development?.batch_id))
    throw new Error("Historical paired development prerequisite missing.");
  const summaryBytes = await readFile(
    resolve(directory, development.batch_id, "summary.json"),
  );
  const reviewBytes = await readFile(
    resolve(directory, development.batch_id, "semantic-review.json"),
  );
  const summary = JSON.parse(summaryBytes.toString());
  const review = JSON.parse(reviewBytes.toString());
  if (
    hash(summaryBytes) !== development.summary_sha256 ||
    hash(reviewBytes) !== development.review_sha256 ||
    summary.execution_mode !== "actual_provider" ||
    summary.stopped !== null ||
    summary.completed_trial_ids?.length !== 12 ||
    summary.unattempted_trial_ids?.length !== 0 ||
    review.kind !== "agent_assisted_developer_semantic_review" ||
    review.summary_digest !== digest(summary)
  )
    throw new Error(
      "Preserved twelve-output development and its review required.",
    );
  for (const item of plan.readiness) {
    if (
      !/^document-(smoke|development)-[a-f0-9-]{36}\/doc-[a-f0-9-]{36}\.result\.json$/.test(
        item.capture_path,
      ) ||
      !/^[a-f0-9]{64}$/.test(item.capture_sha256) ||
      !/^[a-f0-9]{64}$/.test(item.inspection_sha256)
    )
      throw new Error("Invalid repaired-candidate readiness record.");
    const bytes = await readFile(resolve(directory, item.capture_path));
    if (hash(bytes) !== item.capture_sha256)
      throw new Error("Readiness capture changed.");
    const capture = JSON.parse(bytes.toString());
    if (
      capture.evaluation_purpose !==
        "targeted_development_regression_not_fresh_assessment" ||
      capture.result.status !== "ready"
    )
      throw new Error("Inspected repaired-candidate outputs required.");
    const approved = loadApprovedPacket(capture.request.binding.case_id, "1.0");
    if (
      !approved ||
      createDocumentBinding(approved, capture.context, config)
        .configuration_digest !== capture.request.binding.configuration_digest
    )
      throw new Error("Repaired-candidate configuration changed.");
    const receipt = await assertDocumentSmokeInspection(
      resolve(directory, item.inspection_path),
      directory,
      capture.source_before,
      capture.request.binding.configuration_digest,
      capture.kind,
    );
    const inspection = JSON.parse(
      await readFile(resolve(directory, item.inspection_path), "utf8"),
    );
    if (
      receipt.sha256 !== item.inspection_sha256 ||
      inspection.capture_path !== item.capture_path
    )
      throw new Error("Readiness inspection binding changed.");
  }
  let trials;
  let smokeInspection: string | undefined;
  if (kind === "smoke") {
    const smoke = plan.smoke;
    if (
      !/^document-(smoke|development)-[a-f0-9-]{36}\/doc-[a-f0-9-]{36}\.result\.json$/.test(
        smoke.capture_path,
      ) ||
      !/^[a-f0-9]{64}$/.test(smoke.capture_sha256)
    )
      throw new Error("Pinned development smoke input required.");
    const bytes = await readFile(resolve(directory, smoke.capture_path));
    if (hash(bytes) !== smoke.capture_sha256)
      throw new Error("Smoke input changed.");
    const prior = JSON.parse(bytes.toString());
    trials = [
      {
        trial_id: smoke.trial_id,
        case_id: prior.request.binding.case_id,
        context: prior.context,
      },
    ];
  } else {
    if (
      plan.assessment_index?.repositoryRoot !==
      documentRepositoryRoot.replace(/\/$/, "")
    )
      throw new Error("Approved local assessment index required.");
    const index = await createDocumentIndexLoader({
      ...plan.assessment_index,
      allowedPackIds: plan.assessment_pack_ids,
    })();
    trials = plan.trials.map(
      (trial: {
        trial_id: string;
        case_id: string;
        pack_id: string;
        mode: "full_documents" | "retrieved_documents";
        query: string;
      }) => {
        if (
          !plan.assessment_pack_ids.includes(trial.pack_id) ||
          trial.query !== plan.query
        )
          throw new Error("Assessment input falls outside frozen allocation.");
        return {
          trial_id: trial.trial_id,
          case_id: trial.case_id,
          context: selectDocumentContext(index, {
            packId: trial.pack_id,
            mode: trial.mode,
            query: trial.query,
            topK: plan.top_k,
          }),
        };
      },
    );
    const claim = JSON.parse(
      await readFile(
        resolve(directory, "document-assessment-followup-1-smoke.claimed.json"),
        "utf8",
      ),
    );
    if (!/^document-smoke-[a-f0-9-]{36}$/.test(claim.batch_id))
      throw new Error("Fresh-assessment smoke identity missing.");
    smokeInspection = resolve(directory, claim.batch_id, "inspection.json");
  }
  const result = await runDocumentBatch({
    kind,
    campaign,
    config,
    directory,
    trials,
    freshAssessment: {
      version: 1,
      predecessor_sha256: plan.predecessor_sha256,
      pack_ids: plan.assessment_pack_ids,
    },
    verification: plan.verification,
    smokeInspection,
    studyPlanDigest: digest(plan),
  });
  const {
    reservations: _reservations,
    observations: _observations,
    ...accounting
  } = result.summary.ledger;
  void _reservations;
  void _observations;
  console.info(
    JSON.stringify(
      {
        directory: result.directory,
        kind: command,
        purpose: plan.purpose,
        completed: result.summary.completed_trial_ids,
        unattempted: result.summary.unattempted_trial_ids,
        stopped: result.summary.stopped,
        accounting,
        semantic_support: "not_evaluated",
        human_observations: 0,
      },
      null,
      2,
    ),
  );
}

export function assertFreshReconciliation(
  reconciliation: {
    status?: string;
    pack_ids?: string[];
    index_digest?: string;
    rubric_sha256?: string;
  },
  plan: {
    assessment_pack_ids: string[];
    assessment_index: { indexDigest: string };
    rubric: { sha256: string };
  },
) {
  if (
    reconciliation.status !== "passed" ||
    !Array.isArray(reconciliation.pack_ids) ||
    digest(reconciliation.pack_ids.slice().sort()) !==
      digest(plan.assessment_pack_ids.slice().sort()) ||
    reconciliation.index_digest !== plan.assessment_index.indexDigest ||
    !/^[a-f0-9]{64}$/.test(plan.rubric.sha256) ||
    reconciliation.rubric_sha256 !== plan.rubric.sha256
  )
    throw new Error(
      "Independent two-pack and exact-rubric reconciliation required.",
    );
}

// This is an additive, bounded regression candidate. Inputs are copied from
// hash-pinned prior captures, never from unattempted assessment sources.
export function reselectTargetedContext(
  prior: DocumentContext,
  index: RuntimeDocumentIndex,
): DocumentContext {
  const { context_digest, ...body } = prior;
  if (
    documentDigest(body) !== context_digest ||
    prior.mode !== "retrieved_documents" ||
    prior.retrieval_config.version !== "lexical-tfidf-1" ||
    prior.retrieval_config.top_k !== 8 ||
    prior.retrieval_config.excluded_passage_ids.length !== 0 ||
    prior.index_digest !== index.index_digest ||
    prior.corpus_version !== index.corpus_version ||
    !index.pack_ids.includes(prior.pack_id)
  )
    throw new Error("Pinned historical development context/index required.");
  return selectDocumentContext(index, {
    packId: prior.pack_id,
    mode: prior.mode,
    query: prior.query,
    topK: prior.retrieval_config.top_k,
    excludePassageIds: prior.retrieval_config.excluded_passage_ids,
  });
}

async function targeted(
  command: "targeted-smoke" | "targeted-development",
  campaign: CampaignConfig,
  config: LiveConfig,
  directory: string,
  currentRetrieval = false,
  remaining = false,
) {
  const plan = JSON.parse(
    await readFile(
      resolve(
        documentRepositoryRoot,
        currentRetrieval
          ? ".artifacts/rag-live-followup/execution.json"
          : ".artifacts/thursday/document-study/targeted-execution.json",
      ),
      "utf8",
    ),
  );
  const kind = command === "targeted-smoke" ? "smoke" : "development";
  if (
    plan.schema_version !== 1 ||
    plan.campaign_id !== campaign.campaign_id ||
    plan.purpose !== "targeted_development_regression_not_fresh_assessment" ||
    ![1, 2].includes(plan.cycle) ||
    !Array.isArray(plan.groups?.smoke) ||
    plan.groups.smoke.length !== 1 ||
    !Array.isArray(plan.groups?.development) ||
    plan.groups.development.length < 1 ||
    plan.groups.development.length > 2
  )
    throw new Error("Invalid bounded targeted allocation.");
  if (currentRetrieval && !plan.reselection)
    throw new Error("Current-retrieval command requires explicit reselection.");
  const predecessorBytes = await readFile(
    resolve(directory, "document-study-plan.json"),
  );
  if (
    createHash("sha256").update(predecessorBytes).digest("hex") !==
    plan.predecessor_sha256
  )
    throw new Error("Targeted predecessor changed.");
  const predecessor = JSON.parse(predecessorBytes.toString());
  const allTrials = [...plan.groups.smoke, ...plan.groups.development];
  if (new Set(allTrials.map((t) => t.trial_id)).size !== allTrials.length)
    throw new Error("Targeted trial identities must be distinct.");
  let developmentIndex: RuntimeDocumentIndex | undefined;
  let developmentPacks: string[] = [];
  if (plan.reselection) {
    if (
      plan.cycle !== 2 ||
      plan.groups.development.length !== 1 ||
      plan.reselection.version !== DOCUMENT_RETRIEVAL_VERSION ||
      !plan.generation_continuation
    )
      throw new Error(
        "Explicit two-review current-retrieval allocation required.",
      );
    const originalBytes = await readFile(
      resolve(
        documentRepositoryRoot,
        ".artifacts/thursday/document-study/execution.json",
      ),
    );
    if (
      createHash("sha256").update(originalBytes).digest("hex") !==
      plan.reselection.development_plan_sha256
    )
      throw new Error("Original development allocation changed.");
    const original = JSON.parse(originalBytes.toString());
    developmentPacks = original.development_pack_ids;
    if (
      !Array.isArray(developmentPacks) ||
      developmentPacks.length !== 6 ||
      new Set(developmentPacks).size !== 6
    )
      throw new Error("Original six-pack development allocation required.");
    const corpusRoot = await realpath(
      original.development_index.repositoryRoot,
    );
    if (
      ![
        await realpath(documentRepositoryRoot),
        "/Users/felipefurtado/Projects/ai-investment-lab",
      ].includes(corpusRoot)
    )
      throw new Error("Unapproved local corpus root.");
    developmentIndex = await createDocumentIndexLoader({
      ...original.development_index,
      repositoryRoot: corpusRoot,
      allowedPackIds: developmentPacks,
    })();
  } else if (plan.generation_continuation) {
    throw new Error(
      "Generation continuation requires explicit v2 reselection.",
    );
  }
  const contexts = new Map<
    string,
    { trial_id: string; case_id: string; context: DocumentContext }
  >();
  for (const item of allTrials) {
    if (
      !/^document-(smoke|development|assessment)-[a-f0-9-]{36}\/doc-[a-f0-9-]{36}\.result\.json$/.test(
        item.capture_path,
      ) ||
      !/^[a-f0-9]{64}$/.test(item.capture_sha256)
    )
      throw new Error("Only pinned prior capture inputs may be reused.");
    const full = resolve(directory, item.capture_path);
    if ((await realpath(full)) !== full)
      throw new Error("Capture symlink rejected.");
    const bytes = await readFile(full);
    if (
      createHash("sha256").update(bytes).digest("hex") !== item.capture_sha256
    )
      throw new Error("Targeted input capture changed.");
    const prior = JSON.parse(bytes.toString());
    if (
      prior.execution_mode !== "actual_provider" ||
      digest(prior.source_before) !== digest(predecessor.source) ||
      prior.request?.binding?.configuration_digest !==
        predecessor.configuration_digest ||
      prior.trial_id === item.trial_id
    )
      throw new Error(
        "Targeted inputs must be attributable historical observations with new trial identities.",
      );
    if (
      developmentIndex &&
      (!item.capture_path.startsWith("document-development-") ||
        prior.kind !== "development" ||
        !developmentPacks.includes(prior.context?.pack_id))
    )
      throw new Error(
        "Only original development inputs may guide reselection.",
      );
    contexts.set(item.trial_id, {
      trial_id: item.trial_id,
      case_id: prior.request.binding.case_id,
      context: developmentIndex
        ? reselectTargetedContext(prior.context, developmentIndex)
        : prior.context,
    });
  }
  let smokeInspection: string | undefined;
  if (kind === "development") {
    const claim = JSON.parse(
      await readFile(
        resolve(
          directory,
          `document-targeted-${plan.cycle}-smoke.claimed.json`,
        ),
        "utf8",
      ),
    );
    if (!/^document-smoke-[a-f0-9-]{36}$/.test(claim.batch_id))
      throw new Error("Targeted smoke identity missing.");
    smokeInspection = resolve(directory, claim.batch_id, "inspection.json");
  }
  const { generation_continuation: continuation, ...allocation } = plan;
  if (
    continuation &&
    (continuation.plan_digest !== digest(allocation) ||
      digest(continuation.approved_trials) !==
        digest(
          allTrials.map((item) => {
            const trial = contexts.get(item.trial_id)!;
            return {
              trial_id: trial.trial_id,
              case_id: trial.case_id,
              context_digest: trial.context.context_digest,
            };
          }),
        ))
  )
    throw new Error(
      "Continuation does not bind this exact two-review allocation.",
    );
  // The original allocation and captures remain byte-for-byte unchanged.
  // The only new selection allowed is its still-unused second input.
  const amendment = remaining
    ? JSON.parse(
        await readFile(
          resolve(documentRepositoryRoot, ".artifacts/dec17/remaining.json"),
          "utf8",
        ),
      )
    : null;
  if (
    remaining &&
    (!continuation ||
      amendment?.approval?.schema_version !== 2 ||
      amendment.approval.previous_receipt_sha256 !==
        createHash("sha256")
          .update(JSON.stringify(continuation, null, 2) + "\n")
          .digest("hex") ||
      !amendment.verification)
  )
    throw new Error(
      "Remaining smoke requires the exact original continuation receipt.",
    );
  const result = await runDocumentBatch({
    kind,
    campaign,
    config,
    directory,
    trials: plan.groups[remaining ? "development" : kind].map(
      (item: { trial_id: string }) => contexts.get(item.trial_id)!,
    ),
    targeted: {
      cycle: plan.cycle,
      predecessor_sha256: plan.predecessor_sha256,
    },
    verification: remaining ? amendment.verification : plan.verification,
    smokeInspection,
    studyPlanDigest: continuation ? digest(allocation) : digest(plan),
    generationContinuation: remaining ? amendment.approval : continuation,
  });
  const {
    reservations: _reservations,
    observations: _observations,
    ...accounting
  } = result.summary.ledger;
  void _reservations;
  void _observations;
  console.info(
    JSON.stringify(
      {
        directory: result.directory,
        kind: command,
        purpose: plan.purpose,
        cycle: plan.cycle,
        completed: result.summary.completed_trial_ids,
        unattempted: result.summary.unattempted_trial_ids,
        stopped: result.summary.stopped,
        accounting,
        semantic_support: "not_evaluated",
        human_observations: 0,
      },
      null,
      2,
    ),
  );
}
