import { expect, test } from "@playwright/test";
import {
  pilotRequest,
  pilotEvidence,
  parsePilotResult,
  pilotDigest,
  type PilotEvidence,
} from "../lib/domain/pilot-analysis";
import { visitorConfig } from "../lib/server/visitor-config";
import { analyzePilot } from "../lib/server/pilot-analysis";
import { providerPayload } from "../lib/server/live-provider";
import { importDataset, suggestMapping } from "../lib/domain/adaptive-import";
import { prepareStudy } from "../lib/domain/adaptive-review";
import { answerQuestion } from "../lib/domain/adaptive-questions";

const config = visitorConfig("test", "demo", "fake");
async function sample() {
  const data = await importDataset(
    new File(
      [
        `cohort,segment,result,private
baseline,North,success,Xy899
baseline,South,success,Xy899
candidate,South,success,Xy899
candidate,North,success,Xy899
candidate,North,unresolved,Xy899`,
      ],
      "private.csv",
    ),
  );
  const result = await prepareStudy(
    data,
    {
      mapping: suggestMapping(data),
      criteria: { floor: 95, decline: 2, coverage: 95 },
      initiative: {
        title: "Private",
        success: "Private",
        proposal: "Private",
        comparable: null,
      },
    },
    new AbortController().signal,
  );
  if (!("data" in result)) throw Error();
  return result;
}
test("variable groups share only aliases and numeric targets, no names, dates, private values or headers", async () => {
  const study = await sample();
  const req = await pilotRequest(pilotEvidence(study));
  const calls: string[] = [];
  const citations = req.evidence.rows.map((r) => r.variant + "-" + r.slice);
  const reply = async (value: unknown, refs = citations) =>
    analyzePilot(value, new AbortController().signal, config, async (input) => {
      const payload = providerPayload(input);
      expect(payload.text.format.name).toEqual("mapped_quality");
      calls.push(JSON.stringify(payload.input));
      return {
        model: config.model,
        responseId: "provider-id",
        raw: JSON.stringify({
          analysis: "Controlled comparison",
          next_check: "Check coverage",
          citations: refs,
        }),
        usage: { input_tokens: 23, output_tokens: 42, total_tokens: 65 },
      };
    });
  const body = await (await reply(req)).json();
  expect(parsePilotResult(body, req)).toEqual(body);
  expect(calls).toHaveLength(1);
  expect(calls[0]).not.toMatch(/North|South|Private|Xy899|segment|cohort/i);
  expect(calls[0]).toContain("reviewer_targets_percent");
  expect(JSON.stringify(req)).not.toMatch(
    /North|South|Private|Xy899|segment|cohort/i,
  );
  expect((await reply(req, citations.slice(1))).status).toBe(422);
  expect((await reply(req, [...citations, "baseline-G1"])).status).toBe(422);
  expect(() =>
    parsePilotResult({ ...body, version: "pilot-quality-v1" }, req),
  ).toThrow();
  expect(() =>
    parsePilotResult({ ...body, request_id: "another" }, req),
  ).toThrow();
  const e = req.evidence;
  for (const alt of [
    { ...e, rows: [...e.rows, e.rows[0]] },
    { ...e, targets: { ...e.targets, coverage: 101 } },
    { ...e, targets: { ...e.targets, hidden: true } },
    { ...e, rows: e.rows.map((r) => ({ ...r, slice: "North" })) },
    { ...e, rows: e.rows.filter((r) => r.variant === "baseline") },
    { ...e, private: "oops" },
  ]) {
    expect((await reply({ ...req, evidence: alt })).status).toBe(400);
  }
  const adjusted: PilotEvidence = {
    ...e,
    targets: { ...study.criteria, decline: 10 },
  };
  expect(await pilotDigest(adjusted)).not.toEqual(req.evidence_sha256);
  expect((await reply({ ...req, evidence: adjusted })).status).toBe(409);
  expect(calls).toHaveLength(3);
});
test("best case compares compatible units and unsupported financial questions abstain", async () => {
  const study = await sample(),
    groups = study.primary.groups;
  expect(
    answerQuestion(study, groups, "Could all missing cases change the result?")
      .text,
  ).toContain("could meet");
  expect(
    answerQuestion(study, groups, "Did higher quality generate revenue?")
      .source,
  ).toBeUndefined();
});

test("inactive row format cannot export previously selected private outcome values", async () => {
  const data = await importDataset(
    new File(
      [
        "phase,eligible,observed,successful,note\nBefore,10,10,8,secret label\nAfter,10,10,9,other",
      ],
      "pilot.csv",
    ),
  );
  const mapping = {
    ...suggestMapping(data),
    outcome: 4,
    successes: ["secret label"],
  };
  const review = await prepareStudy(
    data,
    {
      mapping,
      criteria: { floor: 80, coverage: 100, decline: 0 },
      initiative: {
        title: "Example",
        success: "On time",
        proposal: "Expand?",
        comparable: true,
      },
    },
    new AbortController().signal,
  );
  if (!("data" in review)) throw Error();
  expect(review.mapping.outcome).toBe(-1);
  expect(JSON.stringify(review.mapping)).not.toContain("secret label");
});
test("candidate and overall questions return counts, exact ceiling is inclusive", async () => {
  const study = await sample();
  const groups = study.primary.groups;
  for (const q of [
    "How many candidate outcomes are missing?",
    "What is overall coverage?",
  ]) {
    const a = answerQuestion(study, groups, q);
    expect(a.text).toContain("1 unresolved of 3");
    expect(a.source).toBe(study.overall);
  }
  const limited = {
    ...groups[0],
    candidate: {
      ...groups[0].candidate!,
      unresolved: 1,
      successful: 9003,
      observed: 9999,
      eligible: 10000,
    },
  };
  const exact = { ...study, criteria: { ...study.criteria, floor: 90.04 } };
  expect(
    answerQuestion(exact, [limited], "Best case for missing results?").text,
  ).toContain("could meet");
});
