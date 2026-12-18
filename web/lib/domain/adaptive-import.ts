import type { Column, Dataset, Mapping } from "./adaptive";

const MAX_BYTES = 32 * 1024 * 1024;
const MAX_ROWS = 250_000;
const MAX_CELLS = 5_000_000;
const MAX_COLUMNS = 100;
const MAX_DISTINCT = 100;
const MAX_FIELD = 8_192;

// Only the header votes on delimiter choice. A comma in a quoted column name
// or an unquoted decimal comma in a semicolon file must not affect detection.
function delimiter(text: string) {
  const separators = [",", ";", "\t"];
  const counts = [0, 0, 0];
  let quotes = false;
  for (let i = 0; i < text.length; i++) {
    if (i > MAX_COLUMNS * (2 * 256 + 3))
      throw Error("The CSV header is too long.");
    if (text[i] === '"') quotes = !quotes;
    if (quotes) continue;
    if (text[i] === "\n" || text[i] === "\r") break;
    const j = separators.indexOf(text[i]);
    if (j >= 0) counts[j]++;
  }
  const most = Math.max(...counts);
  if (!most || counts.filter((n) => n === most).length !== 1) {
    throw Error(
      "Use a header with at least two columns separated by commas, semicolons or tabs. Quote column names containing separators.",
    );
  }
  return separators[counts.indexOf(most)];
}

function headers(row: string[], line: number): Column[] {
  const seen = new Set<string>();
  return row.map((header, index) => {
    const name = header.trim();
    if (!name || name.length > 256 || /[\r\n]/.test(name)) {
      throw Error(
        `Line ${line}, column ${index + 1} needs a single-line name of 1–256 characters.`,
      );
    }
    const key = name.toLowerCase();
    if (seen.has(key))
      throw Error(
        `Line ${line}, column ${index + 1} repeats a column name. Give each column a unique name.`,
      );
    seen.add(key);
    return { name, kind: "empty", missing: 0, values: [], truncated: false };
  });
}

function kindOf(value: string): Column["kind"] {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const date = new Date(value);
    if (Number.isFinite(date.getTime()) && date.toISOString().startsWith(value))
      return "date";
  }
  if (
    /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value) &&
    Number.isFinite(Number(value))
  )
    return "number";
  return "text";
}

function observe(column: Column, distinct: Set<string>, value: string) {
  if (!value) {
    column.missing++;
    return;
  }
  if (distinct.has(value)) return;
  if (column.kind !== "text") {
    const kind = kindOf(value);
    if (column.kind === "empty") column.kind = kind;
    else if (column.kind !== kind) column.kind = "text";
  }
  if (distinct.size === MAX_DISTINCT) column.truncated = true;
  else {
    distinct.add(value);
    column.values.push(value);
  }
}

