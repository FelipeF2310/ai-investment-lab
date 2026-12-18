import type { RationaleAffirmation } from "./decision";

export const models = {
  conversion: {
    label: "Conversion contribution",
    description:
      "Use for sales or sign-up pilots where more qualified prospects may convert.",
    volume: "Eligible prospects per month",
    measure: "conversion rate (%)",
    unit: "Contribution per conversion (USD)",
    change: "Additional conversions",
  },
  error: {
    label: "Error cost avoidance",
    description:
      "Use for quality checks where fewer errors could reduce rework or remediation costs.",
    volume: "Cases per month",
    measure: "error rate (%)",
    unit: "Avoidable cost per error (USD)",
    change: "Errors avoided",
  },
  retention: {
    label: "Customer retention",
    description:
      "Use for renewal pilots where keeping more customers could preserve monthly contribution.",
    volume: "Renewal opportunities per month",
    measure: "retention rate (%)",
    unit: "Monthly contribution per retained customer (USD)",
    change: "Additional retained customers",
  },
  throughput: {
    label: "Processing throughput",
    description:
      "Use for capacity pilots where additional completed units have value up to the available demand.",
    volume: "Demand per month (units)",
    measure: "capacity (units per month)",
    unit: "Contribution per completed unit (USD)",
    change: "Additional units served",
  },
  fraud: {
    label: "Fraud loss prevention",
    description:
      "Use for fraud controls where a change in the share of transactions with losses affects expected costs.",
    volume: "Transactions per month",
    measure: "loss incidence (%)",
    unit: "Avoidable loss per incident (USD)",
    change: "Loss incidents prevented",
  },
} as const;
type Model = keyof typeof models;
const blankFields = {
  volume: "",
  baseline: "",
  pilot: "",
  unit_value_usd: "",
  monthly_cost_usd: "",
};
type ValueFields = typeof blankFields;
type Key = keyof ValueFields;
export const valueKeys = Object.keys(blankFields) as Key[];
export type ValueDraft = {
  kind: "time" | Model;
  drafts: Partial<Record<Model, ValueFields>>;
};
export const blankValue: ValueDraft = { kind: "time", drafts: {} };

export function activeFields(draft: ValueDraft) {
  return draft.kind === "time"
    ? blankFields
    : (draft.drafts[draft.kind] ?? blankFields);
}
export function labelsFor(kind: Model): ValueFields {
  const model = models[kind];
  return {
    volume: model.volume,
    baseline: "Baseline " + model.measure,
    pilot: "Pilot " + model.measure,
    unit_value_usd: model.unit,
    monthly_cost_usd: "Incremental monthly cost (USD)",
  };
}
export const lowerIsBetter = (kind: Model) =>
  kind === "error" || kind === "fraud";

