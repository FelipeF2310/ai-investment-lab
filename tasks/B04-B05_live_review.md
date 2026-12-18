# B04/B05: one live evidence review with bounded correction

**Status:** software implemented and verified; actual Sol integration smoke and cited-claim inspection completed at `7c50ae8`. Broader model and human evaluation remain open.

**Lead:** primary Codex agent; integration, shared contracts, package/lockfiles and task state

**Reference baseline:** `d3daa4288df709f9c383194ec48140145b0c59e5`

**Requirements:** F04, F06, F10; live extension of F09 in [product brief](../docs/01_product_brief.md); B04/B05 in [backlog](../docs/05_build_backlog.md)

This is a ready-to-refine implementation brief, not a claim that a provider or live review is already connected. The user has now authorized this product slice with two parallel implementation workers.

## Outcome

A reviewer explicitly selects live review for the approved synthetic packet. A server-side model reads the actual evidence and returns source-linked findings. Independent code checks the output; one targeted correction may follow a specific check failure. The interface preserves useful work and shows a truthful terminal result, including incomplete or failed runs.

The Next.js authored quality-regression path already exists, including strict server schema validation, shared calculations, source inspection, scenario controls, content-bound local drafts and concurrency protections. Extend that implementation. Do not scaffold a replacement app or duplicate its domain logic.

## Read and preserve

Read `AGENTS.md`, [system design](../docs/03_system_design.md), [contracts](../contracts/CONTRACT.md), [experience specification](../docs/02_experience_spec.md), [evaluation plan](../docs/04_evaluation_plan.md), the two review prompts, and the current server/domain/workspace owners. Use [verification map](../docs/13_verification_map.md) for current checks.

Keep the first implementation on the full approved packet. Query-time RAG, B08's other app cases, scored model evaluation, enterprise identity, server persistence and deployment remain separate slices. Authored mode continues to work visibly as authored mode. A provider failure must never become an authored result labeled as live.

## Ownership plan

The lead uses code_mapper for read-only boundary exploration, then finalizes shared request/result contracts and authored/live record compatibility. Release exploration before dispatching two concurrent implementation workers: server/provider/endpoint and interface/request/record flows. Assign exact disjoint writable files before dispatch. Workers propose shared-contract changes to the lead. Keep only concrete dependencies sequential; do not retain all implementation with the lead. Reuse a helper slot for change_reviewer after integration. The lead serializes builds, package changes, Git operations and port 3105 usage.

The lead owns integration, contract/specification changes, lockfiles and the final candidate. Keep the existing local-draft state owner separate from the new live-request owner; connect them through explicit run/content identity.

### Current assignment and shared boundary

Exploration: `code_mapper` completed read-only mapping at `d3daa42` and is released before builders begin. Use at most two active helper threads. No worker delegates further.

| Owner | Exclusive writable paths | Execution coordination |
| --- | --- | --- |
| Lead | `web/lib/domain/index.ts`, `web/lib/domain/live-review.ts`, `web/lib/domain/live-response.ts`, `web/lib/domain/workspace.ts`, `web/tests/live-contract.spec.ts`, existing `web/tests/boundary.spec.ts` fixture typing; contracts/specifications/task state; README/env guidance; `web/playwright.config.ts`; packages/lockfiles; integration corrections after workers finish | Git, installations, typecheck/build/full harness and port 3105 owned by lead |
| Server worker | `web/lib/server/reviews.ts`, `web/lib/server/schema-boundary.ts`, new `web/lib/server/live-config.ts`, `approved-packet.ts`, `live-provider.ts`, `live-execution.ts`, `live-endpoint.ts`; `web/app/api/review/route.ts`; `web/tests/live-server.spec.ts` | Deterministic unit checks only via a temporary Playwright config without webServer; coordinate before any shared-output command |
| Interface worker | `web/components/review/workspace.tsx`, new `web/components/review/live-controls.tsx`, `web/lib/domain/live-state.ts`; `web/lib/domain/decision.ts`, `web/lib/domain/draft-storage.ts`; `web/app/globals.css`; `web/tests/live-review.spec.ts` | Controlled browser responses; lead runs integrated build/browser tests after both workers finish |

Shared types live in `web/lib/domain/live-review.ts` and `workspace.ts`. POST `/api/review` accepts only version, request ID and the expected server-provided binding; binding fields are equality preconditions, never caller-owned policy/configuration. The binding covers packet/version, packet-plus-policy digest, policy identity/version, trusted prompt identity and nonsecret execution configuration digest. Server assigns run ID, provider/model provenance and a digest covering the accepted review/run. No authored answers or evaluator material enters provider context.

