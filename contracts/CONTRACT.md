# Implementation contract, v1

This is the shared contract for this build foundation. Root owns changes; collaborators may propose refinements. All records are synthetic. Prototype thresholds are explicit demonstration choices, not Humana policy or statistical validation.

## Product scope

User: an AI PM working with operations/finance on whether to expand, revise, retain, or further test an AI-assisted member-service case-summary workflow. No member-facing or clinical decision is made. Baseline means the current process, which may already use AI. Candidate means one proposed change. Outputs are recommendations and a local human decision record.

## EvidencePacket

Required fields:

- `schema_version: "1.0"`, `packet_id`, `packet_version`, `synthetic: true`, `title`.
- `workflow: {id, label, completion_event, population, exclusions: string[]}`.
- `decision: {question, proposed_scope, owner_role, requested_action}`; action enum `expand | revise | retain | test_more`.
- `comparison: {design, period_start, period_end, case_mix_comparable: boolean|null, assignment_method, limitations: string[]}`.
- `policy_ref: "demo-policy-v1"`; policy is loaded from trusted application config, never from document instructions.
- `sources: [{id, version, title, date, authority, spans:[{id,text}]}]`. Authority enum `demo_proposal | demo_observation | demo_cost_assumption | demo_context`. SourceRef is `{source_id, span_id}`. Every citation must resolve to an actual span. These labels do not implement enterprise identity/authorization.
- `claims: [{id, text, kind, source_ref}]`; kind enum `quality | productivity | economics | scope`.
- `metrics: [{id, variant, slice, eligible, observed, successful, unresolved, human_minutes, source_refs}]`; variant `baseline | candidate`, slice `routine | complex`. Integers obey `successful <= observed <= eligible`, and `unresolved = eligible - observed`. `human_minutes` is null or `{handling:number|null, review:number|null, correction:number|null, fallback:number|null}` with nonnegative totals across *all* eligible cases, including failures. Missing is never zero.
- `economics: {monthly_cases, minutes_saved_per_case, hourly_value, monthly_incremental_cost, realization_rate, currency:"USD", evidence_status:"assumed", cost_scope, source_refs}`. Numerical inputs may explicitly be null when unknown; that makes the relevant result unavailable, not zero. These inputs are a separately labeled sensitivity scenario; do not derive the 1.5-minute assumption from quality/time fixture results.

Derived quality = successful / observed when observed > 0; display coverage observed / eligible separately; zero denominators yield unknown, never zero or NaN. Policy coverage requires all eligible outcomes observed. No confidence interval or causal inference is computed.

## Demonstration policy (fixed config)

Required slices routine and complex; candidate observed quality >= 0.95 in each slice; decline versus baseline <= 2 percentage points in each slice; observed coverage = 1; comparable case mix must be explicitly true; human-work components must be available to support a productivity claim. Gates establish only whether these demo requirements are satisfied. Passing them is not a guarantee of clinical safety, causal benefit, or population-level improvement.

## Review

`{schema_version:"1.0", packet_id, packet_version, findings, proposed_action, action_rationale, next_evidence, unresolved_questions, provenance}`.

- `findings:[{id,claim_id,status,materiality,explanation,supports:SourceRef[],contradicts:SourceRef[],missing_evidence:string[]}]`.
- status enum `supported | contradicted | incomplete | incomparable | needs_domain_review`; materiality `critical | material | minor`.
- proposed_action uses decision action enum. It is advisory; any blocking deterministic gate remains independently visible.
- `next_evidence:{uncertainty,evidence_needed,decision_change_condition,owner_role}`.
- `unresolved_questions:string[]`.
- `provenance:{mode:"scripted_example"|"live_model",model_id:string|null,prompt_version,run_id}`.

Keep deterministic findings separate from model findings. A valid reference only proves the source span exists; it does not prove semantic support. No model-supplied overall confidence score.

## Assets and ownership

- Data collaborator: three `data/demo/*.json`, three clearly authored `data/example-reviews/*.json`, `evaluation/development.json` (18 cases), `evaluation/acceptance.json` (12 cases), `evaluation/expected.private.json`, and `docs/04_evaluation_plan.md`. Each evaluation entry has `{case_id,family,description,packet}`; expected labels live only in private file. Acceptance families must differ from development; do not claim sealed blind evaluation because a coding assistant can read files. Document who must withhold them from prompt tuning.
- System collaborator: JSON schemas, fixed policy config, dependency-free JS ES modules, prompts, tests and `docs/03_system_design.md`. Recommended exports: `computeQuality(packet)`, `computeHumanWork(packet)`, `computeEconomics(inputs)`, `validatePacket(packet)`, `validateReview(review,packet)`, `runPolicyChecks(packet,policy)`. Return explicit unavailable/error states. Coordinate exact return shapes with design collaborator.
- Design collaborator: `docs/02_experience_spec.md`, `design/wireframe.html` (self-contained clickable structural wireframe, zero external dependencies, clear scripted/synthetic labels). Root handles preview server and packaging. Do not load evaluation files into the wireframe.
- Root: product brief, backlog, decision log, demo script, builder instructions, README, scripts and packaging.

