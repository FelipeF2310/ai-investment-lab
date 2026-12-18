# B09 preparation: local document assets and bounded evaluation mechanics

**Status:** preparation implemented and exercised — B09 actual evaluation remains OPEN.

**Continuation:** [Genuine capture and extraction](B09_live_capture_extraction.md) records the subsequent explicit campaign authorization and current assignment. This file preserves preparation-time observations; its earlier missing-authorization statements are historical.

**Lead:** primary Codex agent.

**Base:** clean `6c59b32ac8cc46fd398a7e7e8456444fbd56add2`, on focused branch `codex/b09-evaluation-preparation`. Preserve B08 and its unmerged branch stack.

**Requirements:** B09 preparation under the existing evaluation plan; additive non-public asset import. No actual provider spending, retrieval implementation, acceptance evaluation, merge or deployment.

## Scope and shared decisions

The extracted bundle was found at `/Users/felipefurtado/Downloads/AI_Investment_Lab_Document_Packs_v0.1`. Its pinned source is B04/B05 `5e870b6`; compare actual input hashes against the newer checkout rather than resetting or replacing fixtures.

This repository is public. To honor non-public import, the complete bundle lives under Git-ignored `fixtures/document-corpus/v0.1/`, outside Next.js public/client paths and the preview allowlist. Neither the imported PDFs/CSVs nor evaluator/developer material will be published in this PR. This means a fresh clone does not include the bundle: supply the local extracted bundle separately. Code/protocol documentation may be reviewed through GitHub; imported assets stay local.

Evaluation mechanics initially use exactly the three already-approved public development demonstrations. They do not widen the live packet allowlist, consume the 18 development-case file, inspect acceptance-case answers, or evaluate the document corpus. The document asset verification and structured-packet runner are independent preparation work. Evaluator labels, questions files, corpus manifest, developer metadata and authored answers are not model context. No retrieval or document-model path is implemented here.

## Ownership established before parallel edits

| Work product | Actual agent | Exclusive writable paths |
| --- | --- | --- |
| Import, input/file hashes, supplied verifier, PDF inspection | `b09_assets` | `fixtures/document-corpus/v0.1/**`, `.artifacts/b09-assets/**` only |
| Controlled development runner and capture mechanics, scoring sheet, human protocol | `b09_evaluation` | `web/evaluation/runner.ts`, `run.spec.ts`, `playwright.config.ts`; `web/tests/development-evaluation.spec.ts`; `evaluation/preparation/scoring-sheet.v1.csv`, `human-walkthrough.v1.md`, `README.md`; isolated `.artifacts/b09-evaluation/**` outputs |
| Shared capture interface, smoke plan, package command, privacy boundaries, task/backlog/specification, Git and integration | Lead | `web/lib/domain/development-evaluation.ts`, `evaluation/preparation/plan.v1.json`, `.gitignore`, package files if needed, existing documentation/tasks; separate privacy tests if needed |

Two real implementation helpers ran concurrently with disjoint ownership and no child delegation. After implementation, `b09_reviewer` performed a focused read-only review; its findings/disposition are recorded below. Lead owns builds/test port 3105 and final verification. Helper checks may use isolated deterministic configurations without shared browser/server output.

Shared capture contract version `1.0`, runner `b09-development-1`: controlled execution and mechanics-only status are mandatory. Retain complete request/result/attempts with packet/policy/prompt/configuration identity, source revision/dirty fingerprint and trial identity. Actual provider calls are zero; actual usage/cost and human/semantic assessments remain null or not evaluated. Embedded engine `live_model` envelopes are controlled protocol doubles and are never standalone model evidence. Reuse the existing bounded execution/checking code and source-identity helper.

## Acceptance and evidence required

| Work | Required evidence | Completion boundary |
| --- | --- | --- |
| Asset import | Unused destination, complete additive copy, four pinned input hashes, exact 15-source allowlist, supplied verifier output and representative pages inspected | Asset consistency only, not extraction/retrieval/model quality |
| Non-public separation | Git ignore/tracked-file check; no public/client import or serving path; source allowlist excludes evaluation/developer/tooling | Local-only bundle; a public Git repository is not private storage |
| Runner preparation | Three cases × explicit controlled scenarios, zero network/provider dispatch, preserved attempts/bindings, unique versioned result capture and rejected malformed/stale records | Mechanics only; no scored AI result |
| Scoring and human walkthrough | Blank judgments with denominators, initial/final distinction, false acceptance/premature abstention, cited support and complete human effort | No fabricated scores, participants or task outcomes |
| Actual provider acceptance | Authorized run plus cited-claim inspection | OPEN; this preparation grants no provider or spending permission |
| B09 actual evaluation | Frozen scoped plan and actual measured/adjudicated results | OPEN; preparation is not B09 completion |

## Execution record

