import type { PilotCsv, PilotRow } from "./pilot-contract";

export const MAX_CSV_BYTES = 65_536;
export const PILOT_HEADERS = [
  "variant",
  "slice",
  "eligible",
  "observed",
  "successful",
  "handling_minutes",
  "review_minutes",
  "correction_minutes",
  "fallback_minutes",
] as const;

const pairs = [
  "baseline,routine",
  "baseline,complex",
  "candidate,routine",
  "candidate,complex",
];
export const PILOT_TEMPLATE = [
  PILOT_HEADERS.join(","),
  ...pairs.map((pair) => pair + ",".repeat(PILOT_HEADERS.length - 2)),
  "",
].join("\r\n");

const sizeError = "Choose a CSV file of 64 KiB or less.";

// No allowed cell contains a comma, quote or newline. Accept quotes around
// individual values, but reject compound fields instead of repairing them.
function cells(raw: string, line: number) {
  const values = raw.split(",");
  if (values.length !== PILOT_HEADERS.length)
    throw new Error(
      `Line ${line} needs all nine columns in the template order.`,
    );
  return values.map((value, index) => {
    if (!value.includes('"')) return value;
    if (!/^"[^"]*"$/.test(value))
      throw new Error(
        `Line ${line}, ${PILOT_HEADERS[index]} has invalid quotes.`,
      );
    return value.slice(1, -1);
  });
}

function parseRow(raw: string, line: number): PilotRow {
  const values = cells(raw, line);
  const [variant, slice] = values;
  if (variant !== "baseline" && variant !== "candidate")
    throw new Error(`Line ${line}, variant must be baseline or candidate.`);
  if (slice !== "routine" && slice !== "complex")
    throw new Error(`Line ${line}, slice must be routine or complex.`);

  // Bound precision before numeric conversion, including aggregate totals.
  function count(index: number) {
    if (!/^\d{1,12}$/.test(values[index]))
      throw new Error(
        `Line ${line}, ${PILOT_HEADERS[index]} needs a ${index === 2 ? "positive" : "nonnegative"} whole number of up to 12 digits.`,
      );
    return Number(values[index]);
  }
  function minutes(index: number) {
    const value = values[index];
    if (value === "") return null;
    if (!/^\d{1,12}(?:\.\d{1,3})?$/.test(value))
      throw new Error(
        `Line ${line}, ${PILOT_HEADERS[index]} needs a nonnegative number with up to 12 whole digits and 3 decimal places. Leave unknown minutes blank.`,
      );
    return Number(value);
  }
  const eligible = count(2),
    observed = count(3),
    successful = count(4);
  if (!eligible) throw new Error(`Line ${line}, eligible must be at least 1.`);
  if (observed > eligible)
    throw new Error(`Line ${line}, observed cannot exceed eligible.`);
  if (successful > observed)
    throw new Error(`Line ${line}, successful cannot exceed observed.`);

  return {
    line,
    raw,
    metric: {
      id: `${variant}-${slice}`,
      variant,
      slice,
      eligible,
      observed,
      successful,
      unresolved: eligible - observed,
      human_minutes: {
        handling: minutes(5),
        review: minutes(6),
        correction: minutes(7),
        fallback: minutes(8),
      },
      source_refs: [{ source_id: "pilot-csv", span_id: `line-${line}` }],
    },
  };
}

export function parsePilotCsv(text: string): PilotCsv {
  if (
    text.length > MAX_CSV_BYTES ||
    new TextEncoder().encode(text).length > MAX_CSV_BYTES
  )
    throw new Error(sizeError);
  const [header, ...lines] = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  if (lines.at(-1) === "") lines.pop();
  if (cells(header, 1).some((value, index) => value !== PILOT_HEADERS[index]))
    throw new Error("Line 1 must match the template header and column order.");
  if (lines.length > pairs.length)
    throw new Error(
      "Remove line 6 and any additional lines. Use only the four template rows.",
    );
  const missing = new Set(pairs);
  const rows = lines.map((raw, index) => {
    const row = parseRow(raw, index + 2);
    const { variant, slice } = row.metric;
    if (!missing.delete(`${variant},${slice}`))
      throw new Error(
        `Line ${row.line} repeats the ${variant} ${slice} row. Include each pair once.`,
      );
    return row;
  });
  if (missing.size)
    throw new Error(
      `Add the missing ${[...missing][0].replace(",", " ")} row. All four template rows are required.`,
    );
  return { header, rows };
}

export async function readPilotCsv(file: File): Promise<PilotCsv> {
  if (file.size > MAX_CSV_BYTES) throw new Error(sizeError);
  let bytes: ArrayBuffer;
  try {
    bytes = await file.arrayBuffer();
  } catch {
    throw new Error("Could not read the file. Choose the CSV again.");
  }
  let text: string;
  try {
    // Preserve a single optional BOM for the shared text parser to remove.
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
      bytes,
    );
  } catch {
    throw new Error("Save the CSV as UTF-8 and choose it again.");
  }
  return parsePilotCsv(text);
}
