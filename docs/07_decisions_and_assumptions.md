# Decisions and assumptions

This log separates established public rationale from our prototype choices. It is the place to change a product decision deliberately; do not silently change behavior in a component or prompt.

## Decisions made for this build

| ID | Decision | Reason | Revisit when |
| --- | --- | --- | --- |
| D01 | Commit to AI outcomes and investment decisions | Public Humana statements give a credible strategic rationale | The actual interview brief requires a different problem |
| D02 | One administrative case-summary workflow | A concrete unit makes quality, work, and economics inspectable | A real team supplies a better supported workflow |
| D03 | Evidence-review AI is a core requirement of the finished prototype | It is the specific AI contribution we want to evaluate | A simpler baseline performs equally well; disclose that result |
| D04 | Three stages: Review evidence, Test assumptions, Record decision | Organizes the task around the user's sequence | Usability work identifies a better sequence |
| D05 | Use structured synthetic packets first | Makes scenarios reproducible and keeps preparation feasible | Authorized real data becomes available |
| D06 | Use direct packet context before a vector database | The initial corpus is small and selected | Relevant context exceeds budget or retrieval becomes a measured problem |
| D07 | Code owns arithmetic, schemas, fixed gates and local state | These operations must not depend on model wording | A specific domain need warrants a different method |
| D08 | One targeted correction at most in the initial model workflow | A bounded, testable effort budget | Matched-budget evaluation shows a different strategy is better |
| D09 | Separate authored example mode from live model mode | Makes the foundation useful without misrepresenting execution | Never remove this distinction; retain provenance |
| D10 | No universal confidence score or opaque investment ranking | The available evidence cannot calibrate such a score | Appropriate data and validation support a narrowly defined probability |
| D11 | A human records the decision; the application does not execute funding | The product supports judgment and accountability | A separately authorized workflow defines consequential actions |
| D12 | Next.js + React + TypeScript is the suggested implementation target | Provides a UI and server route in one familiar web project | The selected builder already has a suitable supported stack |

## Explicit assumptions

| ID | Assumption | How it is represented |
| --- | --- | --- |
| A01 | The AI PM prepares a review with operations/finance | Role labels, no fictional named Humana employees |
| A02 | A prepared evidence packet can represent the decision | Source spans and typed metrics; ingestion joins are simulated |
| A03 | The supplied business criteria are useful for a demo | `illustrative: true`, fixed config, visible policy description |
| A04 | The economic inputs are assumptions | `evidence_status: assumed`, formulas and included cost scope |
| A05 | Source authority is simulated | Metadata labels and version checks; no claim of enterprise authorization |
| A06 | A short paper-based evaluation can expose useful failures | Starter cases, no claimed production error rate or ROI |
| A07 | The existing process would benefit from this particular interface | Value hypothesis to test with reviewers; not needed to begin the prototype |

## Changes from the earlier kickoff

- The strategic theme is treated as sufficiently supported for this case study. Internal discovery now refines fit and integration.
- Evidence review moves from optional explanatory polish to a required AI capability for the finished prototype.
- Five conceptual views are organized into three stages; source inspection and the next-evidence panel sit inside those stages.
- Metric definitions now explicitly distinguish observed quality (`successful / observed`) from coverage (`observed / eligible`). Both must be shown; unresolved cases remain in coverage and policy checks.
- The fixed demo gates are encoded separately from packet content. They do not prove causal benefit or statistical significance.
- Example reviews remain authored interface fixtures. They are not substitutes for model evaluation.

## Change discipline

When changing a decision, record the reason, affected requirement IDs, schema/policy/prompt version, and affected tests. Preserve the original packet and run record used for any already-reported result. Keep a reusable development/regression set distinct from final acceptance evidence. Once acceptance cases guide prompt changes, mark them reused or replace them.

## December 1, 2026 — first application path

The implementation request contained an unfilled additional-ideas placeholder. Proceed with the existing product scope and record no invented features. Use a separate Next.js/React/TypeScript package under `web/` and reuse root core/contracts. Deliver B01–B03 plus the authored regression subset of B06/B07 so the three stages lead to a local decision. Keep B04/B05 live review and repair next; do not interpret the authored path as model evaluation. Restrict the initial loader to quality-regression; additional packets and per-packet switch behavior follow in B08. No publication or deployment is included.


## December 1, 2026 — B04/B05 boundary and delegation

Use two bounded implementation workers after a lead-owned contract and read-only code mapping: server/provider/endpoint versus interface/request/record flow. Keep contracts, packages, task state and integration with the lead; reuse a slot for read-only integrated review. This is development parallelism, not a change to the product's single-reviewer architecture.

Choose one opt-in OpenAI Responses adapter with native fetch and existing Ajv/core checks. A provider abstraction here is a single injectable function for deterministic fault tests, not a multi-provider framework. Bound each request to two calls, a shared 30-second server deadline and 4,000 output tokens per call. Those budgets are prototype choices, not measured optimal settings or a dollar authorization. No actual provider execution is included in the current spending authorization.

Preserve authored record v1, its original content digest and the same packet storage key. Extend live v1 records with an explicitly identified accepted run and retain mixed local history. A reloaded historical run is insufficient to restore a current live decision; without durable server run persistence it stays historical. This avoids trusting local model/provenance edits at the cost of requiring a current matching live run to restore its input fields. An exported snapshot remains useful historical evidence, not an immutable audit record.

### Local aggregate review · December 17

The synthetic packet contract cannot truthfully describe a visitor's measurements. Keep the original server allowlist and provider contracts unchanged. Accept a limited, validated measurement set in the browser and reuse the domain aggregations and demonstration gates. Staff work is part of every custom comparison. The large supported counts exposed two threshold tolerances that could permit expansion just below a required floor or just beyond a decline limit. Use the unrounded quality rate and compare whole percentage-point limits by cross-multiplying integer counts. The cited historical observations and their revision bindings are unchanged.

Use in-memory state and deliberate JSON export. The cost is loss of custom work on reload. This avoids placing a visitor's files in a shared service or silently storing them on the device. Any later external inference requires a separate data-handling decision.

### Optional pilot analysis

Use the existing visitor function and spending journal for a single opt-in quality comparison. A projection limited to counts and case mix makes consent concrete and keeps the private study out of the model context. It also prevents interpretation of the business objective, staff work or realized return. Keep these with the human reviewer. The approved example allowlist remains unchanged. The server rebuilds its own quality metrics and checks the four citations. Inspect claim support separately.
