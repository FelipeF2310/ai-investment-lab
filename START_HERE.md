# AI Investment Lab — start here

**Prepared for Felipe Furtado's Humana interview preparation.** The repository contains a working Next.js application for the synthetic quality-regression case, shared domain calculations, source inspection, local draft/export handling and repeatable software checks.

## The product in one sentence

Help an AI product manager inspect the evidence behind a proposed administrative AI workflow change, understand what could invalidate the investment claim, and record whether to expand, revise, retain or test further.

The strategic rationale comes from public Humana statements; the proposed workflow and integration remain hypotheses to validate. The prototype uses synthetic data and has no affiliation with Humana. Read the [product brief](docs/01_product_brief.md) for the user, scope and decision criteria.

## Current position

| Area | Current state |
| --- | --- |
| Application | Quality-regression path in `web/`, using a visibly authored review |
| Shared rules | Calculations, missing-data states, source references and fixed demonstration gates |
| Human workflow | Review evidence → Test assumptions → Record decision, with local drafts and JSON export |
| Development | Agent task contracts, scoped verification and CI evidence retention |
| Current product slice | B04/B05: implemented provider/UI boundary; authorized live smoke evidence outstanding |
| Later product work | Other two application cases, real model/user evaluation and an explicitly scoped retrieval comparison |

The live-review adapter is opt-in and has deterministic software coverage; a real provider smoke run has not been executed. No retrieval system is implemented. Software tests do not establish model quality, user benefit or investment returns.

## Start a development session

1. Open the existing repository checkout in Codex. Use [Codex setup](docs/10_codex_and_github.md) if this is your first session.
2. Read [AGENTS.md](AGENTS.md), the selected task and the current status in [the backlog](docs/05_build_backlog.md). Load the relevant specification and code as needed.
3. Follow the [agent workflow](docs/12_agent_development.md) to assign ownership, define observable completion and choose verification.
4. Run `npm run doctor`, then the relevant `npm run verify -- --scope core|web|full` command. Replace the scope expression with one actual scope.
5. Continue only the selected task. Use [the handoff prompt](prompts/BUILD_HANDOFF.md); it preserves the existing app and does not restart B01–B03.

The development foundation is preserved. [B04/B05](tasks/B04-B05_live_review.md) records the current software implementation and remaining provider evidence. Routine reversible development can proceed within the user's authorized task; credentials, paid model runs and deployment are separate actions whose existing authorization must be checked.

## Open the application

Use Node 22 or newer; Node 24 is recommended. From the repository root:

```bash
npm ci --prefix web
npm run dev --prefix web
```

Open `http://127.0.0.1:3000`. Stop the server with Ctrl+C. No model key is needed. The [root README](README.md) covers browser installation, automated verification and a separate production preview.

The original three-case wireframe remains available:

```bash
npm run preview
```

Open `http://127.0.0.1:4173`. This preview requires no dependency installation. The wireframe and default application use synthetic inputs and authored findings. Optional live mode is described in the README and makes no measured model-performance claim.

## Inspect the evidence

| Example | What to inspect | Where it is available |
| --- | --- | --- |
| Quality regression | Overall quality 95.6% → 96.2%; complex cases 92% → 80% | Current application and original wireframe |
| Supported pilot | Complete synthetic evidence satisfies the declared demonstration criteria | Original wireframe and canonical fixtures; application path pending B08 |
| Missing evidence | Forty unresolved outcomes and incomplete human-work records remain visible | Original wireframe and canonical fixtures; application path pending B08 |

In the economic panel, move useful capacity realization from 40% to 25%. Modeled value less the supplied recurring cost changes from **$6,000 to −$750**. The underlying 1.5-minute assumption is separate from the observed time fixtures. These are scenario calculations, not actual Humana savings.

## Use the right reference for the task

| Need | Reference |
| --- | --- |
| Product intent and acceptance | [Product brief](docs/01_product_brief.md) |
| Interaction, errors and accessibility | [Experience specification](docs/02_experience_spec.md), [design reference](DESIGN.md) |
| Data fields and trust boundaries | [Contracts](contracts/CONTRACT.md), [system design](docs/03_system_design.md) |
| Current and future work | [Backlog](docs/05_build_backlog.md), [feature intake](docs/11_feature_intake.md) |
| Agent ownership and handoffs | [Agent development](docs/12_agent_development.md), [task template](tasks/TEMPLATE.md) |
| Commands, checks and limitations | [Verification map](docs/13_verification_map.md), [verification history](docs/09_verification.md) |
| Model and human evaluation | [Evaluation plan](docs/04_evaluation_plan.md) |
| Presentation and rationale | [Demo/interview guide](docs/06_demo_and_interview.md), [decisions](docs/07_decisions_and_assumptions.md), [sources](docs/08_sources.md) |

The public [GitHub repository](https://github.com/FelipeF2310/ai-investment-lab) is the shared source. Follow a focused branch and pull request for meaningful changes, with evidence from the tested revision. Source publication does not deploy the application.

## Your role

You own the problem, decision criteria, evidence definitions, scope and interpretation of results. Agents help investigate, implement and verify a selected change. The next product milestone is a genuine full-packet model review with truthful failure handling and provenance; it remains incomplete until exercised with authorized model access. The complete case study also needs useful positive and incomplete-evidence paths and measured evaluation.

Keep portfolio claims tied to observed work. Published evaluation labels are public source material, regardless of their filename; any future genuinely withheld assessment must be managed separately.
