import { createHash } from "node:crypto";
import { expect, test } from "@playwright/test";
import {
  importDataset,
  suggestMapping,
  suggestOutcomes,
} from "../lib/domain/adaptive-import";

const read = (source: string) => importDataset(new File([source], "pilot.csv"));

test("quoted UTF-8 data preserves cells and physical lines while profiles use trimmed values", async () => {
  const source =
    '\uFEFFVariant,"Note, extra",Status,Empty,Date,Value\r\n" Candidate ","Billed ""twice""\r\nagain",success,,2024-02-29,0\r\nBaseline,"Été, ☂",, ,2024-03-01,1.250\r\n';
  const data = await read(source);
  expect(data.lines).toEqual([2, 4]);
  expect(data.rows).toEqual([
    [
      " Candidate ",
      'Billed "twice"\r\nagain',
      "success",
      "",
      "2024-02-29",
      "0",
    ],
    ["Baseline", "Été, ☂", "", " ", "2024-03-01", "1.250"],
  ]);
  expect(data.columns[1].name).toBe("Note, extra");
  expect(data.columns[0].values).toEqual(["Candidate", "Baseline"]);
  expect(data.columns.map((c) => c.kind)).toEqual([
    "text",
    "text",
    "text",
    "empty",
    "date",
    "number",
  ]);
  expect(data.columns.map((c) => c.missing)).toEqual([0, 0, 1, 2, 0, 0]);
  expect(data.sha256).toBe(createHash("sha256").update(source).digest("hex"));
  expect((await read(source.slice(1))).sha256).not.toBe(data.sha256);
});

test("record suggestions keep source labels and never guess at unrecognized outcomes", async () => {
  const data = await read(
    [
      "ticket_id,date,variant,slice,channel,verified_outcome,handling_minutes,review_minutes,correction_minutes,fallback_minutes,total_minutes",
      "a,2026-11-01,Candidate,routine,web,success,1,0,2,0,3",
      "b,2026-11-24,Baseline,complex,phone,misrouted,2,0,0,1,3",
      "c,2026-11-28,Candidate,complex,email,unresolved,2,1,0,0,3",
      "d,2026-11-29,Candidate,routine,chat,Needs attention,2,0,0,1,3",
      "e,2026-11-30,Baseline,routine,chat,,2,0,0,1,3",
    ].join("\n"),
  );
  expect(suggestMapping(data)).toMatchObject({
    mode: "records",
    date: 1,
    variant: 2,
    group: 3,
    outcome: 5,
    baseline: "Baseline",
    candidate: "Candidate",
    successes: ["success"],
    failures: ["misrouted"],
    unresolved: ["unresolved"],
    handling: 6,
    review: 7,
    correction: 8,
    fallback: 9,
    totalMinutes: -1,
  });
  expect(data.columns[5].missing).toBe(1);
  expect(data.columns[5].values).toContain("Needs attention");
});

test("aggregate suggestions adapt to reordered headers, arbitrary group names and non-comma delimiters", async () => {
  for (const separator of [";", "\t"]) {
    const values = [
      [
        "Observed Count",
        "totalStaffMinutes",
        "Channel",
        "Successful",
        "Eligible",
        "Arm",
        '"Notes, detail"',
      ],
      ...["Treatment", "Control"].flatMap((arm) =>
        ["web", "chat", "phone", "email"].map((channel) => [
          "8",
          "21",
          channel,
          "7",
          "10",
          arm,
          '"1,2"',
        ]),
      ),
    ];
    const data = await read(
      values.map((row) => row.join(separator)).join("\n"),
    );
    expect(data.rows).toHaveLength(8);
    expect(data.rows.at(-1)?.at(-1)).toBe("1,2");
    expect(suggestMapping(data)).toMatchObject({
      mode: "totals",
      variant: 5,
      baseline: "Control",
      candidate: "Treatment",
      group: 2,
      observed: 0,
      eligible: 4,
      successful: 3,
      totalMinutes: 1,
      outcome: -1,
    });
  }
});

test("profiling continues after distinct values are capped without treating IDs as categories", async () => {
  const source = [
    "Code,Arbitrary,Response,Day",
    ...Array.from({ length: 101 }, (_, i) =>
      [
        i,
        i % 2 ? "Before" : "After",
        i % 2 ? "true" : "false",
        "2026-01-01",
      ].join(","),
    ),
    "other,After,true,2026-02-30",
    ",Before,false,2026-03-01",
  ].join("\n");
  const data = await read(source);
  expect(data.columns[0]).toMatchObject({
    truncated: true,
    kind: "text",
    missing: 1,
  });
  expect(data.columns[0].values).toHaveLength(100);
  expect(data.columns[3].kind).toBe("text");
  expect(suggestMapping(data)).toMatchObject({
    variant: 1,
    outcome: 2,
    baseline: "Before",
    candidate: "After",
    date: -1,
    group: -1,
  });
  expect(suggestOutcomes(data.columns[0])).toEqual({
    successes: [],
    failures: [],
    unresolved: [],
  });
});

test("malformed files fail with actionable locations, never echoing original cell text", async () => {
  const cases: Array<[string, RegExp]> = [
    ["arm, Arm \nx,y", /column 2 repeats/],
    ["arm,,outcome\nx,y,z", /column 2 needs/],
    ["x,y\n", /at least one data row/],
    ['x,y\n"two\nlines",v\nmissing-field', /Line 4 has 1/],
    ['x,y\nz,"open', /Line 2, column 2 has an unclosed quote/],
    ['x,y\n"private"trailing,a', /Line 2, column 1 has a misplaced quote/],
    ['x,y\npri"vate,a', /Line 2, column 1 has a misplaced quote/],
    ["x,y\nprivate,1,2", /Line 2 has 3/],
    ["x,y\n" + "a".repeat(8193) + ",q", /Line 2, column 1 exceeds/],
    [Array.from({ length: 101 }, (_, i) => i).join(","), /100 columns/],
    ["x,y\nx,\u0000", /control characters/],
  ];
  for (const [input, reason] of cases) {
    const error = await read(input).catch((e: Error) => e.message);
    expect(error).toMatch(reason);
    expect(error).not.toContain("private");
  }
  await expect(
    importDataset(new File([new Uint8Array([0xff, 0xfe])], "x.csv")),
  ).rejects.toThrow(/UTF-8/);
  await expect(
    importDataset({ size: 32 * 1024 * 1024 + 1 } as File),
  ).rejects.toThrow(/32 MiB/);
});

test("replacement cancels a file being read before its contents can become the active input", async () => {
  const controller = new AbortController();
  const file = new File(["arm,result\nAI,pass"], "pending.csv");
  const pending = importDataset(file, controller.signal);
  controller.abort();
  await expect(pending).rejects.toMatchObject({ name: "AbortError" });
});
