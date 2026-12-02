# Develop with Codex and GitHub

Use the existing [ai-investment-lab repository](https://github.com/FelipeF2310/ai-investment-lab). The Next.js application is already implemented for the authored quality-regression case. Continue a selected task on a focused branch; repository initialization and B01–B03 scaffolding are complete.

## 1. Open the project and prepare dependencies

Open the repository root in your Codex app, IDE extension or CLI. For a terminal session with Codex already installed and signed in:

```bash
cd /path/to/ai-investment-lab
codex
```

The path is a placeholder for your existing checkout. In a cloud development environment, select the same repository and ensure Node 22+ is available; Node 24 is recommended. Use the environment's supported setup mechanism to install the locked web dependencies:

```bash
npm ci --prefix web
```

For browser verification, install the pinned Playwright browser from the web package:

```bash
cd web
npx playwright install chromium
cd ..
```

These steps prepare software dependencies. The authored application and software checks need no model API key. The harness diagnoses missing prerequisites and never silently installs them or makes model calls.

## 2. Use the repository's two harness layers

| Layer | Responsibility |
| --- | --- |
| Codex execution environment | Context, tools, editing, commands and supported delegation |
| Repository verification harness | Readiness checks, existing test/build commands, browser journeys and revision-bound evidence |

Start with:

```bash
npm run doctor
npm run verify -- --scope core
```

For a change that touches the application or its boundary, use:

```bash
npm run verify -- --scope full
```

`--scope web` runs the application checks alone. Scope selection follows the [verification map](13_verification_map.md); a core-only pass does not imply the browser path passed. The full harness includes the production build before Playwright launches its own server on port 3105, drives the application, retains configured evidence and stops that server.

Reports live in ignored `.artifacts/verification/` directories. Link the relevant summary/logs or retained CI artifacts in the task handoff. A browser unavailable in one environment is a blocked check, not an observed application regression or a passing journey.

## 3. Assign one task with explicit ownership

Read [AGENTS.md](../AGENTS.md), then the selected task, current [backlog status](05_build_backlog.md) and the specification/source files needed for that change. The [agent workflow](12_agent_development.md) explains assignment, integration and completion. Use [tasks/TEMPLATE.md](../tasks/TEMPLATE.md) when a new task needs a durable brief.

One lead owns integration and the final report. Delegate bounded questions or independent edits only when doing so helps the task. Exact file ownership, shared interfaces and expected evidence belong in the assignment. A child agent is not automatically an isolated checkout. Use separate worktrees/branches for independent concurrent writers, or serialize work that overlaps.

The repository defines two optional helper roles:

| Helper | Use |
| --- | --- |
| `code_mapper` | Inspect relevant source, dependencies and existing checks before implementation |
| `change_reviewer` | Assess the actual diff against intent, identify concrete defects and report evidence |

Their instructions request inspection without edits. They inherit the session's permissions; these instructions are not a separate read-only sandbox. For substantial tasks, the lead proactively delegates separable implementation to workers while retaining shared contracts and integration. Concrete dependencies and overlapping ownership stay sequential; exploration and review reuse the same two helper slots.

The project `.codex/config.toml` limits native helper concurrency to two threads excluding the primary session. Standalone role definitions live in `.codex/agents/`. They inherit model, reasoning and provider settings. This configuration is intended for a trusted local Codex project; another client or hosted surface may not load it. `AGENTS.md`, task contracts and executable checks remain usable there.

These settings follow the current official [subagent guide](https://learn.chatgpt.com/docs/agent-configuration/subagents) and [configuration guide](https://learn.chatgpt.com/docs/config-file/config-basic). Client support and trust controls vary; check the installed version rather than copying older feature toggles. Parsing configuration without a model run does not establish that helper invocation has been exercised.

## 4. Continue from the current implementation

Use [prompts/BUILD_HANDOFF.md](../prompts/BUILD_HANDOFF.md) with an explicit selected task. [B04/B05](../tasks/B04-B05_live_review.md) now records the implemented full-packet provider/UI lifecycle and its remaining authorized live-run evidence. It preserves existing calculations, strict schema checks, source inspection, content binding and draft concurrency.

The explicit B04/B05 implementation request started that task; development groundwork alone did not authorize it. Other application cases, evaluation and a retrieval comparison remain separate work. Capture new product intent in [feature intake](11_feature_intake.md) and update the affected specification when scope changes.

Provider credentials, a chosen model and a spending budget are needed for a paid live run. Deterministic fault tests can be implemented and executed before those are available. Follow the user's existing authorization; repository guidance adds no extra approval layer.

## 5. Leave a reviewable GitHub record

Use a focused branch and pull request for the selected change. Record the actual resulting behavior, task acceptance, tested revision, verification scope and remaining limitation. Re-run affected checks after integration or relevant edits. A helper's completion message is input to the lead's review, not a substitute for observed evidence.

CI runs the root and web checks and retains configured verification/browser artifacts. Refer to the run for the proposed revision. Earlier successful CI does not certify a later patch, and missing execution evidence must not be reported as a pass. Follow [CONTRIBUTING.md](../CONTRIBUTING.md) and the PR template.

The repository is public. Keep credentials out of source and artifacts. Published candidate evaluation cases and `expected.private.json` are public source material; keep future genuinely withheld assessment outside this repository and disclose any case reuse.

Describe the project as AI-assisted and make the PM's decisions, tradeoffs and verification visible. Do not invent development history, live integration, deployment or measured Humana outcomes.
