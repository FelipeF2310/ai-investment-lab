import { answerModel } from "../domain/visitor-question";
import { LIVE_MAX_OUTPUT_TOKENS, LIVE_TIMEOUT_MS } from "../domain/live-review";
import type { LiveConfig } from "./live-config";

export const visitorModel = answerModel;
export const visitorOrigin = "https://ai-investment-lab-felipe.vercel.app";
export function visitorConfig(
  apiKey: string,
  instructions: string,
  correctionInstructions: string,
): LiveConfig {
  return {
    enabled: true,
    apiKey,
    model: visitorModel,
    serviceTier: "default",
    reasoningEffort: "medium",
    timeoutMs: LIVE_TIMEOUT_MS,
    maxOutputTokens: LIVE_MAX_OUTPUT_TOKENS,
    instructions,
    correctionInstructions,
  };
}
