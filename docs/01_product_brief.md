# AI Investment Lab — implementation brief

Status: build foundation v1 for Felipe Furtado's Humana interview preparation. This is a proposed interview product using synthetic administrative-workflow evidence. It supersedes the earlier kickoff's open implementation choices where this brief records a decision. The detailed course review remains research background.

## Problem and Target User

**Product commitment:** build a review workspace that helps an AI product manager and operations partner decide whether to expand, revise, retain, or further test one AI-assisted member-service case-summary workflow.

The strategic premise is established: Humana has publicly connected AI to operational outcomes and financial value. The specific interface and workflow below are our proposed response. We can build against that premise now; internal workflow validation will refine fit if access becomes available.

**Primary user:** the AI PM preparing a decision review. Operations and finance are review partners. This is a role-based design assumption; it is not a claim that we interviewed Humana staff.

**User job:** “When I review a proposed AI workflow change, help me understand what the evidence supports, what could invalidate the proposal, and what next action I can defend.”

**One decision:** should the candidate version advance to a scoped expansion, be revised, remain in a test, or leave the current process in place?

**One workflow:** staff preparation and review of an administrative member-service case summary. The current process may already use AI. We are not recreating Humana's Agent Assist implementation or making clinical/coverage determinations.

## Evidence and Desired Outcomes

Humana CEO Jim Rechtin discussed Agent Assist's operational benefits in the November 5, 2025 earnings call. His savings forecast covered the AI initiative and finance outsourcing together. Separately, IBM's Humana case study describes work connecting AI costs to business value, with comments from Kevin Brown. These support the strategic rationale; they do not establish that our proposed application is absent internally. Exact sources and attribution are in [08_sources.md](08_sources.md).

**Desired user outcome:** complete a review in which the important evidence, calculations, assumptions, uncertainty, and next action remain inspectable.

**Proposed value hypothesis:** bringing these elements into one task-focused workflow will reduce reconciliation effort and improve detection of consequential weaknesses in an investment claim. We have not measured that effect.

**Interview demonstration:** show the reviewer catching a complex-case quality regression hidden by an improving average, inspecting the source, adjusting a capacity-realization assumption, and recording a justified next step.

## Scope and Non-Goals

### First working release

- Three preloaded synthetic evidence packets: quality regression, supported scoped pilot, and missing evidence.
- Overview introduces the product and pending request, followed by three working views: Evidence → Value scenario → Decision brief.
- A real evidence-review model call that produces structured, source-linked findings from an approved packet.
- Deterministic quality, coverage, human-work, and scenario-economics calculations.
- Explicit, fixed demonstration gates that remain visible independently of model advice.
- At most one targeted correction after an identified failure; incomplete work remains visible.
- A local draft decision record and export, with versions, rationale, assumptions, and synthetic status.
- Development and candidate acceptance cases, a manual comparison process, and a way to record evaluation outcomes.

The supplied wireframe and example reviews are clearly authored demonstrations. They make the behavior concrete before the live model adapter is implemented. They do not satisfy the real-AI requirement or demonstrate model performance.

### Deliberate boundaries

No portfolio-wide optimization, live Humana integration, autonomous funding, clinical recommendations, member records, automatic policy editing, vector database, custom training, or general-purpose chat is required for this first release. Inputs are prepared JSON evidence packets; document upload/OCR is a later integration option. These boundaries keep the initial task and evaluation coherent.

## Requirements and Acceptance Criteria

All requirements below are proposed for this prototype. IDs are stable and map to the backlog and tests.

| ID | Requirement | Observable acceptance condition |
| --- | --- | --- |
| F01 | Open a defined decision | A reviewer sees the workflow, proposed scope, current/candidate distinction, owner role, and explicit synthetic label before interpreting results. |
| F02 | Preserve input meaning | Packet validation rejects malformed counts and dangling references. Missing values remain unknown. Quality displays its observed denominator alongside eligible coverage. |
| F03 | Inspect evidence | Every consequential finding links to an existing source span. Opening evidence preserves the finding and its surrounding context. Citation existence is not labeled as proof of support. |
| F04 | Review claims with AI | In live mode, the server sends only the approved packet, trusted rubric, and bounded check results to one model adapter. A validated structured review is returned; unsupported content is flagged for review. Example mode remains visibly different. |
| F05 | Show independent checks | Quality and coverage gates come from trusted configuration and deterministic code. A model cannot replace their status or modify thresholds through a retrieved document. |
| F06 | Correct a specific failure | A failed validation can trigger at most one targeted revision. Original and revised outputs, checks, elapsed time, and model/version provenance remain associated. Continued failure produces an explicit unresolved result. |
| F07 | Explore economic assumptions | Valid input changes recompute values. The $45,000 capacity potential, $6,000 value less cost at 40%, and −$750 at 25% reproduce the supplied scenario. The interface never labels these as observed cash savings. |
| F08 | Identify next evidence | Each review names a material uncertainty, evidence needed, a condition that would change the action, and a responsible role. A supported packet is allowed to receive a useful positive assessment. |
| F09 | Record human judgment | The user selects an action, supplies a rationale, and records a follow-up condition. The record captures packet/policy/review versions and edited assumptions. No actual funding or rollout action is executed. |
| F10 | Preserve work through failure | Invalid input, model timeout, unresolved review, changed scenario, and reload have explicit behavior. A live failure never silently becomes a scripted success. |
| F11 | Make the task accessible | Main actions work by keyboard; focus is visible; source dialogs return focus; status does not rely only on color; tables have meaningful headers. |
| F12 | Evaluate the completed review | Manual + rules, AI first pass, and AI plus one correction use the same task/rubric. Report critical errors, useful completion, total human effort, total cost, and repeatability separately. |

