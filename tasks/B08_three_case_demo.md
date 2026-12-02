# B08: A truthful three-case demonstration

**Status:** software implemented and verified. Real-provider smoke remains a separate open B04/B05 acceptance row.

**Lead:** primary Codex agent.

**Base:** clean `5e870b6c04255b982fc5ffb1ffde51ac49a6ae42`, containing foundation `d3daa42`. PR #2 is an open draft targeting foundation PR #1; neither is merged. Working branch `codex/b08-three-case-demo` extends this stack without replacing existing work.

**Requirements:** B08, F02/F08/F10; existing experience, system design, contracts and evaluation plan govern this slice.

## Intent and scope

Complete quality-regression, supported-pilot and missing-evidence journeys with accurate conditional copy, case-specific work preservation, approved evidence identity and honest authored/live records. Preserve the three stages and existing guarded saves. No RAG, runtime agent hierarchy, broad model evaluation, merge or deployment.

## Ownership and dependencies

| Work product | Actual agent / mode | Exclusive writable paths | Handoff |
| --- | --- | --- | --- |
| Shared registry, identity, server/page integration, smoke preparation, task/specification state, Git and verification | Lead | `web/lib/domain/cases.ts`, `web/lib/server/approved-packet.ts`, `web/lib/server/reviews.ts`, `web/app/page.tsx`; other shared contracts if needed; existing docs/tasks | Establish registry and props before builders; integrate and own port 3105/builds |
| Case navigation and presentation | `b08_interface`, implementation | `web/components/review/case-navigator.tsx`, `workspace.tsx`, `live-controls.tsx`; `web/lib/domain/live-state.ts`; `web/app/globals.css` | `CaseNavigator({workspaces, initialPacketId})`; selector labeled Example case; return shared changes to lead |
| Browser and boundary coverage | `b08_coverage`, implementation, parallel | `web/tests/cases.spec.ts`, `case-boundary.spec.ts`, targeted obsolete expectations in `review.spec.ts` | Controlled responses only; no provider calls; coordinate selectors with interface builder |
| Integrated risk review | `b08_reviewer`, read-only after builders | None | Inspect actual candidate, provenance, switching, stale work and failure behavior |

At most two helpers concurrently. No nested delegation. Lead serializes shared build output, Git, installs and browser test port. Worker deterministic checks use separate ignored configurations/output.

## Shared contract and identity rules

- Public `APPROVED_CASES` is navigation metadata only. Three fixed packet imports form the source-only server registry. Neither authored review files nor evaluator labels enter that registry or model input.
- The authored loader joins each approved packet with its corresponding example after validation. Unknown IDs and versions are unavailable; no caller-derived file paths.
- Preserve existing digest formats: authored content is SHA256 of `{packet,review,policy}`; live evidence is SHA256 of `{packet,policy}`. The original regression digest remains compatible.
- Repeated source/span IDs across cases are not globally unique. Packet/version and content digest qualify them; live binding additionally includes policy, prompt and server configuration, then request/run identity.
- Keep per-case human edits, scenario inputs, stored draft/history and current accepted run separate. Departing a case cancels pending review and invalidates pending writes. A late response cannot become current even after returning to the original case.
- A restored browser record supplies editable fields only after current-binding checks; it cannot establish trusted model provenance. Case navigation makes no provider call.

## Acceptance

| Required behavior | Failure to detect | Evidence target |
| --- | --- | --- |
| Three complete journeys | Positive or incomplete case repeats regression warning | Browser evidence, scoped action and actual packet totals |
| Missing evidence remains unknown | 940/960 observed success confused with full coverage; missing work becomes zero | 97.9% observed quality, 96% coverage, 40 unresolved; named missing work components |
| Per-case work and drafts | Switching overwrites another case's form, draft or history | Switch/back/restore/export browser coverage |
| Live response binding | Departed request or other packet's shared source IDs authorize a result | Controlled delayed-response and cross-case boundary tests |
| Truthful exports | Current packet, accepted run and record disagree | Authored/live exported identities, including packet snapshot and run binding |
| Approved model inputs | Authored answers or evaluation material leaks through registry | Provider payload and import boundary coverage |
| Real provider smoke | Controlled output described as provider or reliability evidence | OPEN: explicit provider/spend authorization and configured key absent; preparation below |

## Execution and limits

Baseline `npm run doctor` passed. `npm run verify -- --scope full` passed on clean base: 37 root tests, all 3 demo pairs and 30 fixture-validity expectations, typecheck/build, 50 web tests. Evidence: `.artifacts/verification/2026-12-02T02-25-11.087Z-9954de75/summary.json`.