export async function importDataset(
  file: File,
  signal?: AbortSignal,
): Promise<Dataset> {
  signal?.throwIfAborted();
  if (file.size > MAX_BYTES) throw Error("Choose a CSV of 32 MiB or less.");
  const bytes = await file.arrayBuffer().catch(() => {
    throw Error("Could not read this file. Choose the CSV again.");
  });
  signal?.throwIfAborted();
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw Error("Save the CSV as UTF-8 and choose it again.");
  }
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text))
    throw Error("Choose a plain UTF-8 CSV without control characters.");
  if (!globalThis.crypto?.subtle)
    throw Error("Open the app on HTTPS or localhost to verify the file.");
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  signal?.throwIfAborted();
  const sha256 = Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  const separator = delimiter(text);
  let columns: Column[] = [];
  let distinct: Set<string>[] = [];
  const rows: string[][] = [],
    lines: number[] = [];
  let row: string[] = [];
  let line = 1,
    rowStart = 1,
    fieldStart = 0,
    quoted = false;

  function finishRow() {
    if (!columns.length) {
      columns = headers(row, rowStart);
      distinct = columns.map(() => new Set<string>());
    } else {
      if (row.length !== columns.length)
        throw Error(
          `Line ${rowStart} has ${row.length} fields. Expected ${columns.length} to match the header.`,
        );
      if (
        rows.length >= MAX_ROWS ||
        (rows.length + 1) * columns.length > MAX_CELLS
      )
        throw Error("Use at most 250,000 data rows and 5,000,000 data cells.");
      for (let i = 0; i < row.length; i++)
        observe(columns[i], distinct[i], row[i].trim());
      rows.push(row);
      lines.push(rowStart);
    }
    row = [];
  }

  // One pass profiles decoded cells as it records physical source lines.
  // Keep the original spaces and newlines in rows, trim only for comparison.
  let checkAt = 0,
    deadline = performance.now() + 16;
  for (let i = 0; i <= text.length; i++) {
    if (i >= checkAt) {
      checkAt = i + 16_384;
      if (performance.now() >= deadline) {
        await new Promise((resolve) => setTimeout(resolve, 0));
        signal?.throwIfAborted();
        deadline = performance.now() + 16;
      }
    }
    const char = text[i];
    if (char === '"') {
      if (i === fieldStart) quoted = true;
      else if (quoted && text[i + 1] === '"') i++;
      else if (
        quoted &&
        (i + 1 === text.length || [separator, "\r", "\n"].includes(text[i + 1]))
      )
        quoted = false;
      else
        throw Error(
          `Line ${line}, column ${row.length + 1} has a misplaced quote. Double any quotes inside a quoted value.`,
        );
      continue;
    }
    const newline = char === "\r" || char === "\n";
    if (quoted && i === text.length)
      throw Error(
        `Line ${rowStart}, column ${row.length + 1} has an unclosed quote.`,
      );
    if (i - fieldStart > MAX_FIELD * 2 + 2)
      throw Error(
        `Line ${rowStart}, column ${row.length + 1} exceeds ${MAX_FIELD} characters.`,
      );
    if (!quoted && (newline || char === separator || i === text.length)) {
      // A final newline does not create a phantom record. Other empty rows
      // fail the same width check as any truncated record.
      if (i === text.length && i === fieldStart && !row.length) break;
      const cell =
        text[fieldStart] === '"'
          ? text.slice(fieldStart + 1, i - 1).replaceAll('""', '"')
          : text.slice(fieldStart, i);
      if (cell.length > MAX_FIELD)
        throw Error(
          `Line ${rowStart}, column ${row.length + 1} exceeds ${MAX_FIELD} characters.`,
        );
      row.push(cell);
      if (row.length > MAX_COLUMNS)
        throw Error(`Line ${rowStart} exceeds 100 columns.`);
      if (char !== separator) finishRow();
      fieldStart = i + 1;
    }
    if (newline) {
      if (char === "\r" && text[i + 1] === "\n") i++;
      line++;
      if (!quoted) {
        rowStart = line;
        fieldStart = i + 1;
      }
    }
  }
  if (!rows.length)
    throw Error("Include at least one data row below the CSV header.");
  return { columns, rows, lines, sha256 };
}

// Suggestions never change the labels that the reviewer needs to confirm.
function words(value: string) {
  return value
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .replace(/[_ -]+/g, " ");
}
export function suggestArms(
  column?: Column,
): Pick<Mapping, "baseline" | "candidate"> {
  const labels =
    column?.values.length === 2 && !column.truncated ? column.values : [];
  const baseline =
    labels.find((v) =>
      /^(baseline|before|control|original|previous|current|existing|manual|without ai|pre|standard)$/.test(
        words(v),
      ),
    ) ?? "";
  const candidate =
    labels.find((v) =>
      /^(candidate|after|treatment|new|pilot|trial|assisted|ai|ai assisted|with ai|post|experimental)$/.test(
        words(v),
      ),
    ) ?? "";
  return { baseline, candidate };
}

export function suggestOutcomes(
  column?: Column,
): Pick<Mapping, "successes" | "failures" | "unresolved"> {
  const successes: string[] = [],
    failures: string[] = [],
    unresolved: string[] = [];
  if (column && !column.truncated) {
    for (const value of column.values) {
      const label = words(value);
      if (
        /^(success|successful|pass|passed|correct|yes|true|1|resolved|ok|win|won|accurate)$/.test(
          label,
        )
      )
        successes.push(value);
      else if (
        /^(failure|failed|fail|unsuccessful|incorrect|no|false|0|misrouted|wrong|error|lost|inaccurate)$/.test(
          label,
        )
      )
        failures.push(value);
      else if (
        /^(unresolved|unknown|missing|pending|unobserved|not observed|unverified|n\/a|na|null|not reviewed)$/.test(
          label,
        )
      )
        unresolved.push(value);
    }
  }
  return { successes, failures, unresolved };
}

