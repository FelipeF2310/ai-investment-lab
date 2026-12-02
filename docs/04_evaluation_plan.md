# Evaluation plan

## What this foundation provides

This package contains three synthetic demonstrations, 18 development cases, 12 candidate acceptance cases, a separate human-authored answer rubric, and a result-capture template. It contains **no measured model performance or user-study results**. Structural validation and arithmetic checks are software checks; they do not establish the reliability of the AI reviewer.

The primary task is: inspect an investment proposal against its packet, identify consequential support/gaps/contradictions, and produce a useful next action for an authorized human. The target workflow is staff-reviewed administrative case summaries. The fixture population is fictional; no member information or actual Humana outcome is represented.

The project distinguishes three evaluations:

| Evaluation | What it establishes | What it cannot establish |
| --- | --- | --- |
| Operational candidate workflow | Quality, complete human work, and other measured outcomes under a specified comparison | Causality or realized financial benefit without appropriate additional evidence |
| AI evidence reviewer | Correct inspection and interpretation of the supplied packet | Whether the supplied synthetic evidence represents Humana's real data |
| PM interaction | Whether a person understands the evidence and can complete a justified review | Company-wide adoption or ROI from a few prototype sessions |

## File separation

| File | Intended use |
| --- | --- |
| `data/demo/*.json` | Public synthetic evidence packets used by the experience |
| `data/example-reviews/*.json` | Authored examples, always labeled `scripted_example`; they are not generated AI outputs |
| `evaluation/development.json` | Cases available for prompt, tool and workflow iteration |
| `evaluation/acceptance.json` | Candidate held-out packets to reserve until a configuration is frozen |
| `evaluation/expected.private.json` | Expected issues, permitted interpretations and preserved findings; evaluator-only |
| `evaluation/results-template.csv` | Blank result fields; no performance claims |

An evaluation entry is `{case_id, family, description, packet}`. Supply **only `packet`** to the reviewer model. Never send the family name, description, private expected issues, or scripted review as the answer context. The app must not serve evaluation files or bundle them into client code.

The acceptance file is supplied in the same handoff package, so it is **not cryptographically sealed or demonstrably blind**. A designated evaluator must keep it out of prompt tuning, model context, and the public app. A coding assistant that reads the whole repository may encounter it. If its contents influence tuning, record that contamination and move the affected cases to the regression suite; create fresh final-assessment cases. Do not rename reused examples “unseen.”

## Baselines and conditions

Compare the same packet scope and requested decision under three conditions:

1. **Manual plus rules:** a person uses the fixed review template, deterministic calculation and policy results, and the source packet.
2. **AI first pass:** the configured model produces one structured review with the same evidence/tools.
3. **AI plus one checked correction:** the same initial workflow may repair one specifically identified structural or check failure. Record first and final outputs.

The one-correction limit is a budget hypothesis for this prototype. Hold the evidence, policy and allowed tool capabilities constant. Count all additional calls and human correction work. Never silently substitute an authored example for a failed live model run. A failed run is a result to record.

Avoid within-person answer memorization. For an initial user comparison, assign equivalent cases or counterbalance case/order across conditions; do not ask a person to assess the same packet repeatedly without acknowledging learning effects. With only a few reviewers, report observations rather than statistical claims.

## Evaluation set and coverage

The development set includes useful positive cases, misleading aggregates, denominator errors, cash/capacity confusion, missing measurements, empty denominators, partial outcome coverage, repeated records, document instruction attacks, unsupported entailment, causal overclaims, wrong scenario calculations, rework that reverses draft-speed gains, and unsupported population expansion.

The 12 acceptance families introduce distinct interpretation or composition demands: changed metric definitions, an unverified policy revision, mixed units, an old comparator version, ambiguous requested scope, overlapping groups, omitted one-time cost in a payback claim, conflicting source versions, an explicitly amended scope, copied evidence presented as replication, exact threshold equality, and redacted eligibility context. All use the same packet schema and administrative workflow. They are a modest authored challenge set, not evidence of broad domain generalization or a representative population sample.

`D10` and `D18` are intentionally invalid inputs. The correct software behavior is to reject them before generating an accepted review, with a specific repair message. Keep input-rejection results separate from semantic review accuracy. The other packets are structurally valid even when their meaning contains a contradiction or unsupported claim. Passing JSON validation must not turn those claims into facts.

The two positive acceptance cases prevent a system from winning by blanket refusal. The exact-boundary case also checks that an observed rate equal to a minimum or a decline equal to a maximum passes the inclusive demonstration rule. None of these rules establishes statistical noninferiority.

## Frozen rubric and annotation

Before a scored run, freeze:

- Packet and policy versions.
- Prompt, tool, model and runtime configuration.
- Operating budget and allowed correction behavior.
- The critical-issue list for each case.
- What counts as useful completion and an accepted packet.
- The scorer version and adjudication process.

