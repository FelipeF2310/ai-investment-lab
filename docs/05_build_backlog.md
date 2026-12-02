# Build backlog and tomorrow's sequence

This is an ordered implementation backlog. It starts from the supplied working domain functions, example packets, and structural wireframe. The authored quality-regression web path is implemented; the live model adapter is the next build. Time boxes below are planning suggestions, not delivery guarantees.

## Tomorrow's first hour

1. **First 10 minutes:** read `START_HERE.md` and the short product brief. State the one user, workflow and decision in your own words.
2. **Next 15 minutes:** open the wireframe. Complete the regression scenario, open its evidence, change realization from 40% to 25%, then draft a decision.
3. **Next 10 minutes:** run `npm test` and `npm run check` from the foundation directory. Inspect failures before adding UI code. These commands use no live model or paid service.
4. **Next 10 minutes:** open the builder prompt and confirm the local project folder is available to your coding assistant. The package has a proposed default stack; an existing supported builder stack may be retained.
5. **Remaining time:** begin B01–B03. The first target is one complete regression path with real source inspection and deterministic calculations.

## Ordered tickets

| Ticket | Priority / dependency | Work | Acceptance / proof |
| --- | --- | --- | --- |
| B01 | P0 / none | Scaffold the web application in `web/` without overwriting the foundation package. Default: Next.js App Router, React, TypeScript. Preserve core functions and fixture contracts. | App starts; foundation checks still pass; synthetic and review-mode labels visible. Maps F01, F02. |
| B02 | P0 / B01 | Implement the three-stage review workspace using the wireframe's hierarchy. Start with `quality-regression`. Load by whitelisted packet ID. | User can navigate stages with keyboard and pointer; request/scope stay visible; no fake portfolio data. Maps F01, F11. |
| B03 | P0 / B02 | Render subgroup quality, eligible/observed coverage, and human work using the shared functions. Add source-span inspection with proper focus behavior. | Exact fixture totals match; the complex regression is discoverable; a source opens without losing the finding. Maps F02, F03, F05. |
| B04 | P0 / B03 | Implement a server-side evidence-review adapter. Separate actual model provenance from authored examples. Supply the small approved packet directly, plus trusted checks/rubric. | A real model reviews the packet; output validates; citations resolve; no keys/private evaluation labels reach the browser. Maps F04. |
| B05 | P0 / B04 | Add the bounded correction/error path and a run record. | At most one targeted repair; original/revised results retained; timeout, invalid JSON, unsupported reference and unresolved content have distinct states; no silent example fallback. Maps F06, F10. |
| B06 | P0 / B03 | Connect the economic panel to shared calculations and preserve edits per packet. | 40% → $6,000; 25% → −$750; missing/invalid inputs show useful states; benefit remains labeled capacity value. Maps F07. |
| B07 | P0 / B05, B06 | Add next-evidence panel, human action/rationale, local draft and export. | Record contains sources, versions, assumptions, action, unresolved issues and synthetic status. Selected action never executes a business change. Maps F08, F09. |
| B08 | P0 / B07 | Complete supported-pilot and missing-evidence paths. | Supported evidence can receive a positive scoped assessment; missing outcomes/correction effort remain visible; packet switches preserve or explicitly discard the right draft. Maps F02, F08, F10. |
| B09 | P0 / B08 | Run development evaluation and a small task-based usability review. | Record actual results, denominators, reviewer effort and failures. Do not substitute authored examples or unit tests for AI results. Maps F12. |
| B10 | P0 / B09 | Freeze the version and assess candidate acceptance cases. | Rubric/version frozen before looking at results; repeated trials are identified correctly; any reuse after tuning is disclosed. Maps F12. |
| B11 | P1 / B10 | Refine layout, copy and demo narrative using observed failures. | Improvements address concrete issues; keyboard and error-state review remains intact; presentation claims match measurements. Maps F11, F12. |

## First-day target

Complete one end-to-end regression review with genuine evidence inspection and calculations, then connect the live reviewer if the chosen environment and model access are ready. A successfully connected model is not the same as a validated reviewer. Continue with the other scenarios and evaluation before claiming the full prototype is ready.

