# AI Investment Lab — start here

**Prepared for Felipe Furtado's Humana interview preparation.** This package is the foundation for your next build. It includes a product decision, an interactive structural wireframe, data contracts, working calculations, realistic synthetic evidence, starter evaluation cases, and a builder handoff.

## The product in one sentence

Help an AI product manager inspect the evidence behind a proposed administrative AI workflow change, understand what could invalidate the investment claim, and record whether to expand, revise, retain, or test further.

The strategic reason to pursue this theme is grounded in Humana's public priorities. The remaining assumptions concern our particular workflow, interface and integration. They are documented so we can build deliberately rather than restart discovery.

## Continue in Codex

Open the extracted project folder in Codex. Use the [Codex and GitHub workflow](docs/10_codex_and_github.md) for local/cloud setup, the first build message, and publishing the source to your own repository. Capture your additional ideas in [feature intake](docs/11_feature_intake.md) before extending the backlog. The web application lives in `web/`; its README explains commands, current scope and the server boundary.

The repository includes a reviewer-facing README, GitHub CI configuration, a pull-request template, and contribution guidance. The source is now in the private [GitHub repository](https://github.com/FelipeF2310/ai-investment-lab); current CI runs are linked from the root README.

## Read in this order

| Order | Open | What you should get from it |
| --- | --- | --- |
| 1 | [Product brief](docs/01_product_brief.md) | The one user, workflow, decision, scope and acceptance criteria |
| 2 | [Clickable wireframe](design/wireframe.html) | The complete three-stage interaction using explicit authored examples |
| 3 | [Experience specification](docs/02_experience_spec.md) | Information hierarchy, source inspection, errors, accessibility and states |
| 4 | [Build backlog](docs/05_build_backlog.md) | The first-hour sequence and ordered implementation tickets |
| 5 | [Builder handoff](prompts/BUILD_HANDOFF.md) | A ready-to-copy instruction for your coding assistant |

Keep the rest as reference. You do not need to reread the full course research before beginning.

## The three stages

**Review evidence.** Read the expansion request, compare routine/complex outcomes, inspect the material finding and its source, and distinguish calculations from interpretation.

**Test assumptions.** Adjust a separate economic scenario, understand what is assumed, and see which unknown could change the investment case.

**Record decision.** Choose an action, explain it, identify the next evidence needed, and save a local draft or export a review record.

One review is the primary object. The first screen opens the decision; it does not require a portfolio dashboard, generic chat, or invented management metrics.

## Open the wireframe

The quickest route is to download the package and open `design/wireframe.html` in your browser. It is self-contained, with no remote fonts, model calls, or external assets.

For a local preview server, use Node 22 or newer; the foundation was verified using Node 24.22.3:

```bash
cd humana-ai-investment-lab-foundation
npm run preview
```

Open `http://127.0.0.1:4173`. Stop the server with Ctrl+C. No dependency installation is required for the foundation. The server serves only explicitly permitted preview assets and excludes evaluation files.

The wireframe is a functional structural example with scripted findings and synthetic data. It does not run an AI model. Browser rendering and native keyboard behavior could not be verified in the creation environment; a short browser check is included below.

## Try these three examples

| Example | What to inspect | Expected lesson |
| --- | --- | --- |
| Quality regression | Overall quality 95.6% → 96.2%; complex cases 92% → 80% | An improving average can conceal a decision-relevant regression |
| Supported pilot | Quality 96.0% → 97.9%, with complete defined evidence | The reviewer should support a useful scoped next step when warranted |
| Missing evidence | 940 successful out of 960 observed; 40 outcomes missing from 1,000 eligible | Observed quality and complete outcome coverage are different; missing human work remains unknown |

In the economic panel, move realization from 40% to 25%. Modeled capacity value less the supplied recurring cost changes from **$6,000 to −$750**. The underlying 1.5-minute assumption is separate from the observed time fixtures. No actual Humana savings are implied.

## What is already implemented

- Three canonical evidence packets and three explicitly authored reviews, with real source-span references inside each synthetic packet.
- JSON schemas and cross-record validators for packets and reviews.
- Reusable quality, coverage, human-work and scenario-economics calculations.
- Fixed demonstration gates, including a check that an expansion recommendation cannot silently pass unresolved or failed gates.
- A standalone clickable review, source drawer, economic inputs, and local draft/export interaction.
- Review and targeted-repair prompts for a future live adapter.
- Eighteen development cases, twelve candidate acceptance cases, private evaluator expectations, and a blank results template.
- A local preview server and repeatable checks.

## What you will build next

The authored quality-regression application is now implemented in `web/`; use the actual run commands in the root README. A **real server-side evidence reviewer** is the next implementation. The suggested default is React + TypeScript with Next.js App Router in a new `web/` directory. The foundation's domain logic is framework-independent. If your chosen builder has a suitable existing stack, preserve it while keeping the contracts and server boundary.

The model's job is specific: inspect claims and evidence, identify material contradictions or missing inputs, cite source spans, and propose the next evidence needed. Code performs arithmetic and applies the fixed demo rules. The user makes the decision.

Use the small evidence packet directly at first. One model adapter and at most one targeted correction are enough to test the initial approach. Add complexity only to address a measured failure.

## Run the checks

```bash
npm test
npm run check
```

The tests cover the implemented domain behavior and any included function-level wireframe checks. `npm run check` validates the three demo packets/reviews and all thirty evaluation input records against their intended validity. Two evaluation cases are deliberately malformed and must be rejected.

These checks do not measure a live model, semantic source support, user comprehension, causal impact, or business ROI. The candidate acceptance files are not secretly sealed: a person must keep them out of prompt tuning and disclose any reuse.

## Small browser check before building on the wireframe

Open the file at a desktop and narrow width. Move through all three stages, inspect a source, close it with Escape, and confirm focus returns to the control that opened it. Change economic inputs, try an unknown and invalid value, switch examples, restore a draft, and inspect the downloaded JSON. Complete the form using only the keyboard. Record any layout or focus issue in the backlog.

Function-level checks cannot substitute for this visual and keyboard review. The prototype's formal accessibility and usability evaluation comes later.

## Your role during the build

You own the decision criteria, evidence definitions, scope, acceptance and presentation. Use your coding assistant for implementation, then verify the work against the supplied cases. The operational experience behind this case should be visible in how you distinguish completed work, correction effort, capacity, and actual outcomes.

The first-day target is one complete regression path, including a real model review if access is configured. The completed prototype also needs the supported and incomplete paths, explicit errors, human decision record, and measured evaluation.

## Reference map

| Location | Purpose |
| --- | --- |
| `docs/01_product_brief.md` | Scope and observable requirements |
| `docs/02_experience_spec.md` | Interaction and content design |
| `docs/03_system_design.md` | Architecture, APIs, trust boundaries and run records |
| `docs/04_evaluation_plan.md` | Manual/AI comparison and scoring protocol |
| `docs/05_build_backlog.md` | Build order and definition of done |
| `docs/06_demo_and_interview.md` | Demonstration narrative and interview questions |
| `docs/07_decisions_and_assumptions.md` | Decisions already made, assumptions and changes from the earlier kickoff |
| `docs/08_sources.md` | Public rationale and selected research/design sources |
| `docs/09_verification.md` | Exactly what passed and what still requires browser/model/user review |
| `docs/10_codex_and_github.md` | Open in Codex, create the repository, and build a visible development record |
| `docs/11_feature_intake.md` | Capture your additional ideas and incorporate them into the build |
| `web/README.md` | Reserved application location and proposed module responsibilities |
| `.github/` | Foundation CI configuration and pull-request template |
| `contracts/` | Authoritative field contracts and schemas |
| `core/` | Reusable deterministic implementation |
| `data/demo/` | Approved synthetic inputs |
| `data/example-reviews/` | Explicitly scripted review outputs |
| `evaluation/` | Starter cases, private labels and blank result capture |
| `prompts/BUILD_HANDOFF.md` | Message to begin implementation |
| `prompts/evidence_review.md` | Model's scoped review instructions |
| `prompts/targeted_repair.md` | Bounded correction instructions |
| `AGENTS.md` | Implementation guidance for a coding assistant |

## Foundation versus finished product

This package is ready to support implementation. It is not a completed live AI application, a Humana internal system, a production authorization model, or proof of financial benefit. The detailed limits are here to make your interview claims accurate and your next build clear.
