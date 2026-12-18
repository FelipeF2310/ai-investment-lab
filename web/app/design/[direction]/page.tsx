import { notFound } from "next/navigation";
import { loadReview, loadReviewCases } from "@/lib/server/reviews";
import { CaseNavigator } from "@/components/review/case-navigator";
import "@/app/design.css";

export default async function DesignPage({ params, searchParams }: {
  params: Promise<{ direction: string }>;
  searchParams: Promise<{ packet?: string; packet_version?: string }>;
}) {
  const { direction } = await params;
  if (direction !== "decision-brief" && direction !== "evidence-workspace") notFound();
  const { packet = "quality-regression", packet_version } = await searchParams;
  const workspace = loadReview(packet, packet_version);
  if (!workspace) notFound();
  return <CaseNavigator workspaces={loadReviewCases()} initialPacketId={workspace.packet.packet_id} presentation={direction} />;
}
