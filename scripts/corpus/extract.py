#!/usr/bin/env python3
"""Local native-document extraction. No model calls, retrieval, OCR or JSON fallback."""
from __future__ import annotations
import argparse
import csv
import hashlib
import io
import json
import math
import re
import sys
import uuid
from decimal import Decimal, InvalidOperation
from pathlib import Path

VERSION = "native-corpus-1"
COLUMNS = ["pack_id", "metric_id", "variant", "slice", "eligible", "observed", "successful", "unresolved", "handling_minutes", "review_minutes", "correction_minutes", "fallback_minutes", "null_encoding", "synthetic", "source_document_id", "source_span_id"]
COUNTS = COLUMNS[4:8]
WORK = COLUMNS[8:12]
ID = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*\Z")
HASH = re.compile(r"[0-9a-f]{64}\Z")


def encoded(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False, allow_nan=False).encode("utf-8")


def digest(value):
    return hashlib.sha256(encoded(value)).hexdigest()


def byte_hash(value):
    return hashlib.sha256(value).hexdigest()


def require(ok, code):
    if not ok:
        raise ValueError(code)


def safe_source(bundle: Path, pack_id: str, relative: str) -> Path:
    # Restrict even a modified manifest to source files; no directory walk or symlink escape.
    require(isinstance(relative, str), "invalid_source_path")
    parts = Path(relative).parts
    require(len(parts) == 3 and parts[0] == "corpus" and parts[1] == pack_id, "source_outside_pack")
    require(re.fullmatch(r"[a-z0-9-]+\.(pdf|csv)", parts[2]) is not None, "unsupported_source_path")
    target = bundle / relative
    require(not any((bundle / Path(*parts[:n])).is_symlink() for n in range(1, 4)), "source_symlink")
    require(target.resolve().is_relative_to((bundle / "corpus" / pack_id).resolve()), "source_outside_pack")
    return target


def source_entries(bundle: Path):
    manifest_path = bundle / "corpus/manifest.json"
    require(not manifest_path.is_symlink(), "manifest_symlink")
    manifest_bytes = manifest_path.read_bytes()
    manifest = json.loads(manifest_bytes)
    require(manifest.get("synthetic") is True, "non_synthetic_manifest")
    require(isinstance(manifest.get("corpus_version"), str) and manifest["corpus_version"], "invalid_corpus_version")
    require(isinstance(manifest.get("packs"), list) and manifest["packs"], "empty_manifest")
    ids, paths, packs = set(), set(), set()
    entries = []
    for pack in manifest["packs"]:
        pack_id = pack.get("pack_id")
        require(isinstance(pack_id, str) and ID.fullmatch(pack_id) and pack_id not in packs, "invalid_pack_id")
        require(pack.get("synthetic") is True, "non_synthetic_pack")
        packs.add(pack_id)
        require(isinstance(pack.get("documents"), list) and pack["documents"], "empty_pack")
        for doc in pack["documents"]:
            doc_id = doc.get("document_id")
            require(isinstance(doc_id, str) and ID.fullmatch(doc_id) and doc_id.startswith(pack_id + "-") and doc_id not in ids, "invalid_document_id")
            path = doc.get("path")
            safe_source(bundle, pack_id, path)
            require(path not in paths, "duplicate_source_path")
            require(isinstance(doc.get("document_version"), str) and bool(doc["document_version"]), "invalid_document_version")
            require(isinstance(doc.get("sha256"), str) and HASH.fullmatch(doc["sha256"]), "invalid_document_hash")
            require(doc.get("synthetic") is True, "non_synthetic_document")
            expected_media = "application/pdf" if path.endswith(".pdf") else "text/csv"
            require(doc.get("media_type") == expected_media, "unsupported_media_type")
            ids.add(doc_id)
            paths.add(path)
            # Deliberate field projection: extra evaluator/developer metadata is not copied.
            entries.append((pack_id, {key: doc[key] for key in ["document_id", "document_version", "path", "media_type", "sha256"]},
                            doc.get("page_count"), doc.get("data_rows")))
    return manifest["corpus_version"], byte_hash(manifest_bytes), sorted(entries, key=lambda e: e[1]["document_id"])


