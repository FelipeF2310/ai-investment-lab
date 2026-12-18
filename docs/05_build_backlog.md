# Build backlog and current sequence

The three-case authored application is implemented in `web/`, including shared calculations, source inspection and local decision drafts/export. The current development groundwork establishes agent ownership, task contracts and a repeatable verification harness. B04/B05 now has a provider/UI implementation with passing integrated software verification and outstanding authorized live evidence; the original ticket order is retained below with current status recorded explicitly.

## Start the next session

1. Read `AGENTS.md`, the selected task and the implementation-status table below. Inspect the relevant source before assuming a capability is absent.
2. Run `npm run doctor` and the relevant scoped verification command. Record a blocked prerequisite separately from an application failure; use the [verification map](13_verification_map.md).
3. Assign bounded work using [the agent development workflow](12_agent_development.md). Record exact file ownership and integration responsibilities before parallel edits.
4. Continue [Thursday delivery](../tasks/THURSDAY_DELIVERY_2026_12_03.md). Felipe accepted and closed B11A on December 2. Preserve the connected UI and address concrete defects only; native supervision, retrieval, evaluation and delivery proceed under that fixed task contract.
5. Finish the selected task with observed acceptance evidence, unresolved limits and a focused change. Later tickets remain queued until included in the user's task.

### Decision tools and result chat

