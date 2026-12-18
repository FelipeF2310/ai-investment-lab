# AI Investment Lab

**Would you roll out an AI pilot if overall quality rose from 95.6% to 96.2%, while quality on complex cases fell from 92% to 80%?**

AI Investment Lab helps product, operations and finance teams decide where to invest in AI. Trace a result to its source, test what the pilot is worth under different assumptions, and write a decision brief someone else can review.

**[Try the live demo](https://ai-investment-lab-felipe.vercel.app/)** · [Run the refreshed workspace locally](#run-locally) · [Try a sample CSV](#bring-your-own-data)

![The refreshed local workspace shows the proposal to expand AI-assisted summaries alongside an assessment recommending revisions before expansion.](design/review-overview.png)

## Explore a pilot

The live demo opens directly in your browser with three synthetic cases. Pick a question to investigate.

| Case | What would you look for? |
| --- | --- |
| [Quality regression](https://ai-investment-lab-felipe.vercel.app/?packet=quality-regression) | Which cases got worse as the average improved? |
| [Supported pilot](https://ai-investment-lab-felipe.vercel.app/?packet=supported-pilot) | How far does the evidence support expanding the pilot? |
| [Missing evidence](https://ai-investment-lab-felipe.vercel.app/?packet=missing-evidence) | With 40 outcomes still open, what would you want to measure next? |

Start with **Quality regression** and follow the decision through four views.

1. **Overview** — Compare the team’s request with the initial assessment.
2. **Evidence** — Inspect the complex cases. Try asking “Why shouldn’t we expand if overall quality improved?” in **Ask the evidence**, then open the cited passages.
3. **Value scenario** — Change useful realization from 40% to 25%. Modeled capacity value after monthly costs moves from **+$6,000 to −$750**. How much of the time saved could the team put to use?
4. **Decision brief** — Choose your next step, explain your reasoning and record what would change your mind. Save the example draft in your browser, then export the decision as JSON.

<details>
<summary>See the subgroup comparisons in the refreshed workspace</summary>

![Complex-case quality fell 12 percentage points, routine quality rose 2 points and overall quality rose 0.6 points. All 1,000 pilot outcomes were observed.](design/review-evidence.png)

</details>

## Bring your own data

The hosted demo includes a four-row CSV template. The [local workspace](#run-locally) also accepts individual records and group totals with your own column names, success criteria and thresholds.

Try the [five-row routing CSV](docs/examples/routing.csv). Download the raw file, choose **Use your own CSV** and select it.

1. Name the initiative “Ticket routing” and ask whether to expand assisted routing. Define success as a correctly routed ticket. Check that `manual` is the baseline, `assisted` is the pilot and `department` is the primary group. Confirm the mapping and select **Review my evidence**.
2. Open **Evidence**. One of the two observed pilot routes was correct. The blank outcome stays unresolved. Select **View rows** to see how quality and coverage use different totals.
3. In **Chat**, ask “Which group lost the most quality?” Select **Inspect Returns evidence** to check the answer against the original rows. The conversation stays with the review as you switch views.

You can reuse an analysis recipe for the next reporting period, compare reported outcomes with your forecast, and print an executive report or save it as a PDF. [Explore the CSV walkthrough](docs/06_demo_and_interview.md#review-your-own-csv).

**Data handling.** CSV parsing and calculations run in your tab. Use non-sensitive data and download your records before reloading. Where optional AI features are enabled, review the exact inputs and confirm each send. The server shares those inputs with OpenAI for token counting and analysis. Keep exports private.

## How the AI works

- **Search and citations.** The hosted demo combines keyword and semantic search in your browser. **What the AI used** shows the passages and related records behind an answer. Open them to judge how well they support the claim.
- **Review details.** Examples start with a labeled, prewritten assessment. Request a live review of the original case and expand **How this AI review was produced** to see the model, token use, estimated cost, validation checks and corrections. The hosted demo uses a shared, owner-funded budget with a site-wide limit of one AI request per minute.
- **Your decision.** Code calculates the metrics and checks them against the criteria. You decide whether to adopt a recommendation. If a scenario changes after you write your rationale, the app keeps your text and asks you to update or reaffirm it.

## Run locally

Use Node.js 22 or newer. The project uses Node.js 24 in CI. To try the version pictured above, run these commands in a fresh directory.

```bash
git clone --branch codex/visual-refresh https://github.com/FelipeF2310/ai-investment-lab.git
cd ai-investment-lab
npm ci --prefix web
REVIEW_LIVE_ENABLED=false npm run dev --prefix web
```

Open **[127.0.0.1:3000/demo](http://127.0.0.1:3000/demo)** for the examples, CSV tools, local chat and AI input previews. Local calculations and examples run without an API key. Press Ctrl+C to stop the server.

<details>
<summary>Run the software checks</summary>

From the repository root, use Python 3.12 and the web dependencies installed above.

```bash
python3 -m venv .artifacts/corpus-venv
.artifacts/corpus-venv/bin/pip install -r scripts/corpus/requirements.txt
export CORPUS_PYTHON="$PWD/.artifacts/corpus-venv/bin/python"
(cd web && npx playwright install chromium)
npm run doctor
npm run verify -- --scope full
```

See the [verification map](docs/13_verification_map.md) for test coverage, [build instructions](docs/13_verification_map.md#local-and-visitor-builds) for local and visitor previews, and [GitHub Actions](https://github.com/FelipeF2310/ai-investment-lab/actions) for run logs.

</details>

## Explore the code

The [Next.js and TypeScript app](web/) uses [shared calculations](core/) and [versioned contracts](contracts/) across the review workflow. The [system design](docs/03_system_design.md) explains retrieval, provider controls and how a decision stays tied to the evidence you reviewed.

[Product brief](docs/01_product_brief.md) · [Experience](docs/02_experience_spec.md) · [Design](DESIGN.md) · [Evaluation plan](docs/04_evaluation_plan.md) · [Verification record](docs/09_verification.md) · [Contributing](CONTRIBUTING.md)

Built by [Felipe Furtado](https://github.com/FelipeF2310) with AI-assisted research, design and development.