def number(value, nullable=False, integer=False):
    if value == "" and nullable:
        return None
    require(isinstance(value, str) and re.fullmatch(r"(?:0|[1-9][0-9]*)(?:\.[0-9]+)?", value), "invalid_numeric_cell")
    try:
        n = Decimal(value)
    except InvalidOperation:
        raise ValueError("invalid_numeric_cell") from None
    require(n.is_finite() and 0 <= n <= 9007199254740991, "numeric_range")
    if integer:
        require(n == n.to_integral_value(), "noninteger_count")
        return int(n)
    result = int(n) if n == n.to_integral_value() else float(n)
    require(math.isfinite(result) and Decimal(str(result)) == n, "numeric_precision_loss")
    return result


def parse_csv(data: bytes, pack_id: str):
    reader = csv.DictReader(io.StringIO(data.decode("utf-8-sig"), newline=""), strict=True)
    require(reader.fieldnames == COLUMNS, "unexpected_csv_columns")
    records = []
    seen = set()
    for row_number, row in enumerate(reader, 1):
        require(set(row) == set(COLUMNS) and all(isinstance(v, str) for v in row.values()), "malformed_csv_row")
        require(row["pack_id"] == pack_id, "wrong_pack_row")
        require(ID.fullmatch(row["metric_id"]) and row["metric_id"] not in seen, "duplicate_or_invalid_metric")
        require(row["variant"] in ("baseline", "candidate") and row["slice"] in ("routine", "complex"), "invalid_metric_group")
        require(row["synthetic"] == "true" and row["null_encoding"] == "empty_cell_is_unknown", "invalid_csv_semantics")
        seen.add(row["metric_id"])
        facts = {key: number(row[key], integer=True) for key in COUNTS}
        facts.update({key: number(row[key], nullable=True) for key in WORK})
        require(facts["successful"] <= facts["observed"] <= facts["eligible"], "invalid_outcome_counts")
        require(facts["unresolved"] == facts["eligible"] - facts["observed"], "invalid_unresolved_count")
        records.append({"data_row": row_number, "metric_id": row["metric_id"], "variant": row["variant"], "slice": row["slice"], **facts,
                        "source_hint": {"document_id": row["source_document_id"], "span_id": row["source_span_id"], "verified_pdf_location": False},
                        "raw_cells": row})
    require(bool(records), "empty_csv")
    return records


def pdf_pages(data: bytes):
    try:
        import pypdf
    except ImportError:
        raise ValueError("pdf_dependency_unavailable") from None
    reader = pypdf.PdfReader(io.BytesIO(data), strict=True)
    require(not reader.is_encrypted, "encrypted_pdf")
    require(len(reader.pages) > 0, "empty_pdf")
    # Layout mode keeps spatial table columns and headings within the complete physical page.
    return [page.extract_text(extraction_mode="layout") for page in reader.pages]