## Build order matters

- Establish source identity and deterministic calculations before adding fluent narrative.
- Keep a clear example mode while building the interface. Implement the model boundary once the packet and output contract work.
- Add the other cases before visual polish. The missing-evidence path should influence the layout, not appear as an afterthought.
- Use actual model failures to improve prompts and tools. Do not hardcode a packet ID to a result in live mode.
- Evaluate the checker and the selected final output. A successful retry that replaces a correct finding with an incorrect one is a regression.

## Ready / Done definitions

**Ready:** the ticket has a linked requirement, valid fixture, defined output/failure state, dependency completed, and a concrete acceptance condition.

**Done:** acceptance is demonstrated on the relevant fixture; meaningful checks pass; synthetic and mode disclosures remain accurate; source/cost/version handling is preserved; any material limitation is recorded. Do not mark a live-model ticket done using a scripted example.

Use a simple board: Backlog → Ready → In progress → Review → Done. Keep one primary ticket in progress at a time. Log a product decision when changing a criterion rather than quietly editing the code to satisfy a test.

## Implementation status — December 1, 2026

| Ticket | Status | Evidence / remaining scope |
| --- | --- | --- |
| B01 | Done for first path; checks recorded in 09_verification.md | Separate locked Next.js/React/TypeScript package, production build, root package preserved, explicit synthetic/example labels. |
| B02 | Done for quality-regression | Three navigable stages, persistent request/scope, human decision form. Unknown packet IDs have an unavailable state. |
| B03 | Done for quality-regression | Shared core quality/coverage/work/gates; exact source spans with native modal focus behavior. |
| B04–B05 | Next slice | Server-side live model, trusted run identity, structured validation, one targeted correction and distinct failure states. |
| B06 | Regression example subset implemented | All scenario inputs, unknown/invalid handling and in-session/local-draft preservation. Multi-packet behavior follows B08. |
| B07 | Authored regression subset implemented | Next evidence, local human record, export and stale-draft checks. Live original/revised run records await B04/B05. |
| B08–B11 | Backlog | Other application scenarios, real model evaluation, human usability review, controlled assessment and refinement. |

This ordering brings the non-model economic/decision UI forward to satisfy the requested complete path. It increases persistence/validation work now while preserving a separate live adapter slice. No additional user ideas were supplied; see feature intake.

## D01 refinement of the existing first path

| Ticket / implemented behavior | Acceptance criterion | Checks and results | Remaining limitations / decision |
| --- | --- | --- | --- |
| B01/B03: standards validation and content binding at the approved loader | Invalid dates/unknown fields/type coercion attempts fail; source resolution remains independent; changed content invalidates old drafts | 6 boundary/state/contrast tests passed, alongside type check and production build; details in 09_verification.md | Keep original core checks; add Ajv only to web. This does not prove semantic support. |
| B02/B03: semantic visual tokens, reusable labels/source/error controls, explicit check meanings | Existing journey and exact evidence remain; legible table details; keyboard/modal/narrow layout preserved | 14 browser tests passed; accessible error focus/descriptions and representative palette contrast passed; screenshots inspected | `DESIGN.md` summarizes visual intent; experience specification remains authoritative. No broad assistive-technology audit. |
| B06/B07 authored subset: guarded saves, retained history, undo restore and explicit recovery | Concurrent tabs cannot silently overwrite; edits invalidate waiting saves; timeout terminates; failure preserves work; prior records remain in export | Two-tab concurrency, edit-during-wait, missing/blocked locks, storage faults, restore/export/history checks all passed within the 20-test web suite | Browser-local history remains editable and quota-limited. No durable server persistence or live-run history yet. |

B04/B05 remains the next implementation slice. Add request/content/policy/configuration version binding, stale-response rejection, server-owned provenance, one bounded correction, timeout and model/network fault-injection acceptance there. Additional reasoning stages require measured benefit; no persona agents or orchestration framework are planned.
