import "server-only";
import {
  localDocumentRequest,
  searchDocuments,
} from "@/lib/server/document-search";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const headers = {
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  };
  const fail = (status: number) =>
    Response.json(
      { error: "Document search unavailable." },
      { headers, status },
    );
  if (
    process.env.AIL_LOCAL_DOCUMENT_SEARCH !== "true" ||
    !localDocumentRequest(request)
  )
    return fail(404);
  const length = Number(request.headers.get("content-length"));
  if (
    !request.headers.get("origin") ||
    request.headers.get("content-type")?.split(";")[0] !== "application/json" ||
    !Number.isInteger(length) ||
    length < 1 ||
    length > 2048
  )
    return fail(400);
  const input: unknown = await request.json().catch(() => null);
  try {
    const result = await searchDocuments(input);
    return result ? Response.json(result, { headers }) : fail(400);
  } catch {
    return fail(503);
  }
}