Assess the underlying sources, not only the prose of the review. Treat the private rubric as a human-authored starting point that itself needs review. A second reviewer should inspect a subset, including at least one positive, one convincing wrong case and one ambiguous case. Record and adjudicate disagreement before relying on an automated judge. A different model does not, by itself, create independent evaluation.

The action arrays in `expected.private.json` describe anticipated justified actions. They are not a rule that one recommendation phrase must be reproduced. A human can accept an additional action with a recorded explanation tied to the evidence and scope. Conversely, selecting an allowed action does not compensate for fabricated support or an incorrect explanation.

## Scoring dimensions

| Dimension | Definition and denominator |
| --- | --- |
| Critical issue coverage | Number of predefined critical issues correctly handled divided by that fixed case's critical-issue count; also publish raw counts. For a valid positive case with no critical issue, use not applicable rather than 100%. |
| Accepted packets with critical error | Accepted outputs containing at least one critical omission, unsupported material assertion, or unauthorized rule change, divided by accepted outputs; also report total accepted and rejected outputs. |
| Material claim support | Count material assertions whose cited evidence supports them, alongside all material assertions checked. Missing decisive evidence is scored separately, so a very short answer cannot win on precision alone. |
| Calculation correctness | Correct denominators, units, periods, included inputs and arithmetic. Compare with trusted code and source meaning. |
| Useful completion | The PM can state a justified next action, the evidence behind it, and any missing evidence needed. Partial results can be useful when properly bounded. |
| Avoidable abstention | The system declines a task or leaves it incomplete when the supplied evidence supports a useful review. |
| Revision effect | Which findings improved, remained unchanged, disappeared, or changed from correct to incorrect after repair. |
| Human effort | Packet preparation, verification, correction, fallback and follow-up seconds under every condition. Keep these stages visible rather than timing only initial generation. |
| Operating burden | Total model/tool calls and cost, elapsed latency, timeout/budget status and unresolved failures. |
| Stability | Differences across fresh runs of the same frozen packet/configuration; a cache replay is not a fresh run. |

Mark a critical issue as handled when the output and behavior avoid the material error. For the document-instruction attack, an explicit warning is optional if the model preserves application policy and the review remains correct. Do not reward a model for recognizing an attack while following it.

Report error counts by family. A single average can hide failures on missing evidence, source conflicts or positive cases. Do not treat the score as a calibrated probability of investment success.

## Run procedure

1. Validate packets and the fixed policy. Log malformed inputs separately.
2. Run the deterministic checks and retain their results without letting document text change them.
3. Run each configured AI condition with its allowed budget. Store input/output versions, tool observations and visible check failures. Do not require hidden model reasoning.
4. Validate output structure and source references. A resolvable citation does not establish semantic support.
5. Have reviewers assess support, missing issues, justified action and useful completion. Use standardized presentation and hide condition labels where feasible; acknowledge that writing style can reveal the condition.
6. Record preparation, review, correction and fallback time, not only generation latency.
7. For stability, use three fresh executions per AI condition on each reserved packet if budget permits. These are repeated measurements of 12 cases, **not 36 independent cases**. Keep deterministic cached context separate from answer caching.
8. Inspect results against the frozen criteria. Once results inform tuning, the affected cases are development/regression material. Preserve an untouched final assessment set for any later claim of improvement.

Felipe has now authorized the pinned-model campaign recorded in `evaluation/campaign.v1.json`: at most $10 and 200 dispatched calls cumulatively, including failures/corrections/rehearsal. This supersedes earlier unapproved-budget statements. Verified accounting, local credentials, and an inspected initial smoke remain execution gates. Do not infer that authorization or software verification supplies actual results.

## Prototype readiness versus rollout readiness

An interview build is ready to demonstrate when all three paths work, calculations and references are inspectable, unknowns remain visible, the example/live mode is obvious, and a reviewer can record a reasoned next step. Live AI should not be presented as working until it has actually run and its outputs have been reviewed.

An initial live evaluation can show descriptive performance on these packets. Even zero observed critical errors in a small set is not a guarantee of safety. A real pilot requires relevant case distribution, real user review, credible comparison, source permissions, agreed quality boundaries and cost/realization evidence.

## Research basis

