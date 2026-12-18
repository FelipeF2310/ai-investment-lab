import { localReply } from "../lib/domain/guide-evidence";
import { expect, test } from "@playwright/test";
import type { AdaptiveReview } from "../lib/domain/adaptive";
import { importDataset, suggestMapping } from "../lib/domain/adaptive-import";
import { analyzeDataset } from "../lib/domain/adaptive-metrics";
import { discover } from "../lib/domain/pilot-discovery";

async function review(lines: string[], floor = 95): Promise<AdaptiveReview> {
  const data = await importDataset(new File([lines.join("\n")], "review.csv"));
  const definition = {
    mapping: suggestMapping(data),
    initiative: {
      title: "Pilot",
      proposal: "Extend?",
      success: "Passed inspection",
      comparable: false,
    },
    criteria: { floor, decline: 2, coverage: 100 },
  };
  return {
    data,
    ...definition,
    ...(await analyzeDataset(data, definition)),
    input_sha256: "test",
  };
}

test("full opposing breakdowns, final-week gaps, ceiling and adjusted time all link to source rows", async () => {
  const header =
    "process,segment,channel,date,eligible,observed,successful,total_minutes";
  const rows = ["web", "phone", "email", "chat"].flatMap((c, i) => [
    `manual,routine,${c},2026-11-01,10000,10000,9950,80000`,
    `manual,complex,${c},2026-11-01,15000,15000,14400,300000`,
    `pilot,routine,${c},2026-11-01,22500,22500,22275,191250`,
    `pilot,complex,${c},${i ? "2026-11-30" : "2026-11-24"},2500,2000,1870,55000`,
  ]);
  const study = await review([header, ...rows]);
  const findings = discover(study);
  expect(findings).toEqual(discover(await review([header, ...rows.reverse()])));
  expect(findings.map((f) => f.id)).toEqual([
    "breakdown-reversal",
    "unresolved-window",
    "time-reversal",
  ]);
  const response = localReply(
    study,
    study.primary.groups,
    "Why did overall quality improve?",
  );
  expect(response.text).toContain("95.70%");
  expect(response.ids).toEqual(["overall", "g0", "g1"]);
  const [quality, gaps, time] = findings;
  expect(quality.title).toContain("fell in both primary groups");
  expect(quality.title).toContain("rose in all 4 groups by “channel”");
  expect(quality.sources).toEqual([
    "g0",
    "g1",
    "a0g0",
    "a0g1",
    "a0g2",
    "a0g3",
    "overall",
  ]);
  expect(gaps.title).toContain("All 2,000 unresolved");
  expect(gaps.detail).toContain("2026-11-24 through 2026-11-30");
  expect(gaps.detail).toContain("94.80%");
  expect(gaps.sources).toEqual(
    expect.arrayContaining(["t0", "t1", "t2", "g0", "overall"]),
  );
  expect(time.detail).toMatch(/15\.20 min.*9\.85 min.*16\.60 min/);
  for (const finding of findings) {
    expect(new Set(finding.sources).size).toBe(finding.sources.length);
    for (const id of finding.sources)
      expect(study.sources.get(id)?.candidate.length).toBeGreaterThan(0);
  }
});

test("incomplete, tied and unknown primary comparisons cannot establish a reversal", async () => {
  const rows = [
    "Phase,Category,Result",
    "Before,Fresh,Pass",
    "Before,Dry,Pass",
    "Before,Dry,Fail",
    "After,Fresh,Fail",
    "After,Fresh,Pass",
    "After,Fresh,Pass",
    "After,Fresh,Pass",
    "After,Fresh,Pass",
  ];
  for (const tail of [
    [],
    ["After,Dry,"],
    ["After,Dry,Pass", "After,Dry,Fail"],
  ]) {
    expect(discover(await review([...rows, ...tail], 0))).toEqual([]);
  }
});

test("reversing the processes reverses the conclusion and an incomplete alternative is never called unanimous", async () => {
  const reviewRows = [
    "phase,region,line,eligible,observed,successful,total_minutes",
    "before,East,Blue,900,900,891,7650",
    "before,West,Blue,100,100,94,2200",
    "after,East,Green,400,400,398,3200",
    "after,West,Green,600,600,576,12000",
  ];
  const findings = discover(await review(reviewRows));
  expect(findings[0].title).toContain(
    "rose in both primary groups but fell overall",
  );
  expect(findings[0].sources).toEqual(["g0", "g1", "overall"]);
  expect(findings[1].title).toContain("Staff time rose overall");
  reviewRows[1] = reviewRows[1].replace("7650", "");
  expect(discover(await review(reviewRows)).map((f) => f.id)).toEqual([
    "breakdown-reversal",
  ]);
});

const header = "phase,date,eligible,observed,successful";
const start = [header, "before,2024-04-01,50,50,50"];
test("last seven pilot calendar days span leap day, ignore later baseline dates and exclude day eight", async () => {
  const findings = discover(
    await review([
      ...start,
      "after,2024-02-23,90,89,89",
      "after,2024-02-24,10,7,7",
      "after,2024-03-01,10,10,10",
    ]),
  );
  expect(findings).toHaveLength(1);
  expect(findings[0].title).toContain("3 of 4 unresolved");
  expect(findings[0].detail).toContain("2024-02-24 through 2024-03-01");
  expect(findings[0].detail).toContain("3 of 20");
  expect(findings[0].detail).toContain("1 of 90 earlier");
});

test("insufficient precision, no prior period and volume alone do not imply late concentration", async () => {
  const final = "after,2024-01-31,200,190,190";
  for (const earlier of [
    ["after,,10,10,10", "after,2024-01-01,10,10,10"],
    ["after,2024-01-25,10,10,10"],
    ["after,2024-01-01,10,9,9"],
    Array.from(
      { length: 30 },
      (_, i) => "after,2024-01-" + String(i + 1).padStart(2, "0") + ",10,10,10",
    ),
  ])
    expect(discover(await review([...start, ...earlier, final]))).toEqual([]);
});

test("a missed best-case floor needs a strict miss, including near rounding boundaries", async () => {
  const result = async (successes: number) =>
    discover(
      await review(
        [...start, "after,2024-01-31,100000,99999," + successes],
        90.04,
      ),
    );
  expect(await result(90039)).toEqual([]);
  const findings = await result(90038);
  expect(findings[0].id).toBe("best-case-floor");
  expect(findings[0].detail).toContain("90,039 successes in 100,000");
});
