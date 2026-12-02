# Evaluation assets

These are authored synthetic starter cases. They are not actual Humana data or a validated benchmark.

- `development.json`: 18 cases available for prompt/tool iteration.
- `acceptance.json`: 12 candidate final-assessment cases. A person must keep them separate from prompt tuning.
- `expected.private.json`: evaluator expectations. Never send these to the review model or serve them to the app.
- `results-template.csv`: blank actual-run capture sheet.

The local preview server excludes this whole directory. File access by a coding assistant is not a secrecy guarantee. If acceptance cases influence implementation or prompt tuning, disclose that exposure and treat them as regression cases, or replace them before final assessment.

Read `docs/04_evaluation_plan.md` before running reviews. Two cases intentionally contain structurally invalid inputs and should be rejected before semantic assessment. Do not count them as ordinary model-review successes.

`npm run check` verifies asset consistency. It does not establish AI performance. No live model results are included in the foundation.