def extract(bundle: Path):
    bundle = bundle.resolve()
    version, manifest_hash, entries = source_entries(bundle)
    try:
        import pypdf
        parser_version = pypdf.__version__
    except ImportError:
        parser_version = None
    index = {"schema_version": "1.0", "extractor_version": VERSION, "corpus_version": version,
             "manifest_sha256": manifest_hash,
             "extraction_config": {"extractor_sha256": byte_hash(Path(__file__).read_bytes()), "pdf_parser": "pypdf", "pdf_parser_version": parser_version, "pdf_mode": "native_layout", "ocr": False,
                                   "csv_parser": "python_csv_strict", "csv_schema_version": "aggregate-metrics-1", "empty_work_cells": "null"},
             "chunking_config": {"version": "page-row-1", "pdf": "one_complete_physical_page", "csv": "one_complete_data_row", "overlap": 0, "truncation": False},
             "documents": [], "passages": [], "records": []}
    for pack_id, doc, expected_pages, expected_rows in entries:
        outcome = {"pack_id": pack_id, **doc, "status": "failed", "error": None, "pages": 0, "rows": 0}
        try:
            data = safe_source(bundle, pack_id, doc["path"]).read_bytes()
            actual_hash = byte_hash(data)
            outcome["actual_sha256"] = actual_hash
            require(actual_hash == doc["sha256"], "document_hash_mismatch")
            identity = {"document_id": doc["document_id"], "document_version": doc["document_version"], "document_sha256": actual_hash}
            passages, records = [], []
            if doc["media_type"] == "application/pdf":
                pages = pdf_pages(data)
                outcome["pages"] = len(pages)
                require(type(expected_pages) is int and expected_pages == len(pages), "page_count_mismatch")
                for physical_page, text in enumerate(pages, 1):
                    require(bool(text.strip()), "textless_pdf_page")
                    locator = {**identity, "kind": "pdf_page", "physical_page": physical_page}
                    passages.append({"passage_id": "passage-" + digest({"locator": locator, "text": text}), "pack_id": pack_id, "locator": locator, "text": text})
            else:
                rows = parse_csv(data, pack_id)
                outcome["rows"] = len(rows)
                require(type(expected_rows) is int and expected_rows == len(rows), "row_count_mismatch")
                for row in rows:
                    locator = {**identity, "kind": "csv_row", "data_row": row["data_row"], "metric_id": row["metric_id"], "columns": COLUMNS[:]}
                    text = "CSV data row; empty numeric work cells mean unknown. Source hints are not verified PDF locations.\n" + json.dumps(row["raw_cells"], ensure_ascii=False, sort_keys=True)
                    passages.append({"passage_id": "passage-" + digest({"locator": locator, "text": text}), "pack_id": pack_id, "locator": locator, "text": text})
                    records.append({"pack_id": pack_id, "locator": locator, **{k: v for k, v in row.items() if k != "raw_cells"}})
            index["passages"].extend(passages)
            index["records"].extend(records)
            outcome["status"] = "extracted"
        except (ValueError, OSError, UnicodeError, csv.Error) as error:
            outcome["error"] = str(error) if isinstance(error, ValueError) else type(error).__name__
        except Exception as error:
            # Retain a terminal outcome for corrupt/unsupported PDF features; no fallback.
            outcome["error"] = "parser_error:" + type(error).__name__
        index["documents"].append(outcome)
    index["status"] = "extracted" if all(d["status"] == "extracted" for d in index["documents"]) else "partial_failure"
    index["index_digest"] = digest(index)
    return index


def resolve_passage(index, passage_id, locator):
    """Resolve only an exact locator from this extraction, without source-map lookup."""
    require(index.get("index_digest") == digest({k: v for k, v in index.items() if k != "index_digest"}), "index_digest_mismatch")
    matches = [p for p in index["passages"] if p["passage_id"] == passage_id and p["locator"] == locator]
    require(len(matches) == 1, "unresolved_passage")
    return matches[0]


def write_json_exclusive(path: Path, value):
    with path.open("x", encoding="utf-8") as stream:
        json.dump(value, stream, indent=2, ensure_ascii=False, allow_nan=False)
        stream.write("\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bundle", type=Path, default=Path("fixtures/document-corpus/v0.1"))
    parser.add_argument("--output-parent", type=Path, default=Path("fixtures/document-corpus/extracted"))
    parser.add_argument("--repo", type=Path, default=Path.cwd())
    args = parser.parse_args()
    # Derived raw documents must stay in the known ignored subtree, never web/public.
    repo = args.repo.resolve()
    relative_output = Path("fixtures/document-corpus/extracted")
    require(not any((repo / Path(*relative_output.parts[:n])).is_symlink() for n in range(1, 4)), "output_symlink")
    allowed = repo / relative_output
    require(args.output_parent.resolve() == allowed, "output_must_be_local_ignored_extraction_directory")
    index = extract(args.bundle)
    args.output_parent.mkdir(parents=True, exist_ok=True)
    destination = args.output_parent / (VERSION + "-" + uuid.uuid4().hex)
    destination.mkdir()
    write_json_exclusive(destination / "index.json", index)
    from reconcile import reconcile
    try:
        report = reconcile(index, args.bundle.resolve(), args.repo.resolve())
    except Exception as error:
        report = {"schema_version": "1.0", "status": "failed", "index_digest": index["index_digest"], "error": type(error).__name__ + ":" + str(error)}
    write_json_exclusive(destination / "reconciliation.json", report)
    print(json.dumps({"output": str(destination), "extraction_status": index["status"], "reconciliation_status": report["status"], "index_digest": index["index_digest"], "documents": len(index["documents"]), "passages": len(index["passages"]), "records": len(index["records"])}))
    return 0 if index["status"] == "extracted" and report["status"] == "passed" else 1


if __name__ == "__main__":
    sys.exit(main())
