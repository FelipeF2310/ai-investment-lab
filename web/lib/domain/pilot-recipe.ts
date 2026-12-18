import type { AdaptiveReview, Dataset, Definition, Mapping } from "./adaptive";
import {
  activeFields,
  models,
  valueIssue,
  valueKeys,
  type ValueDraft,
} from "./business-value";
import { scenarioLabels, type ScenarioFields } from "./decision";
import { validateRecipe } from "./live-validation";
import { blankScenario, scenarioError } from "./pilot-review";

export type RecipeScenario = { fields: ScenarioFields; valueDraft: ValueDraft };
export type RecipePreview = Definition & {
  scenario: RecipeScenario;
  changes: string[];
};

const version = "pilot-recipe/1";
export const maxRecipeBytes = 256 * 1024;
export const roleLabels = {
  variant: "Process",
  outcome: "Outcome",
  eligible: "Eligible",
  observed: "Observed",
  successful: "Successful",
  group: "Primary group",
  date: "Date",
  totalMinutes: "Total minutes",
  handling: "Handling minutes",
  review: "Review minutes",
  correction: "Correction minutes",
  fallback: "Fallback minutes",
};
const roles = Object.keys(roleLabels) as (keyof typeof roleLabels)[];
const object = (properties: Record<string, unknown>) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const text = (maxLength: number, minLength = 1) => ({
  type: "string",
  maxLength,
  minLength,
});
const array = (items: object, minItems = 0) => ({
  type: "array",
  items,
  minItems,
  maxItems: 100,
});
const keyed = (keys: string[], schema: object) =>
  object(Object.fromEntries(keys.map((k) => [k, schema])));
const target = { type: "number", minimum: 0, maximum: 100 };
const label = text(8192);
const classes = array(label);
export const recipeSchema = object({
  version: { const: version },
  columns: array(
    object({
      name: text(256),
      kind: { enum: ["number", "date", "text", "empty"] },
    }),
    2,
  ),
  roles: keyed(roles, { anyOf: [text(256), { type: "null" }] }),
  mode: { enum: ["records", "totals"] },
  baseline: label,
  candidate: label,
  successes: classes,
  failures: classes,
  unresolved: classes,
  initiative: object({
    title: text(100),
    proposal: text(500),
    success: text(500),
  }),
  criteria: object({ floor: target, decline: target, coverage: target }),
  scenario: {
    anyOf: [
      object({
        model: { const: "time" },
        fields: keyed(Object.keys(scenarioLabels), text(24, 0)),
      }),
      object({
        model: { enum: Object.keys(models) },
        fields: keyed(valueKeys, text(24, 0)),
      }),
    ],
  },
});

// Explicit allowlist. Hidden drafts, comparability, raw rows, content IDs,
// reviewer decisions and model responses have no place in a reusable setup.
function project(
  study: AdaptiveReview,
  fields: ScenarioFields,
  draft: ValueDraft,
) {
  const { data, mapping, criteria, initiative } = study;
  const { mode, baseline, candidate, successes, failures, unresolved } =
    mapping;
  const { title, proposal, success } = initiative;
  const { floor, decline, coverage } = criteria;
  const model = draft.kind;
  return {
    version,
    columns: data.columns.map(({ name, kind }) => ({ name, kind })),
    roles: Object.fromEntries(
      roles.map((role) => [role, data.columns[mapping[role]]?.name ?? null]),
    ),
    mode,
    baseline,
    candidate,
    successes,
    failures,
    unresolved,
    initiative: { title, proposal, success },
    criteria: { floor, decline, coverage },
    scenario:
      model === "time"
        ? { model, fields }
        : { model, fields: activeFields(draft) },
  };
}
export function serializeRecipe(
  study: AdaptiveReview,
  fields: ScenarioFields,
  draft: ValueDraft,
) {
  const issue =
    draft.kind === "time" ? scenarioError(fields) : valueIssue(draft);
  if (issue)
    throw Error(
      "Correct the value scenario before downloading a recipe. " + issue,
    );
  const recipe = project(study, fields, draft);
  if (!validateRecipe(recipe, recipeSchema))
    throw Error(
      "The current inputs cannot be saved as a recipe. Check your mapping and assumptions.",
    );
  const json = JSON.stringify(recipe, null, 2);
  checkSize(new TextEncoder().encode(json).length);
  return json;
}
export function checkSize(bytes: number) {
  if (bytes > maxRecipeBytes)
    throw Error(
      "Recipes must be 256 KiB or smaller. For larger setups, select columns manually.",
    );
}

