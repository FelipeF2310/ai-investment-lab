# <Task ID>: <observable outcome>

**Status:** queued / in progress / review / done / blocked

**Lead:** <one accountable agent or person>

**Base:** <commit SHA and existing working-tree changes>

**Requirements:** <backlog/requirement IDs and relevant specification links>

Use this file for a coordinated or multi-session task. Small changes can put the same essentials in the task prompt and completion message. Replace placeholders; do not fabricate evidence to complete a field.

## Intent and scope

Who benefits, what behavior changes, and why? Name the concrete failure or missing capability. State the boundaries of this slice and the existing behavior to preserve. Record any consequential product decision in the authoritative specification.

## Ownership and dependencies

| Work product | Owner / mode | Writable paths | Dependency or handoff |
| --- | --- | --- | --- |
| <bounded outcome> | <lead/builder or read-only reviewer> | <exclusive paths or none> | <contract/version/observation needed first> |

Name the shared-state owner. Use serial edits for overlapping files. If separate writable sessions are needed, name their worktrees/branches; the lead integrates and verifies the combined candidate. Do not infer isolation from agent names.

## Acceptance

| Required behavior | Failure that must be detectable | Observable proof |
| --- | --- | --- |
| <user/developer outcome> | <specific bad variant> | <test, browser step or measured observation> |

## Execution and limits

- Read: <only the relevant current files>.
- Baseline and required verification: <exact commands, scope and selected journeys>.
- Relevant boundaries: <secrets, policy, untrusted input, provenance, state or evaluation exposure>.
- External calls and side effects: <what the existing task authorizes; unresolved provider/budget if relevant>.
- Stop or redirect: <concrete blocker or new evidence that changes the approach>.

## Handoff / completion record

- **Changed:** <resulting behavior and paths or commit>.
- **Candidate identity:** <commit and working-tree fingerprint from the verification report>.
- **Checks actually run:** <command, scope, outcome, report path or CI URL>.
- **Acceptance demonstrated:** <evidence tied to the rows above; distinguish software, live model and human evaluation>.
- **Review findings:** <reproduction/evidence, disposition and remaining risk>.
- **Unverified or blocked:** <what did not run and the reason; never convert it into a pass>.
- **Next dependency:** <smallest useful next action or none>.

Complete after integration. If the candidate changed after verification, rerun affected checks and update the evidence. Do not request or retain hidden model reasoning; keep observable inputs, actions, outputs and checks.
