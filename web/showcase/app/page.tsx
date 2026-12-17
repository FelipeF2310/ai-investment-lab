import { PublicDemo } from "@/components/review/public-demo";
import { loadReviewCases } from "@/lib/server/reviews";
import { loadApprovedPacket } from "@/lib/server/approved-packet";
import { createLiveBinding } from "@/lib/server/live-config";
import { visitorConfig } from "@/lib/server/visitor-config";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
export { metadata } from "../../app/demo/page";

export default function Showcase() {
  const workspaces = loadReviewCases("public");
  if (process.env.AIL_VISITOR_BUILD === "1") {
    // Only deterministic configuration and approved binding hashes go to
    // the browser. Build on a machine with no access to the hosted key.
    const root = process.env.AIL_PROMPTS_DIR;
    if (!root) throw new Error("Missing public prompts directory");
    const config = visitorConfig(
      "binding-only",
      readFileSync(resolve(root, "evidence_review.md"), "utf8"),
      readFileSync(resolve(root, "targeted_repair.md"), "utf8"),
    );
    for (const data of workspaces) {
      const approved = loadApprovedPacket(
        data.packet.packet_id,
        data.packet.packet_version,
      );
      if (!approved) throw new Error("Unapproved case");
      data.liveBinding = createLiveBinding(approved, config);
    }
  }
  return <PublicDemo workspaces={workspaces} />;
}
