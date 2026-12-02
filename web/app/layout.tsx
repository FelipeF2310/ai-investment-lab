import type { Metadata } from "next";
import "./globals.css";
import "./journey.css";
export const metadata: Metadata = {
  title: "AI Investment Lab · Decision review",
  description:
    "Inspect synthetic evidence, test capacity assumptions, and record a human decision. Authored example; no live AI.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
