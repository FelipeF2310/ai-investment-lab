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
