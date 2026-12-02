"use client";
import { useEffect, useRef, useState, type RefObject } from "react";
import { sourceIndex, type QualityRow, type SourceRef } from "@/lib/domain";
import type { ReviewWorkspace } from "@/lib/domain/workspace";
import { actionLabels, type Action } from "@/lib/domain/decision";

const number = (value: number | null | undefined, digits = 0) => value == null ? "Unknown" : value.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const percent = (value: number | null | undefined) => value == null ? "Unknown" : `${(value * 100).toFixed(1)}%`;
const unique = (refs: SourceRef[]) => refs.filter((r, i) => refs.findIndex(x => x.source_id === r.source_id && x.span_id === r.span_id) === i);

export function DesignContext({ data }: { data: ReviewWorkspace }) {
  return <div className="design-context">
    <div><p className="design-object">Member-service case summaries</p><h1>Investment decision review</h1></div>
    <details className="design-metadata"><summary>Proposal & review details</summary>
      <p>{data.packet.decision.question}</p><p><strong>Review owner</strong> {data.packet.decision.owner_role}</p>
      <p>Packet {data.packet.packet_version} · {data.packet.comparison.period_start} to {data.packet.comparison.period_end}</p>
      <p>Authored review {data.review.provenance.run_id}; no generated result or retrieval.</p>
    </details>
  </div>;
}

