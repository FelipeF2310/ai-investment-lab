# B09: Sol execution and bounded CLI continuation

Status: software implemented and integrated; actual provider and human acceptance remain open. Native activation status is recorded by the completion package. Final candidate evidence is recorded in the ignored completion package and draft PR checks.

Base: clean `90fb3b34c2ddbb0951b4c68430f6663df563577b`, descendant branch `codex/sol-cli-continuation`. Delivery: [draft PR #6](https://github.com/FelipeF2310/ai-investment-lab/pull/6), stacked on PR #5. All five draft parent PRs remain unmerged. Current authoritative assignment is the updated Downloads `AI_Investment_Lab_Next_Codex_Task (1).md` and execution plan `(1)`. Unsuffixed copies are older and were not used as the current assignment.

## Authority and shared boundary

The user selected `gpt-6.2-sol` with medium reasoning, Standard/default tier. The cumulative $10 and 200-provider-request allowance remains granted, including failed/aborted requests and free input counts. Preserve the campaign ID and prior ledger; initial inspection found no actual ledger, no configured root/web `.env.local`, and no environment API key. No allowance reset or repeated spending approval. At most 20,000 provider-counted input tokens and 4,000 total output tokens; two generation attempts and one 30-second review deadline including counts. No automatic retries, fallback, paid tools, merges, deployments or corpus publication.

The lead owns a request journal that records count and generation requests separately under one serialized campaign. Count identity covers the immutable generation payload; projection includes actual messages/instructions/reasoning and full output schema. Every correction is counted independently. A successful count is not model quality or generation-access proof. Unknown generation usage keeps its full reservation; count/actual-input mismatch or unfamiliar returned model is retained and stops further generation. Current documented alias is accepted exactly; no invented dated snapshot is whitelisted.

## Exact concurrent ownership

| Actual worker | Exclusive writable paths |
| --- | --- |
| `provider_readiness` | `web/lib/server/provider-readiness.ts`, `provider-diagnostics.ts`; `web/tests/provider-readiness.spec.ts`; ignored `.artifacts/provider-readiness/**` |
| `cli_handoff` | `scripts/milestone-state.mjs`, `milestone-hook.mjs`, `milestone-cli.mjs`; `tests/milestone.test.mjs`; ignored `.artifacts/cli-handoff/**` |
| Lead | Existing provider/config/runner/ledger/shared types and tests; campaign config; root commands; `.codex/hooks.json`; task/config/docs; Git and verification port 3105; actual provider dispatch |

Two real implementation workers ran concurrently with these disjoint files. The provider_readiness slot was then reused for read-only change review; no child hierarchy was added. The lead integrated both implementations. Extraction implementation and ignored index were preserved.

## Acceptance and activation

The approved task sequence and six-transition/two-repair limits live in `tasks/sol-cli-continuation.json`; runtime state and completion outputs stay ignored. Hooks validate repo/worktree/branch/session/state identity, deduplicate turns, require actual candidate verification and persist interruption. They cannot call APIs, execute assistant prose, reset a paid group or restart a stopped user session. Completion separates software, provider and human acceptance and points to the existing campaign journal rather than creating another ledger.

Installed CLI: `codex-cli 0.172.0`, `hooks` stable/enabled. Project hook trust must be granted through the host's `/hooks` flow for the exact definition; no trust bypass or global configuration edits. Until that happens and a native event is observed, controlled hook tests are not native activation evidence. GPT-6 Pro cross-session connection remains **unconfigured**.

## Verification / execution record

Baseline `npm run doctor` passed using existing dependencies and pinned browser. Prior clean base verification is PR #5's retained push CI. Worker A passed 23 controlled transport tests; Worker B passed 14 CLI-state tests. Lead integration passed 15 campaign tests before adding the final capacity regression. These are software mechanics only; the full harness includes all added tests. Final full-candidate results, revision/fingerprint and evidence paths are emitted by `npm run milestone -- complete` under ignored `.artifacts/milestones/sol-cli-continuation/` and summarized on the draft PR. This avoids changing the source revision the completion artifact certifies.

Focused review identified and reproduced two consequential issues: completed provider gates never emitted `completed`, and unknown generation usage could permit later dispatch. Integration now derives completion from bound captures/inspection; uncertain count outcomes and unknown generation usage block further requests while retaining reservations. Added regressions cover both, exact/changed/stale counts, input mismatch in either direction, count/generation timeouts, unfamiliar model preservation and 16 valid plus two zero-request invalid development fixtures. A 20ms generation-timeout test expired during durable count writes; it now allows 1s for reaching the deliberately hanging generation, still testing timeout with no retry. The real 30-second limit did not change.

Actual offline preflight: Sol/medium/default configured, no root environment key or `.env.local`, no actual campaign directory. **0 count requests, 0 generation requests, 0 total; $0 reserved and $0 usage-derived estimate.** No actual token count, smoke output, cited-claim inspection or development result exists. No live reliability claim is made. Native hook discovery initially failed because the second CLI ran from the home directory. Installed CLI `hooks/list` confirmed zero hooks there and two error-free definitions in the repository. The user then trusted both through `/hooks`. A supervised isolated native CLI exercise demonstrated continuation and exposed repeated Stop events sharing a turn ID. The lead changed deduplication to hash notification content within that turn (without retaining/executing prose), preserving exact-duplicate and lifetime bounds; the added regression traverses software, verification and delivery before the credential blocker. Focused read-only follow-up review found no additional defect. Distinct Stops with identical message/active fields in one turn remain conservatively deduplicated; the native exercise checks ordinary distinct stage completions. Final native exercise evidence/status is in the completion package. No global CLI configuration was changed. Separate GPT-6 Pro connection is unconfigured.

Existing extraction remains local-only: `native-corpus-1-ca6b20e2e6324428951f79973153426e`, canonical index digest `149033494fd0ef8d517032a506583803a4bba028acb96eebac9441eea54b2f39`; 15 files, 27 passages, 12 records, 43 reconciled spans, three unknown work cells. No extraction source or corpus asset is in this diff.

## Next dependency

Configure `REVIEW_MODEL_API_KEY` locally in ignored root `.env.local`, keeping `REVIEW_LIVE_ENABLED=false`. No renewed spending permission is needed. Run source-bound full verification and the covered smoke when ready. For future CLI sessions, launch with `codex -C /Users/felipefurtado/Projects/ai-investment-lab`; home-directory sessions do not load these project hooks. The user has trusted this definition. Preserve the supervised native exercise evidence linked from the completion package. Inspect aggregate/subgroup quality, recommendation scope, complete work, economic assumptions and next evidence against actual citations. Only a supported inspection unlocks the 16 valid development cases; D10/D18 reject before counting. Actual user observations and broader B09 evaluation remain open. Preserve concrete failure observations; claimed/uncertain paid groups require diagnosis, never blind replay.
