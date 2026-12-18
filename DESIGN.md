---
version: alpha
name: AI Investment Lab
description: A connected review from proposal to a human decision.
---

## Overview

Follow the meaning and sequence in `@docs/02_experience_spec.md`: Overview → Evidence → Value scenario → Decision brief. First explain the product, workflow and request; numerical analysis is directly accessible. Distinguish Decision requested, Current assessment and Your decision. All three cases use canonical evidence and shared calculations.

## Colors

`@web/app/journey.css` scopes the connected application’s semantic tokens: white working surfaces, a pine navigation rail (`#102E29`), dark text and restrained lime (`#EBF123`) for primary actions and the current step. Use high-contrast focus on each surface. Pair each assessment with text and an icon. Use warm orange for a regression, amber for missing evidence, green for scoped support and a neutral surface for live review. Avoid generalized trust badges. Historical routes retain `@web/app/tokens.css` / `@web/app/design.css` for comparison.

## Typography

Serve the Latin variable subset of Inter locally from `web/app/fonts` with a system fallback. The [license](web/app/fonts/Inter-OFL.txt) accompanies the font. Body 16px, regular task labels at least 14px, smaller type only for secondary metadata. Balanced headings, tabular numbers and explicit units. Use readable responsive sizes, not the reference skill’s 61px heading/1920px base.

## Layout

Persistent journey navigation and case selector; compact navigation on narrow screens. Overview gives purpose, proposal and assessment before tables. Evidence pairs baseline/candidate with denominators and coverage. Scenario places editable assumptions beside qualified results. Decision places human fields beside a readable brief. Narrow screens stack meaningfully, preserving sources and material limitations.

## Elevation & Depth

Flat working surfaces and thin separators. A native modal source drawer overlays the page, preserves exact text/version/context and returns focus on Escape/Close. No ornamental cards or decorative metrics.

## Shapes

Use 8px radii on ordinary controls and 14px on larger paired surfaces. Keep generous hit targets. The wordmark and the desktop Overview diagram share a stack of review papers. Keep it out of the working views and omit the diagram at 980px and below. No agent avatars or decorative AI branding.

## Motion & Micro-interaction

Content is immediately visible. Quiet hover/focus feedback, explicit transition properties and reduced-motion support. Keep browser-native controls and field errors. Preserve guarded saves, explicit restore/undo, protected recommendation adoption and honest persistence failures.

## Voice & Content Strategy

Context first; consequential limitations stay visible. Positive support remains scoped. Observed quality differs from outcome coverage; capacity value differs from cash savings; unknown differs from zero. An authored assessment is separate from a human decision. Typing updates the brief without calling AI. Save and JSON export descriptions must match actual behavior.

## Components

`@web/components/journey/presentation.tsx` owns the connected visual composition. `@web/components/review/workspace.tsx` retains the existing state/calculation/draft/export engine and explicit adoption. Reuse source/error/status primitives; do not duplicate domain arithmetic or import evaluator labels.

For the portfolio pass, use [Meta Astryx’s Stepper, ProgressBar and Banner specifications](https://github.com/meta/astryx/tree/ceb644a3c1c8a4dd3210f90dc8db9dbda5d58c2d/docs/specs/components) as interaction references. Keep stage indicators separate from labels, expose a named download value only when known and reserve alerts for actionable failures. Native elements and the existing tokens cover these needs without a second component library.

## Do’s and Don’ts

- Do inspect actual desktop/narrow renders, keyboard sources, forms and exported identity.
- Do carry exact evidence, missingness, assumptions and qualifications into the brief.
- Do preserve current human work on view/case switches and require deliberate replacement.
- Do not treat agent review, software checks or a design reference as human acceptance.

Guidance: adapted community [Ramp v1.0.0](https://github.com/goharabbas321/zeoel-framework/blob/main/all-skills/design-skills/skills/ramp/SKILL.md) and [UI Polish](https://github.com/affaan-m/ECC/blob/main/skills/make-interfaces-feel-better/SKILL.md), with exact source identities in [B11A](tasks/B11A_design_directions.md). Product meaning takes precedence over presentation rules. Frontend Development Patterns is excluded. The December visual refresh used the project-local Impeccable polish guidance. The application has no runtime dependency on that tooling. Historical Phase A alternatives remain at `/design/decision-brief` and `/design/evidence-workspace`; `/review` preserves the earlier working interface.