export function previewRecipe(json: string, data: Dataset): RecipePreview {
  checkSize(new TextEncoder().encode(json).length);
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw Error("Choose a valid recipe JSON downloaded from a mapped review.");
  }
  if (!validateRecipe(parsed, recipeSchema))
    throw Error(
      "Expected a pilot recipe, version 1. Choose pilot-recipe.json from your previous review.",
    );
  const r = parsed as ReturnType<typeof project>;
  const entries = [...r.successes, ...r.failures, ...r.unresolved];
  const records = r.mode === "records";
  const names = r.columns.map((c) => c.name);
  if (
    new Set(names.map((n) => n.toLowerCase())).size !== names.length ||
    names.some((n) => n.trim() !== n || /[\r\n]/.test(n)) ||
    /[\r\n]/.test(r.initiative.title) ||
    Object.values(r.initiative).some(
      (v) => !v.trim() || /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(v),
    ) ||
    Object.values(r.criteria).some((v) => Number(v.toFixed(2)) !== v) ||
    r.baseline === r.candidate ||
    entries.length > 100 ||
    (!records && entries.length > 0) ||
    new Set(entries).size !== entries.length ||
    entries.some((s) => s.trim() !== s)
  )
    throw Error(
      "This recipe has conflicting labels, columns or criteria. Choose another recipe or set up the review manually.",
    );

  const current = data.columns.map((c) => c.name);
  const used = new Set<string>();
  const indices = {} as Record<keyof typeof roleLabels, number>;
  for (const role of roles) {
    const name = r.roles[role];
    if (name !== null) {
      if (!names.includes(name) || used.has(name))
        throw Error(
          "Recipe columns must exist in the saved header and map to one role each.",
        );
      if (!current.includes(name))
        throw Error(
          "This CSV is missing the mapped column “" +
            name +
            "”. Check for a renamed header or map this file manually.",
        );
      used.add(name);
    }
    indices[role] = name === null ? -1 : current.indexOf(name);
  }
  const counts = [indices.eligible, indices.observed, indices.successful];
  const validOutcomes = records
    ? indices.outcome >= 0 && counts.every((i) => i === -1)
    : indices.outcome === -1 && counts.every((i) => i >= 0);
  if (
    indices.variant < 0 ||
    !validOutcomes ||
    (indices.totalMinutes >= 0 &&
      [
        indices.handling,
        indices.review,
        indices.correction,
        indices.fallback,
      ].some((i) => i >= 0))
  )
    throw Error(
      "The recipe has missing or conflicting roles for this row format. Choose another recipe or map the columns manually.",
    );
  const variant = data.columns[indices.variant];
  if (
    variant.missing ||
    variant.truncated ||
    variant.values.length !== 2 ||
    !variant.values.includes(r.baseline) ||
    !variant.values.includes(r.candidate)
  )
    throw Error(
      "Process values changed or contain blanks. Choose the baseline and pilot manually for this CSV.",
    );

  const changes: string[] = [];
  const extra = current.filter((n) => !names.includes(n)),
    removed = names.filter((n) => !current.includes(n));
  if (extra.length)
    changes.push("New columns left unmapped · " + extra.join(", "));
  if (removed.length)
    changes.push("Missing unused columns · " + removed.join(", "));
  const originalOrder = names.filter((name) => current.includes(name));
  if (
    current
      .filter((n) => names.includes(n))
      .some((n, i) => n !== originalOrder[i])
  )
    changes.push("Column order changed. Roles matched by exact header name.");
  const changed = r.columns.filter(
    (c) =>
      current.includes(c.name) &&
      data.columns[current.indexOf(c.name)].kind !== c.kind,
  );
  if (changed.length)
    changes.push(
      "Check changed column types · " + changed.map((c) => c.name).join(", "),
    );

  const outcome = data.columns[indices.outcome];
  if (outcome?.truncated)
    throw Error(
      "The mapped outcome now has more than 100 distinct values. Choose a different outcome manually.",
    );
  const values = outcome?.values ?? [];
  const newValues = values.filter((v) => !entries.includes(v)),
    absent = entries.filter((v) => !values.includes(v));
  if (newValues.length)
    changes.push(
      "Classify new outcomes before reviewing · " + newValues.join(", "),
    );
  if (absent.length)
    changes.push("Prior outcomes absent from this file · " + absent.join(", "));
  const retain = (list: string[]) => list.filter((v) => values.includes(v));
  const mapping: Mapping = {
    ...indices,
    mode: r.mode,
    baseline: r.baseline,
    candidate: r.candidate,
    successes: retain(r.successes),
    failures: retain(r.failures),
    unresolved: retain(r.unresolved),
  };
  const { model, fields } = r.scenario;
  const scenario: RecipeScenario =
    model === "time"
      ? { fields, valueDraft: { kind: "time", drafts: {} } }
      : {
          fields: { ...blankScenario },
          valueDraft: { kind: model, drafts: { [model]: fields } },
        };
  const issue =
    model === "time"
      ? scenarioError(scenario.fields)
      : valueIssue(scenario.valueDraft);
  if (issue) throw Error("Invalid assumptions in recipe. " + issue);
  return {
    mapping,
    criteria: r.criteria,
    initiative: { ...r.initiative, comparable: null },
    scenario,
    changes,
  };
}
