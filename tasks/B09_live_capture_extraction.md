# B09: genuine capture and extracted document evidence

Continuation: the completed PR #5 implementation is preserved. Current Sol/counting/CLI work is tracked in [B09_sol_cli_continuation.md](B09_sol_cli_continuation.md); the mini/byte-bound observations below are historical.

Status: software implemented and extraction verified; genuine smoke/development acceptance blocked. B09 actual evaluation remains OPEN.

Base: clean `48bbd289320c42711654010cac25c099830e2bf3`, branch `codex/b09-live-capture-extraction`, stacked on draft PR #4. Preserve all four parent PRs; no merge, deployment or local document publication.

## Direction and authorization

Read the supplied `AI_Investment_Lab_Next_Execution_Plan.md` and `AI_Investment_Lab_Next_Codex_Task.md` from Downloads. The execution plan governs the overall direction: real review and extraction → working retrieval and fair full-document comparison → evidence-led product refinement → frozen assessment and interview delivery. The immediate assignment is capture plus actual extraction. Keep the hypothetical business premise and existing three-stage design. Later scope targets six development document packs plus two fresh final-assessment packs; it does not authorize reading acceptance answers now.

Felipe explicitly authorized the cumulative campaign on December 1, 2026: pinned `gpt-5.4-mini-2026-03-17`, **$10 maximum and 200 dispatched provider calls total**, including initial calls, corrections, failures, targeted reruns, evaluation and rehearsal. This supersedes the two supplied documents' unapproved-spending statements. Do not request authorization again for covered runs. Ceilings are not targets. The authoritative machine-readable allowance is `evaluation/campaign.v1.json`; one local durable ledger owns all campaign dispatch. No automatic retries/substitution, additional judge/embedding services or concurrent untracked calls.

Per review: at most two calls and 30 seconds total. Per call: at most 20,000 input tokens under verified conservative accounting and 4,000 output tokens. Standard global endpoint/default service tier; initial and corrected attempts remain paired observations.

Official model documentation checked December 2 UTC confirms the snapshot, Responses and structured-output support and standard $0.75/$4.50 per million input/output token rates. Account access is unverified. A full 20,000/4,000 reservation is $0.033; 200 such reservations total $6.60, conditional on verified accounting and that price basis. This is not an invoice guarantee. Keep unknown usage reserved.

The proposed UTF-8-payload-plus-1,024 accounting method is **not verified** for provider-added message/schema framing. Official token-count documentation explicitly distinguishes framing from locally tokenized content. The configuration fails closed while this remains unresolved; credentials alone must not flip the flag. No extra token-count API requests are silently added to the approved call matrix.

## Exact ownership established before parallel work

| Owner | Exclusive writable files |
| --- | --- |
| Actual worker `live_capture` | `web/evaluation/live-runner.ts`, `campaign-ledger.ts`, `development-loader.ts`, `live-cli.ts`, `live-tests.config.ts`, `live-command.config.ts`; `web/tests/live-evaluation.spec.ts`; `evaluation/preparation/live-execution.md`; ignored `.artifacts/live-capture-worker/**` |
| Actual worker `document_extraction` | `scripts/corpus/**`; `tests/corpus-extraction.test.mjs`; ignored `.artifacts/document-extraction/**` and `fixtures/document-corpus/extracted/**` |
| Lead | Shared domain contracts, existing approved loader/execution/provider/config integration, `evaluation/campaign.v1.json`, scripts/package/CI/dependencies, `web/tests/internal-evaluation-boundary.spec.ts`, existing documentation/task/backlog, Git, full harness and port 3105 |

At most two helpers concurrently; no child delegation. Workers return shared changes to lead. A helper slot is reused for focused integrated review after builders finish. Paid dispatch remains lead-owned.

## Shared boundary and acceptance

`validateReviewInput` validates and clones a packet, rebuilding trusted policy/calculations. `executeValidatedReview` is an internal seam; the public wrapper still loads only approved application IDs. Caller-provided trusted results cannot bypass recalculation. Additive evidence-context and document-locator types retain actual hashes, physical pages or CSV row/metric/columns. No document mode is connected to model generation in this slice.

| Behavior | Required proof |
| --- | --- |
| Separate genuine capture | Controlled preparation remains credential-independent; actual entry retains request/result and original/final attempts, frozen versions and context |
| Campaign accounting | Reserve before dispatch, serialized owner, cumulative call/money ceilings, oversize rejection, unknown/crashed dispatch retained, no unsafe resume or overwrite |
| Evaluation boundary | Development packets only; D10/D18 reject locally with zero calls; metadata/answers excluded; public allowlist unchanged |
| Source retention | Intent before dispatch; each attempt immediately persisted; partial batches survive; source changes mark comparison invalid without deleting observations |
| Actual extraction | Exact 15-file allowlist, native PDF physical pages, typed CSV rows/nulls, hashes/configuration/index digest, explicit failure states and no JSON fallback |
| Reconciliation | Compare extracted values/spans to canonical inputs offline; metadata/evaluator material absent from runtime index |
| Genuine acceptance | Authorized smoke plus consequential cited-claim inspection before development batch; leave open if execution unavailable |