One OpenAI Responses adapter uses native fetch, `store: false`, structured JSON output, an explicitly configured model and server key. No dependency is needed. Live execution defaults disabled; `REVIEW_LIVE_ENABLED=true` plus `REVIEW_MODEL_ID` and `REVIEW_MODEL_API_KEY` opt in. Each run permits at most two calls, 4,000 output tokens per call and a shared 30-second deadline, with no network retries. Actual spend may occur on cancelled/timed-out provider work; these limits are not a dollar budget. No paid calls are authorized by this implementation task.

Preserve exact authored v1 record bindings/digest and the per-packet storage key/history. Live v1 records explicitly use `mode: live_model`, `live_review` and `live_run` instead of `authored_review`, binding to the currently accepted run. Restore only user fields against a current matching review; local historical run snapshots cannot establish a current trusted run after reload. Switching mode, starting/retrying/cancelling a request, or accepting a new run invalidates prepared exports and pending saves while preserving decision/scenario fields. Failed/unresolved live results expose no accepted review and cannot become a decision record. Source checks never imply semantic support or human approval.

## Acceptance and evidence

| Requirement | Required proof |
| --- | --- |
| Request accepts only approved packet identity/version and permitted inputs; configuration stays server-owned | Reject unknown packet, version mismatch, arbitrary path and caller-supplied policy before provider execution |
| Provider reads evidence, not answer labels or a preselected authored result | Inspect the assembled request in a deterministic adapter test; allow only packet, trusted prompt and actual check observations; exclude evaluation metadata/labels and authored answers |
| Application owns provenance and binds the result to its inputs | Attempted model identity overrides cannot alter trusted run/packet/policy/prompt/configuration metadata; retain actual provider identity and available usage |
| Structured output and references are independently checked | Exercise malformed JSON, invalid schema, dangling citations and conflicting expansion; distinguish these checks from semantic support |
| At most one targeted repair occurs | First failure → one repair with precise feedback; second failure → explicit unresolved terminal result; retain original/revised outputs and all checks/call usage |
| Requests terminate and stale results cannot become current | Deterministic timeout, provider/network fault, cancellation/supersession and out-of-order completion tests; bind completion to request and content/configuration identity |
| Human work survives failure and exports remain truthful | Browser failure/retry path preserves form work; edit or superseded review invalidates the prepared record; record mode and reviewed run match the visible state |
| A real model path is exercised | Separately authorized, bounded smoke run records actual output, provider/model, versions, elapsed time, calls and usage/cost availability; distinguish this connectivity evidence from model-quality evaluation |

Use deterministic provider doubles for repeatable failure tests. Keep doubles identifiable as test-only. A fake adapter can prove lifecycle behavior; it cannot satisfy the final live-run row. Do not request hidden model reasoning or label resolvable citations as semantically verified.

## Start and finish commands

```bash
npm run doctor
npm run verify
```

During implementation, use the relevant scope and focused checks for faster feedback. Finish with the full software suite on the integrated candidate, including new lifecycle/endpoint tests. Record artifact paths and the CI run when available. If the browser is unavailable locally, retain the blocked result and obtain matching-candidate browser evidence in a working environment; an old run is insufficient.

## Provider decision and execution boundary

At task start, inspect the documented environment and the user's provider choice. If no provider/model has been selected, make the smallest explicit implementation choice consistent with the user's request and current supported APIs. Document its parameters and limits; do not silently add several providers or a framework.

The groundwork request authorizes no paid runtime smoke calls. Interface implementation and deterministic tests can proceed without credentials. Before actual runtime execution, establish the chosen provider, available configuration and a concrete call/time/spend bound under the user's then-current authorization. Never commit a key or expose it in browser code, logs or screenshots. If live execution remains unavailable, report the software work separately and leave the live acceptance row incomplete.

## Completion record

