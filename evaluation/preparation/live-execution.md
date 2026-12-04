# Genuine evaluation capture and campaign accounting

The canonical-packet campaign uses `gpt-6.2-sol`, explicit medium reasoning and Standard/default tier. The user's existing cumulative **$10 / 200 total provider requests** authorization is recorded in `evaluation/campaign.v1.json`. Counts, generation, corrections and failures share that ceiling. This is not a spending target. Migration from PR #5's mini configuration occurred before the first actual ledger/request; historical task records remain historical. No new allowance was created.

From the repository root, with locked web dependencies:

```sh
# Configure REVIEW_MODEL_API_KEY only in ignored root .env.local.
# Keep REVIEW_LIVE_ENABLED=false. Do not paste the key into chat.
npm run evaluate:live -- preflight
npm run evaluate:live -- status
# Optional, explicit evidence-transmitting, one-request probe; no generation:
npm run evaluate:live -- readiness-count
# After full software verification, with credentials:
npm run evaluate:live -- smoke
# Only after inspecting and recording the actual smoke's consequential citations:
npm run evaluate:live -- development
```

`preflight` and `status` are offline. `status` writes a source/configuration/ledger-bound diagnostic under `.artifacts/cli-handoff/` for completion reporting; it is not another spending ledger. `readiness-count` transmits the synthetic effective input to the count API, records a request slot, and never generates. Smoke/development each count every generation attempt afresh; an earlier readiness count is not cached. The wrapper loads root `.env.local` without printing values and reuses the installed Playwright TypeScript loader without browser launch or retries. Ordinary verification and `prepare:evaluation` remain controlled and credential-independent.

## Exact input and accounting

One immutable payload contains the requested model, messages/evidence, instructions, reasoning and full structured-output schema. Its supported projection goes to `POST /v1/responses/input_tokens`; generation-only `store`, `max_output_tokens` and `service_tier` remain bound by the payload digest but are omitted from counting. Invalid, failed, stale, mismatched or over-20,000 counts prevent generation. Corrections change input and require a new count. No truncation or byte-bound approximation is used.

The provider documents counting as free; it still consumes the campaign request ceiling. Standard Sol prices are $2/M input and $10/M output. Before generation, the journal durably reserves counted input at that rate plus the full 4,000-output-token allowance (including reasoning). Maximum reservation is $0.08. No paid tools, explicit cache-write features, model fallback or network retries are selected. Input counting and generation share the existing 30-second per-review deadline, with at most two generation attempts.

