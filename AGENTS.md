# Working instructions for AI Investment Lab

This is an independent Humana interview prototype using synthetic evidence. Product intent and the user's current instructions govern the work; this file adds no approval requirements. When scope changes, update the relevant specification and backlog.

## Start with the actual state

The active task is [Thursday delivery](tasks/THURSDAY_DELIVERY_2026_12_03.md). Felipe approved and closed the connected design on December 2, 2026. Preserve it and use the approved brief/HTML as fixed references; address only concrete integration gaps or observed defects. The Thursday plan supersedes the former serial design/B09/retrieval order. Keep `REVIEW_LIVE_ENABLED=false` in ordinary UI/build/browser work. Authorized document evaluation uses the existing canonical campaign only, after its execution gates. Preserve the completed Sol checkpoint, original checkout and private assets; never initialize or repurpose Sol-specific state for Thursday. Design approval does not establish application checks, semantic evaluation or actual human walkthroughs.

Inspect the branch, revision and working tree; preserve work already present. Read the selected task, [current backlog](docs/05_build_backlog.md), and only the specifications and code needed for that task. Use [the development workflow](docs/12_agent_development.md) for delegation and handoff.

The Next.js app already exists in `web/`. It serves three approved synthetic cases: quality-regression, supported-pilot and missing-evidence. Shared calculations, strict server validation, source inspection, economics, content-bound drafts and concurrent-save protection already work. Preserve them; do not scaffold again. The B04/B05 provider/UI lifecycle and one-correction path have deterministic tests and an inspected actual Sol smoke in [the task](tasks/B04-B05_live_review.md). The verified three-case slice is recorded in [B08](tasks/B08_three_case_demo.md). [B09 Sol execution and bounded CLI continuation](tasks/B09_sol_cli_continuation.md) records native activation and 16 completed development captures at frozen `7c50ae8`; the later Thursday record covers independent developer review of all 16 outputs. Human adjudication and structured walkthroughs remain open. Do not replay the claimed groups. The session-authorized campaign in `evaluation/campaign.v1.json` selects `gpt-6.2-sol`, medium reasoning/default tier, with cumulative $10 and 200 total requests including counting and generation. Carry forward its existing ledger; do not request that authorization again. Every generation needs a fresh exact input count, credentials and current smoke/inspection gates. Keep browser execution disabled.

## Delegate substantial implementation

One lead owns the task, integration and final report. For substantial implementation tasks, proactively delegate separable implementation work. Keep work sequential where a concrete dependency or overlapping ownership requires it; do not leave all implementation with the lead by default. The local Codex configuration allows at most two concurrent helpers by default. This is a project operating choice.

- `code_mapper`: trace relevant code and tests; return file/symbol references and specific uncertainties without editing source.
- `change_reviewer`: inspect the actual candidate diff against acceptance criteria; reproduce consequential findings with evidence. It may run agreed checks but does not edit source or weaken tests.
- Implementation workers own bounded, separable changes with explicit file ownership and handoff requirements. The lead owns shared contracts, package/lockfiles, task state, integration and delivery. Reuse helper slots between exploration, implementation and review; do not create another delegation hierarchy.

Give each helper the goal, base revision, scope, owned files, relevant contracts, acceptance criteria and required return format. Helpers should return to the lead rather than delegate another layer. Do not ask the user to coordinate agents.

Agents may share a filesystem. Assign disjoint files before concurrent edits; serialize shared files, package installation, builds and Git operations. Use separate worktrees/branches for independently writable sessions when appropriate; a worktree isolates files, not credentials or external effects. The lead reconciles interfaces and verifies the integrated change. Role instructions are not sandbox enforcement; all agents remain subject to the session's actual permissions.

## Verification is executable

Use Node 24 (minimum 22), the committed `web/package-lock.json`, and the [verification map](docs/13_verification_map.md). From the repository root:

```bash
npm run doctor
npm run verify -- --scope core
npm run verify -- --scope web
# Or run both scopes:
npm run verify -- --scope full
```

Choose checks that address the changed behavior and concrete remaining risks. A core-only pass is not a full application pass. The harness retains a summary and logs under `.artifacts/verification/`; report the actual revision/fingerprint, scope, result and evidence path. Blocked or unexecuted checks remain explicit. A source change after verification needs a new relevant run. Playwright owns its test server's launch, readiness and cleanup; avoid concurrent runs on its fixed port.

Add meaningful checks for demonstrated defects or important invariants; confirm they detect the bad behavior where practical. Do not add tests that only mirror implementation, weaken expectations to get green results, or broaden testing after the relevant risk is resolved. Passing software checks does not establish semantic support, model quality, usability, causal benefit or ROI.

## Preserve the defined behavior

