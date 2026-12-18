import { test, expect } from "@playwright/test";
import { mkdtemp, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { mkdir } from "node:fs/promises";
import {
  CONTROLLED_SCENARIOS,
  parseDevelopmentCapture,
  readDevelopmentCapture,
  runControlledTrial,
  writeDevelopmentCapture,
} from "../evaluation/runner";
import { DEVELOPMENT_CASE_IDS } from "../lib/domain/development-evaluation";

const source = {
  head: "a".repeat(40),
  dirty: false,
  patch_sha256: "b".repeat(64),
};

test("controlled runner cannot use inherited provider credentials and preserves all four bounded outcomes", async () => {
  const originalFetch = globalThis.fetch;
  const prior = {
    enabled: process.env.REVIEW_LIVE_ENABLED,
    model: process.env.REVIEW_MODEL_ID,
    key: process.env.REVIEW_MODEL_API_KEY,
  };
  let networkCalls = 0;
  globalThis.fetch = async () => {
    networkCalls++;
    throw new Error(
      "No network permitted for controlled evaluation preparation",
    );
  };
  process.env.REVIEW_LIVE_ENABLED = "true";
  process.env.REVIEW_MODEL_ID = "ambient-real-model-must-not-be-used";
  process.env.REVIEW_MODEL_API_KEY = "ambient-secret-must-not-be-read";
  try {
    for (const caseId of DEVELOPMENT_CASE_IDS) {
      for (const scenario of CONTROLLED_SCENARIOS) {
        const capture = await runControlledTrial(caseId, scenario, source);
        expect(capture.execution_mode).toBe("controlled");
        expect(capture.evaluation_status).toBe("mechanics_only_not_evaluated");
        expect(capture.observations.provider_calls).toBe(0);
        expect(capture.observations.actual_usage).toBeNull();
        expect(capture.observations.actual_cost_usd).toBeNull();
        expect(capture.assessment).toEqual({
          semantic_support: "not_evaluated",
          human_approval: null,
          useful_completion: null,
        });
        expect(JSON.stringify(capture)).not.toContain("ambient-");
        const expectedCalls =
          scenario === "valid" || scenario === "provider_failure" ? 1 : 2;
        expect(capture.observations.controlled_calls).toBe(expectedCalls);
        expect(capture.result.run?.attempts).toHaveLength(expectedCalls);
        expect(capture.request.binding.packet_id).toBe(caseId);
        expect(capture.result.run?.binding).toEqual(capture.request.binding);
        const expectedStatus =
          scenario === "provider_failure"
            ? "failed"
            : scenario === "unresolved"
              ? "unresolved"
              : "ready";
        expect(capture.result.status).toBe(expectedStatus);
        if (scenario === "corrected") {
          expect(capture.result.run!.attempts[0].raw_output).toBe(
            "controlled deliberately invalid JSON",
          );
          expect(capture.result.run!.attempts[0].checks.schema).toBe("invalid");
          expect(capture.result.run!.attempts[1].checks.schema).toBe("valid");
        }
        if (capture.result.status === "ready") {
          expect(capture.result.review.packet_id).toBe(caseId);
          expect(capture.result.review.provenance.run_id).toBe(
            capture.result.run.run_id,
          );
          expect(capture.result.review.provenance.model_id).toBe(
            "controlled-b09-double-not-a-model",
          );
          expect(
            capture.result.review.findings.every(
              (finding) => finding.status === "needs_domain_review",
            ),
          ).toBe(true);
        }
      }
    }
    expect(networkCalls).toBe(0);
  } finally {
    globalThis.fetch = originalFetch;
    for (const [name, value] of Object.entries({
      REVIEW_LIVE_ENABLED: prior.enabled,
      REVIEW_MODEL_ID: prior.model,
      REVIEW_MODEL_API_KEY: prior.key,
    })) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

test("controlled capture reader rejects changed version, live labeling and cross-case/run identity", async () => {
  const capture = await runControlledTrial("supported-pilot", "valid", source);
  expect(parseDevelopmentCapture(JSON.parse(JSON.stringify(capture)))).toEqual(
    capture,
  );
  const invalid: unknown[] = [
    { ...capture, schema_version: "future" },
    { ...capture, runner_version: "unregistered" },
    { ...capture, scenario: "corrected" },
    { ...capture, execution_mode: "live_model" },
    { ...capture, case_id: "missing-evidence" },
    { ...capture, trial_id: "../../overwrite" },
    {
      ...capture,
      observations: { ...capture.observations, controlled_calls: 2 },
    },
    {
      ...capture,
      observations: { ...capture.observations, actual_cost_usd: 0 },
    },
    {
      ...capture,
      assessment: { ...capture.assessment, semantic_support: "verified" },
    },
  ];
  for (const value of invalid)
    expect(() => parseDevelopmentCapture(value)).toThrow();
  const changed = structuredClone(capture);
  changed.result.run!.binding.packet_id = "missing-evidence";
  expect(() => parseDevelopmentCapture(changed)).toThrow(/identity/);
  const unchecked = structuredClone(capture);
  unchecked.result.run!.attempts[0].checks.references = "not_checked";
  expect(() => parseDevelopmentCapture(unchecked)).toThrow(/checked attempt/);
});

test("versioned capture files round-trip and refuse overwrites", async () => {
  const root = resolve(
    process.cwd(),
    process.cwd().endsWith("/web")
      ? "../.artifacts/b09-evaluation"
      : ".artifacts/b09-evaluation",
  );
  await mkdir(root, { recursive: true });
  const directory = await mkdtemp(resolve(root, "capture-test-"));
  const capture = await runControlledTrial(
    "missing-evidence",
    "unresolved",
    source,
  );
  const path = await writeDevelopmentCapture(directory, capture);
  const bytes = await readFile(path, "utf8");
  expect(await readDevelopmentCapture(path)).toEqual(capture);
  await expect(
    writeDevelopmentCapture(directory, capture),
  ).rejects.toMatchObject({ code: "EEXIST" });
  expect(await readFile(path, "utf8")).toBe(bytes);
});
