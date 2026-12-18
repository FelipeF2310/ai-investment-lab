import {
  campaignDirectory,
  campaignExecutionConfig,
  readinessCount,
  writeProviderDiagnostic,
  livePreflight,
  loadCampaignConfig,
  runLiveBatch,
} from "./live-runner";
import { CampaignLedger } from "./campaign-ledger";
import { existingCampaignDirectory } from "./campaign-location";
import { planCountReconciliation } from "../../scripts/count-reconciliation.mjs";

/** Explicit command setup only; never referenced by the ordinary verification suites. */
export default async function main() {
  const command = process.env.AIL_LIVE_COMMAND;
  if (command === "reconcile-count") {
    const dispatchId = process.env.AIL_RECONCILE_DISPATCH ?? "";
    if (!/^call-\d{3}$/.test(dispatchId))
      throw new Error("Exact dispatch ID required.");
    const campaign = await loadCampaignConfig();
    const directory = await existingCampaignDirectory(campaign);
    const before = await CampaignLedger.inspect(directory, campaign);
    const plan = await planCountReconciliation(
      directory,
      campaign,
      before.reservations,
      before.observations,
      dispatchId,
    );
    let result = plan;
    if (process.env.AIL_RECONCILE_APPLY === "true") {
      const owner = await CampaignLedger.acquire(directory, campaign);
      try {
        result = await owner.reconcileCount(dispatchId);
      } finally {
        await owner.close();
      }
    }
    const after = await CampaignLedger.inspect(directory, campaign);
    console.info(
      JSON.stringify(
        {
          operation:
            process.env.AIL_RECONCILE_APPLY === "true"
              ? "applied"
              : "plan_only",
          canonical_directory: directory,
          result,
          total_provider_requests: after.total_provider_requests,
          committed_microusd: after.committed_microusd,
          observed_estimate_microusd: after.observed_estimate_microusd,
          unresolved_dispatch_ids: after.unresolved_dispatch_ids,
          unknown_count_outcome_ids: after.unknown_count_outcome_ids,
          reconciled_count_dispatch_ids: after.reconciled_count_dispatch_ids,
          abandoned_trial_ids: after.abandoned_trial_ids,
          provider_requests_this_command: 0,
          limits:
            "Accounting disposition only. Provider outcome stays unknown; no usable count, trial replay, changed budgets or model acceptance is granted.",
        },
        null,
        2,
      ),
    );
    return;
  }
  if (command === "preflight") {
    console.info(JSON.stringify(await livePreflight(), null, 2));
    return;
  }
  if (command === "status") {
    console.info(JSON.stringify(await writeProviderDiagnostic(), null, 2));
    return;
  }
  if (command === "readiness-count") {
    console.info(JSON.stringify(await readinessCount(), null, 2));
    return;
  }
  if (command !== "smoke" && command !== "development")
    throw new Error("Choose preflight, smoke or development explicitly.");
  const campaign = await loadCampaignConfig();
  const config = campaignExecutionConfig(campaign);
  const result = await runLiveBatch({
    campaign,
    config,
    directory: campaignDirectory(campaign),
    kind: command,
  });
  console.info(
    JSON.stringify(
      { directory: result.directory, summary: result.summary },
      null,
      2,
    ),
  );
}
