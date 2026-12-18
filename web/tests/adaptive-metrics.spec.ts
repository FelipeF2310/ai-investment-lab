import { test, expect } from "@playwright/test";
import { importDataset, suggestMapping } from "../lib/domain/adaptive-import";
import { analyzeDataset } from "../lib/domain/adaptive-metrics";
import type { Mapping, Definition } from "../lib/domain/adaptive";

const initiative = {
  title: "Triage",
  proposal: "Expand?",
  success: "Correct queue",
  comparable: true,
};
const criteria = { floor: 95, decline: 2, coverage: 100 };
const file = (text: string) => importDataset(new File([text], "test.csv"));
async function analyze(
  text: string,
  overrides: Partial<Mapping> = {},
  targets = criteria,
  comparable: boolean | null = true,
) {
  const data = await file(text);
  return analyzeDataset(data, {
    mapping: { ...suggestMapping(data), ...overrides },
    criteria: targets,
    initiative: { ...initiative, comparable },
  });
}
const header = "process,segment,eligible,observed,successful,total_minutes";
const rows = [
  "manual,routine,40000,40000,39800,320000",
  "manual,complex,60000,60000,57600,1200000",
  "pilot,routine,90000,90000,89100,765000",
  "pilot,complex,10000,8000,7480,220000",
];

test("observed totals improve but both groups decline and baseline-weighted effort increases", async () => {
  const review = await analyze(
    [header, ...rows].join("\n"),
    {},
    criteria,
    false,
  );
  const reversed = await analyze(
    [header, ...rows.slice().reverse()].join("\n"),
    {},
    criteria,
    false,
  );
  expect(review.overall.baseline?.quality_rate).toBe(0.974);
  expect(review.overall.candidate?.quality_rate).toBeCloseTo(0.98551020408, 10);
  expect(review.overall.candidate?.unresolved).toBe(2000);
  expect(
    review.primary.groups.every(
      (g) => g.baseline!.quality_rate! > g.candidate!.quality_rate!,
    ),
  ).toBe(true);
  expect(review.work.difference_minutes_per_case).toBeCloseTo(5.35, 10);
  expect(review.standardized).toEqual({
    baseline_quality_rate: 0.974,
    quality_rate: 0.957,
    minutes_per_eligible_case: 16.6,
  });
  expect(review.checks.blocked_actions).toContain("expand");
  const pair = review.primary.groups.find((g) => g.label === "complex")!;
  const gate = review.checks.gates.find((g) => g.id === "decline:" + pair.id)!;
  expect(gate).toMatchObject({ status: "fail", observed_decline_pp: 2.5 });
  expect(gate.source_refs.map((r) => r.span_id)).toEqual([
    pair.baseline!.metric_id,
    pair.candidate!.metric_id,
  ]);
  expect(reversed.primary).toEqual(review.primary);
  expect(reversed.checks).toEqual(review.checks);
  expect(review.sources.get(pair.id)).toEqual({
    baseline: [1],
    candidate: [3],
  });
  expect(reversed.sources.get(pair.id)).toEqual({
    baseline: [2],
    candidate: [0],
  });
});

