"use client";
import { useEffect, useReducer, useRef, useState, type ReactNode } from "react";
import {
  DesignEvidence,
  DesignContext,
} from "@/components/design/design-evidence";
import {
  JourneyNav,
  JourneyOverview,
  JourneyAssessment,
  JourneyEvidence,
  BriefPreview,
  RationaleReview,
} from "@/components/journey/presentation";
import { caseLabel } from "@/lib/domain/cases";
import type { ReviewWorkspace } from "@/lib/domain/workspace";
import {
  LIVE_REQUEST_VERSION,
  sameLiveBinding,
  type LiveRequest,
  type LiveRun,
} from "@/lib/domain/live-review";
import { liveTransition, type LiveState } from "@/lib/domain/live-state";
import { parseLiveResult } from "@/lib/domain/live-response";
import { LiveControls } from "./live-controls";
import { PublicEvidence } from "./public-evidence";
import { DocumentSearch } from "./document-search";
import { DocumentRecord } from "./document-record";
import {
  computeEconomics,
  type Economics,
  type QualityRow,
  type SourceRef,
} from "@/lib/domain";
import {
  actionLabels,
  affirmRationale,
  createRecord,
  decisionIssues,
  type DecisionIssue,
  draftKey,
  emptyDecision,
  initialScenario,
  parseScenario,
  restoreDraft,
  rationaleAffirmed,
  sameScenario,
  scenarioLabels,
  type Action,
  type Decision,
  type ScenarioFields,
  type RationaleAffirmation,
} from "@/lib/domain/decision";
import { StatusLabel, FieldError, SourceLinks } from "./primitives";
import {
  draftTransition,
  initialDraftState,
  writeDraft,
  type StoredDecision,
} from "@/lib/domain/draft-storage";
import { SourceDrawer } from "./source-drawer";
// Keep the adoption source with its in-memory undo snapshots. The exported
// record already binds an adopted rationale to one exact review and run.
type RationaleState = {
  affirmation: RationaleAffirmation | null;
  adoptedFrom?: string;
};
const stages = ["Review evidence", "Test assumptions", "Record decision"];
const workspaceIdentity = (data: ReviewWorkspace) =>
  `${data.contentDigest}:${JSON.stringify(data.liveBinding ?? null)}`;
const pct = (value: number | null | undefined) =>
  value == null || !Number.isFinite(value)
    ? "Not available"
    : `${(value * 100).toFixed(1)}%`;
const num = (value: number | null | undefined, digits = 0) =>
  value == null
    ? "Not available"
    : value.toLocaleString("en-US", {
        maximumFractionDigits: digits,
        minimumFractionDigits: digits,
      });
