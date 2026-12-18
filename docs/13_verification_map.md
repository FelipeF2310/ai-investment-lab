# Verification map

Use this map to turn an implementation claim into an observable check. It describes the current authored application and the explicitly unfinished capabilities. Source paths and test names are the entry points; inspect the current tests before changing a behavior.

## Commands and evidence

Run commands from the repository root:

```bash
npm run doctor
npm run verify -- --scope core
npm run verify -- --scope web
# Alternatively, run both scopes together:
npm run verify
```

`core` runs the root behavior tests and synthetic-fixture validation. `web` runs web type checking, production build and the Playwright suite. `full`, the default, includes both. The runner preserves available results even when a later prerequisite is blocked and returns a nonzero result for a failed or blocked required check. Follow the actual summary for what ran.

If installation is needed, follow the commands in the [README](../README.md). Doctor diagnoses; it does not install. The browser suite starts its own production server, waits for readiness on `http://127.0.0.1:3105` and cleans up that process. Keep the port free and avoid running a separate server for this suite. Interactive development uses port `3000`; the original wireframe uses `4173`.

Each verification run writes `.artifacts/verification/<run>/summary.json` and step logs. Read its scope, status, source identity, executed steps and any stale-source indication before citing it. The run's `browser-report/` and `browser-results/` hold the Playwright report, screenshots and retained failure traces, keeping evidence separate from later runs. Direct `npm test --prefix web` uses the usual `web/playwright-report/` and `web/test-results/` instead. CI retains relevant artifacts. These outputs are ignored local artifacts, not source files to commit. Review outputs before sharing. A report's presence alone does not mean that its checks passed.

## Implemented behavior

| Behavior / requirement | Reproduce or inspect | Existing enforcement / driver | Relevant negative case |
| --- | --- | --- | --- |
| Review the defined regression; F01–F03, F11 | Open `/` or `/?packet=quality-regression`; inspect the complex row and `View source pilot-data / m4`; close with Escape | `core/calculations.mjs`; `web/components/review/source-drawer.tsx`; `review.spec.ts` test “regression evidence, exact totals, source focus and keyboard stages” | Overall 95.6% → 96.2% must not hide complex 92% → 80%; focus returns to the opening control |
| Preserve missingness, denominators and complete human work; F02, F05 | Inspect fixture-derived quality/coverage and all human-work components | `tests/core.test.mjs`, `tests/invariants.test.mjs`, `scripts/validate-fixtures.mjs`; web exact-total assertions | Zero denominators, missing correction work, unresolved outcomes, invalid counts, missing slices and changed row ordering |
| Reject malformed or unapproved input; F02, F05, F10 | Inspect `web/lib/server/reviews.ts` and `schema-boundary.ts`; request an unknown packet or mismatched version | `web/tests/boundary.spec.ts`; `review.spec.ts` test “unapproved packets and private fixture paths are not served” | Unknown fields, malformed dates, coercion attempts, invalid reference and arbitrary file/fixture paths |
| Calculate a separate economic scenario; F07 | `Test assumptions` → `Use 25% realization`; then clear or invalidate an input | Shared `computeEconomics`; root scenario/invariant tests; browser sensitivity test | $6,000 → −$750; blank remains unavailable, unsafe/overflowing inputs never become saved numbers; edits survive stage changes |
| Preserve current human decision and provenance; F09, F10 | `Record decision`; fill required fields; save, export, reload, restore and edit | `web/lib/domain/decision.ts`; browser save/export/restore and malformed-draft tests | Export is read back and asserted; edited or restored state needs a new save; wrong bindings and blocked expansion cannot masquerade as current |
| Handle competing or failed local saves; F10 | Exercise two tabs, held locks, missing Web Locks and storage faults through the browser tests | `web/lib/domain/draft-storage.ts`; boundary reducer tests; browser concurrency and recovery tests | Late saves cannot overwrite edits or newer drafts; blocked lock wait terminates; history and user work survive |
| Keep task controls accessible; F11 | Keyboard stages/source dialog, field error focus, narrow viewport | Browser source/error/narrow tests and boundary token-contrast check | Lost focus, unreachable actions, uncontained overflow or an error disconnected from its field |
| State what checks establish; F03–F05 | Inspect the authored-example label and the separate check explanations | `validateReview` / `assessReview`; `review.spec.ts` test “explicit check scopes do not conflate structural validity with semantics or human judgment” | A resolved citation must not imply semantic support, a live model run or human approval |