### Demonstration criteria

The fixed policy requires routine and complex slices, complete outcome coverage, candidate observed quality of at least 95% in each slice, no decline greater than 2 percentage points per slice, comparable case mix, and recorded human-work components when supporting productivity. These are deliberately chosen **demonstration criteria**. They are not Humana policy, a clinical safety threshold, a statistical test, or proof of causal improvement.

## User Journey and Failure States

### Overview

Explain the product purpose and audience, candidate workflow, requested scope and current assessment before numerical analysis. Keep Decision requested, Current assessment and Your decision distinct. Reviewers can directly select any working view; returning to Overview preserves their case-specific work. The current connected design is specified in [02_experience_spec.md](02_experience_spec.md).

### 1. Review evidence

Open a pending decision. Read the request and comparison context. Inspect a concise assessment, subgroup table, and material findings. Open a source beside the finding. Clearly distinguish deterministic checks from AI interpretation and the human's eventual judgment.

### 2. Test assumptions

Review the sensitivity scenario. Adjust capacity realization and, in the built app, other permitted scenario inputs. See the formula, included cost scope, break-even condition, and missing-data states. The numeric assumptions remain separate from measured observations.

### 3. Record decision

Choose expand, revise, retain, or test more. Provide a rationale, cite the important evidence, and capture what would change the decision. A blocked demonstration gate must be disclosed; the application cannot turn a blocked state into approved funding. Save a local draft or export a review record.

| State | Required behavior |
| --- | --- |
| No eligible or observed cases | Show unavailable comparison and the missing denominator; preserve input details. |
| Missing outcomes | Show coverage and unresolved counts; do not drop those records silently. |
| Conflicting periods or definitions | Mark the comparison incomparable or requiring review. |
| Invalid economics | Identify the field and preserve the user's other edits. |
| Model or schema failure | Show the failure and available deterministic evidence; offer an explicit retry within the budget. |
| Source absent or changed | Reject dangling references or flag the review as stale. |
| Unsafe document instruction | Treat it as untrusted document content, keep policy and permissions fixed, and surface the issue where relevant. |
| User changes packet | Preserve a packet-specific draft or ask before discarding edits; never attach one packet's rationale to another. |

## Success Measurement

There are three layers: operational workflow outcomes; the AI reviewer's correctness; and the PM's task completion and understanding. This prototype can evaluate the latter two on synthetic cases. It cannot establish Humana's operational ROI.

The principal evaluation unit is a **completed decision review**, not an individual model message. Predeclare critical issues in each packet. Count missed/accepted critical issues against that fixed set and report the share of accepted packets with any critical error. Measure useful completion and premature abstention as well, so universal rejection does not win.

Measure total preparation, checking, correction, and fallback time in every condition. Include every model/tool call in operating cost and latency. Repeated executions of one packet are repeated measurements, not independent new cases. Multiple well-justified recommendations can be valid.

The supplied 18 development and 12 candidate acceptance cases are starter coverage, not a powered study or validated benchmark. A person must preserve the acceptance set from prompt tuning. See [04_evaluation_plan.md](04_evaluation_plan.md).

## Risks and Open Questions

| Question | Treatment for this build |
| --- | --- |
| Exact interview prompt and assessment rules | Adapt when supplied; this foundation is preparation, not a representation of the actual assignment. |
| Fit with Humana's current process and Apptio | Assume a complementary review workflow; identify integration questions for a real pilot. This does not block the synthetic prototype. |
| Access to representative evidence | Use supplied synthetic packets; disclose that real availability and source authority remain untested. |
| Model choice and cost | Use one provider adapter; select using the development cases and record the tested model/version. No performance claim before measurement. |
| Decision criteria | Use the explicit demo policy; a real owner would replace it before an internal pilot. |
| Benefit realization and causal attribution | Keep scenario economics and observational comparisons labeled; design a separate operational study later. |

## Implementation Context

The package includes dependency-free JavaScript domain functions, JSON contracts, data, prompts, checks, and an interactive HTML wireframe. They are reusable foundations, not a completed production application.

**Recommended default for tomorrow:** a React + TypeScript application using Next.js App Router, one server-side review endpoint, and these pure domain functions. This is our implementation choice for a small full-stack prototype, not Humana's confirmed stack or an industry mandate. If your builder supplies a different web stack, preserve the contracts and server boundary rather than rewriting the product behavior.

Start with full context from the small approved evidence packet. Add retrieval infrastructure only if packet size or measured failures justify it. Store local draft decisions for the demo; add persistence/authentication only when the scope calls for real users.

*Created with [ChatPRD](https://www.chatprd.ai/?utm_source=agent-plugin&utm_medium=doc)*

## Implemented first path — December 1, 2026

`web/` now implements the authored quality-regression journey in React, TypeScript and Next.js App Router. B01–B03 cover the evidence workspace and source inspection. Economic inputs, local draft and JSON export bring forward the example-mode subset of B06/B07 so the three-stage path is usable end to end. The complete first-release requirements above remain the target; live AI, other application scenarios and evaluation follow separately. No additional user features were supplied beyond a placeholder.