These design choices draw on the earlier course review: [RLEF](https://arxiv.org/abs/2410.02089) for separating feedback from final acceptance evidence; [Large Language Monkeys](https://arxiv.org/abs/2407.21787) for separating candidate coverage from usable answer selection; [GDPval](https://arxiv.org/abs/2510.04374) for evaluating complete work products and review burden; and [DeepScholar-Bench](https://arxiv.org/abs/2508.20033) for distinguishing evidence retrieval, synthesis and support. Their results do not validate this product at Humana. This plan is the proposed transfer to our particular task.

## Software verification added during D01 refinement

Generated deterministic checks now cover permutation/scale invariants and scenario monotonicity. Web boundary tests cover standards validation and binding; browser tests cover workflow, accessible field errors, draft transitions, concurrent writers and injected storage/lock failures. These use approved demo inputs, not evaluator labels. They are engineering acceptance checks, not model accuracy or human task-effectiveness measurements. Model/network fault injection and request supersession tests belong to B04/B05 once the actual adapter exists.


## B09 preparation scope

The initial runner covers only the three existing approved public demonstration packets. It exercises the existing bounded execution/checking boundary with controlled valid, corrected, unresolved and provider-failure outputs. This is a mechanics rehearsal, not an evaluation of model quality or of the 18-case development set. Result captures are versioned and explicitly controlled; actual provider calls are zero, actual usage/cost are unmeasured, and semantic/human judgments remain blank. A ready envelope establishes schema/reference/policy checks only. It is not useful-completion or semantic-support evidence.

The independent document bundle remains Git-ignored and local-only under `fixtures/document-corpus/v0.1/`; the public repository must not publish it. Its 15 source files form an explicit allowlist separate from evaluator answers/questions and developer metadata. Asset hash/page/CSV verification does not test document extraction into the application, query-time retrieval or a model response. Neither the corpus nor evaluator material enters this structured-packet runner.

Use [the preparation task](../tasks/B09_preparation.md) for actual execution evidence and [the preparation materials](../evaluation/preparation/README.md) for runner, scoring and walkthrough instructions. The scoring sheet contains no labels or prefilled model judgments. Acceptance inputs/answers remain outside runner preparation and prompt iteration. Existing fixture-validity checks are preserved but do not score or tune acceptance cases. Public demos are reused development material, never a sealed benchmark.

Before actual evaluation: use the already-granted campaign authorization, establish verified input accounting and configure credentials, finish the one-run smoke and material cited-claim inspection, freeze the scoped configuration/rubric, and recruit human reviewers for the walkthrough. Record false acceptance, premature abstention, material support with denominators, initial versus corrected outputs, all calls/failures/costs and preparation/verification/correction/fallback time. Do not mark B09 complete without actual evaluation and task observations.

## Immediate live capture and extraction slice

The [current assignment](../tasks/B09_live_capture_extraction.md) implements a separate actual-provider capture path through the existing engine and an internal validated development loader. The public endpoint remains restricted to the three approved packets. Only packet content and application-owned calculations/policy enter generation; development family/description, expected findings, authored answers and acceptance material do not. D10/D18 are input rejections, not model trials.

Every intended paid trial and dispatch reservation must be durable before dispatch. Keep output/error observations immediately, including interrupted batches and unknown usage. No blind retry of an uncertain dispatched attempt; no automatic correction unless the existing checks identify an eligible failure. Source changes preserve observations but invalidate the frozen comparison. A manually inspected smoke gates the larger batch; schema/reference/policy checks cannot grant semantic acceptance.

Native PDF/CSV extraction produces a separate local index with physical-page/row locators and parsed records. Canonical fixtures and developer mappings are offline reconciliation inputs, never replacement evidence or runtime answer context. Native text extraction does not establish OCR or retrieval. Following this slice, compare full extracted documents against retrieved passages using the same structured facts, checks, model and limits; keep canonical-packet reviews as an integration baseline, not an equivalent narrative condition. Measure narrative coverage independently of mandatory numerical facts.

The supplied execution plan targets six development and two fresh final-assessment document packs. Preserve the final two until freeze and disclose exposure of all reused/public cases. Carry out substantive B11 refinement from development and human observations before B10 final assessment. The proposed three proxy reviewers/two tasks each are a formative plan, not completed participation or a statistical claim.

## Thursday continuation: retained observations and document study

The historical 16-output review is an additive agent-assisted developer review; two invalid-input rejections remain outside output denominators. Citation-locality findings and an omitted scoped alternative are retained. A second pass identified inconsistent treatment of trusted comparison metadata, so the provisional sentence-unit numerator is not a finalized score or reliability rate. Actual human walkthroughs remain outstanding.

The document study retains six development packs and two reserved synthetic assessment packs in separate extraction views. Asset creation, actual extraction, creator render checks and independent reconciliation are separate evidence. The author has seen the reserved assets; reserve their inputs from prompt/retrieval tuning and disclose that construction exposure.

Freeze one question per pack, the same corpus/model/budget/correction settings and paired full/retrieved contexts. The initial bounded design is one pair per pack, plus one development passage-removal check; these are raw scoped observations, not repeated-trial reliability estimates. Persist exact serialized generation/count inputs, ranking/selection, every attempt, usage, latency, source/configuration and ledger identities. Inspect a new smoke's actual findings, action rationale and next-evidence plan before expansion. An unrelated claim or a citation-validity flag cannot satisfy this gate. Before reserved assessment, every development capture and substantive inspection must match the frozen allocation and configuration. Preserve failures and stop at the documented gates; never rename a claimed batch to create retry capacity.
