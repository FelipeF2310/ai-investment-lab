# AI Investment Lab

**An independent portfolio prototype for reviewing the evidence behind an AI investment decision.**

An AI pilot can look promising while leaving a product manager with an unresolved question: should the team expand it, revise it, retain the current process, or gather more evidence? An improving average may hide a subgroup regression. Faster draft generation may omit correction work. Released capacity may never become reduced spending.

AI Investment Lab makes those distinctions inspectable. It organizes a review around the proposal, supporting and contrary evidence, explicit assumptions, and the next evidence that could change the decision. The initial workflow is administrative member-service case summaries.

This project was developed for Felipe Furtado's product-management interview preparation and portfolio, informed by public Humana statements and AI-agent research. It uses **synthetic data** and is not affiliated with or endorsed by Humana. See the [product brief](docs/01_product_brief.md) and [source notes](docs/08_sources.md) for the rationale and scope.

## Try the demonstration

The [clickable wireframe](design/wireframe.html) follows three stages: **review evidence → test assumptions → record a decision**. It contains explicitly authored reviews, not live AI responses.

| Example | What the reviewer discovers |
| --- | --- |
| Quality regression | Overall quality improves from 95.6% to 96.2%, while complex-case quality falls from 92% to 80%. |
| Supported pilot | Complete synthetic evidence satisfies the declared demonstration criteria for a scoped next step. |
| Missing evidence | Forty eligible outcomes remain unresolved, and incomplete human-work records prevent a complete productivity claim. |

In the separate economic scenario, changing useful capacity realization from 40% to 25% moves modeled value less recurring cost from **$6,000 to −$750 per month**. These are calculations under supplied assumptions, not measured savings.

## GitHub repository

