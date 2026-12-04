import { readFile, realpath } from "node:fs/promises";
import { resolve } from "node:path";
import { digest } from "../lib/server/approved-packet";
import { validateCampaign, type CampaignConfig } from "./campaign-ledger";

export const CANONICAL_CAMPAIGN_ROOT =
  "/Users/felipefurtado/Projects/ai-investment-lab";
export const campaignDirectory = (config: CampaignConfig) =>
  resolve(
    CANONICAL_CAMPAIGN_ROOT,
    "evaluation/runs",
    `campaign-${config.campaign_id}`,
  );

// Existing authorized campaign only. This check precedes acquire(), which is
// also used by controlled tests to create isolated temporary ledgers.
export async function existingCampaignDirectory(config: CampaignConfig) {
  const directory = campaignDirectory(config);
  if (
    (await realpath(CANONICAL_CAMPAIGN_ROOT)) !== CANONICAL_CAMPAIGN_ROOT ||
    (await realpath(directory)) !== directory
  )
    throw new Error("Canonical campaign location changed.");
  const canonical = validateCampaign(
    JSON.parse(
      await readFile(
        resolve(CANONICAL_CAMPAIGN_ROOT, "evaluation/campaign.v1.json"),
        "utf8",
      ),
    ),
  );
  const header = JSON.parse(
    await readFile(resolve(directory, "campaign.json"), "utf8"),
  );
  if (digest(config) !== digest(canonical) || digest(config) !== digest(header))
    throw new Error("Existing canonical campaign configuration must match.");
  return directory;
}
