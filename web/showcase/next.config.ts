import type { NextConfig } from "next";
import path from "node:path";
const config: NextConfig = {
  output: "export",
  devIndicators: false,
  turbopack: {
    root: path.resolve(import.meta.dirname, "../.."),
    ...(process.env.AIL_VISITOR_BUILD === "1"
      ? { resolveAlias: { "./live-validation": "./.visitor/validator.cjs" } }
      : {}),
  },
};
export default config;