function References({ refs, onSource, label = "Inspect" }: { refs: SourceRef[]; onSource: (ref: SourceRef) => void; label?: string }) {
  return <div className="design-references">{unique(refs).map(ref => <button key={`${ref.source_id}:${ref.span_id}`} onClick={() => onSource(ref)} aria-label={`${label} ${ref.source_id} ${ref.span_id}`}>{ref.source_id} / {ref.span_id}</button>)}</div>;
}
function QualityValue({ row, variant }: { row: QualityRow | null | undefined; variant: string }) {
  return <div className="design-quality-value"><span className="design-column-label">{variant}</span><strong>{percent(row?.quality_rate)}</strong>
    <span>{number(row?.successful)} / {number(row?.observed)} observed</span>
    <span>{number(row?.observed)} / {number(row?.eligible)} eligible</span>
    <span>{percent(row?.coverage_rate)} coverage · {number(row?.unresolved)} unresolved</span>
  </div>;
}
function Comparison({ data, onSource, dense = false }: { data: ReviewWorkspace; onSource: (ref: SourceRef) => void; dense?: boolean }) {
  return <section className={`design-comparison ${dense ? "design-comparison-dense" : ""}`} aria-labelledby="comparison-title">
    <div className="design-section-heading"><h3 id="comparison-title">Quality, with outcome coverage</h3><span>Baseline → candidate</span></div>
    <p className="design-caption">Success among observed outcomes. Coverage keeps eligible cases in view.</p>
    {["complex", "routine", "overall"].map(slice => {
      const baseline = slice === "overall" ? data.quality.totals.baseline : data.quality.rows.find(row => row.variant === "baseline" && row.slice === slice);
      const candidate = slice === "overall" ? data.quality.totals.candidate : data.quality.rows.find(row => row.variant === "candidate" && row.slice === slice);
      const gates = data.checks.gates.filter(gate => gate.id.endsWith(`:${slice}`));
      const failing = gates.some(gate => gate.status === "fail");
      const unknown = gates.some(gate => gate.status !== "pass" && gate.status !== "fail");
      return <section key={slice} className={`design-comparison-row ${failing ? "design-row-fail" : unknown ? "design-row-unknown" : ""}`} aria-label={`${slice} quality comparison`}>
        <div className="design-row-name"><h4>{slice === "overall" ? "All cases" : `${slice[0].toUpperCase()}${slice.slice(1)} cases`}</h4>
          {slice !== "overall" && <span className="design-condition">{failing ? "Criteria unmet" : unknown ? "Evidence incomplete" : "Demo criteria met"}</span>}
        </div>
        <QualityValue row={baseline} variant="Baseline" /><QualityValue row={candidate} variant="Candidate" />
        <div className="design-row-evidence"><References refs={data.packet.metrics.filter(metric => slice === "overall" || metric.slice === slice).flatMap(metric => metric.source_refs)} onSource={onSource} />
          {gates.filter(gate => gate.status !== "pass").map(gate => <p key={gate.id} className="design-gate-note">{gate.message}</p>)}
        </div>
      </section>;
    })}
    <p className="design-limitation">Synthetic, nonrandomized comparison. No causal estimate or statistical confidence interval.</p>
  </section>;
}
function WorkEvidence({ data, onSource }: { data: ReviewWorkspace; onSource: (ref: SourceRef) => void }) {
  return <section className="design-work"><h3>Complete staff work</h3>
    <div className="design-work-values">{(["baseline", "candidate"] as const).map(variant => <div key={variant}><span>{variant === "baseline" ? "Baseline" : "Candidate"}</span><strong>{number(data.work.totals[variant]?.total_minutes)}{data.work.totals[variant]?.total_minutes != null ? " min" : ""}</strong><span>{number(data.work.totals[variant]?.minutes_per_eligible_case, 1)} min / eligible case</span>
      {!!data.work.totals[variant]?.missing_components.length && <p className="design-missing">Missing: {data.work.totals[variant]?.missing_components.map(x => x.replaceAll(".", " ")).join(", ")}.</p>}
    </div>)}</div>
    <p>Includes handling, review, correction and fallback. Missing work stays unknown; draft speed alone is not total productivity.</p>
    <References refs={data.packet.metrics.flatMap(metric => metric.source_refs)} onSource={onSource} />
  </section>;
}
function FindingList({ data, onSource }: { data: ReviewWorkspace; onSource: (ref: SourceRef) => void }) {
  return <section className="design-findings"><h3>Claim-by-claim evidence</h3>{data.review.findings.map(finding => <details key={finding.id}>
    <summary><span>{data.packet.claims.find(claim => claim.id === finding.claim_id)?.kind.replaceAll("_", " ")}</span><span className={`design-finding-status status-${finding.status}`}>{finding.status}</span></summary>
    <p>{finding.explanation}</p><References refs={[...finding.contradicts, ...finding.supports]} onSource={onSource} />
    {!!finding.missing_evidence.length && <div className="design-missing"><strong>Missing evidence</strong><ul>{finding.missing_evidence.map(item => <li key={item}>{item}</li>)}</ul></div>}
  </details>)}</section>;
}
function Limits({ data, onSource }: { data: ReviewWorkspace; onSource: (ref: SourceRef) => void }) {
  return <details className="design-limits"><summary>Comparison limits, scope and checks</summary>
    <p>{data.packet.comparison.assignment_method}</p><p>{data.packet.workflow.population}</p><p>Excluded: {data.packet.workflow.exclusions.join("; ")}.</p>
    <ul>{data.packet.comparison.limitations.map(limit => <li key={limit}>{limit}</li>)}</ul>
    <h4>Independent demonstration checks</h4><p>Each group needs {percent(data.policy.minimumQuality)} quality, no decline beyond {data.policy.maximumDecline} percentage points, and complete coverage.</p>
    <ul>{data.checks.gates.map(gate => <li key={gate.id}><strong>{gate.status}</strong>: {gate.message}</li>)}</ul>
    <p>Schema validity and source resolution do not establish semantic support. These findings are authored; you own the final judgment.</p>
    <References refs={data.packet.sources.filter(s => s.id === "protocol").flatMap(s => s.spans.map(span => ({source_id:s.id,span_id:span.id})))} onSource={onSource} />
  </details>;
}
function SourcePane({ data, reference, onClose, headingRef }: { data: ReviewWorkspace; reference: SourceRef | null; onClose: () => void; headingRef: RefObject<HTMLHeadingElement | null> }) {
  const target = reference ? sourceIndex(data.packet).get(`${reference.source_id}\u0000${reference.span_id}`) : null;
  return <aside className="design-source-pane" aria-label="Contextual source pane" onKeyDown={event => { if(event.key === "Escape" && reference) {event.preventDefault();onClose();} }}>
    <div className="design-section-heading"><h3 ref={headingRef} tabIndex={-1}>Source inspection</h3>{reference && <button onClick={onClose}>Close source</button>}</div>
    {target ? <><p className="design-source-name">{target.source.title}</p><p className="design-caption">{target.source.id} · version {target.source.version}<br />{target.source.date} · {target.source.authority.replaceAll("_", " ")}</p>
      <section className="design-selected-span"><h4>{target.span.id} · selected span</h4><p>{target.span.text}</p></section>
      <p className="design-limitation">A source link resolves to this text. Its meaning and support still need your review.</p>
      <details><summary>Other spans in this source</summary>{target.source.spans.filter(s => s.id !== target.span.id).map(span => <section key={span.id}><h4>{span.id}</h4><p>{span.text}</p></section>)}</details>
    </> : <div className="design-source-empty"><p>Keep the comparison in view.</p><p>Select a source beside a result to inspect its exact text, version and context here.</p><span>Synthetic source material · no retrieval</span></div>}
  </aside>;
}

