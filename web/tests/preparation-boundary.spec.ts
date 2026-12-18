import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

test("local document bundle is excluded from Git and unavailable through application routes", async ({
  request,
}) => {
  const root = resolve(process.cwd(), "..");
  const paths = [
    "fixtures/document-corpus/v0.1/corpus/pilot-104/proposal.pdf",
    "fixtures/document-corpus/v0.1/corpus/manifest.json",
    "fixtures/document-corpus/v0.1/evaluation/expected-findings.json",
    "fixtures/document-corpus/v0.1/developer/provenance.json",
  ];
  for (const path of paths) {
    expect(
      execFileSync("git", ["check-ignore", "--no-index", path], { cwd: root })
        .toString()
        .trim(),
    ).toBe(path);
    const response = await request.get(`/${path}`);
    expect(response.status()).toBe(404);
  }
  expect(
    execFileSync("git", ["ls-files", "fixtures/document-corpus"], {
      cwd: root,
    }).toString(),
  ).toBe("");
  for (const path of [
    "/evaluation/preparation/scoring-sheet.v1.csv",
    "/evaluation/runs/",
    "/?packet=pilot-104",
  ])
    expect((await request.get(path)).status()).toBe(404);
});