Test files in the table are relative to `tests/` or `web/tests/` as named. The map intentionally groups checks by user behavior instead of reproducing every assertion. The [experience specification](02_experience_spec.md) remains the behavioral authority.

## Planned capability and the evidence still needed

| Capability | Present today | Next evidence required |
| --- | --- | --- |

| Live evidence reviewer; B04 | Provider/endpoint implementation, trusted binding/provenance, independent schema/reference/policy checks and deterministic transport tests | Authorized configured provider smoke run on approved evidence; retain actual output/usage and versions |
| Bounded correction and request lifecycle; B05 | Deterministic timeout/parse/reference/second-failure tests, one-repair accounting, retained outputs and browser supersession/error paths | Authorized real provider smoke complements software lifecycle evidence; no model-quality inference |
| Retrieval / RAG | Source-span lookup and inspection exist; query-time retrieval does not | Explicit retrieval task, versioned selection record, critical-evidence coverage and comparison with the full-packet baseline |
| Model usefulness and PM effectiveness; B09/B10 | Evaluation protocol and cases; no measured model/user results | Actual frozen-configuration runs and adjudicated source-support/critical-error/useful-completion scoring; task-based human observations and total effort/cost |

Authored examples, fixture validity and browser journeys establish software behavior. The model and user evaluations in [04_evaluation_plan.md](04_evaluation_plan.md) address different claims. Keep those result sets distinct.

## Maintaining the harness

When a meaningful defect appears, first reproduce the observable failure. Prefer a check at its owning boundary and show that it fails on the bad variant. Update this map only when the relevant behavior, driver or coverage changes. A new rule written here does not enforce itself.

For a UI change, inspect the visible result as well as the automated assertions. For a concurrency change, exercise the competing or delayed events. For a model boundary, use deterministic fault injection without paid calls while developing, then separately record an authorized live smoke run. Never weaken a fixture, skip a failing check or relabel a blocker to obtain a green completion report.


## Live-review software checks

`web/tests/live-server.spec.ts` injects providers and HTTP responses to exercise exact payload exclusion/inclusion, invalid request/changed binding rejection before calls, trusted model provenance, schema/reference/policy failures, one-repair termination, refusal/incomplete/network faults, total deadlines and cancellation. `live-contract.spec.ts` verifies client acceptance boundaries, including each stale binding dimension and misleading ready envelopes. `live-review.spec.ts` drives controlled responses through the browser to check edit preservation, failure/retry, out-of-order completion, record/export binding, storage/save races and bounded waiting. These are test-only responses, not actual model observations.

The production browser test server sets `REVIEW_LIVE_ENABLED=false`; the real unconfigured endpoint path is also exercised without provider calls. All other live browser paths are intercepted. Inspect the retained live ready/error screenshots with the existing authored screenshots. The full harness includes these tests alongside the preserved foundation/fixture checks.


## Three-case software checks (B08)

`case-boundary.spec.ts` checks all three approved provider payloads, distinct evidence digests, unknown IDs/versions, mutation isolation, cross-case binding rejection before calls, null work components and incompatible draft restore. Source/span IDs may repeat; packet identity may not be omitted.

