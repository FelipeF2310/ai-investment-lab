# Builder handoff

Copy the message below into your coding assistant with this entire folder available. The message starts the build; it does not replace the product brief and contracts.

---

Build the first vertical slice of AI Investment Lab from this foundation.

First read `AGENTS.md`, `docs/01_product_brief.md`, `docs/02_experience_spec.md`, `contracts/CONTRACT.md`, `docs/03_system_design.md`, `docs/05_build_backlog.md`, and `docs/11_feature_intake.md`. Inspect `design/wireframe.html`, `data/demo/quality-regression.json`, and the shared `core/` modules. Run the existing checks before editing. Incorporate any additional user requirements into the relevant specification and backlog; the initial scope can be changed explicitly.

The product helps an AI PM decide whether to expand, revise, retain or further test an AI-assisted administrative case-summary workflow. Use three stages: Review evidence, Test assumptions, Record decision. Start with the quality-regression scenario and complete that path before adding features.

Use React and TypeScript. If there is no existing web application, read `web/README.md` and scaffold Next.js App Router in `web/`; if the current builder already supplies a suitable web stack, preserve it and implement the same server boundary. Reuse the foundation's domain functions and contracts. Keep the foundational tests runnable. Document the actual web commands and add its checks to CI once the application exists.

Implement B01–B03 first: the decision context, subgroup comparison, source inspection, and clear distinction between deterministic checks and authored example interpretation. Then implement B04–B07: one server-side evidence-review model adapter, structured output validation, at most one targeted correction after specific feedback, economic sensitivity using shared calculations, and a local human decision record/export. Preserve progress after errors.

The central AI task is: given the investment claims and approved evidence packet, identify material gaps or contradictions, cite existing source spans, and explain what evidence could change the decision. Keep credentials, fixed policy, and trusted run metadata on the server. Use direct packet context first; do not add a vector database, multiple agents, training, or portfolio optimization without a measured need.

Keep example mode explicitly labeled. Do not claim authored findings are AI-generated. Do not hardcode live results based on packet IDs or read `evaluation/expected.private.json` for application behavior. Do not expose evaluation files in the app. Use development cases for iteration; leave candidate acceptance cases for a separately managed assessment.

When a model connection is not configured, keep the interface usable in explicit example mode and state that live review is unavailable. Never silently substitute an example after a live call fails. Do not make paid model calls merely to populate a decorative screen.

Use the real source spans, explicit missing-data behavior, policy checks, and separate capacity-value scenario. No invented confidence score, financial result, real Humana data or deployment claim. Preserve all three demo cases and the evidence behind every displayed finding.

At each completed ticket, report what changed, how its acceptance condition was checked, and the remaining limitation. Finish one complete regression path before broadening scope. Show actual evaluation results only after running the agreed protocol.

---

After the first path works, continue with the ordered backlog. The foundation makes routine product decisions concrete, so clarification should be reserved for a genuinely consequential conflict or unavailable capability.
