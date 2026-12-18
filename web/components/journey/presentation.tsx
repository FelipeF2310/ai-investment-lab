"use client";

import {
  computeEconomics,
  type QualityRow,
  type SourceRef,
} from "@/lib/domain";
import {
  actionLabels,
  initialScenario,
  parseScenario,
  sameScenario,
  scenarioLabels,
  type Action,
  type Decision,
  type ScenarioFields,
} from "@/lib/domain/decision";
import type { ReviewWorkspace } from "@/lib/domain/workspace";
import {
  displayedDollars,
  money as formatMoney,
} from "../review/review-format";
import { ScenarioImpact } from "./scenario-impact";
import { JourneyIcon, ReviewSheets } from "./journey-graphics";
import { TestingNotes } from "./testing-notes";

const number = (value: number | null | undefined, digits = 0) =>
  value == null || !Number.isFinite(value)
    ? "Unknown"
    : value.toLocaleString("en-US", {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      });
const percent = (value: number | null | undefined) =>
  value == null ? "Unknown" : `${number(value * 100, 1)}%`;
const money = (value: number | null | undefined) =>
  formatMoney(value, "Unknown");

function assessment(data: ReviewWorkspace, liveNotice?: string) {
  if (liveNotice || data.liveRun)
    return {
      tone: "live" as const,
      title: liveNotice ?? actionLabels[data.review.proposed_action as Action],
      reason: liveNotice
        ? "You can keep editing. To save or export, finish the live review in Evidence or switch back to Authored example."
        : data.review.action_rationale,
      question: data.packet.decision.question,
      entry: liveNotice ? "Go to review controls" : "Inspect the live findings",
    };
  if (data.checks.status === "pass")
    return {
      tone: "supported" as const,
      title: "A supervised next step is supported.",
      reason:
        "Both groups meet the demonstration criteria. Keep the pilot in the same team, with staff review and monitoring.",
      question: "Should we continue a supervised AI pilot?",
      entry: "Review the supported pilot",
    };
  if (
    data.quality.totals.candidate?.coverage_rate !== 1 ||
    data.work.totals.candidate?.total_minutes == null
  )
    return {
      tone: "incomplete" as const,
      title: "Complete the evidence before expansion.",
      reason:
        "Observed quality looks promising. Unresolved outcomes and missing staff-work measurements limit what it supports.",
      question: "Is there enough evidence to take the next step?",
      entry: "Inspect the missing evidence",
    };
  return {
    tone: "regression" as const,
    title: "Revise before broad expansion.",
    reason:
      "Routine results are promising. Complex cases miss the demonstration quality conditions.",
    question: "Should we expand AI-assisted case summaries?",
    entry: "Review this proposal",
  };
}

export function JourneyNav({
  stage,
  onNavigate,
  overviewOnly = false,
}: {
  overviewOnly?: boolean;
  stage: number;
  onNavigate: (next: number) => void;
}) {
  return (
    <nav className="journey-nav" aria-label="Review views">
      {[
        ["Overview", "Purpose & proposal"],
        ["Evidence", "Claims & outcomes"],
        ["Value scenario", "Test the assumptions"],
        ["Decision brief", "Your next step"],
      ].map(([name, detail], index, steps) => (
        <button
          key={name}
          type="button"
          aria-label={name}
          disabled={overviewOnly && index > 0}
          aria-description={`Step ${index + 1} of ${steps.length}`}
          aria-current={stage === index - 1 ? "page" : undefined}
          onClick={() => onNavigate(index - 1)}
        >
          <span aria-hidden="true" className="journey-step-number">
            {index + 1}
          </span>
          <span>{name}</span>
          <small>{detail}</small>
        </button>
      ))}
    </nav>
  );
}

