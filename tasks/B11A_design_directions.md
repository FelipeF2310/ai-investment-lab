# B11A: connected design implementation

Status: **design accepted by Felipe and closed on December 2, 2026**, by explicit session instruction: “The design direction is approved and closed.” The approved connected application is preserved at `9f39d180b42cc72cb3bec9f97fbdf7df7037e84f` / draft PR #8. The current design brief and Reset Concept HTML are fixed references. No new design exploration is authorized by the Thursday implementation task. Design acceptance is actual feedback; it does not establish task comprehension, a B09 participant walkthrough, or model quality.

Current continuation: [Thursday delivery](THURSDAY_DELIVERY_2026_12_03.md). Its parallel implementation/evaluation sequence supersedes the old pause instruction below while preserving the exact historical B09 bookmark. Historical “pending feedback” entries below describe their original checkpoints, not current design status.

The Phase A record below is retained as historical evidence, including its then-pending feedback and inherited-screen limitations; it is not the current implementation instruction.

Base: `1c998f0074d2ac7e2586c30a72dc7b44e566cc6c`, draft PR #6. Isolated branch `codex/b11a-design-directions`, worktree `/Users/felipefurtado/Projects/ai-investment-lab-design`. Original checkout and its uncommitted `web/next-env.d.ts` are preserved. Baseline is also retained at a detached checkout on port 3211. Design preview uses port 3210; verification owns 3105.

## Scope and ownership

Phase A compares Decision brief (decision first, contextual modal evidence) with Evidence workspace (persistent implication, comparison and inline source pane). All three canonical public cases use the existing calculation, policy, draft and export machinery. Assumptions/decision screens are inherited and labeled; their redesign is Phase B. Baseline `/` remains available. Both directions are authored synthetic examples; live execution is disabled. No application-provider requests, retrieval, merge or deployment.

| Actual agent | Exclusive writable paths |
| --- | --- |
| `design_builder` | `web/components/review/**`, `web/components/design/**`, `web/app/design/**`, `web/app/design.css` |
| `design_reviewer` | Only ignored `.artifacts/design/B11A/critique/**`; application read-only |
| Lead | Shared interfaces/config/packages if needed, tests, docs/task, integration, Git, installs/builds/ports, capture/package delivery |

Two helpers ran concurrently for implementation and independent baseline analysis. Candidate critique follows stable commits. No additional agent hierarchy, dependencies or hook orchestration. The initialized Sol milestone was not copied, reset or repurposed.

## Instructions and selected patterns

Read complete `~/Downloads/AI_Investment_Lab_Design_Direction_Codex_Handoff (1).md` (SHA256 `0408f15a928a80476108ecd703d2b14a886334db0caa62bb3be5d8fb8e50387b`), repository AGENTS, DESIGN, product/experience specifications, development workflow and current backlog/B09 records. The suffixed handoff adds the completed checkpoint/resume bookmark; user clarification confirms design starts now.

