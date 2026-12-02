# Start in Codex and develop on GitHub

## What this handoff provides

This directory is a repository-ready foundation. Open the whole directory in Codex so it can use the product documents, contracts, implemented domain code, synthetic examples, and tests together. There is no need to reconstruct the project from chat messages.

The package now includes a runnable authored quality-regression React application in `web/`, in addition to the original wireframe and domain checks. See the root README for actual commands. The live model adapter is the next slice. The original first-build handoff below is retained as historical setup guidance; use the backlog's implementation-status table when continuing.

The project is now published privately at [FelipeF2310/ai-investment-lab](https://github.com/FelipeF2310/ai-investment-lab), with `main` tracking `origin/main`. The first source commit contains the foundation and implemented authored review path. No site deployment or live model configuration was performed. The extraction/creation instructions below are retained for reference; do not reinitialize or create another repository for this checkout.

## 1. Extract the source folder

Download `Humana_AI_Investment_Lab_Foundation.zip` and extract it. The extracted `humana-ai-investment-lab-foundation` directory is the project root. You can rename it to `ai-investment-lab` before opening it.

The root should contain `README.md`, `AGENTS.md`, `package.json`, `core/`, `docs/`, and the other source directories. Keep `.github/`, `.gitignore`, and `.env.example`; some file browsers hide names beginning with a dot.

Commit the extracted files to GitHub, not just the ZIP. A reader should be able to browse the implementation and run it directly after cloning the repository.

## 2. Open the project in Codex

### Local desktop, IDE, or terminal

Open the extracted folder as the project or workspace. In the current ChatGPT desktop workflow, select Codex for software development with codebase context. The IDE extension and CLI also work with the local code. See the [official quickstart](https://learn.chatgpt.com/docs/quickstart).

With the Codex CLI installed and signed in, start it from the project directory:

```bash
cd /path/to/ai-investment-lab
codex
```

The verified CLI also accepts an explicit working directory:

```bash
codex -C /path/to/ai-investment-lab
```

The paths above are placeholders for the extracted folder on your computer. This handoff does not change global Codex settings or install a model provider.

### Cloud workflow

If you prefer the cloud, use an environment that can access your repository. Current documentation also supports starting without a repository when the default environment is available, then asking Codex to clone a repository the environment can access. A reusable environment can prepare repositories and tools for future tasks; it connects GitHub if needed during setup. Follow the [official cloud-environment guide](https://learn.chatgpt.com/docs/environments/cloud-environments).

For this project, an existing GitHub repository is a convenient common source for cloud tasks and your portfolio. If your interface presents a repository selector, select the repository containing these extracted files. The initial foundation needs Node 22 or newer and no package installation. After Codex scaffolds `web/`, update the environment with that application's actual install and run commands.

## 3. Establish the local baseline

Run these commands from the project root before building:

```bash
npm test
npm run check
npm run preview
```

Open `http://127.0.0.1:4173` for the wireframe. Stop the preview with Ctrl+C. The first two commands check the implementation and fixtures; the preview uses authored reviews, not a model.

At handoff, 25 tests passed and all fixture inputs matched their intended validity. The [verification record](09_verification.md) gives the boundaries. GitHub CI is configured to run the same two checks on pushes and pull requests; a successful remote CI run has not yet occurred.

## 4. Add your other ideas before expanding the build

Put your additional features in [feature intake](11_feature_intake.md). Explain the user problem and expected behavior in ordinary language; Codex can map each idea to the relevant screen, contract, model behavior, or evaluation case.

The suggested first implementation remains one complete evidence-review path. You can change that direction. Make the change explicit in the product brief and backlog so the implementation has one consistent source of intent. Avoid having competing instructions scattered across chat and documentation.

## 5. Use this first Codex message

Copy the following into Codex with this folder open. Replace the feature placeholder or delete it if you want to add ideas later.

```text
Continue AI Investment Lab from this repository.

Read AGENTS.md, START_HERE.md, docs/10_codex_and_github.md,
docs/11_feature_intake.md, docs/01_product_brief.md,
docs/02_experience_spec.md, contracts/CONTRACT.md,
docs/03_system_design.md, and docs/05_build_backlog.md.

Additional ideas I want considered:
[Paste my features and any constraints here.]

Inspect the existing core modules, synthetic packets, and wireframe.
Run npm test and npm run check before changing code. Preserve this
working foundation. Incorporate my additional ideas into feature intake
and the relevant specification/backlog; distinguish the first build from
later work and explain consequential tradeoffs without blocking routine work.

Implement B01–B03 in web/ using React, TypeScript, and Next.js App Router,
unless this workspace already has a suitable application stack. Read
web/README.md before scaffolding. Reuse the domain logic and contracts.
Complete the quality-regression path first and keep authored examples
explicitly labeled. Do not claim live AI is implemented until it is connected
and exercised. Continue with the live-review backlog as a separate slice.

Update the README with actual run commands and report what changed,
what was checked, and what remains. Keep changes suitable for a focused
commit. Do not publish a repository or deployment unless I request it.
```

The longer [builder handoff](../prompts/BUILD_HANDOFF.md) covers the live evidence reviewer, bounded correction, economics, and decision record. Use it for the subsequent slice rather than expecting a single broad instruction to complete the whole product.

## 6. Create the GitHub record

Suggested repository name: `ai-investment-lab`. GitHub Desktop, an editor's Git interface, or the terminal can publish the folder. Choose repository visibility deliberately; a private repository can be made public when the demo and presentation are ready. These steps follow GitHub's [guide to adding locally hosted code](https://docs.github.com/en/migrations/importing-source-code/using-the-command-line-to-import-source-code/adding-locally-hosted-code-to-github).

If using the terminal, and this extracted folder is not already a Git repository:

```bash
git init -b main
git add .
git commit -m "Add AI investment review foundation"
```

Use your own configured Git identity. On GitHub, create an empty repository in your account. If it asks, leave the generated README, license, and ignore file unselected because the source already contains the relevant project files. Then follow GitHub's instructions for pushing an existing repository. For example, replace `YOUR_USERNAME` with your actual account:

```bash
git remote add origin https://github.com/YOUR_USERNAME/ai-investment-lab.git
git push -u origin main
```

Authenticate using the supported GitHub flow when prompted. If the folder already has Git history or a remote, inspect and use that configuration instead of reinitializing it or replacing its remote.

The included workflow is `.github/workflows/ci.yml`; it runs on Node 24. It uses the official [checkout](https://github.com/actions/checkout) and [setup-node](https://github.com/actions/setup-node) actions. No model API key is needed for these checks. Add the web application's build/type checks once that application exists. A status badge should refer to an actual repository and workflow result.

## 7. Build portfolio evidence as you work

| Evidence | What it demonstrates |
| --- | --- |
| Product brief and decision record | Why you chose the user problem, scope, and decision criteria |
| Small commits and focused pull requests | How you moved from a requirement to inspectable behavior |
| Working demo and source inspection | Whether a reviewer can follow the interaction and evidence |
| Tests and actual evaluation reports | Which failures you checked and how you judged the result |
| Explicit limitations and next steps | Whether you can distinguish a demonstration from measured impact |

The repository is an AI-assisted project. Describe your product decisions, validation, and implementation contributions accurately. Do not invent development history or measured business outcomes. Later, add a short recording and a demo link after those artifacts actually exist.

`evaluation/expected.private.json` is excluded from application/model inputs, but it is a source file in this package. If the repository is public, those labels and acceptance cases are public too. The filename does not make them secret. Keep any future genuinely withheld assessment outside the public repository, and avoid claiming the included cases are an independent sealed benchmark.

## Source and verification notes

Codex setup was checked against the official quickstart and cloud-environment documentation on December 1, 2026. The installed CLI's help confirmed `-C` / `--cd`. UI labels and account availability can vary. The terminal/Git instructions prepare a normal repository; this handoff does not claim they were executed in your GitHub account.
