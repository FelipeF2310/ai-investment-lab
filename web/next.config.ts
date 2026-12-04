import type { NextConfig } from "next";
import path from "node:path";
const config: NextConfig = {
  turbopack: { root: path.resolve(process.cwd(), "..") },
  outputFileTracingExcludes: {
    "/*": [
      "../fixtures/document-corpus/**/*",
      "../evaluation/**/*",
      "../.artifacts/**/*",
      "../.env*",
      "../.git/**/*",
    ],
  },
};
export default config;
