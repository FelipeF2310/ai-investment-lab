import "server-only";
import { loadDocumentRecording } from "@/lib/server/document-recordings";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Read-only local recorded fallback. This route never imports a transport or
// runner and never dispatches a provider request. It is disabled by default.
export async function GET(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  const host = new URL(request.url).hostname;
  if (!["localhost", "127.0.0.1", "[::1]"].includes(host))
    return Response.json(
      { error: "Local recordings are unavailable." },
      { status: 404, headers },
    );
  try {
    const record = await loadDocumentRecording(
      new URL(request.url).searchParams.get("case_id") ?? "",
    );
    return record
      ? Response.json(record, { headers })
      : Response.json(
          { error: "No selected recording for this case." },
          { status: 404, headers },
        );
  } catch {
    return Response.json(
      {
        error:
          "The selected recording could not be validated. The decision draft is unchanged.",
      },
      { status: 409, headers },
    );
  }
}
