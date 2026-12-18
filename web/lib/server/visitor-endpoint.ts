import { analyzePilot } from "./pilot-analysis";
import { answerQuestion } from "./visitor-answer";
import { handleLiveReview } from "./live-endpoint";
import { visitorOrigin, visitorConfig } from "./visitor-config";
import { privateStore, visitorProvider } from "./visitor-provider";

// Build-time literals are the same two public prompt files used to bind the UI.
// Credentials are never read by the build.
declare const VISITOR_INSTRUCTIONS: string;
declare const VISITOR_CORRECTION: string;

export default {
  async fetch(request: Request) {
    const env = process.env;
    const key = env.AIL_VISITOR_REVIEW_KEY?.trim();
    const token = env.AIL_VISITOR_BLOB_TOKEN?.trim();
    if (
      env.VERCEL_ENV !== "production" ||
      env.AIL_VISITOR_LIVE_ENABLED !== "true" ||
      !key ||
      !token ||
      new URL(request.url).origin !== visitorOrigin ||
      request.headers.get("origin") !== visitorOrigin ||
      request.headers.get("host") !== new URL(visitorOrigin).host
    )
      return new Response(null, {
        status: 403,
        headers: { "cache-control": "no-store" },
      });
    const config = visitorConfig(key, VISITOR_INSTRUCTIONS, VISITOR_CORRECTION);
    const provider = visitorProvider(privateStore(token), {
      requests: Number(env.AIL_VISITOR_REQUEST_LIMIT),
      micros: Number(env.AIL_VISITOR_BUDGET_MICROUSD),
    });
    const pilot = request.headers.get("X-Pilot-Analysis");
    if (pilot !== null) {
      if (pilot !== "1" || request.headers.has("X-Evidence-Question")) {
        return Response.json(
          { error: "invalid_request" },
          { status: 400, headers: { "cache-control": "no-store" } },
        );
      }
      return handleLiveReview(request, { provider, config }, (body, signal) =>
        analyzePilot(body, signal, config, provider),
      );
    }
    return handleLiveReview(
      request,
      { provider, config },
      request.headers.get("X-Evidence-Question") === "1"
        ? (body, signal) => answerQuestion(body, signal, config, provider)
        : undefined,
    );
  },
};
