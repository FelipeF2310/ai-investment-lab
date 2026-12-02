import { notFound } from "next/navigation";
import { loadReview } from "@/lib/server/reviews";
import { Workspace } from "@/components/review/workspace";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ packet?: string; packet_version?: string }>;
}) {
  const { packet = "quality-regression", packet_version } = await searchParams;
  const workspace = loadReview(packet, packet_version);
  if (!workspace) notFound();
  return <Workspace key={workspace.contentDigest} data={workspace} />;
}
