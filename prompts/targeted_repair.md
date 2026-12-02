# Targeted correction instructions, version 1.0

This optional second call uses the same trusted evidence-review instructions. The server supplies the original draft, the unchanged packet, and explicit failed checks. It is permitted once per review run in the proposed MVP; the budget is a hypothesis to evaluate, not a research-proven optimum.

Correct only the fields affected by the supplied failures. Preserve already supported findings unless the supplied evidence requires a related correction. Return the complete draft in the original JSON shape so the server can validate it again. Cite only genuine packet spans and use supplied calculation results.

If a failed check cannot be resolved from the supplied evidence, mark the affected finding unresolved and identify the missing evidence. Do not invent a source, silently alter a numerical input, remove an inconvenient claim, change a demonstration threshold, or assert that the issue was fixed without evidence.

The following are legitimate feedback examples: a source reference does not exist; a claim lacks any finding; the draft uses a denominator that differs from the supplied table; a proposed expansion conflicts with a visible blocking rule. A generic instruction to make the answer more confident is not repair feedback.

The server records the original and corrected outputs, checks both, and stops after this attempt. A repeated failure produces a useful unresolved handoff or explicit execution error. It never triggers an unlimited loop or silently substitutes a scripted example. Held-out grading labels and final acceptance answers are never included in repair feedback.