export function JourneyOverview({
  data,
  onNavigate,
  publicDemo = false,
  liveNotice,
}: {
  liveNotice?: string;
  publicDemo?: boolean;
  data: ReviewWorkspace;
  onNavigate: (
    next: number,
    target?:
      "#case-document-search" | "#review-mode-title" | "#ai-review-details",
  ) => void;
}) {
  const current = assessment(data, liveNotice);
  const visitorReviews = publicDemo && !!data.liveBinding;
  return (
    <div className="journey-overview">
      <header className="journey-opening">
        <ReviewSheets />
        <h1>From AI pilot results to a decision you can defend.</h1>
        <p className="journey-lead">
          Check the pilot results, test costs and write your decision brief.
        </p>
        <div className="journey-shortcuts">
          <button
            className="primary"
            onClick={() =>
              onNavigate(0, liveNotice ? "#review-mode-title" : undefined)
            }
          >
            {current.entry} <JourneyIcon name="next" />
          </button>
          {visitorReviews && (
            <>
              <button
                type="button"
                className="source-link"
                onClick={() => onNavigate(0, "#case-document-search")}
              >
                Search this case
              </button>
              {!liveNotice && (
                <button
                  type="button"
                  className="source-link"
                  onClick={() =>
                    onNavigate(
                      0,
                      data.liveRun
                        ? "#ai-review-details"
                        : "#review-mode-title",
                    )
                  }
                >
                  {data.liveRun
                    ? "Inspect AI review details"
                    : "Explore live AI review"}
                </button>
              )}
            </>
          )}
        </div>
        {publicDemo && <TestingNotes visitorReviews={visitorReviews} />}
      </header>
      <article className="journey-proposal" aria-labelledby="proposal-title">
        <div className="journey-proposal-context">
          <h2 id="proposal-title">{current.question}</h2>
          <p>
            The baseline is the team’s current process, which may already use
            AI. The candidate is the new workflow. Staff review every summary in
            both.
          </p>
          <dl>
            <dt>Decision requested</dt>
            <dd>{data.packet.decision.proposed_scope}</dd>
          </dl>
          <p className="journey-subject">
            <JourneyIcon name="file" /> Staff-reviewed administrative case
            summaries
          </p>
          <p className="journey-review-owner">
            <strong>Review owner</strong> {data.packet.decision.owner_role}
          </p>
        </div>
        <div className={`journey-proposal-assessment tone-${current.tone}`}>
          <p className="assessment-label">
            <JourneyIcon name={current.tone} />
            Current assessment
          </p>
          <h3>{current.title}</h3>
          <p>{current.reason}</p>
          <p className="journey-meta">
            {liveNotice
              ? "Live review mode"
              : data.liveRun
                ? `Live AI review · ${data.review.provenance.model_id}`
                : "Prewritten assessment"}{" "}
            · You own the final decision.
          </p>
        </div>
      </article>
      <section className="journey-path" aria-labelledby="journey-path-title">
        <div className="journey-section-heading">
          <h2 id="journey-path-title">
            One review, from evidence to next action
          </h2>
          <p>Start with a proposal, pilot evidence and cost assumptions.</p>
        </div>
        <div className="journey-path-steps">
          {[
            [
              "Inspect the evidence",
              publicDemo
                ? "Search the example and compare the original source passages."
                : "Check the claims, outcomes and original sources.",
            ],
            [
              "Test the business assumptions",
              "Explore potential capacity value and its limits.",
            ],
            [
              "Prepare a decision brief",
              "Record your action, rationale and conditions for review.",
            ],
          ].map(([title, detail], index) => (
            <button key={title} onClick={() => onNavigate(index)}>
              <strong>
                <JourneyIcon
                  name={
                    index === 0 ? "search" : index === 1 ? "scenario" : "file"
                  }
                />
                {title}
                <JourneyIcon name="next" />
              </strong>
              <span>{detail}</span>
            </button>
          ))}
        </div>
      </section>
      {!publicDemo && (
        <details className="journey-method">
          <summary>Where AI fits in the review</summary>
          <p>
            AI’s role is to assess proposal claims and surface missing evidence.
            Calculations and declared criteria follow fixed rules; the reviewer
            chooses the next action. These public synthetic cases use prewritten
            assessments. No model is called in this design review.
          </p>
        </details>
      )}
      <p className="journey-overview-note">
        Saving an example draft keeps it in this browser. You can also download
        the saved record as JSON. Your decision does not authorize a rollout.
      </p>
    </div>
  );
}

export function JourneyAssessment({
  reviewLink,
  data,
  liveNotice,
}: {
  reviewLink?: boolean;
  data: ReviewWorkspace;
  liveNotice?: string;
}) {
  const current = assessment(data, liveNotice);
  return (
    <>
      <p className="journey-request">
        <strong>Decision requested</strong>
        <span>{data.packet.decision.proposed_scope}</span>
      </p>
      <section
        className={`journey-assessment tone-${current.tone}`}
        aria-label="Current assessment"
      >
        <div>
          <p className="assessment-label">
            <JourneyIcon name={current.tone} />
            Current assessment
          </p>
          <h2>{current.title}</h2>
          <p>{current.reason}</p>
        </div>
        <div className="journey-assessment-attribution">
          <strong>
            {liveNotice
              ? "Live review mode"
              : data.liveRun
                ? `Live AI review · ${data.review.provenance.model_id}`
                : "Authored example"}
          </strong>
          <span>Separate from your decision</span>
          {reviewLink && (
            <a href="#review-mode-title">
              {liveNotice || data.liveRun
                ? "Review controls"
                : "Try live AI review"}
            </a>
          )}
        </div>
      </section>
    </>
  );
}

