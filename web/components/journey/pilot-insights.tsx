import type { ValueDraft } from "@/lib/domain/business-value";
import type { ScenarioFields } from "@/lib/domain/decision";
import {
  readiness,
  sensitivity,
  type InsightStudy,
} from "@/lib/domain/pilot-insights";
import styles from "./pilot-insights.module.css";

function Insights({
  title,
  rows,
}: {
  title: string;
  rows: ReturnType<typeof readiness>;
}) {
  return (
    <details className={styles.insights}>
      <summary>{title}</summary>
      <dl>
        {rows.map(({ label, detail }, i) => (
          <div key={i}>
            <dt>{label}</dt>
            <dd>{detail}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

export function Readiness({ study }: { study: InsightStudy }) {
  return <Insights title="Data readiness" rows={readiness(study)} />;
}

export function Sensitivity({
  study,
  fields,
  valueDraft,
}: {
  study: InsightStudy;
  fields: ScenarioFields;
  valueDraft?: ValueDraft;
}) {
  return (
    <Insights
      title="What would change the decision?"
      rows={sensitivity(study, fields, valueDraft)}
    />
  );
}
