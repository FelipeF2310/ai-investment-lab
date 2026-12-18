import type { QualityRow, SourceRef } from "@/lib/domain";
import type { ReviewWorkspace } from "@/lib/domain/workspace";
import { actionLabels, type Action } from "@/lib/domain/decision";
import { StatusLabel, SourceLinks } from "./primitives";
import { num, pct } from "./review-format";
function QualityCell({ row }: { row: QualityRow | null | undefined }) {
  return (
    <>
      <strong className="number">{pct(row?.quality_rate)}</strong>
      <span className="detail">
        {row
          ? `${num(row.successful)} / ${num(row.observed)} observed`
          : "No comparison row"}
      </span>
      <span className="detail">
        {row
          ? `${num(row.observed)} / ${num(row.eligible)} eligible · ${pct(row.coverage_rate)} coverage`
          : "Coverage unavailable"}
      </span>
      <span className="detail">
        {row
          ? `${num(row.unresolved)} unresolved`
          : "Unresolved count unavailable"}
      </span>
    </>
  );
}

export function LegacyEvidence({
  data,
  isLive,
  reviewAvailable,
  onSource,
}: {
  data: ReviewWorkspace;
  isLive: boolean;
  reviewAvailable: boolean;
  onSource: (ref: SourceRef) => void;
}) {
  const { packet, review, work, quality, checks, policy } = data;
  const criteriaMet = checks.status === "pass";
  function source(ref: SourceRef, label = "View source") {
    return (
      <button
        type="button"
        className="source-link"
        key={`${ref.source_id}-${ref.span_id}`}
        onClick={() => onSource(ref)}
      >
        {label}
      </button>
    );
  }
  function sources(refs: SourceRef[]) {
    return <SourceLinks references={refs} onInspect={onSource} />;
  }
  return (
    <div className="review-layout">
      <div className="main-col">
        <section className="section">
          <h3>The proposal claim</h3>
          <blockquote>{packet.claims[0].text}</blockquote>
          {source(packet.claims[0].source_ref, "View proposal source")}
        </section>
        <section className="section">
          <h3>Quality by case group</h3>
          <p className="muted">
            Baseline is the current process; candidate is the proposed change.
          </p>
          <div
            className="table-wrap"
            role="region"
            aria-label="Quality comparison table"
            tabIndex={0}
          >
            <table>
              <caption className="sr-only">
                Quality, observed outcomes, eligible cases and unresolved counts
              </caption>
              <thead>
                <tr>
                  <th scope="col">Case group</th>
                  <th scope="col">Baseline</th>
                  <th scope="col">Candidate</th>
                  <th scope="col">Change</th>
                  <th scope="col">Evidence</th>
                </tr>
              </thead>
              <tbody>
                {["routine", "complex", "overall"].map((slice) => {
                  const baseline =
                    slice === "overall"
                      ? quality.totals.baseline
                      : quality.rows.find(
                          (row) =>
                            row.variant === "baseline" && row.slice === slice,
                        );
                  const candidate =
                    slice === "overall"
                      ? quality.totals.candidate
                      : quality.rows.find(
                          (row) =>
                            row.variant === "candidate" && row.slice === slice,
                        );
                  const delta =
                    baseline?.quality_rate != null &&
                    candidate?.quality_rate != null
                      ? (candidate.quality_rate - baseline.quality_rate) * 100
                      : null;
                  const unmet = checks.gates.some(
                    (gate) =>
                      gate.id.endsWith(`:${slice}`) && gate.status !== "pass",
                  );
                  const observedFailure = checks.gates.some(
                    (gate) =>
                      (gate.id === `quality:${slice}` ||
                        gate.id === `decline:${slice}`) &&
                      gate.status === "fail",
                  );
                  return (
                    <tr
                      key={slice}
                      className={
                        observedFailure
                          ? "risk-row"
                          : slice === "overall"
                            ? "total-row"
                            : ""
                      }
                    >
                      <th scope="row" className="capitalize">
                        {slice}
                        {unmet && (
                          <span
                            className={`detail ${observedFailure ? "risk" : ""}`}
                          >
                            Criteria unmet
                          </span>
                        )}
                      </th>
                      <td>
                        <QualityCell row={baseline} />
                      </td>
                      <td>
                        <QualityCell row={candidate} />
                      </td>
                      <td className={delta !== null && delta < 0 ? "risk" : ""}>
                        {delta === null
                          ? "Not available"
                          : `${delta > 0 ? "+" : ""}${delta.toFixed(1)} pp`}
                      </td>
                      <td>
                        {sources(
                          packet.metrics
                            .filter(
                              (metric) =>
                                slice === "overall" || metric.slice === slice,
                            )
                            .flatMap((metric) => metric.source_refs),
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="fine">
            Quality = successful / observed. Coverage = observed / eligible.
            These synthetic observations do not establish statistical
            significance or causal improvement.
          </p>
        </section>
        <section className="section">
          <h3>Demo criteria · independent code checks</h3>
          <p>
            Each candidate group must reach {pct(policy.minimumQuality)},
            decline by no more than {policy.maximumDecline} percentage points,
            and have complete outcome coverage.
          </p>
          <ul className="gates">
            {checks.gates.map((gate) => (
              <li key={gate.id}>
                <StatusLabel
                  tone={
                    gate.status === "fail"
                      ? "danger"
                      : gate.status === "pass"
                        ? "success"
                        : "neutral"
                  }
                >
                  {gate.status}
                </StatusLabel>
                <span>
                  <strong>
                    {gate.id.replaceAll(":", " · ").replaceAll("_", " ")}
                  </strong>
                  <span className="detail">{gate.message}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="fine">{checks.interpretation}</p>
          <details className="validation-scope">
            <summary>What these checks establish</summary>
            <dl>
              <dt>Schema validity</dt>
              <dd>
                {reviewAvailable
                  ? "Packet and review match the declared JSON schemas."
                  : "The packet matches its declared schema. No live review has passed checks yet."}
              </dd>
              <dt>Source references</dt>
              <dd>
                {reviewAvailable
                  ? "Cited spans resolve in this packet."
                  : "Packet sources remain inspectable; live review references have not passed checks."}
              </dd>
              <dt>Policy compliance</dt>
              <dd>
                {criteriaMet
                  ? "The requested scope meets the demonstration criteria. This is not operational approval."
                  : "Expansion is unavailable because demonstration criteria are unmet or unknown."}
              </dd>
              <dt>Semantic support</dt>
              <dd>
                {isLive
                  ? "Not independently evaluated. A model response and resolved citations do not establish semantic support."
                  : "Not independently evaluated. Findings are authored examples."}
              </dd>
              <dt>Human approval</dt>
              <dd>
                Not granted by these checks. You record your own judgment in the
                final stage.
              </dd>
            </dl>
          </details>
        </section>
        <section className="section">
          <h3>Total human work</h3>
          <div className="work-summary">
            {(["baseline", "candidate"] as const).map((variant) => (
              <div key={variant}>
                <span className="eyebrow">{variant}</span>
                <strong>
                  {work.totals[variant]?.total_minutes == null
                    ? "Not available"
                    : `${num(work.totals[variant].total_minutes)} min`}
                </strong>
                <span>
                  {work.totals[variant]?.minutes_per_eligible_case == null
                    ? "Total minutes per eligible case unknown"
                    : `${num(work.totals[variant].minutes_per_eligible_case, 1)} min / eligible case`}
                </span>
                <span className="detail">
                  {num(work.totals[variant]?.eligible)} eligible cases
                </span>
                {!!work.totals[variant]?.missing_components.length && (
                  <span className="detail">
                    Missing components:{" "}
                    {work.totals[variant].missing_components
                      .map((component) => component.replaceAll(".", " "))
                      .join(", ")}
                    .
                  </span>
                )}
              </div>
            ))}
          </div>
          <p>
            A complete total requires handling, review, correction and fallback
            for every eligible case. Missing components remain unknown, not
            zero.
          </p>
          <details>
            <summary>Inspect human-work components</summary>
            <div
              className="table-wrap"
              role="region"
              aria-label="Human work components"
              tabIndex={0}
            >
              <table>
                <thead>
                  <tr>
                    <th scope="col">Group</th>
                    {[
                      "Handling",
                      "Review",
                      "Correction",
                      "Fallback",
                      "Total minutes",
                    ].map((label) => (
                      <th scope="col" key={label}>
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {packet.metrics.map((metric) => (
                    <tr key={metric.id}>
                      <th scope="row">
                        {metric.variant} · {metric.slice}
                      </th>
                      {(
                        [
                          "handling",
                          "review",
                          "correction",
                          "fallback",
                        ] as const
                      ).map((component) => (
                        <td key={component}>
                          {num(metric.human_minutes?.[component])}
                        </td>
                      ))}
                      <td>
                        {num(
                          work.rows.find(
                            (row) =>
                              row.variant === metric.variant &&
                              row.slice === metric.slice,
                          )?.total_minutes,
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {sources(packet.metrics.flatMap((metric) => metric.source_refs))}
          </details>
          <p className="fine">{work.interpretation}</p>
        </section>
        {reviewAvailable && (
          <section className="section">
            <h3>{isLive ? "Live model findings" : "Authored findings"}</h3>
            {review.findings.map((finding) => (
              <details key={finding.id} className="finding">
                <summary>
                  {
                    packet.claims.find((claim) => claim.id === finding.claim_id)
                      ?.kind
                  }{" "}
                  <span
                    className={`pill ${finding.status === "contradicted" ? "danger" : finding.status === "supported" ? "success" : ""}`}
                  >
                    {finding.status}
                  </span>
                </summary>
                <p>{finding.explanation}</p>
                {sources([...finding.contradicts, ...finding.supports])}
                {finding.missing_evidence.length > 0 && (
                  <>
                    <strong>Missing evidence</strong>
                    <ul>
                      {finding.missing_evidence.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </>
                )}
              </details>
            ))}
          </section>
        )}
        <details>
          <summary>Comparison context and limits</summary>
          <p>{packet.comparison.assignment_method}</p>
          <p>{packet.workflow.population}</p>
          <ul>
            {packet.comparison.limitations.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <p>Excluded: {packet.workflow.exclusions.join("; ")}.</p>
        </details>
      </div>
      <aside>
        {reviewAvailable ? (
          <>
            <p className="eyebrow">
              {isLive ? "Live model recommendation" : "Authored recommendation"}
            </p>
            <h3>{actionLabels[review.proposed_action as Action]}</h3>
            <p>{review.action_rationale}</p>
            <hr />
            <h3>What evidence comes next?</h3>
            <dl>
              <dt>Uncertainty</dt>
              <dd>{review.next_evidence.uncertainty}</dd>
              <dt>Evidence needed</dt>
              <dd>{review.next_evidence.evidence_needed}</dd>
              <dt>What would change the action</dt>
              <dd>{review.next_evidence.decision_change_condition}</dd>
              <dt>Owner role</dt>
              <dd>{review.next_evidence.owner_role}</dd>
            </dl>
            <p className="notice">
              {criteriaMet
                ? "Demo criteria permit consideration of the requested scope. Set monitoring conditions; this is not operational approval."
                : "Demonstration criteria are unmet or unknown. A positive capacity scenario cannot justify expansion."}
            </p>
            <p className="fine">
              {isLive
                ? "Model output, not human approval. Citation resolution does not establish semantic support."
                : "Authored example, not an AI response. Citation resolution does not establish semantic support."}
            </p>
          </>
        ) : (
          <p className="notice">
            No accepted live recommendation. Request or retry a live review, or
            explicitly return to the authored example. No example has been
            substituted.
          </p>
        )}
      </aside>
    </div>
  );
}