Optional `frontend-design` is not installed. Applied [official Anthropic instructions](https://raw.githubusercontent.com/anthropics/skills/main/skills/frontend-design/SKILL.md) as explicit fallback guidance, not native skill activation. Local exact copy: `.artifacts/design/B11A/guidance/frontend-design-SKILL.md`, SHA256 `d91970639e9f5c37682ac7ab60094d35f1c7c1f38d731bd56396563aee10c1d3`. Used content-grounded layout planning, intentional typography, and rendered critique. Inspected `/Users/felipefurtado/.agents/skills/design-an-interface/SKILL.md` (SHA256 `a2596e9fa2d50e23ba014f64a5b8f9df4eb56b846a52cad152899ef5eb97b085`); not applied because it concerns API design, not this UI milestone. No skill installation/global configuration change.

| Reference | Adaptation and tradeoff |
| --- | --- |
| [Carbon tables](https://carbondesignsystem.com/components/data-table/usage/) | Align observed quality and eligible coverage by group. Compact comparisons aid investigation but consume more space than narrative. Never collapse the unfavorable group. |
| [WAI dialog pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/) | Brief reuses modal heading focus, Escape and trigger return. Workspace tests an inline pane: comparison stays usable, but source location must remain discoverable on narrow screens. |

Visual direction uses system sans, tabular numbers, white/slate/teal and meaningful red/amber conditions. No remote fonts, imagery, new component library or decorative metrics. Candidate 1 is retained at `f75d97b` and in `.artifacts/design/B11A/candidate-1/`; six baseline views are retained separately.

## Acceptance and review evidence

Assess working distinct structure, all three cases, exact source/return, narrow layout, explicit next action and limitations, inherited continuation, state/export preservation, two stable critique passes and final applicable verification. A passing test is not visual acceptance. Capture indices bind URLs/cases/viewports/states to source identities. Human feedback remains pending until Felipe reviews.

Baseline rendered finding: first material conclusion begins near y=707 at 1440×900; no case-specific finding is in the first 390×844 viewport. Metadata/mode controls dominate entry. Candidate 1 reduces setup, but inherited flex sizing creates a large narrow-screen gap; review/revision outcomes follow below.

## B09 pause and resume

B09 is paused for the full design milestone. Preserve PR #6 delivery `1c998f0`, model source `7c50ae8`, original captures/extraction and cumulative campaign: 17 counts +17 generations =34/200 requests, $0.832152 retained reservations, $0.375252 usage estimate (not invoice-confirmed). Original campaign/file fingerprint recorded locally before design; no secrets, ledger, private bundle or runtime milestone state copied here.

After the selected connected design is completed and reviewed: formally score the preserved development observations with the existing rubric, then conduct actual B09 human walkthroughs tagged with interface version/conditions. Record disputes and limits before retrieval-dependent generation and same-corpus comparison. Do not replay claimed smoke/development groups or reset allowance. Design feedback alone does not complete B09. GPT-6 Pro cross-session connection remains unconfigured.

## Critique disposition and recommendation

Two independent rendered passes: candidate 1 `f75d97b` and candidate 2 `39eb0f1`, all three cases at 1440×900 and 390×844, with actual source/focus/case/continuation interactions. The initial moving-tree capture hit a build overlay; it was rejected as evidence and replaced by pinned baseline captures. The valid baseline remains available for comparison.

- R1: inherited 260px flex basis caused a large mobile gap. Reset flex and disclose case-save help; re-render reduced the headline position from about y=680 to y=428. No facts hidden to gain space.
- R2: workspace hid scope and next-evidence sections on narrow screens. Replaced suppression with named native disclosures, preserving eligibility caveats, citations, owner and decision-change condition.
- Remaining: primary action panel still needs scrolling on narrow screens, especially missing evidence. Stage-level continuation is visible earlier. Inline source inspection becomes stacked on narrow screens, losing desktop side-by-side context. Assumptions/decision stages are functional inherited designs, not a completed redesign. Broader assistive-technology testing remains unperformed.

**Lead recommendation: Decision brief.** Its adjacent material finding and implication better serve an AI PM opening a review. Evidence workspace keeps source text next to comparison for sustained checking, at the cost of three-column attention and more navigation on narrow screens. This is an agent design judgment, not a measured user preference. Felipe should choose the priority: quicker decision orientation or sustained source investigation.

Proposed Phase B storyboard (not implemented): (1) retain the selected finding/scope at the top of the assumptions screen; (2) place editable realization assumptions beside modeled value and break-even, preserving quality blockers; (3) turn the human record into a readable source-linked brief with action, scope, rationale, conditions, owner and next review. No Phase B implementation or B09 resume before feedback.

## Local previews

Design worktree: `/Users/felipefurtado/Projects/ai-investment-lab-design`.

```sh
cd /Users/felipefurtado/Projects/ai-investment-lab-design
npm ci --prefix web
npm run build --prefix web
REVIEW_LIVE_ENABLED=false npm run start --prefix web -- --port 3210
# Stop this foreground preview with Ctrl-C.
```

- Decision brief: `http://127.0.0.1:3210/design/decision-brief`
- Evidence workspace: `http://127.0.0.1:3210/design/evidence-workspace`
- Baseline: `http://127.0.0.1:3210/`
- Append `?packet=supported-pilot` or `?packet=missing-evidence` to any route; quality-regression is default.

Pinned baseline checkout `/Users/felipefurtado/Projects/ai-investment-lab-design-baseline` uses the same commands with port `3211`. Disposable QA contexts protect browser drafts; the separate origins protect the original preview's storage. Alternatives share the design origin's explicit local drafts. No credentials/private bundle/runtime state imported. Do not run build and dev concurrently in one worktree.

## Verification and feedback checkpoint

- Functional verification: `npm ci --prefix web` and `npm run doctor` passed; `npm run check` passed all canonical and evaluation validity expectations. `npm run verify -- --scope web` passed typecheck, production build and **113 tests** (107 inherited +6 focused design checks), no failures. Local summary `.artifacts/verification/2026-12-02T06-03-44.005Z-abe4d81b/summary.json` records the candidate fingerprint before these final documentation notes. Final committed-candidate CI is linked in the draft PR.
- Focused checks cover both widths/directions, exact m4 source/keyboard return, 940/960 observed versus 960/1000 eligible with40 unresolved, missing work, scoped support, case-specific unsaved rationale and authored packet-bound exports. Existing draft concurrency, stale response, failures and boundary coverage remains passing. Ordinary verification uses controlled providers only.
- Rendered review: independent baseline and two stable candidate passes completed; R1 gap fixed, R2 scope/evidence disclosure restored and checked across all three cases/both widths. Production captures and indices under `.artifacts/design/B11A/final/` supplement the reviewer artifacts. Earlier candidates remain in Git and local captures. No design score or user-effectiveness claim.
- Human feedback: **pending Felipe review**. No participant observation was fabricated. Stop here; no Phase B implementation or B09/retrieval resume.
- Public-safe local review ZIP contains only screenshots, a concise index/walkthrough and source/capture provenance. Runtime logs, campaign output, private assets, evaluator labels and credentials are excluded. Exact deliverable path is reported in the delivery message.

No dependency/lockfile, shared domain/server contract, model prompt, campaign or policy was changed. Generated Next development instructions and temporary preview-test output were retained under ignored artifacts rather than added as project instructions. Native Sol hooks were not reconfigured or initialized here.


## Superseding connected application — December 2, 2026

Current source: `AI_Investment_Lab_Design_Direction_Codex_Handoff (2).md` (SHA256 `5c293b910f392dd4ab24e31723fad613b06ebe30a1e5af81cae700823b7b4c20`) and complete `AI_Investment_Lab_Design_Reset_Concept.html` (`c0de65e1e1f1042f8cc939c042b002dde5314c219180f8c5d8a312c08226d5db`), both in Downloads. Preserve the actual clean design candidate `9740ca4daa492db0140cbc8117b341c2730ec44f`, rather than resetting to an earlier anchor. New isolated worktree `/Users/felipefurtado/Projects/ai-investment-lab-connected`, branch `codex/connected-design`. PR #7 and its six draft parents stay unmerged. Original dirty next-env file and previews 3210/3211 remain untouched; new preview owns 3212 and serialized verification owns 3105.

One integration owner, two concurrent bounded workers, no nested delegation:

| Actual agent | Exclusive implementation ownership |
| --- | --- |
| `connected_presentation` | `web/components/journey/presentation.tsx`, `web/app/journey.css` |
| `connected_verification` | `web/tests/journey.spec.ts`, ignored coverage evidence |
| Lead | Workspace state integration, navigation/default and retained review route, shared contracts, existing suite routing, instructions/spec/task, dependency preparation, Git, builds/ports and final verification |

Read-only integrated/rendered review reuses a helper slot after implementation. Shared records, canonical data, calculations, server/provider, campaign and locks are not replaced. The default application becomes the connected journey; `/review` retains the original evidence-first interface and provider lifecycle for regression coverage. `/design/*` preserves Phase A alternatives. New root-route tests exercise the integrated presentation/state boundary as well as the retained suite's deeper persistence/concurrency/live fault cases. This partition is explicit; a legacy pass alone is not connected-design acceptance.

Applied the handoff's community guidance by reading the actual complete sources, without installing either skill or a framework: [Ramp v1.0.0](https://github.com/goharabbas321/zeoel-framework/blob/main/all-skills/design-skills/skills/ramp/SKILL.md), matching Git blob `2d7040523cdfe80078e4ae863a131fb718856f04`, and [UI Polish / make-interfaces-feel-better](https://github.com/affaan-m/ECC/blob/main/skills/make-interfaces-feel-better/SKILL.md), matching `e589f3f30312ac4e522dfbdd3e592862f69fd008`. Neither is installed locally; exact fetched copies are ignored under `.artifacts/design/connected/guidance/`. Use neutral surfaces, dark readable text/focus, restrained lime, 4px spacing and responsive comparisons. Reject the source's low-contrast text, rigid 1920px base and default motion. Frontend Development Patterns is excluded; no extra skill activation is claimed.

Acceptance: first-view purpose/request/assessment, all three scoped cases, exact source inspection, edited/unknown/invalid scenarios, a readable brief updating from human inputs, explicit protected adoption, preserved per-case drafts/navigation, bound JSON export/history and changed-input protections. Inspect desktop/narrow actual renders and independent findings. Keep functional checks, agent rendered review and actual human feedback separate. Live stays disabled; no counting/generation requests, B09 replay, retrieval, merge or deployment.


### Connected delivery and observed acceptance

[Draft PR #8](https://github.com/FelipeF2310/ai-investment-lab/pull/8), branch `codex/connected-design`, stacked on PR #7. Application implementation `41e268f`; reviewed corrections `d038c134bec8b341c120dfe79f125ab9da05208a`. Later documentation delivery commits do not change the inspected application. The default route is fully connected; no downstream screen in this selected journey uses an unstyled inherited presentation. Earlier routes remain intentionally historical.

- **Functional verification:** locked offline `npm ci --prefix web` and `npm run doctor` passed. Clean `d038c13` passed the full harness: **53 root tests**, canonical/evaluation validity fixture checks, TypeScript, production build and **125 web/browser tests** (113 retained + 12 connected root tests), no failures/skips. Exact summary `.artifacts/verification/2026-12-02T17-26-06.281Z-22567ca0/summary.json`, clean source before/after. Command: `CORPUS_PYTHON=/Users/felipefurtado/Projects/ai-investment-lab/.artifacts/b09-assets/venv/bin/python npm run verify -- --scope full`. Local Node 26.7.0 meets the minimum; CI uses Node 24. Final delivery CI belongs to the PR, separately from this local code check.
- **Resolved environment blocks:** the first full attempt failed the parser prerequisite (52/53 root passed), preserving `.artifacts/verification/2026-12-02T17-23-49.126Z-3ef1b2e1/`. Reusing the documented existing interpreter confirmed pinned pypdf 6.21.4. The next run passed root/fixtures/type/build but was blocked by macOS browser sandbox permissions, retained at `2026-12-02T17-24-40.854Z-3d38648b`. The approved rerun passed fully. No required local check remains blocked; no dependency or test was removed to pass.
- **Rendered review:** independent `connected_reviewer` had read-only source ownership and only ignored `.artifacts/design/connected/independent-review/**` writes. It inspected code and actual production renders for all three cases, four views, two widths (24 states), six exact-source/Escape/focus interactions and six bound exports on both `41e268f` and revised `d038c13`. Zero application-provider dispatches, page errors or page-wide overflow. Report: `independent-review/review.md`; first and revised evidence retained separately.
- **Consequential fixes:** mobile comparison now explicitly labels Outcome coverage rather than presenting two ambiguous percentage pairs; evidence counts/coverage and narrow brief table use 14px text; inherited header spacing is removed (60px desktop, about 44px narrow); default brief instructions are concise with persistence details disclosed separately. Added coverage checks protect the mobile label and evidence text size. No consequential correctness defect remains identified by the bounded review.
- **Human feedback:** Felipe’s earlier rejection and request for orientation informed this implementation. There has been **no actual human walkthrough or acceptance of this integrated version**. The mobile brief stacks below the form and navigation scrolls away on long narrow pages; this is the meaningful review tradeoff. Formal accessibility, assistive-technology, physical-device and cross-browser studies are not claimed.

Final public screenshots: `.artifacts/design/connected/final/`, 48 captures at 1440×900 and 390×844. Lead inspected real opening/evidence/source/scenario/decision renders and downloaded six JSON records. Captures use the clean `d038c13` application; capture index records case/URL/width and zero provider requests/page errors/overflow. The local illustrated review package includes only public screenshots and review notes, not private assets, raw execution outputs, campaign data or evaluator labels.

Preview remains at `http://127.0.0.1:3212/`; append `?packet=supported-pilot` or `?packet=missing-evidence`. Start from the connected worktree with `npm run build --prefix web` then `REVIEW_LIVE_ENABLED=false npm run start --prefix web -- --port 3212`; stop the foreground process with Ctrl-C. Do not build concurrently with that preview. Historical previews 3210/3211 remain untouched. Explicit saves belong to their browser origin; isolated automation contexts do not overwrite Felipe’s drafts.

Preservation verified by before/after file digests: all 112 canonical campaign files, extraction index/reconciliation and the original dirty `web/next-env.d.ts` bytes are unchanged. B09’s exact pause/resume record remains intact: PR #6 delivery `1c998f0`, actual model source `7c50ae8`, 34/200 requests, $0.832152 reservations and $0.375252 usage estimate; no model calls or replay. After design review, resume formal scoring of preserved captures and actual B09 human walkthroughs, then the broader retrieval/comparison backlog. GPT-6 Pro cross-session connection remains unconfigured. No merge or deployment.
