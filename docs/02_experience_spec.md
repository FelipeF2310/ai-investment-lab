# Experience specification

Status: proposed interface for an interview prototype. All examples are synthetic. This is a product-specific composition of established interaction patterns, not a universal industry process or Humana design standard.

**Current connected design:** [B11A](../tasks/B11A_design_directions.md) implements the superseding reset handoff. Felipe rejected the Phase A direction and requested product orientation before numerical analysis. The default app opens Overview and connects Evidence → Value scenario → Decision brief across all three cases. Historical alternatives remain available but are not the selected design. The integrated version awaits actual human review.

### Public visitor path

Start at a visible decision task. If the interactive scripts fail to load, provide a native retry for the same case. Switching cases restores the previous work at the top with the case selector focused. Keep both Back and Continue reachable on long Evidence pages. Separate **Search this case** (local) from **Ask the evidence** (send a question and case evidence). Show results above sticky controls without stealing keyboard focus or following a reader who has scrolled elsewhere.

The public portfolio uses the same four views, three synthetic packets and draft rules. A visitor can open a case link without a key. Evidence searches only that case’s original passages after an explicit action. Display the actual search mode, a no-match state and exact source links. Editing a question or changing case cancels display of pending results. Keep the prewritten assessment, the earlier inspected model summary and the visitor’s own decision distinct. A search never writes into the brief. The stored decision belongs to the browser and site where it was saved.

In an explicitly enabled visitor build, Evidence also offers a live review of the original synthetic packet. Changing modes never dispatches. Only a direct request sends the case binding, and the server supplies the approved evidence. Indicate the shared allowance, pending state and failure path. Suppress prewritten judgments in live mode. A selected result does not adopt itself. A reviewer who carries adopted wording into another assessment must edit or reaffirm it. Drafts and scenario edits stay in the browser.

Public navigation numbers the four views and keeps Continue within reach on long evidence pages. Show the complex-group change and unresolved counts before search. Always label comparison bars and distinguish observed results from coverage. Use real download progress when possible, an indeterminate state otherwise, and explicit offline, fallback and retry behavior. Show original and working assumptions together before recording a decision. Keep the full review tied to the original case.

Search alone stays local. Only **Ask the evidence** sends the submitted question and selected source IDs for a cited answer. Disclose the destination and shared allowance before submission. Allow source inspection and report insufficient evidence explicitly. Preserve the accepted answer when moving between working views. Edits, case changes and timeouts disqualify pending results. Answers never change the assessment or enter the decision record. The review details disclose model, duration, usage and validation limits. The Overview explains how the prototype was tested.

The Overview shortcuts navigate to search or the review controls without sending a request. When a live result is available, the review shortcut opens its execution details. Use the returned run for provenance, elapsed time, corrections and token totals. Show an estimate only for known rates and complete usage. Separate a permitted recommendation from permission to expand, a resolved reference from support for a claim, and a recorded decision from external approval.

For questions, label the current question, cited passages, search results, additional context and decision policy separately. An insufficient response has no citations. Explain modeled staff time separately from reported revenue. Keep one previous completed answer in memory within the same case and allow a return without a second request. Clear search discards it. In Value scenario, explain which assumptions changed and which evidence limits still hold. Use consistent cents for displayed results and break-even wording while preserving the exact calculation and draft fields. **How we tested it** separates software checks, earlier hosted observations, a reproduced failure and limits on human and model evaluation.

## 1. The task and its completion

An AI product manager is preparing a decision with an operations owner. They must assess a proposed change to an administrative member-service case-summary workflow. Success means they can state a justified next action, identify the evidence and assumptions behind it, and record what would change that action.

The primary object is a **decision review**, not a model, chat thread, or portfolio metric. The interface opens an Overview explaining the product purpose, audience, workflow, pending request, plain-language assessment and next action. Numerical evidence is one explicit navigation action away; experienced reviewers may go straight to any working view.

The application should make three activities easy:

1. **Review evidence:** understand the proposal, inspect consequential findings, compare relevant groups, and open the cited source.
2. **Test assumptions:** see how stated economic assumptions affect the case, without presenting modeled capacity as realized cash.
3. **Record decision:** choose an action, explain the rationale, and assign the next review.

Overview introduces these three working stages of one review. Their visible labels are Evidence, Value scenario and Decision brief. The user can return to any stage without losing a draft. Each stage has one prominent next action. Sources open beside the review in a modal drawer, retaining context and returning focus when dismissed.

## 2. Evidence behind the interaction choices

| Guidance | What it supports | Our application |
| --- | --- | --- |
| [GOV.UK: Making prototypes](https://www.gov.uk/service-manual/design/making-prototypes) | Use realistic interactions to explore and test a design before committing to production | A clickable structural prototype that can be tested with a concrete decision task |
| [Carbon: Data table](https://carbondesignsystem.com/components/data-table/usage/) | Structured rows, clear headers, consistent density, and progressive disclosure for detailed data | Compare baseline and candidate by group; retain denominators and coverage; open evidence on demand |
| [W3C WAI: Modal dialog pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/) | Focus enters the dialog, remains within it, closes with Escape, and returns to its trigger | Native dialog used as an evidence drawer, with a heading and explicit Close button |

Additional references consulted for this refinement:

| Guidance | Selected application |
| --- | --- |
| [GitHub Primer accessibility](https://primer.style/product/components/form-control/accessibility/) | Semantic controls and field-associated accessible errors; retain the native browser primitives. |
| [OpenAI frontend guidance](https://developers.openai.com/api/docs/guides/frontend-prompt) | A quiet operational workspace with useful density and the repository's existing visual language. |
| [Anthropic frontend-design](https://github.com/anthropics/skills/blob/main/skills/frontend-design/SKILL.md) | Intentional hierarchy grounded in actual evidence; no new skill installation or imported aesthetic theme. |
| [Vercel Web Interface Guidelines](https://vercel.com/design/guidelines) | Visible keyboard focus, linked validation errors, practical hit targets and preserved user control. |
| [Microsoft HAX](https://www.microsoft.com/en-us/haxtoolkit/guideline/make-clear-what-the-system-can-do/) | Make capabilities and limits clear; keep human correction and judgment explicit. |
| [Google PAIR: errors and graceful failure](https://pair.withgoogle.com/guidebook-v2/chapter/errors-failing/) | Describe what failed and offer a useful recovery path while preserving work. |

These sources inform interaction principles. They do not prescribe this workflow, visual identity, or decision policy. The wireframe's layout and tokens below are proposed choices.

## 3. Information hierarchy

### Shared review header

Show the product name, explicit **Authored example · synthetic data** status, a labeled example selector, and persistent four-view navigation. Overview explains what the product helps a PM, operations and finance decide. It states **Decision requested** and **Current assessment** separately, with a clear action into the evidence. Working views retain the requested scope and assessment; **Your decision** belongs to the human brief. Keep detailed provenance inspectable rather than dominating arrival. The demo selector changes examples; it is not a production portfolio navigation model.

### Stage 1: Review evidence

The first visible content answers “What should I pay attention to?”

1. A concise headline describing the consequential finding.
2. The requested action and a clearly attributed proposal claim.
3. Baseline/candidate comparison by routine and complex cases, with an overall row, quality numerator/denominator, percentage-point changes, and observed coverage.
4. The applicable demo criteria. A failing subgroup remains visible when the aggregate improves.
5. Human work totals with a precise unit, followed by other claim findings in expandable sections.
6. A side summary of the authored recommendation and the next evidence needed.

Use **View source** actions next to the relevant finding or table. A source record contains title, version, date, type, exact span text, and the selected span. The drawer must not imply that existence of a citation establishes semantic support.

Recommended status language: Supported, Contradicted, Incomplete, Incomparable, Needs domain review. Deterministic criteria have their own label, **Demo criteria**, distinct from the authored narrative. A single universal “Verified” badge would conceal what was checked.

### Stage 2: Test assumptions

Explain the scenario before displaying its result. The default inputs are 40,000 monthly cases, 1.5 released minutes per case, $45 hourly value, $12,000 incremental monthly cost, and 40% useful realization. This scenario is separate from observed human-work measurements in the synthetic packet.

Group inputs in a single readable form. Display the sequence from released hours to potential capacity value, modeled realized capacity value, incremental cost, and value less cost. Show the break-even realization rate and the cost scope. Use “Modeled” in result labels. Unknown or invalid inputs produce an explicit unavailable state, never zero-filled benefits.

The useful decision question is visible below the calculation: what evidence would establish whether net time is released and the organization can use it? Changing these inputs must not override an unmet quality criterion.

### Stage 3: Record decision

Use a form with an explicit human action choice, rationale, owner role, and review date. The action is a local prototype record, not an approval in Humana systems. No action should be silently accepted simply because it matches the authored recommendation.

The wireframe permits a local draft and download of a JSON record. It stores drafts only in the current browser when storage is available. A successful save names the selected action and next review. A failure to persist is disclosed. The user can clear the draft.

An expansion option is unavailable while this example's demo criteria remain unsatisfied; the rationale for that restriction is visible. Other actions remain possible. Production authorization and policy enforcement must be implemented outside the interface.

## 4. Three demo journeys

| Example | What the user should discover | Useful action |
| --- | --- | --- |
| Quality regression | Overall quality improves from 95.6% to 96.2%, while complex-case quality falls from 92% to 80% | Revise the candidate before broad expansion; investigate the complex-case failure |
| Supported pilot | Complete, comparable synthetic evidence satisfies the declared demo criteria | Consider a scoped supervised next step and state its monitoring conditions |
| Missing evidence | Missing complex-case outcomes and human-work components prevent a supported expansion/productivity claim | Obtain the specified evidence and keep useful known findings |

The quality table is an illustrative observation, not a powered significance or causal analysis. Positive status applies only to the proposed demo criteria and scope. The product does not infer clinical safety or actual savings from it.

## 5. Proposed visual system

The connected style adapts the selected Ramp reference: white/neutral surfaces, dark text and focus, thin borders, restrained lime primary actions, amber for unresolved issues, red for substantive contradictions, and scoped green support. Status always includes a word or sentence, not color alone.

| Element | Proposed value or rule |
| --- | --- |
| Body font | Inter first with local system sans-serif fallback; no remote font dependency |
| Body text | 16px, line height approximately 1.5 |
| Main heading | Responsive, balanced, descriptive; larger purpose statement only on Overview |
| Long text | Approximately 65–75 characters per line |
| Layout | Persistent working navigation; paired comparisons and scenario/brief columns, stacked on narrow screens |
| Spacing | Consistent 4/8px-based scale; 24–32px between content groups |
| Table | Legible row spacing, aligned numbers, explicit units, short column labels |
| Primary action | One filled action at the end of the current stage |
| Secondary actions | Outlined or text buttons; source actions use clear labels |
| Decoration | No gradient hero, stock image, animated counters, or nonfunctional charts |

The concise visual implementation reference is [DESIGN.md](../DESIGN.md); connected semantic values live in `web/app/journey.css`; historical routes retain `web/app/tokens.css`. The tokens and reusable status/source/error components express this specification without importing a second design system. Task-critical labels and table details use at least 14px; body text remains 16px. The wireframe establishes hierarchy and interaction, not final brand approval.

## 6. State and content requirements

| State | Required behavior |
| --- | --- |
| Scripted example | Persistent label; no fake live-model progress or model attribution |
| Live review in the later build | Clear model/run provenance and independent check results; failures stay visible |
| Missing outcomes | Show observed/eligible coverage and unresolved count; no fabricated rate |
| Missing human work | State which components are unavailable; do not treat missing as zero |
| Zero denominator | Show “Not available” with the reason |
| Invalid scenario input | Place a specific message with the calculation; preserve valid inputs |
| Source unavailable | Preserve the finding but label it unsupported/unresolved as appropriate |
| Model timeout or invalid output | Return an explicit failure/handoff; do not silently substitute a scripted review |
| Draft save failure | Preserve the form and offer download; do not announce persistence |
| Source version changes | Mark the review for reassessment; retain the original reviewed version |

The wireframe implements the three authored examples, source inspection, scenario recalculation, input validation, navigation, and local decision drafts. Model execution, file ingestion, identity, source-version monitoring and collaboration are specifications for the subsequent build.

## 7. Accessibility and responsive behavior

Use real headings, labels, buttons, table headers, and fieldsets. All controls need visible keyboard focus. The source drawer uses a native modal dialog with Escape, a visible close control, focus containment, and return to the invoking control. Announce concise calculation and save results politely rather than reading every keystroke.

At narrow widths, stack the summary below the main review. Keep any table overflow within its own labeled region. Controls must remain reachable without clipping. The wireframe includes these behaviors, but it has not undergone a formal accessibility audit or broad assistive-technology evaluation.

## 8. First usability session

Give a participant the quality-regression packet without explaining the intended finding. Ask them to prepare a next action and show the evidence they would use. Then ask them to vary the realization assumption and record the decision.

Observe whether they can distinguish the proposal from the review, discover the complex-case issue, understand denominators and coverage, inspect the actual source, recognize modeled capacity, and articulate the next evidence needed. Record task completion and misunderstandings rather than collecting only preference ratings. Test a positive and incomplete example as well, so the design is not optimized solely for saying no.

## 9. Builder handoff

Open `design/wireframe.html` directly for the standalone structural example, or use the root preview command. Read `contracts/CONTRACT.md` before implementing components. In the actual app, source displayed values from the canonical packets and shared calculation modules. Do not copy fixture-specific branching into the live AI reviewer. Keep demonstration mode and live mode explicit, with separate output provenance.

## 10. Verification completed and remaining

Syntax and function-level checks passed for the embedded JavaScript, all referenced element IDs, the three example states, source-span rendering, the 25% and 40% realization scenarios, invalid-input behavior, and local decision serialization. The wireframe embeds the canonical demo packets and authored reviews, including the missing packet's 940/960 observed success and 96% coverage. The downloadable record includes the evidence snapshot, authored findings, assumptions, and human choice.

The reproducible checks in `tests/wireframe.test.mjs` also cover finite arithmetic/unsafe integers, unresolved source spans, and draft provenance. Unknown assumptions can remain null in a non-expansion decision; malformed or overflowing inputs cannot be saved. Restored drafts must match packet/review/policy bindings and require review and re-save before download. The tests exercise the actual embedded script with small DOM stubs; they are not browser automation.

Browser rendering and native keyboard behavior remain unverified in this environment: the installed browser executable was unavailable and its standard download was blocked. The function checks used a minimal DOM stub and do not establish visual quality, responsive behavior, dialog focus containment, or accessibility conformance.

Before the interview build is accepted, open the wireframe in a current browser and verify desktop/narrow layouts, table scrolling, all three stage transitions, source opening/Escape/focus return, keyboard-only form completion, restored drafts, invalid inputs, and downloaded record content. This is a short concrete review gate, not a claim that those behaviors have already passed a browser test.


## Web implementation scope — December 1, 2026

The React app follows the wireframe's neutral/teal evidence-first layout with explicit “Authored example · synthetic data” and “no live AI” labels. Quality-regression opens by default; the labeled Example case selector also opens supported-pilot and missing-evidence. Requested scope and owner remain visible in every stage. Native buttons support keyboard stage navigation and focus moves to the stage heading. The source drawer uses a native modal dialog, exact source spans, Escape, focus containment and return to the trigger.

All economic inputs are editable; blank means unknown, invalid values preserve other edits, and the calculation uses shared core code. Human choices start unselected. Expansion is unavailable while the demo gates fail. Rationale, change condition, owner role and a valid review date are required. Browser-local drafts are restored explicitly, must match evidence/review/policy/source versions, and require review and re-save before export. Restoration replaces the current form as disclosed next to the button and offers Undo restore to recover the prior edits. Changes invalidate the prepared export. Validation errors appear beside fields and the summary links focus those fields. An expandable check-scope explanation separates schema validity, source resolution, demo criteria, semantic support and human judgment. Clear removes the stored draft and its local history while retaining the form; its button explicitly names both. Successful saves retain prior saved records in the JSON export. History is editable browser data, not an immutable audit trail. Storage failures retain work and permit export without claiming persistence. Saves serialize through a per-packet browser lock and compare the stored revision. Another tab cannot silently replace a newer draft; the user may restore the latest draft or export their own work. A waiting save is invalidated by newer edits, and lock waiting stops after five seconds. Browsers without locks offer export rather than an unsafe write. No autosave is claimed: unsaved edits survive stage navigation; a native leave warning protects edits, but storage loss or a forced close can still lose them.

See the latest entry in `09_verification.md` for browser evidence; historical wireframe-only limitations above still apply to the original HTML wireframe.


## B04/B05 live-mode extension

Preserve the three stages, synthetic labels and authored default. A review-mode radio group selects authored or live behavior without making a call. Live mode requires an explicit request; show pending/cancel, failed/retry, unresolved and accepted states truthfully. While no live review is accepted, keep deterministic evidence/scenario/form controls available but conceal authored recommendations and disable decision save/export. Never relabel an authored result as a live fallback.

A successful live result identifies actual model and run, explains separately what schema/reference/policy checks establish, and keeps semantic support unevaluated. Expandable execution history retains initial/correction observations in the current session and offers JSON download. This is observable provider output/check history, not hidden reasoning or durable audit storage.

Mode switches, cancellation, retry and new results preserve human decision/scenario edits and invalidate prepared records. Delayed, cancelled or mismatched responses cannot become current. If server-provided binding changes, require a new request against it. A live human record contains the accepted run and original/corrected attempts. Restore uses only current matching input fields; historical browser runs cannot establish current trust after reload. Existing authored records and cross-tab save protections remain.


## B08 three-case behavior

Case navigation preserves each case's unsaved form in memory and names that limit; saving remains explicit. Browser Back/Forward selects the appropriate retained case. No automatic provider call occurs when selecting a case. Leaving a case cancels its pending live review; a late result must not become current even after returning. Saved records/history and restores remain packet-bound. Reloading requires explicit restore of the saved draft, with current-input validation and re-save before export.

Headlines, warning tones, table emphasis, policy explanations and scenario cautions follow actual current checks. The supported case permits a scoped supervised pilot decision, without implying general rollout, production readiness or causal benefit. Missing evidence shows 940 successful / 960 observed, 960 / 1,000 eligible (96% coverage), and 40 unresolved outcomes. Missing routine review/correction and complex correction minutes remain named unknowns; no total productivity benefit is fabricated. Observed quality can look favorable while outcome coverage remains insufficient. Authored recommendations stay labeled, and accepted live results retain their separate provenance and limits.


## Connected application integration — December 2, 2026

Default `/` is the new four-view journey; all three approved cases use the existing state engine. `/review` preserves the earlier evidence-first interface/provider lifecycle, while `/design/*` retains Phase A for comparison. New root-route browser tests supplement the retained state/concurrency/server suite. Design preview and harness set `REVIEW_LIVE_ENABLED=false`; the connected presentation exposes authored cases only.

The readable Decision brief carries scope, human action/rationale/condition/owner/date, canonical evidence, next evidence and current qualified scenario. The human fields update its text as typed; no model request or assessment adoption is triggered. **Use authored recommendation** is explicit. If any human field exists, a second explicit replacement confirmation is required. Action, rationale and condition are replaced together; existing owner/date are kept. Undo adoption restores the previous draft, and later human edits dismiss that undo to avoid overwriting newer work.

The helper explains that edits remain in this tab, **Save local draft** validates and stores in this browser, and **Export JSON record** downloads the prepared content-bound record with evidence, assumptions and retained history. Changes require re-save. A storage failure preserves the prepared export while reporting that persistence failed. Restoration remains explicit and version-bound. The readable brief is an on-screen preview, not a separate unbound Markdown download or operational approval.

Returning to Overview and switching working views never remounts the per-case state. Case switching preserves its form/scenario and cancels pending live work in the retained live interface. Existing revision/epoch/input-binding guards remain authoritative. No new arithmetic, provider behavior, evidence mutation or draft schema is introduced.


## Confirmed walkthrough repairs — December 2, 2026

After a reviewer enters a rationale, scenario changes must preserve the text and show its prior scenario alongside current assumptions and calculated results. New save/export is blocked until the reviewer updates the rationale or explicitly confirms that it still applies. The record persists the affirmed scenario and the type/time of affirmation; this is not an AI review or proof that the wording is sound. Returning to prior numerically equivalent assumptions does not require an unnecessary confirmation. Restore/undo, navigation and per-case drafts carry the appropriate affirmation; older drafts remain readable/restorable and require review before a new save.

The decision requested always represents the actual proposal, separately from the assessment and Your decision. Missing evidence requests expansion throughout the same team, matching proposal/p1. Its authored Test further assessment and outstanding outcome/work measurements must remain clearly distinct. The original connected-checkout walkthrough is agent-operated; design approval, agent review and actual human usability observations remain separate.

### Local source search in Evidence

In the opted-in local preview, a reviewer can search indexed synthetic documents for the active case. Submit keywords explicitly, inspect the exact page or row and source identity, or try another query after no matches. Discard stale responses on navigation or edits. A result is a retrieval match only. Searches do not generate or adopt an assessment, revise historical sources, modify scenario inputs or become part of a decision export. Recorded outputs retain their original supplied passages and appear only for compatible evidence.

### Evaluate your own initiative

From the connected or public case rail, enter a separate four-view review that starts in the browser. Keep the prior example's draft in memory and cancel any pending request. Accept a UTF-8 case file or non-overlapping aggregate CSV. Recognize the original four-row template up to 64 KiB and keep its standard path available. Provide a blank template and clear line/field errors. Require counts for totals and explicit outcome classifications for individual records. Preserve missing work as unknown. Explain eligibility, success, the proposal and whether groups are comparable. Show exact source rows and the resulting gate limitations. The standard template policy is illustrative. Mapped inputs use confirmed reviewer targets and deterministic calculations. A pass does not grant approval.

Keep inputs in tab memory, with deliberate discard or replacement. Keep custom inputs out of URLs, persistent browser storage, analytics and search indexes. Permit the optional counts analysis and, for mapped data, the separate previews described below. Keep economic assumptions independent of reported work. After a scenario changes, retain the rationale and require an edit or reaffirmation. Export by explicit user action only, with a disclosure of the data included. Use separate provenance for this record since the existing approved-packet schema requires synthetic examples. No additional dependency or service is needed for the restricted numeric template. A small CSV reader must fail closed on unexpected columns, malformed syntax or text, verified with negative fixtures. Reuse core aggregation and gates after validation so changes to the demo and CSV paths cannot drift.

#### Adaptive comparison

Profile columns in tab memory and allow inspection of values, blanks and types. Require the reviewer to confirm the row format, process roles, success definition and targets before computing a review. Never infer that a blank is a failed outcome or that groups are comparable. Reject extra processes instead of dropping rows. Check only the primary grouping against the targets. With no staff columns, report work as unknown and omit the productivity check. With selected but incomplete staff time, hold expansion. An alternate grouping or date trend changes only the evidence view. Offer original line inspection, unresolved filtering and bounded local questions. Distinguish a hypothetical best case and baseline-weighted sensitivity from observed results.

Keep the file hash, active mapping, definition, thresholds, case mix, summarized primary counts and scenario affirmation in a separate mapped decision. Explain that this includes labels and summaries, while individual records and privately explored dimensions stay out of the download.

#### Guided review of mapped data

Flag possible repeated or missing case IDs locally, with a line example when available. Count all rows until the reviewer changes the file. Offer optional column advice on a limited profile. Applying suggestions still requires human confirmation. Surface a few consequential patterns and their sources before exploratory controls. Keep them separate from the primary eligibility checks.

Place a compact Chat button on every results screen for examples, template and mapped studies. Open a side panel that fits the narrow viewport, focuses the question and can be dismissed with Escape. Keep up to six exchanges in the current tab per review and preserve unsent text across working views. Let people inspect cited comparisons and reach the source records. Keep the most recent answer visible, prior exchanges expandable and a clear action to remove chat. Support one-group references and ask for clarification when a reference is ambiguous. Keep local calculations available even when AI is disabled or exhausted. The enabled visitor flow previews the AI request on submit and offers a local action alongside it. Preview optional AI requests separately, name the destination and require fresh consent when the context changes. Prior conversation, business purpose, labels and staff minutes are optional. Exclude the conversation and setup advice from the brief. Navigation retains the draft, discards consent and cancels pending responses. A confirmed new study clears chat.

Use Data readiness to surface missing outcomes, case mix, double counting risks and limits on interpretation. Explain evidence thresholds separately from break-even assumptions. Show failing groups even when a summary is shortened.

A mapped study can supply a reusable setup. Preview column and label changes locally. Recheck process roles, outcomes and comparability before reviewing the new file. Do not transfer the earlier decision, chat or results. For a complete CSV projection, offer a local tracker with a dated source for each reported month. Keep the original projection fixed and flag a mismatch when inputs change. Allow reopening the tracker alone.

Offer a printable executive report after the reviewer completes a valid brief or saves an example decision. Preserve the existing affirmation rules. Name the assessment origin, human decision, assumptions, limitations and evidence identifiers. Include only recorded months matching the same review and assumptions. Keep reported amounts distinct from observed pilot measures and estimates.

Keep the four stages. Choose one value model in the scenario and preserve the other drafts in this tab. Describe the selected assumptions, unknowns and model estimates without turning them into observed outcomes. Show how the estimate relates to eligibility without choosing the action for the reviewer. Require an updated or reaffirmed rationale after a material change, even with the same dollar result.

#### Local review lifecycle

Use one same-URL history entry to enter CSV review. Store only a view flag for that transition. Browser Back and Forward switch between the originating example and the in-memory local work. Request a native warning before leaving a tab containing CSV work, even after a download request. Browsers may suppress it. A reload clears the data. Explain that missing staff minutes and an unconfirmed case mix can prevent expansion before the visitor submits inputs. Keep validation messages next to the relevant fields and move focus to the first invalid field. A spent allowance must leave a clear route through the local review when revisiting Evidence.

A new visitor can start the example directly or choose **Use your own CSV**. Show the four-row template before requesting any details and keep an example row in the instructions. An incomplete setup explains what is still needed. After an invalid replacement, offer explicit recovery of the last checked CSV. If local work exists, label the way back **Resume local review** without displaying private fields in the example.

Lead the assessment with the affected group, change and outcome gaps. Keep **Edit inputs** in Overview. Canceling, rejecting replacement or submitting identical content preserves assumptions and human work. Confirm before replacing changed inputs, then clear prior downstream state. Show scenario errors next to the field, including the percentage unit. A download request names the JSON file and explains that it cannot be restored as a draft. Never infer that a user has saved the file.

### Optional analysis of pilot outcomes

In Evidence, keep the rules-based finding first. The ordinary build offers a read-only preview. An enabled visitor build lets a person inspect the counts and case-mix answer, plus the numeric targets and anonymous group IDs for mapped reviews, consent once and explicitly send them. Identify the lab server and OpenAI, token counting, shared limits and the risk from small groups before consent. This counts-only analysis excludes the CSV, staff minutes, written inputs, financial assumptions and decision.

Leave consent unchecked on entry, after closing, and after every attempt. Leaving Evidence cancels pending work and cannot recall data already shared. On failure keep the local workflow intact. Show accepted analysis, suggested check, model, time, usage and cited source rows separately. It has no authority over the human decision. Keep the accepted response through navigation and scenario edits. Clear it on a confirmed change to the underlying study. Disclose the separate analysis in the Decision brief and JSON download. Clearing local data removes the tab copy only.