Prepared one quality-regression smoke with existing `providerPayload`, without network execution. Candidate model `gpt-5.4-mini-2026-03-17`: official model documentation lists Responses API and structured outputs, a 128,000-output-token limit, and default reasoning effort none. Checked December 2, 2026: [model documentation](https://developers.openai.com/api/docs/models/gpt-5.4-mini), [structured output requirements](https://developers.openai.com/api/docs/guides/structured-outputs). Account access and actual schema acceptance are still untested. The model is proposed, not user-authorized.

Intended limits: exactly one initial run, at most one validation-targeted correction (two calls total), 4,000 output tokens per call, 30 seconds total, no automatic provider retries or further attempts. Existing fixed endpoint, `store:false`, full quality-regression packet and trusted calculations. A timeout may still incur usage. No tool calls or retrieval. Input/usage and dollar spend must be accounted for before executing under the user's explicit cap; these token/time limits alone do not enforce a dollar budget.

The prepared payload is 21,071 UTF-8 bytes. Local artifact `.artifacts/b08-smoke/prepared.json` retains payload, digest, proposed configuration binding and limits; uses a literal non-credential placeholder solely to compute configured binding. Preparation test passed (one deterministic check); no provider run, response, actual usage or charge exists. Published standard prices checked: $0.75/million input and $4.50/million output tokens; output allowance alone is at most $0.036 for two full outputs, excluding inputs. Never describe that as a total cost cap.

Upon authorization and credential availability: regenerate exact binding from approved configuration; run existing execution adapter once; retain request/result, attempts, raw outputs, model/response/run IDs, usage, timestamps and separate schema/reference/policy checks. Inspect material quality, subgroup, coverage, human-work, scenario, scope and action claims against their cited source spans. Record unsupported claims and missing citations explicitly. This is a smoke and claim inspection, not a reliability study; semantic support stays unevaluated in application checks.

## Completion record

- **Changed:** source-only three-case registry and separate authored loader; case selector/direct links/history; in-memory per-case form/review retention; conditional findings/gate/scenario/recommendation copy; explicit missing work; preserved authored digests and live binding. No dependencies, package/lockfiles, canonical fixtures, root core or JSON schema formats changed.
- **Actual agents:** `b08_interface` changed exactly `case-navigator.tsx`, `workspace.tsx`, `globals.css`; `b08_coverage` changed `cases.spec.ts`, `case-boundary.spec.ts`, and one obsolete allowlist expectation in `review.spec.ts`. These builders ran concurrently with disjoint ownership. `b08_reviewer` performed read-only integrated review. Lead owned registry/server/page/contracts/docs, test corrections, final integration, build/server and delivery. No other agent hierarchy or runtime framework was added.
- **Worker checks:** interface TypeScript and scoped formatting passed; coverage's isolated six boundary tests passed. These were not substituted for integrated verification.
- **Integrated evidence:** `npm run verify -- --scope full` passed: 37 root tests, three demo pairs plus 30 fixture-validity expectations (two deliberately invalid correctly rejected), TypeScript, production build and **62 web tests** (27 browser journeys and 35 deterministic/boundary/reducer checks). The actual report has 62 passes, zero failures/flakes/skips and ten screenshot attachments. Candidate before/after: base `5e870b6`, unchanged dirty fingerprint `4c4c29fbb446548f5aedecb7500041c27a3d28923e88a8ac8e9bcc37d07ae020`. Summary: `.artifacts/verification/2026-12-02T02-42-09.541Z-9577b1ba/summary.json`. This completion entry was written after that run; delivery PR records the final committed candidate/checks.
- **Acceptance demonstrated:** all three journeys and scoped action availability; 940/960 observed success, 96% coverage, 40 unresolved and unknown work; source inspection; per-case unsaved forms, explicit stored restore/history, browser Back, native keyboard type-ahead; A→B→A delayed response and queued-save invalidation; exported authored/live packet/request/run bindings; source-only provider context. Lead inspected supported desktop, regression desktop and missing-evidence narrow screenshots and the actual report. Narrow comparison-table scrolling remains intentional.
- **Integration/review corrections:** worker scan found two hardcoded regression sidebar strings, replaced by current action/checks and covered for the positive case. Reviewer found that a positive deterministic gate could produce a semantic-sounding live headline before acceptance; live copy now explicitly names demo criteria, with before/after controlled-result assertions. Screenshot inspection found an Unknown badge overlapping its neighboring label; prevented shrinking and added narrow geometry assertion, then inspected the corrected screenshot.
- **Retained failures:** first integrated run `.artifacts/verification/2026-12-02T02-33-43.791Z-7e72df4e` passed 60/62; an overbroad zero regex matched baseline `9.0 min`, and native popup arrow interaction failed. A second web run passed 61/62. The zero assertion now checks the candidate's exact unknown total. An isolated probe reproduced the arrow issue on a plain native select in macOS headless Chromium; native type-ahead works and remains an actual keyboard interaction in the test. No failing test was skipped or product criterion relaxed. Subsequent web run and final full run passed.
- **Limits:** unsaved work is memory-only and forced reload can lose it; local storage/history are editable and quota-limited. No durable server audit store, enterprise authorization or global spend enforcement. No actual provider run or claim inspection: authorization and credentials still unavailable. The smoke row remains OPEN. Controlled responses establish software behavior, not model reliability. No broad accessibility or user-effectiveness study was performed; native popup arrow behavior is not claimed verified.
- **Next task:** finish the explicitly authorized one-run B04/B05 smoke and cited-claim inspection, then scope B09's small development evaluation/usability review. Freeze configuration, retain all calls/failures/usage and human effort, distinguish false acceptance from premature abstention, and keep evaluator labels outside model/application context. Broad evaluation, RAG and deployment remain excluded.
