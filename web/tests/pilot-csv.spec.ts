import { expect, test } from "@playwright/test";
import { reviewPilot } from "../lib/domain/pilot-review";
import {
  MAX_CSV_BYTES,
  PILOT_TEMPLATE,
  parsePilotCsv,
  readPilotCsv,
} from "../lib/domain/pilot-csv";

const header =
  "variant,slice,eligible,observed,successful,handling_minutes,review_minutes,correction_minutes,fallback_minutes";
const rows = [
  "baseline,routine,8,8,7,60,2,0,1",
  "baseline,complex,5,5,4,20,6,1,2",
  "candidate,routine,8,0,0,,,,",
  "candidate,complex,5,3,2,10.125,,0,4",
];
const csv = [header, ...rows].join("\n");

test("downloadable template has four labelled rows and no implied measurements", () => {
  expect(PILOT_TEMPLATE.split("\r\n")).toEqual([
    header,
    "baseline,routine,,,,,,,",
    "baseline,complex,,,,,,,",
    "candidate,routine,,,,,,,",
    "candidate,complex,,,,,,,",
    "",
  ]);
  expect(() => parsePilotCsv(PILOT_TEMPLATE)).toThrow(/Line 2, eligible/);
});

test("a quoted, reordered file preserves source rows and distinguishes zero from unknown", async () => {
  const quoted = [header, ...rows.slice().reverse()].map((row) =>
    row
      .split(",")
      .map((value) => `"${value}"`)
      .join(","),
  );
  const result = await readPilotCsv(
    new File(["\uFEFF", quoted.join("\r\n"), "\r\n"], "pilot.csv"),
  );
  expect(result.header).toBe(quoted[0]);
  expect(result.rows[0]).toEqual({
    line: 2,
    raw: quoted[1],
    metric: {
      id: "candidate-complex",
      variant: "candidate",
      slice: "complex",
      eligible: 5,
      observed: 3,
      successful: 2,
      unresolved: 2,
      human_minutes: {
        handling: 10.125,
        review: null,
        correction: 0,
        fallback: 4,
      },
      source_refs: [{ source_id: "pilot-csv", span_id: "line-2" }],
    },
  });
  expect(result.rows[1].metric.unresolved).toBe(8);
  const original = parsePilotCsv(csv);
  for (const { metric, line } of result.rows) {
    const previous = original.rows.find((row) => row.metric.id === metric.id)!;
    expect(metric).toEqual({
      ...previous.metric,
      source_refs: [{ source_id: "pilot-csv", span_id: `line-${line}` }],
    });
  }
});

test("one row per group and variant, no added columns or malformed records", () => {
  for (const [input, issue] of [
    [csv.replace("observed,successful", "successful,observed"), /Line 1/],
    [csv.replace(rows[3], rows[1]), /Line 5.*repeats/],
    [csv.replace(rows[3], ""), /missing candidate complex/],
    [csv + "\n" + rows[3], /line 6/],
    [csv.replace(rows[1], rows[1] + ",extra"), /Line 3/],
    [csv.replace("baseline", "other"), /Line 2, variant/],
    [csv.replace("routine", "another"), /Line 2, slice/],
    [csv.replace("routine", '"routine'), /Line 2, slice/],
    [csv.replace("routine", '"rou\ntine"'), /line 6/],
    [csv.replace("routine", '"rou,tine"'), /Line 2/],
  ] as const) {
    expect(() => parsePilotCsv(input)).toThrow(issue);
  }
});

test("reject inconsistent counts, precision loss, formulas and nondecimal values at the offending field", () => {
  for (const [counts, field] of [
    ["0,0,0", "eligible"],
    ["10,,0", "observed"],
    ["10,1,", "successful"],
    ["5,6,5", "observed"],
    ["5,3,4", "successful"],
    ["1.1,1,1", "eligible"],
    ["9007199254740993,1,1", "eligible"],
  ]) {
    expect(() => parsePilotCsv(csv.replace("5,3,2", counts))).toThrow(
      `Line 5, ${field}`,
    );
  }
  for (const minutes of [
    "-1",
    "1e3",
    "12.3456",
    "Infinity",
    "0x1",
    " ",
    "=5+6",
    "9999999999999",
  ]) {
    expect(() => parsePilotCsv(csv.replace("10.125", minutes))).toThrow(
      /Line 5, handling_minutes/,
    );
  }
  const sensitive = "sensitive-value";
  expect(() => parsePilotCsv(csv.replace("baseline", sensitive))).toThrow(
    /^Line 2, variant must be baseline or candidate\.$/,
  );
});

test("reject oversized files before reading bytes and report encoding and file errors safely", async () => {
  const large = new File([new Uint8Array(MAX_CSV_BYTES + 1)], "too-big.csv");
  let read = false;
  large.arrayBuffer = async () => {
    read = true;
    return new ArrayBuffer(0);
  };
  await expect(readPilotCsv(large)).rejects.toThrow(/64 KiB/);
  expect(read).toBe(false);
  expect(() => parsePilotCsv("ø".repeat(MAX_CSV_BYTES / 2 + 1))).toThrow(
    /64 KiB/,
  );
  const broken = new File([new Uint8Array([0xc3, 0x28])], "inaccessible.csv");
  await expect(readPilotCsv(broken)).rejects.toThrow(/UTF-8/);
  broken.arrayBuffer = async () => {
    throw new Error("a local path");
  };
  await expect(readPilotCsv(broken)).rejects.toThrow(
    /^Could not read the file\. Choose the CSV again\.$/,
  );
});

test("no tolerance may turn a missed quality or decline gate into permission to expand", async () => {
  const study = await reviewPilot(
    {
      title: "Edge case",
      proposal: "Expand",
      success: "Reviewed",
      comparable: true,
    },
    parsePilotCsv(
      [
        header,
        "baseline,routine,100,100,95,1,0,0,0",
        "candidate,routine,999999999999,999999999999,949999999999,1,0,0,0",
        "baseline,complex,50001,50001,49109,1,0,0,0",
        "candidate,complex,50899,50899,48973,1,0,0,0",
      ].join("\n"),
    ),
  );
  expect(
    study.checks.gates.filter((g) => g.status === "fail").map((g) => g.id),
  ).toEqual(["quality:routine", "decline:complex"]);
  expect(study.checks.blocked_actions).toContain("expand");
  expect(
    study.checks.gates.find((g) => g.id === "decline:complex"),
  ).toMatchObject({ observed_decline_pp: expect.closeTo(2.000000000786, 11) });
});
