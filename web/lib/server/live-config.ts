import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import {
  LIVE_MAX_OUTPUT_TOKENS,
  LIVE_TIMEOUT_MS,
  type LiveBinding,
} from "../domain/live-review";
import { digest, type ApprovedPacket } from "./approved-packet";

export const PROMPT_VERSION = "evidence-review-1.0+targeted-repair-1.0";
export type LiveConfig = {
  enabled: boolean;
  model: string;
  apiKey: string;
  instructions: string;
  correctionInstructions: string;
  timeoutMs: number;
  maxOutputTokens: number;
  serviceTier?: "default";
  reasoningEffort?: "none" | "medium";
};

export function loadLiveConfig(
  env: NodeJS.ProcessEnv = process.env,
): LiveConfig {
  const root = existsSync(resolve(process.cwd(), "prompts/evidence_review.md"))
    ? process.cwd()
    : resolve(process.cwd(), "..");
  return {
    enabled: env.REVIEW_LIVE_ENABLED === "true",
    model: env.REVIEW_MODEL_ID?.trim() ?? "",
    apiKey: env.REVIEW_MODEL_API_KEY?.trim() ?? "",
    instructions: readFileSync(
      resolve(root, "prompts/evidence_review.md"),
      "utf8",
    ),
    correctionInstructions: readFileSync(
      resolve(root, "prompts/targeted_repair.md"),
      "utf8",
    ),
    timeoutMs: LIVE_TIMEOUT_MS,
    maxOutputTokens: LIVE_MAX_OUTPUT_TOKENS,
  };
}
export function isConfigured(config: LiveConfig): boolean {
  return (
    config.enabled &&
    !!config.apiKey &&
    /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(config.model)
  );
}
export function createLiveBinding(
  approved: ApprovedPacket,
  config: LiveConfig,
): LiveBinding {
  return {
    packet_id: approved.packet.packet_id,
    packet_version: approved.packet.packet_version,
    evidence_digest: approved.evidenceDigest,
    policy_id: approved.policy.policy_id,
    policy_version: approved.policy.version,
    prompt_version: PROMPT_VERSION,
    configuration_digest: digest({
      provider: "openai-responses-v1",
      enabled: config.enabled,
      configured: isConfigured(config),
      model: config.model,
      ...(config.serviceTier ? { service_tier: config.serviceTier } : {}),
      ...(config.reasoningEffort
        ? { reasoning_effort: config.reasoningEffort }
        : {}),
      max_calls: 2,
      timeout_ms: config.timeoutMs,
      max_output_tokens: config.maxOutputTokens,
      instructions: config.instructions,
      correction: config.correctionInstructions,
    }),
  };
}
