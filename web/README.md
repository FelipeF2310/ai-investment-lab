# AI Investment Lab web application

React + TypeScript + Next.js App Router. The case selector serves approved synthetic `quality-regression`, `supported-pilot` and `missing-evidence` packets with explicitly authored reviews. Optional live review uses the server-side OpenAI Responses adapter. Actual execution and its remaining acceptance conditions are recorded in the [current task](../tasks/THURSDAY_DELIVERY_2026_12_03.md); ordinary browser runs keep `REVIEW_LIVE_ENABLED=false`. See the [verification map](../docs/13_verification_map.md#optional-live-review) for explicit configuration and call limits.

From this directory, using Node 22+ (24 recommended):

```bash
npm ci
npm run dev
```

Open http://127.0.0.1:3000. Production: `npm run build` then `npm run start`.

```bash
npm run typecheck
npm run build
npx playwright install chromium
npm test
```

The Playwright suite starts an isolated production server at `127.0.0.1:3105` and stops it afterward. Run a fresh build after application changes. In Linux CI, install with `npx playwright install --with-deps chromium`. Formatting: `npm run format`.

## Implemented

- Overview followed by Evidence, Value scenario and Decision brief, with persistent decision context, shared quality/coverage/human-work/policy results and exact source inspection.
- Shared economic calculations, unknown/invalid states and preserved stage edits.
- Human action/rationale/follow-up, explicit browser-local save/restore/clear and JSON export. Restored drafts require current version bindings and re-save. Edits invalidate prepared exports. Storage failure permits export without claiming persistence.
- Allowlisted server loader; unavailable state for unknown packets and error boundary for validation/loading failure.

## Structure

- `app/page.tsx`: server entry point; only the three approved packet identifiers and matching versions are accepted.
- `lib/server/reviews.ts`: `server-only` allowlist, standards/domain validation, version check and content digest. `schema-boundary.ts` compiles fixed 2020-12 schemas with Ajv and date formats.
- `lib/domain/index.ts`: typed adapter to root `core/index.mjs`; no duplicated domain arithmetic or gates.
- `components/review/case-navigator.tsx`: bounded per-case sessions; inactive views leave the DOM, preserving in-memory edits without duplicate IDs. Switching cancels pending live requests and invalidates waiting saves; explicit local save/restore remains required across reloads.
- `lib/domain/decision.ts`: local record validation and binding; restores only input fields, recomputes derived values. `draft-storage.ts` coordinates native browser locks, revision conflicts, bounded waits, history and explicit draft states.
- `components/review/`: workspace and native modal source drawer.
- `tests/review.spec.ts`: browser workflow, accessibility interactions, concurrency and failure cases against the production build. `tests/boundary.spec.ts`: schema, binding, transitions, history and token contrast checks.

The root package remains dependency-free and its canonical schemas, fixtures, domain code and wireframe are retained. Evaluation assets are neither application imports nor public files. The local draft is editable browser storage, not an immutable audit or authorization system. Unsaved edits survive stage navigation; save explicitly before reload.

## Live review and remaining evidence

`app/api/review/route.ts` delegates to a bounded server lifecycle. `lib/server/approved-packet.ts` loads the selected approved packet and fixed policy from source-only imports; live provider context excludes authored reviews and evaluation labels. Shared request/result types and response validation live in `lib/domain/live-review.ts` and `live-response.ts`. The UI keeps live request state separate from decision/draft state and rejects superseded completions.

Provider calls are disabled by default. Next.js reads local configuration from `web/.env.local`; the Playwright driver forces live execution off even if credentials exist. Tests inject deterministic providers or intercept browser responses. B04/B05 has an inspected actual smoke, and B08 supplies three-case navigation. The separate offline document runner now extracts, retrieves and reviews approved local sources; its actual development and incomplete assessment results retain their candidate identities in the current task. The browser's supplemental document panel only loads selected historical recordings with source inspection and a separate bound export; it does not dispatch a document review. It is unavailable by default and requires the ignored local manifest plus `AIL_LOCAL_DOCUMENT_RECORDINGS=true`. Private sources are never public assets. Broader model/user evaluation and deployment remain open or outside scope.

Visual implementation guidance lives in [DESIGN.md](../DESIGN.md), linked to the existing experience specification. No model or agent framework was added. Browser-local writes require Web Locks; unsupported/busy storage offers export instead. Saved history can exhaust browser quota, at which point the app preserves edits and offers export. Clearing the stored draft also clears its local history. Old drafts without a matching content digest are not automatically restored.


## Development preparation

From this directory, `npm run prepare:evaluation` invokes the separate `evaluation/playwright.config.ts` driver. It reuses Playwright only to load TypeScript and execute a controlled preparation entry point; no browser/server or provider call is involved. The normal `npm test` suite verifies the runner's boundaries alongside application tests. The capture contract lives in `lib/domain/development-evaluation.ts`; preparation is not actual B09 evaluation. See [the preparation materials](../evaluation/preparation/README.md).
