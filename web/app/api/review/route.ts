import "server-only";
import { handleLiveReview } from "../../../lib/server/live-endpoint";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  return handleLiveReview(request);
}