const money = (value: number | null | undefined) =>
  value == null
    ? "Not available"
    : new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 0,
      }).format(value);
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
export function Workspace({
  data: authored,
  active = true,
  caseNavigation,
  presentation,
  connected = false,
  documentSearch = false,
  publicDemo = false,
}: {
  data: ReviewWorkspace;
  active?: boolean;
  connected?: boolean;
  documentSearch?: boolean;
  publicDemo?: boolean;
  caseNavigation?: ReactNode;
  presentation?: "decision-brief" | "evidence-workspace";
}) {
  // Inactive cases retain their bounded in-session state but render no DOM.
  // An epoch prevents A -> B -> A from reviving work started before departure.
  const activity = useRef({ active, epoch: 0 });
  if (activity.current.active !== active)
    activity.current = { active, epoch: activity.current.epoch + 1 };
  const activityEpoch = activity.current.epoch;
  const [live, dispatchLive] = useReducer(liveTransition, {
    mode: "example",
  } as LiveState);
  const [runHistory, setRunHistory] = useState<LiveRun[]>([]);
  const activeRequest = useRef<{
    request: LiveRequest;
    controller: AbortController;
  } | null>(null);
  const authoredRef = useRef(authored);
  authoredRef.current = authored;
  const inputIdentity = workspaceIdentity(authored);
  const previousIdentity = useRef(inputIdentity);
  const inputsCurrent = previousIdentity.current === inputIdentity;
  const accepted =
    live.mode === "live" &&
    live.phase === "complete" &&
    live.result.status === "ready" &&
    inputsCurrent &&
    !!authored.liveBinding &&
    sameLiveBinding(live.result.run.binding, authored.liveBinding)
      ? live.result
      : null;
  const data: ReviewWorkspace = accepted
    ? {
        ...authored,
        review: accepted.review,
        contentDigest: accepted.content_digest,
        liveRun: accepted.run,
      }
    : authored;
  const isLive = live.mode === "live";
  const reviewAvailable = !isLive || accepted !== null;
  const visitorReviews = connected && publicDemo && !!authored.liveBinding;
  const liveNotice =
    visitorReviews && isLive && !accepted
      ? live.phase === "pending"
        ? "Live review in progress"
        : live.phase === "idle"
          ? "No live review requested"
          : live.phase === "cancelled"
            ? "Live review cancelled"
            : "No accepted live review"
      : undefined;
  const storageKey = draftKey(authored);
  const { packet, review, quality, work, checks, policy } = data;
  const criteriaMet = checks.status === "pass";
  const incompleteMeasurement =
    quality.totals.candidate?.coverage_rate !== 1 ||
    work.totals.candidate?.total_minutes == null;
  const subgroupDecline = checks.gates.some(
    (gate) => gate.id === "decline:complex" && gate.status === "fail",
  );
  const aggregateImproves =
    quality.totals.candidate?.quality_rate != null &&
    quality.totals.baseline?.quality_rate != null &&
    quality.totals.candidate.quality_rate >
      quality.totals.baseline.quality_rate;
  const evidenceHeading = criteriaMet
    ? isLive
      ? "Demo criteria met; review the evidence and scope"
      : "The supplied evidence supports a supervised next step"
    : incompleteMeasurement
      ? "Incomplete measurement limits the decision"
      : subgroupDecline && aggregateImproves
        ? "A better average hides a complex-case regression"
        : "Review the unmet demonstration criteria";
  const criteriaSummary = criteriaMet
    ? "Met for the requested scope"
    : "Unmet · expansion unavailable";
  const [stage, setStage] = useState<-1 | 0 | 1 | 2>(connected ? -1 : 0);
  const [reference, setReference] = useState<SourceRef | null>(null);
  const [fields, setFields] = useState<ScenarioFields>(() =>
    initialScenario(packet.economics),
  );
  const [decision, setDecision] = useState<Decision>(emptyDecision);
  const [rationaleState, setRationaleState] = useState<RationaleState>({
    affirmation: null,
  });
  const { affirmation, adoptedFrom } = rationaleState;
  function setAffirmation(value: RationaleAffirmation | null) {
    setRationaleState({
      affirmation: value,
      adoptedFrom:
        value?.method === "assessment_adopted" ? data.contentDigest : undefined,
    });
  }
  // Legacy drafts have no affirmation. Retain their actual saved scenario so
  // later edits can still be compared without inventing a prior affirmation.
  const [rationaleScenario, setRationaleScenario] = useState<ScenarioFields>(
    () => initialScenario(packet.economics),
  );
  const scenarioPending =
    !!decision.rationale.trim() &&
    !rationaleAffirmed(decision.rationale, fields, affirmation);
  const adoptionPending =
    reviewAvailable &&
    affirmation?.method === "assessment_adopted" &&
    (adoptedFrom !== data.contentDigest ||
      decision.rationale.trim() !== review.action_rationale.trim());
  const rationalePending = scenarioPending || adoptionPending;
  const [adoptConfirm, setAdoptConfirm] = useState(false);
  const [undoAdoption, setUndoAdoption] = useState<{
    decision: Decision;
    rationaleState: RationaleState;
    rationaleScenario: ScenarioFields;
    notice: string;
  } | null>(null);
  const [adoptionMessage, setAdoptionMessage] = useState("");
  const [restoreNotice, setRestoreNotice] = useState("");
  const [draft, dispatch] = useReducer(draftTransition, initialDraftState);
  const status = draft.message;
  const saved =
    inputsCurrent &&
    !rationalePending &&
    (draft.kind === "saved" || draft.kind === "export_only")
      ? draft.record
      : null;
  const [errors, setErrors] = useState<DecisionIssue[]>([]);
  const expectedRaw = useRef<string | null>(null);
  const revision = useRef(0);
  const writeInFlight = useRef(false);
  const [undoRestore, setUndoRestore] = useState<{
    decision: Decision;
    fields: ScenarioFields;
    rationaleState: RationaleState;
    rationaleScenario: ScenarioFields;
    notice: string;
  } | null>(null);
  const errorFor = (field: DecisionIssue["field"]) =>
    errors.find((issue) => issue.field === field)?.message;
  const [hasDraft, setHasDraft] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const stageChanged = useRef(false);
  const errorBox = useRef<HTMLDivElement>(null);
  const economics = computeEconomics(parseScenario(fields));
  const changed = !sameScenario(fields, initialScenario(packet.economics));
  useEffect(() => {
    try {
      expectedRaw.current = localStorage.getItem(storageKey);
      setHasDraft(expectedRaw.current !== null);
    } catch {
      dispatch({
        type: "message",
        message:
          "Browser storage is unavailable. You can still export a decision.",
      });
    }
    const changedElsewhere = (event: StorageEvent) => {
      if (
        event.storageArea === localStorage &&
        (event.key === storageKey || event.key === null)
      ) {
        revision.current++;
        setHasDraft(event.key !== null && event.newValue !== null);
        dispatch({ type: "external" });
      }
    };
    window.addEventListener("storage", changedElsewhere);
    return () => window.removeEventListener("storage", changedElsewhere);
  }, [storageKey]);
  useEffect(() => {
    if (draft.kind === "saved" || status === "No decision saved.") return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [draft.kind, status]);
  useEffect(() => {
    if (active && stageChanged.current) {
      const target = connected
        ? document.querySelector<HTMLElement>(
            "#review-stage h1, #review-stage h2",
          )
        : heading.current;
      if (target) {
        target.tabIndex = -1;
        target.focus();
      }
    }
  }, [stage]);
  useEffect(() => {
    if (active && errors.length) errorBox.current?.focus();
  }, [errors]);
  function navigate(next: number) {
    if (next !== 0 && next !== 1 && next !== 2 && !(connected && next === -1))
      return;
    stageChanged.current = true;
    setStage(next as -1 | 0 | 1 | 2);
    setAdoptConfirm(false);
  }
  function dirty() {
    revision.current++;
    dispatch({ type: "edit" });
    setErrors([]);
  }
  useEffect(
    () => () => {
      activeRequest.current?.controller.abort();
      activeRequest.current = null;
    },
    [],
  );
  function stopRequest() {
    const pending = activeRequest.current;
    activeRequest.current = null;
    pending?.controller.abort();
  }
  useEffect(() => {
    if (previousIdentity.current === inputIdentity) return;
    previousIdentity.current = inputIdentity;
    setAdoptConfirm(false);
    setUndoAdoption(null);
    setUndoRestore(null);
    setAdoptionMessage("");
    setRationaleScenario(affirmation?.scenario_fields ?? rationaleScenario);
    setAffirmation(null);
    stopRequest();
    dirty();
    dispatchLive({ type: "mode", mode: live.mode });
  }, [inputIdentity, live.mode]);
  useEffect(() => {
    if (active) return;
    stopRequest();
    revision.current++;
    setReference(null);
    if (live.mode === "live" && live.phase === "pending")
      dispatchLive({ type: "cancel" });
    if (draft.kind === "saving") dispatch({ type: "edit" });
  }, [active]);
  function changeMode(mode: "example" | "live") {
    if (mode === live.mode) return;
    if (visitorReviews) setAdoptionMessage("");
    stopRequest();
    dirty();
    dispatchLive({ type: "mode", mode });
  }
  function cancelLive() {
    stopRequest();
    dirty();
    dispatchLive({ type: "cancel" });
  }
  async function requestLive() {
    if (
      !activity.current.active ||
      live.mode !== "live" ||
      activeRequest.current
    )
      return;
    stopRequest();
    if (visitorReviews) setAdoptionMessage("");
    dirty();
    const request: LiveRequest = {
      request_version: LIVE_REQUEST_VERSION,
      request_id: crypto.randomUUID(),
      binding: authored.liveBinding ?? {
        packet_id: packet.packet_id,
        packet_version: packet.packet_version,
        evidence_digest: "unavailable",
        policy_id: policy.id,
        policy_version: policy.version,
        prompt_version: "unavailable",
        configuration_digest: "unavailable",
      },
    };
    dispatchLive({ type: "start", request });
    if (!authored.liveBinding) {
      dispatchLive({
        type: "error",
        requestId: request.request_id,
        message:
          "Live review configuration is unavailable. Reload to obtain the current server binding; your form is preserved.",
      });
      return;
    }
    const pending = { request, controller: new AbortController() };
    activeRequest.current = pending;
    const current = () =>
      activity.current.active &&
      activity.current.epoch === activityEpoch &&
      activeRequest.current === pending &&
      workspaceIdentity(authoredRef.current) === inputIdentity &&
      !!authoredRef.current.liveBinding &&
      sameLiveBinding(request.binding, authoredRef.current.liveBinding);
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let timedOut = false;
    try {
      const response = await Promise.race([
        (async () => {
          const response = await fetch("/api/review", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-Review-Request": "1",
            },
            body: JSON.stringify(request),
            signal: pending.controller.signal,
          });
          const parsed = parseLiveResult(
            await response.json(),
            request,
            authored,
          );
          if (!response.ok && parsed.status === "ready")
            throw new Error("Unexpected response status.");
          return parsed;
        })(),
        new Promise<never>((_, reject) => {
          timeout = setTimeout(() => {
            timedOut = true;
            pending.controller.abort();
            reject(new Error("The request timed out."));
          }, 35_000);
        }),
      ]);
      if (!current()) return;
      activeRequest.current = null;
      dirty();
      if (response.run)
        setRunHistory((history) =>
          history.some((run) => run.run_id === response.run!.run_id)
            ? history
            : [...history, response.run!],
        );
      dispatchLive({
        type: "complete",
        requestId: request.request_id,
        result: response,
      });
    } catch {
      if (!current()) return;
      activeRequest.current = null;
      dispatchLive({
        type: "error",
        requestId: request.request_id,
        message: timedOut
          ? "Live review timed out. Your form is preserved. Retry when ready; provider usage may already have occurred."
          : "The live response could not be accepted. The network or returned review did not match this request. Your form is preserved; retry or return to the authored example.",
      });
    } finally {
      clearTimeout(timeout);
    }
  }
  function updateField(key: keyof Economics, value: string) {
    setFields((current) => ({ ...current, [key]: value }));
    dirty();
  }
  function adoptRecommendation() {
    if (
      !inputsCurrent ||
      !reviewAvailable ||
      checks.blocked_actions.includes(review.proposed_action)
    )
      return;
    setUndoAdoption({
      decision,
      rationaleState,
      rationaleScenario,
      notice: restoreNotice,
    });
    setUndoRestore(null);
    setRestoreNotice("");
    const assessmentScenario = initialScenario(packet.economics);
    setAffirmation(
      affirmRationale(
        review.action_rationale,
        assessmentScenario,
        "assessment_adopted",
      ),
    );
    setRationaleScenario(assessmentScenario);
    setDecision({
      ...decision,
      action: review.proposed_action as Action,
      rationale: review.action_rationale,
      condition: review.next_evidence.decision_change_condition,
      owner: decision.owner || review.next_evidence.owner_role,
    });
    setAdoptConfirm(false);
    setAdoptionMessage(
      (isLive ? "Live" : "Authored") +
        " action, rationale and condition adopted. Review them as your decision. Your existing owner and date were kept." +
        (sameScenario(fields, assessmentScenario)
          ? ""
          : " The assessment uses the original packet scenario. Review its rationale against your edited assumptions before saving."),
    );
    dirty();
  }
  function updateDecision(key: keyof Decision, value: string) {
    setAdoptConfirm(false);
    setUndoAdoption(null);
    setAdoptionMessage("");
    if (key === "rationale" && value.trim() !== decision.rationale.trim()) {
      setAffirmation(
        value.trim()
          ? affirmRationale(value, fields, "rationale_updated")
          : null,
      );
      setRationaleScenario(fields);
      if (value.trim()) setRestoreNotice("");
    }
    setDecision((current) => ({ ...current, [key]: value }));
    dirty();
  }
  function reaffirmRationale() {
    if (!decision.rationale.trim() || economics.status === "invalid") return;
    setAffirmation(
      affirmRationale(decision.rationale, fields, "explicit_reaffirmation"),
    );
    setRationaleScenario(fields);
    setRestoreNotice("");
    dirty();
    dispatch({
      type: "message",
      message:
        "Rationale kept for the current scenario. Save the draft to prepare an export.",
    });
    document
      .getElementById(stage === 2 ? "rationale" : "realization_rate")
      ?.focus();
  }
  function source(ref: SourceRef, label = "View source") {
    return (
      <button
        type="button"
        className="source-link"
        key={`${ref.source_id}-${ref.span_id}`}
        onClick={() => setReference(ref)}
      >
        {label}
      </button>
    );
  }
  function sources(refs: SourceRef[]) {
    return <SourceLinks references={refs} onInspect={setReference} />;
  }
  async function save() {
    if (!activity.current.active || !reviewAvailable || !inputsCurrent) {
      dispatch({
        type: "message",
        message:
          "A current live review must complete before saving. Your form is preserved.",
      });
      return;
    }
    if (writeInFlight.current || adoptionPending) return;
    const issues = decisionIssues(decision, fields, data, affirmation);
    setErrors(issues);
    if (issues.length) return;
    const record = createRecord(decision, fields, data, affirmation);
    const startedAt = revision.current;
    dispatch({ type: "prepare", record });
    writeInFlight.current = true;
    try {
      const raw = await writeDraft(
        storageKey,
        expectedRaw.current,
        record,
        () =>
          activity.current.active &&
          activity.current.epoch === activityEpoch &&
          revision.current === startedAt &&
          workspaceIdentity(authoredRef.current) === inputIdentity,
      );
      expectedRaw.current = raw;
      setHasDraft(true);
      if (
        activity.current.active &&
        activity.current.epoch === activityEpoch &&
        revision.current === startedAt &&
        raw
      )
        dispatch({
          type: "persist",
          record: JSON.parse(raw) as StoredDecision,
          message: `Saved locally: ${actionLabels[decision.action as Action]}. Next review: ${decision.reviewDate}.`,
        });
    } catch (error) {
      if (
        activity.current.active &&
        activity.current.epoch === activityEpoch &&
        revision.current === startedAt
      )
        dispatch({
          type: "failure",
          message: `Browser storage failed. ${error instanceof Error ? error.message : "Your form is preserved."} You can export the prepared record.`,
        });
    } finally {
      writeInFlight.current = false;
    }
  }
  function restore() {
    setAdoptConfirm(false);
    setUndoAdoption(null);
    setAdoptionMessage("");
    if (!activity.current.active || !reviewAvailable || !inputsCurrent) {
      dispatch({
        type: "message",
        message:
          "Complete a current live review before restoring matching live inputs, or return to the authored example. Stored history and your form are preserved.",
      });
      return;
    }
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) {
        setHasDraft(false);
        expectedRaw.current = null;
        dispatch({
          type: "message",
          message: "No stored draft was found. Your current work is unchanged.",
        });
        return;
      }
      const restored = restoreDraft(raw, data);
      setUndoRestore({
        decision,
        fields,
        rationaleState,
        rationaleScenario,
        notice: restoreNotice,
      });
      revision.current++;
      expectedRaw.current = raw;
      setDecision(restored.decision);
      setFields(restored.fields);
      setAffirmation(restored.affirmation);
      setRationaleScenario(
        restored.affirmation?.scenario_fields ?? restored.fields,
      );
      setRestoreNotice(restored.notice ?? "");
      setErrors([]);
      dispatch({ type: "restore" });
    } catch (error) {
      dispatch({
        type: "message",
        message:
          error instanceof Error
            ? error.message
            : "Unable to restore this draft.",
      });
    }
  }
  async function clearDraft() {
    if (!activity.current.active || writeInFlight.current) return;
    const startedAt = revision.current;
    writeInFlight.current = true;
    try {
      await writeDraft(
        storageKey,
        expectedRaw.current,
        null,
        () =>
          activity.current.active &&
          activity.current.epoch === activityEpoch &&
          revision.current === startedAt &&
          workspaceIdentity(authoredRef.current) === inputIdentity,
      );
      expectedRaw.current = null;
      setHasDraft(false);
      if (
        activity.current.active &&
        activity.current.epoch === activityEpoch &&
        revision.current === startedAt
      ) {
        revision.current++;
        dispatch({ type: "clear" });
      }
    } catch (error) {
      if (
        activity.current.active &&
        activity.current.epoch === activityEpoch &&
        revision.current === startedAt
      )
        dispatch({
          type: "message",
          message:
            error instanceof Error
              ? error.message
              : "Could not clear browser storage. Current form remains available.",
        });
    } finally {
      writeInFlight.current = false;
    }
  }
  function download() {
    if (
      !activity.current.active ||
      !saved ||
      rationalePending ||
      !reviewAvailable ||
      !inputsCurrent
    )
      return;
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(saved, null, 2)], { type: "application/json" }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${packet.packet_id}-decision.json`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  if (!active) return null;
  return (
    <div
      className={
        connected
          ? "connected-journey"
          : presentation
            ? `design-preview design-${presentation}`
            : undefined
      }
    >
      <a className="skip" href="#review-stage">
        Skip to review
      </a>
      {connected && (
        <aside className="journey-rail" aria-label="Review journey">
          <a
            className="brand"
            href="#review-stage"
            onClick={() => navigate(-1)}
          >
            AI Investment Lab<small>Evidence to decision</small>
          </a>
          {caseNavigation}
          <JourneyNav stage={stage} onNavigate={navigate} />
          <p className="journey-rail-note">
            For product, operations and finance.
            <br />
            {publicDemo ? (
              <a
                href="https://github.com/FelipeF2310/ai-investment-lab/tree/codex/public-demo"
                target="_blank"
                rel="noopener noreferrer"
              >
                Felipe Furtado · GitHub ↗
              </a>
            ) : (
              "Public synthetic examples."
            )}
          </p>
        </aside>
      )}
      <div className={connected ? "journey-main" : undefined}>
        <header className={connected ? "journey-topbar" : "topbar"}>
          <div className="topbar-inner">
            <span className="brand">
              {connected
                ? stage === -1
                  ? "Overview"
                  : ["Evidence", "Value scenario", "Decision brief"][stage]
                : "AI Investment Lab"}
            </span>
            <span className="mode">
              {isLive
                ? "Live review mode · synthetic data"
                : "Authored example · synthetic data"}
            </span>
          </div>
        </header>
        <main className="shell">
          {!connected && caseNavigation}
          {connected ? (
            stage >= 0 && (
              <JourneyAssessment data={data} liveNotice={liveNotice} />
            )
          ) : presentation ? (
            <DesignContext data={data} />
          ) : (
            <>
              <div className="context">
                <div>
                  <p className="eyebrow">
                    Pending decision · {caseLabel(packet.packet_id)}
                  </p>
                  <h1>{packet.decision.question}</h1>
                  <p className="muted">{packet.workflow.label}</p>
                </div>
                <div className="packet-meta">
                  <strong>Packet {packet.packet_version}</strong>
                  <span>
                    {isLive
                      ? accepted
                        ? `Live model · ${review.provenance.model_id}`
                        : "Live review not yet available"
                      : "Authored review · no live AI"}
                  </span>
                  <span>
                    {packet.comparison.period_start} –{" "}
                    {packet.comparison.period_end}
                  </span>
                </div>
              </div>
              <div className="scope">
                <p>
                  <strong>Requested scope</strong>{" "}
                  {packet.decision.proposed_scope}
                </p>
                <p>
                  <strong>Review owner</strong> {packet.decision.owner_role}
                </p>
              </div>
            </>
          )}
          {!presentation && !connected && (
            <LiveControls
              state={live}
              history={runHistory}
              onMode={changeMode}
              onStart={requestLive}
              onCancel={cancelLive}
            />
          )}
          {!connected && (
            <nav className="steps" aria-label="Review stages">
              {stages.map((label, index) => (
                <button
                  key={label}
                  onClick={() => navigate(index)}
                  aria-current={stage === index ? "step" : undefined}
                >
                  {label}
                </button>
              ))}
            </nav>
          )}
          <section
            id="review-stage"
            aria-label={
              connected
                ? stage === -1
                  ? "Overview"
                  : ["Evidence", "Value scenario", "Decision brief"][stage]
                : undefined
            }
            aria-labelledby={connected ? undefined : "stage-title"}
          >
            {connected && stage === -1 && (
              <JourneyOverview
                data={data}
                onNavigate={navigate}
                publicDemo={publicDemo}
                liveNotice={liveNotice}
              />
            )}
            {visitorReviews && stage === 0 && (
              <LiveControls
                visitor
                state={live}
                history={runHistory}
                onMode={changeMode}
                onStart={requestLive}
                onCancel={cancelLive}
              />
            )}
            {connected && publicDemo && (
              <PublicEvidence
                key={authored.contentDigest}
                packet={authored.packet}
                inspectedSmoke={authored.inspectedSmoke}
                active={active && stage === 0}
                onSource={setReference}
              />
            )}
            {connected && stage === 0 && (
              <JourneyEvidence
                data={data}
                reviewAvailable={reviewAvailable}
                onSource={setReference}
                documentSearch={documentSearch && !!authored.liveBinding}
              />
            )}
            {connected && documentSearch && authored.liveBinding && (
              <DocumentSearch
                caseId={authored.packet.packet_id}
                caseDigest={authored.liveBinding.evidence_digest}
                active={active && stage === 0}
              />
            )}
            {connected && !publicDemo && authored.liveBinding && (
              <DocumentRecord
                caseId={authored.packet.packet_id}
                caseDigest={authored.liveBinding.evidence_digest}
                active={active && stage === 0}
              />
            )}
            {presentation && stage > 0 && (
              <p className="inherited-notice">
                Phase A preview: this {stage === 1 ? "assumptions" : "decision"}{" "}
                screen uses the inherited design. Your work is preserved.
              </p>
            )}
            {(connected ? stage > 0 : !presentation || stage > 0) && (
              <div className="section-intro">
                <p
                  className={`pill ${stage === 0 ? (criteriaMet ? "success" : incompleteMeasurement ? "" : "danger") : ""}`}
                >
                  {stage === 0
                    ? criteriaMet
                      ? "Demo criteria met for requested scope"
                      : incompleteMeasurement
                        ? "Evidence incomplete · expansion unavailable"
                        : "Broad expansion unsupported"
                    : stage === 1
                      ? "Separate capacity scenario"
                      : "Human judgment · local record"}
                </p>
                <h2 id="stage-title" tabIndex={-1} ref={heading}>
                  {stage === 0
                    ? evidenceHeading
                    : connected
                      ? stage === 1
                        ? "What would recovered time be worth?"
                        : "Make the next step explicit"
                      : stages[stage]}
                </h2>
                <p>
                  {stage === 0
                    ? reviewAvailable
                      ? (review.findings.find(
                          (finding) => finding.materiality === "critical",
                        )?.explanation ?? review.findings[0]?.explanation)
                      : "The deterministic evidence remains available. No live findings or recommendation have been accepted for this request."
                    : stage === 1
                      ? "Explore what released time could be worth. These assumptions do not change the quality criteria."
                      : "Choose the next step and explain what would change your decision. This records your judgment; it does not execute an investment or rollout."}
                </p>
              </div>
            )}
            {stage === 0 && presentation && (
              <DesignEvidence
                data={data}
                direction={presentation}
                onSource={setReference}
                onContinue={() => navigate(1)}
                headingRef={heading}
              />
            )}
            {stage === 0 && !presentation && !connected && (
              <div className="review-layout">
                <div className="main-col">
                  <section className="section">
                    <h3>The proposal claim</h3>
                    <blockquote>{packet.claims[0].text}</blockquote>
                    {source(
                      packet.claims[0].source_ref,
                      "View proposal source",
                    )}
                  </section>
                  <section className="section">
                    <h3>Quality by case group</h3>
                    <p className="muted">
                      Baseline is the current process; candidate is the proposed
                      change.
                    </p>
                    <div
                      className="table-wrap"
                      role="region"
                      aria-label="Quality comparison table"
                      tabIndex={0}
                    >
                      <table>
                        <caption className="sr-only">
                          Quality, observed outcomes, eligible cases and
                          unresolved counts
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
                                      row.variant === "baseline" &&
                                      row.slice === slice,
                                  );
                            const candidate =
                              slice === "overall"
                                ? quality.totals.candidate
                                : quality.rows.find(
                                    (row) =>
                                      row.variant === "candidate" &&
                                      row.slice === slice,
                                  );
                            const delta =
                              baseline?.quality_rate != null &&
                              candidate?.quality_rate != null
                                ? (candidate.quality_rate -
                                    baseline.quality_rate) *
                                  100
                                : null;
                            const unmet = checks.gates.some(
                              (gate) =>
                                gate.id.endsWith(`:${slice}`) &&
                                gate.status !== "pass",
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
                                <td
                                  className={
                                    delta !== null && delta < 0 ? "risk" : ""
                                  }
                                >
                                  {delta === null
                                    ? "Not available"
                                    : `${delta > 0 ? "+" : ""}${delta.toFixed(1)} pp`}
                                </td>
                                <td>
                                  {sources(
                                    packet.metrics
                                      .filter(
                                        (metric) =>
                                          slice === "overall" ||
                                          metric.slice === slice,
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
                      Quality = successful / observed. Coverage = observed /
                      eligible. These synthetic observations do not establish
                      statistical significance or causal improvement.
                    </p>
                  </section>
                  <section className="section">
                    <h3>Demo criteria · independent code checks</h3>
                    <p>
                      Each candidate group must reach{" "}
                      {pct(policy.minimumQuality)}, decline by no more than{" "}
                      {policy.maximumDecline} percentage points, and have
                      complete outcome coverage.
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
                              {gate.id
                                .replaceAll(":", " · ")
                                .replaceAll("_", " ")}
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
                          Not granted by these checks. You record your own
                          judgment in the final stage.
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
                            {work.totals[variant]?.minutes_per_eligible_case ==
                            null
                              ? "Total minutes per eligible case unknown"
                              : `${num(work.totals[variant].minutes_per_eligible_case, 1)} min / eligible case`}
                          </span>
                          <span className="detail">
                            {num(work.totals[variant]?.eligible)} eligible cases
                          </span>
                          {!!work.totals[variant]?.missing_components
                            .length && (
                            <span className="detail">
                              Missing components:{" "}
                              {work.totals[variant].missing_components
                                .map((component) =>
                                  component.replaceAll(".", " "),
                                )
                                .join(", ")}
                              .
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                    <p>
                      A complete total requires handling, review, correction and
                      fallback for every eligible case. Missing components
                      remain unknown, not zero.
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
                      {sources(
                        packet.metrics.flatMap((metric) => metric.source_refs),
                      )}
                    </details>
                    <p className="fine">{work.interpretation}</p>
                  </section>
                  {reviewAvailable && (
                    <section className="section">
                      <h3>
                        {isLive ? "Live model findings" : "Authored findings"}
                      </h3>
                      {review.findings.map((finding) => (
                        <details key={finding.id} className="finding">
                          <summary>
                            {
                              packet.claims.find(
                                (claim) => claim.id === finding.claim_id,
                              )?.kind
                            }{" "}
                            <span
                              className={`pill ${finding.status === "contradicted" ? "danger" : finding.status === "supported" ? "success" : ""}`}
                            >
                              {finding.status}
                            </span>
                          </summary>
                          <p>{finding.explanation}</p>
                          {sources([
                            ...finding.contradicts,
                            ...finding.supports,
                          ])}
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
                        {isLive
                          ? "Live model recommendation"
                          : "Authored recommendation"}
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
                        <dd>
                          {review.next_evidence.decision_change_condition}
                        </dd>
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
                      No accepted live recommendation. Request or retry a live
                      review, or explicitly return to the authored example. No
                      example has been substituted.
                    </p>
                  )}
                </aside>
              </div>
            )}
            {(stage === 1 || stage === 2) && adoptionPending && (
              <section className="notice" aria-label="Review adopted rationale">
                <h3>Review the rationale from a different assessment</h3>
                <p
                  id={
                    scenarioPending ? undefined : "rationale-review-description"
                  }
                >
                  Your action and text are preserved. Check them against the
                  current assessment before saving or exporting. Edit your
                  rationale or explicitly keep it as your own.
                </p>
                {!scenarioPending && (
                  <button
                    type="button"
                    onClick={reaffirmRationale}
                    disabled={economics.status === "invalid"}
                  >
                    Keep as my rationale
                  </button>
                )}
              </section>
            )}
            {(stage === 1 || stage === 2) && scenarioPending && (
              <RationaleReview
                priorFields={affirmation?.scenario_fields ?? rationaleScenario}
                fields={fields}
                previouslyAffirmed={affirmation !== null}
                onReaffirm={reaffirmRationale}
                onEdit={() => {
                  if (stage !== 2) navigate(2);
                  else document.getElementById("rationale")?.focus();
                }}
              />
            )}
            {stage === 1 && (
              <div className="finance-layout">
                <div>
                  <h3>Monthly assumptions</h3>
                  <p>
                    The 1.5-minute assumption is separate from observed staff
                    time. Leave an unknown input blank.
                  </p>
                  <div className="input-grid">
                    {(Object.keys(scenarioLabels) as (keyof Economics)[]).map(
                      (key) => {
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
                              onChange={(event) =>
                                updateField(key, event.target.value)
                              }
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
                      },
                    )}
                  </div>
                  <div className="presets">
                    <button
                      onClick={() => updateField("realization_rate", "40")}
                    >
                      Use 40% realization
                    </button>
                    <button
                      onClick={() => updateField("realization_rate", "25")}
                    >
                      Use 25% realization
                    </button>
                  </div>
                  <h3>Cost scope</h3>
                  <p>{packet.economics.cost_scope}</p>
                  {sources(packet.economics.source_refs)}
                  <p className="notice">
                    {criteriaMet
                      ? "Demo criteria are met for the requested scope. Modeled capacity value is still an assumption, not verified savings."
                      : "Demonstration criteria remain unmet or unknown. Modeled value does not override them."}
                  </p>
                </div>
                <section
                  className="calculation"
                  aria-labelledby="calculation-title"
                >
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
                    <output>
                      {money(economics.value_less_incremental_cost)}
                    </output>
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
                            .map(
                              (key: string) =>
                                scenarioLabels[key as keyof Economics],
                            )
                            .join(", ") +
                          ". The result is unavailable."}
                    </p>
                  )}
                  <p className="fine">
                    Cases × minutes ÷ 60 × hourly value × realization −
                    incremental cost.
                  </p>
                </section>
              </div>
            )}
            {stage === 2 && (
              <div className={connected ? "decision-layout" : "review-layout"}>
                <div>
                  {connected && (
                    <div className="brief-guidance">
                      <h3>Your decision</h3>
                      <p>
                        Choose an action, explain why it fits this scope, then
                        add a reconsideration condition, owner and review date.
                      </p>
                      <p>
                        Your fields update the brief as you type; scenario edits
                        update its value summary. Typing does not run an AI
                        review or adopt the assessment.
                      </p>
                      <p>
                        <strong>Save local draft</strong> stores a valid record
                        in this browser. <strong>Export JSON record</strong>{" "}
                        downloads the prepared record. Re-save after edits.
                        After changing a scenario, review and update your
                        rationale or explicitly keep it for the new assumptions.
                      </p>
                      {isLive && (
                        <p className="notice">
                          {reviewAvailable
                            ? "Export before switching modes, requesting a new review or reloading. A live draft can only be restored while its exact run is still current."
                            : "You can keep editing. To save or export, finish the live review in Evidence or switch back to the authored example."}
                        </p>
                      )}
                      <details className="brief-save-help">
                        <summary>How saving and exporting work</summary>
                        <p>
                          Unsaved edits stay in this tab across views and cases.
                          Export includes evidence, assumptions, your decision
                          and retained local history. If browser storage fails,
                          the prepared export remains available and the failure
                          is shown.{" "}
                          {isLive
                            ? "A live export includes the accepted run. Browser storage cannot reactivate a previous run."
                            : "Reloading requires explicit restore of a matching saved draft, followed by review and re-save before export."}
                        </p>
                      </details>
                      <button
                        type="button"
                        disabled={!reviewAvailable || !inputsCurrent}
                        onClick={() => {
                          if (
                            Object.values(decision).some((value) =>
                              value.trim(),
                            )
                          )
                            setAdoptConfirm(true);
                          else adoptRecommendation();
                        }}
                      >
                        Use {isLive ? "live" : "authored"} recommendation
                      </button>
                      {adoptConfirm && (
                        <div
                          className="notice"
                          role="group"
                          aria-label="Confirm recommendation replacement"
                        >
                          <p>
                            Replace your action, rationale and reconsideration
                            condition with the {isLive ? "live" : "authored"}{" "}
                            assessment? Your existing owner and date will be
                            kept.
                          </p>
                          <button type="button" onClick={adoptRecommendation}>
                            Replace with {isLive ? "live" : "authored"}{" "}
                            recommendation
                          </button>{" "}
                          <button
                            type="button"
                            onClick={() => setAdoptConfirm(false)}
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                      {adoptionMessage && (
                        <p role="status">{adoptionMessage}</p>
                      )}
                      {undoAdoption && (
                        <button
                          type="button"
                          onClick={() => {
                            setDecision(undoAdoption.decision);
                            setRationaleState(undoAdoption.rationaleState);
                            setRationaleScenario(
                              undoAdoption.rationaleScenario,
                            );
                            setRestoreNotice(undoAdoption.notice);
                            setUndoAdoption(null);
                            setAdoptionMessage(
                              "Your previous human draft was restored.",
                            );
                            dirty();
                          }}
                        >
                          Undo adoption
                        </button>
                      )}
                    </div>
                  )}
                  <div className="draft-controls">
                    {hasDraft && (
                      <>
                        <button onClick={restore}>Restore stored draft</button>
                        <button onClick={clearDraft}>
                          Clear stored draft and history
                        </button>
                        <p className="fine">
                          Restoring replaces the current form with the stored
                          draft.
                        </p>
                      </>
                    )}
                  </div>
                  {restoreNotice && (
                    <p className="notice" role="status">
                      {restoreNotice}
                    </p>
                  )}
                  {undoRestore && (
                    <p className="notice">
                      Previous edits are available.{" "}
                      <button
                        type="button"
                        onClick={() => {
                          setDecision(undoRestore.decision);
                          setFields(undoRestore.fields);
                          setRationaleState(undoRestore.rationaleState);
                          setRationaleScenario(undoRestore.rationaleScenario);
                          setRestoreNotice(undoRestore.notice);
                          setUndoRestore(null);
                          dirty();
                        }}
                      >
                        Undo restore
                      </button>
                    </p>
                  )}
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      save();
                    }}
                    noValidate
                  >
                    {errors.length > 0 && (
                      <div
                        className="notice error-summary"
                        role="alert"
                        aria-label="Decision validation errors"
                        tabIndex={-1}
                        ref={errorBox}
                      >
                        <strong>Review these fields</strong>
                        <ul>
                          {errors.map((error) => (
                            <li key={error.field}>
                              <button
                                type="button"
                                className="source-link"
                                onClick={() => {
                                  if (error.field === "economics") navigate(1);
                                  else
                                    document
                                      .getElementById(
                                        error.field === "action"
                                          ? "action-revise"
                                          : error.field,
                                      )
                                      ?.focus();
                                }}
                              >
                                {error.message}
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <fieldset>
                      <legend>Your next action</legend>
                      <FieldError
                        id="action-error"
                        message={errorFor("action")}
                      />
                      {(Object.entries(actionLabels) as [Action, string][]).map(
                        ([action, label]) => (
                          <label className="radio-choice" key={action}>
                            <input
                              type="radio"
                              name="action"
                              id={`action-${action}`}
                              aria-invalid={!!errorFor("action")}
                              aria-describedby={
                                errorFor("action") ? "action-error" : undefined
                              }
                              value={action}
                              checked={decision.action === action}
                              disabled={checks.blocked_actions.includes(action)}
                              onChange={() => updateDecision("action", action)}
                            />
                            <span>
                              {label}
                              {checks.blocked_actions.includes(action) && (
                                <span className="detail">
                                  Unavailable: demonstration criteria are unmet.
                                </span>
                              )}
                            </span>
                          </label>
                        ),
                      )}
                    </fieldset>
                    <div className="field">
                      <label htmlFor="rationale">Rationale</label>
                      <textarea
                        id="rationale"
                        aria-invalid={!!errorFor("rationale")}
                        aria-describedby={
                          errorFor("rationale") ? "rationale-error" : undefined
                        }
                        rows={4}
                        value={decision.rationale}
                        onChange={(event) =>
                          updateDecision("rationale", event.target.value)
                        }
                        required
                      />
                      <FieldError
                        id="rationale-error"
                        message={errorFor("rationale")}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="condition">
                        What would change your decision?
                      </label>
                      <textarea
                        id="condition"
                        aria-invalid={!!errorFor("condition")}
                        aria-describedby={
                          errorFor("condition") ? "condition-error" : undefined
                        }
                        rows={3}
                        value={decision.condition}
                        onChange={(event) =>
                          updateDecision("condition", event.target.value)
                        }
                        required
                      />
                      <FieldError
                        id="condition-error"
                        message={errorFor("condition")}
                      />
                    </div>
                    <div className="input-grid">
                      <div className="field">
                        <label htmlFor="owner">Next review owner role</label>
                        <input
                          id="owner"
                          aria-invalid={!!errorFor("owner")}
                          aria-describedby={
                            errorFor("owner") ? "owner-error" : undefined
                          }
                          value={decision.owner}
                          onChange={(event) =>
                            updateDecision("owner", event.target.value)
                          }
                          required
                        />
                        <FieldError
                          id="owner-error"
                          message={errorFor("owner")}
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="reviewDate">Next review date</label>
                        <input
                          id="reviewDate"
                          aria-invalid={!!errorFor("reviewDate")}
                          aria-describedby={
                            errorFor("reviewDate")
                              ? "reviewDate-error"
                              : undefined
                          }
                          type="date"
                          value={decision.reviewDate}
                          onChange={(event) =>
                            updateDecision("reviewDate", event.target.value)
                          }
                          required
                        />
                        <FieldError
                          id="reviewDate-error"
                          message={errorFor("reviewDate")}
                        />
                      </div>
                    </div>
                    <div className="action-bar">
                      <button
                        className="primary"
                        type="submit"
                        disabled={
                          draft.kind === "saving" ||
                          !reviewAvailable ||
                          rationalePending
                        }
                        aria-describedby={
                          rationalePending
                            ? "rationale-review-description"
                            : undefined
                        }
                      >
                        {draft.kind === "saving"
                          ? "Saving local draft…"
                          : "Save local draft"}
                      </button>
                      <button
                        type="button"
                        onClick={download}
                        disabled={
                          !saved || !reviewAvailable || rationalePending
                        }
                      >
                        Export JSON record
                      </button>
                    </div>
                    <p role="status" className="save-status">
                      {status}
                    </p>
                    {saved &&
                      "previous_records" in saved &&
                      Array.isArray(saved.previous_records) && (
                        <p className="fine">
                          {saved.previous_records.length} prior saved decisions
                          retained in the JSON export. Local history is
                          editable, not an audit trail.
                        </p>
                      )}
                    <p className="fine">
                      Stored only in this browser. Export includes synthetic
                      evidence, sources,{" "}
                      {isLive
                        ? "live findings and execution record"
                        : "authored findings"}
                      , demonstration checks, assumptions, and your decision.
                      Changes require another save.
                    </p>
                  </form>
                </div>
                {connected ? (
                  <BriefPreview
                    data={data}
                    liveNotice={liveNotice}
                    decision={decision}
                    fields={fields}
                    rationalePending={scenarioPending}
                  />
                ) : (
                  <aside>
                    <h3>Review snapshot</h3>
                    <dl>
                      <dt>Example</dt>
                      <dd>
                        {packet.packet_id} · {packet.packet_version}
                      </dd>
                      <dt>
                        {isLive
                          ? "Live model recommendation"
                          : "Authored recommendation"}
                      </dt>
                      <dd>
                        {reviewAvailable
                          ? actionLabels[review.proposed_action as Action]
                          : "No accepted live recommendation"}
                      </dd>
                      <dt>Demo criteria</dt>
                      <dd>{criteriaSummary}</dd>
                      <dt>Useful realization</dt>
                      <dd>{pct(parseScenario(fields).realization_rate)}</dd>
                      <dt>Modeled value less cost</dt>
                      <dd>
                        {money(economics.value_less_incremental_cost)} / month
                      </dd>
                      <dt>Assumption status</dt>
                      <dd>
                        {changed
                          ? isLive
                            ? "Edited local assumptions; live requests use the original packet scenario."
                            : "Edited since authored review; original review retained."
                          : isLive
                            ? "Original packet scenario."
                            : "Original authored scenario."}
                      </dd>
                      <dt>Next evidence</dt>
                      <dd>
                        {reviewAvailable
                          ? review.next_evidence.evidence_needed
                          : "Awaiting a checked live review."}
                      </dd>
                    </dl>
                    <h3>Unresolved questions</h3>
                    <ul>
                      {reviewAvailable &&
                        review.unresolved_questions.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                    </ul>
                    <p className="notice">
                      No funding or operational approval is executed.
                    </p>
                  </aside>
                )}
              </div>
            )}
          </section>
          {stage >= 0 && (
            <div className="action-bar">
              <span className="fine">
                {stage === 0
                  ? "Inspect the evidence before testing the investment assumptions."
                  : "Your edits remain available as you move between stages."}
              </span>
              {stage < 2 ? (
                <button className="primary" onClick={() => navigate(stage + 1)}>
                  {connected
                    ? stage === 0
                      ? "Continue to value scenario"
                      : "Continue to your decision"
                    : stage === 0
                      ? "Test assumptions"
                      : "Record decision"}
                </button>
              ) : (
                <button onClick={() => navigate(0)}>Return to evidence</button>
              )}
            </div>
          )}
          <footer>
            <span>
              Independent prototype · synthetic administrative workflow
            </span>
            <span>
              {isLive
                ? "Live review mode · human judgment remains required"
                : publicDemo
                  ? "Authored assessment · Drafts saved in this browser"
                  : connected
                    ? "Authored assessment · no live AI requests"
                    : presentation
                      ? "Authored example mode · no live requests in design preview"
                      : "Authored example mode · live review available by explicit request"}
            </span>
          </footer>
        </main>
      </div>
      <SourceDrawer
        packet={packet}
        reference={reference}
        onClose={() => setReference(null)}
      />
    </div>
  );
}
