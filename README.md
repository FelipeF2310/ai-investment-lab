# AI Investment Lab

**Would you expand an AI pilot if overall quality improved but complex cases got worse?**

[**Try the live demo ↗**](https://ai-investment-lab-felipe.vercel.app/) · [Explore the application code](https://github.com/FelipeF2310/ai-investment-lab/tree/codex/evidence-portfolio) · [See what we observed](#what-we-observed)

Investigate an AI assistant that drafts member-service case summaries. Check the sources, challenge the economics and write your own decision brief. All three cases use synthetic data. You can start without an account, API key or installation.

| Open a case | What to look for |
| --- | --- |
| [Quality regression](https://ai-investment-lab-felipe.vercel.app/?packet=quality-regression) | Overall quality rises from 95.6% to 96.2%. Complex-case quality falls from 92% to 80%. Which result should drive the decision? |
| [Supported pilot](https://ai-investment-lab-felipe.vercel.app/?packet=supported-pilot) | The evidence supports another supervised pilot in the same team. How far does that conclusion extend? |
| [Missing evidence](https://ai-investment-lab-felipe.vercel.app/?packet=missing-evidence) | Forty outcomes are unresolved and some human work went unrecorded. What would you need before expanding? |

[![Evidence view comparing baseline and candidate quality overall, on routine cases and on complex cases. The complex-case drop is 12 percentage points.](https://raw.githubusercontent.com/FelipeF2310/ai-investment-lab/ae94a0f9771f5e0f6f100667728c5ef91453b91f/design/public-evidence.png)](https://ai-investment-lab-felipe.vercel.app/?packet=quality-regression)

## Try a decision from start to finish

1. **Overview.** Open [Quality regression](https://ai-investment-lab-felipe.vercel.app/?packet=quality-regression). Compare the requested expansion with the authored assessment. For a fresh assessment, choose **Live AI review → Request live review**. Expand **How this AI review was produced** to inspect model, time, tokens, estimated cost, checks and corrections.
2. **Evidence.** Try “Why shouldn’t we expand if overall quality improved?” Select **Ask the evidence**, open **What the AI used** and check the cited rows. Then try “How much revenue did this generate?” The case has no measured revenue outcome.
3. **Value scenario.** Change useful realization from **40% to 25%**. Modeled capacity value after recurring cost moves from **+$6,000 to −$750 per month**. The quality finding still applies. Cash savings remain unproven.
4. **Decision brief.** Make your own call or explicitly adopt the recommendation. Write a rationale, save the draft in your browser and export the JSON record to compare the original review with your revised assumptions.

The hosted demo shares a limited AI allowance across visitors. One question or review can start per minute. Submitted questions and selected case evidence go to OpenAI. Use public, non-personal questions only. If AI is busy or unavailable, continue with **Authored example**, local search, scenario editing and export.

## How the system works

The application uses TypeScript, React and Next.js. Visitors can ask a narrow question or request a review of the whole proposal.

- **Retrieval and grounded answers.** [Browser search](https://github.com/FelipeF2310/ai-investment-lab/blob/ae94a0f9771f5e0f6f100667728c5ef91453b91f/web/lib/domain/public-search.ts) combines embeddings with keyword ranking and falls back to keywords if the model cannot load. For an AI answer, [the server](https://github.com/FelipeF2310/ai-investment-lab/blob/ae94a0f9771f5e0f6f100667728c5ef91453b91f/web/lib/server/visitor-answer.ts) looks up the selected passages, includes related rows and checks citation IDs. A valid citation still needs a reader to verify that the passage supports the claim.
- **Review and human control.** The [live reviewer](https://github.com/FelipeF2310/ai-investment-lab/blob/ae94a0f9771f5e0f6f100667728c5ef91453b91f/web/lib/server/live-execution.ts) uses the complete original case. Code calculates the metrics, checks proposed actions against policy and allows at most one targeted correction. Editing a scenario leaves the original review intact. Evidence questions stay separate from the decision record.

## What we observed

| Check | Observed result |
| --- | --- |
| [Live review](https://github.com/FelipeF2310/ai-investment-lab/blob/ae94a0f9771f5e0f6f100667728c5ef91453b91f/tasks/THURSDAY_DELIVERY_2026_12_03.md#hosted-visitor-check-december-17-2026) | In one Quality regression run, GPT-6.2 Sol recommended revision. It took 18.2 seconds and 5,930 tokens, an estimated $0.023 at standard rates. No correction ran. |
| [Two evidence questions](https://github.com/FelipeF2310/ai-investment-lab/blob/ae94a0f9771f5e0f6f100667728c5ef91453b91f/tasks/THURSDAY_DELIVERY_2026_12_03.md#hosted-evidence-questions-december-17-2026) | One answer cited the quality comparison. The model reported insufficient evidence for revenue. |
| [Failure and recovery](https://github.com/FelipeF2310/ai-investment-lab/blob/ae94a0f9771f5e0f6f100667728c5ef91453b91f/tasks/THURSDAY_DELIVERY_2026_12_03.md#hosted-answer-recovery-december-17-2026) | A compressed usage record caused a 502 error before the model call. Requesting the original record fixed the failure while preserving protection against concurrent writes. |

These [development checks](https://github.com/FelipeF2310/ai-investment-lab/blob/ae94a0f9771f5e0f6f100667728c5ef91453b91f/tasks/THURSDAY_DELIVERY_2026_12_03.md#making-ai-decisions-inspectable-december-17-2026) used familiar synthetic cases. Broader model accuracy and human usability remain open questions.

## Explore the code

The live demo uses the **[portfolio branch](https://github.com/FelipeF2310/ai-investment-lab/tree/codex/evidence-portfolio)** in [draft PR #12](https://github.com/FelipeF2310/ai-investment-lab/pull/12). The default `main` branch contains the earlier authored-only application. To run the three cases locally with Node.js 24 and live calls disabled, use the following commands.

```bash
git clone --single-branch --branch codex/evidence-portfolio https://github.com/FelipeF2310/ai-investment-lab.git
cd ai-investment-lab
npm ci --prefix web
REVIEW_LIVE_ENABLED=false npm run dev --prefix web
```

Open [the local app](http://127.0.0.1:3000) and stop it with Ctrl+C. See the [full setup and browser search build](https://github.com/FelipeF2310/ai-investment-lab/tree/codex/evidence-portfolio#run-locally), [system design](https://github.com/FelipeF2310/ai-investment-lab/blob/ae94a0f9771f5e0f6f100667728c5ef91453b91f/docs/03_system_design.md#public-static-entry) and [automated checks](https://github.com/FelipeF2310/ai-investment-lab/actions/runs/50165064900).

Felipe Furtado built this independent portfolio project with AI-assisted research, documentation and development. It has no affiliation with or endorsement from Humana. [Product brief](docs/01_product_brief.md) · [Source notes](docs/08_sources.md)

<details>
<summary>Original main-branch application · setup, tests and implementation notes</summary>

The notes below describe the [December 1 foundation](https://github.com/FelipeF2310/ai-investment-lab/tree/0200effbc80f335684ccdc31a223e7c735e908d0) and its [original wireframe](design/wireframe.html). The roadmap here reflects that point in development.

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

Production and browser checks:

```bash
npm run typecheck --prefix web
npm run build --prefix web
npm run start --prefix web
# In web/, install the test browser once, then run the suite:
cd web
npx playwright install chromium
npm test
```

Browser tests start their own production server on `127.0.0.1:3105`; build first and keep that port free. The suite covers the regression review, source focus, economics, draft/export failure states, narrow layouts, unapproved/version-mismatched routes, schema boundaries and concurrent browser saves. `web/package-lock.json` pins the actual dependencies.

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
| `prompts/` and `AGENTS.md` | Implementation handoff and coding-assistant instructions |
| `tests/` and `scripts/` | Repeatable checks and local preview |
| `web/` | Next.js App Router application, typed core adapter, source drawer, local decision record and browser tests |
| `.github/` and `CONTRIBUTING.md` | CI configuration, pull-request template, and development workflow |

## Next build and extension points

B01–B03 are implemented for the authored regression path, with economics and local decision/export brought forward from B06/B07. The next slice is B04/B05: a real server-side reviewer, trusted live provenance, explicit errors and at most one checked correction. Other scenarios, model evaluation and user testing remain. No additional ideas were supplied beyond the placeholder; see feature intake.

Use the [Codex and GitHub workflow](docs/10_codex_and_github.md) to implement and review changes. Capture additional ideas through [feature intake](docs/11_feature_intake.md): identify the user decision, expected behavior, required evidence, and an acceptance case before expanding the interface. New workflows, evidence formats, review methods, and integrations should preserve the existing contracts or introduce an explicit version change.

This foundation was created with **AI-assisted research, documentation, and implementation**. The portfolio should make product choices and verification evidence visible, distinguish generated examples from observed results, and describe subsequent contributions accurately. It does not imply that every line was manually authored or that the proposed business benefits have been demonstrated.

</details>