`cases.spec.ts` exercises supported-pilot scope/source/decision export, missing-evidence denominators and unknowns, case/back navigation with unsaved fields, separate saved histories/restores, delayed live output after A→B→A, and a waiting save invalidated by that same round trip. Exported live records must bind packet snapshot, review, request and run. Controlled live headings name demo criteria rather than declaring semantic support. Narrow screenshots and geometry checks include the unknown-status label. Native select type-ahead tests keyboard case navigation; macOS headless Chromium arrow-popup behavior is not claimed as verified. These checks supplement the preserved regression and live-boundary suites.


## B09 preparation checks

`web/tests/development-evaluation.spec.ts` verifies the controlled runner and versioned capture mechanics. The separate `npm run prepare:evaluation` command writes a bounded set of controlled captures through the existing execution/checking engine, with no network/provider calls. This command is not included in production app routes, does not score semantic quality and does not consume acceptance cases. It is separate from `npm run verify`, which checks software behavior.

`preparation-boundary.spec.ts` verifies that the local document bundle is Git-ignored, has no tracked files, and that asset/evaluator/developer/result paths and neutral pack IDs cannot be requested through the Next.js application. The supplied Python document verifier is an independent local asset check, not a CI prerequisite: the non-public bundle is intentionally absent from fresh clones. Its actual hash/page/CSV and visual results are recorded in [B09 preparation](../tasks/B09_preparation.md).

## Genuine capture and extraction checks

`internal-evaluation-boundary.spec.ts` checks offline/public separation, recomputation of caller-supplied trusted checks, stale/invalid packet rejection and explicit tier/reasoning configuration binding. `live-evaluation.spec.ts` uses controlled doubles to exercise persistent budgets, ownership, partial/failed capture and source-change handling; it makes no real model calls. `npm run evaluate:live -- preflight` separately reports authorized limits and concrete dispatch blockers without spending. A passing ledger test cannot verify provider-specific token framing or actual model behavior.

`tests/corpus-extraction.test.mjs` invokes `scripts/corpus/test_extract.py` with pinned pypdf. It tests synthetic native PDFs/CSVs, allowlist/path isolation, hashes, exact physical-page/CSV locators, missingness, explicit extraction failure, reconciliation disagreement and no overwrite. CI installs `scripts/corpus/requirements.txt`; the private bundle is not required. Missing parser dependencies fail explicitly. Actual 15-file extraction and reconciliation run separately against the ignored local bundle; no OCR or retrieval quality claim follows from these checks.


## Connected design coverage

`journey.spec.ts` drives the selected `/` Overview → Evidence → Value scenario → Decision brief at desktop and narrow widths across all three public cases. It checks zero review dispatch on authored interactions, exact source focus return, mobile coverage labels/readable counts, independent quality restrictions, scenario/form continuity, protected adoption, explicit save/export/restore binding, delayed save invalidation and stale binding rejection. The deeper preexisting review/live suites retain their evidence-first `/review` route; `/design/*` checks retain the historical alternatives. All reuse the same state engine; do not present a legacy-route pass alone as acceptance of the connected presentation. Actual source inspection and screenshot review are recorded separately in B11A.

## Local and visitor builds

