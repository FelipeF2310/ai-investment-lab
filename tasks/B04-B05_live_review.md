# B04/B05: one live evidence review with bounded correction

**Status:** queued — begin after the development-groundwork slice

**Lead:** assigned when work starts

**Reference baseline:** `0200effbc80f335684ccdc31a223e7c735e908d0`; refresh to the integrated groundwork commit before implementation

**Requirements:** F04, F06, F10; live extension of F09 in [product brief](../docs/01_product_brief.md); B04/B05 in [backlog](../docs/05_build_backlog.md)

This is a ready-to-refine implementation brief, not a claim that a provider or live review is already connected. The user requested development groundwork first; this task remains queued in that phase.

## Outcome

A reviewer explicitly selects live review for the approved synthetic packet. A server-side model reads the actual evidence and returns source-linked findings. Independent code checks the output; one targeted correction may follow a specific check failure. The interface preserves useful work and shows a truthful terminal result, including incomplete or failed runs.

The Next.js authored quality-regression path already exists, including strict server schema validation, shared calculations, source inspection, scenario controls, content-bound local drafts and concurrency protections. Extend that implementation. Do not scaffold a replacement app or duplicate its domain logic.

## Read and preserve

Read `AGENTS.md`, [system design](../docs/03_system_design.md), [contracts](../contracts/CONTRACT.md), [experience specification](../docs/02_experience_spec.md), [evaluation plan](../docs/04_evaluation_plan.md), the two review prompts, and the current server/domain/workspace owners. Use [verification map](../docs/13_verification_map.md) for current checks.

Keep the first implementation on the full approved packet. Query-time RAG, B08's other app cases, scored model evaluation, enterprise identity, server persistence and deployment remain separate slices. Authored mode continues to work visibly as authored mode. A provider failure must never become an authored result labeled as live.

## Ownership plan

The lead finalizes the input/output and run-state contracts before parallel implementation. Default to serial work across `web/lib/server/`, the route, shared types and workspace state because these depend on the same boundary. A read-only explorer can trace the current bindings, and a read-only reviewer can independently inspect fault coverage. If a separable builder is useful, assign exact exclusive paths and the agreed contract in this task before dispatching it.

The lead owns integration, contract/specification changes, lockfiles and the final candidate. Keep the existing local-draft state owner separate from the new live-request owner; connect them through explicit run/content identity.

## Acceptance and evidence

| Requirement | Required proof |
| --- | --- |
| Request accepts only approved packet identity/version and permitted inputs; configuration stays server-owned | Reject unknown packet, version mismatch, arbitrary path and caller-supplied policy before provider execution |
| Provider reads evidence, not answer labels or a preselected authored result | Inspect the assembled request in a deterministic adapter test; allow only packet, trusted prompt and actual check observations; exclude evaluation metadata/labels and authored answers |
| Application owns provenance and binds the result to its inputs | Attempted model identity overrides cannot alter trusted run/packet/policy/prompt/configuration metadata; retain actual provider identity and available usage |
| Structured output and references are independently checked | Exercise malformed JSON, invalid schema, dangling citations and conflicting expansion; distinguish these checks from semantic support |
| At most one targeted repair occurs | First failure → one repair with precise feedback; second failure → explicit unresolved terminal result; retain original/revised outputs and all checks/call usage |
| Requests terminate and stale results cannot become current | Deterministic timeout, provider/network fault, cancellation/supersession and out-of-order completion tests; bind completion to request and content/configuration identity |
| Human work survives failure and exports remain truthful | Browser failure/retry path preserves form work; edit or superseded review invalidates the prepared record; record mode and reviewed run match the visible state |
| A real model path is exercised | Separately authorized, bounded smoke run records actual output, provider/model, versions, elapsed time, calls and usage/cost availability; distinguish this connectivity evidence from model-quality evaluation |

Use deterministic provider doubles for repeatable failure tests. Keep doubles identifiable as test-only. A fake adapter can prove lifecycle behavior; it cannot satisfy the final live-run row. Do not request hidden model reasoning or label resolvable citations as semantically verified.

## Start and finish commands

```bash
npm run doctor
npm run verify
```

During implementation, use the relevant scope and focused checks for faster feedback. Finish with the full software suite on the integrated candidate, including new lifecycle/endpoint tests. Record artifact paths and the CI run when available. If the browser is unavailable locally, retain the blocked result and obtain matching-candidate browser evidence in a working environment; an old run is insufficient.

## Provider decision and execution boundary

At task start, inspect the documented environment and the user's provider choice. If no provider/model has been selected, make the smallest explicit implementation choice consistent with the user's request and current supported APIs. Document its parameters and limits; do not silently add several providers or a framework.

The groundwork request authorizes no paid runtime smoke calls. Interface implementation and deterministic tests can proceed without credentials. Before actual runtime execution, establish the chosen provider, available configuration and a concrete call/time/spend bound under the user's then-current authorization. Never commit a key or expose it in browser code, logs or screenshots. If live execution remains unavailable, report the software work separately and leave the live acceptance row incomplete.

## Completion record

Use the [task template's handoff fields](TEMPLATE.md#handoff--completion-record): actual changes, candidate identity, check outcomes, acceptance evidence, review findings, limits and the next dependency. B04/B05 is complete only to the extent those rows are demonstrated. A connected smoke run still leaves B09/B10's semantic and user-effectiveness evaluation outstanding.
