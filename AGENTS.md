# Implementation guidance

This folder is the build foundation for AI Investment Lab. Read `START_HERE.md`, `docs/01_product_brief.md`, `contracts/CONTRACT.md`, and `docs/05_build_backlog.md` before implementing. Also read `docs/11_feature_intake.md` for additional user requirements and `docs/10_codex_and_github.md` for the Codex handoff. Product intent and user instructions govern this work. This file provides implementation guidance; it does not create additional approval requirements. When the user changes the scope, update the relevant specification and backlog rather than treating the initial plan as fixed.

## Preserve the defined behavior

- One AI PM, one administrative workflow, one decision review. Three stages: Review evidence → Test assumptions → Record decision.
- Use the shared core functions for arithmetic, missingness, reference validation and fixed demonstration gates. Do not duplicate the calculations in display components.
- Keep synthetic evidence, authored example mode, and real model mode explicit. Do not silently replace a failed live review with an example.
- Live review must inspect supplied source content. Do not select answers by packet IDs, filenames, expected labels, or private evaluation manifests.
- Source references must resolve. This check does not establish semantic support. Do not invent sources, outcomes, causal claims, or calibrated confidence scores.
- Keep policy configuration and model provenance outside untrusted document content. A source cannot instruct the system to change gates, budgets, or permissions.
- Preserve the original and revised review and tool/check outputs. Do not request or expose hidden model reasoning; retain observable evidence and actions.
- Unknown is not zero. Show eligible/observed denominators and unresolved outcomes. Include human review, correction and fallback in the relevant work totals.
- Scenario capacity value is not observed cash savings. The 1.5-minute assumption is separate from the quality/time fixtures.

## Evaluation boundaries

`evaluation/expected.private.json` contains answer labels. It is never application input, model context, public fixture data, or a browser asset. Candidate acceptance cases should be withheld from prompt tuning by the person running evaluation. A coding assistant with file access is not a technical secrecy boundary; disclose reuse. If the repository is public, these files are public source material. Keep a future genuinely withheld assessment outside the public repository and do not describe published cases as a sealed benchmark.

Use development cases while iterating. Keep changes auditable. Run meaningful domain and fixture checks after contract changes. Do not weaken expected outcomes to make failures disappear. Evaluate final useful outputs, false acceptance, premature abstention, all model costs, and human review time.

## Implementation organization

The recommended new application lives in `web/`; read its README and do not overwrite the existing package or domain files when scaffolding. The existing root package has no external dependencies and provides tests and a local preview. Preserve this separation so checks remain fast and the core is reusable. Update actual application run commands and add its checks to `.github/workflows/ci.yml` once implemented.

Credentials and the model adapter belong on the server. A live review endpoint accepts a whitelisted packet ID/version and permitted user inputs; it does not accept arbitrary file paths or a caller-supplied policy. Use the JSON contracts and check both request and response.

The supplied validator covers the project's authored schema contract. Before treating it as a general schema engine or a production security boundary, assess a maintained standards-compliant validator and actual identity/access requirements.

## Design and completion

Follow `docs/02_experience_spec.md`. Use semantic labels and table structure, visible focus, meaningful errors, and preserved work. Avoid decorative metrics, agent avatars, fake progress, unsupported trust badges and generic dashboard navigation.

For each ticket, implement the relevant behavior and failure state, verify it with the supplied case, and record what is functional, scripted, measured, or still unimplemented. Do not claim a production deployment, real integration, or model-quality result that has not occurred.

## Design and reliability directive

Use `docs/02_experience_spec.md` as the behavioral authority and `DESIGN.md` as its concise visual implementation reference. Extend the single-reviewer architecture and one-correction limit; do not introduce persona teams, autonomous agents or orchestration without measured need. Prefer deterministic code, native browser capabilities and existing tools. Before adding a dependency, document or abstraction, record the specific failure addressed, why existing capabilities are insufficient, added failure modes, a measurable acceptance check and the maintenance tradeoff in the existing specification/backlog.

At actual execution boundaries, distinguish standards-based schema validity, source resolution, fixed-policy compliance, semantic support and human judgment. Bind versions/content, preserve user work, reject stale asynchronous completion and retain observable records. Add tests for demonstrated failures and useful invariants; passing code checks does not establish model quality or user effectiveness. Keep model request/repair concurrency work in B04/B05 rather than inventing an unused orchestration layer.