- Baseline `npm run doctor` passed; locked web dependencies and pinned Chromium available.
- Baseline `npm run verify -- --scope core` passed: 37 tests, three demo pairs and 30 fixture-validity expectations. Summary `.artifacts/verification/2026-12-02T02-59-25.557Z-70987221/summary.json`.

### Asset verification (local only)

`b09_assets` copied 34 release files into the previously unused ignored destination; original files remain unchanged. The source folder had two incidental unlisted `.DS_Store` files, excluded with their hashes recorded. All 33 bundle-manifest entries and all copied release bytes match. All four pinned canonical inputs match this newer checkout; no reconciliation or fixture rewrite was needed.

The supplied `verify_documents.py` passed all nine checks: exactly 15 allowlisted source files (12 PDFs / 3 CSVs), all 15 PDF pages with synthetic disclosures/page numbers, 12 CSV rows, three preserved unknown work cells, 43 canonical spans, and 130 pack-specific evaluator reference occurrences. Evaluator bindings were checked mechanically by the supplied verifier; evaluator answers were not used in application/model input. Hashes establish consistency with supplied metadata, not independent authenticity or semantic entailment.

The worker used the PDF skill, rendered and inspected all 15 pages, reporting no observed clipping/overlap/unreadable glyphs. The lead also inspected the missing-work page and actual verification record. Isolated local Python dependencies: pinned `pypdf==6.21.4`, `reportlab==4.4.9`; separate `PyMuPDF==1.26.7` for rendering because Poppler was unavailable. No Node dependency or lockfile changed.

Evidence: `.artifacts/b09-assets/import-report.json`, `verification-current.json`, `inventory.json`, `render-index.json` and `renders/`. The verifier rewrites `developer/verification.json`; actual current output is retained separately, then original release bytes restored to preserve bundle-manifest integrity. No source/evaluator/developer bundle files are tracked or published. The app returns 404 for tested bundle/evaluator/developer/result paths; the preview's fixed allowlist remains unchanged.

### Evaluation preparation

`b09_evaluation` implemented its seven assigned files: three runner/driver files, one deterministic test file, README, header-only scoring sheet and human walkthrough protocol. It reused the existing bounded engine and validators, with a required internal controlled provider and credential-free configuration. The lead supplied the shared capture type, source fingerprint requirement, smoke plan, npm command, and independent privacy-boundary test. Review of the initial implementation led to parent-directory creation for fresh clones and stronger scenario/status/call-count/check consistency in the capture reader.

The worker's isolated three tests and TypeScript check passed. The lead then executed `npm run prepare:evaluation`: **12 versioned captures, 18 controlled function invocations, zero provider calls**. Across three cases, each controlled valid scenario terminates in one call, corrected in two, unresolved in two and injected provider failure in one. Original and final attempts/checks are retained. These are mechanics outcomes, not scored model responses. Actual usage/cost and semantic/human judgments remain null/not evaluated; the scoring CSV has headers only and no walkthrough participant observations exist.

Captured batch: `evaluation/runs/controlled-aa1cd078-2647-4c7e-852c-3051272b7169/summary.json`. Lead inspected all 12 records and the summary. The runner rejects changed source identity before publishing the batch and refuses capture overwrite. Source before/after: base `6c59b32`, unchanged dirty fingerprint `ac6b19afc85ccc1269a48a9a343a2d0daa23a7f81537fe19de603c35cbe148b5`. This completion documentation follows that run; delivery records identify final committed checks.

### Integrated software verification

`npm run verify -- --scope full` passed: **37 root tests**, three demo pairs and 30 fixture-validity expectations, web typecheck/build and **66 web tests**. Inspected report: 66 expected passes, zero failures/flakes/skips. Summary `.artifacts/verification/2026-12-02T03-07-43.921Z-41cea875/summary.json`, same unchanged source fingerprint as the controlled batch. Four added web checks cover runner mechanics/version/provenance/no-overwrite and local asset isolation; all existing product tests remain. Application provider/endpoint/registry/UI, canonical fixtures, core logic, acceptance files and Node dependency versions are unchanged.

### Focused review

`b09_reviewer` found no consequential defect in the integrated preparation candidate. It independently rehashed all 34 imported release files (zero mismatches), inspected the exact 15-source allowlist without reading answers, checked runner/capture/credential boundaries, blank scoring and walkthrough materials, and read both actual execution summaries. Reviewer `git diff --check` passed. It did not rerun browser/provider checks or inspect rendered PDF images; worker/lead visual inspection and the integrated harness are separately identified above. No source edits were made by the reviewer.

## Outstanding dependencies

Explicit provider/model/spend authorization and credential configuration are absent. Preserve B04/B05's open real-provider acceptance row. After authorized smoke and material cited-claim inspection, freeze a small B09 development and human walkthrough plan; record actual failures, denominators, effort and cost. Keep acceptance cases reserved from tuning and this runner. Future document extraction/retrieval requires its own scoped interfaces, authorization and comparison against the full-packet baseline; it is not part of this task.
