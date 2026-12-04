import { readFile, realpath } from "node:fs/promises";
import { resolve } from "node:path";
import { digest } from "../lib/server/approved-packet";
import { loadApprovedPacket } from "../lib/server/approved-packet";
import { createDocumentBinding } from "../lib/server/document-execution";
import { sourceIdentity } from "../../scripts/verify.mjs";
import {
  createDocumentIndexLoader,
  selectDocumentContext,
} from "../lib/server/document-retrieval";
import { campaignExecutionConfig } from "./live-runner";
import { CampaignLedger } from "./campaign-ledger";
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
