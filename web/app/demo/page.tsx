import { PublicDemo } from "@/components/review/public-demo";
import { loadReviewCases } from "@/lib/server/reviews";

export const metadata = {
  title: "AI Investment Lab | Felipe Furtado",
  description:
    "Investigate a synthetic AI pilot, find the evidence behind each claim and decide whether to expand. Search runs in your browser.",
};

export default function Demo() {
  return <PublicDemo workspaces={loadReviewCases("public")} />;
}