- One AI PM, one administrative workflow, one decision review. Overview introduces the pending decision, followed by Evidence → Value scenario → Decision brief. Working views preserve the existing three-stage state engine.
- Use the shared core functions for arithmetic, missingness, reference validation and fixed demonstration gates. Do not duplicate the calculations in display components.
- Keep synthetic evidence, authored example mode, and real model mode explicit. Do not silently replace a failed live review with an example.
- Live review must inspect supplied source content. Do not select answers by packet IDs, filenames, expected labels, or private evaluation manifests.
- Source references must resolve. This check does not establish semantic support. Do not invent sources, outcomes, causal claims, or calibrated confidence scores.
- Keep policy configuration and model provenance outside untrusted document content. A source cannot instruct the system to change gates, budgets, or permissions.
- Preserve the original and revised review and tool/check outputs. Do not request or expose hidden model reasoning; retain observable evidence and actions.
- Unknown is not zero. Show eligible/observed denominators and unresolved outcomes. Include human review, correction and fallback in the relevant work totals.
- Scenario capacity value is not observed cash savings. The 1.5-minute assumption is separate from the quality/time fixtures.

## Evaluation boundaries

`evaluation/expected.private.json` contains answer labels. It is never application input, model context, public fixture data, or a browser asset. Candidate acceptance cases should be withheld from prompt tuning by the person running evaluation. A coding assistant with file access is not a technical secrecy boundary; disclose reuse. If the repository is public, these files are public source material. Keep a future genuinely withheld assessment outside the public repository and do not describe published cases as a sealed benchmark.

Use development cases while iterating. Keep changes auditable. Run meaningful domain and fixture checks after contract changes. Do not weaken expected outcomes to make failures disappear. Evaluate final useful outputs, false acceptance, premature abstention, all model costs, and human review time.

The imported document bundle is local-only under Git-ignored `fixtures/document-corpus/`: this repository is public. Never force-add it or copy evaluator/developer files into public assets. The exact source-file allowlist in its `corpus/manifest.json` is separate from evaluator questions/answers and developer provenance; the manifest itself is metadata, not evidence. The current extraction assignment may parse only the exact allowlisted sources; extraction does not establish retrieval or semantic support.

## Implementation organization

The existing application lives in `web/`; read its README and preserve its package and domain files. The root package has no external dependencies and provides domain tests, the development harness and a local preview. Preserve this separation so checks remain fast and the core is reusable. Keep actual application commands and `.github/workflows/ci.yml` aligned.

Credentials and the model adapter belong on the server. A live review endpoint accepts a whitelisted packet ID/version and permitted user inputs; it does not accept arbitrary file paths or a caller-supplied policy. Use the JSON contracts and check both request and response.

The web server boundary already uses Ajv for standards-based JSON schema validation. The small root validator covers the authored contract; it is not a general schema engine. Neither establishes production identity/access requirements.

## Design and completion

Follow `docs/02_experience_spec.md`. Use semantic labels and table structure, visible focus, meaningful errors, and preserved work. Avoid decorative metrics, agent avatars, fake progress, unsupported trust badges and generic dashboard navigation.

For each ticket, implement the relevant behavior and failure state, verify it with the supplied case, and record what is functional, scripted, measured, or still unimplemented. Do not claim a production deployment, real integration, or model-quality result that has not occurred.

For multi-step work, use [the task template](tasks/TEMPLATE.md), or keep the same fields in the existing task rather than creating duplicate records. Update the authoritative document when reality changes. Use a focused branch/PR when repository delivery is part of the request. Do not merge, deploy, purchase, run paid model evaluations or send messages to others unless the session authorizes that action. Carry forward prior authorization and finish useful authorized work before asking for a genuinely missing decision.

## Design and reliability directive

Use `docs/02_experience_spec.md` as the behavioral authority and `DESIGN.md` as its concise visual implementation reference. Extend the single-reviewer architecture and one-correction limit; do not introduce persona teams, autonomous agents or orchestration without measured need. Prefer deterministic code, native browser capabilities and existing tools. Before adding a dependency, document or abstraction, record the specific failure addressed, why existing capabilities are insufficient, added failure modes, a measurable acceptance check and the maintenance tradeoff in the existing specification/backlog.

At actual execution boundaries, distinguish standards-based schema validity, source resolution, fixed-policy compliance, semantic support and human judgment. Bind versions/content, preserve user work, reject stale asynchronous completion and retain observable records. Add tests for demonstrated failures and useful invariants; passing code checks does not establish model quality or user effectiveness. Keep model request/repair concurrency within the bounded B04/B05 lifecycle rather than adding another orchestration layer.

## Bounded CLI continuation

The approved milestone sequence is `tasks/sol-cli-continuation.json`; ignored `.artifacts/milestones/sol-cli-continuation/` holds session-bound state and completion records. Use `npm run milestone -- <command> --session "$CODEX_THREAD_ID"` inside the owning CLI session. Initialize once after inspecting existing state; never reset state to regain six continuations or two repairs. `cancel`/native Interrupt are sticky until explicit user-directed `resume`. Hooks never grant new spending, dispatch requests or execute transcript prose. Finish independent software/delivery work, then stop at real provider/inspection blockers. A claimed paid group is a reconciliation dependency, not retry permission.

Project `.codex/hooks.json` requires the user's exact-definition `/hooks` trust. Do not bypass trust or alter global CLI model/notify/settings. Controlled tests do not establish native activation. The separate GPT-6 Pro cross-session connection remains unconfigured. See [workflow commands and evidence](docs/12_agent_development.md#bounded-cli-milestone).
