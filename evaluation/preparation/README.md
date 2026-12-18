# B09 development preparation v1

**Prepared, not evaluated.** This is a narrow mechanics runner plus blank human scoring materials. It covers the three existing public synthetic demonstration packets only; it does not run the 18-case development set, open the 12 candidate acceptance cases, read evaluator answers, ingest document packs, or implement retrieval.

## Controlled mechanics command

From the repository root, with the existing locked web dependencies installed:

```bash
node web/node_modules/@playwright/test/cli.js test --config web/evaluation/playwright.config.ts
```

The dedicated configuration uses Playwright's existing TypeScript loader, without a browser or web server. It runs three cases under four explicitly controlled scenarios: valid first output, invalid first output repaired once, still-invalid output after one repair, and provider failure. This produces 12 capture files and 18 **controlled function invocations**, with **zero provider calls**. No ambient model credentials are read by the controlled configuration and no live-execution option exists. `executeLiveReview` and its existing validators/checks remain the execution engine; the public packet registry is unchanged.

Each execution gets a new ignored directory under `evaluation/runs/controlled-<UUID>/`. The summary records actual observed mechanics counts and source identity before/after. If source files change during preparation, the batch refuses to publish its captures. Individual writes use exclusive creation and cannot overwrite an earlier capture. A partial file-write failure leaves any already written captures local; absence of the final summary means the batch did not complete. Do not treat file existence as a passing run.

## Capture contract and interpretation

`web/lib/domain/development-evaluation.ts` owns version `1.0` and runner version `b09-development-1`. Every capture has `execution_mode: controlled` and `evaluation_status: mechanics_only_not_evaluated`, source revision/dirty fingerprint, packet/configuration/request binding and the full execution result, including raw initial/correction outputs, checks, IDs and elapsed time. The result-reader rejects unsupported versions, inconsistent identities and attempted live/semantic labels.

The embedded review engine uses its established `live_model`/`openai` protocol fields even for injected doubles. **These fields are not evidence of a provider call.** Keep the wrapper with the result; the requested/returned model is explicitly `controlled-b09-double-not-a-model`, token usage is unknown/null, and outer `provider_calls` is zero. Actual usage/cost and all human judgments remain null. The runner deliberately uses a generic needs-domain-review response rather than authored case answers; it cannot score model quality.

For first/final inspection use `result.run.attempts[0]` and the last attempt. The final result is not an independent sample, and a corrected result's call total includes the failed first attempt. Original raw outputs remain retained even when validation fails. A failed provider double stops without an implicit retry.

## Human materials and next dependency

`scoring-sheet.v1.csv` contains headers only. Add observations only after real work; never populate semantic support or useful-completion fields from schema/reference/policy success. `human-walkthrough.v1.md` defines neutral tasks, observed timing, separate claim support and critical-error scoring, and disagreement handling. Keep evaluator rubrics external to model context and app bundles.

B04/B05 real-provider acceptance remains open until explicit provider/spending authorization, a configured run, retained actual output/provenance/usage/checks, and consequential cited-claim inspection. This preparation grants no spending permission. After that dependency, freeze a small actual B09 development/usability scope and record all attempts, failures and human effort. Reserve acceptance cases for a separately frozen assessment and disclose reuse of these familiar demonstration cases. B09 is not complete without actual evaluation results.
