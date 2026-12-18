import { notFound } from "next/navigation";
import { loadReview, loadReviewCases } from "@/lib/server/reviews";
import { CaseNavigator } from "@/components/review/case-navigator";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ packet?: string; packet_version?: string }>;
}) {
  const { packet = "quality-regression", packet_version } = await searchParams;
  const workspace = loadReview(packet, packet_version);
  if (!workspace) notFound();
  return (
    <CaseNavigator
      connected
      documentSearch={["true", "controlled"].includes(
        process.env.AIL_LOCAL_DOCUMENT_SEARCH ?? "",
      )}
      workspaces={loadReviewCases()}
      initialPacketId={workspace.packet.packet_id}
    />
  );
}