function References({
  refs,
  onSource,
}: {
  refs: SourceRef[];
  onSource: (ref: SourceRef) => void;
}) {
  const distinct = refs.filter(
    (ref, index) =>
      refs.findIndex(
        (other) =>
          other.source_id === ref.source_id && other.span_id === ref.span_id,
      ) === index,
  );
  return (
    <div className="journey-references">
      {distinct.map((ref) => (
        <button
          key={`${ref.source_id}:${ref.span_id}`}
          className="source-link"
          onClick={() => onSource(ref)}
          aria-label={`View source ${ref.source_id} / ${ref.span_id}`}
        >
          {ref.source_id} / {ref.span_id}
        </button>
      ))}
    </div>
  );
}

function LiveReferences({
  finding,
  onSource,
}: {
  finding: ReviewWorkspace["review"]["findings"][number];
  onSource: (ref: SourceRef) => void;
}) {
  // One cited span can play both roles. Preserve both without counting it twice.
  const listed = (refs: SourceRef[], ref: SourceRef) =>
    refs.some(
      (other) =>
        other.source_id === ref.source_id && other.span_id === ref.span_id,
    );
  const shared = finding.supports.filter((ref) =>
    listed(finding.contradicts, ref),
  );
  const group = (refs: SourceRef[], label: string) =>
    refs.length > 0 && (
      <>
        <strong>{label}</strong>
        <References refs={refs} onSource={onSource} />
      </>
    );
  return (
    <>
      {group(
        finding.supports.filter((ref) => !listed(shared, ref)),
        "Cited as supporting evidence",
      )}
      {group(
        finding.contradicts.filter((ref) => !listed(shared, ref)),
        "Cited as contrary evidence",
      )}
      {group(
        shared,
        "Cited on both sides. Check which claim each passage addresses.",
      )}
    </>
  );
}

function qualityRow(
  data: ReviewWorkspace,
  slice: string,
  variant: "baseline" | "candidate",
) {
  return slice === "overall"
    ? data.quality.totals[variant]
    : data.quality.rows.find(
        (row) => row.variant === variant && row.slice === slice,
      );
}

function qualityComparison(data: ReviewWorkspace, slice: string) {
  const baseline = qualityRow(data, slice, "baseline");
  const candidate = qualityRow(data, slice, "candidate");
  const delta =
    baseline?.quality_rate != null && candidate?.quality_rate != null
      ? (candidate.quality_rate - baseline.quality_rate) * 100
      : null;
  return { baseline, candidate, delta };
}

function changeLabel(delta: number | null) {
  if (delta == null) return "Unknown";
  return `${delta > 0 ? "+" : ""}${number(delta, 1)} pp`;
}

export function EvidenceHighlights({ data }: { data: ReviewWorkspace }) {
  const complex = qualityComparison(data, "complex");
  const overall = data.quality.totals.candidate;
  const delta = complex.delta;
  const magnitude = delta == null ? null : number(Math.abs(delta), 1);
  const change =
    delta == null
      ? "cannot be compared"
      : delta === 0
        ? "held steady"
        : `${delta > 0 ? "rose" : "fell"} ${magnitude} percentage ${magnitude === "1.0" ? "point" : "points"}`;

  return (
    <section
      className="journey-highlights"
      aria-labelledby="evidence-highlights-title"
    >
      <h2 id="evidence-highlights-title" tabIndex={-1}>
        Observed quality in complex cases {change}
      </h2>
      <p>
        <strong>{number(overall?.unresolved)} unresolved</strong> across{" "}
        {number(overall?.eligible)} candidate cases
        {overall?.unresolved ? (
          <>, including {number(complex.candidate?.unresolved)} complex cases</>
        ) : null}
        . Only reviewed outcomes count toward observed quality.
      </p>
      <div className="journey-quality-charts">
        {["Complex", "Routine", "Overall"].map((name) => {
          const group = qualityComparison(data, name.toLowerCase());
          return (
            <figure key={name}>
              <figcaption>
                {name} <span>{changeLabel(group.delta)}</span>
              </figcaption>
              {(["baseline", "candidate"] as const).map((variant) => {
                const rate = group[variant]?.quality_rate;
                return (
                  <div className="journey-chart-line" key={variant}>
                    {variant === "baseline" ? "Baseline" : "Candidate"}
                    <span className="journey-chart-track" aria-hidden="true">
                      {rate != null && (
                        <span style={{ width: `${rate * 100}%` }} />
                      )}
                    </span>
                    <strong>{percent(rate)}</strong>
                  </div>
                );
              })}
            </figure>
          );
        })}
      </div>
      <p className="journey-caption">
        Accepted outcomes among reviewed cases, on a 0–100% scale. Changes are
        in percentage points (pp).
      </p>
    </section>
  );
}