Use the [task template's handoff fields](TEMPLATE.md#handoff--completion-record): actual changes, candidate identity, check outcomes, acceptance evidence, review findings, limits and the next dependency. B04/B05 is complete only to the extent those rows are demonstrated. A connected smoke run still leaves B09/B10's semantic and user-effectiveness evaluation outstanding.


### Actual agent execution and delivery record

The host's native `collaboration` tool ran separate `code_mapper`, `server_worker`, `interface_worker` and `change_reviewer` agents. The repository role instructions were supplied to the mapper/reviewer; automatic loading of custom TOML roles in a separate Codex client was not claimed. The mapper finished before the two builders started. Server and interface implementation overlapped under the exclusive file assignments above, with at most two active helpers and no child delegation. Builders finished before integrated review; the reviewer slot was reused for a follow-up on corrections.

- `code_mapper`: read-only map of loader/types/digest/workspace/draft behavior; no changed files. Identified authored-only inferred model typing and the data-object storage effect risk.
- `server_worker`: created `approved-packet.ts`, `live-config.ts`, `live-provider.ts`, `live-execution.ts`, `live-endpoint.ts`, `app/api/review/route.ts`, and `tests/live-server.spec.ts`; updated `reviews.ts` and `schema-boundary.ts`. Its 18 focused deterministic tests passed before integration. No browser server or model call.
- `interface_worker`: updated `workspace.tsx`, `decision.ts`, `globals.css`; created `live-controls.tsx`, `live-state.ts`, and `live-review.spec.ts`. It formatted/reviewed its source; lead executed browser tests. The worker's handoff overcounted its tests: actual pre-integration file contained seven (one reducer and six browser journeys), as confirmed by the runner.
- `change_reviewer`: read-only integrated review, no changed files. Found omitted trusted economics and incorrect success styling for unresolved findings; lead corrected both and added regression assertions. Follow-up found no additional established blocker.
- Lead: shared Review/workspace/request/result types, strict response acceptance, three contract tests, documentation/task/environment guidance, test-server provider-disable configuration, integration and delivery. Fixed test environment typing, real Next.js loopback origin matching, deadline edge cases with the server worker, independently reported policy failures, and input-refresh invalidation with the interface worker. The final browser screenshot inspection also corrected wording that implied a failed model request had reviewed the packet.

### Observed acceptance and remaining limits

`npm run doctor` passed on macOS/Node 26.7.0 using the pinned browser outside the sandbox. The first integrated full harness passed foundation/typecheck/build but failed the real endpoint's disabled-configuration test: Next's normalized internal URL caused a legitimate browser Origin/Host pair to be rejected. The corrected boundary compares the actual Host and Origin, never forwarded-host, and has both deterministic and real-route browser coverage.

The next full harness run, `.artifacts/verification/2026-12-02T01-54-10.970Z-a463afd8/summary.json`, passed all five steps: 37 root tests, all three demo pairs and 30 evaluation-input validity expectations, typecheck, production build, and 50 web tests (19 server, 3 API contract, 1 live-state, 6 existing boundary, and 21 browser journeys). Source fingerprint stayed `4713c04da8f28f85056ac8e8dbdc8670ac27ca28d62562265581771c0d1b2f5e` at `d3daa42`. The HTML report showed zero failures, flakes or skips and eight attached screenshots. Lead inspected live ready, preserved-form failure and narrow unresolved execution views. This checkpoint preceded the final truthful-copy assertion and completion documentation; current-candidate verification is recorded in the draft PR and verification history.

At this historical software checkpoint, the acceptance rows above were exercised with deterministic provider doubles and controlled browser responses. The real-provider row was **not run**: no provider/model spending authorization was present, and no paid calls were made. The subsequent actual acceptance section below records the later smoke. A configured model may refuse, exceed its time/output budget or misinterpret sources despite passing structure/reference/policy checks; measured model reliability and human effectiveness remain unvalidated.

Run history is session-local unless downloaded or included in a saved live decision; local snapshots remain editable and quota-limited. Cancellation does not prove the provider stopped or incurred no cost. Endpoint Origin checks are not enterprise authentication; global spend/rate enforcement, durable server runs, B08, RAG, evaluation and deployment remain outside this slice. No merge or deployment is authorized by this delivery.


## B08 handoff: prepared provider smoke, December 2, 2026

At the historical B08 handoff, the real-provider acceptance row remained open. [B08's execution record](B08_three_case_demo.md#execution-and-limits) documents the then-proposed `gpt-5.4-mini-2026-03-17` model, official compatibility/pricing checks, prepared quality-regression payload and intended one-run/two-call/4,000-output-token/30-second limits. No provider key or explicit spend authorization was available at preparation. No model call occurred in that preparation; actual output, usage, claim inspection and provider acceptance must not be inferred from the prepared artifact. B08 proceeded with deterministic and authored evidence; subsequent Sol acceptance is recorded below.

## Subsequent actual acceptance, December 2, 2026

The historical preparation blocker above was resolved in the [Sol/CLI task](B09_sol_cli_continuation.md#actual-execution-december-2-2026). On frozen `7c50ae8`, an actual `gpt-6.2-sol` quality-regression review completed in 19,923 ms using one count and one generation, 4,514 input and 1,456 output tokens. Its schema, references and policy checks passed. Lead and independent developer inspection supported consequential cited claims, including the complex-case regression, complete human work, separate capacity assumptions and bounded routine-only evaluation recommendation. The capture, usage, trusted provenance and bound inspection are preserved in the canonical local campaign. This satisfies the integration-smoke row; it does not establish measured model reliability, human effectiveness, cash savings or deployment readiness. No browser live mode was enabled.
