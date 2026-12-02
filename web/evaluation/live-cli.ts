import {
  campaignDirectory,
  campaignExecutionConfig,
  readinessCount,
  writeProviderDiagnostic,
  livePreflight,
  loadCampaignConfig,
  runLiveBatch,
} from "./live-runner";

/** Explicit command setup only; never referenced by the ordinary verification suites. */
export default async function main() {
  const command = process.env.AIL_LIVE_COMMAND;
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
