# AI Investment Lab web application

React + TypeScript + Next.js App Router. This first path uses the approved synthetic `quality-regression` packet and an explicitly authored review. No live model is connected.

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

- Three stages with persistent decision context, shared quality/coverage/human-work/policy results and exact source inspection.
- Shared economic calculations, unknown/invalid states and preserved stage edits.
- Human action/rationale/follow-up, explicit browser-local save/restore/clear and JSON export. Restored drafts require current version bindings and re-save. Edits invalidate prepared exports. Storage failure permits export without claiming persistence.
- Allowlisted server loader; unavailable state for unknown packets and error boundary for validation/loading failure.

## Structure

- `app/page.tsx`: server entry point; only the approved packet identifier is accepted.
- `lib/server/reviews.ts`: `server-only` allowlist, standards/domain validation, version check and content digest. `schema-boundary.ts` compiles fixed 2020-12 schemas with Ajv and date formats.
- `lib/domain/index.ts`: typed adapter to root `core/index.mjs`; no duplicated domain arithmetic or gates.
- `lib/domain/decision.ts`: local record validation and binding; restores only input fields, recomputes derived values. `draft-storage.ts` coordinates native browser locks, revision conflicts, bounded waits, history and explicit draft states.
- `components/review/`: workspace and native modal source drawer.
- `tests/review.spec.ts`: browser workflow, accessibility interactions, concurrency and failure cases against the production build. `tests/boundary.spec.ts`: schema, binding, transitions, history and token contrast checks.

The root package remains dependency-free and its canonical schemas, fixtures, domain code and wireframe are retained. Evaluation assets are neither application imports nor public files. The local draft is editable browser storage, not an immutable audit or authorization system. Unsaved edits survive stage navigation; save explicitly before reload.

## Next slice

Implement B04/B05 with a real server-side model adapter, trusted provenance, bounded repair and distinct failure states. Extend the record to preserve original/revised live outputs. Add the other application packets in B08, then run development/model/usability evaluation. No deployment or remote publication is part of this change.

Visual implementation guidance lives in [DESIGN.md](../DESIGN.md), linked to the existing experience specification. No model or agent framework was added. Browser-local writes require Web Locks; unsupported/busy storage offers export instead. Saved history can exhaust browser quota, at which point the app preserves edits and offers export. Clearing the stored draft also clears its local history. Old drafts without a matching content digest are not automatically restored.
