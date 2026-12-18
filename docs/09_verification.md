# Verification record

## B04/B05 delegated software implementation — December 1, 2026

Started on the clean development foundation `d3daa42`, preserving its source and pending draft PR. Actual native helpers ran: `code_mapper` (read-only), two parallel `server_worker` / `interface_worker` builders with disjoint files, and `change_reviewer` after integration. The lead retained shared contracts, package/lockfiles, task state, build/test execution and delivery. Exact assignments, changed files and acceptance limits are recorded in [the task completion record](../tasks/B04-B05_live_review.md#actual-agent-execution-and-delivery-record).

Implemented the single server provider boundary and opt-in live UI, with trusted provenance/binding, at most one correction, a shared 30-second deadline, independent schema/reference/policy checks, stale-response rejection, preserved human edits and authored/live record compatibility. No runtime framework or dependency was added. Existing core, canonical data, root tests, JSON schemas, evaluation assets and lockfiles remain unchanged.

`npm run doctor` passed with the pinned browser outside the sandbox. Initial integration typecheck exposed the test environment's required `NODE_ENV` field; corrected without changing runtime configuration. The first full harness passed root/fixture/type/build checks but failed one real-route browser test: Next normalized the internal loopback URL differently from the browser Origin. The endpoint now compares the actual Host/Origin pair and rejects cross-origin/forwarded-host substitutions. Read-only review also found omitted trusted economics context and misleading success styling for unresolved findings; both were corrected and covered.

The integrated `npm run verify -- --scope full` checkpoint `.artifacts/verification/2026-12-02T01-54-10.970Z-a463afd8/summary.json` passed **37 root tests**, all three demo pairs and 30 evaluation-input expectations, typecheck, production build, and **50 web tests**. Its before/after fingerprint is `4713c04da8f28f85056ac8e8dbdc8670ac27ca28d62562265581771c0d1b2f5e` at `d3daa42`. Inspected the HTML report: 50 expected passes, zero failures/flakes/skips, eight screenshots. Visually inspected controlled live ready, failure with preserved form and narrow unresolved/correction views. Final screenshot review prompted a small copy correction: a failed request must not imply the model already reviewed the packet. The final committed-candidate run and CI artifacts are linked in the delivery PR; this checkpoint precedes that copy assertion and completion documentation.

No live-provider smoke run occurred: provider/model and spending authorization were not established. Controlled responses establish software behavior only. B04/B05's real-provider acceptance remains incomplete; model quality, semantic support, usability and ROI are unmeasured. Session/local history is not durable immutable storage, cancellation can still incur provider usage, and same-origin checks are not enterprise authentication. B08, RAG, evaluation, merge and deployment remain outside this slice.

## Agent-development groundwork — December 1, 2026

Applied the supplied `agent-development-foundation.patch` on `codex/agent-development-foundation` after checking its SHA-256 (`66f26534d29a761f88477cb2d2548ac72fe9fcdb2852c7c01464101cf2e5348c`) and confirming local/remote `main` still matched base `0200effbc80f335684ccdc31a223e7c735e908d0`. The applied source tree exactly matched manifest tree `3ca67155c2f0bacc9f7c5bedd9bafc99b955eabe`; this verification-history entry is the only addition to the supplied patch. Existing product implementation and lockfile were preserved. GitHub currently reports the repository as public; the private-repository entry below records its earlier creation state.

Prepared dependencies with `npm ci --prefix web`. On macOS with Node 26.7.0 (supported minimum 22; CI targets 24), `npm run doctor` initially reported the browser blocked by the execution sandbox. Repeating it with authorized execution outside that sandbox passed all readiness checks using the already installed pinned Playwright Chromium. No browser download was needed.

`npm run verify -- --scope full` **passed**: 37 root tests (28 existing plus 9 harness tests), all three demo pairs and 30 evaluation-input validity expectations, web type checking, production build, and 20 web tests (6 boundary/state/contrast tests and 14 browser journeys). The run summary is `.artifacts/verification/2026-12-02T01-21-13.295Z-e0d918e4/summary.json`; source fingerprints before and after both equal `84a1b9d3df5eb7f8c32a3987175353ad207229ad43e039901637248d612c725c` at base `0200eff`. This run covers the exact supplied patch, before adding this history entry. All five steps passed; none were blocked, skipped or stale.

Inspected the run's HTML report data: 20 expected passes, zero failures, flaky tests or skips, and five retained screenshot attachments. Visually inspected desktop evidence, source drawer and mobile decision screenshots. A read-only helper reviewed the actual harness/CI/reporting diff without finding an established implementation blocker. Source review does not replace execution. Generated reports and the bundle's earlier Linux evidence remain outside source commits; the earlier bundle browser blocker is resolved by this local run.

The setup adds repeatable verification, explicit outcomes and revision binding, task/delegation guidance, and CI artifact retention without adding runtime agents or dependencies. Windows process cleanup and fresh native Codex loading/invocation of custom role files remain unexercised. CI execution and artifact delivery for the committed candidate are reported in its draft PR. No live model call, model-quality evaluation, merge or deployment occurred. `tasks/B04-B05_live_review.md` remains queued as the next product task.

## GitHub setup — December 1, 2026

Created the private repository [FelipeF2310/ai-investment-lab](https://github.com/FelipeF2310/ai-investment-lab) and pushed the initial source commit `b558c40` to `main`. Local `main` tracks `origin/main`. Reviewed the 74 staged files for credential patterns and unintended generated/dependency files; none were found. `.env.example` contains empty credential placeholders; actual environment files, dependencies, build output and browser artifacts are ignored. Synthetic evaluator fixtures remain repository source and are still excluded from application/model inputs. No application deployment was performed.

The earlier entries below describe the state at their recorded checkpoints; their pre-publication statements are historical.

## D01 design/reliability refinement — December 1, 2026

The previous first-path results below are retained as history. This refinement was checked locally using the same Node/Next/React/Playwright runtime; Ajv and ajv-formats versions are pinned in `web/package-lock.json`.

| Ticket scope | Implemented behavior / acceptance | Actual checks and result | Remaining limits |
| --- | --- | --- | --- |
| B01/B03 loader | Standards-based schema checks, requested packet version and complete content binding; structural validity does not imply resolved references or semantic support | Schema boundary, calendar-date/unknown-field/noncoercion tests; stale-content restore rejection; wrong-version browser route; type check and production build passed | Fixed approved packet only; root cross-record checks remain necessary. No live request/model quality claim. |
| B02/B03 design | Semantic tokens and shared status/source/error controls; readable citation controls; separate explanations of the five check/judgment meanings | Existing source/keyboard/mobile workflows passed; linked errors focus their fields and expose accessible descriptions; seven representative text/background pairs meet 4.5:1; desktop/mobile screenshots inspected | Not a comprehensive WCAG or assistive-technology audit; no user study. |
| B06/B07 authored local record | Explicit editing/saving/saved/export-only states; native per-packet lock and revision comparison; five-second lock timeout; immutable snapshots within editable local history; undo restore | Two-tab overwrite prevention, edit-during-wait rejection, missing-lock and timeout recovery, injected storage failure, retained history, restore/export/clear checks all passed | History is quota-limited local storage. Locks coordinate cooperating current-version tabs only; external storage edits and older app versions are outside that protocol. Forced close can lose unsaved edits. |

Final commands/results:

- `npm test` at root: **28/28 passed** (25 original tests preserved, plus 3 generated/metamorphic tests covering 100 scale factors, 101 realization values and source/metric permutation).
- `npm run check`: **all 3 demo packet/review pairs and 30 evaluation-input validity checks passed**, including the two intentional rejections.
- `npm run typecheck --prefix web`: **passed**.
- `npm run build --prefix web`: **passed**.
- `npm test` in `web/`: **20/20 passed** (6 boundary/state/contrast tests and 14 browser workflow tests). Test servers shut down automatically.

The first web test attempt exposed native JSON-import attributes needed by the Node boundary tests. Three existing browser assertions also assumed synchronous localStorage writes; they now wait for the actual visible save/clear completion. Final tests ran after those corrections, with no weakened acceptance conditions.

Reviewed generated screenshots: desktop evidence, source drawer, mobile assumptions and mobile decision form. The existing in-app preview host was unavailable in the prior run; this refinement was verified with the local automated browser and screenshots, not a user-facing preview handoff.

No model/network adapter exists yet, so no provider-fault or stale-model-response test is claimed. Those checks remain B04/B05 acceptance requirements. No evaluator label was imported into the application or test model context; no model was called. Existing core modules and original tests remain unchanged. There was no remote CI run, publication, deployment, model evaluation, operational ROI study or human effectiveness measurement.


## Web first path — December 1, 2026

Verified locally on Node **26.7.0**, Next.js **16.4.6**, React **19.3.1**, TypeScript **7.0.2**, and Playwright **1.65.1** with Chromium **159.0.8154.6**. CI is configured for Node 24 but has not run remotely.

| Check | Observed result |
| --- | --- |
| Baseline and final `npm test` at root | 25/25 passed; existing domain and wireframe tests unchanged |
| Baseline and final `npm run check` | 3 demo packet/review pairs passed; all 30 evaluation inputs matched intended validity, including the 2 intentional rejections |
| `npm run typecheck --prefix web` | Passed, including Next route type generation |
| `npm run build --prefix web` | Production build passed |
| `npm test` in `web/` after build | 8/8 browser tests passed against an automatically started production server |
| Desktop and narrow visual inspection | Inspected generated screenshots of evidence, source drawer, assumptions and decision form; 390px layout keeps table overflow within its region |
| Application data boundary | Unknown packets show unavailable state; evaluation/private-label/data paths return 404; no evaluation path imports/references found in application source or compiled static chunks |
| Foundation preservation | Byte comparison against the supplied ZIP confirmed core modules, canonical data, prompts, original tests and HTML wireframe remain unchanged |

The browser suite checks subgroup/aggregate values, eligible/observed/unresolved counts, 9,000/6,900 work totals, exact cited text, selected-span visibility, heading focus, Tab/Shift+Tab containment, Escape and trigger focus return, keyboard stage navigation, 40%/25% economics, unknown/invalid/overflow inputs, zero potential value, stage edit preservation, required decision fields, blocked expansion, save/export provenance, explicit restore/re-save, edit invalidation, stale/malformed/blocked drafts, storage failure, clear and narrow layouts.

Browser checks initially exposed a dialog Tab-focus issue; an explicit cycle over its sole close control fixed it. Visual inspection moved the selected span ahead of other source context. The final suite passed after both changes. One initial test selector also matched Next's route announcer; the decision validation region now has an explicit accessible name.

The Chromium download and test server required execution outside the sandbox after DNS and bind restrictions. Download and final tests succeeded. Opening a user-facing in-app preview was attempted, but its browser host was unavailable. Automated browser execution and screenshot inspection succeeded independently. Temporary servers were stopped after verification.

No live model calls, paid model service, model-quality assessment, human usability study, broad assistive-technology audit, deployment or GitHub publication occurred. Only the authored quality-regression application path is implemented. Other canonical fixtures remain in the original wireframe and foundation. The project is an extracted working folder without its own `.git` directory; no commit history was invented. The standard fixture validator read the candidate acceptance inputs for structural validation; they were not used for prompt tuning or model evaluation, and private expected labels were not read by application work.

Reproduce from the repository root:

```bash
npm test
npm run check
npm ci --prefix web
npm run typecheck --prefix web
npm run build --prefix web
cd web
npx playwright install chromium
npm test
```

Browser tests own port 3105. Generated screenshots/traces under `web/test-results/` are ignored. For interactive use run `npm run dev --prefix web` from the root, then visit `http://127.0.0.1:3000`.

## Historical foundation verification

Verified during creation of this foundation using Node 24.22.3. These results apply to the delivered code and authored fixtures, not to a live AI model or a production system.

| Check | Result | Practical meaning |
| --- | --- | --- |
| Core behavior tests | 17 passed | Counts, denominators, missingness, source binding, policy gates, economics and review-envelope constraints behave as tested |
| Wireframe function tests | 8 passed | Actual embedded JavaScript agrees with canonical examples; tested arithmetic, references, overflow and draft-binding cases behave as expected |
| Demo packet/review validation | All 3 packets and all 3 authored reviews passed | Structure, references, versions, calculations and expected demo-gate states are consistent |
| Evaluation input validation | All 30 matched intended validity | 28 structurally valid; D10 and D18 deliberately invalid and rejected |
| Local preview routes | 7 checks passed | Permitted preview assets served; evaluation/private labels and an unimplemented API route were unavailable |
| Local Markdown references | All resolved | Packaged document links point to existing files |

The wireframe checks use minimal DOM stubs in Node. They do not execute a browser layout engine or establish keyboard/focus behavior. Browser rendering and interaction review could not be completed because a working browser executable was unavailable and the standard download was blocked. The experience specification supplies the exact remaining desktop/narrow-screen/keyboard check.

No real model calls, model-quality measurements, user study, Humana integration, causal analysis, or financial-return measurement were performed. Example reviews are authored and labeled. The included economic figures are scenario calculations.

## Codex and GitHub handoff

Repository documentation, a proposed application location, a feature-intake document, a pull-request template, and a GitHub Actions workflow were added to the foundation. The workflow is configured to run `npm test` and `npm run check` on Node 24. The 25 local tests and fixture checks passed again after this update; local Markdown links resolved, and the workflow YAML parsed with the intended triggers, read permissions, and check commands. The workflow has not run on GitHub, and no remote repository, deployment, or live model connection was created by this handoff. The `web/` directory currently contains guidance only.

## Reproduce

```bash
npm test
npm run check
npm run preview
```

The first two commands require no network or model credentials. The preview is local and read-only apart from browser-local drafts and user-initiated downloads. Open `http://127.0.0.1:4173` and use the browser checklist in the experience specification.


## B08 three-case integration — December 2, 2026

`npm run doctor` passed on the starting foundation. Final integrated `npm run verify -- --scope full` passed on macOS / Node 26.7.0: 37 root tests, fixture validation, typecheck, production build and 62 web tests. The retained report has zero failures/flakes/skips and ten screenshot attachments. Summary: `.artifacts/verification/2026-12-02T02-42-09.541Z-9577b1ba/summary.json`; base `5e870b6`, identical before/after dirty fingerprint `4c4c29fbb446548f5aedecb7500041c27a3d28923e88a8ac8e9bcc37d07ae020`. These documentation completion notes follow that run; the delivery PR records final commit checks.

The lead inspected positive desktop, regression desktop and missing-evidence narrow screenshots. Cases distinguish observed success/coverage, preserve unknown work and bind saved/exported records. Six new browser journeys exercise case/back navigation, drafts, delayed responses and waiting saves; six boundary tests exercise source-only inputs and case identities. The actual two implementation workers, focused reviewer, retained failed runs and corrections are recorded in [B08](../tasks/B08_three_case_demo.md). The last visual correction prevents the Unknown badge from overlapping its label and has a browser geometry check.

Provider smoke preparation used the existing adapter payload and proposed documented-compatible model only. No real provider request, output, usage, semantic claim inspection or reliability result exists. B04/B05's real-provider acceptance remains open; authored fixtures and controlled browser responses do not satisfy it. No model/user evaluation, RAG, merge or deployment occurred.


## B09 preparation — December 2, 2026

Asset verification and evaluation preparation have separate evidence. The local-only document bundle is excluded from Git/public app routes: four pinned input hashes matched, all nine supplied verifier checks passed, and the asset worker inspected all 15 rendered PDF pages. The complete release copy remains byte-identical; the generated current verification record is retained separately. This establishes asset consistency, not retrieval or model quality.

`npm run prepare:evaluation` produced 12 explicitly controlled captures through the existing engine (18 controlled invocations, zero provider calls). Actual usage/cost and semantic/human judgments remain unmeasured. Batch: `evaluation/runs/controlled-aa1cd078-2647-4c7e-852c-3051272b7169/summary.json`.

`npm run verify -- --scope full` passed: 37 root tests, fixture checks, typecheck, build and 66 web tests, with no failures/flakes/skips in the inspected report. Summary `.artifacts/verification/2026-12-02T03-07-43.921Z-41cea875/summary.json`; identical before/after base `6c59b32` + dirty fingerprint `ac6b19afc85ccc1269a48a9a343a2d0daa23a7f81537fe19de603c35cbe148b5`. Completion documentation was written afterward; delivery evidence names the final commit. See [the task](../tasks/B09_preparation.md) for actual assignments, asset tooling, limits and review disposition. Actual-provider acceptance and B09 evaluation remain open. Acceptance cases were not used for runner development or scored; the preserved fixture-validity command remains only a software check.
# B09 genuine capture and extraction — December 1, 2026

The integrated full harness passed on the unchanged candidate fingerprint `a3b0ccd629eea7ae883a1542ad24fb4a87564ebbcc7d1f87b60cbd8f3cecd8ec` over base `48bbd28`: 38 root tests (including 10 Python extraction cases), fixture checks, typecheck/build and 78 web tests. Summary: `.artifacts/verification/2026-12-02T03-56-13.288Z-8ecc4416/summary.json`. Subsequent completion documentation and final-commit CI are identified in the delivery PR.

Actual extraction produced 27 passages from 15 allowlisted files: 15 PDF pages and 12 CSV rows. All 12 aggregate records/43 canonical spans reconciled with zero errors; three unknown work cells remain null. Original release hashes remained unchanged. Worker report: `.artifacts/document-extraction/worker-report.json`; [current task](../tasks/B09_live_capture_extraction.md) records exact local output/digest and independent review.

The separate controlled command still passed with 12 captures/18 controlled invocations/zero provider calls. Actual preflight records explicit campaign authorization but blocks dispatch for absent credentials and unverified input accounting; its candidate byte bound of 22,150 exceeds 20,000 and is not observed usage. Actual provider calls, reservations and usage-derived spend remain zero. These software/extraction results do not complete B09, establish model quality, or satisfy the open genuine smoke/cited-claim acceptance.


## Sol accounting and bounded CLI continuation — December 1/2, 2026

Continued from `90fb3b3` with two actual workers: provider_readiness (immutable count transport/safe diagnostics/23 controlled tests) and cli_handoff (three Node scripts/14 state tests). Reused provider_readiness for focused read-only review, then corrected completed-stage reporting and unknown-outcome dispatch blocking. Lead integration tests cover exact/fresh/schema-bound counting, shared request/money ceilings, per-review deadline, correction recount, model identity, unknown reservations and 16 valid development inputs with D10/D18 rejected before both transports. Controlled fixtures are not live model evidence.

The [current task](../tasks/B09_sol_cli_continuation.md#actual-execution-december-2-2026) records actual execution on clean `7c50ae8`: full local verification passed 53 root and 107 web/browser tests plus fixtures/typecheck/build; branch and synthetic-merge CI passed separately. Trusted native hooks produced three continuations and a blocked stop with automatic completion. After credentials became available, the genuine smoke passed cited-claim inspection and all 16 valid development cases returned ready; D10/D18 rejected before dispatch. The canonical campaign retains 17 count plus 17 generation requests, $0.832152 reservations and $0.375252 usage-derived estimate, with no unresolved dispatches or accounting violations. Exact input counts matched usage for every generation. No correction was needed, so actual repair effectiveness was not measured. These captures and the D01–D03 developer spot-check do not constitute formal scoring or a reliability study. B09 scores and participant observations remain open; GPT-6 Pro cross-session connection remains unconfigured. Existing extraction/index remains unchanged. Post-run documentation commits and their CI are separate from the frozen model-execution revision.


Native acceptance follow-up: installed CLI discovery confirmed the second session was opened from home, where no project hooks load. The repository path exposes both definitions without errors; the user trusted them through `/hooks`. An isolated native CLI exercised continuation and revealed multiple Stop notifications share a turn ID. The lead corrected over-deduplication to include a digest of notification content, added a same-turn multi-stage/duplicate regression, and required a fresh candidate gate. Final revision/CI/native-activation evidence is retained in the ignored completion package and PR description; previous results above remain evidence for their original revisions.


## Connected design — December 2, 2026

Clean `d038c134bec8b341c120dfe79f125ab9da05208a` passed `npm run verify -- --scope full` with the existing pinned parser selected through `CORPUS_PYTHON`: 53 root tests, fixtures, typecheck/build and 125 web/browser tests. Summary `.artifacts/verification/2026-12-02T17-26-06.281Z-22567ca0/summary.json` has identical clean before/after identities. Initial parser and browser-sandbox prerequisites were explicitly blocked, preserved and resolved; see [B11A](../tasks/B11A_design_directions.md) for exact commands/reports. No test weakening or provider dispatch.

Twelve root-journey checks cover the new Overview/navigation, all three cases, canonical sources/focus, edited/unknown/invalid scenarios, local brief typing, protected adoption, in-tab drafts/history, bound exports/restore, stale queued save rejection and changed-binding protection. Retained legacy/provider tests use `/review`; they are supplemented, not treated as sole proof of the new root interface. The historical design checks still run on `/design/*`.

Independent review inspected 24 rendered states at desktop/narrow sizes plus source interactions and six actual exported authored records, then repeated after coverage-label/text-size/header/helper corrections. Functional checks and rendered agent review pass within this scope. Human feedback, broad accessibility testing and measured user effectiveness remain pending. All review data is public synthetic material; B09/provider observations remain unchanged.

## Document checkpoint December 17, 2026

Search uses the current local index across all three cases. Quality regression and Supported pilot also have separately selected historical outputs on the prepared workstation. The earlier Missing evidence recording was excluded because the case changed. Shared citation roles are labeled together in the viewer and preserved in the export.

The two known v2 development inputs yielded one timeout and one answer. The remaining offline review ran once on 84c4ced with a specific 90-second exception. The response arrived in 27.620 seconds. All five prewritten factual checks matched, with ambiguity about the direction of three references across two findings. This is limited development evidence. The 16 earlier B09 development captures received independent developer review. Human adjudication, structured walkthroughs and the paired assessment remain incomplete.

The canonical campaign has consumed 82/200 requests with $1.972256 reserved and a $0.984778 known estimate. Both prior generation timeouts remain fully reserved. The single-use exception is consumed. Do not replay it. See the [current task](../tasks/THURSDAY_DELIVERY_2026_12_03.md) and [demo walkthrough](06_demo_and_interview.md).

### Historical Thursday checkpoints

The figures, worktree names and running previews below refer to their respective checkpoints. Use the [task record](../tasks/THURSDAY_DELIVERY_2026_12_03.md) for the active handoff and the [verification map](13_verification_map.md#thursday-document-work-local-development) for setup.

Review [draft PR #9](https://github.com/FelipeF2310/ai-investment-lab/pull/9), branch `codex/thursday-delivery`, stacked on the approved connected design. The action/reference implementation and targeted-generation checkpoint is `5459d9b99476dee18d2b46f3e3497f8cc6927fe1`: full Node 24 verification passed **98 root tests and 194 web/browser tests**, fixtures, TypeScript and production build. Subsequent checkpoints follow below. The original document study remains attributed to `d4c6d4de4550de2929ab1d2c9410e8971378bbe0` and its separate historical checks; its captures are unchanged.

Actual document execution: one inspected retrieved-document smoke, **12 development outputs (six full/retrieved pairs)** and one passage-removal observation. Separate agent review identified two material cost-evidence omissions in retrieved contexts and four finding-level citation-locality gaps. The removal run appropriately lost support for removed evidence. These are small synthetic observations, not reliability or user-effectiveness measurements.

The reserved assessment stopped at **0 ready / 4 planned outputs: one failed, three unattempted**. Three invalid references caused a correction attempt whose input-count request timed out. The rejected draft also used an action code inconsistent with its rationale. No correction generation or subsequent assessment was dispatched. Preserve the failure; do not replay claimed groups.

After the December 3 count recovery, canonical accounting is **66/200 requests (34 counts, 32 generations)**, **$1.568954 retained reservations**, **$0.804624 usage-derived estimate**, not invoice-confirmed. Failed `call-065` was explicitly abandoned with its unknown outcome retained; a new count-only probe (`call-066`) returned **4,514 input tokens** within the 20,000-token ceiling. No answer was generated or batch replayed. All 253 original campaign files retained their hashes; the only additions were the reconciliation receipt and the new count's reservation/observation. There are no unresolved accounting blockers at this checkpoint. Historical model results remain unchanged, including the incomplete reserved assessment. B09 remains open for structured human walkthroughs/adjudication; design approval and Felipe's positive application feedback are recorded separately.

The separately versioned follow-up at `5459d9b` completed **one smoke and two targeted regressions**, all ready without correction. Separate developer inspection covered all **18 consequential targets** and found no consequential action/reference defect in those outputs. The formerly failed context now uses `test_more` for bounded candidate continuation with exact references; the other regression no longer makes its previous locally unsupported work/scenario equivalence. These are reused development inputs, not fresh assessment or evidence of general reliability.

At the targeted-repair checkpoint, cumulative accounting was **72/200 requests (37 counts, 35 generations)**, **$1.721740 retained reservations**, **$0.891860 usage estimate**, not invoice-confirmed. This follow-up consumed six requests and an estimated $0.087236. All 256 files present before the repair remain unchanged. The historical reserved assessment is still 0/4 ready, and its failed output is not replaced by the new regression. Current evidence is indexed in `.artifacts/thursday/action-reference/outcome.json`; the task records actual advancement from recovery through repair, verification, smoke, inspection, regression and delivery.

On this workstation, the current loopback preview is `http://127.0.0.1:3213/`. Start it from the Thursday worktree after verification (keep the build and running preview serialized):

```sh
cd /Users/felipefurtado/Projects/ai-investment-lab-thursday
REVIEW_LIVE_ENABLED=false AIL_LOCAL_DOCUMENT_SEARCH=true AIL_LOCAL_DOCUMENT_RECORDINGS=true npm run start --prefix web -- --hostname 127.0.0.1 --port 3213
# Stop the foreground process with Ctrl-C.
```

The integration owner's optional local recording preview adds `AIL_LOCAL_DOCUMENT_RECORDINGS=true`. It uses the fixed ignored recording manifest, makes zero provider requests and can display private local sources; do not publish that panel or its captures. Public authored journeys remain available without those assets.

Native canary continuation, sticky interruption and recovery were observed for the earlier engine. The subsequent typed-checkpoint extension requires explicit reconciliation and fresh affected activation evidence. The existing home-directory coordinator does not load project hooks. Do not claim unattended delivery until the actual worktree-hosted session is observed. The separate GPT-6 Pro connection remains unconfigured.

The additive fresh-assessment follow-up uses one fixed local allocation, separate from the original failed study and the completed targeted regressions. Its coordinator-only commands are `node scripts/evaluate-documents.mjs assessment-followup-smoke` and `node scripts/evaluate-documents.mjs assessment-followup`. They require the ignored, frozen `.artifacts/thursday/assessment-followup/execution.json`, reconciled private sources, a pinned rubric, current full verification and (before assessment) the inspected current smoke. They do not run from a public checkout without those local prerequisites. One new smoke and exactly two full/retrieved assessment pairs are permitted; prior attempted packs and claimed-group replay are rejected. Current results remain in the Thursday task until actual execution and source inspection are recorded.

The subsequent assessment runner is verified at `2f0f793`: **98 core and 203 web/browser tests**, fixtures, TypeScript and build passed locally and on GitHub. After an inspected one-review smoke, its four-review assessment stopped at **1 ready, 1 generation timeout, 2 unattempted**, with **zero complete comparison pairs**. The one returned output's six targets and three predefined critical issues passed separate developer inspection; the timed-out review has no output to score. Prompt/retrieval behavior was unchanged and historical results remain intact. Source authoring/reconciliation exposure means this is not a blinded or sealed benchmark.

Current canonical accounting is **78/200 total requests**, **$1.872702 retained reservations**, and **$0.953536 known usage estimate**, not invoice-confirmed. New generation `call-078` timed out without usable output or usage; its full **$0.049736 reservation** remains. Further paid execution is blocked pending authoritative reconciliation. This is distinct from the completed count-065 recovery. Both follow-up stage claims are consumed: do not rerun the commands to recover the failure, reset the allocation or extend the 30-second deadline. Evidence: `.artifacts/thursday/assessment-followup/outcome.json`. Human walkthrough and current-root native activation remain open.

The RAG software follow-up at `7257423` fixes both known development cost-page omissions without increasing the eight-passage budget. Retrieval first covers positively matching source documents, then fills spare slots by score; versioned context identity preserves historical recordings. All six development selections retain five sources, and the full harness passed **98 core and 211 web/browser tests**, fixtures, TypeScript and build. Eight new controlled regressions and an independent historical-recording check passed. This is deterministic retrieval evidence, not new model-quality evidence. Zero provider calls were made; all 319 campaign files are unchanged. The local browser recording is configured for Quality regression only; Supported pilot and Missing evidence explicitly report no recording while their authored journeys remain available. The next live evaluation remains blocked by the accounting and consumed-stage conditions above; old results do not validate the new retrieval version.

Felipe then explicitly authorized two new development accuracy checks. A narrow continuation preserves the original unknown usage/reservation and scopes execution to two fresh trials, at most eight additional requests/four generations/$0.32 in reservations. Candidate `af7d4f3` passed **98 core and 224 web/browser tests** plus independent review. `retrieval-smoke` and `retrieval-development` use the fixed ignored `.artifacts/rag-live-followup/execution.json`, retaining old plans and reselecting from the pinned development index. They are paid, claim-bound commands, not replay/recovery commands.

The first actual v2 review timed out at the existing 30-second limit after its successful 4,876-token input count. It returned no answer or usage; the second review did not run. Accuracy remains unscored. Current accounting is **80/200 requests, $1.922454 reserved, $0.953536 known estimate**, with **$0.099488** of unknown-generation reservations retained. A new uncertainty blocks even the scoped continuation; no automatic retry or deadline increase occurs. All 319 pre-existing files are unchanged, with twelve additive campaign records. The next actual evaluation needs an explicit deadline/allocation decision. See the Thursday task and `.artifacts/rag-live-followup/outcome.json` for the preserved result.