Use the [local setup](../README.md#run-locally) first. Run these commands from the repository root. Stage from the exact release revision. Staging requires the pinned search assets, the fingerprinted Inter font and its matching license. Run the hosting CLI from the isolated output directory.

### Run the free static version locally

After `npm ci --prefix web`, run these commands from the root. The build downloads pinned public model files and prepares an 8 MB browser asset. No provider account or private document bundle is needed.

```bash
REVIEW_LIVE_ENABLED=false npm run build:demo
python3 -m http.server 3220 --bind 127.0.0.1 --directory web/showcase/out
```

Open `http://127.0.0.1:3220`. After installing Chromium as described in the [README](../README.md#run-locally), run `npm run check:demo` from a second terminal. This exercises the real search model and the full decision flow. Stop the preview with Ctrl+C. The ordinary local app’s `/demo` route tests keyword fallback without this static asset.

To prepare a release, `node scripts/stage-public-demo.mjs` copies only expected static files and hosting headers into a fresh temporary folder. Inspect that folder before publication. Never upload the repository, development server, private fixtures or local captures. Hosting does not follow branch pushes.

### Optional live reviews on the public site

The [public demo](https://ai-investment-lab-felipe.vercel.app/) offers live review of the original evidence and assumptions in all three cases. Open **How this AI review was produced** for the model, usage, estimated token cost, checks and correction count. Scenario edits and your decision stay local. Adopt a recommendation explicitly if you want to use it. Export the record to keep the exact review and your own scenario together.

**Ask the evidence** is separate. This sends your submitted question and synthetic case evidence to OpenAI. Use only public, non-personal questions. Answers stay outside the assessment and decision record.

The owner funds one shared allowance for case reviews, evidence questions and optional CSV analyses. Visitors share one AI request per minute across the site. If AI is unavailable, continue with the **Authored example** or the local CSV checks. Browser search remains available, with keyword fallback and a download retry.

After installing the locked dependencies and Chromium, use these commands from the repository root. These checks use controlled responses. No key or visitor allowance is needed.

```bash
npm run build:visitor
npm run check:visitor
node scripts/stage-public-demo.mjs --visitor
```

The final command prepares an isolated folder without deploying it. The static and visitor builds share an output directory. Rebuild with `npm run build:demo` before staging a static release. The [visitor execution boundary](03_system_design.md#optional-visitor-reviewer) describes server settings, limits and stop conditions. The existing evaluation campaign and its keys do not enable public spending.

### Production preview and browser checks

For an interactive production preview, use a separate terminal session:

```bash
npm run build --prefix web
npm run start --prefix web
```

Open `http://127.0.0.1:3000` and stop the server with Ctrl+C. This preview is separate from the automated test server.

The original three-example wireframe remains available with `npm run preview` from the root at `http://127.0.0.1:4173`. It needs no installation. The Next.js app serves the same three approved cases. Direct links use `/?packet=supported-pilot` or `/?packet=missing-evidence`; unknown IDs/versions are unavailable. Case switching preserves each form in memory; use Save local draft for browser persistence and explicit restore after reload.

### Optional live review

Authored mode remains the default and needs no credentials. For the currently authorized campaign, keep `REVIEW_LIVE_ENABLED=false` and configure only the ignored **root `.env.local`** as described in the [campaign instructions](#genuine-capture-and-native-extraction). The explicit campaign command owns cumulative accounting. Interactive browser live execution is implemented for a separately scoped future integration; do not enable it to bypass this campaign's ledger.

The single adapter uses the [OpenAI Responses API](https://developers.openai.com/api/reference/resources/responses/methods/create) with structured output and `store: false`. Each request allows at most two calls (one initial and one targeted correction), a shared 30-second server deadline and 4,000 output tokens per call, with no automatic network retries. These limits are not a dollar budget; cancellation/timeout may still incur provider charges. The current authorized campaign must use the campaign command; leave browser live execution disabled so requests cannot bypass its cumulative accounting. No provider evidence is claimed without a retained actual run.

The page supplies expected packet/policy/prompt/configuration bindings. If they change, reload before requesting another review. Scenario edits remain a separate user sensitivity analysis; the model reviews the approved packet's original assumptions. Failed or pending live requests cannot create a human decision record. Switching mode or retrying preserves form fields but invalidates prepared exports. Live drafts restore only against the same currently accepted run; reloading does not trust historical local model output as a current review. Existing authored drafts remain compatible.

The browser verification server explicitly disables live-provider execution. Browser response controls and injected providers exercise software behavior without spending credentials. The local endpoint has same-origin checks and no enterprise authentication or durable server run store. The public visitor build uses a separate function with a private spending journal.

## B09 preparation and controlled mechanics

Completed preparation is recorded in [tasks/B09_preparation.md](../tasks/B09_preparation.md). The subsequent [Sol execution and CLI continuation](../tasks/B09_sol_cli_continuation.md) completed its actual smoke and development captures. B09 remains **open for formal scoring and human walkthroughs**. Historical Sol checkpoint: 17 counts plus 17 generations, $0.832152 retained reservations and $0.375252 usage-derived estimate (not invoice-confirmed charges). See the [document checkpoints](09_verification.md#document-checkpoint-december-17-2026) for subsequent totals. Do not replay the already-claimed smoke/development groups; use their preserved results for scoring.

With the existing locked web dependencies installed, run from the repository root:

```bash
npm run prepare:evaluation
npm run verify -- --scope full
```

The first command runs only controlled mechanics for the three approved public demonstrations, using the existing execution/checking engine. It launches no browser/server, uses no real provider or inherited credentials, and writes versioned captures under ignored `evaluation/runs/`. Captures keep attempts and identities; semantic judgments, real usage and cost remain unmeasured. See the [scoring sheet and walkthrough instructions](../evaluation/preparation/README.md). Acceptance cases and evaluator labels are not inputs to this runner.

The document bundle is separately staged at `fixtures/document-corpus/v0.1/`, outside public application paths and **Git-ignored because this repository is public**. It is not included in clones or PRs. Supply the extracted bundle locally on another machine. Its exact `corpus/manifest.json` source-file list is separate from evaluator/developer metadata; do not recursively ingest the directory. Query-time retrieval and document generation are now implemented separately; see the Thursday document work below.

For this workstation's isolated verifier environment, from the repository root:

```bash
.artifacts/b09-assets/venv/bin/python fixtures/document-corpus/v0.1/tools/verify_documents.py --repo . --bundle fixtures/document-corpus/v0.1
```

The supplied verifier rewrites its generated `developer/verification.json`; preserve the original if release-manifest byte identity is needed. Our import procedure retains current verification evidence separately under `.artifacts/b09-assets/` and restores the release record. These local environments and assets are not installed by `npm ci` or the software harness. On another machine, create an isolated Python environment using the bundle's pinned `tools/requirements.txt`.

## Genuine capture and native extraction

These are the original execution commands for reference. Use the existing local environment and preserved results for this campaign. Do not replace credentials or rerun claimed batches.

```bash
cp .env.example .env.local
# Edit .env.local locally: set REVIEW_MODEL_API_KEY. Never paste the key into chat.
# Leave REVIEW_LIVE_ENABLED=false; campaign execution uses its own frozen configuration.
npm run evaluate:live -- preflight
# Only after preflight and software/budget verification succeed:
npm run evaluate:live -- smoke
# Inspect the actual smoke's consequential citations and record its bound inspection first:
npm run evaluate:live -- development
```

`evaluation/campaign.v1.json` records the existing cumulative $10/200-total-request allowance for `gpt-6.2-sol`, medium reasoning/default tier. Every generation requires a freshly persisted exact input count; counting requests consume the same request ceiling. `preflight` stays offline. `npm run evaluate:live -- status` writes an offline diagnostic, while the optional `readiness-count` command explicitly transmits the synthetic input and records one count request without generating. The [live instructions](../evaluation/preparation/live-execution.md) describe cost reservations, citation inspection and recovery. Never delete the ledger, retry uncertain dispatches or reset allowance. Credentials remain local; estimates are not invoices.

An expired, settled failed **free count** can be explicitly abandoned after diagnosis:

```sh
# Read-only plan; no credentials, lock or provider request:
npm run evaluate:live -- reconcile-count call-065
# After reviewing that plan, append its accounting disposition under the campaign lock:
npm run evaluate:live -- reconcile-count call-065 --apply
```

This preserves the unknown provider outcome, failed observation, request slot and all monetary reservations. It permanently prevents the old trial from continuing; future trials require fresh successful counts and all existing gates. It cannot reconcile unknown generation usage or replay claimed batches. The command's summary distinguishes historical unknown counts from unresolved accounting blockers.

The [CLI workflow](12_agent_development.md#bounded-cli-milestone) prepares project-scoped Stop/Interrupt hooks and session-bound completion JSON/Markdown under `.artifacts/milestones/sol-cli-continuation/`. Use `npm run milestone -- status --session "$CODEX_THREAD_ID"` after initialization. Native activation requires the user's `/hooks` trust and an observed supervised CLI exercise. Controlled tests do not establish activation. The separate GPT-6 Pro cross-session connection remains unconfigured.

Actual extraction uses the separately supplied local bundle and pinned native PDF parser:

```bash
python3 -m venv .artifacts/corpus-venv
.artifacts/corpus-venv/bin/pip install -r scripts/corpus/requirements.txt
CORPUS_PYTHON=.artifacts/corpus-venv/bin/python npm test
.artifacts/corpus-venv/bin/python scripts/corpus/extract.py
```

The workstation's existing `.artifacts/b09-assets/venv/bin/python` may be reused. The extractor writes a new ignored directory under `fixtures/document-corpus/extracted/`: `index.json` contains actual page/row passages and typed facts; `reconciliation.json` is offline developer evidence, never retrieval/model input. Empty numeric work cells remain unknown. Failed/textless PDF extraction is explicit; OCR, query-time retrieval and document-mode generation are not implemented by this command. CI tests generate small synthetic parser fixtures and do not publish or require the local bundle.

## Thursday document work (local development)

The current draft work is tracked in [Thursday delivery](../tasks/THURSDAY_DELIVERY_2026_12_03.md), stacked on the accepted connected design. Keep ordinary application runs at `REVIEW_LIVE_ENABLED=false`.

```sh
# Read-only accounting/credential-presence check; zero provider requests:
node scripts/evaluate-documents.mjs preflight
# Full software checks before any actual document execution:
CORPUS_PYTHON=/path/to/prepared/venv/bin/python npm run verify -- --scope full
```

The document commands `smoke`, `development`, `ablation` and `assessment` are explicit paid entry points using the existing canonical campaign. They require the integration owner's frozen ignored plan, current full verification and the applicable actual-output inspection gates. Do not use them to replay completed groups. Local credentials remain in the original checkout's ignored `.env.local`; they are never copied into captures or chat.

The follow-up repair uses `node scripts/evaluate-documents.mjs targeted-smoke`, followed only after cited-claim inspection by `node scripts/evaluate-documents.mjs targeted-development`. These are also paid entry points. The ignored `targeted-execution.json` pins historical input captures, current verification and the original study hash. Each of two maximum repair cycles has one smoke and up to two regression reviews; immutable claims prevent replay, and every count/correction remains in the original campaign. Reused assessment inputs are explicitly development regressions. A ready result establishes mechanics, not semantic agreement or human approval.

On the prepared workstation, start the private local preview from the repository root with Node 24 and the locked dependencies installed.

```sh
REVIEW_LIVE_ENABLED=false npm --prefix web run build
REVIEW_LIVE_ENABLED=false AIL_LOCAL_DOCUMENT_SEARCH=true AIL_LOCAL_DOCUMENT_RECORDINGS=true npm --prefix web run start -- --port 3213
```

Open http://127.0.0.1:3213/ and choose **Evidence → Search case documents**. Try `correction minutes` or `cost`, then open a PDF page or CSV row to inspect it. Stop with Control-C. Search requires the pinned development extraction in this worktree. It is off by default and accepts only the selected public case and current evidence identity. A search cannot run the model, change the authored assessment or update a saved decision. A keyword match alone does not verify a claim.

The supplemental recorded-document panel makes no model requests. By default its route has no available recording. A local integration owner can select verified private captures in the fixed ignored recording manifest and launch a loopback preview with `AIL_LOCAL_DOCUMENT_RECORDINGS=true`; this is a recorded fallback, not a new live review. Do not publish that manifest, private sources or captures. The usual human decision/export path stays separate.