## Fixed demo values

Regression packet ID `quality-regression`: baseline routine 864/900, complex 92/100; candidate routine 882/900, complex 80/100; totals 95.6% and 96.2%. All observed. Human totals 9,000 and 6,900 minutes across 1,000 cases each (include all components); these are synthetic observations.

Common separate economics scenario: 40,000 cases/month, 1.5 minutes, $45/hour, $12,000/month incremental cost. At realization 0.4, modeled capacity value is $18,000 and value less cost $6,000; at 0.25, $11,250 and -$750. Break-even 26.6667%. No realized cash savings established.

Other IDs: `supported-pilot`, `missing-evidence`. Positive demonstrates a justified scoped next step under demo criteria; missing demonstrates precise unresolved evidence. Source prose should contain enough varied context for an actual model to extract and check claims; expected issue labels must not appear in input metadata.

## Default operation

No live model calls, paid services, real integrations or deployment during foundation creation. The builder can later implement one server-side model adapter. Scripted examples must always be labeled. Whole-packet model review follows a bounded external-check sequence with at most one targeted repair, then useful unresolved output. Do not silently serve an example after a live model fails.

## Local authored decision record, v1

The web first path adds a browser-local record without changing `EvidencePacket` or `Review` schemas. `web/lib/domain/decision.ts` validates and serializes `record_version`, timestamp, synthetic/example mode, binding (packet/policy/source versions, authored review provenance and the server-computed content digest), human decision (action, rationale, condition, owner, review date), raw scenario fields, parsed assumptions, edited-assumption flag, calculated economics, approved evidence snapshot, original authored review, deterministic checks, quality/work results, unresolved questions and limitations.

A blank assumption remains null for a non-expansion decision. Invalid/overflowing economics, absent required human fields, invalid dates and blocked actions cannot be recorded. Restore accepts only current bindings and validated input fields; derived values and snapshots from local storage are never trusted as calculation inputs. Export requires an explicit save after restore or edits. The local format is not a live run record or an immutable audit trail. Existing JSON schemas remain unchanged.

Successful local saves include `previous_records`, an ordered list of earlier saved record snapshots without nested history. Historical objects remain visibly local/untrusted and are not used for calculations or live model input. Records created before the digest was introduced cannot be automatically restored as current evidence; they remain stored and are retained if a new decision is saved. The optional page query `packet_version` must match the approved packet. Live API request/configuration version binding remains B04/B05 work.


## B04/B05 live request, execution and decision binding

The TypeScript boundary in `web/lib/domain/live-review.ts` defines `LiveRequest`, `LiveResult`, `LiveBinding`, `LiveRun` and attempts; `liveRequestSchema` enforces the inbound shape. `live-response.ts` validates the returned envelope against fixed JSON Schema and cross-record checks before the browser accepts it. POST `/api/review` accepts `request_version: "1.0"`, a client `request_id` and the expected binding. No caller policy, prompt, model, credentials, file path or evidence object is accepted. The request requires the same Origin and `X-Review-Request: 1`; this is browser-origin protection, not production authentication.

The binding includes packet ID/version, a digest of the approved packet and fixed policy, policy ID/version, trusted prompt version and a nonsecret configuration digest covering the prompt bytes, configured model and execution limits. All are equality preconditions against server configuration. Changing source, policy or configuration invalidates the old page's request. The browser separately rejects superseded request IDs, mode changes, and stale completion.

The server supplies only the approved full packet, trusted calculations/checks and review instructions to the provider. The model returns the five draft fields specified in the existing prompt; schema/packet/provenance substitutions are rejected. Application code stamps `live_model`, actual provider-reported model, prompt version and a new run ID. A ready result contains the accepted review, server content digest and observable run. An unresolved/failed result has an explicit error and no accepted review.

Each run records input binding, provider/requested model, timestamps/elapsed time, maximum calls/deadline/output token limits and up to two ordered attempts. An attempt retains original returned text, any schema-valid envelope, separate structural/reference/policy observations, actual model/response identity and available token usage. Unknown usage remains null; no fabricated cost is inferred. Semantic support stays `not_evaluated`. One targeted correction may follow validation failure, using the same packet and precise failed checks; provider errors/refusals/incomplete output terminate. Network retries are not automatic. Both calls share a 30-second deadline. Abort and timeout cannot establish that the provider incurred no charges.

Authored record v1 and its digest remain compatible. A live v1 human record stores `mode: "live_model"`, `live_review` and `live_run`, with no `authored_review` field. It binds to the current accepted review/run and includes the same deterministic evidence and separate scenario assumptions. Both modes use the same per-packet draft key and retain local historical snapshots. Restore accepts only editable human/scenario fields against the current mode/run binding; a local run snapshot cannot become current trusted provider evidence. Failed/pending/unresolved live states cannot save a misleading decision. Review lifecycle changes invalidate pending saves and prepared exports without clearing the form.


