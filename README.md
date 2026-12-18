# AI Investment Lab

## [Try the live demo ↗](https://ai-investment-lab-felipe.vercel.app/)

**Would you expand an AI pilot if overall quality improved but complex cases got worse?** Investigate the evidence, test the economics and make the call. The three cases are synthetic. No account, API key or installation is required.

[Quality regression](https://ai-investment-lab-felipe.vercel.app/?packet=quality-regression) · [Supported pilot](https://ai-investment-lab-felipe.vercel.app/?packet=supported-pilot) · [Missing evidence](https://ai-investment-lab-felipe.vercel.app/?packet=missing-evidence)

1. Open **Quality regression → Evidence**. Compare the gain overall with the decline for complex cases.
2. Choose “Why shouldn’t we expand if overall quality improved?” Select **Ask the evidence** and inspect the two complex-case sources. Open **What the AI used** to distinguish search hits from related rows. Try “How much revenue did this generate?” to probe what the evidence can establish.
3. For a full assessment choose **Live AI review → Request live review** and expand **How this AI review was produced**. In **Value scenario**, change realization from 40% to 25%. See why +$6,000 becomes −$750 per month and which evidence limits still apply.
4. Write your own **Decision brief**, save it in your browser and export the record. Open **How we tested it** on Overview for the evidence and limitations.

The hosted demo shares one AI request per minute across visitors, with a lifetime cap. **Search this case** opens local search. **Explore live AI review** opens the controls. Neither shortcut sends a request. Local search, scenario editing, **How we tested it** and authored decisions work without a paid request.

[![The three labeled comparisons show complex quality falling from 92% to 80% while overall quality improves.](design/public-evidence.png)](https://ai-investment-lab-felipe.vercel.app/)

## Evaluate your own initiative

Choose **Use your own CSV** in the [local application](#run-locally). The adaptive journey is on this branch. The [hosted demo](https://ai-investment-lab-felipe.vercel.app/) still uses the original four-row template.

1. Choose a non-sensitive UTF-8 file. Each row can represent one case or a group total. Include a process column with two distinct values. Use either a categorical outcome or three counts for eligible, observed and successful cases. Commas, tabs and semicolons are supported. Keep the file under 32 MiB, 250,000 data rows, 100 columns and 5 million cells.
2. Check the suggested columns and sample values. Confirm which process is the baseline and which is the pilot. Assign every outcome to success, failure or unresolved. Blanks stay unresolved. Use one row per case or non-overlapping totals. A warning for repeated or blank IDs in a recognized identifier column helps you check potential double counting. All rows still count.
3. Select the primary grouping and adjust minimum success, maximum decline in percentage points and minimum coverage. You can also map a YYYY-MM-DD date and inclusive staff minutes or all four components. With no time columns the review checks quality and case mix only. Partial work remains unknown and limits expansion. Case mix must be comparable for expansion.
4. In **Evidence**, switch **Explore by** to another grouping or trend. Select **View rows** to inspect original values. **Chat** opens from the header on all four results screens and supports local questions about success, missing outcomes, dates and work. These calculations use supported question patterns. They cannot establish revenue or causality. Exploratory views leave the primary checks unchanged.
5. Open **Patterns to check** when it appears. Inspect the lines behind a subgroup reversal, a concentration of unresolved outcomes in the last seven days, a best-case limit or a change after matching the case mix. In **Chat**, try “Which group lost the most quality?” followed by “What about its coverage?” The local chat keeps up to six exchanges in this tab. Clear it at any time. The download excludes chat.
6. In **Value scenario**, choose staff time, conversion, error cost, retention, throughput or fraud loss. Enter your own assumptions and check the modeled monthly result against the evidence. Only the selected model enters the **Decision brief**. Changing the model or its inputs after writing a rationale requires an edit or explicit reaffirmation.

For a small example, save this as `routing.csv`. Compare manual with assisted routing, classify a correct route as success and try department as the primary group.

```csv
process,department,outcome,date,staff_minutes
manual,Orders,correct,2026-11-01,6
manual,Returns,correct,2026-11-01,10
assisted,Orders,correct,2026-11-02,5
assisted,Returns,incorrect,2026-11-02,13
assisted,Returns,,2026-11-03,8
```

The original template still runs with its illustrative checks and requires a comparable case mix and complete staff time. Choose **Customize groups and criteria** after selecting that file to use the adaptive path.

Define the requested decision and what counts as success. Inspect the original rows, test your assumptions and export your decision as JSON. The mapped export includes a file fingerprint, column names, selected labels and criteria, summaries, assumptions and written responses. The original template export includes the four original rows. Keep either download private. Check your downloads for `pilot-decision.json` before clearing or reloading. CSV work lives only in this tab. Use **Back to examples** or browser Back to return to the original example, then **Resume local review** to continue. **Clear my data** removes the tab copy. **Overview → Edit inputs** lets you correct the setup or replace the file. Confirming a changed input starts a new review and clears earlier assumptions, decisions, chat and any AI analysis. Cancel to keep your work. The exported JSON is a readable record and cannot be reopened as a draft.

The rules-based assessment, staff-time calculation and decision work without AI. You can complete all four stages without sharing your counts.

### From evidence to a follow-up review

- Open **Data readiness** in Evidence to check outcome coverage, comparability, missing work and signs that the grouping matters. In **Value scenario**, **What would change the decision?** shows the evidence targets and, when supported, the economic break-even point. A positive projection alone cannot clear a failed evidence check.
- For a mapped CSV, choose **Overview → Analysis recipe → Download recipe**. With the next CSV, open **Reuse an analysis recipe**. Check column changes and outcome labels before applying, then confirm the mapping and assess case mix again. The JSON includes field names, selected labels, initiative text, targets and active assumptions. It excludes original rows, observed results, decisions and chat.
- For a complete CSV scenario, open **Track outcomes → Start tracking this scenario**. Record a monthly benefit, cost and source. Compare reported net with the fixed estimate. Download `pilot-outcomes.json` to keep the tracker. To return without uploading the CSV again, select **Use your own CSV → Track outcomes → Open outcome tracker**. Changed assumptions leave earlier projections intact.
- From a completed **Decision brief** choose **Preview executive report → Print or save PDF**. For an example, save the decision first. Select **Save as PDF** in your browser and turn off browser headers and footers. Check the decision, evidence identifiers, limitations, assumptions and any matching reported months. The PDF, recipe and tracker may contain private information. Keep them local.

### Optional column advice and follow-ups

In an enabled visitor build, request column advice from the first 24 headers, their types and counts. Check the exact preview first. No sample values are included. **Use suggested columns** fills the proposed roles. Check them and separately confirm the outcome definitions before proceeding.

In examples, template reviews and mapped reviews, use **Chat** from Overview, Evidence, Value scenario or Decision brief. Close the panel to switch views and reopen it to pick up the conversation. Each study has its own thread. **Ask** runs a local calculation in the ordinary build. An enabled visitor build offers **Ask locally** and **Review for AI**. The latter previews the question, numeric criteria, case mix and up to 14 selected comparisons. You can include the last exchange or earlier AI analysis, the proposal and success definition, labels and dates, or staff minutes. Prior answers can contain names and dates. Choose **Send follow-up to AI** after reviewing the preview. Each send requires fresh consent and uses the shared visitor allowance for OpenAI counting and generation. Avoid sensitive data, including in questions and column names. Use **Inspect** in the response to see the cited comparisons and their source rows. For questions about the original example documents, use **Ask the evidence** in Evidence. A correct source ID cannot prove the interpretation. The ordinary local build lets you inspect the preview with sending disabled.

### Optional AI analysis of your counts

In a visitor build, open **Evidence → Optional AI analysis**. Mapped reviews use numbered aliases in place of group labels and also share your three numeric targets. The ordinary local build offers a preview only. Review the groups, check the consent box and select **Send for AI analysis**. Skip this step if small groups could identify people or if the data is sensitive. The server sends eligible, observed and successful counts by group, the case-mix answer and derived quality checks to OpenAI for token counting and analysis. The original file, staff time, written inputs, scenario and decision stay in your tab. Cancelling cannot recall submitted data.

Read the comparison and suggested next check, then open **Inspect cited CSV rows** to verify the claims. This counts-only request excludes the definition of success and business context. It cannot approve the proposal or change the assessment. A completed analysis appears separately in the exported JSON. Retrying requires fresh consent and uses the same shared visitor allowance. [How the server checks requests and results](docs/03_system_design.md#optional-visitor-reviewer).

The [hosted CSV check](tasks/THURSDAY_DELIVERY_2026_12_03.md#hosted-pilot-analysis) used a separate synthetic triage pilot. The model flagged a 16-point drop in complex-case quality despite a 0.2-point overall increase. All four rows were inspected. This single example does not establish general accuracy.

Local and static builds offer **Evidence → Preview AI inputs** to inspect the counts and case-mix answer without sending them.

## What the AI does

- **Search in the browser.** A small [embedding model](https://huggingface.co/minishlab/potion-base-8M) and keyword ranking find original passages in the selected case. Try “budget expenses” and inspect the operating cost. If the model cannot load, the app labels keyword-only mode.
- **Ask the evidence.** Search stays local until you explicitly send a question for an AI answer. The server resolves the retrieved source IDs to the original passages, includes related measurement or cost rows and checks citations against that selection. Open **What the AI used** to inspect the context. Missing evidence can lead to no answer. A valid link alone cannot prove support. See [two hosted examples](tasks/THURSDAY_DELIVERY_2026_12_03.md#hosted-evidence-questions-december-17-2026) covering a sourced comparison and an unanswered revenue question.
- **Assess the proposal.** The demo opens with an authored example. On request, GPT-6.2 Sol reviews the original synthetic case. Inspect its citations and check whether they support the conclusions. The [hosted review check](tasks/THURSDAY_DELIVERY_2026_12_03.md#hosted-visitor-check-december-17-2026) covers one case. The [separate document evaluation](docs/06_demo_and_interview.md#inspect-the-underlying-documents) found a timeout and ambiguous citation roles.
- **Keep the decision with the reviewer.** Code checks calculations, missing evidence and permitted actions. Your draft stays in this browser. An exported record distinguishes your decision from the assessment and preserves the inputs you reviewed.

Felipe Furtado built this independent portfolio project around administrative member-service case summaries. The built-in examples use synthetic data. The project has no affiliation with or endorsement from Humana. See the [product brief](docs/01_product_brief.md), [system design](docs/03_system_design.md#public-static-entry) and [sources](docs/08_sources.md).

## Project and cases

The [visitor release branch](https://github.com/FelipeF2310/ai-investment-lab/tree/codex/visitor-journey-audit) in [draft PR #15](https://github.com/FelipeF2310/ai-investment-lab/pull/15) includes the [navigation, consent and recovery fixes](tasks/THURSDAY_DELIVERY_2026_12_03.md#hosted-visitor-journey-audit). It builds on [optional pilot analysis in #14](https://github.com/FelipeF2310/ai-investment-lab/pull/14) and [CSV review in #13](https://github.com/FelipeF2310/ai-investment-lab/pull/13). The [portfolio in #12](https://github.com/FelipeF2310/ai-investment-lab/pull/12) builds on [visitor reviews in #11](https://github.com/FelipeF2310/ai-investment-lab/pull/11) and the [static demo in #10](https://github.com/FelipeF2310/ai-investment-lab/pull/10). The [local document preview](#thursday-document-work-local-development) requires a separate development index.

The React application follows **Overview → Evidence → Value scenario → Decision brief** across three public synthetic examples. It preserves source inspection, scenario work, explicit recommendation adoption and case-bound drafts/exports. The [original wireframe](design/wireframe.html) remains a historical reference. Authored examples are labeled and make no model requests.

| Example | What the reviewer discovers |
| --- | --- |
| Quality regression | Overall quality improves from 95.6% to 96.2%, while complex-case quality falls from 92% to 80%. |
| Supported pilot | Complete synthetic evidence satisfies the declared demonstration criteria for a scoped next step. |
| Missing evidence | Forty eligible outcomes remain unresolved, and incomplete human-work records prevent a complete productivity claim. |

In the separate economic scenario, changing useful capacity realization from 40% to 25% moves modeled value less recurring cost from **$6,000 to −$750 per month**. These are calculations under supplied assumptions, not measured savings.

## GitHub repository

Source: [FelipeF2310/ai-investment-lab](https://github.com/FelipeF2310/ai-investment-lab) (public). The default branch is `main`. [GitHub Actions](https://github.com/FelipeF2310/ai-investment-lab/actions) runs foundation checks and the web build/browser suite on pushes and pull requests. Repository creation does not deploy the app.

## Run locally

For the deployed application source, check out [`afdea8e`](https://github.com/FelipeF2310/ai-investment-lab/commit/afdea8e3abf74c10e99e722916827d8320ffc49d) or the visitor release branch above. Use **Node 22+** (Node 24 recommended) and **Python 3.12** for the extraction checks. From the repository root:

```bash
python3 -m venv .artifacts/corpus-venv
.artifacts/corpus-venv/bin/pip install -r scripts/corpus/requirements.txt
export CORPUS_PYTHON="$PWD/.artifacts/corpus-venv/bin/python"
npm test
npm run check
npm ci --prefix web
REVIEW_LIVE_ENABLED=false npm run dev --prefix web
```

Open `http://127.0.0.1:3000` for the React application. Use **Example case** to review quality-regression, supported-pilot or missing-evidence in explicit authored-example mode. Stop with Ctrl+C. No model key is needed.

### Run the free static version locally

Use the visitor release branch above. After `npm ci --prefix web`, run these commands from the root. The build downloads pinned public model files and prepares an 8 MB browser asset. No provider account or private document bundle is needed.

```bash
REVIEW_LIVE_ENABLED=false npm run build:demo
python3 -m http.server 3220 --bind 127.0.0.1 --directory web/showcase/out
```

Open `http://127.0.0.1:3220`. After installing Chromium as described below, run `npm run check:demo` from a second terminal. This exercises the real search model and the full decision flow. Stop the preview with Ctrl+C. The ordinary local app’s `/demo` route tests keyword fallback without this static asset.

To prepare a release, `node scripts/stage-public-demo.mjs` copies only expected static files and hosting headers into a fresh temporary folder. Inspect that folder before publication. Never upload the repository, development server, private fixtures or local captures. Hosting does not follow branch pushes.

### Optional live reviews on the public site

The [public demo](https://ai-investment-lab-felipe.vercel.app/) offers live review of the original evidence and assumptions in all three cases. Open **How this AI review was produced** for the model, usage, estimated token cost, checks and correction count. Scenario edits and your decision stay local. Adopt a recommendation explicitly if you want to use it. Export the record to keep the exact review and your own scenario together.

**Ask the evidence** is separate. This sends your submitted question and synthetic case evidence to OpenAI. Use only public, non-personal questions. Answers stay outside the assessment and decision record.

The owner funds one shared allowance for case reviews, evidence questions and optional CSV analyses. Visitors share one AI request per minute across the site. If AI is unavailable, continue with the **Authored example** or the local CSV checks. Browser search remains available, with keyword fallback and a download retry.

After installing the locked dependencies and Chromium, use these commands from the repository root. These checks use controlled responses. No key or visitor allowance is needed.

```bash
npm run build:visitor
npm run check:visitor
node scripts/stage-public-demo.mjs --visitor
```

The final command prepares an isolated folder without deploying it. The static and visitor builds share an output directory. Rebuild with `npm run build:demo` before staging a static release. The [visitor execution boundary](docs/03_system_design.md#optional-visitor-reviewer) describes server settings, limits and stop conditions. The existing evaluation campaign and its keys do not enable public spending.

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

The harness runs the existing checks, records their actual outcomes, and writes a revision-bound summary and logs under `.artifacts/verification/`. `--scope core` runs the dependency-free domain tests, the pinned Python extraction checks and fixture checks; `--scope web` runs type checking, production build and the web suite. A passing scope is evidence for that scope only. Missing dependencies or a browser block are reported explicitly.

Playwright starts and stops its own production server on `127.0.0.1:3105`; keep that port free. The suite exercises exact evidence, source focus, economics, draft/export failure states, narrow layouts, approved routes, schema boundaries and concurrent saves. See the [verification map](docs/13_verification_map.md) for coverage and limits.

For an interactive production preview, use a separate terminal session:

```bash
npm run build --prefix web
npm run start --prefix web
```

Open `http://127.0.0.1:3000` and stop the server with Ctrl+C. This preview is separate from the automated test server.

The original three-example wireframe remains available with `npm run preview` from the root at `http://127.0.0.1:4173`. It needs no installation. The Next.js app serves the same three approved cases. Direct links use `/?packet=supported-pilot` or `/?packet=missing-evidence`; unknown IDs/versions are unavailable. Case switching preserves each form in memory; use Save local draft for browser persistence and explicit restore after reload.

For the guided build sequence, start with [START_HERE.md](START_HERE.md).

## Current capabilities

The application at `/` now connects **Overview → Evidence → Value scenario → Decision brief** across all three public authored cases. The readable brief updates from your fields; save and JSON export retain the existing content binding and history. `/review` retains the earlier working interface and `/design/decision-brief` and `/design/evidence-workspace` retain the historical Phase A alternatives. Current integrated design feedback is pending. [B11A](tasks/B11A_design_directions.md) records the isolated preview commands, comparison and paused B09 resume point.

- Three canonical evidence packets and authored reviews with exact source-span references.
- Packet and review schemas, cross-record validation, and explicit missing-data states.
- Reusable quality, coverage, human-work, and scenario-economics calculations.
- Versioned demonstration gates and checks for recommendations that conflict with them.
- An interactive evidence view, source drawer, scenario inputs, and local decision drafts with JSON export.
- Server-side review adapter with exact campaign input counting, strict validation and at most one targeted correction.
- Eighteen development cases, twelve candidate acceptance cases, separate evaluator expectations, and result-capture templates.

Authored mode makes no model call. The explicit campaign runner has captured one genuine Sol smoke and 16 valid development reviews; browser live mode remains disabled. The application does not connect to enterprise systems or execute an investment decision. The [verification record](docs/09_verification.md) separates software checks, actual captures and limited developer claim inspection from unfinished formal scoring and human usability evaluation.

The [design reference](DESIGN.md) links semantic tokens and reusable controls to the existing experience specification. Draft saves preserve prior records and reject cross-tab overwrite conflicts; storage failures retain work and permit export.

## Optional live review

Authored mode remains the default and needs no credentials. For the currently authorized campaign, keep `REVIEW_LIVE_ENABLED=false` and configure only the ignored **root `.env.local`** as described below. The explicit campaign command owns cumulative accounting. Interactive browser live execution is implemented for a separately scoped future integration; do not enable it to bypass this campaign's ledger.

The single adapter uses the [OpenAI Responses API](https://developers.openai.com/api/reference/resources/responses/methods/create) with structured output and `store: false`. Each request allows at most two calls (one initial and one targeted correction), a shared 30-second server deadline and 4,000 output tokens per call, with no automatic network retries. These limits are not a dollar budget; cancellation/timeout may still incur provider charges. The current authorized campaign must use the offline ledger command below; leave browser live execution disabled so requests cannot bypass its cumulative accounting. No provider evidence is claimed without a retained actual run.

The page supplies expected packet/policy/prompt/configuration bindings. If they change, reload before requesting another review. Scenario edits remain a separate user sensitivity analysis; the model reviews the approved packet's original assumptions. Failed or pending live requests cannot create a human decision record. Switching mode or retrying preserves form fields but invalidates prepared exports. Live drafts restore only against the same currently accepted run; reloading does not trust historical local model output as a current review. Existing authored drafts remain compatible.

The browser verification server explicitly disables live-provider execution. Browser response controls and injected providers exercise software behavior without spending credentials. The local endpoint has same-origin checks and no enterprise authentication or durable server run store. The public visitor build uses a separate function with a private spending journal.

## Architecture and evaluation

The design separates interpretation from checkable operations. AI will inspect claims and evidence; deterministic code calculates values and applies fixed demonstration rules; the reviewer chooses the action. The approved packet and policy already load on the server. The opt-in live adapter keeps credentials and run provenance on that boundary.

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

B01–B03 and B08 provide three authored journeys with evidence, assumptions and decision records. B04/B05 adds the server/provider boundary, live selection, trusted run provenance, failure recovery and at most one checked correction. Deterministic tests use controlled responses. The [B04/B05 task brief](tasks/B04-B05_live_review.md) now also records an actual Sol smoke with cited-claim inspection. [B08](tasks/B08_three_case_demo.md) records three-case software acceptance. The [Sol/CLI task](tasks/B09_sol_cli_continuation.md) records exact input counting, exercised native continuation and 16 genuine development captures at frozen `7c50ae8`, plus two invalid inputs rejected locally. Formal scoring and human walkthroughs remain open. The Thursday slice implements retrieval and records six development pairs; the reserved assessment is incomplete after its first failed trial. Deployment remains outside the assignment. The selected-model campaign has explicit cumulative $10/200-total-request authorization, including free counts.

## Develop with agents

Use the [Codex setup](docs/10_codex_and_github.md) and [agent development workflow](docs/12_agent_development.md). One lead owns a selected task and its integration. Delegate bounded investigation or review when it helps; parallel edits need explicit file ownership and compatible interfaces. Agents return changes and observable verification evidence, with unresolved work identified.

Codex provides the agent execution environment. This repository provides task context, checks, browser journeys and retained verification artifacts. Development delegation is separate from the product's planned single-reviewer workflow.

Use [tasks/TEMPLATE.md](tasks/TEMPLATE.md) for new work and [prompts/BUILD_HANDOFF.md](prompts/BUILD_HANDOFF.md) to continue a selected task. Capture additional ideas through [feature intake](docs/11_feature_intake.md): identify the user decision, expected behavior, required evidence, and an acceptance case before expanding the interface. New workflows, evidence formats, review methods, and integrations should preserve the existing contracts or introduce an explicit version change.

This foundation was created with **AI-assisted research, documentation, and implementation**. The portfolio should make product choices and verification evidence visible, distinguish generated examples from observed results, and describe subsequent contributions accurately. It does not imply that every line was manually authored or that the proposed business benefits have been demonstrated.


## B09 preparation: local assets and controlled mechanics

Completed preparation is recorded in [tasks/B09_preparation.md](tasks/B09_preparation.md). The subsequent [Sol execution and CLI continuation](tasks/B09_sol_cli_continuation.md) completed its actual smoke and development captures. B09 remains **open for formal scoring and human walkthroughs**. Historical Sol checkpoint: 17 counts plus 17 generations, $0.832152 retained reservations and $0.375252 usage-derived estimate (not invoice-confirmed charges). Current cumulative totals appear below. Do not replay the already-claimed smoke/development groups; use their preserved results for scoring.

With the existing locked web dependencies installed, run from the repository root:

```bash
npm run prepare:evaluation
npm run verify -- --scope full
```

The first command runs only controlled mechanics for the three approved public demonstrations, using the existing execution/checking engine. It launches no browser/server, uses no real provider or inherited credentials, and writes versioned captures under ignored `evaluation/runs/`. Captures keep attempts and identities; semantic judgments, real usage and cost remain unmeasured. See the [scoring sheet and walkthrough instructions](evaluation/preparation/README.md). Acceptance cases and evaluator labels are not inputs to this runner.

The document bundle is separately staged at `fixtures/document-corpus/v0.1/`, outside public application paths and **Git-ignored because this repository is public**. It is not included in clones or PRs. Supply the extracted bundle locally on another machine. Its exact `corpus/manifest.json` source-file list is separate from evaluator/developer metadata; do not recursively ingest the directory. Query-time retrieval and document generation are now implemented separately; see the Thursday document work below.

For this workstation's isolated verifier environment, from the repository root:

```bash
.artifacts/b09-assets/venv/bin/python fixtures/document-corpus/v0.1/tools/verify_documents.py --repo . --bundle fixtures/document-corpus/v0.1
```

The supplied verifier rewrites its generated `developer/verification.json`; preserve the original if release-manifest byte identity is needed. Our import procedure retains current verification evidence separately under `.artifacts/b09-assets/` and restores the release record. These local environments and assets are not installed by `npm ci` or the software harness. On another machine, create an isolated Python environment using the bundle's pinned `tools/requirements.txt`.

## Genuine capture and native extraction

The actual-provider command is separate from controlled preparation. Run from the repository root:

```bash
cp .env.example .env.local
# Edit .env.local locally: set REVIEW_MODEL_API_KEY. Never paste the key into chat.
# Leave REVIEW_LIVE_ENABLED=false; campaign execution uses its own frozen configuration.
npm run evaluate:live -- preflight
# Only after preflight and software/budget verification succeed:
npm run evaluate:live -- smoke
# Inspect the actual smoke's consequential citations and record its bound inspection first:
npm run evaluate:live -- development
```

`evaluation/campaign.v1.json` records the existing cumulative $10/200-total-request allowance for `gpt-6.2-sol`, medium reasoning/default tier. Every generation requires a freshly persisted exact input count; counting requests consume the same request ceiling. `preflight` stays offline. `npm run evaluate:live -- status` writes an offline diagnostic, while the optional `readiness-count` command explicitly transmits the synthetic input and records one count request without generating. The [live instructions](evaluation/preparation/live-execution.md) describe cost reservations, citation inspection and recovery. Never delete the ledger, retry uncertain dispatches or reset allowance. Credentials remain local; estimates are not invoices.

An expired, settled failed **free count** can be explicitly abandoned after diagnosis:

```sh
# Read-only plan; no credentials, lock or provider request:
npm run evaluate:live -- reconcile-count call-065
# After reviewing that plan, append its accounting disposition under the campaign lock:
npm run evaluate:live -- reconcile-count call-065 --apply
```

This preserves the unknown provider outcome, failed observation, request slot and all monetary reservations. It permanently prevents the old trial from continuing; future trials require fresh successful counts and all existing gates. It cannot reconcile unknown generation usage or replay claimed batches. The command's summary distinguishes historical unknown counts from unresolved accounting blockers.

The [CLI workflow](docs/12_agent_development.md#bounded-cli-milestone) prepares project-scoped Stop/Interrupt hooks and session-bound completion JSON/Markdown under `.artifacts/milestones/sol-cli-continuation/`. Use `npm run milestone -- status --session "$CODEX_THREAD_ID"` after initialization. Native activation requires the user's `/hooks` trust and an observed supervised CLI exercise. Controlled tests do not establish activation. The separate GPT-6 Pro cross-session connection remains unconfigured.

Actual extraction uses the separately supplied local bundle and pinned native PDF parser:

```bash
python3 -m venv .artifacts/corpus-venv
.artifacts/corpus-venv/bin/pip install -r scripts/corpus/requirements.txt
CORPUS_PYTHON=.artifacts/corpus-venv/bin/python npm test
.artifacts/corpus-venv/bin/python scripts/corpus/extract.py
```

The workstation's existing `.artifacts/b09-assets/venv/bin/python` may be reused. The extractor writes a new ignored directory under `fixtures/document-corpus/extracted/`: `index.json` contains actual page/row passages and typed facts; `reconciliation.json` is offline developer evidence, never retrieval/model input. Empty numeric work cells remain unknown. Failed/textless PDF extraction is explicit; OCR, query-time retrieval and document-mode generation are not implemented by this command. CI tests generate small synthetic parser fixtures and do not publish or require the local bundle.


For the isolated connected-design review:

```sh
cd /Users/felipefurtado/Projects/ai-investment-lab-connected
npm ci --prefix web
npm run build --prefix web
REVIEW_LIVE_ENABLED=false npm run start --prefix web -- --port 3212
# Stop the foreground preview with Ctrl-C.
```

Open `http://127.0.0.1:3212/`. The case selector preserves each case’s in-tab work; save before closing. These commands make no application-provider requests. Do not run a build concurrently with a preview using the same worktree. Felipe approved and closed this design on December 2. Continue [Thursday delivery](tasks/THURSDAY_DELIVERY_2026_12_03.md) while preserving B09's exact historical bookmark, campaign and open scoring/walkthrough requirements. The additive [supervisor commands](docs/12_agent_development.md#thursday-supervisor) do not reset the completed Sol milestone.

### Thursday document work (local development)

The current draft work is tracked in [Thursday delivery](tasks/THURSDAY_DELIVERY_2026_12_03.md), stacked on the accepted connected design. Keep ordinary application runs at `REVIEW_LIVE_ENABLED=false`.

```sh
# Read-only accounting/credential-presence check; zero provider requests:
node scripts/evaluate-documents.mjs preflight
# Full software checks before any actual document execution:
CORPUS_PYTHON=/path/to/prepared/venv/bin/python npm run verify -- --scope full
```

The document commands `smoke`, `development`, `ablation` and `assessment` are explicit paid entry points using the existing canonical campaign. They require the integration owner's frozen ignored plan, current full verification and the applicable actual-output inspection gates. Do not use them to replay completed groups. Local credentials remain in the original checkout's ignored `.env.local`; they are never copied into captures or chat.

The follow-up repair uses `node scripts/evaluate-documents.mjs targeted-smoke`, followed only after cited-claim inspection by `node scripts/evaluate-documents.mjs targeted-development`. These are also paid entry points. The ignored `targeted-execution.json` pins historical input captures, current verification and the original study hash. Each of two maximum repair cycles has one smoke and up to two regression reviews; immutable claims prevent replay, and every count/correction remains in the original campaign. Reused assessment inputs are explicitly development regressions. A ready result establishes mechanics, not semantic agreement or human approval.

On the prepared workstation, start the private local preview from the repository root with Node 24 and the locked dependencies installed.

```sh
REVIEW_LIVE_ENABLED=false npm --prefix web run build
REVIEW_LIVE_ENABLED=false AIL_LOCAL_DOCUMENT_SEARCH=true AIL_LOCAL_DOCUMENT_RECORDINGS=true npm --prefix web run start -- --port 3213
```

Open http://127.0.0.1:3213/ and choose **Evidence → Search case documents**. Try `correction minutes` or `cost`, then open a PDF page or CSV row to inspect it. Stop with Control-C. Search requires the pinned development extraction in this worktree. It is off by default and accepts only the selected public case and current evidence identity. A search cannot run the model, change the authored assessment or update a saved decision. A keyword match alone does not verify a claim.

The supplemental recorded-document panel makes no model requests. By default its route has no available recording. A local integration owner can select verified private captures in the fixed ignored recording manifest and launch a loopback preview with `AIL_LOCAL_DOCUMENT_RECORDINGS=true`; this is a recorded fallback, not a new live review. Do not publish that manifest, private sources or captures. The usual human decision/export path stays separate.


### Current document checkpoint · December 17

Search uses the current local index across all three cases. Quality regression and Supported pilot also have separately selected historical outputs on the prepared workstation. The earlier Missing evidence recording was excluded because the case changed. Shared citation roles are labeled together in the viewer and preserved in the export.

The two known v2 development inputs yielded one timeout and one answer. The remaining offline review ran once on 84c4ced with a specific 90-second exception. The response arrived in 27.620 seconds. All five prewritten factual checks matched, with ambiguity about the direction of three references across two findings. This is limited development evidence. The 16 earlier B09 development captures received independent developer review. Human adjudication, structured walkthroughs and the paired assessment remain incomplete.

The canonical campaign has consumed 82/200 requests with $1.972256 reserved and a $0.984778 known estimate. Both prior generation timeouts remain fully reserved. The single-use exception is consumed. Do not replay it. See the [current task](tasks/THURSDAY_DELIVERY_2026_12_03.md) and [demo walkthrough](docs/06_demo_and_interview.md).

### Historical Thursday checkpoints

Review [draft PR #9](https://github.com/FelipeF2310/ai-investment-lab/pull/9), branch `codex/thursday-delivery`, stacked on the approved connected design. The action/reference implementation and targeted-generation checkpoint is `5459d9b99476dee18d2b46f3e3497f8cc6927fe1`: full Node 24 verification passed **98 root tests and 194 web/browser tests**, fixtures, TypeScript and production build. Subsequent checkpoints follow below. The original document study remains attributed to `d4c6d4de4550de2929ab1d2c9410e8971378bbe0` and its separate historical checks; its captures are unchanged.

Actual document execution: one inspected retrieved-document smoke, **12 development outputs (six full/retrieved pairs)** and one passage-removal observation. Separate agent review identified two material cost-evidence omissions in retrieved contexts and four finding-level citation-locality gaps. The removal run appropriately lost support for removed evidence. These are small synthetic observations, not reliability or user-effectiveness measurements.

The reserved assessment stopped at **0 ready / 4 planned outputs: one failed, three unattempted**. Three invalid references caused a correction attempt whose input-count request timed out. The rejected draft also used an action code inconsistent with its rationale. No correction generation or subsequent assessment was dispatched. Preserve the failure; do not replay claimed groups.

After the December 3 count recovery, canonical accounting is **66/200 requests (34 counts, 32 generations)**, **$1.568954 retained reservations**, **$0.804624 usage-derived estimate**, not invoice-confirmed. Failed `call-065` was explicitly abandoned with its unknown outcome retained; a new count-only probe (`call-066`) returned **4,514 input tokens** within the 20,000-token ceiling. No answer was generated or batch replayed. All 253 original campaign files retained their hashes; the only additions were the reconciliation receipt and the new count's reservation/observation. There are no unresolved accounting blockers at this checkpoint. Historical model results remain unchanged, including the incomplete reserved assessment. B09 remains open for structured human walkthroughs/adjudication; design approval and Felipe's positive application feedback are recorded separately.

The separately versioned follow-up at `5459d9b` completed **one smoke and two targeted regressions**, all ready without correction. Separate developer inspection covered all **18 consequential targets** and found no consequential action/reference defect in those outputs. The formerly failed context now uses `test_more` for bounded candidate continuation with exact references; the other regression no longer makes its previous locally unsupported work/scenario equivalence. These are reused development inputs, not fresh assessment or evidence of general reliability.

At the targeted-repair checkpoint, cumulative accounting was **72/200 requests (37 counts, 35 generations)**, **$1.721740 retained reservations**, **$0.891860 usage estimate**, not invoice-confirmed. This follow-up consumed six requests and an estimated $0.087236. All 256 files present before the repair remain unchanged. The historical reserved assessment is still 0/4 ready, and its failed output is not replaced by the new regression. Current evidence is indexed in `.artifacts/thursday/action-reference/outcome.json`; the task records actual advancement from recovery through repair, verification, smoke, inspection, regression and delivery.

On this workstation, the current loopback preview is `http://127.0.0.1:3213/`. Start it from the Thursday worktree after verification (keep the build and running preview serialized):

```sh
cd /Users/felipefurtado/Projects/ai-investment-lab-thursday
REVIEW_LIVE_ENABLED=false AIL_LOCAL_DOCUMENT_SEARCH=true AIL_LOCAL_DOCUMENT_RECORDINGS=true npm run start --prefix web -- --hostname 127.0.0.1 --port 3213
# Stop the foreground process with Ctrl-C.
```

The integration owner's optional local recording preview adds `AIL_LOCAL_DOCUMENT_RECORDINGS=true`. It uses the fixed ignored recording manifest, makes zero provider requests and can display private local sources; do not publish that panel or its captures. Public authored journeys remain available without those assets.

Native canary continuation, sticky interruption and recovery were observed for the earlier engine. The subsequent typed-checkpoint extension requires explicit reconciliation and fresh affected activation evidence. The existing home-directory coordinator does not load project hooks. Do not claim unattended delivery until the actual worktree-hosted session is observed. The separate GPT-6 Pro connection remains unconfigured.

The additive fresh-assessment follow-up uses one fixed local allocation, separate from the original failed study and the completed targeted regressions. Its coordinator-only commands are `node scripts/evaluate-documents.mjs assessment-followup-smoke` and `node scripts/evaluate-documents.mjs assessment-followup`. They require the ignored, frozen `.artifacts/thursday/assessment-followup/execution.json`, reconciled private sources, a pinned rubric, current full verification and (before assessment) the inspected current smoke. They do not run from a public checkout without those local prerequisites. One new smoke and exactly two full/retrieved assessment pairs are permitted; prior attempted packs and claimed-group replay are rejected. Current results remain in the Thursday task until actual execution and source inspection are recorded.

The subsequent assessment runner is verified at `2f0f793`: **98 core and 203 web/browser tests**, fixtures, TypeScript and build passed locally and on GitHub. After an inspected one-review smoke, its four-review assessment stopped at **1 ready, 1 generation timeout, 2 unattempted**, with **zero complete comparison pairs**. The one returned output's six targets and three predefined critical issues passed separate developer inspection; the timed-out review has no output to score. Prompt/retrieval behavior was unchanged and historical results remain intact. Source authoring/reconciliation exposure means this is not a blinded or sealed benchmark.

Current canonical accounting is **78/200 total requests**, **$1.872702 retained reservations**, and **$0.953536 known usage estimate**, not invoice-confirmed. New generation `call-078` timed out without usable output or usage; its full **$0.049736 reservation** remains. Further paid execution is blocked pending authoritative reconciliation. This is distinct from the completed count-065 recovery. Both follow-up stage claims are consumed: do not rerun the commands to recover the failure, reset the allocation or extend the 30-second deadline. Evidence: `.artifacts/thursday/assessment-followup/outcome.json`. Human walkthrough and current-root native activation remain open.

The RAG software follow-up at `7257423` fixes both known development cost-page omissions without increasing the eight-passage budget. Retrieval first covers positively matching source documents, then fills spare slots by score; versioned context identity preserves historical recordings. All six development selections retain five sources, and the full harness passed **98 core and 211 web/browser tests**, fixtures, TypeScript and build. Eight new controlled regressions and an independent historical-recording check passed. This is deterministic retrieval evidence, not new model-quality evidence. Zero provider calls were made; all 319 campaign files are unchanged. The local browser recording is configured for Quality regression only; Supported pilot and Missing evidence explicitly report no recording while their authored journeys remain available. The next live evaluation remains blocked by the accounting and consumed-stage conditions above; old results do not validate the new retrieval version.

Felipe then explicitly authorized two new development accuracy checks. A narrow continuation preserves the original unknown usage/reservation and scopes execution to two fresh trials, at most eight additional requests/four generations/$0.32 in reservations. Candidate `af7d4f3` passed **98 core and 224 web/browser tests** plus independent review. `retrieval-smoke` and `retrieval-development` use the fixed ignored `.artifacts/rag-live-followup/execution.json`, retaining old plans and reselecting from the pinned development index. They are paid, claim-bound commands, not replay/recovery commands.

The first actual v2 review timed out at the existing 30-second limit after its successful 4,876-token input count. It returned no answer or usage; the second review did not run. Accuracy remains unscored. Current accounting is **80/200 requests, $1.922454 reserved, $0.953536 known estimate**, with **$0.099488** of unknown-generation reservations retained. A new uncertainty blocks even the scoped continuation; no automatic retry or deadline increase occurs. All 319 pre-existing files are unchanged, with twelve additive campaign records. The next actual evaluation needs an explicit deadline/allocation decision. See the Thursday task and `.artifacts/rag-live-followup/outcome.json` for the preserved result.