## Observations and verification

- Baseline source and working tree clean; PRs #1–#4 remain open/draft/stacked.
- Baseline core harness passed 37 tests and fixture checks: `.artifacts/verification/2026-12-02T03-44-31.777Z-4b3904e5/summary.json`.
- Initial sandbox browser launch was blocked; `npm run doctor` outside sandbox passed with existing locked dependencies and pinned Chromium.
- No `REVIEW_MODEL_API_KEY`/`OPENAI_API_KEY` in the environment; no root/web `.env` or `.env.local`. No key values were read into chat/captures. Live acceptance is blocked by credentials and verified input-token accounting, not spending permission.

Integrated evidence:

- `npm run verify -- --scope full` passed: **38 root tests** (including a wrapper executing **10 Python cases**), all fixture checks, TypeScript/build and **78 web tests**. Summary `.artifacts/verification/2026-12-02T03-56-13.288Z-8ecc4416/summary.json`. Source before/after stayed at base `48bbd28` with identical candidate fingerprint `a3b0ccd629eea7ae883a1542ad24fb4a87564ebbcc7d1f87b60cbd8f3cecd8ec`. Completion documentation follows this run; final-commit CI is identified in the PR.
- `npm run prepare:evaluation` still passed with 12 explicitly controlled captures, 18 controlled function invocations, zero provider calls. Intermediate batch: `evaluation/runs/controlled-668312fe-7c2d-4a32-959d-76277ba18bdd/summary.json`. Controlled results are not model evidence.
- `npm run evaluate:live -- preflight` completed with authorization recorded and **zero requests**. It reported missing local key, unverified provider framing, and a candidate initial smoke bound of **22,150**, above the **20,000** ceiling. This number is a conservative-method candidate, not observed provider token usage. No evidence was truncated and no flag was silently enabled.
- No actual campaign ledger/reservation was created. Recorded actual provider calls **0/200**, committed reservations **$0**, usage-derived spending estimate **$0** because nothing was dispatched; invoice confirmation and actual model outputs are unavailable. No smoke claim inspection, development semantic scores or participant observations are claimed.

### Actual extraction

`document_extraction` implemented `scripts/corpus/{extract.py,reconcile.py,test_extract.py,requirements.txt,README.md,.gitignore}` and `tests/corpus-extraction.test.mjs`. Reused Python 3.12.13 and pypdf 6.21.4; no Node dependency/lockfile changes. CI installs the same pinned parser and tests generated synthetic files rather than the private bundle.

Actual final extraction: `fixtures/document-corpus/extracted/native-corpus-1-ca6b20e2e6324428951f79973153426e/`, digest `149033494fd0ef8d517032a506583803a4bba028acb96eebac9441eea54b2f39`. **15 source files → 15 native PDF pages + 12 CSV rows → 27 passages**. All **12 aggregate records and 43 canonical spans** reconciled with zero errors; **three unknown work cells** remain null. All 33 original release-manifest entries rehashed with zero mismatches. Evidence: `.artifacts/document-extraction/worker-report.json` and the separate extraction/reconciliation JSON files. The index does not contain evaluator/developer metadata; reconciliation never enters runtime/model context. No OCR or retrieval is claimed.

### Actual capture work and integration

`live_capture` implemented its eight assigned source/documentation files, including a durable exclusive campaign ledger, separate CLI/runner, fixed development loader and ten deterministic checks. The lead supplied the validated execution seam, shared capture/locator contracts, explicit authorization/pricing/configuration, root command, CI dependency preparation and two boundary checks. Both workers implemented concurrently with disjoint ownership.

The lead/reviewer integration corrected lost observations on malformed/excess usage, retained partial failed-response IDs, bound smoke inspection to current source/evidence/policy/configuration, synchronized file and directory entries before dispatch, made preflight readiness truthful and prevented real execution from selecting a fresh ledger root/configuration. Oversized or blocked pre-dispatch attempts have explicit records; unknown potentially dispatched attempts retain their reservations and stop unsafe resume.

`campaign_reviewer` independently ran all ten live/ledger tests and the extraction wrapper, recomputed the extraction digest/source hash, and inspected final fixes. No unresolved consequential defect found in the reviewed software scope. Reviewer made no source edits, provider calls or acceptance-answer inspection. Browser/full-harness verification remained lead-owned.

B09 stays open until actual scored observations and task walkthroughs occur.

## Next dependencies

Complete the candidate and run meaningful tests; preserve actual extraction outputs locally. Establish verified input accounting, configure the key locally, then run the already-authorized quality-regression smoke and inspect its consequential claims. Stop larger paid batches on compatibility or material semantic failure; preserve failed observations and make any fix attributable to a new configuration. Only then run 16 valid development cases and separately record two zero-call rejections. Retrieval integration follows this slice; B11 refinements precede B10 final freeze. No fabricated participant observations.