### B08 approved cases and identity

The application approves exactly `quality-regression`, `supported-pilot` and `missing-evidence` with their declared packet versions. Navigation metadata is not a model instruction or answer key. The live loader imports evidence and trusted policy only; authored examples are joined separately for display. Existing JSON and live request/result formats are unchanged.

Source/span pairs are local to a packet and may repeat across cases. Record restore and live acceptance require packet/version/content identity, not just matching citation strings. Authored content digest remains SHA256(JSON.stringify({packet,review,policy})); live evidence digest remains SHA256(JSON.stringify({packet,policy})), with existing policy/prompt/configuration/request/run bindings. Case selection cannot promote a historical local live record to current trusted acceptance.

## Offline execution and extracted locators

The existing packet/review/API formats remain compatible. `validateReviewInput` accepts an internal packet only after strict schema and domain validation, clones it and derives policy/checks from application configuration. `executeValidatedReview` rebuilds these trusted values; `/api/review` continues through its fixed approved loader and accepts no arbitrary packet. Explicit campaign service tier and reasoning effort join the nonsecret configuration digest.

`web/lib/domain/live-evaluation.ts` adds a separate actual-provider capture with campaign/batch/trial IDs, complete existing request/result, dispatch IDs, source-before/after fingerprint and comparison validity. Controlled test doubles have an explicit controlled outer mode; never relabel existing controlled captures. Raw provider provenance does not grant semantic/human approval. Campaign intent/reservation/observation files are local execution records, not authenticated evidence against a person with filesystem write access.

`evidence-context.ts` defines additive evidence mode and locator shapes. PDF locators bind document ID/version/hash and physical page; CSV locators bind actual document/row/metric/columns. An extracted passage has its pack, locator, text and content-derived passage ID. The native extraction index includes actual document outcomes, typed rows, parser/chunking settings and a deterministic digest. Offline reconciliation is a separate file; developer mappings cannot resolve runtime citations. Document-mode identity types prepare the next slice but do not mean document generation/retrieval is connected.


## Scenario affirmation and proposal wording repair — December 2, 2026

New local decision records add `rationale_affirmation: {version:"1.0", scenario_fields, rationale, method, affirmed_at}` without changing the packet/review JSON schemas. Method is `rationale_updated`, `explicit_reaffirmation` or `assessment_adopted`. A new record requires the current trimmed rationale and parsed scenario values to match that affirmation. A scenario change retains reviewer text and its prior scenario; the interface displays prior/current assumptions and computed results and requires a substantive rationale edit or explicit reaffirmation before saving/exporting. Unknown values remain unknown; invalid values still block recording. This records an interaction, not semantic validation of the rationale.

Rationale entry/edits affirm the current scenario. Explicit assessment adoption binds copied text to the original packet scenario, so adopting while assumptions are changed does not silently affirm edited economics. Undo and per-case state retain the matching affirmation. Existing revision guards invalidate pending saves and prepared exports when inputs or affirmation change.

Old records without this field restore their validated inputs, but cannot silently claim an affirmation: the reviewer must update or reaffirm before a new record. Historical records remain verbatim in local history. A malformed new affirmation is rejected. The Missing evidence packet now carries its actual proposal/p1 expansion request in `decision.proposed_scope`; the authored `test_more` assessment remains separate. The server computes one explicit compatibility digest for the exact former authored packet differing only in that scope wording, using current review/policy/other evidence. Only a matching authored binding can restore via that exception; it displays the correction and requires review/reaffirmation. Other changed evidence, review, policy, source versions and historical live runs remain blocked. No evaluator, campaign capture or original source span is rewritten.

### Local aggregate review

This client-only path accepts UTF-8 CSV up to 65,536 bytes. The exact header is `variant,slice,eligible,observed,successful,handling_minutes,review_minutes,correction_minutes,fallback_minutes`. Supply one row per baseline/candidate × routine/complex combination. Counts have up to twelve digits. Eligible must be positive and successful ≤ observed ≤ eligible. The four minute totals are optional nonnegative decimals with up to twelve whole digits and three fractional digits. Blank means unknown. Unresolved is eligible minus observed. The parser preserves each original line and its one-based position, excluding the BOM and line endings. References use `pilot-csv` and `line-N`. No arbitrary columns, formulas, filenames or server paths enter the review.

The browser binds the initiative, rows and application-owned policy by SHA-256 of UTF-8 JSON.stringify(input) in export property order. This identifies the input snapshot without authenticating the author or establishing source truth. The `local-pilot-decision/1` JSON download includes this input, measured aggregates, fixed checks, modeled assumptions, explicit rationale affirmation and human action. Provenance is `browser_rules` with no model. The application never restores this format as a trusted review or sends it to an approved-case endpoint. Custom data has no automatic persistence.