export function DesignEvidence({ data, direction, onSource, onContinue, headingRef }: {
  data: ReviewWorkspace; direction: "decision-brief" | "evidence-workspace"; onSource: (ref: SourceRef) => void;
  onContinue: () => void; headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  const [reference, setReference] = useState<SourceRef | null>(null);
  const sourceHeading = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const passed = data.checks.status === "pass";
  const incomplete = data.quality.totals.candidate?.coverage_rate !== 1 || data.work.totals.candidate?.total_minutes == null;
  const title = passed ? "A supervised next step is supported" : incomplete ? "Promising results. Unfinished evidence." : "The average improves. Complex cases regress.";
  const implication = passed ? "Consider the same-team pilot, with staff review and monitoring." : incomplete ? "Complete outcomes and staff-work measurement before expansion." : "Revise the workflow before expanding to complex cases.";
  const decisiveFinding = data.review.findings.find(finding => finding.claim_id === "claim-quality");
  const scopeFinding = data.review.findings.find(finding => finding.claim_id === "claim-scope");
  const open = (ref: SourceRef) => {
    if(direction === "decision-brief") {onSource(ref);return;}
    trigger.current = document.activeElement as HTMLElement;
    setReference(ref);
  };
  useEffect(() => { if(reference) sourceHeading.current?.focus(); }, [reference]);
  const close = () => {setReference(null);trigger.current?.focus();};
  const next = <section className="design-next"><h3>Next evidence to gather</h3><p>{data.review.next_evidence.evidence_needed}</p><p className="design-caption"><strong>Owner</strong> {data.review.next_evidence.owner_role}</p><details><summary>What would change this action?</summary><p>{data.review.next_evidence.decision_change_condition}</p></details></section>;
  const decision = <div className={`design-implication ${passed ? "design-supported" : incomplete ? "design-incomplete" : "design-regression"}`}><span>{passed ? "Scoped support" : incomplete ? "Evidence incomplete" : "Expansion unsupported"}</span><h3>{implication}</h3><p>Authored recommendation: <strong>{actionLabels[data.review.proposed_action as Action]}</strong>. Your decision comes next.</p><button className="primary" onClick={onContinue}>Test assumptions</button></div>;
  const opening = <div className="design-opening"><p className="design-proposal"><strong>Proposed scope</strong> {data.packet.decision.proposed_scope}</p><h2 ref={headingRef} tabIndex={-1} id="stage-title">{title}</h2><p className="design-lead">{decisiveFinding?.explanation}</p>{decisiveFinding && <References refs={[...decisiveFinding.contradicts, ...decisiveFinding.supports]} onSource={open} />}
    {incomplete && <p className="design-missing">{data.review.findings.find(f => f.claim_id === "claim-time")?.explanation}</p>}
    <p className="design-limitation">Authored assessment of synthetic evidence. No causal benefit or production readiness established.</p>
  </div>;
  if(direction === "decision-brief") return <div className="design-brief">
    <div className="design-brief-opening">{opening}{decision}</div>
    <div className="design-brief-body"><div><Comparison data={data} onSource={open}/><WorkEvidence data={data} onSource={open}/><FindingList data={data} onSource={open}/><Limits data={data} onSource={open}/></div>
      <aside className="design-brief-notes"><section><h3>Scope matters</h3><p>{scopeFinding?.explanation}</p>{scopeFinding && <References refs={[...scopeFinding.contradicts,...scopeFinding.supports]} onSource={open}/>}</section>{next}<section><h3>Keep economics separate</h3><p>Capacity value is a scenario, not cash savings. Changing assumptions cannot clear an unmet quality condition.</p></section></aside>
    </div>
  </div>;
  return <div className="design-investigation">
    <div className="design-investigation-header">{opening}</div>
    <div className="design-investigation-grid"><aside className="design-decision-rail">{decision}<details className="design-rail-detail"><summary>Scope condition</summary><p>{scopeFinding?.explanation}</p>{scopeFinding && <References refs={[...scopeFinding.contradicts, ...scopeFinding.supports]} onSource={open}/>}</details><details className="design-rail-detail"><summary>Next evidence to gather</summary><p>{data.review.next_evidence.evidence_needed}</p><p><strong>Owner</strong> {data.review.next_evidence.owner_role}</p><p><strong>What would change the action</strong> {data.review.next_evidence.decision_change_condition}</p></details></aside>
      <div className="design-evidence-column"><Comparison data={data} onSource={open} dense/><WorkEvidence data={data} onSource={open}/><FindingList data={data} onSource={open}/><Limits data={data} onSource={open}/></div>
      <SourcePane data={data} reference={reference} onClose={close} headingRef={sourceHeading}/>
    </div>
  </div>;
}
