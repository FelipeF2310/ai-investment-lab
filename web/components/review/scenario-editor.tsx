import type { Economics, SourceRef, computeEconomics } from "@/lib/domain";
import type { ReviewWorkspace } from "@/lib/domain/workspace";
import {
  parseScenario,
  scenarioLabels,
  type ScenarioFields,
} from "@/lib/domain/decision";
import { SourceLinks } from "./primitives";
import { num, pct, money } from "./review-format";
export function ScenarioEditor({
  data,
  fields,
  economics,
  updateField,
  onSource,
}: {
  data: ReviewWorkspace;
  fields: ScenarioFields;
  economics: ReturnType<typeof computeEconomics>;
  updateField: (key: keyof Economics, value: string) => void;
  onSource: (ref: SourceRef) => void;
}) {
  const { packet, checks } = data;
  const criteriaMet = checks.status === "pass";
  return (
    <div className="finance-layout">
      <div>
        <h3>Monthly assumptions</h3>
        <p>
          The 1.5-minute assumption is separate from observed staff time. Leave
          an unknown input blank.
        </p>
        <div className="input-grid">
          {(Object.keys(scenarioLabels) as (keyof Economics)[]).map((key) => {
            const error = economics.errors.find(
              (item: { field: string }) => item.field === key,
            );
            return (
              <div className="field" key={key}>
                <label htmlFor={key}>{scenarioLabels[key]}</label>
                <input
                  id={key}
                  inputMode="decimal"
                  value={fields[key]}
                  onChange={(event) => updateField(key, event.target.value)}
                  aria-invalid={!!error}
                  aria-describedby={`${key}-hint`}
                />
                <span
                  id={`${key}-hint`}
                  className={error ? "field-error" : "detail"}
                >
                  {error
                    ? error.message
                    : key === "realization_rate"
                      ? "0–100%. Share of released capacity put to useful work."
                      : key === "monthly_cases"
                        ? "A nonnegative whole number, or blank if unknown."
                        : "A nonnegative number, or blank if unknown."}
                </span>
              </div>
            );
          })}
        </div>
        <div className="presets">
          <button onClick={() => updateField("realization_rate", "40")}>
            Use 40% realization
          </button>
          <button onClick={() => updateField("realization_rate", "25")}>
            Use 25% realization
          </button>
        </div>
        <h3>Cost scope</h3>
        <p>{packet.economics.cost_scope}</p>
        <SourceLinks
          references={packet.economics.source_refs}
          onInspect={onSource}
        />
        <p className="notice">
          {criteriaMet
            ? "Demo criteria are met for the requested scope. Modeled capacity value is still an assumption, not verified savings."
            : "Demonstration criteria remain unmet or unknown. Modeled value does not override them."}
        </p>
      </div>
      <section className="calculation" aria-labelledby="calculation-title">
        <h3 id="calculation-title">Monthly scenario</h3>
        <dl>
          <dt>Released hours</dt>
          <dd>{num(economics.released_hours, 1)}</dd>
          <dt>Potential capacity value</dt>
          <dd>{money(economics.potential_capacity_value)}</dd>
          <dt>Modeled realized capacity value</dt>
          <dd>{money(economics.realized_capacity_value)}</dd>
          <dt>Incremental monthly cost</dt>
          <dd>
            {economics.status === "available"
              ? money(parseScenario(fields).monthly_incremental_cost)
              : "Not available"}
          </dd>
        </dl>
        <div className="result" aria-live="polite">
          <span>Modeled value less incremental cost</span>
          <output>{money(economics.value_less_incremental_cost)}</output>
          <span>per month · not verified cash savings</span>
        </div>
        <p>
          Break-even realization:{" "}
          {economics.break_even_status === "available"
            ? pct(economics.break_even_realization_rate)
            : economics.break_even_status === "unattainable"
              ? "Unattainable within 0–100%"
              : economics.break_even_status === "not_applicable"
                ? "Undefined with zero potential value"
                : "Not available"}
          .
        </p>
        {economics.status !== "available" && (
          <p role="status" className="field-error">
            {economics.status === "invalid"
              ? "Correct invalid inputs. " +
                economics.errors
                  .map((item: { message: string }) => item.message)
                  .join(" ")
              : "Unknown assumptions: " +
                economics.missing_fields
                  .map((key: string) => scenarioLabels[key as keyof Economics])
                  .join(", ") +
                ". The result is unavailable."}
          </p>
        )}
        <p className="fine">
          Cases × minutes ÷ 60 × hourly value × realization − incremental cost.
        </p>
      </section>
    </div>
  );
}