export function suggestMapping({ columns }: Dataset): Mapping {
  const names = columns.map((c) => words(c.name));
  // Prefer more specific labels over generic ones regardless of column order.
  function named(...options: string[]) {
    for (const label of options) {
      const index = names.indexOf(label);
      if (index !== -1) return index;
    }
    return -1;
  }
  const eligible = named(
    "eligible",
    "eligible cases",
    "eligible count",
    "total eligible",
    "total cases",
    "total",
  );
  const observed = named(
    "observed",
    "observed cases",
    "observed count",
    "verified",
    "reviewed",
    "measured",
  );
  const successful = named(
    "successful",
    "successful cases",
    "successful count",
    "successes",
    "correct",
    "passed",
  );
  const totals = eligible >= 0 && observed >= 0 && successful >= 0;
  let variant = named(
    "variant",
    "comparison arm",
    "study arm",
    "arm",
    "comparison",
    "cohort",
    "version",
    "phase",
    "process",
    "treatment",
    "period",
  );
  if (variant === -1)
    variant = columns.findIndex((c) => {
      const { baseline, candidate } = suggestArms(c);
      return !!(baseline && candidate);
    });
  let outcome = totals
    ? -1
    : named(
        "verified outcome",
        "outcome",
        "outcome status",
        "result",
        "status",
        "is successful",
        "success",
        "is correct",
        "correct",
        "passed",
        "successful",
      );
  if (!totals && outcome === -1)
    outcome = columns.findIndex((c, i) => {
      const { successes, failures, unresolved } = suggestOutcomes(c);
      return (
        i !== variant &&
        c.kind === "text" &&
        successes.length > 0 &&
        failures.length > 0 &&
        successes.length + failures.length + unresolved.length ===
          c.values.length
      );
    });
  const group =
    [
      "slice",
      "complexity",
      "case type",
      "segment",
      "subgroup",
      "category",
      "group",
      "channel",
      "region",
      "department",
      "team",
      "topic",
      "desk",
    ]
      .map((key) => named(key))
      .find(
        (i) =>
          i >= 0 &&
          i !== variant &&
          i !== outcome &&
          !columns[i].truncated &&
          columns[i].values.length > 0 &&
          columns[i].values.length + Number(columns[i].missing > 0) <= 30,
      ) ?? -1;
  const date = columns.findIndex(
    (c, i) =>
      c.kind === "date" &&
      i !== variant &&
      i !== outcome &&
      i !== group &&
      /^(date|day|event date|created date|observed date|case date|record date|ticket date)$/.test(
        names[i],
      ),
  );
  const minutes = (stem: string) =>
    named(
      stem + " minutes",
      stem + " mins",
      stem + " min",
      stem + " time minutes",
      stem + " time mins",
    );
  const handling = minutes("handling"),
    review = minutes("review"),
    correction = minutes("correction"),
    fallback = minutes("fallback");
  const totalMinutes = [handling, review, correction, fallback].every(
    (i) => i >= 0,
  )
    ? -1
    : named(
        "total staff minutes",
        "total human minutes",
        "total work minutes",
        "staff minutes",
        "human minutes",
        "labor minutes",
        "total minutes",
      );
  return {
    mode: totals ? "totals" : "records",
    variant,
    ...suggestArms(columns[variant]),
    outcome,
    ...suggestOutcomes(columns[outcome]),
    eligible: totals ? eligible : -1,
    observed: totals ? observed : -1,
    successful: totals ? successful : -1,
    group,
    date,
    totalMinutes,
    handling: totalMinutes < 0 ? handling : -1,
    review: totalMinutes < 0 ? review : -1,
    correction: totalMinutes < 0 ? correction : -1,
    fallback: totalMinutes < 0 ? fallback : -1,
  };
}
