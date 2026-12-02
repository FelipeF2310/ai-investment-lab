---
version: alpha
name: AI Investment Lab
description: A restrained evidence-review workspace for an AI product manager.
---

## Overview

A decision review, not an AI dashboard. Preserve the existing three-stage journey and its behavior in `@docs/02_experience_spec.md`. This file is a concise implementation reference for visual consistency; it does not replace that specification.

## Colors

Use the semantic CSS variables in `@web/app/tokens.css` as the value source. Canvas/surface separate working areas; text/muted distinguish hierarchy; action/focus identify controls; danger/warning/success describe specific conditions with visible words. Teal is the primary action color. No generalized “trusted” or “verified” badge.

## Typography

System sans-serif, 16px body, at least 14px for task-critical labels, counts and source controls. Reserve smaller text for secondary metadata. Use tabular numerals for comparisons and explicit units. Keep narrative text near 70 characters per line. Headings introduce the decision and material finding without a marketing hero.

## Layout

Evidence occupies the wider column; recommendation and next evidence use a narrow supporting column. Stack on narrow screens. Keep overflow inside labeled table regions. Use spacing tokens and thin separators, not a grid of decorative cards. The selected source span appears first in the drawer, with other spans retained as context.

## Elevation & Depth

Flat working surface. Only the modal source drawer overlays the workspace, using the overlay token. Its backdrop communicates modality; it does not hide or replace evidence state.

## Shapes

Small control radii and straight table boundaries. Avoid decorative blobs, agent avatars and ornamental AI marks. Preserve the existing plain product wordmark.

## Motion & Micro-interaction

No animated progress or staged thinking. Preserve native control behavior, visible focus, Escape and focus return. Honor reduced motion. Use real save states, field-specific errors, explicit restore with undo, and honest recovery when persistence fails.

## Voice & Content Strategy

Lead with the consequential evidence. Attribute claims and authored findings. Distinguish schema validity, reference resolution, demo-policy compliance, semantic support and human judgment. Unknown is not zero; modeled capacity is not cash savings. Keep live-model capabilities absent until implemented and exercised.

## Components

Use `@web/components/review/primitives.tsx` for status labels, source actions and inline errors; `@web/components/review/source-drawer.tsx` for modal evidence inspection; and the established workspace for stage composition. `@web/app/globals.css` applies the tokens. Extract further components only when reuse or divergent behavior warrants it.

## Do's and Don'ts

- Do preserve denominators, unresolved outcomes, exact source text and the original review when assumptions change.
- Do connect error summaries to the affected fields, preserve edits on failures and make overwrite conflicts visible.
- Do verify desktop/narrow layouts and keyboard operation on the real workflow.
- Do not add metrics, visual certainty, autonomous agents or orchestration to make the prototype appear sophisticated.

The section order and external-reference notation follow the emerging [Google Labs DESIGN.md convention](https://github.com/google-labs-code/design.md/blob/main/docs/spec.md). No parser or token-generation dependency is introduced. Selected pattern sources and their application live in the experience specification, rather than being duplicated here.

## Phase A alternatives, pending feedback

The baseline remains at `/`. Experimental `/design/decision-brief` puts the finding beside its implication and uses the existing modal source drawer. `/design/evidence-workspace` keeps a decision rail beside a denser comparison and nonmodal source pane. Both use scoped `web/app/design.css`, canonical facts and the existing state/record behavior. Neither is a selected replacement yet. Assumptions and decision stages remain inherited and explicitly labeled. See [B11A](tasks/B11A_design_directions.md) for rendered evidence, critique and the direction checkpoint.
