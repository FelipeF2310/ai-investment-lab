# Working on AI Investment Lab

This is an independent, AI-assisted portfolio project using synthetic examples. Start with [AGENTS.md](AGENTS.md), the selected task and the current [backlog status](docs/05_build_backlog.md). Use [Codex setup](docs/10_codex_and_github.md) for a new environment and [agent development](docs/12_agent_development.md) for ownership and handoffs.

## Make one coherent change

State the intended behavior and observable acceptance. Use [tasks/TEMPLATE.md](tasks/TEMPLATE.md) when a persistent brief helps; capture new product intent in [feature intake](docs/11_feature_intake.md). Work on a focused branch. User instructions may change the product direction; update the affected specification rather than treating an earlier plan as permanent.

One lead owns integration. Delegate only bounded work with exact file ownership and required evidence. Concurrent writers need isolated worktrees/branches and an integration plan; otherwise serialize overlapping work. Preserve others' changes and inspect the integrated diff before considering a task complete.

Reuse `core/` and the contracts. Preserve missing-data states and explicit authored/live/measured distinctions. The product's bounded review workflow is separate from any agents used to develop it.

## Verify the relevant behavior

Prepare the locked web dependencies and browser as described in the README, then use:

```bash
npm run doctor
npm run verify -- --scope full
```

The [verification map](docs/13_verification_map.md) explains when `core` or `web` is sufficient during development. Required failed or blocked checks remain visible. Review `.artifacts/verification/` summaries/logs and applicable CI/browser evidence; retain their revision and scope in the handoff. Re-run affected checks when the tested code changes.

Add checks for meaningful new behavior, demonstrated defects and useful invariants. Avoid tests that merely repeat implementation details. Software checks do not establish semantic source support, model quality, usability, causal impact or ROI. Those require the [evaluation plan](docs/04_evaluation_plan.md).

## Leave an understandable record

Use the PR template to explain the problem, resulting behavior, acceptance evidence, tested revision and remaining limits. Link retained CI artifacts when available. Record new capability verification in [verification history](docs/09_verification.md) and consequential rationale in [decisions and assumptions](docs/07_decisions_and_assumptions.md). Keep the selected task's status and handoff current without duplicating the same instructions across documents.

Keep credentials in the server environment and out of logs/artifacts. Authored data and example outputs remain labeled. The repository's evaluation cases and answer labels are public; keep them out of application/model inputs and disclose tuning reuse. Manage future genuinely withheld assessments outside the public repository.