function QualityValue({
  row,
  variant,
}: {
  row: QualityRow | null | undefined;
  variant: string;
}) {
  return (
    <>
      <span className="journey-mobile-label">{variant}</span>
      <strong className="journey-quality-number">
        {percent(row?.quality_rate)}
      </strong>
      <span className="journey-count">
        {number(row?.successful)} / {number(row?.observed)} accepted / observed
      </span>
    </>
  );
}

export function JourneyEvidence({
  data,
  onSource,
  documentSearch,
  reviewAvailable = true,
}: {
  reviewAvailable?: boolean;
  documentSearch?: boolean;
  data: ReviewWorkspace;
  onSource: (ref: SourceRef) => void;
}) {
  const missing = [
    ...new Set(
      data.review.findings.flatMap((finding) => finding.missing_evidence),
    ),
  ];
  return (
    <div className="journey-evidence">
      <section aria-labelledby="quality-title">
        <div className="journey-section-heading">
          <div>
            <h2 id="quality-title">What changes across the case groups</h2>
            <p>
              Accepted quality among observed outcomes ·{" "}
              {data.packet.comparison.period_start} to{" "}
              {data.packet.comparison.period_end}
            </p>
          </div>
          <span className="journey-meta">
            Baseline is the current approved process.
            {documentSearch && (
              <>
                <br />
                <a href="#case-document-search">Search case documents</a>
              </>
            )}
          </span>
        </div>
        <table className="journey-quality-table">
          <caption className="sr-only">
            Quality, accepted outcomes, change and outcome coverage by case
            group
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
            {["complex", "routine", "overall"].map((slice) => {
              const { baseline, candidate, delta } = qualityComparison(
                data,
                slice,
              );
              const gates = data.checks.gates.filter((gate) =>
                gate.id.endsWith(`:${slice}`),
              );
              const qualityFailure = gates.some(
                (gate) =>
                  (gate.id.startsWith("quality:") ||
                    gate.id.startsWith("decline:")) &&
                  gate.status === "fail",
              );
              const unmet = gates.some((gate) => gate.status !== "pass");
              return (
                <tr
                  key={slice}
                  className={
                    qualityFailure
                      ? "journey-quality-failure"
                      : unmet
                        ? "journey-coverage-gap"
                        : ""
                  }
                >
                  <th scope="row">
                    <strong>
                      {slice === "overall"
                        ? "Overall"
                        : slice === "complex"
                          ? "Complex"
                          : "Routine"}
                    </strong>
                    {slice !== "overall" && (
                      <span className="journey-count">
                        {qualityFailure
                          ? "Quality condition unmet"
                          : unmet
                            ? "Evidence incomplete"
                            : "Demonstration criteria met"}
                      </span>
                    )}
                    <References
                      refs={data.packet.metrics
                        .filter(
                          (metric) =>
                            slice === "overall" || metric.slice === slice,
                        )
                        .flatMap((metric) => metric.source_refs)}
                      onSource={onSource}
                    />
                  </th>
                  <td>
                    <QualityValue row={baseline} variant="Baseline" />
                  </td>
                  <td>
                    <QualityValue row={candidate} variant="Candidate" />
                  </td>
                  <td className="journey-change">
                    <span className="journey-mobile-label">Change</span>
                    {changeLabel(delta)}
                  </td>
                  <td className="journey-coverage">
                    <span className="journey-mobile-label journey-coverage-label">
                      Outcome coverage
                    </span>
                    <div>
                      <span>Baseline</span>
                      <strong>{percent(baseline?.coverage_rate)}</strong>
                      <small>
                        {number(baseline?.observed)} /{" "}
                        {number(baseline?.eligible)} observed / eligible ·{" "}
                        {number(baseline?.unresolved)} unresolved
                      </small>
                    </div>
                    <div>
                      <span>Candidate</span>
                      <strong>{percent(candidate?.coverage_rate)}</strong>
                      <small>
                        {number(candidate?.observed)} /{" "}
                        {number(candidate?.eligible)} observed / eligible ·{" "}
                        {number(candidate?.unresolved)} unresolved
                      </small>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="journey-caption">
          Quality = successful / observed. Coverage = observed / eligible. “pp”
          means percentage points. An observed quality rate does not describe
          unresolved outcomes.
        </p>
      </section>
      <section className="journey-work" aria-labelledby="work-title">
        <div>
          <h3 id="work-title">Total recorded staff work</h3>
          <p>
            Handling, review, correction and fallback, including failed work.
            Missing categories remain unknown.
          </p>
        </div>
        <div className="journey-work-values">
          {(["baseline", "candidate"] as const).map((variant) => {
            const work = data.work.totals[variant];
            return (
              <div key={variant}>
                <span>{variant === "baseline" ? "Baseline" : "Candidate"}</span>
                <strong>
                  {number(work?.minutes_per_eligible_case, 1)}{" "}
                  <small>min / eligible case</small>
                </strong>
                <span>
                  {number(work?.total_minutes)} total recorded minutes
                </span>
                {!!work?.missing_components.length && (
                  <p className="journey-missing">
                    Missing:{" "}
                    {work.missing_components
                      .map((component) => component.replaceAll(".", " "))
                      .join(", ")}
                    .
                  </p>
                )}
              </div>
            );
          })}
        </div>
        <References
          refs={data.packet.metrics.flatMap((metric) => metric.source_refs)}
          onSource={onSource}
        />
        <p className="journey-caption">
          Descriptive comparison. The separate released-time assumption in Value
          scenario is not derived from these observations.
        </p>
      </section>
      {reviewAvailable && (
        <div
          className={
            data.liveRun
              ? "journey-evidence-detail tone-live"
              : "journey-evidence-detail"
          }
        >
          <section
            className="journey-findings"
            aria-labelledby="findings-title"
          >
            <h3 id="findings-title" tabIndex={data.liveRun ? -1 : undefined}>
              Claims and supporting evidence
            </h3>
            {data.review.findings.map((finding) => {
              const claim = data.packet.claims.find(
                (item) => item.id === finding.claim_id,
              );
              return (
                <details key={finding.id}>
                  <summary>
                    <span>{claim?.kind.replaceAll("_", " ") ?? "Claim"}</span>
                    <span
                      className={`journey-finding-status status-${finding.status}`}
                    >
                      {finding.status.replaceAll("_", " ")}
                    </span>
                  </summary>
                  {claim && (
                    <>
                      <p className="eyebrow">Proposal claim</p>
                      <blockquote>{claim.text}</blockquote>
                      <References
                        refs={[claim.source_ref]}
                        onSource={onSource}
                      />
                    </>
                  )}
                  <p>
                    <strong>
                      {data.liveRun ? "Live AI finding." : "Authored finding."}
                    </strong>{" "}
                    {finding.explanation}
                  </p>
                  {data.liveRun ? (
                    <LiveReferences finding={finding} onSource={onSource} />
                  ) : (
                    <References
                      refs={[...finding.contradicts, ...finding.supports]}
                      onSource={onSource}
                    />
                  )}
                  {finding.missing_evidence.length > 0 && (
                    <div className="journey-missing">
                      <strong>Missing evidence</strong>
                      <ul>
                        {finding.missing_evidence.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </details>
              );
            })}
          </section>
          <section className="journey-next" aria-labelledby="next-title">
            <p className="eyebrow">Next evidence to gather</p>
            <h3 id="next-title">{data.review.next_evidence.evidence_needed}</h3>
            <p>
              <strong>Owner:</strong> {data.review.next_evidence.owner_role}
            </p>
            {missing.length > 0 && (
              <>
                <h4>Missing evidence</h4>
                <ul>
                  {missing.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </>
            )}
            {data.liveRun && data.review.unresolved_questions.length > 0 && (
              <>
                <h4>Unresolved questions</h4>
                <ul>
                  {data.review.unresolved_questions.map((question, index) => (
                    <li key={index}>{question}</li>
                  ))}
                </ul>
              </>
            )}
            <details>
              <summary>What would change this assessment?</summary>
              <p>{data.review.next_evidence.decision_change_condition}</p>
            </details>
          </section>
        </div>
      )}
      <details className="journey-checks">
        <summary>Demonstration criteria and their limits</summary>
        <p>
          Each required group needs at least{" "}
          {percent(data.policy.minimumQuality)} candidate quality, no decline
          beyond {data.policy.maximumDecline} percentage points, and complete
          observed coverage.
        </p>
        <ul className="journey-gates">
          {data.checks.gates.map((gate) => (
            <li key={gate.id}>
              <strong className={`journey-gate-${gate.status}`}>
                {gate.status}
              </strong>
              <span>{gate.message}</span>
              <References refs={gate.source_refs} onSource={onSource} />
            </li>
          ))}
        </ul>
        <p>{data.checks.interpretation}</p>
        <p>
          Schema validity checks structure. Source resolution checks that cited
          passages exist. Demonstration criteria check fixed conditions. None of
          these proves semantic support or human approval.{" "}
          {reviewAvailable &&
            (data.liveRun
              ? "The live assessment needs your review."
              : "The assessment shown here is authored.")}
        </p>
      </details>
      <details className="journey-checks">
        <summary>Definitions, scope and comparison limits</summary>
        <dl>
          <dt>Completion event</dt>
          <dd>{data.packet.workflow.completion_event}</dd>
          <dt>Population</dt>
          <dd>{data.packet.workflow.population}</dd>
          <dt>Excluded</dt>
          <dd>{data.packet.workflow.exclusions.join("; ")}</dd>
        </dl>
        <p>{data.packet.comparison.assignment_method}</p>
        <ul>
          {data.packet.comparison.limitations.map((limit) => (
            <li key={limit}>{limit}</li>
          ))}
        </ul>
        <References
          refs={data.packet.sources
            .filter((source) => source.id === "protocol")
            .flatMap((source) =>
              source.spans.map((span) => ({
                source_id: source.id,
                span_id: span.id,
              })),
            )}
          onSource={onSource}
        />
      </details>
      <p className="journey-caption">
        Synthetic, nonrandomized comparison. No causal estimate, confidence
        interval or production-readiness claim.
      </p>
    </div>
  );
}

function AssumptionRows({
  priorFields,
  fields,
}: {
  priorFields: ScenarioFields;
  fields: ScenarioFields;
}) {
  const original = parseScenario(priorFields);
  const current = parseScenario(fields);
  function inputValue(values: ScenarioFields, key: keyof ScenarioFields) {
    const raw = values[key].trim();
    // Preserve invalid and higher-precision reviewer input exactly for reconciliation.
    if (!raw) return "Unknown";
    if (
      key === "monthly_cases" &&
      /^\d+$/.test(raw) &&
      Number.isSafeInteger(Number(raw))
    )
      return Number(raw).toLocaleString("en-US");
    if (
      (key === "hourly_value" || key === "monthly_incremental_cost") &&
      /^\d+(?:\.\d{1,2})?$/.test(raw) &&
      Number.isSafeInteger(Math.trunc(Number(raw)))
    )
      return money(Number(raw));
    return raw;
  }
  return (Object.keys(scenarioLabels) as (keyof ScenarioFields)[]).map(
    (key) => (
      <tr key={key}>
        <th scope="row">
          {scenarioLabels[key]}
          {!Object.is(original[key], current[key]) && (
            <span className="journey-edited">Edited</span>
          )}
        </th>
        <td>{inputValue(priorFields, key)}</td>
        <td>{inputValue(fields, key)}</td>
      </tr>
    ),
  );
}

export function ScenarioComparison({
  data,
  fields,
  liveNotice,
}: {
  data: ReviewWorkspace;
  fields: ScenarioFields;
  liveNotice?: string;
}) {
  const original = initialScenario(data.packet.economics);
  const prior = computeEconomics(parseScenario(original));
  const current = computeEconomics(parseScenario(fields));
  const net = displayedDollars(current.value_less_incremental_cost);
  const changed = !sameScenario(fields, original);
  return (
    <section className="journey-comparison" aria-labelledby="compare-title">
      <div>
        <h3 id="compare-title">Compare with the original case</h3>
        <ScenarioImpact data={data} fields={fields} liveNotice={liveNotice} />
        <p>
          {changed
            ? "The brief uses your edits. The assessment stays tied to the original case."
            : "You’re using the original assumptions. Edit a value above to see how the economics change."}
        </p>
        {!changed && (
          <p>
            <strong>
              {net == null
                ? "The current monthly value is unavailable."
                : net < 0
                  ? "Modeled capacity value falls short of recurring cost."
                  : net === 0
                    ? "Modeled capacity value just covers recurring cost."
                    : "Modeled capacity value exceeds recurring cost."}
            </strong>{" "}
            {net == null
              ? "Check for missing or invalid inputs before deciding."
              : "This estimate depends on how the team can use released time. Cash savings remain unproven."}
          </p>
        )}
      </div>
      <table className="rationale-comparison">
        <caption className="sr-only">
          Original and current monthly scenario
        </caption>
        <thead>
          <tr>
            <th scope="col">Input or result</th>
            <th scope="col">Original</th>
            <th scope="col">Current</th>
          </tr>
        </thead>
        <tbody>
          <AssumptionRows priorFields={original} fields={fields} />
          <tr>
            <th scope="row">Modeled capacity value</th>
            <td>{money(prior.realized_capacity_value)}</td>
            <td>{money(current.realized_capacity_value)}</td>
          </tr>
          <tr>
            <th scope="row">Value less recurring cost</th>
            <td>{money(prior.value_less_incremental_cost)}</td>
            <td>{money(net)}</td>
          </tr>
        </tbody>
      </table>
    </section>
  );
}

export function RationaleReview({
  priorFields,
  fields,
  previouslyAffirmed,
  onReaffirm,
  onEdit,
}: {
  priorFields: ScenarioFields;
  fields: ScenarioFields;
  previouslyAffirmed: boolean;
  onReaffirm: () => void;
  onEdit: () => void;
}) {
  const prior = computeEconomics(parseScenario(priorFields));
  const current = computeEconomics(parseScenario(fields));
  const calculations = [
    [
      "Released hours",
      number(prior.released_hours, 1),
      number(current.released_hours, 1),
    ],
    [
      "Potential capacity value",
      money(prior.potential_capacity_value),
      money(current.potential_capacity_value),
    ],
    [
      "Modeled realized capacity value",
      money(prior.realized_capacity_value),
      money(current.realized_capacity_value),
    ],
    [
      "Modeled value less recurring cost",
      money(prior.value_less_incremental_cost),
      money(current.value_less_incremental_cost),
    ],
    ["Break-even realization", breakEven(prior), breakEven(current)],
  ];
  function breakEven(result: typeof current) {
    return result.break_even_status === "available"
      ? percent(result.break_even_realization_rate)
      : result.break_even_status === "unattainable"
        ? "Unattainable within 0–100%"
        : result.break_even_status === "not_applicable"
          ? "Undefined with zero potential value"
          : "Unknown";
  }
  return (
    <section
      className="notice rationale-review"
      aria-label="Review rationale after scenario changes"
    >
      <h3>Review rationale after scenario changes</h3>
      <p id="rationale-review-description">
        Your rationale is preserved. Before saving or exporting, review it
        against the current scenario. Update the rationale, or explicitly keep
        it for these assumptions. Other decision edits do not confirm it.
      </p>
      {!previouslyAffirmed && (
        <p>
          No prior scenario affirmation is recorded for this text. The earlier
          assumptions retained with the rationale are shown for comparison.
        </p>
      )}
      <table className="rationale-comparison">
        <caption>Scenario inputs and monthly calculations</caption>
        <thead>
          <tr>
            <th scope="col">Input or result</th>
            <th scope="col">
              {previouslyAffirmed
                ? "Previously affirmed scenario"
                : "Earlier scenario"}
            </th>
            <th scope="col">Current scenario</th>
          </tr>
        </thead>
        <tbody>
          <AssumptionRows priorFields={priorFields} fields={fields} />
          {calculations.map(([label, before, after]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td>{before}</td>
              <td>{after}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="fine">
        Capacity value is modeled, not verified cash savings. Keeping your
        rationale records your review; it does not validate its claims or adopt
        the assessment.
      </p>
      {current.status === "invalid" && (
        <p>Correct invalid scenario inputs before affirming this rationale.</p>
      )}
      <div className="rationale-review-actions">
        <button type="button" onClick={onEdit}>
          Edit rationale
        </button>
        <button
          type="button"
          onClick={onReaffirm}
          disabled={current.status === "invalid"}
        >
          Keep rationale for this scenario
        </button>
      </div>
    </section>
  );
}

export function BriefPreview({
  data,
  decision,
  fields,
  rationalePending = false,
  liveNotice,
}: {
  liveNotice?: string;
  data: ReviewWorkspace;
  decision: Decision;
  fields: ScenarioFields;
  rationalePending?: boolean;
}) {
  const economics = computeEconomics(parseScenario(fields));
  const changed = !sameScenario(fields, initialScenario(data.packet.economics));
  return (
    <article className="journey-brief" aria-label="Decision brief preview">
      <header>
        <div>
          <p className="eyebrow">AI Investment Lab / Human decision</p>
          <h3>Decision brief</h3>
        </div>
        <span className="journey-meta">Working preview</span>
      </header>
      <section className="journey-brief-action">
        <p className="eyebrow">Your decision</p>
        <strong>
          {decision.action
            ? actionLabels[decision.action]
            : "No action selected"}
        </strong>
      </section>
      <div className="journey-brief-content">
        <h4>Scope under review</h4>
        <p>{data.packet.decision.proposed_scope}</p>
        <h4>Your rationale</h4>
        <p className={!decision.rationale ? "journey-empty" : undefined}>
          {decision.rationale || "Your rationale will appear here."}
        </p>
        {rationalePending && (
          <p className="notice">
            Rationale review pending for the current scenario. This working
            preview cannot be saved or exported until you update or reaffirm the
            rationale.
          </p>
        )}
        <h4>Evidence carried forward</h4>
        <table className="journey-brief-evidence">
          <caption className="sr-only">
            Quality among observed outcomes and coverage for this case
          </caption>
          <thead>
            <tr>
              <th scope="col">Case group</th>
              <th scope="col">
                Quality
                <br />
                Baseline → candidate
              </th>
              <th scope="col">
                Coverage
                <br />
                Baseline → candidate
              </th>
            </tr>
          </thead>
          <tbody>
            {["complex", "routine", "overall"].map((slice) => {
              const baseline = qualityRow(data, slice, "baseline"),
                candidate = qualityRow(data, slice, "candidate");
              return (
                <tr key={slice}>
                  <th scope="row">
                    {slice === "complex"
                      ? "Complex"
                      : slice === "routine"
                        ? "Routine"
                        : "Overall"}
                  </th>
                  <td>
                    {percent(baseline?.quality_rate)} →{" "}
                    {percent(candidate?.quality_rate)}
                  </td>
                  <td>
                    {percent(baseline?.coverage_rate)} →{" "}
                    {percent(candidate?.coverage_rate)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="journey-caption">
          Candidate: {number(data.quality.totals.candidate?.successful)}{" "}
          successful / {number(data.quality.totals.candidate?.observed)}{" "}
          observed; {number(data.quality.totals.candidate?.observed)} /{" "}
          {number(data.quality.totals.candidate?.eligible)} eligible;{" "}
          {number(data.quality.totals.candidate?.unresolved)} unresolved. Total
          staff work:{" "}
          {number(data.work.totals.baseline?.minutes_per_eligible_case, 1)} →{" "}
          {number(data.work.totals.candidate?.minutes_per_eligible_case, 1)} min
          / eligible case. Missing work stays unknown.
        </p>
        <h4>Condition for reconsideration</h4>
        <p className={!decision.condition ? "journey-empty" : undefined}>
          {decision.condition || "Your condition will appear here."}
        </p>
        <div className="journey-brief-ownership">
          <div>
            <h4>Next review owner</h4>
            <p>{decision.owner || "Not assigned"}</p>
          </div>
          <div>
            <h4>Next review date</h4>
            <p>{decision.reviewDate || "Not selected"}</p>
          </div>
        </div>
        {liveNotice ? (
          <>
            <h4>Current assessment · live</h4>
            <p>{liveNotice}. Return to Evidence to manage your review.</p>
          </>
        ) : (
          <>
            <h4>Current assessment · {data.liveRun ? "live" : "authored"}</h4>
            <p>
              <strong>
                {actionLabels[data.review.proposed_action as Action]}.
              </strong>{" "}
              {data.review.action_rationale}
            </p>
            <h4>Next evidence</h4>
            <p>{data.review.next_evidence.evidence_needed}</p>
          </>
        )}
        <h4>Current value scenario</h4>
        <p>
          {economics.status === "available"
            ? `${money(economics.value_less_incremental_cost)} modeled capacity value after recurring cost per month.`
            : economics.status === "invalid"
              ? "Invalid assumptions need correction before saving."
              : "Unknown: one or more assumptions remain blank."}{" "}
          {changed
            ? data.liveRun || liveNotice
              ? "Edited assumptions stay local. Live reviews use the original case assumptions."
              : "Edited assumptions; the original authored assessment is retained."
            : "Original illustrative assumptions."}
        </p>
        <p className="journey-caption">
          Capacity value is not verified cash savings.{" "}
          {data.packet.economics.cost_scope}
        </p>
        <details>
          <summary>Record context and limitations</summary>
          <p>
            Packet {data.packet.packet_id} · version{" "}
            {data.packet.packet_version}.{" "}
            {!liveNotice && (
              <>
                {data.liveRun
                  ? `Live model ${data.review.provenance.model_id} · Run`
                  : "Authored review"}{" "}
                {data.review.provenance.run_id}.{" "}
              </>
            )}
            Policy {data.policy.id} · version {data.policy.version}.
          </p>
          <ul>
            {data.packet.comparison.limitations.map((limit) => (
              <li key={limit}>{limit}</li>
            ))}
          </ul>
          <p>No funding or operational approval is executed.</p>
        </details>
      </div>
    </article>
  );
}
