import { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import {
  actionLabels,
  sameScenario,
  initialScenario,
  parseScenario,
  scenarioLabels,
  type Decision,
  type ScenarioFields,
} from "@/lib/domain/decision";
import { computeEconomics } from "@/lib/domain";
import { guideStudy } from "@/lib/domain/guide-study";
import {
  readiness,
  sensitivity,
  type InsightStudy,
} from "@/lib/domain/pilot-insights";
import {
  activeFields,
  blankValue,
  models,
  valueKeys,
  valueRecord,
  type ValueDraft,
} from "@/lib/domain/business-value";
import { checkMonth, projection, type Book } from "@/lib/domain/pilot-outcomes";
import {
  assessment,
  change,
  count,
  points,
  rate,
} from "@/lib/domain/adaptive-review";
import { pilotAssessment } from "@/lib/domain/pilot-review";
import type { PilotResult } from "@/lib/domain/pilot-analysis";
import { money } from "../review/review-format";
import s from "./executive-report.module.css";

type Props = {
  study: InsightStudy;
  fields: ScenarioFields;
  value?: ValueDraft;
  decision: Decision;
  date: string;
  book?: Book;
  analysis?: PilotResult | null;
  close: () => void;
};
export function ExecutiveReport({
  study,
  fields,
  value = blankValue,
  decision,
  date,
  book,
  analysis,
  close,
}: Props) {
  const modal = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const d = modal.current!;
    d.showModal();
    return () => d.close();
  }, []);
  const summary = guideStudy(study);
  const plan = book && projection(book.basis);
  const { initiative, overall, primary } = summary;
  const model = valueRecord(value);
  const inputs = activeFields(value);
  const items = model
    ? valueKeys.map((k) => [model.labels[k], inputs[k]])
    : Object.entries(scenarioLabels).map(([k, label]) => [
        label,
        fields[k as keyof ScenarioFields],
      ]);
  const net = model
    ? model.results.value_less_incremental_cost
    : computeEconomics(parseScenario(fields)).value_less_incremental_cost;
  const origin =
    "packet" in study
      ? study.packet.packet_id + " · " + study.packet.packet_version
      : "data" in study
        ? "Mapped CSV · " + count(study.data.rows.length) + " source rows"
        : "Template CSV · 4 totals";
  const findings =
    "packet" in study
      ? study.review.action_rationale
      : "data" in study
        ? assessment(study)
        : pilotAssessment(study);
  const reviewer =
    "packet" in study
      ? study.liveRun
        ? "Live example review"
        : "Authored example"
      : "Rules-based assessment";
  const rows = [overall, ...primary.groups];
  const digest = "packet" in study ? study.contentDigest : study.input_sha256;
  const report = (
    <article className={s.page}>
      <div className={s.mast}>
        <strong>AI Investment Lab</strong>
        <span>Investment decision · {date.slice(0, 10)} UTC</span>
      </div>
      <p className={s.origin}>
        {"packet" in study ? "Synthetic example" : "Private pilot"} · {origin}
      </p>
      <h1>{initiative.title}</h1>
      <h2>Decision requested</h2>
      <p>{initiative.proposal}</p>
      <section className={s.callout}>
        <h2>Reviewer decision</h2>
        <h3>{decision.action && actionLabels[decision.action]}</h3>
        <p>{decision.rationale}</p>
      </section>
      <div className={s.metrics}>
        <div>
          <h2>Modeled monthly net</h2>
          <b>{money(net, "Unknown")}</b>
        </div>
        <div>
          <h2>Evidence checks</h2>
          <b>
            {study.checks.status === "pass"
              ? "Criteria met"
              : "Further review needed"}
          </b>
        </div>
      </div>
      <h2>{reviewer}</h2>
      <p>{findings}</p>
      {"packet" in study &&
        !sameScenario(fields, initialScenario(study.packet.economics)) && (
          <p>
            The assessment used the original example assumptions. The modeled
            value reflects the reviewer’s edits.
          </p>
        )}
      {"packet" in study && study.liveRun && (
        <p>
          Model · {study.review.provenance.model_id} · Run{" "}
          {study.liveRun.run_id}
        </p>
      )}
      <h2>Reconsider when</h2>
      <p>{decision.condition}</p>
      <p>
        <strong>Next review</strong> · {decision.owner} · {decision.reviewDate}
      </p>
      <p className={s.note}>
        Estimates depend on the stated assumptions. This record documents a
        human decision and grants no spending or deployment approval.
      </p>
      <section className={s.next}>
        <h2>Evidence and sources</h2>
        <p>
          <strong>Success means</strong> · {initiative.success}
        </p>
        <p>
          Success among observed outcomes · observed / eligible counts in
          parentheses. Changes use percentage points.
        </p>
        <table>
          <thead>
            <tr>
              <th>Group</th>
              <th>Baseline</th>
              <th>Pilot</th>
              <th>Change</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((g, i) => (
              <tr key={g.id}>
                <th>{i ? "G" + i + " · " + g.label : "Overall"}</th>
                {[g.baseline, g.candidate].map((m, k) => (
                  <td key={k}>
                    {m ? (
                      <>
                        {rate(m.quality_rate)}
                        <small>
                          ({count(m.observed)} / {count(m.eligible)})
                        </small>
                      </>
                    ) : (
                      "No cases"
                    )}
                  </td>
                ))}
                <td>{points(change(g))}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {"packet" in study ? (
          <p>
            Source references ·{" "}
            {study.packet.metrics
              .map(
                (m) =>
                  m.slice +
                  " " +
                  m.variant +
                  " " +
                  m.source_refs
                    .map((r) => r.source_id + "/" + r.span_id)
                    .join(", "),
              )
              .join(" · ")}
          </p>
        ) : "data" in study ? (
          <p>
            {study.mapping.baseline} → {study.mapping.candidate} · Grouped by{" "}
            {study.data.columns[primary.column]?.name ?? "all cases"}. Match the
            CSV fingerprint and inspect the group rows in Evidence.
            <br />
            File SHA-256 · {study.data.sha256}
          </p>
        ) : (
          <p>
            Source lines ·{" "}
            {study.csv.rows
              .map(
                (r) => r.line + " " + r.metric.variant + " " + r.metric.slice,
              )
              .join(" · ")}
          </p>
        )}
        <h2>Data readiness</h2>
        {readiness(study).map((r, i) => (
          <p key={i}>
            <strong>{r.label}</strong> · {r.detail}
          </p>
        ))}
      </section>
      <section className={s.next}>
        <h2>Value scenario · USD per month</h2>
        <h3>{model ? models[model.model].label : "Staff time and capacity"}</h3>
        <table>
          <tbody>
            {items.map(([k, v]) => (
              <tr key={k}>
                <th>{k}</th>
                <td>{v.trim() || "Unknown"}</td>
              </tr>
            ))}
            <tr>
              <th>Value after cost</th>
              <td>{money(net, "Unknown")}</td>
            </tr>
          </tbody>
        </table>
        <h2>What would change the decision?</h2>
        {sensitivity(study, fields, value).map((r, i) => (
          <p key={i}>
            <strong>{r.label}</strong> · {r.detail}
          </p>
        ))}
        {book && book.months.length > 0 && (
          <>
            <h2>Reported outcomes</h2>
            <p>
              Reviewer-entered amounts, independently unverified. Comparison
              uses the same monthly projection.
            </p>
            <table>
              <thead>
                <tr>
                  <th>Month / source</th>
                  <th>Benefit</th>
                  <th>Cost</th>
                  <th>Net / gap to plan</th>
                </tr>
              </thead>
              <tbody>
                {book.months.map((r) => {
                  const a = checkMonth(r);
                  return (
                    <tr key={r.month}>
                      <th>
                        {r.month}
                        <small>{r.source}</small>
                      </th>
                      <td>{money(a.benefit / 100)}</td>
                      <td>{money(a.cost / 100)}</td>
                      <td>
                        {money(a.net / 100)}
                        {plan && (
                          <small>
                            {money((a.net - plan.net) / 100)} vs. plan
                          </small>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </>
        )}
        {analysis && (
          <>
            <h2>Optional AI analysis · {analysis.model}</h2>
            <p>{analysis.analysis}</p>
            <p>Check · {analysis.next_check}</p>
            <p>Cited counts · {analysis.citations.join(", ")}</p>
          </>
        )}
        {(("packet" in study && study.liveRun) || analysis) && (
          <p>
            Review cited evidence independently. A resolved reference alone
            cannot establish support.
          </p>
        )}
        <footer>
          {"packet" in study ? "Review" : "Input"} fingerprint · {digest}
        </footer>
      </section>
    </article>
  );
  // Chromium clips long native dialogs when printing. A print-only copy
  // outside the modal flows across physical pages without exposing the app.
  return createPortal(
    <>
      <dialog
        ref={modal}
        className={s.preview}
        aria-label="Executive report"
        onCancel={close}
      >
        <div className={s.actions}>
          <p>
            Check the report, then choose Save as PDF in your browser’s print
            dialog. Turn off browser headers and footers.
          </p>
          <button type="button" onClick={close}>
            Close report
          </button>
          <button type="button" onClick={() => window.print()}>
            Print or save PDF
          </button>
        </div>
        {report}
      </dialog>
      <div className={s.print}>{report}</div>
    </>,
    document.body,
  );
}
