import type { Study } from "./adaptive-review";
import {
  activeFields,
  models,
  valueKeys,
  valueRecord,
  type ValueDraft,
} from "./business-value";
import { parseScenario, scenarioLabels, type ScenarioFields } from "./decision";
import { computeEconomics } from "./index";
import { scenarioError } from "./pilot-review";

type Basis = {
  input_sha256: string;
  title: string;
  model: ValueDraft["kind"];
  fields: Record<string, string>;
};
export type Observation = {
  month: string;
  benefit: string;
  cost: string;
  source: string;
};
export type Book = {
  version: "pilot-outcomes/1";
  basis: Basis;
  months: Observation[];
};
export const blankMonth: Observation = {
  month: "",
  benefit: "",
  cost: "",
  source: "",
};
export const maxBytes = 128 * 1024;
export function basisFor(
  study: Study,
  fields: ScenarioFields,
  value: ValueDraft,
): Basis {
  const model = value.kind;
  return {
    input_sha256: study.input_sha256,
    title: study.initiative.title,
    model,
    fields: { ...(model === "time" ? fields : activeFields(value)) },
  };
}
function keysFor(model: ValueDraft["kind"]) {
  return model === "time" ? Object.keys(scenarioLabels) : valueKeys;
}
export function matches(a: Basis, b: Basis) {
  return (
    a.input_sha256 === b.input_sha256 &&
    a.title === b.title &&
    a.model === b.model &&
    keysFor(a.model).every((k) => a.fields[k] === b.fields[k])
  );
}
const cents = (dollars: number) =>
  Math.round(Number(dollars.toFixed(2)) * 100) || 0;
export function projection(b: Basis) {
  let net: number | null = null,
    benefit: number | null = null,
    cost: number | null = null;
  if (b.model === "time") {
    const fields = b.fields as ScenarioFields;
    if (scenarioError(fields)) return null;
    const inputs = parseScenario(fields);
    const result = computeEconomics(inputs);
    if (result.status !== "available") return null;
    net = result.value_less_incremental_cost;
    benefit = result.realized_capacity_value;
    cost = inputs.monthly_incremental_cost;
  } else {
    const record = valueRecord({
      kind: b.model,
      drafts: { [b.model]: b.fields },
    });
    if (record?.status !== "available") return null;
    net = record.results.value_less_incremental_cost;
    benefit = record.results.gross_value;
    cost = record.assumptions.monthly_cost_usd;
  }
  if (
    net == null ||
    benefit == null ||
    cost == null ||
    Math.abs(benefit) + cost > 10_000_000_000_000
  )
    return null;
  return {
    model:
      b.model === "time" ? "Staff time and capacity" : models[b.model].label,
    benefit: cents(benefit),
    cost: cents(cost),
    net: cents(net),
  };
}
function fail(msg: string): never {
  throw new Error(msg);
}
function exact(x: unknown, keys: string[]): x is Record<string, unknown> {
  return (
    !!x &&
    typeof x === "object" &&
    !Array.isArray(x) &&
    Object.keys(x).length === keys.length &&
    keys.every((k) => Object.hasOwn(x, k))
  );
}
function amount(text: string, negative = false) {
  if (
    typeof text !== "string" ||
    text.length > 17 ||
    !(
      negative ? /^-?\d{1,12}(?:\.\d{1,2})?$/ : /^\d{1,12}(?:\.\d{1,2})?$/
    ).test(text.trim())
  )
    fail(
      "Enter both amounts in USD with up to 12 whole digits and two decimals. Cost must be nonnegative. Leave unknown months unrecorded.",
    );
  return cents(Number(text));
}
export function checkMonth(row: Observation) {
  if (
    !exact(row, Object.keys(blankMonth)) ||
    typeof row.month !== "string" ||
    !/^\d{4}-(0[1-9]|1[0-2])$/.test(row.month) ||
    row.month.startsWith("0000")
  )
    fail("Choose a valid month.");
  const now = new Date();
  if (
    row.month >
    now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0")
  )
    fail("Use a current or past month for reported results.");
  if (
    typeof row.source !== "string" ||
    !row.source.trim() ||
    row.source.length > 250
  )
    fail(
      "Describe the source of the reported amounts in 250 characters or fewer.",
    );
  const benefit = amount(row.benefit, true),
    cost = amount(row.cost);
  return { benefit, cost, net: benefit - cost };
}
export function addMonth(book: Book, row: Observation, edit?: string): Book {
  checkMonth(row);
  if (book.months.some((r) => r.month === row.month && r.month !== edit))
    fail(
      "This month is already recorded. Use Edit to correct the existing entry.",
    );
  const keep = book.months.filter((r) => r.month !== edit);
  if (keep.length >= 60)
    fail(
      "This tracker holds 60 months. Download a copy before starting another.",
    );
  return {
    ...book,
    months: [...keep, { ...row }].sort((a, b) =>
      b.month.localeCompare(a.month),
    ),
  };
}
// Imported totals are never trusted. Recompute the projection and every
// monthly difference from allowlisted inputs, using integer cents.
export function readBook(text: string): Book {
  if (new TextEncoder().encode(text).length > maxBytes)
    fail("Choose a tracker of 128 KiB or less.");
  let v;
  try {
    v = JSON.parse(text);
  } catch {
    fail("Choose a valid outcome tracker JSON file.");
  }
  const b = v?.basis;
  if (
    !exact(v, ["version", "basis", "months"]) ||
    v.version !== "pilot-outcomes/1" ||
    !exact(b, ["title", "model", "fields", "input_sha256"]) ||
    typeof b.title !== "string" ||
    !b.title.trim() ||
    b.title.length > 100 ||
    typeof b.input_sha256 !== "string" ||
    !/^[a-f0-9]{64}$/.test(b.input_sha256) ||
    typeof b.model !== "string" ||
    (b.model !== "time" && !Object.hasOwn(models, b.model)) ||
    !exact(b.fields, keysFor(b.model as Basis["model"])) ||
    !Object.values(b.fields).every(
      (x) => typeof x === "string" && x.length <= 24,
    ) ||
    !projection(b as Basis) ||
    !Array.isArray(v.months) ||
    v.months.length > 60
  )
    fail(
      "Choose an outcome tracker with a complete projection. A recipe or decision record cannot be opened here.",
    );
  let book: Book = {
    version: "pilot-outcomes/1",
    basis: b as Basis,
    months: [],
  };
  for (const m of v.months) book = addMonth(book, m);
  return book;
}
export function serializeBook(book: Book) {
  const raw = JSON.stringify(book, null, 2);
  readBook(raw);
  return raw;
}