export function valueRecord(draft: ValueDraft) {
  if (draft.kind === "time") return undefined;
  const kind = draft.kind;
  const fields = activeFields(draft);
  const labels = labelsFor(kind);
  const errors: Partial<Record<Key, string>> = {};
  const missing_fields: Key[] = [];
  function parse(key: Key) {
    const s = fields[key].trim();
    if (s === "") {
      missing_fields.push(key);
      return null;
    }
    const dollars = key === "monthly_cost_usd" || key === "unit_value_usd";
    const percent = key !== "volume" && kind !== "throughput" && !dollars;
    if (
      dollars
        ? !/^\d{1,10}(?:\.\d{1,2})?$/.test(s)
        : percent
          ? !/^\d{1,3}(?:\.\d{1,4})?$/.test(s) || Number(s) > 100
          : !/^\d{1,10}$/.test(s)
    ) {
      errors[key] = dollars
        ? "Enter a nonnegative USD amount with up to ten digits and two decimal places. Omit commas and symbols."
        : percent
          ? "Enter a percentage from 0 to 100 with up to four decimal places."
          : "Enter a nonnegative whole number of up to ten digits without commas.";
      return null;
    }
    return Number(s);
  }
  const assumptions = {
    volume: parse("volume"),
    baseline: parse("baseline"),
    pilot: parse("pilot"),
    unit_value_usd: parse("unit_value_usd"),
    monthly_cost_usd: parse("monthly_cost_usd"),
  };
  const { volume, baseline, pilot, unit_value_usd, monthly_cost_usd } =
    assumptions;
  let incremental_units = null,
    gross_value = null,
    value_less_incremental_cost = null;
  if (volume !== null && baseline !== null && pilot !== null) {
    // Rates have four decimal places in percent. Work in millionths of a
    // unit and cents so an exact break-even exports zero, even for tiny rates.
    const scale = 1_000_000n;
    const difference = Math.round(pilot * 10000) - Math.round(baseline * 10000);
    const units =
      kind === "throughput"
        ? BigInt(Math.min(volume, pilot) - Math.min(volume, baseline)) * scale
        : BigInt(volume) *
          BigInt(lowerIsBetter(kind) ? -difference : difference);
    incremental_units = Number(units + "e-6");
    if (unit_value_usd !== null) {
      const gross = units * BigInt(Math.round(unit_value_usd * 100));
      const cost = BigInt(Math.round((monthly_cost_usd ?? 0) * 100)) * scale;
      if (
        (gross < 0n ? -gross : gross) + cost >
        BigInt(Number.MAX_SAFE_INTEGER) * scale
      ) {
        errors.unit_value_usd =
          "The modeled amount is too large for this estimate. Check the volume and the value per unit.";
      } else {
        gross_value = Number(gross + "e-8");
        if (monthly_cost_usd !== null)
          value_less_incremental_cost = Number(gross - cost + "e-8");
      }
    }
  }
  const status = Object.keys(errors).length
    ? "invalid"
    : missing_fields.length
      ? "unavailable"
      : "available";
  return {
    model: kind,
    currency: "USD",
    period: "month",
    status,
    labels,
    assumptions,
    results: {
      status,
      incremental_units,
      gross_value,
      value_less_incremental_cost,
      missing_fields,
      errors,
    },
  };
}
export function valueIssue(draft: ValueDraft) {
  const record = valueRecord(draft);
  if (!record) return undefined;
  const key = valueKeys.find((k) => record.results.errors[k]);
  return key
    ? record.labels[key] + " · " + record.results.errors[key]
    : undefined;
}

export type BusinessAffirmation = Pick<
  RationaleAffirmation,
  "rationale" | "affirmed_at"
> & {
  version: "2.0";
  model: Model;
  scenario_fields: ValueFields;
  method: "rationale_updated" | "explicit_reaffirmation";
};
export function affirmBusiness(
  draft: ValueDraft,
  rationale: string,
  method: BusinessAffirmation["method"],
): BusinessAffirmation {
  if (draft.kind === "time" || valueIssue(draft))
    throw Error("Check the active value model before confirming.");
  return {
    version: "2.0",
    model: draft.kind,
    scenario_fields: { ...activeFields(draft) },
    rationale,
    method,
    affirmed_at: new Date().toISOString(),
  };
}
export function priorDraft(affirmation: BusinessAffirmation): ValueDraft {
  return {
    kind: affirmation.model,
    drafts: { [affirmation.model]: affirmation.scenario_fields },
  };
}

export function sameValue(a: string, b: string) {
  return a.trim() === "" || b.trim() === ""
    ? a.trim() === b.trim()
    : Number(a) === Number(b);
}

export function businessAffirmed(
  draft: ValueDraft,
  rationale: string,
  affirmation: BusinessAffirmation | RationaleAffirmation | null,
) {
  if (
    affirmation?.version !== "2.0" ||
    affirmation.model !== draft.kind ||
    !Number.isFinite(Date.parse(affirmation.affirmed_at)) ||
    !["rationale_updated", "explicit_reaffirmation"].includes(
      affirmation.method,
    ) ||
    !rationale.trim() ||
    affirmation.rationale.trim() !== rationale.trim() ||
    valueIssue(draft) ||
    valueIssue(priorDraft(affirmation))
  )
    return false;
  const fields = activeFields(draft);
  return valueKeys.every((key) =>
    sameValue(fields[key], affirmation.scenario_fields[key]),
  );
}

// Recheck on export. An identical dollar amount across different models or
// different assumptions is not sufficient to affirm a decision.
export function businessExport(
  draft: ValueDraft | undefined,
  rationale: string,
  affirmation: BusinessAffirmation | RationaleAffirmation | null,
) {
  if (!draft || draft.kind === "time") {
    if (affirmation?.version === "2.0")
      throw Error("Review the rationale for the time scenario.");
    return undefined;
  }
  const issue = valueIssue(draft);
  if (issue) throw Error(issue);
  if (!businessAffirmed(draft, rationale, affirmation))
    throw Error(
      "Update or reaffirm the rationale for this value model and its current assumptions.",
    );
  return valueRecord(draft);
}