test("custom records preserve all sources, including missing outcomes, under regrouping", async () => {
  const csv = [
    "version,outcome,category,channel,date,staff_minutes",
    "pre,yes,priority,mail,2026-11-01,1.002",
    "post,no,priority,mail,2026-11-01,0.1",
    "pre,no,return,phone,2026-11-08,0.5",
    "post,yes,return,phone,2026-11-08,0.2",
    "post,,return,mail,2026-11-08,0.000",
    "post,pending,return,mail,2026-11-08,0",
  ].join("\n");
  const r = await analyze(csv);
  const byChannel = await analyze(csv, { group: 3 });
  expect(r.overall).toEqual(byChannel.overall);
  expect(r.overall.candidate).toMatchObject({
    eligible: 4,
    observed: 2,
    successful: 1,
    unresolved: 2,
    total_minutes: 0.3,
    quality_rate: 0.5,
    coverage_rate: 0.5,
  });
  expect(r.alternatives.map((d) => d.column)).toEqual([3]);
  expect(r.timeline.map((g) => [g.label, g.candidate?.unresolved])).toEqual([
    ["2026-11-01", 0],
    ["2026-11-08", 2],
  ]);
  const ids = [
    r.overall,
    ...r.primary.groups,
    ...r.alternatives[0].groups,
    ...r.timeline,
  ].map((g) => g.id);
  expect(new Set(ids).size).toEqual(ids.length);
  for (const pairs of [
    [r.overall],
    r.primary.groups,
    r.alternatives[0].groups,
    r.timeline,
  ]) {
    const indices = pairs.flatMap((g) =>
      Object.values(r.sources.get(g.id)!).flat(),
    );
    expect(indices.sort()).toEqual([0, 1, 2, 3, 4, 5]);
  }
  const aggregated = await analyze(
    [
      header,
      "manual,priority,1,1,1,1.002",
      "manual,return,1,1,0,0.5",
      "pilot,priority,1,1,0,0.1",
      "pilot,return,3,1,1,0.2",
    ].join("\n"),
  );
  expect(aggregated.primary.groups).toEqual(r.primary.groups);
  expect(aggregated.overall).toEqual(r.overall);
});

test("reviewer-selected decimal checks are inclusive without rounding a miss into a pass", async () => {
  const csv =
    "arm,eligible,observed,successful\npre,1000,1000,955\npost,1000,1000,939";
  const target = { floor: 93.9, coverage: 100, decline: 1.6 };
  const r = await analyze(csv, {}, target);
  expect(r.primary.column).toBe(-1);
  expect(r.checks.status).toBe("pass");
  expect(r.work.difference_minutes_per_case).toBeNull();
  expect(r.checks.gates.some((g) => g.id === "human_work")).toBe(false);
  for (const t of [
    { ...target, floor: 93.91 },
    { ...target, decline: 1.59 },
  ]) {
    expect((await analyze(csv, {}, t)).checks.status).toBe("hold");
  }
  expect((await analyze(csv, {}, target, null)).checks.status).toBe("hold");
  for (const floor of [-1, 95.001, 101, NaN, Infinity])
    await expect(analyze(csv, {}, { ...target, floor })).rejects.toThrow(
      /criteria/,
    );
});

test("large integer counts at a fractional decline limit distinguish a tie from one fewer success", async () => {
  const evaluate = (successes: number) =>
    analyze(
      [
        "process,eligible,observed,successful",
        "before,100000000000,100000000000,100000000000",
        "after,100000000000,100000000000," + successes,
      ].join("\n"),
      {},
      { floor: 95, decline: 0.95, coverage: 100 },
    );
  const exact = await evaluate(99_050_000_000);
  expect(exact.checks.status).toBe("pass");
  const missed = await evaluate(99_049_999_999);
  expect(
    missed.checks.gates.find((g) => g.id.startsWith("decline:"))?.status,
  ).toBe("fail");
  expect(missed.checks.blocked_actions).toContain("expand");
});

test("unpaired or blank labels remain distinct and unknown is never a zero rate", async () => {
  const csv = [
    "variant,result,group",
    "before,yes,__proto__",
    "after,pending,__proto__",
    "after,yes,",
    "before,no,(Missing)",
  ].join("\n");
  const r = await analyze(csv);
  expect(new Set(r.primary.groups.map((g) => g.label)).size).toBe(3);
  const pair = r.primary.groups.find((g) => g.label === "__proto__")!;
  expect(pair.candidate).toMatchObject({
    observed: 0,
    quality_rate: null,
    coverage_rate: 0,
  });
  expect(
    r.primary.groups.filter((g) => !g.baseline || !g.candidate),
  ).toHaveLength(2);
  expect(r.checks.gates.filter((g) => g.id.startsWith("slice:"))).toHaveLength(
    2,
  );
  expect(r.checks.status).toBe("hold");
  expect(r.standardized).toEqual({
    baseline_quality_rate: null,
    quality_rate: null,
    minutes_per_eligible_case: null,
  });
});

