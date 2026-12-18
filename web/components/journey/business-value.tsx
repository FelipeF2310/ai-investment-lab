import {
  activeFields,
  lowerIsBetter,
  models,
  valueKeys,
  valueRecord,
  type ValueDraft,
} from "@/lib/domain/business-value";
import { money } from "../review/review-format";
import styles from "./pilot.module.css";
import layout from "./business-value.module.css";

export function BusinessValue({
  draft,
  update,
  children,
}: {
  draft: ValueDraft;
  update: (draft: ValueDraft) => void;
  children: React.ReactNode;
}) {
  const record = valueRecord(draft);
  const fields = activeFields(draft);
  const { kind } = draft;
  const avoided = kind !== "time" && lowerIsBetter(kind);
  return (
    <>
      <div className={layout.selector}>
        <div className="field">
          <label htmlFor="value-model">Value model</label>
          <select
            id="value-model"
            value={kind}
            onChange={(e) =>
              update({ ...draft, kind: e.target.value as ValueDraft["kind"] })
            }
            aria-describedby="value-scope"
          >
            <option value="time">Staff time and capacity</option>
            {Object.entries(models).map(([id, model]) => (
              <option key={id} value={id}>
                {model.label}
              </option>
            ))}
          </select>
        </div>
        <p className="fine" id="value-scope">
          Choose one source of value. Switching keeps your inputs in this tab.
          Only the selected model goes into your decision brief.
        </p>
      </div>
      {kind === "time" || !record ? (
        children
      ) : (
        <>
          <h2>{models[kind].label}</h2>
          <p>
            {models[kind].description} Compare like-for-like groups. Enter your
            own assumptions and leave unknowns blank.
          </p>
          <div className={styles.columns}>
            <div>
              <h3>Monthly assumptions</h3>
              {valueKeys.map((key) => {
                const label = record.labels[key];
                const error = record.results.errors[key];
                const help =
                  key === "monthly_cost_usd"
                    ? "Include extra software, review and support costs." +
                      (kind === "fraud"
                        ? " Include the cost of false alarms."
                        : "")
                    : key === "unit_value_usd"
                      ? avoided
                        ? "Use only the part of the loss or cost that can be prevented."
                        : "Subtract variable costs from the amount earned per unit."
                      : null;
                const id = "business-" + key;
                return (
                  <div key={key} className="field">
                    <label htmlFor={id}>{label}</label>
                    <input
                      id={id}
                      autoComplete="off"
                      inputMode={
                        key === "volume" ||
                        (kind === "throughput" &&
                          (key === "baseline" || key === "pilot"))
                          ? "numeric"
                          : "decimal"
                      }
                      maxLength={24}
                      value={fields[key]}
                      onChange={(e) =>
                        update({
                          kind,
                          drafts: {
                            ...draft.drafts,
                            [kind]: { ...fields, [key]: e.target.value },
                          },
                        })
                      }
                      aria-invalid={!!error}
                      aria-describedby={
                        error ? id + "-error" : help ? id + "-help" : undefined
                      }
                    />
                    {error && (
                      <p
                        id={id + "-error"}
                        role="alert"
                        className={styles.error}
                      >
                        {error}
                      </p>
                    )}
                    {help && (
                      <p className="fine" id={id + "-help"}>
                        {help}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
            <div className={styles.summary} aria-live="polite">
              <h3>Modeled monthly value after cost</h3>
              <strong className={styles.value}>
                {record.status === "invalid"
                  ? "Check inputs"
                  : money(
                      record.results.value_less_incremental_cost,
                      "Unknown",
                    )}
              </strong>
              {record.status === "invalid" ? (
                <p>Correct the highlighted inputs to update the estimate.</p>
              ) : record.status === "unavailable" ? (
                <p>
                  Still needed for an estimate ·{" "}
                  {record.results.missing_fields
                    .map((k) => record.labels[k])
                    .join(", ")}
                  .
                </p>
              ) : (
                <dl>
                  <dt>{models[kind].change}</dt>
                  <dd>
                    {record.results.incremental_units?.toLocaleString("en-US", {
                      maximumFractionDigits: 6,
                    })}
                  </dd>
                  <dt>Value before cost</dt>
                  <dd>{money(record.results.gross_value)}</dd>
                  <dt>Monthly cost</dt>
                  <dd>{money(record.assumptions.monthly_cost_usd)}</dd>
                </dl>
              )}
              <p className="fine">
                {kind === "throughput"
                  ? "Cap each process at demand. Multiply the change in units served by contribution per unit and subtract monthly cost."
                  : avoided
                    ? "Multiply monthly volume by the drop in rate and the avoidable cost per incident. Subtract monthly cost."
                    : "Multiply monthly volume by the increase in rate and contribution per additional customer. Subtract monthly cost."}
              </p>
              <p>
                This estimate does not establish realized returns or change the
                evidence checks.
              </p>
            </div>
          </div>
        </>
      )}
    </>
  );
}
