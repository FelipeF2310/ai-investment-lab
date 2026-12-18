# Additional features

**Status: design and reliability directive received after the first implementation.** The original feature placeholder supplied no features; the subsequent directive is now the accepted design/engineering constraint. This document is the place to capture them before Codex expands the application.

The initial product brief and backlog are a starting point, not a permanent restriction. A new idea can extend the scope or change it. Record the decision so the interface, contracts, implementation, and evaluation remain aligned.

## Start with an ordinary-language description

For each idea, answer the first two questions. Codex can help work through the rest when implementation begins.

| Question | Why it matters |
| --- | --- |
| What should the user be able to do? | Defines the expected behavior |
| What problem or decision does that help with? | Explains why the feature belongs in this product |
| Where would it appear in the current journey? | Keeps navigation and interaction understandable |
| What evidence or inputs does it need? | Reveals data and integration dependencies |
| What should happen when the evidence is missing or the model fails? | Defines a useful failure state |
| How will we know it works? | Gives a concrete acceptance example |

## Intake table

Add one row per idea. Leave fields blank when they are not yet known; do not turn an unknown into a made-up requirement.

| ID | Idea and user problem | Expected behavior | Proposed timing | Affected files or capability | Decision and reason |
| --- | --- | --- | --- | --- | --- |

Use `F01`, `F02`, and so on for new entries. Suggested timing values are **first path**, **next slice**, **later**, or **undecided**. These are planning choices, not automatic approval gates.

## Turn an accepted idea into a build item

Use this short template once the behavior is clear:

```text
Feature ID and title:
User problem:
Expected behavior:
Inputs and evidence:
Missing-data or failure behavior:
Acceptance example:
Dependencies:
Product/architecture tradeoff:
Backlog item:
```

Then update the relevant specification and [build backlog](05_build_backlog.md). When the idea changes the decision criteria, data model, or trusted server behavior, also update the [contracts](../contracts/CONTRACT.md) and [decision record](07_decisions_and_assumptions.md) as appropriate.

## Keep the next build understandable

The initial review journey remains **Review evidence → Test assumptions → Record decision** until a recorded product decision changes it. A feature that adds a second workflow or a portfolio view can be considered deliberately, with its own acceptance conditions and data requirements.

Evaluate one meaningful slice at a time. A useful feature should make the user's decision clearer, improve the evidence or workflow, or resolve a demonstrated failure. Visual polish can improve the prototype, but should not imply measured results or capabilities that have not been implemented.

## Implementation intake — December 1, 2026

No F-series feature rows were invented. The following are delivery decisions within the existing requirements, not additional user ideas.

| Scope | Timing | Decision and consequential tradeoff |
| --- | --- | --- |
| B01–B03: Next.js App Router workspace, quality regression, shared calculations and source inspection | First path | Establish one inspectable path with existing contracts. Only `quality-regression` is approved by this app loader; the other canonical fixtures remain intact for B08. |
| Economic sensitivity and local decision draft/export from B06/B07 | First path, example-mode subset | Makes the requested journey complete without placeholder stages. Adds browser persistence and validation work; does not complete live-run record handling or multi-packet draft behavior. |
| B04/B05: live server-side reviewer, one bounded repair, observable run record | Next slice | Requires actual provider configuration and measured failure handling. Authored results cannot establish model capability. No fake live button, calls or silent example fallback. |
| B08–B10: other scenarios, development evaluation, controlled acceptance assessment | Follow after live boundary | Tests useful positive and incomplete outcomes and model performance. A successful regression demonstration alone is insufficient. |
| Additional user ideas | Unspecified | Incorporate once supplied; the placeholder creates no scope. |

The full first release in the product brief remains broader than this first implementation. B06/B07 are only complete where explicitly verified for the authored regression path.

## Accepted directive D01 — design and reliability

Keep the existing experience specification, single-reviewer architecture and bounded correction. Refine B02/B03 and the implemented B06/B07 authored path using semantic design tokens, evidence hierarchy, explicit validation meanings, accessible recovery, content binding and draft preservation. Add only a concise `DESIGN.md`; update existing documents rather than creating parallel plans. Live request/version binding, stale model-response rejection, provider fault injection and bounded repair remain acceptance requirements for B04/B05, not capabilities claimed by this example-mode refinement.

## Accepted execution direction — December 1, 2026

The supplied Next Execution Plan extends the prototype toward real evidence-grounded review and retrieval. Immediate work is actual-provider capture with a cumulative budget ledger and native PDF/CSV extraction from the local allowlist. This addresses the gap between controlled examples and observed behavior while preserving the existing public routes, design and review engine.

Retrieval follows extraction with neutral pack-scoped queries, complete mandatory structured facts, selected narrative passages and document citation inspection. Compare full extracted documents against retrieved documents using identical facts/model/settings; canonical JSON alone is not an equivalent narrative baseline. The consequential tradeoff is additional extraction/citation/state identity and empirical coverage work before claiming working RAG. Target six development packs and two separately reserved fresh assessment packs; do not expand the public case navigation merely to host evaluation inputs.

Actual model and human findings inform B11 refinement before B10 freeze. The user has authorized the bounded campaign in `evaluation/campaign.v1.json`; merging, deployment, public corpus distribution and fabricated participants remain outside the task. Current scope and exact ownership live in [the current task](../tasks/B09_live_capture_extraction.md), not a parallel planning system.

### Evaluate your own initiative · December 17

People need to test an investment question using their own pilot results. Start with four rows of non-sensitive group totals, a user-defined success measure, a proposal and a case-mix declaration. Reject inconsistent counts at the source line. Surface incomplete work and unfavorable subgroups before modeling value. Let the reviewer export a decision with the exact inputs behind it. Importing two groups with improving overall quality and a worsening complex group must still restrict expansion. See [the local CSV slice](05_build_backlog.md#local-csv-review).

Keep the entire review usable locally. Felipe also selected an optional explanation of quality and missing outcomes. Share only the four groups of outcome counts and case-mix answer after review and explicit consent. Preserve independent judgment and a way to inspect every cited row. File uploads to a server, custom prose, document retrieval and persistent accounts remain outside this feature.

### Follow-up questions on unfamiliar data

A pilot owner needs to understand why a result changes under regrouping and whether it justifies investment under their business assumptions. Keep the template and authored journeys. Support individual records and disjoint totals with confirmed roles and targets. Combine local discovery and row inspection with a short follow-up conversation in Evidence and an explicit model choice in Value scenario. Permit separate, optional sharing of a limited column profile or selected comparisons and question context. Keep the original counts-only analysis separate. See the [current acceptance and evaluation boundary](05_build_backlog.md#guided-pilot-review).

### Decision tools and result chat

A pilot owner needs to judge data readiness, see what would change a decision, repeat an analysis on a later file, compare reported outcomes with the original projection and share a readable executive report. Keep those actions inside the four working views. Felipe chose a compact Chat button with a persistent conversation across results screens and optional sourced AI replies. Keep a local option for offline or exhausted AI access. Verify changed columns, missing outcomes, stale responses, repeated imports, changed assumptions and narrow-screen reporting. See the [delivery record](../tasks/THURSDAY_DELIVERY_2026_12_03.md#decision-tools-and-result-chat).
