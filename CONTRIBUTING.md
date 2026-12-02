# Working on AI Investment Lab

Start with [AGENTS.md](AGENTS.md), the [Codex workflow](docs/10_codex_and_github.md), and the [build backlog](docs/05_build_backlog.md). This is an independent, AI-assisted portfolio project using synthetic examples.

## Make one coherent change

Describe the user behavior being changed and the evidence that will demonstrate it. Capture new product ideas in [feature intake](docs/11_feature_intake.md); update the relevant specification when an idea is accepted. Use a branch for a meaningful slice of work, such as `feat/evidence-review-screen`.

Reuse `core/` and the contracts. Preserve explicit missing-data states and the distinction among authored examples, live model outputs, and measured results. User instructions can change the product direction; record the resulting decision rather than treating the initial scope as permanent.

## Verify the relevant behavior

```bash
npm test
npm run check
```

The root package has no external dependencies. Add meaningful checks when behavior changes. Once `web/` is implemented, document its commands and add its checks to CI. A screenshot or browser check complements function tests; it does not replace them.

Use development cases during prompt iteration. Published acceptance cases and answer labels cannot be claimed as a secret benchmark. Keep any future genuinely withheld assessment outside the public repository and report the evaluation protocol accurately.

## Leave an understandable record

Use a commit message that describes the change. In a pull request, explain the problem, resulting behavior, checks actually run, and remaining limits. Update [verification](docs/09_verification.md) when a new capability has been checked, and [decisions and assumptions](docs/07_decisions_and_assumptions.md) when the rationale changes.

Keep credentials in the appropriate server environment. `.env.example` describes configuration without credentials; `.gitignore` excludes local environment files. Authored data and example outputs must remain labeled.
