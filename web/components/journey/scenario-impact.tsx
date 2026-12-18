import { computeEconomics } from "@/lib/domain";
import {
  initialScenario,
  parseScenario,
  sameScenario,
  type ScenarioFields,
} from "@/lib/domain/decision";
import type { ReviewWorkspace } from "@/lib/domain/workspace";
import { displayedDollars, money, pct } from "../review/review-format";
import styles from "./scenario-impact.module.css";

const rate = new Intl.NumberFormat("en-US", {
  style: "percent",
  maximumSignificantDigits: 6,
});
const signed = (value: number) => (value > 0 ? "+" : "") + money(value);

function unchangedEvidence({ checks, quality, work, policy }: ReviewWorkspace) {
  if (checks.status === "pass")
    return "The demo criteria still hold for the proposed supervised pilot in this team only.";
  const unresolved = quality.totals.candidate?.unresolved;
  if (unresolved && work.totals.candidate?.total_minutes == null)
    return `${unresolved} candidate outcomes remain unresolved and staff time is incomplete. Expansion remains blocked.`;
  if (
    checks.gates.some((g) => g.id === "quality:complex" && g.status === "fail")
  )
    return `Complex-case quality remains below the ${rate.format(policy.minimumQuality)} minimum. Expansion remains blocked.`;
  return "The evidence still falls short of the demo criteria for expansion.";
}

export function ScenarioImpact({
  data,
  fields,
  liveNotice,
}: {
  data: ReviewWorkspace;
  fields: ScenarioFields;
  liveNotice?: string;
}) {
  const original = initialScenario(data.packet.economics);
  if (sameScenario(original, fields)) return null;
  const before = parseScenario(original);
  const after = parseScenario(fields);
  const prior = displayedDollars(
    computeEconomics(before).value_less_incremental_cost,
  );
  const current = computeEconomics(after);
  const net = displayedDollars(current.value_less_incremental_cost);
  const source = liveNotice
    ? "The original case"
    : data.liveRun
      ? "The live AI review"
      : "The authored assessment";
  const explanation =
    net == null
      ? "The current monthly value is unavailable."
      : net < 0
        ? current.break_even_status === "unattainable"
          ? "Even 100% realization falls short of recurring cost."
          : "Modeled capacity value falls short of recurring cost."
        : net === 0
          ? "Modeled capacity value just covers recurring cost."
          : "Modeled capacity value exceeds recurring cost.";

  return (
    <div
      className={styles.impact}
      role="group"
      aria-label="Impact of your edits"
    >
      <p>
        <strong>{explanation}</strong>{" "}
        {net == null ? (
          current.status === "invalid" ? (
            "Correct the invalid inputs to compare scenarios."
          ) : (
            "Fill in the missing assumptions to compare scenarios."
          )
        ) : (
          <>
            {before.realization_rate != null &&
              after.realization_rate != null &&
              before.realization_rate !== after.realization_rate &&
              `${source} used ${rate.format(before.realization_rate)} realization. You now assume ${rate.format(after.realization_rate)}. `}
            {prior == null
              ? `Modeled monthly net value is ${signed(net)}.`
              : prior === net
                ? `Modeled monthly net value stays at ${signed(net)}.`
                : `Modeled monthly net value moves from ${signed(prior)} to ${signed(net)}.`}{" "}
            {net < 0 &&
              current.break_even_status === "available" &&
              pct(current.break_even_realization_rate) !==
                pct(after.realization_rate) &&
              `Can the team use about ${pct(current.break_even_realization_rate)} of released time to break even? `}
            Cash savings remain unproven.
          </>
        )}
      </p>
      <p>
        <strong>What still holds</strong> {unchangedEvidence(data)}
      </p>
    </div>
  );
}
