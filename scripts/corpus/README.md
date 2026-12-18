# Local native document extraction

`extract.py` reads only the source files explicitly allowed by the local bundle's `corpus/manifest.json`. It hashes the actual bytes before parsing native PDF text by physical page and CSVs by typed data row. There is no OCR, retrieval, provider call, canonical-JSON fallback or public file-serving path.

Use the already prepared local Python environment, or create an isolated environment and install the single pinned parser:

```sh
python3 -m venv .artifacts/corpus-venv
.artifacts/corpus-venv/bin/pip install -r scripts/corpus/requirements.txt
CORPUS_PYTHON=.artifacts/corpus-venv/bin/python npm test
.artifacts/corpus-venv/bin/python scripts/corpus/extract.py
```

The existing `.artifacts/b09-assets/venv/bin/python` also works. Run from the repository root. `CORPUS_PYTHON` chooses the interpreter for the root test wrapper; otherwise it uses the existing asset environment when present, then `python3`. Missing/wrong parser dependencies fail explicitly instead of skipping PDF checks. Tests generate their own small synthetic documents and do not require the private bundle or any evaluator material.

The source bundle must be supplied separately at `fixtures/document-corpus/v0.1`. Each extraction creates a new ignored `fixtures/document-corpus/extracted/native-corpus-1-<id>/` directory containing:

- `index.json`: runtime-eligible, actually extracted passages and typed CSV facts, projected document identity, exact byte hashes, parser/chunking settings and a deterministic index digest.
- `reconciliation.json`: offline-only comparison against the canonical fixtures and developer source map. Never feed this report to retrieval or generation.

A PDF passage retains one complete physical page, including its headings and table context; a CSV passage retains one complete data row. This deliberately avoids splitting table context before retrieval measurements exist. CSV citations identify the CSV document, data-row number, metric ID and columns. CSV source hints do not establish a PDF page citation. `resolve_passage` uses the index's own actual locators; it never consults the developer source map. Changed text or locator/hash/page identity is rejected.

Each document has an explicit extraction outcome. A corrupt, changed, missing, textless, encrypted or count-mismatched document contributes no accepted passages; other document outcomes remain inspectable. A malformed allowlist is rejected before any source read. Unknown work cells remain `null`, while literal zero stays zero. Output creation refuses overwrite. Raw/derived assets remain local and ignored; this command refuses an output location outside the repository's known ignored extraction directory.

Reconciliation only detects disagreements: it cannot repair or replace extraction. It checks all aggregate row values and known canonical spans on their actual extracted physical pages. Its developer mappings are not copied into the runtime index. Passing exact-text/value reconciliation does not establish semantic support, general extraction accuracy, OCR capability, retrieval quality or model usefulness.