Source: [FelipeF2310/ai-investment-lab](https://github.com/FelipeF2310/ai-investment-lab) (public). The default branch is `main`. [GitHub Actions](https://github.com/FelipeF2310/ai-investment-lab/actions) runs foundation checks and the web build/browser suite on pushes and pull requests. Repository creation does not deploy the app.

## Run locally

Use **Node 22+** (Node 24 recommended). From the repository root:

```bash
npm test
npm run check
npm ci --prefix web
npm run dev --prefix web
```

Open `http://127.0.0.1:3000` for the React application. It implements the **quality-regression** path in explicit authored-example mode. Stop with Ctrl+C. No model key is needed.

### Verify a change

Install the test browser once after installing the locked web dependencies:

```bash
cd web
npx playwright install chromium
cd ..
```

Then use the repository verification harness:

```bash
npm run doctor
npm run verify -- --scope full
```

The harness runs the existing checks, records their actual outcomes, and writes a revision-bound summary and logs under `.artifacts/verification/`. `--scope core` runs the dependency-free tests and fixture checks; `--scope web` runs type checking, production build and the web suite. A passing scope is evidence for that scope only. Missing dependencies or a browser block are reported explicitly.

Playwright starts and stops its own production server on `127.0.0.1:3105`; keep that port free. The suite exercises exact evidence, source focus, economics, draft/export failure states, narrow layouts, approved routes, schema boundaries and concurrent saves. See the [verification map](docs/13_verification_map.md) for coverage and limits.

For an interactive production preview, use a separate terminal session:

```bash
npm run build --prefix web
npm run start --prefix web
```

Open `http://127.0.0.1:3000` and stop the server with Ctrl+C. This preview is separate from the automated test server.

The original three-example wireframe remains available with `npm run preview` from the root at `http://127.0.0.1:4173`. It needs no installation. The Next.js app currently loads only quality-regression; supported and missing-evidence application paths follow in B08.

For the guided build sequence, start with [START_HERE.md](START_HERE.md).

## Current capabilities

- Three canonical evidence packets and authored reviews with exact source-span references.
- Packet and review schemas, cross-record validation, and explicit missing-data states.
- Reusable quality, coverage, human-work, and scenario-economics calculations.
- Versioned demonstration gates and checks for recommendations that conflict with them.
- An interactive evidence view, source drawer, scenario inputs, and local decision drafts with JSON export.
- Scoped review and targeted-correction prompts for a future model adapter.
- Eighteen development cases, twelve candidate acceptance cases, separate evaluator expectations, and result-capture templates.

The current package does **not** call a model, connect to enterprise systems, or execute an investment decision. The [verification record](docs/09_verification.md) distinguishes application/browser checks from outstanding live-model and human usability evaluation.

The [design reference](DESIGN.md) links semantic tokens and reusable controls to the existing experience specification. Draft saves preserve prior records and reject cross-tab overwrite conflicts; storage failures retain work and permit export.

## Architecture and evaluation

The design separates interpretation from checkable operations. AI will inspect claims and evidence; deterministic code calculates values and applies fixed demonstration rules; the reviewer chooses the action. The approved packet and policy already load on the server. Model credentials and trusted live-run metadata will join that boundary in the next slice.

The dependency-free modules in `core/` return explicit available, partial, unavailable, or invalid states. Missing values do not become zero. A resolved citation establishes that a source span exists; semantic support still requires evaluation. Passing a demonstration gate does not establish causal benefit or production readiness.

`npm test` exercises numerical behavior, missingness, references, constraints, and function-level wireframe behavior. `npm run check` validates the demo assets and all thirty evaluation inputs, including two deliberately malformed cases. These are code checks, not model-performance results. Acceptance cases must be kept out of prompt tuning; repository access does not make them a sealed benchmark.

## Repository map

| Location | Purpose |
| --- | --- |
| `docs/` | Product, experience, architecture, evaluation, backlog, demo, and verification specifications |
| `contracts/` | Field agreement and JSON schemas |
| `core/` and `config/` | Deterministic implementation and fixed demonstration policy |
| `data/` | Synthetic inputs and clearly labeled example reviews |
| `design/` | Standalone structural wireframe |
| `evaluation/` | Development/acceptance cases, evaluator labels, and results templates |
| `AGENTS.md`, `prompts/` and `tasks/` | Agent guidance, selected-task contracts and continuation brief |
| `tests/` and `scripts/` | Development verification harness, behavioral checks and local preview |
| `web/` | Next.js App Router application, typed core adapter, source drawer, local decision record and browser tests |
| `.github/` and `CONTRIBUTING.md` | CI configuration, pull-request template, and development workflow |

## Next build and extension points

B01–B03 are implemented for the authored regression path, with economics and local decision/export brought forward from B06/B07. The next slice is B04/B05: a real server-side reviewer, trusted live provenance, explicit errors and at most one checked correction. Other scenarios, model evaluation and user testing remain. The [B04/B05 task brief](tasks/B04-B05_live_review.md) is queued for a subsequent development session; adding the development harness does not execute that product work.

## Develop with agents

Use the [Codex setup](docs/10_codex_and_github.md) and [agent development workflow](docs/12_agent_development.md). One lead owns a selected task and its integration. Delegate bounded investigation or review when it helps; parallel edits need explicit file ownership and compatible interfaces. Agents return changes and observable verification evidence, with unresolved work identified.

Codex provides the agent execution environment. This repository provides task context, checks, browser journeys and retained verification artifacts. Development delegation is separate from the product's planned single-reviewer workflow.

Use [tasks/TEMPLATE.md](tasks/TEMPLATE.md) for new work and [prompts/BUILD_HANDOFF.md](prompts/BUILD_HANDOFF.md) to continue a selected task. Capture additional ideas through [feature intake](docs/11_feature_intake.md): identify the user decision, expected behavior, required evidence, and an acceptance case before expanding the interface. New workflows, evidence formats, review methods, and integrations should preserve the existing contracts or introduce an explicit version change.

This foundation was created with **AI-assisted research, documentation, and implementation**. The portfolio should make product choices and verification evidence visible, distinguish generated examples from observed results, and describe subsequent contributions accurately. It does not imply that every line was manually authored or that the proposed business benefits have been demonstrated.