The [five decision tools and chat](../tasks/THURSDAY_DELIVERY_2026_12_03.md#decision-tools-and-result-chat) build on draft #17. Keep the release and assessment gates independent. The next evidence needed is a first-time reviewer trying the workflow and, on an authorized visitor release, the reserved unseen-file evaluation described under Guided pilot review. The ticket challenge and controlled provider replies are development checks.

### Guided pilot review

[Mapped follow-ups and business value](../tasks/THURSDAY_DELIVERY_2026_12_03.md#guided-pilot-review) build on draft #16. The development challenge now covers raw tickets, alternate summaries, source inspection, an unfamiliar invoice format and exports. Provider behavior on these new paths remains unmeasured. Next, after authorized rollout and a journal check, evaluate column advice, a supported follow-up and a missing-evidence question on untouched synthetic formats. Observe a first-time reviewer separately. Preserve the evaluation pause.

### Adaptive pilot review

[Adaptive uploads](../tasks/THURSDAY_DELIVERY_2026_12_03.md#adaptive-pilot-review) extend the local review beyond the template. Verify the raw 200,000-record challenge and alternate breakdowns, preserve three synthetic journeys, then assess an unfamiliar real-world format with a first-time reviewer. Hosted rollout and model-quality evaluation are separate from branch verification.

### Visitor journey audit

The [December 17 audit](../tasks/THURSDAY_DELIVERY_2026_12_03.md#visitor-journey-audit) covers example navigation, local data entry, optional AI consent, failure recovery and export. The [published update](../tasks/THURSDAY_DELIVERY_2026_12_03.md#hosted-visitor-journey-audit) at `afdea8e` passed the three example journeys and mobile synthetic CSV checks. The existing visitor budget and historical evaluation campaign remain separate. Next, observe whether a first-time reviewer can tell what leaves the device, recover from unavailable AI and keep a copy of a decision without prompting. Agent inspection and automated journeys do not answer that question.

### Optional AI analysis of pilot quality

The [consent and quality comparison slice](../tasks/THURSDAY_DELIVERY_2026_12_03.md#optional-pilot-analysis) builds on the verified local CSV review at `7ff1d49` in draft #13. Preview the four groups and case mix before sharing. Keep provider execution inside the existing visitor allowance, with separate disclosure, citations and export. Withholding, cancellation, mismatches and retry passed under controlled responses. The [hosted pilot check](../tasks/THURSDAY_DELIVERY_2026_12_03.md#hosted-pilot-analysis) at `15a3bd8` confirmed a single live analysis and four cited rows. Next, observe a first-time reviewer interpreting the consent boundary, checking the subgroup change and exporting a decision. Broader model quality remains unmeasured.

### Local CSV review

[Implemented in draft #13](../tasks/THURSDAY_DELIVERY_2026_12_03.md#local-initiative-review--december-17) and released together with the optional analysis above. Accept aggregate pilot results, validate before use, compare quality and staff effort, test economic assumptions and export a human decision without transmitting or storing imported data. Scope, ownership and acceptance are in the task. Pre-audit software verification passed at `a8ce13a`. The usability follow-up adds input correction, recovery, resume, clearer result hierarchy and export feedback. Draft #13 passed the full harness and both GitHub runs. First-time use remains open. Document ingestion remains outside this scope.

### Public portfolio

The [inspection and scenario update](../tasks/THURSDAY_DELIVERY_2026_12_03.md#making-ai-decisions-inspectable-december-17-2026) at `f74bfe9` is live. Visitors can inspect the run, question the sources, compare two answers and test the economic case. The next evidence needed is an observed human walkthrough of the subgroup finding, edited realization and independent decision. Replay and software checks remain separate from that observation.

The [finishing pass](../tasks/THURSDAY_DELIVERY_2026_12_03.md#portfolio-finishing-pass-december-17-2026) connects the numbered journey, comparison charts, local search recovery, opt-in cited questions, review details and original-versus-edited scenario. [Two hosted questions](../tasks/THURSDAY_DELIVERY_2026_12_03.md#hosted-evidence-questions-december-17-2026) verified a cited comparison and an abstention separately from the earlier full review. Next, observe a real person locating the complex-case regression and checking the changed scenario. Keep the existing assessment and billing stops intact.

The [public portfolio](https://ai-investment-lab-felipe.vercel.app/) serves the three synthetic cases with on-device search, citations, case switching, editable assumptions, local save, export and restore. The static build remains available independently. Keep developer-only assets and the original evaluation campaign off the host.

Optional live reviews are active under a separate $5 lifetime allowance and 60 total provider requests. The [hosted check](../tasks/THURSDAY_DELIVERY_2026_12_03.md#hosted-visitor-check-december-17-2026) verified one Quality regression review, its citations and the private journal. Preserve the journal across releases. Inspect any unresolved reservation before further spending. The original 82-request campaign, its stops, pending human walkthroughs and assessment gaps remain separate.

### December 17 continuation

Current local document search covers all three cases. The final authorized v2 development input returned an inspected answer at 84c4ced. Both slots are now consumed, with one timeout and one ready output. No additional paid batch is eligible. The reviewed facts matched the five prewritten checks, with three ambiguous citation roles in two findings. Preserve 82/200 requests, $1.972256 reserved and $0.984778 known estimate. Keep the completed developer review of all 16 B09 captures distinct from pending human adjudication, structured walkthroughs, the incomplete paired assessment and native activation. See the [current task](../tasks/THURSDAY_DELIVERY_2026_12_03.md) for the retained campaign, previous results and execution stops. Earlier December checkpoints below remain historical.

## Development groundwork

This slice addresses stale starting instructions, ambiguous agent handoffs and verification evidence that was difficult to retain. It adds a task template, a bounded delegation workflow, a behavior-to-check map and commands wrapping the existing tests. It adds no product-runtime agent hierarchy and makes no model calls. The [workflow](12_agent_development.md) records the operating contract; implementation and execution claims must be supported by the current change's checks and CI run.

## Ordered tickets

| Ticket | Priority / dependency | Work | Acceptance / proof |
| --- | --- | --- | --- |
| B01 | P0 / none | Scaffold the web application in `web/` without overwriting the foundation package. Default: Next.js App Router, React, TypeScript. Preserve core functions and fixture contracts. | App starts; foundation checks still pass; synthetic and review-mode labels visible. Maps F01, F02. |
| B02 | P0 / B01 | Implement the three-stage review workspace using the wireframe's hierarchy. Start with `quality-regression`. Load by whitelisted packet ID. | User can navigate stages with keyboard and pointer; request/scope stay visible; no fake portfolio data. Maps F01, F11. |
| B03 | P0 / B02 | Render subgroup quality, eligible/observed coverage, and human work using the shared functions. Add source-span inspection with proper focus behavior. | Exact fixture totals match; the complex regression is discoverable; a source opens without losing the finding. Maps F02, F03, F05. |
| B04 | P0 / B03 | Implement a server-side evidence-review adapter. Separate actual model provenance from authored examples. Supply the small approved packet directly, plus trusted checks/rubric. | A real model reviews the packet; output validates; citations resolve; no keys/private evaluation labels reach the browser. Maps F04. |
| B05 | P0 / B04 | Add the bounded correction/error path and a run record. | At most one targeted repair; original/revised results retained; timeout, invalid JSON, unsupported reference and unresolved content have distinct states; no silent example fallback. Maps F06, F10. |
| B06 | P0 / B03 | Connect the economic panel to shared calculations and preserve edits per packet. | 40% → $6,000; 25% → −$750; missing/invalid inputs show useful states; benefit remains labeled capacity value. Maps F07. |
| B07 | P0 / B05, B06 | Add next-evidence panel, human action/rationale, local draft and export. | Record contains sources, versions, assumptions, action, unresolved issues and synthetic status. Selected action never executes a business change. Maps F08, F09. |
| B08 | P0 / B07 | Complete supported-pilot and missing-evidence paths. | Supported evidence can receive a positive scoped assessment; missing outcomes/correction effort remain visible; packet switches preserve or explicitly discard the right draft. Maps F02, F08, F10. |
| B09 | P0 / B08 | Run development evaluation and a small task-based usability review. | Record actual results, denominators, reviewer effort and failures. Do not substitute authored examples or unit tests for AI results. Maps F12. |
| B10 | P0 / B09 | Freeze the version and assess candidate acceptance cases. | Rubric/version frozen before looking at results; repeated trials are identified correctly; any reuse after tuning is disclosed. Maps F12. |
| B11 | P1 / B09 development evidence; before B10 freeze | Refine layout, copy and demo narrative using observed failures. | Improvements address concrete issues; keyboard and error-state review remains intact; presentation claims match measurements. Maps F11, F12. |

## Earlier milestone sequence

**Thursday delivery:** the [B11A connected journey](../tasks/B11A_design_directions.md) is implemented, verified and accepted by Felipe. Preserve its approved design. Implement the additive supervisor and prove native operation; retrieval, scoring preserved captures and delivery preparation can proceed independently. Actual walkthroughs require the stable integrated interface; reserved assessment follows a frozen candidate. Native activation is required before claiming unattended readiness, not before useful isolated product work.

Current additive checkpoint: draft PR #9 preserves the approved UI and document implementation. Action/reference repairs and the separate three-input targeted regression are complete at `5459d9b`. The additive assessment runner at `2f0f793` passed 98 core and 203 web/browser tests locally and on GitHub. Its new assessment stopped at **1 ready / 4 planned: one generation timed out, two inputs unattempted, zero completed comparison pairs**. Current accounting is **78/200**, **$1.872702 retained reservations**, **$0.953536 known usage estimate**, with new generation `call-078` unresolved and its **$0.049736 reservation** retained. The completed count-065 recovery and all historical observations remain unchanged. Next paid-work dependency is authoritative usage/outcome reconciliation for call-078; the count-only recovery cannot clear a generation. Do not replay claimed groups, reset limits or treat the incomplete denominator as a completed assessment. Actual structured human walkthroughs and current-root native activation remain independent external requirements.

The [Sol/CLI slice](../tasks/B09_sol_cli_continuation.md) captured and inspected its real smoke and completed all 16 valid development cases at frozen `7c50ae8`; D10/D18 rejected before dispatch. Native CLI continuation was exercised. Score the retained observations with the existing rubric and arrange actual human walkthroughs; neither structural validity nor the D01–D03 developer spot-check closes B09. The cumulative campaign used 34/200 total requests, $0.832152 retained reservations and $0.375252 estimated usage cost. Do not replay claimed groups. Next implement retrieval-dependent generation and a fair full-document comparison, then evidence-led B11 refinement and B10 frozen assessment. Preserve six-development/two-fresh-assessment document allocation from the supplied execution plan. No bundle publication, merge or deployment is included.

## Build order matters

- Establish source identity and deterministic calculations before adding fluent narrative.
- Keep a clear example mode while building the interface. Implement the model boundary once the packet and output contract work.
- Add the other cases before visual polish. The missing-evidence path should influence the layout, not appear as an afterthought.
- Use actual model failures to improve prompts and tools. Do not hardcode a packet ID to a result in live mode.
- Evaluate the checker and the selected final output. A successful retry that replaces a correct finding with an incorrect one is a regression.

## Ready / Done definitions

**Ready:** the ticket has a linked requirement, valid fixture, defined output/failure state, dependency completed, and a concrete acceptance condition.

**Done:** acceptance is demonstrated on the relevant fixture; meaningful checks pass; synthetic and mode disclosures remain accurate; source/cost/version handling is preserved; any material limitation is recorded. Do not mark a live-model ticket done using a scripted example.

Use a simple board: Backlog → Ready → In progress → Review → Done. Keep one primary ticket in progress at a time. Log a product decision when changing a criterion rather than quietly editing the code to satisfy a test.

## Implementation status — December 1, 2026

| Ticket | Status | Evidence / remaining scope |
| --- | --- | --- |
| B01 | Done for first path; checks recorded in 09_verification.md | Separate locked Next.js/React/TypeScript package, production build, root package preserved, explicit synthetic/example labels. |
| B02 | Done for three approved cases | Three navigable stages, persistent request/scope, human decision form. Unknown packet IDs have an unavailable state. |
| B03 | Done for three approved cases | Shared core quality/coverage/work/gates; exact source spans with native modal focus behavior. |
| B04–B05 | Software verified; actual integration smoke inspected | Single provider boundary, trusted identity, strict validation, one correction, timeout/cancellation, stale-response rejection and truthful records. Sol quality-regression smoke and cited-claim inspection recorded at `7c50ae8`; not general model reliability evidence. |
| B06 | Three-case software implemented | All scenario inputs, unknown/invalid handling and per-case in-session/local-draft preservation, covered by B08. |
| B07 | Three-case example/live software implemented | Local human record, export/history and stale-draft checks; live records retain original/corrected run outputs. Actual provider evidence remains B04/B05 acceptance. |
| B08 | Done for software demonstration | Three approved journeys, per-case preservation, scoped positive/missing-evidence presentation; [task](../tasks/B08_three_case_demo.md). No actual provider evidence claimed. |
| B09 | Captures and developer review complete at limited scope. Human evaluation open. | [Historical task](../tasks/B09_sol_cli_continuation.md) and [later adjudication](../tasks/THURSDAY_DELIVERY_2026_12_03.md) cover 16 ready reviews, two local rejections, 64 findings, five direct-link gaps and one material omission. Actual human adjudication and structured walkthroughs remain outstanding. |
| B11A | Connected software verified; design accepted by Felipe | [Draft PR #8](https://github.com/FelipeF2310/ai-investment-lab/pull/8): Overview, evidence, scenario and readable human brief across all cases. Full harness 53 root + 125 web tests; independent rendered fixes verified. Prior alternatives retained. |
| B11 → B10 | Proceed under Thursday delivery dependencies | Refine from development/user evidence before frozen reserved assessment. |

This ordering brings the non-model economic/decision UI forward to satisfy the requested complete path. It increases persistence/validation work now while preserving a separate live adapter slice. The development agent/harness groundwork is separate from this product scope. Capture additional product ideas in feature intake.

## D01 refinement of the existing first path

| Ticket / implemented behavior | Acceptance criterion | Checks and results | Remaining limitations / decision |
| --- | --- | --- | --- |
| B01/B03: standards validation and content binding at the approved loader | Invalid dates/unknown fields/type coercion attempts fail; source resolution remains independent; changed content invalidates old drafts | 6 boundary/state/contrast tests passed, alongside type check and production build; details in 09_verification.md | Keep original core checks; add Ajv only to web. This does not prove semantic support. |
| B02/B03: semantic visual tokens, reusable labels/source/error controls, explicit check meanings | Existing journey and exact evidence remain; legible table details; keyboard/modal/narrow layout preserved | 14 browser tests passed; accessible error focus/descriptions and representative palette contrast passed; screenshots inspected | `DESIGN.md` summarizes visual intent; experience specification remains authoritative. No broad assistive-technology audit. |
| B06/B07 authored subset: guarded saves, retained history, undo restore and explicit recovery | Concurrent tabs cannot silently overwrite; edits invalidate waiting saves; timeout terminates; failure preserves work; prior records remain in export | Two-tab concurrency, edit-during-wait, missing/blocked locks, storage faults, restore/export/history checks all passed within the 20-test web suite | Browser-local history remains editable and quota-limited. No durable server persistence or live-run history yet. |

B04/B05 adds request/content/policy/prompt/configuration binding, stale-response rejection, server-owned provenance, one bounded correction, timeout and deterministic model/network faults. Its actual Sol smoke and developer cited-claim inspection are recorded in the current task; semantic scoring and human effectiveness remain separate. Additional product-runtime reasoning stages require measured benefit. Development agents may assist implementation under the separate bounded workflow; that does not add agents to the product.


### Confirmed walkthrough repair slice

Felipe requested two high-severity fixes from the agent-operated December 2 connected walkthrough at `9f39d18`: scenario/rationale reconciliation before new save/export, and Missing evidence proposal-scope consistency. Implement in the Thursday descendant while preserving the connected checkout, old drafts and all campaign observations. Acceptance includes the exact 25%/−$750 → 40%/$6,000 reproduction, explicit update/reaffirmation, persisted affirmed inputs, restore/undo/per-case state, old-format drafts, exact known proposal-wording migration and unchanged rejection of unrelated bindings. Other reported adoption-origin, claim-label and source-close-control issues remain queued; this slice does not restart design.

Delivered in draft PR #9 at `2027003`: full harness passed 98 root and 170 web/browser tests; independent rendered recheck passed 12 checks after fixing narrow comparison overflow. On December 3 Felipe reported, “it seems like it's working as intended.” Positive application feedback is received; detailed task-comprehension/timing evidence and the full B09 human protocol remain incomplete. Preserve the accepted UI and continue only eligible supervision/accounting/evaluation work; do not replay batches or equate this feedback with model-quality validation.

Count-only reconciliation is implemented, independently reviewed and applied after full verification at `0d1b04c`. All 253 original campaign files are unchanged; call-065 remains unknown and its expired trial is permanently abandoned. Fresh count-only call-066 succeeded with 4,514 tokens. Current accounting: 66/200 requests, unchanged $1.568954 reservations and $0.804624 usage estimate; no unresolved accounting blocker. Next: a separately versioned action/reference repair and attributable targeted regression with current verification/source inspection. Preserve the original failed study; assessment reuse is regression evidence, not fresh assessment. No new generation occurred during recovery.

Historical follow-up plan (completed below): action/reference repair, independent review/full verification, then a separately claimed current-candidate smoke and up to two targeted regression inputs. Existing study inputs are reused transparently; the untouched reserved case remains excluded. The coordinator records evidence plus the next owner in the Thursday task transition table and starts each eligible unit without a new user prompt. Original automatic deadlines/counters, the two-repair-cycle limit and cumulative campaign limits remain intact.

Completed follow-up at `5459d9b`: full 98-root/194-web verification, independent implementation review, one actual smoke plus two targeted development regressions, and inspection of all 18 consequential targets. No consequential action/reference failure was observed in those three outputs; this is not general reliability evidence. Six new requests bring the preserved campaign to 72/200, $1.721740 reserved and $0.891860 estimated. The original 0/4 reserved study remains unchanged. The next evaluation task is a newly frozen assessment allocation on the repaired candidate, with the reused failed case excluded from any claim of fresh assessment; actual structured human walkthrough and current root activation remain open. Do not replay old claimed groups or spend merely to exhaust the allowance.

Fresh-assessment follow-up implementation and source reconciliation are verified. One actual smoke was inspected before four frozen assessment reviews were started. The batch stopped on the second review's 30-second generation timeout: 4 planned, 2 attempted, 1 ready, 1 failed, 2 unattempted; 0/2 completed full/retrieved pairs. The one returned output handled all three predefined critical issues at developer-review scope; six consequential targets were supported. This is neither full assessment completion nor evidence about an absent retrieved answer. The original failed assessment and targeted regressions remain separate. Asset-author/reconciler exposure, including an author's earlier prompt contribution, prevents blind or sealed-benchmark claims. The next evaluation unit is blocked on call-078 usage/outcome reconciliation and the existing consumed-stage boundary; no automatic rerun is authorized by this pointer. Finish the reviewable delivery and retain human/native acceptance as open.

Completed software slice: **RAG prototype finalization** at `7257423`, prioritized by Felipe. Both demonstrated development cost-page omissions are fixed within the existing eight-passage/byte/source boundaries. All six development selections retain five sources. Eight focused regressions, independent review and historical compatibility, full verification (98 core / 211 web-browser tests) and actual desktop/narrow recording/source/export/draft inspection passed. The browser still inspects historical recordings; it does not dispatch live document reviews. No provider calls, new infrastructure or design exploration occurred. Next evaluation remains blocked on call-078 outcome/usage evidence and the consumed-stage boundary; any permitted subsequent run needs the revised retrieval version's own evidence. Do not inherit older semantic results, replay claimed groups or use reserved cases to tune the selector. Human walkthrough and native-root activation remain separate outstanding conditions.

Felipe subsequently authorized two new accuracy checks. Current unit: verify the narrow explicit continuation with unknown generation usage fully reserved, then run one retrieval-v2 smoke and one development review in unused targeted cycle 2. Inspect each consequential claim against supplied sources; do not call these repair-guiding cases fresh assessment. Limit this allocation to eight requests/four generations/$0.32 additional reservations within the unchanged cumulative limits. Full current verification, independent review and successful smoke inspection precede dependent dispatch; stop on new failure or uncertainty. Original assessments and all prior outcomes remain unchanged. See the latest Thursday task section for exact ownership and results.

Observed result at `af7d4f3`: full 98-core/224-web verification and independent review passed; the first new v2 review reached the 30-second deadline without an answer. Two provider requests brought accounting to 80/200, $1.922454 reserved and $0.953536 known estimate; both unknown generation reservations remain. The second case did not run because the smoke failed and a new unknown dispatch blocks continuation. No accuracy conclusion is available. Next actual evaluation requires a decision about the offline deadline and an eligible, separately recorded allocation; neither old claims nor repair counters are reset. Preserve the 331 current canonical files and existing B09/human/native gaps.

**December 17 follow-through.** The one-use deadline decision above was made and consumed. Use the current December 17 entry near the top and the final section of the Thursday task. Preserve both old unknowns, the new qualified inspection and the earlier B09 execution bookmark. No new evaluation, merge or deployment is scheduled.
