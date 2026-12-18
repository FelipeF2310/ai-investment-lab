import type { QualityRow } from "@/lib/domain";
import type { PilotStudy } from "@/lib/domain/pilot-contract";
import policy from "../../../config/demo-policy-v1.json";
import { num, pct } from "../review/review-format";
import styles from "./pilot-evidence.module.css";

const variants = { baseline: "Baseline", candidate: "Candidate" };
const groups = { overall: "Overall", routine: "Routine", complex: "Complex" };

// Rounding must not make a missed threshold look met.
function rate(value: number | null, belowFloor = false) {
  if (value === null) return "Unknown";
  const label = pct(value);
  if (belowFloor && label === pct(policy.minimum_candidate_quality_rate))
    return `<${label}`;
  if (value < 1 && label === "100.0%") return ">99.9%";
  if (value > 0 && label === "0.0%") return "<0.1%";
  return label;
}

function change(
  baseline: QualityRow,
  candidate: QualityRow,
  overLimit: boolean,
) {
  if (baseline.quality_rate === null || candidate.quality_rate === null)
    return "Unknown";
  const delta = (candidate.quality_rate - baseline.quality_rate) * 100;
  const sign = delta > 0 ? "+" : delta < 0 ? "−" : "";
  const amount = Math.abs(delta).toFixed(1);
  if (overLimit && amount === policy.maximum_subgroup_decline_pp.toFixed(1))
    return `Drop >${amount} pp`;
  if (sign && amount === "0.0")
    return delta > 0 ? "Up <0.1 pp" : "Down <0.1 pp";
  return `${sign}${amount} pp`;
}

function minutes(value: number | null) {
  return value !== null && value > 0 && value < 0.01 ? "<0.01" : num(value, 2);
}

function Comparison({
  study,
  group,
}: {
  study: PilotStudy;
  group: keyof typeof groups;
}) {
  const row = (variant: keyof typeof variants) =>
    group === "overall"
      ? study.quality.totals[variant]
      : study.quality.rows.find(
          (q) => q.variant === variant && q.slice === group,
        );
  const baseline = row("baseline");
  const candidate = row("candidate");
  if (!baseline || !candidate) return null;

  const gate = (name: string) =>
    study.checks.gates.find((g) => g.id === `${name}:${group}`)?.status;
  const quality = gate("quality"),
    decline = gate("decline");
  const issues: string[] = [];
  if (group !== "overall") {
    if (quality === "fail") issues.push("Below quality floor");
    if (decline === "fail") issues.push("Decline exceeds limit");
    if (decline === "unknown") issues.push("Change unknown");
    if (gate("coverage") !== "pass") issues.push("Incomplete coverage");
  }
  const failure = quality === "fail" || decline === "fail";
  const pair = [
    [variants.baseline, baseline],
    [variants.candidate, candidate],
  ] as const;
  return (
    <tr
      className={
        failure
          ? "journey-quality-failure"
          : issues.length
            ? "journey-coverage-gap"
            : ""
      }
    >
      <th scope="row">
        <strong>{groups[group]}</strong>
        {group !== "overall" && (
          <span className="journey-count">
            {issues.join(" · ") || "Group criteria met"}
          </span>
        )}
      </th>
      {pair.map(([label, entry]) => (
        <td key={label}>
          <span className="journey-mobile-label">{label}</span>
          <strong className="journey-quality-number">
            {rate(
              entry.quality_rate,
              entry === candidate && quality === "fail",
            )}
          </strong>
          <span className="journey-count">
            {entry.observed
              ? `${num(entry.successful)} of ${num(entry.observed)} successful`
              : "No observed outcomes"}
          </span>
        </td>
      ))}
      <td className="journey-change">
        <span className="journey-mobile-label">Change</span>
        {change(baseline, candidate, decline === "fail")}
      </td>
      <td className="journey-coverage">
        <span className="journey-mobile-label journey-coverage-label">
          Outcome coverage
        </span>
        {pair.map(([label, entry]) => (
          <div key={label}>
            <span>{label}</span>
            <strong>{rate(entry.coverage_rate)}</strong>
            <small>
              {num(entry.observed)} of {num(entry.eligible)} observed ·{" "}
              {num(entry.unresolved)} unresolved
            </small>
          </div>
        ))}
      </td>
    </tr>
  );
}

