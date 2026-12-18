import { loadApprovedPacket } from "../lib/server/approved-packet";
import type { ReviewWorkspace } from "../lib/domain/workspace";
import regression from "../../data/example-reviews/quality-regression.json" with { type: "json" };
import supported from "../../data/example-reviews/supported-pilot.json" with { type: "json" };
import missing from "../../data/example-reviews/missing-evidence.json" with { type: "json" };
import { expect, test } from "@playwright/test";
import { readiness, sensitivity } from "../lib/domain/pilot-insights";
import { importDataset, suggestMapping } from "../lib/domain/adaptive-import";
import { prepareStudy } from "../lib/domain/adaptive-review";
import { blankScenario, reviewPilot } from "../lib/domain/pilot-review";
import { parsePilotCsv, PILOT_HEADERS } from "../lib/domain/pilot-csv";
import {
  blankValue,
  type ValueDraft,
  valueRecord,
} from "../lib/domain/business-value";

const initiative = {
  title: "Quality pilot",
  proposal: "Expand?",
  success: "Conforms",
  comparable: null,
};
const lines = [
  "phase,group,date,eligible,observed,successful",
  "Before,complex,2026-11-01,60000,60000,57600",
  "Before,routine,2026-11-01,40000,40000,39800",
  "After,routine,2026-11-01,90000,90000,89100",
  "After,complex,2026-11-30,10000,8000,7480",
];
async function pilot(
  rows = lines,
  criteria = { floor: 95, decline: 2, coverage: 100 },
) {
  const data = await importDataset(new File([rows.join("\n")], "pilot.csv"));
  return prepareStudy(
    data,
    { initiative, mapping: suggestMapping(data), criteria },
    new AbortController().signal,
  );
}
const time = {
  monthly_cases: "30000",
  minutes_saved_per_case: "1.5",
  hourly_value: "60",
  monthly_incremental_cost: "12000",
  realization_rate: "25",
};
const details = (items: ReturnType<typeof readiness>, label: string) =>
  items.find((row) => row.label === label)?.detail;

test("200,000-case reversal, last-week concentration and a 20-success shortfall stay tied to primary groups", async () => {
  const study = await pilot();
  const checks = structuredClone(study.checks);
  const data = readiness(study);
  expect(details(data, "Outcome coverage")).toContain("98,000 of 100,000");
  expect(details(data, "Grouping effect")).toContain(
    "fell in both primary groups",
  );
  expect(details(data, "Case mix")).toContain("unconfirmed");
  expect(details(data, "Timing")).toContain("2,000");
  const limits = sensitivity(study, time, blankValue);
  const complex = details(limits, "complex");
  expect(complex).toContain("9,500");
  expect(complex).toContain("9,480 (94.80%)");
  expect(complex).toContain("20 short");
  expect(complex).toContain("2,000 pilot");
  expect(details(limits, "Modeled break-even")).toContain("26.67%");
  const shuffled = await pilot([lines[0], ...lines.slice(1).reverse()]);
  expect(sensitivity(shuffled, time, blankValue)).toEqual(limits);
  expect(readiness(shuffled)).toEqual(data);
  expect(study.checks).toEqual(checks);
});

test("integer thresholds preserve exact decline limits and round coverage up even at the 12-digit input bound", async () => {
  const n = "999999990000";
  const study = await pilot(
    [
      "phase,group,eligible,observed,successful",
      "Before,X," + n + "," + n + "," + n,
      "After,X," + n + ",0,0",
    ],
    { floor: 0, decline: 1.25, coverage: 93.01 },
  );
  const limits = sensitivity(study, blankScenario, blankValue);
  const x = details(limits, "X");
  expect(x).toContain("987,499,990,125");
  expect(x).toContain("930,099,990,699 pilot");
  expect(details(limits, "Modeled break-even")).toContain("unknown");
  const fraction = await pilot(
    [
      "phase,group,eligible,observed,successful",
      "Before,X,3,3,2",
      "After,X,7,1,1",
    ],
    { floor: 50, decline: 1.25, coverage: 80 },
  );
  const small = details(sensitivity(fraction, blankScenario, blankValue), "X");
  expect(small).toContain("at least 5");
  expect(small).toContain("4 of the 6");
  expect(small).toContain("5 pilot");
});

test("individual records preserve repeated case IDs, undated outcomes and unpaired groups as cautions", async () => {
  const study = await pilot([
    "phase,group,outcome,case_id,date",
    "Before,East,pass,A,2026-11-01",
    "After,West,fail,B,2026-11-03",
    "After,West,,B,",
  ]);
  const data = readiness(study);
  expect(details(data, "Case counting")).toContain("lines 3 and 4");
  expect(details(data, "Timing")).toContain("1 eligible case has no date");
  expect(details(data, "Decision limits")).toContain(
    "missing a comparison · 2",
  );
  expect(details(data, "Staff time")).toContain("unknown");
  const limits = sensitivity(study, time, blankValue);
  expect(details(limits, "East")).toContain("missing pilot");
  expect(details(limits, "West")).toContain("missing baseline");
});

