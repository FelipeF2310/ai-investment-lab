# Genuine evaluation capture and campaign accounting

This is the offline canonical-packet execution path. `npm run prepare:evaluation` remains controlled and credential-independent. The public `/api/review` allowlist still contains only the three approved application cases; development fixtures enter through a validated internal seam that rebuilds policy and calculations.

From the repository root:

```sh
npm run evaluate:live -- preflight
npm run evaluate:live -- smoke
npm run evaluate:live -- development
```

Only the latter two commands may dispatch. The wrapper loads the root, Git-ignored `.env.local`; configure `REVIEW_MODEL_API_KEY` there, never in chat, source, or result files. The campaign pins model, standard service tier, no reasoning effort, timeout and output limit itself. Do not enable the application's interactive endpoint to run untracked campaign calls. The explicit command uses the existing Playwright TypeScript loader without a browser, test retries, or test cases; ordinary verification never calls this entry.

Felipe authorized the single campaign's cumulative **$10 / 200 dispatched-call ceilings**, including failures and corrections, on 2026-12-01. The checked-in `evaluation/campaign.v1.json` records this authorization. It is not a spending target. Actual dispatch also requires credentials and a verified conservative input bound. At implementation time, the candidate UTF-8 payload-byte bound plus 1,024 envelope tokens is **22,150** for the initial smoke, above 20,000, and the provider framing guarantee is unverified. The configuration therefore remains fail-closed. Do not merely flip `verified` to true or truncate evidence: establish a sound accounting method and rerun controls first. No genuine model observations exist from these checks.

## Local persistence and budget behavior

All paid campaign batches share `evaluation/runs/campaign-<campaign_id>/`, which is ignored. Never create a fresh ledger to reset remaining allowance. `campaign.json` freezes authorization, prices and accounting configuration. `owner.lock` grants one process dispatch ownership; it is exclusively created, and a crash leaves the lock for explicit diagnosis. Removing a stale lock is not permission to repeat a call.

Each batch freezes case/trial assignment, source revision/dirty fingerprint, safe configuration and pricing before dispatch. Every trial has an immutable intent containing the exact packet and request binding. Every provider attempt gets a persisted, fsynced reservation before dispatch and an immutable output/error observation afterward. An interruption between those points is a possibly dispatched, unknown-cost call. It counts against both ceilings and blocks further dispatch until reconciled. Partial JSON, unexpected ledger files, changed campaign settings, duplicate attempts and concurrent owners fail closed.

The ledger uses integer microdollars, retains the full reservation even when usage is known, and separately reports usage-derived estimates. Unknown usage never becomes zero or frees its reservation. At the pinned rates, the 20,000-input/4,000-output cap reserves at most $0.033 per call. Usage exceeding its bound and malformed usage are retained before subsequent calls are blocked. Invoice-confirmed spending is always null unless independently reconciled; calculated estimates are not a provider invoice guarantee.

No automatic retries, substitutions, judge calls or embeddings are implemented. The existing engine permits one eligible targeted correction and one shared 30-second deadline. The wrapper persists each initial/correction output separately while the engine retains paired validated attempts. Timeout or abort does not establish that provider billing stopped. Oversized inputs produce explicit zero-dispatch block records without silently shortening sources.

A changed/unavailable source identity after execution preserves the result and marks the frozen comparison invalid. An interrupted batch retains intent, reservations, observations and any completed results; its remaining trial IDs are recorded when possible. A crash before a result file is recoverable from the plan and dispatch journal. Smoke and development group claims are exclusive: this entry refuses accidental repeat/resume. Attributable targeted reruns need an explicit later group assignment using the same ledger, not deletion of prior evidence or a new allowance.

## Smoke inspection and development

The first genuine smoke is quality-regression. A structurally ready result alone does not unlock development. A local `smoke-inspection.json` must bind the genuine successful capture's batch ID, trial ID, capture digest, full current packet/policy/configuration binding and current source identity, record `status: "supported"`, and retain inspected claims with source references and judgments. This is a human/lead assessment, not a machine proof of semantic support. Controlled captures cannot satisfy the gate. Inspect all consequential claims, including subgroup regression, aggregate improvement, action scope, work versus economic assumptions and the next-evidence request.

Only after that gate does the development command load D01–D18. It copies only each selected `packet`, discards family/description metadata, validates it, and rebuilds trusted calculations. D10/D18 are local rejections with zero dispatches. Acceptance cases, authored reviews and evaluator answers are never imported by this runner. Provider/runtime failure stops the batch; unresolved checked output is preserved as a failed evaluation observation rather than hidden. No actual semantic score or human task result is fabricated.

Controlled tests inject a provider only through the internal test function and label every such capture `execution_mode: "controlled"`. They exercise reservations, interruption, repair, source identity, secrecy and persistence. Their shortened test instructions do not change the live prompt. These records are software evidence only.