export function PilotEvidence({ study }: { study: PilotStudy }) {
  const { initiative, csv, work } = study;
  return (
    <div className={styles.evidence}>
      <h2>Observed quality and coverage</h2>
      <p>
        <strong>How you define success</strong> · {initiative.success}
      </p>
      <table className="journey-quality-table">
        <caption className="sr-only">
          Success among observed cases and coverage among eligible cases
        </caption>
        <thead>
          <tr>
            <th scope="col">Case group</th>
            <th scope="col">Baseline</th>
            <th scope="col">Candidate</th>
            <th scope="col">Change</th>
            <th scope="col">Outcome coverage</th>
          </tr>
        </thead>
        <tbody>
          {(["overall", "routine", "complex"] as const).map((group) => (
            <Comparison key={group} group={group} study={study} />
          ))}
        </tbody>
      </table>
      <p className="journey-caption">
        Quality uses observed cases only. Coverage uses all eligible cases.
        Changes are in percentage points (pp). Checks use unrounded values.
      </p>
      <details className={styles.source}>
        <summary>Inspect CSV rows</summary>
        <dl>
          <div>
            <dt>Line 1 · Column names</dt>
            <dd>
              <code>{csv.header}</code>
            </dd>
          </div>
          {csv.rows.map(({ line, metric, raw }) => (
            <div key={line}>
              <dt>
                Line {line} · {variants[metric.variant]} ·{" "}
                {groups[metric.slice]}
              </dt>
              <dd>
                <code>{raw}</code>
              </dd>
            </div>
          ))}
        </dl>
      </details>
      <h3>Illustrative criteria</h3>
      <p>
        Each group needs {pct(policy.minimum_observed_coverage_rate)} coverage
        in both versions and at least{" "}
        {pct(policy.minimum_candidate_quality_rate)} candidate quality. Quality
        can drop by at most {policy.maximum_subgroup_decline_pp} pp. The
        comparison also requires similar case mixes and complete staff time.
      </p>
      <p>
        {initiative.comparable === true
          ? "You marked the case mix as comparable. The counts alone cannot confirm this."
          : initiative.comparable === false
            ? "You marked the case mix as different. A change in who was included could affect the results."
            : "Case mix is unknown. Check whether the baseline and candidate used comparable cases."}
      </p>
      <section className="journey-work">
        <div>
          <h2>Reported staff time</h2>
          <p>
            Totals include handling, review, correction and fallback across
            eligible cases. A blank leaves the total unknown. A recorded zero
            counts as zero.
          </p>
        </div>
        <div className="journey-work-values">
          {(["baseline", "candidate"] as const).map((variant) => {
            const total = work.totals[variant];
            if (!total) return null;
            return (
              <div key={variant}>
                <span>{variants[variant]}</span>
                {total.total_minutes === null ? (
                  <>
                    <strong>Unknown</strong>
                    <p className="journey-missing">
                      Missing{" "}
                      {total.missing_components
                        .map((item) => item.replace(".", " "))
                        .join(", ")}{" "}
                      minutes.
                    </p>
                  </>
                ) : (
                  <>
                    <strong>
                      {minutes(total.minutes_per_eligible_case)}{" "}
                      <small>min / eligible case</small>
                    </strong>
                    <span>
                      {minutes(total.total_minutes)} minutes across{" "}
                      {num(total.eligible)} cases
                    </span>
                  </>
                )}
              </div>
            );
          })}
        </div>
        <p className="journey-caption">
          These observations cannot establish what caused a difference. Enter
          your own time assumption in Value scenario.
        </p>
      </section>
    </div>
  );
}