Sources: [Sol model and pricing](https://developers.openai.com/api/docs/models/gpt-6.2-sol), [count parameters](https://developers.openai.com/api/reference/resources/responses/subresources/input_tokens/methods/count), [free input counting](https://help.openai.com/en/articles/4936856-understanding-and-counting-tokens).

## Durable evidence and failure behavior

All batches use ignored `evaluation/runs/campaign-felipe-ail-2026-12-01/`. Never reset this directory or change campaign ID to regain allowance. `owner.lock` grants one process ownership; crashes require diagnosis, not automatic lock removal. The immutable campaign header must match current configuration; a pre-existing incompatible ledger fails closed and requires an attributable migration. This slice found no previous actual ledger.

Every count and generation gets an immutable, fsynced reservation before dispatch and observation afterward. Count records retain payload digest, exact token count, timestamp and safe request ID; generation records retain requested/returned identity, output and usage. Trial intents preserve exact packet, binding and source identity. Counts and generations are separately reported alongside total requests, committed microdollars, usage estimates and unknown-usage reservations. Full reservations remain committed even when usage is known. Unknown usage is never zero; uncertain count outcomes and unknown generation usage block later dispatch until explicitly reconciled.

The narrow `reconcile-count call-NNN [--apply]` operation diagnoses an already-settled failed free count. Without `--apply` it reads only; neither mode loads credentials or dispatches a request. Apply acquires the existing canonical campaign lock and appends one exclusive, hash-bound `reconciliations/call-NNN.json`. It requires the original trial deadline to have elapsed, all pending observations to have settled, no accounting violation, no usable count/HTTP result and no generation linked to that failed count. A generation request, missing observation, changed original bytes, foreign configuration, symlink or invalid receipt is rejected. The original trial is permanently abandoned, including after reopening the ledger.

This disposition establishes that the failed free operation cannot produce a billable generation or reusable token count through this runner. Its provider outcome remains **unknown**; no HTTP response, token count or invoice evidence is invented. `unknown_count_outcome_ids` preserves that history, `reconciled_count_dispatch_ids` records the explicit disposition, and only a validated receipt removes the accounting blocker. Request counts, estimates, reservations and batch claims do not decrease or change. Unknown generation usage remains blocked. No batch is retried or renamed by this command; any subsequent targeted work needs its own attributable candidate and existing execution gates.

Any actual input-usage mismatch, malformed usage, excess output or unfamiliar returned model preserves the observation and stops subsequent requests. Only the documented alias `gpt-6.2-sol` is currently accepted; there is no invented dated snapshot. Safe diagnostics retain HTTP category/status, allowlisted error code/type/parameter and validated request ID. Arbitrary exception/provider messages and credentials are omitted. Timeout does not prove provider billing stopped. Estimates are not invoice-confirmed spending.

Batch claims prevent blind replay. Source changes preserve captures but invalidate comparison. Interrupted/failed runs retain partial observations and unresolved/unattempted trial identities. A failed first smoke stops the development batch. Any later targeted rerun must have an explicit attributable assignment under this same allowance; this command does not silently create one.

## Smoke inspection and development

The first smoke is quality-regression. A ready schema/reference/policy result is not semantic support. Local `smoke-inspection.json` must bind the genuine successful capture's batch/trial IDs, capture digest, full current packet/policy/configuration binding and source identity, with `status: "supported"` and consequential claims, source references and judgments. Inspect aggregate quality, complex-case regression, recommendation scope, complete human work, economic assumptions and useful next evidence. Developer inspection is integration evidence, not a fabricated participant result.

Only after that gate does development load D01–D18. Only packet data reaches the model; family/description metadata, authored answers and evaluator labels are excluded. Policy/calculations are rebuilt. D10/D18 reject before counting or generation. Acceptance cases remain reserved. Smoke plus 16 valid development reviews use at most 34 generations and 34 counts before extra readiness probes, subject to remaining cumulative request/money limits. Preserve partial failure and unresolved output; no actual semantic score or human result is manufactured.

Controlled tests inject both count and generation transports and label captures `controlled`. They test exact accounting, deadlines, corrections, invalid-input zero requests, model identity, diagnostics and completed-stage reporting. Controlled on-disk gate fixtures are explicitly test artifacts, not model evidence. Actual B09 scores and human walkthroughs remain open.

## Attributable document repair cycles

The follow-up document commands `targeted-smoke` and `targeted-development` reuse the document executor, exact counting, canonical ledger, full verification and cited-claim gates. The fixed ignored `targeted-execution.json` pins the original study's raw SHA-256 and prior actual capture bytes. Only their context objects enter the new requests; old outputs, evaluator labels and unattempted reserved sources are excluded. New trial IDs, prompt/configuration binding and explicit regression labels preserve attribution.

Each cycle has a distinct immutable study and smoke/development claim. Only cycles 1 and 2 exist, with one smoke and at most two regression reviews each: six reviews / twelve generations / twenty-four counting-plus-generation requests maximum, additionally bounded by remaining campaign capacity. The second cycle needs a different verified source and a new inspected smoke. No command clears an existing claim or changes the original study. A review still allows one correction within 30 seconds, 20,000 input and 4,000 output tokens per attempt. Actual results and current totals are recorded in the Thursday task; the ceilings are not targets.