test("staff time includes rework and falls back to unknown for blanks or unmapped components", async () => {
  const csv =
    "variant,outcome,handling_minutes,review_minutes,correction_minutes,fallback_minutes\npre,yes,2,2,2,2\npost,yes,1,2,3,0";
  const known = await analyze(csv);
  expect(known.work.difference_minutes_per_case).toBe(2);
  for (const study of [
    await analyze(csv.replace("1,2,3,0", "1,2,,0")),
    await analyze(csv, { review: -1 }),
  ]) {
    expect(study.work.difference_minutes_per_case).toBeNull();
    expect(study.overall.candidate!.total_minutes).toBeNull();
    expect(study.checks.gates.find((g) => g.id === "human_work")?.status).toBe(
      "unknown",
    );
    expect(study.checks.blocked_actions).toContain("expand");
  }
  await expect(analyze(csv, { totalMinutes: 2 })).rejects.toThrow(
    /either total/,
  );
  await expect(analyze(csv.replace("1,2,3,0", "1,2,-1,0"))).rejects.toThrow(
    /Line 3.*correction/,
  );
});

test("invalid role assignments and impossible counts fail with no silent exclusions", async () => {
  const csv = "process,outcome,category\npre,yes,red\npost,no,blue";
  await expect(analyze(csv, { outcome: 0 })).rejects.toThrow(/separate column/);
  await expect(analyze(csv, { successes: [] })).rejects.toThrow(
    /Classify every/,
  );
  await expect(analyze(csv, { successes: ["yes", "no"] })).rejects.toThrow(
    /exactly once/,
  );
  await expect(
    analyze(csv + "\nother,yes,red", { baseline: "pre", candidate: "post" }),
  ).rejects.toThrow(/Line 4/);
  const many = Array.from({ length: 31 }, (_, i) => "pre,yes,cohort" + i);
  await expect(
    analyze([csv, ...many].join("\n"), { group: 2 }),
  ).rejects.toThrow(/30 values/);
  for (const [values, issue] of [
    ["0,0,0", /eligible/],
    ["1,2,1", /observed/],
    ["1,1,2", /successful/],
    ["1,,1", /observed/],
    ["1,1,=1", /successful/],
  ] as const)
    await expect(
      analyze([header, rows[0], "pilot,routine," + values + ",2"].join("\n")),
    ).rejects.toThrow(issue);
  await expect(
    analyze(
      [header, rows[0], rows[2], "pilot,complex,999999999999,1,1,2"].join("\n"),
    ),
  ).rejects.toThrow(/eligible case limit/);
});

test("calendar ranges remain bounded and include blanks, bad dates cite physical lines", async () => {
  const lines = ["process,date,result", "pre,,no"];
  for (let i = 0; i < 101; i++)
    lines.push(
      "post," +
        new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10) +
        ",yes",
    );
  const r = await analyze(lines.join("\n"));
  expect(r.timeline.length).toBeLessThanOrEqual(30);
  expect(r.timeline.at(-1)).toMatchObject({
    label: "Unknown date",
    baseline: { eligible: 1 },
  });
  expect(r.timeline.reduce((n, p) => n + (p.candidate?.eligible ?? 0), 0)).toBe(
    101,
  );
  await expect(
    analyze(
      'process,date,result,context\npre,2024-02-29,yes,"one\ntwo"\npost,2025-02-29,no,end',
      { date: 1 },
    ),
  ).rejects.toThrow(/Line 4.*YYYY-MM-DD/);
});

test("superseding an analysis before its next batch rejects its stale result", async () => {
  const data = await file("variant,outcome\npre,yes\npost,no");
  const definition: Definition = {
    mapping: suggestMapping(data),
    criteria,
    initiative,
  };
  const abort = new AbortController();
  const request = analyzeDataset(data, definition, abort.signal);
  abort.abort();
  await expect(request).rejects.toMatchObject({ name: "AbortError" });
});

test("incomplete baseline coverage cannot create a spurious difference at the same mix", async () => {
  const result = await analyze(
    [
      "process,group,eligible,observed,successful",
      ...["before", "after"].flatMap((arm) => [
        arm + ",A,100,100,100",
        arm + ",B,100,10,0",
      ]),
    ].join("\n"),
  );
  expect(result.overall.baseline!.quality_rate).toBeCloseTo(100 / 110);
  expect(result.standardized.baseline_quality_rate).toBe(0.5);
  expect(result.standardized.quality_rate).toBe(0.5);
});