test("template retains fixed checks and handles zero or impossible financial capacity", async () => {
  const study = await reviewPilot(
    initiative,
    parsePilotCsv(
      [
        PILOT_HEADERS.join(","),
        "baseline,routine,50,50,50,30,5,5,5",
        "candidate,routine,50,50,50,30,5,5,5",
        "baseline,complex,40,0,0,30,5,5,5",
        "candidate,complex,40,0,0,30,,5,5",
      ].join("\n"),
    ),
  );
  const limits = (patch: Partial<typeof time>) =>
    sensitivity(study, { ...time, ...patch }, blankValue);
  expect(details(readiness(study), "Staff time")).toContain("Incomplete");
  expect(details(limits({}), "complex")).toContain(
    "Baseline quality is unknown",
  );
  expect(details(limits({}), "complex")).toContain("38");
  expect(
    details(limits({ monthly_cases: "0" }), "Modeled break-even"),
  ).toContain("no modeled capacity");
  expect(
    details(
      limits({ monthly_incremental_cost: "45001" }),
      "Modeled break-even",
    ),
  ).toContain("Even 100%");
  expect(
    details(limits({ realization_rate: "101" }), "Modeled break-even"),
  ).toContain("Correct");
});

type Kind = Exclude<ValueDraft["kind"], "time">;
function draft(
  kind: Kind,
  pilot: string,
  cost = "1",
  baseline = "20",
  volume = "3",
): ValueDraft {
  return {
    kind,
    drafts: {
      [kind]: {
        baseline,
        pilot,
        volume,
        unit_value_usd: "10",
        monthly_cost_usd: cost,
      },
    },
  };
}
test("break-even rate is achievable, the adjacent less favorable four-decimal rate is not", async () => {
  const study = await pilot();
  for (const [kind, at, miss] of [
    ["conversion", "23.3334", "23.3333"],
    ["retention", "23.3334", "23.3333"],
    ["error", "16.6666", "16.6667"],
    ["fraud", "16.6666", "16.6667"],
  ] as const) {
    const thresholds = sensitivity(study, blankScenario, draft(kind, "18"));
    expect(details(thresholds, "Modeled break-even")).toContain(at + "%");
    expect(
      valueRecord(draft(kind, at))!.results.value_less_incremental_cost,
    ).toBeGreaterThanOrEqual(0);
    expect(
      valueRecord(draft(kind, miss))!.results.value_less_incremental_cost,
    ).toBeLessThan(0);
  }
  const text = (d: ValueDraft) =>
    details(sensitivity(study, time, d), "Modeled break-even");
  expect(text(draft("throughput", "2", "10.01", "2", "10"))).toContain(
    "4 units",
  );
  expect(text(draft("throughput", "2", "10.01", "2", "3"))).toContain(
    "Demand limits",
  );
  expect(text(draft("error", "5", "100"))).toContain("No pilot rate");
  expect(text(draft("conversion", "", "1"))).toContain("unknown");
  expect(text(draft("fraud", "105"))).toContain("Correct");
});

test("approved examples retain the illustrative policy, comparison period and limited positive scope", () => {
  for (const review of [regression, supported, missing]) {
    const { packet, checks, quality, work, policy, evidenceDigest } =
      loadApprovedPacket(review.packet_id, review.packet_version)!;
    const study: ReviewWorkspace = {
      packet,
      checks,
      quality,
      work,
      review: {
        ...review,
        provenance: { ...review.provenance, mode: "scripted_example" },
      },
      contentDigest: evidenceDigest,
      validation: {
        schema: "valid",
        references: "resolved",
        semanticSupport: "not_evaluated",
      },
      policy: {
        id: policy.policy_id,
        version: policy.version,
        minimumQuality: policy.minimum_candidate_quality_rate,
        maximumDecline: policy.maximum_subgroup_decline_pp,
      },
    };
    const limits = sensitivity(study, time);
    expect(details(limits, "complex")).toContain("95 successes in 100");
    const data = readiness(study);
    expect(details(data, "Timing")).toContain(packet.comparison.period_start);
    expect(details(data, "Decision limits")).toContain(
      review === supported ? "only for the proposed scope" : "blocked",
    );
    if (review === missing) {
      expect(details(limits, "complex")).toContain("17 of the 20");
      expect(details(data, "Staff time")).toContain("Incomplete");
    }
    if (review === regression)
      expect(details(limits, "complex")).toContain("Observed successes · 80");
  }
});

test("a failing fourth primary group is always surfaced ahead of passing incomplete groups", async () => {
  const s = await pilot(
    [
      lines[0],
      ...["A", "B", "C", "D"].flatMap((g) => [
        "Before," + g + ",2026-11-01,100,100,95",
        "After," + g + ",2026-11-02,100,90," + (g === "D" ? "85" : "90"),
      ]),
    ],
    { floor: 95, decline: 2, coverage: 90 },
  );
  expect(
    s.checks.gates.filter((g) => g.status === "fail").map((g) => g.id),
  ).toContain("quality:g3");
  expect(sensitivity(s, time)[1].label).toBe("D");
});
