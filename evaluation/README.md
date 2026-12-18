# Evaluation assets

These synthetic cases exercise review behavior across different evidence conditions. The [evaluation plan](../docs/04_evaluation_plan.md) describes how to use them.

- `development.json`: 18 cases available for prompt/tool iteration.
- `acceptance.json`: 12 candidate final-assessment cases. A person must keep them separate from prompt tuning.
- `expected.private.json`: evaluator expectations. Never send these to the review model or serve them to the app.
- `results-template.csv`: blank actual-run capture sheet.

The local preview server excludes this whole directory. File access by a coding assistant is not a secrecy guarantee. If acceptance cases influence implementation or prompt tuning, disclose that exposure and treat them as regression cases, or replace them before final assessment.

Two cases use deliberately malformed inputs to exercise validation. Track those rejections separately from model reviews.

`npm run check` verifies asset consistency. See the [verification record](../docs/09_verification.md) for separate software checks and observed model results.
