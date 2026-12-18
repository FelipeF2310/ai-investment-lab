# System design and implementation handoff

## The implementation boundary

The repository contains a three-case authored application in `web/`, shared validation/calculations, fixed demonstration rules and synthetic evidence. The B04/B05 implementation adds an opt-in server-side evidence reviewer using the supplied prompt and response contract; a real authorized provider run remains outstanding. It does not authenticate an enterprise user, connect to Humana, or execute an investment decision. The [development agent workflow](12_agent_development.md) and [verification harness](13_verification_map.md) help build and check the software; they are separate from this product runtime.

The main flow is a prescribed application workflow. AI interprets source material and explains evidence; ordinary code owns arithmetic, input constraints, policy checks, identities and termination. A PM reviews the result and records a decision. This division is informed by [Sutton's procedural-versus-dynamic agent discussion, slides 22–29](https://rdi.berkeley.edu/adv-llm-agents/slides/Code%20Agents%20and%20AI%20for%20Vulnerability%20Detection.pdf), but its usefulness here still needs evaluation.

| Component | Implemented now | Remaining implementation |
| --- | --- | --- |
| Evidence packets | Three approved synthetic packets; fixed registry and source viewer | Actual provider and human evaluation remain separate |
| Contracts | Core cross-record checks plus strict Ajv validation at the web server boundary | Apply contracts at the new live request/response boundary |
| Calculations | Shared ES modules, typed web adapter and connected UI calculations | Preserve the same semantics when adding live results and other cases |
| Demonstration rules | Fixed versioned policy loaded by the server, with explicit pass/fail/unknown gates | Bind the live run to the trusted policy/configuration |
| Review text | Authored default plus opt-in provider/UI boundary with trusted provenance | Authorized live-provider smoke evidence |
| Correction | One checked correction, both outputs retained, deterministic failure tests | Actual model behavior and measured correction usefulness |
| User decisions | Authored/live content-bound drafts, original/repaired attempts, guarded saves and local history | Durable server history/authentication remain out of scope; no operational approval authority |
| Evaluation | Development and candidate acceptance cases, scoring plan and blank results template | Actual model runs and evidence-based human scoring |

## Data and trust boundaries

`contracts/CONTRACT.md` is the field-level agreement. `contracts/evidence_packet.schema.json` and `contracts/review.schema.json` implement its shape. The core additionally checks count relationships, unique IDs, dates, packet/version binding, source-reference resolution and coverage of claims.

The root schema validator implements only the subset used by these two schemas. The web server loader additionally compiles these fixed schemas with Ajv 2020-12 and ajv-formats for calendar dates; it neither coerces input nor removes unknown fields. The root validator is not a general-purpose JSON Schema engine. If the schemas gain other keywords, extend its supported subset deliberately or replace it with a maintained validator and rerun the same cases. Native JSON module imports and the tests were verified with Node 24.22.3. No runtime package dependencies are needed for the domain functions.

There are four distinct kinds of information:

1. **Application configuration:** fixed policy and permitted operations. Source text and model outputs cannot choose or rewrite it.
2. **Evidence:** proposal statements, observations and assumptions, with identity, dates and exact spans. Their presence and syntactic authority label do not authenticate them or prove their truth.
3. **Computed observations:** counts, quality/coverage rates, human work and scenario economics calculated from validated fields.
4. **Interpretations:** AI findings and human judgments about what the evidence means. Preserve their authorship and versions.

The server should resolve a packet by an allowed identifier, validate it, and retain its version and content digest for the run. Load `config/demo-policy-v1.json` from a fixed application path. Never accept a policy object, filesystem path, credential, endpoint, system prompt or tool definition from a document or the model. The current local setup demonstrates those boundaries; it does not supply production authorization or immutable audit storage.

## Core API

Import the public functions from `core/index.mjs`. No function performs network access or writes a file.

```js
import {
  validatePacket, computeQuality, computeHumanWork,
  computeEconomics, runPolicyChecks, validateReview, assessReview
} from './core/index.mjs';

const inputCheck = validatePacket(packet);
if (!inputCheck.valid) return { state: 'invalid_input', errors: inputCheck.errors };

const observations = {
  quality: computeQuality(packet),
  humanWork: computeHumanWork(packet),
  economics: computeEconomics(packet.economics),
  policy: runPolicyChecks(packet, applicationPolicy)
};
```

| Function | Return contract and interpretation |
| --- | --- |
| `validatePacket(packet)` | `{valid, errors}`; errors contain `path`, `code`, `message`. Structural validity plus explicit cross-field invariants. It does not assess semantic truth. |
| `computeQuality(packet)` | `status`, `rows`, `totals.baseline`, `totals.candidate`, `errors`, `interpretation`. Rows contain counts, `quality_rate` and `coverage_rate`. Missing variant totals are null. Status is available, partial, unavailable or invalid. |
| `computeHumanWork(packet)` | `status`, rows and variant totals, `difference_minutes_per_case`, errors and interpretation. Total minutes become null if any required component is missing. Known component sums remain separately labeled. |
| `computeEconomics(inputs)` | Status, released hours, potential/realized capacity value, value less incremental cost, break-even rate/status, missing fields and errors. Inputs are a separate assumption scenario. |
| `runPolicyChecks(packet, policy)` | `status: pass/hold/invalid`, gates, `blocked_actions`, errors and interpretation. Gates expose pass/fail/unknown, affected metric IDs and source references. |
| `validateReview(review, packet)` | Shape, packet/version binding, one finding per claim, existing citation spans and provenance constraints. Always states `semantic_support_checked:false`. |
| `assessReview(review, packet, policy)` | Combines review validation with explicit action constraints. `status` is ready_for_human_review, needs_correction or invalid_input. A proposed expansion cannot silently pass a failed/unknown gate. |
| `sourceIndex(packet)` | A map from source/span pairs to actual source and span objects; useful for the evidence drawer. |

`ready_for_human_review` means the checkable envelope and action constraints passed. It is not an endorsement of the evidence or recommendation. Reviewers must still assess whether sources support assertions and whether a proposed action is useful.

### Numerical semantics

- Quality is `successful / observed`; coverage is `observed / eligible`. Show both. Unresolved cases remain `eligible - observed`.
- No observations or no eligible cases produce null rates. Never format them as 0%, NaN or an apparent successful measurement.
- Aggregate rates use aggregate counts, not the unweighted average of subgroup percentages.
- Human work includes handling, review, correction and fallback across every eligible case. A null component prevents a complete total. A positive baseline-minus-candidate difference means less reported time, not proven causal savings.
- Monthly released hours are `monthly_cases × minutes_saved_per_case / 60`. Potential value multiplies by the assumed hourly value; realized capacity value additionally multiplies by the realization assumption. Subtract the disclosed incremental monthly cost to obtain modeled value less cost.
- All economic inputs are finite nonnegative numbers; monthly cases must be a safe integer and realization lies in [0,1]. Null means unavailable. Negative outputs such as modeled net value remain valid.
- Break-even is `monthly_incremental_cost / potential_capacity_value`. Zero potential value yields an undefined rate and `not_applicable`; a rate above 1 is `unattainable` within the allowed realization range. Invalid/overflowing calculations return explicit errors.
- Display rates as percentages and changes as percentage points. The configured 2-point decline boundary is inclusive; comparison uses a small floating-point tolerance, not a new business margin.
- `computeQuality` and `computeHumanWork` summarize supplied rows. The separate policy checks detect missing required slices. No function estimates statistical significance, confidence intervals, source freshness, sample representativeness or causal effect.

## Live review adapter: B04/B05 implementation

Use a small server endpoint to protect credentials and keep the policy under application control. `POST /api/review` accepts the request contract version, request ID and expected packet/policy/prompt/configuration binding. The server independently resolves its approved packet, fixed policy and configuration. The browser origin and explicit request header are checked; this is not enterprise authorization. The static preview remains authored-only.

The model receives the trusted `prompts/evidence_review.md`, the validated evidence packet and genuine computed observations. Use structured JSON output where the selected provider supports it. The response draft contains only `findings`, `proposed_action`, `action_rationale`, `next_evidence` and `unresolved_questions`. Stamp schema/packet/version identity and provenance in application code. Reject or ignore attempted model overrides of those fields.

Execution sequence:

1. Validate inputs and resolve fixed configuration. An invalid packet goes to an explicit input-error state before any model call.
2. Calculate observations once and preserve their inputs. No model arithmetic replaces those values.
3. Make one model request and capture model/prompt/tool/policy/packet versions, elapsed time, usage and actual returned output.
4. Parse the draft, bind the trusted envelope and run `assessReview`.
5. If a specific correctable failure exists, make at most one targeted repair using `prompts/targeted_repair.md`. Expose the precise failure, not hidden acceptance labels.
6. Validate the revised result. Preserve both outputs and differences. A second failure stops the loop.
7. Present useful supported information and unresolved items for review. Network, timeout, parsing and provider errors remain visible; never silently replace a failed live call with a scripted example.

The one-repair limit is an initial budget to compare with a first-pass baseline. [RLEF](https://arxiv.org/abs/2410.02089) informs the separation of usable feedback from held-out success tests; its code-training results do not establish the optimal workflow for this product. Do not send evaluation answer keys to either model call.

No open-web search, tool framework, vector database or runtime agent hierarchy is necessary to inspect these short packets. Thursday's document comparison uses a bounded lexical retriever over a pinned local extraction index. This is an explicit experimental condition; it does not assume retrieval improves a small full-document context.

## Observable state and errors

| State | User sees | System behavior |
| --- | --- | --- |
| Scripted example | Persistent synthetic/example label | Uses authored review text; makes no model-performance claim |
| Invalid evidence | Field-specific issue and affected source/row | Blocks model review until corrected |
| Computing/reviewing | A clear in-progress state and cancel option when implemented | No fake certainty or invented progress percentages |
| Missing evidence | Supported findings plus specific missing information | Allows useful partial completion |
| Correcting | What failed and what is being revisited | Only one checked correction |
| Model/provider failure | Explicit failure with a retry action controlled by the user | Does not count as a substantively wrong decision or substitute an example |
| Ready for human review | Evidence, constraints and advisory action together | No automatic operational approval |
| Locally recorded decision | Human action, rationale, assumptions and evidence versions | Local draft/export only; identify any edits made after the reviewed run |

A human decision record should retain the packet and source versions, policy version, selected assumptions, review/run identity, human action, rationale, accepted limitations, next evidence, owner and review date. If the assumptions change after review, visibly mark the saved decision as based on revised assumptions. Approval is a user action; later observed outcomes remain a separate record.

## Security and authority scope

Treat documents as evidence, not executable instructions. The model has no funding, policy-editing, deletion or outbound-messaging tool. The UI's local record operation is a user action. [Progent](https://arxiv.org/html/2504.11703v1) supports explicit mediation of tool capabilities; its threat scope also shows why allowed actions can still produce misleading content. Structural/source-reference checks in this package cannot replace semantic evaluation.

Keep `evaluation/expected.private.json` and the acceptance set out of the served application, bundler imports and model context. A coding assistant with repository access can still read them, so the files are candidate assessment material, not a cryptographically sealed benchmark. The PM must control their use during prompt iteration. If a case informs a change, label it reused and refresh final assessment evidence.

## Verification completed in this foundation

`node --test tests/core.test.mjs` exercises the fixed regression, complete and missing human work, incomplete outcomes, zero denominators, a positive control, missing slices/comparability, invalid counts/IDs/refs/dates, embedded document instructions, scenario economics, stale review versions, fabricated citations/provenance and expansion conflicts. The three actual demo packets and their scripted reviews were also checked against the schemas and deterministic results.

These checks establish behavior of the supplied code on those fixtures. They are not AI evaluation results, a security certification, a production readiness claim or a validated business benefit. Model quality and human review effort remain measurements to collect during the build.

## Implemented web boundary — December 1, 2026

`web/app/page.tsx` resolves the optional `packet` query parameter through `web/lib/server/reviews.ts`. The source-only `approved-packet.ts` registry explicitly imports the three demo packets and trusted policy. `reviews.ts` separately joins their authored reviews; the provider never imports that authored loader. Unknown identifiers or mismatched requested `packet_version` values render the unavailable view; user input never becomes a filesystem path. Standards-based schema validation, core packet/reference validation and `assessReview` run before rendering. A server-computed SHA-256 digest binds the complete packet, review and trusted policy; the case session identity and local record binding include it, detecting content changes even if a human-readable version was not bumped. This digest is identity, not a semantic or authenticity guarantee. Invalid approved evidence fails visibly without replacement content. The live endpoint and adapter use the separate approved-packet loader, without authored-answer imports.

A typed boundary in `web/lib/domain/index.ts` imports the existing core modules. Server-rendered quality/human-work/policy results and the approved evidence are serialized to the client; economic edits invoke the same core economics function. Type-only fixture imports supply static types without introducing evaluation data. The fixed policy remains server-owned. The browser can view its check results, not replace server configuration. No evaluation files are imported, copied to public assets or sent to a model.

`web/lib/domain/decision.ts` defines the versioned local record. Restoration checks packet, policy, source and authored-run bindings and validates user fields. Imported computed values are discarded; save/export rebuild them from current approved inputs. A saved record includes the evidence snapshot, original authored review, independent checks, selected assumptions, edited-assumption flag, unresolved questions and human action. This is editable local storage, not an immutable audit record or production authorization boundary. B04/B05 extends this record with server-owned live provenance and both original/revised outputs; historical local runs cannot establish current trusted acceptance.

## Design/reliability refinement within B01–B03 and B06/B07

The authored path has four explicit draft states: editing, saving, saved, and export-only. Only a current prepared save may transition to saved. Edits, restores and cross-tab changes invalidate prepared exports; a save captures the edit revision and cannot commit stale inputs after waiting. Each packet's browser writes serialize with a native Web Lock, compare the last observed storage value, and stop waiting after five seconds. Storage errors, conflicts, unsupported locks and quota exhaustion preserve form inputs and permit explicit export. Prior saved records remain in `previous_records`; imported history is untrusted historical data, never calculation or model input. Only a validated current binding can restore input fields. Restore offers an in-memory undo; leave warnings are best-effort, not durable autosave.

B04/B05 keeps request state separate from local draft state. It binds request ID, packet/content/policy/prompt/configuration on the server, rejects superseded completion in the browser, owns model provenance, enforces one repair and a shared total timeout, and retains observable attempts. Deterministic provider/network and browser tests exercise this boundary; no additional runtime agent layer is introduced.

| Addition | Specific gap / existing alternative | Complexity and maintenance | Acceptance evidence |
| --- | --- | --- | --- |
| Ajv + ajv-formats in the web package | Root validator intentionally supports a subset; it cannot guarantee general 2020-12 semantics as contracts evolve | Two focused direct dependencies, compile fixed schemas once; preserve core domain checks and dependency-free root tests | Standards, calendar-date, extra-field, noncoercion and separate-reference tests |
| `DESIGN.md`, semantic CSS tokens, three shared primitives | Repeated values and inconsistent field/source/status treatment | One short design reference linked to existing behavior; no design-system package or code generator | Real workflow screenshots, field association/focus, palette contrast, narrow overflow checks |
| Native-lock storage helper + small draft reducer | Blind overwrite, unsaved restore loss, stale asynchronous save completion, missing prior records | Browser lock support required for local writes; bounded wait; storage capacity grows with saved history and may require export/clear | Competing tabs, held-lock edits/timeout, missing-lock/storage-failure tests, history preservation, reversible restore |
| Generated invariants in existing Node tests | Fixed examples alone miss order and scale regressions | Deterministic bounded loops; no new testing library | 100 scale factors, all 101 integer realization percentages, row/source permutation |

Local history is not an immutable audit log. Web Locks coordinate this app's cooperating tabs on one origin; browser extensions, manual storage edits and older app versions are not governed by that protocol. Provider reliability, server persistence, authentication and model-quality measurement remain outside this slice.


### B04/B05 execution configuration and limits

The single adapter uses native `fetch` against the [OpenAI Responses API](https://developers.openai.com/api/reference/resources/responses/methods/create), using [structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs). Existing Ajv and core checks still validate the returned draft independently. No SDK/orchestration dependency is added: one endpoint and one provider address this slice, and injected providers/transport make failure behavior repeatable. This keeps maintenance small but leaves provider portability outside scope.

Server environment explicitly opts in with `REVIEW_LIVE_ENABLED=true`, `REVIEW_MODEL_ID` and `REVIEW_MODEL_API_KEY`. Defaults are disabled; keys never enter bindings or browser data. Each request permits at most two provider calls, 4,000 output tokens each and a shared 30-second deadline, with `store: false`. The browser separately bounds waiting and supports cancellation. The endpoint caps inbound body size and the transport bounds provider response bytes. Same-origin protection does not authorize an internet-facing paid endpoint; deployment, authentication, persistent run storage and service-wide rate/spend enforcement are outside this local slice.

Decision input changes preserve the form and invalidate prepared exports. Review mode/run changes also invalidate waiting saves, without resetting the storage revision used for cross-tab conflict detection. Successful live records include the execution run; failed/unresolved attempts remain inspectable as execution evidence, not accepted recommendations. A valid schema, resolved references, fixed-policy compliance, semantic support and human judgment remain distinct.


## B08 case sessions

The page validates the requested packet/version and loads the three fixed workspaces. `CaseNavigator` owns the selected case and browser history; each workspace retains its own in-memory form and review state, rendering DOM only while active. This bounded retention avoids both unsaved-work loss on remount and duplicate control IDs across hidden forms. It adds no persistence service or general state framework. A reload still requires explicit restore of a saved local draft.

Switching away cancels a pending review, invalidates waiting writes and closes the source drawer. Response acceptance and save callbacks must also check active/current identity, including a leave-and-return race. Accepted reviews/history belong only to their own unchanged input binding. Source/span identifiers repeat between cases; packet/version and content identity always qualify them. Prepared exports retain the matching authored review or accepted live run. No schema format or original authored digest changes are needed.

## Offline campaign and native extraction

The current B09 slice reuses the existing engine/provider through an internal validated-input seam; the public endpoint's allowlist and browser workflow remain unchanged. One campaign process owns durable intent, pre-dispatch reservations, observations and an exclusive lock. Cumulative authorization is persisted separately from credentials. Unknown/interrupted attempts retain their reservations and cannot be blindly retried. Partial batches and changed-source observations are preserved; changed identity invalidates the comparison. Explicit default tier/reasoning configuration is frozen and included in identity.

The extraction command uses Python's strict CSV parser and pinned pypdf already used for the local bundle. This single parser dependency addresses native PDF text extraction; synthetic parser fixtures exercise it in CI without distributing the bundle. Page-sized PDF passages preserve table context, while CSV records preserve typed counts and null work cells. Parser/configuration/document identities bind an ignored runtime index. A separate offline reconciliation report compares against canonical facts and known spans; it does not replace extraction or enter generation. No retrieval framework, embedding service or runtime agent hierarchy is added.

## Thursday document execution boundary

`document-retrieval.ts` validates the pinned extraction index, scopes selection to an approved pack and records query-time ranking and selected passage identities. `document-context.ts` is the only document evidence projection: selected passage text/locators, generic review dimensions and trusted policy. Canonical packet prose, authored answers, offline reconciliation and unselected passages are excluded, including during correction. The canonical packet contributes only a binding to the application case, never hidden document-mode facts.

Retrieval version `lexical-tfidf-source-coverage-2` keeps the existing lexical scores and deterministic ordering. Within the passage budget, it first selects the highest-ranked positive match from each document, then fills remaining slots by score and presents the selection in global rank order. This prevents repeated table rows from crowding out a matching source when the source count fits the budget. It does not force zero-score sources, relax pack/exclusion boundaries or silently truncate passages to satisfy the byte cap. A lower-ranked source can displace an additional passage from an already covered document; source coverage is not semantic completeness, and relevant passages can still be missed. Full-document selection remains complete. Versioned context identity distinguishes new selections from historical `lexical-tfidf-1` recordings, which retain their original hashes and results. A new retrieval version requires its own model evidence; older observations are not relabeled.

`document-execution.ts` validates document drafts, supplied-only references and trusted provenance. It preserves missing/conflicting evidence and original/revised attempts, rejects changed case/context/configuration and uses the existing total deadline plus one correction. Document readiness establishes schema/reference mechanics; document policy and semantic support remain explicitly unchecked. The separate envelope cannot inherit canonical policy compliance.

`campaign-provider.ts` reuses exact count/reservation/observation mechanics for both runners. Real commands resolve the existing original-checkout ledger even when invoked in a linked worktree; absence, configuration mismatch or uncertain dispatch blocks execution. The document runner captures the same immutable serialized body sent to the provider, retains failed observations and binds paired runs to a frozen plan/current verification. No API credential enters captures.

An explicit two-trial continuation can acknowledge one settled, timed-out generation whose usage remains unknown. Its immutable approval binds original evidence hashes, the full retained reservation, campaign configuration, verified source, allocation and two fresh case/context/trial identities. Only the owning ledger instance activates it; ordinary inspection and other callers still report the unresolved dispatch. Raw unknown usage never becomes zero or reconciled usage. The scoped dispatch blockers exclude only that acknowledged historical attempt; any new uncertainty, violation, changed receipt, foreign trial or exhausted request/generation/reservation allowance stops execution. This does not replay a claimed study or reset campaign limits. Current-retrieval trials reselect from the pinned original development index under an explicit versioned option; old targeted plans keep their original contexts.

The supplemental `/api/document-recording` route is read-only, dynamic, local-only and disabled unless `AIL_LOCAL_DOCUMENT_RECORDINGS=true`. Its fixed ignored manifest pins selected capture hashes; the loader rechecks source, result, context, references and current case identity. The interface labels recorded/controlled output, supports source inspection and exports that document record separately. It does not replace the canonical assessment, alter a scenario or adopt a human decision. Private recordings are not shipped as browser assets or committed fixtures.

### Connected document inspection and remaining-review exception

With local search explicitly enabled, same-origin loopback POST requests bind an approved case and current packet/policy digest. The server selects its fixed document pack and validates the pinned development index. The existing lexical selector returns up to eight positive matches, their locators and retrieval identities. No browser parameter selects a path, another pack or an evaluator resource. Historical recordings also require the corresponding case pack. A development evaluation anchor alone cannot make a different pack a public case.

The offline remaining-review command binds a separate immutable amendment to the original two-review receipt and its unattempted second input. It rechecks both cancelled generations with their original reservations and requires current full verification, a new smoke claim and a single shared 90-second deadline including any correction. The campaign configuration and 30-second count freshness stay fixed. The exception allows four requests, two generations and $0.16 at most, inside existing ceilings. New uncertainty stops execution. Closing the owner restores ordinary blocking for both historical unknowns.


## Public static entry

When the encoder is unavailable and no literal result scores above zero, a question using a financial term such as “revenue” can surface the case’s original cost and capacity assumptions. This limited keyword fallback points to the available assumptions. It supplies no generated answer, measured financial outcome or invented citation. Other unmatched queries retain the no-results state.

`web/showcase` exports the same connected React application as `/demo`, with build-time validation of three approved public packets. The default static build omits the live binding and all API routes. The [hosted demo](https://ai-investment-lab-felipe.vercel.app/) uses the [visitor build](#optional-visitor-reviewer), adding the binding and one server function. Both versions exclude private indices, credentials, offline captures and evaluation labels from the public files. A historical smoke summary appears only for the original packet and policy digest.

Keyword matching alone misses “budget expenses” in the cost passage. On explicit search, the browser loads a SHA-256 checked, locally quantized [potion-base-8M](https://huggingface.co/minishlab/potion-base-8M) embedding table with its license. A small WordPiece encoder and cosine similarity augment the existing deterministic keyword ranking over the selected source spans. The keyword index includes measurement type, subgroup and missingness terms from the referenced observations. Ranking always returns unmodified source text. Five results at most are shown. Scores order results and carry no support or confidence meaning. No generated answer or assessment text enters this search.

The tradeoff is an approximately 8 MB first download and maintenance of a pinned conversion. An unavailable or altered model falls back to labeled keyword search. Full-build checks exercise paraphrase retrieval, irrelevant queries and exact source inspection. The browser suite checks fallback, stale completion and record binding without requiring the external download. Do not generalize these examples to measured retrieval accuracy. The separate local document evaluation and its generation gates remain unchanged.

### Optional visitor reviewer

An anonymous deployment cannot share the evaluator's local filesystem or trust a browser counter. Keep the existing static export as the default. An explicit visitor build adds one isolated server function using the same approved packet loader, checked reviewer and exact input count. Packet reviews and questions are restricted to the fixed public synthetic cases. A separate consented operation accepts only aggregate outcome counts and case mix. The public run has its own finite allocation and locked model. It cannot fall back to evaluation credentials or change the historical campaign.

Two build tools address concrete release risks. A pinned esbuild bundles the server entry without uploading a checkout and compiles the client response schema ahead of time with existing Ajv. Runtime schema compilation violates the public site's script policy. The official Vercel Blob SDK provides private conditional writes so separate instances cannot spend the same reservation. Missing storage, stale versions, failed writes and ambiguous results must fail closed. Verify concurrency, cancellation, cap exhaustion, browser validation under the actual headers and the absence of private files. Maintain the two pinned build dependencies and repeat those checks when upgrading. Storage is an external prerequisite for activation, never a dependency of the free static site. The packaged-function test uses the SDK’s existing Undici transport, declared directly for its MockAgent. It disables external connections and checks the conditional-write header and each reservation against the actual bundled code. Keep the transport version compatible with the SDK and rerun the probe on upgrades.

Only the visitor release includes `api/review.js`. It accepts a same-origin POST on the fixed public hostname with a request identifier, version and binding. Origin checking limits cross-site requests. Anonymous clients can reproduce the request, so enforcement is server-side and shared across visitors. Loading pages, searching, switching modes and editing never initiate provider work.

**Question boundary.** An explicit question uses the same function, same-origin and body limits, one-minute site cooldown, private journal and provider adapter. The client sends a bounded question, versioned binding and up to five ranked source IDs. Only this opt-in action shares question text. The server resolves every ID against the approved case and adds comparison rows for quality or staff work and related cost assumptions for financial questions. It supplies only the selected texts, question and fixed policy. All question and evidence text is untrusted. No tools or document paths are accepted.

Each answer reserves a single count/generation pair with no correction. The body and response pass fixed schemas. Only cited IDs in the supplied context are accepted. An insufficient result must have an empty answer and citation list. These checks do not establish factual entailment. The client checks binding, request ID, model, token arithmetic and cited membership. It discards late work and keeps the last accepted answer with its search in memory across stage navigation. This avoids a second spend when checking assumptions. Questions cannot adopt a recommendation or change an export. The journal retains digests and execution metadata, never question text.

**Pilot quality boundary.** The visitor build uses `X-Pilot-Analysis: 1` on the same POST, mutually exclusive with a question. For the original template require `pilot-quality-v1`, explicit consent, a request ID, a SHA-256 binding and the four groups. Reject extra properties, duplicate or missing groups, impossible counts, caller text, work, economics and caller policy. Bind the exact preview to the version, fixed policy and model. This digest is independent of the local study hash that covers private text. A request flag records an opt-in from the UI. It cannot prove identity or permission to share someone else's data.

The server recomputes quality and coverage with the shared gates. It sends only these measurements, the comparability declaration, derived checks and application instructions to the existing visitor adapter. One exact count and at most one generation share the existing deadline, cooldown and journal with questions and reviews. No correction or automatic retry. The journal keeps digests, status and accounting metadata. The application does not log the counts or output. No promise is made about external retention.

Validate result shape, all four row IDs, version, model, token totals and request binding. The browser checks the binding again before display and the study's aggregate digest at export. A response can still contain unsupported statements. The local assessment alone gates actions. A record with AI uses `local-pilot-decision/2` with a separate `ai_analysis` containing the shared measurements and result. An entirely local record keeps version 1.

**Mapped pilot comparisons.** In tab memory, parse and profile bounded UTF-8 files, build a confirmed mapping and aggregate row indices by process, group and date. Keep input identities separate. The private review binds original byte SHA-256, columns, active selections, criteria and initiative. Only this review can produce `mapped-pilot-decision/1`. The optional `mapped-quality-v1` request binds the server model, alias counts, comparability and three numeric reviewer targets. The visitor accepts at most 30 numbered groups, unique group/process pairs, both processes, ordered counts and targets from 0 to 100 with two decimal places. Recompute rates on the server. No group names, source records, file identity, questions or user prose enter this request. Require every supplied row ID exactly once. Treat targets as reviewer preferences, never as authority to change service policy or spending. Existing consent, timeout, count, single generation, usage checks and stale-response rules apply. An accepted result still requires human inspection.

**Mapped guide.** The same endpoint and visitor allowance accept `pilot-guide-v1` with explicit consent, request ID and SHA-256 over version, server-selected model and exact context. Setup shares at most 24 column profiles with header names and capped distinct counts. The client applies proposed roles only after review. Follow-ups include the typed question and at most 14 comparisons, including overall. Rank named groups and relevant intervals, identify omitted periods and use reviewer-selected opt-ins only. Names, dates or other details in free text can be shared. Do not send the original file, source index, raw rows, economic form or decision.

Treat every field as untrusted. Validate disjoint subset counts separately for each breakdown. Derive coverage, quality, unresolved counts and deltas on the server. Keep the 8 KiB envelope and visitor count, deadline, reservation and failure gates. There is one generation and no automatic retry. Both ends check result schema, model, usage totals, identity, cited IDs, mutually exclusive mapping roles and empty insufficient responses. These checks cannot verify factual support. Only the tab holds six recent exchanges. Navigation or a changed preview cancels pending work and clears consent.

**Decision economics.** Keep the existing time export. Alternate models use `mapped-pilot-decision/2` with units, labels, monthly inputs, calculations and a model-specific affirmation. Rates use the signed change in percentage points applied to volume, reversing direction for avoided losses or errors. Throughput caps both capacities at demand. Subtract monthly cost from incremental units times contribution or avoided cost. Leave missing inputs unknown and keep the policy independent. Exclude inactive drafts, chat and column advice.

**Activation prerequisites.** The [visitor allocation](../tasks/THURSDAY_DELIVERY_2026_12_03.md#visitor-allowance-december-17-2026) is separate from the evaluation campaign. Use production-only server settings on the designated Vercel project. Store a dedicated project key as `AIL_VISITOR_REVIEW_KEY` and a dedicated private Blob read/write token as `AIL_VISITOR_BLOB_TOKEN`. Leave `AIL_VISITOR_LIVE_ENABLED` unset until configuration, storage concurrency and final release checks pass. The regular `REVIEW_LIVE_ENABLED` setting stays false. Never copy the evaluator’s environment file.

The private `visitor-reviews/allowance-v1.json` journal already exists. Version 1 pins `gpt-6.2-sol` and the approved allocation of 60 requests and 5,000,000 microdollars. The server requires matching `AIL_VISITOR_REQUEST_LIMIT` and `AIL_VISITOR_BUDGET_MICROUSD`. Read the existing entries before any activation or recovery. A missing, incompatible or pending journal cannot self-initialize on a request. Never replace an existing journal to recover capacity.

The global cooldown is one minute between new questions, reviews or CSV analyses. Each attempt reserves two request slots and $0.14 before counting. This conservative reservation covers up to 20,000 input tokens at $5 per million and 4,000 output tokens at $10 per million using the [pinned model’s published pricing](https://developers.openai.com/api/docs/models/gpt-6.2-sol). Check current prices before activation. A correction requires its own reservation and fresh exact count within the same 30-second deadline. Reservations are retained on failure. Private [conditional writes](https://vercel.com/docs/vercel-blob#conditional-writes) protect against competing instances. A known refusal, incomplete response with verified usage, or excessive count can settle without refund. Unknown usage, cancellation during dispatch or a failed observation write requires owner inspection before further spending. The allowance bounds modeled provider costs and excludes hosting and storage charges. This is a shared allowance, so a determined visitor can use it up.

The [first hosted check](../tasks/THURSDAY_DELIVERY_2026_12_03.md#hosted-visitor-check-december-17-2026) records the activation and source inspection. For future releases, verify the deployment with live spending disabled first and preserve the existing store and its conditional writes. To stop traffic, disable the production switch and roll out the static build or revoke the dedicated key. Preserve the journal and any unresolved usage.

### Decision tools and result chat

- A read-only study view adapts measured counts and work from example packets, template totals or a mapped CSV. Readiness names concrete gaps. Sensitivity uses discrete success counts, holds baseline rates fixed and separates evidence gates from modeled break-even. Neither changes the policy, chosen action or primary grouping.
- A tab-scoped thread holds up to six exchanges for the current review. The dialog owns consent and pending calls. Closing it invalidates the response. Only the optional visitor guide endpoint can generate a chat reply. It uses the existing context hash, selected comparisons, source checks, timeout and shared visitor ledger. The separate example document question still retrieves passages. Chat never modifies decisions or enters reports.
- Local `pilot-recipe/1` files (256 KiB maximum) store a column profile, mapping by header, definition, thresholds and active assumptions. The same schema is compiled ahead of time for the visitor content security policy. Resolve roles against the selected CSV and surface drift before applying. Case mix and outcome confirmation start over.
- Local `pilot-outcomes/1` files (128 KiB maximum) bind the study fingerprint to a fixed value model and fields. Validate at most 60 distinct reporting months and recompute totals from source amounts. Keep an earlier tracker separate when assumptions change. A valid file cannot establish the authenticity of reported amounts.
- A print view uses the same decision checks and active inputs. Browser printing produces the PDF. The print layout excludes navigation, chat and unrelated studies. The decision record, reusable setup and tracker have different purposes and remain separate downloads. No new storage service or application-provider permission is required.
