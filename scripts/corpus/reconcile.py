"""Offline reconciliation only. Its developer metadata never enters the runtime index."""
import json
from pathlib import Path
from extract import COUNTS, WORK, byte_hash, digest, require, resolve_passage


def normalize(text):
    return " ".join(text.split())


def reconcile(index, bundle: Path, repo: Path):
    require(index["index_digest"] == digest({k: v for k, v in index.items() if k != "index_digest"}), "index_digest_mismatch")
    provenance = json.loads((bundle / "developer/provenance.json").read_text())
    source_map = json.loads((bundle / "developer/source-map.json").read_text())
    errors, inputs, packets = [], [], {}
    for entry in provenance["source_inputs"]:
        relative = entry["path"]
        require(relative in ["data/demo/quality-regression.json", "data/demo/supported-pilot.json", "data/demo/missing-evidence.json", "config/demo-policy-v1.json"], "unapproved_reconciliation_input")
        data = (repo / relative).read_bytes()
        actual = byte_hash(data)
        inputs.append({"path": relative, "expected_sha256": entry["sha256"], "actual_sha256": actual})
        if actual != entry["sha256"]:
            errors.append({"kind": "canonical_input_changed", "path": relative})
    rows_checked, spans_checked = 0, 0
    for mapping in provenance["packs"]:
        source_path = mapping["source_path"]
        require(source_path in [x["path"] for x in inputs], "unapproved_packet_mapping")
        packet = json.loads((repo / source_path).read_text())
        packets[mapping["pack_id"]] = packet
        records = [r for r in index["records"] if r["pack_id"] == mapping["pack_id"]]
        if len(records) != len(packet["metrics"]):
            errors.append({"kind": "metric_count_mismatch", "pack_id": mapping["pack_id"]})
        for metric in packet["metrics"]:
            actual = [r for r in records if r["metric_id"] == metric["id"]]
            if len(actual) != 1:
                errors.append({"kind": "metric_missing_or_duplicate", "pack_id": mapping["pack_id"], "metric_id": metric["id"]})
                continue
            row = actual[0]
            expected = {"variant": metric["variant"], "slice": metric["slice"], **{k: metric[k] for k in COUNTS}, **{k: metric["human_minutes"][k.removesuffix("_minutes")] for k in WORK}}
            if any(row[k] != value for k, value in expected.items()):
                errors.append({"kind": "metric_value_mismatch", "pack_id": mapping["pack_id"], "metric_id": metric["id"]})
            rows_checked += 1
    for mapping in source_map["mappings"]:
        packet = packets.get(mapping["pack_id"])
        require(packet is not None, "unapproved_span_pack")
        sources = [s for s in packet["sources"] if s["id"] == mapping["source_id"]]
        spans = [s for source in sources for s in source["spans"] if s["id"] == mapping["span_id"]]
        require(len(spans) == 1, "missing_canonical_span")
        canonical = spans[0]["text"]
        if byte_hash(canonical.encode()) != mapping["text_sha256"]:
            errors.append({"kind": "canonical_span_hash_mismatch", "pack_id": mapping["pack_id"], "span_id": mapping["span_id"]})
        for page in mapping["pages"]:
            passages = [p for p in index["passages"] if p["pack_id"] == mapping["pack_id"] and p["locator"]["document_id"] == mapping["document_id"] and p["locator"]["kind"] == "pdf_page" and p["locator"]["physical_page"] == page]
            if len(passages) != 1 or normalize(canonical) not in normalize(passages[0]["text"]):
                errors.append({"kind": "span_not_extracted_on_stated_page", "pack_id": mapping["pack_id"], "document_id": mapping["document_id"], "physical_page": page, "span_id": mapping["span_id"]})
            else:
                resolve_passage(index, passages[0]["passage_id"], passages[0]["locator"])
        spans_checked += 1
    for document in index["documents"]:
        if document["status"] != "extracted":
            errors.append({"kind": "document_extraction_failed", "document_id": document["document_id"], "error": document["error"]})
    return {"schema_version": "1.0", "reconciler_sha256": byte_hash(Path(__file__).read_bytes()), "status": "passed" if not errors else "failed", "index_digest": index["index_digest"], "canonical_inputs": inputs,
            "counts": {"documents": len(index["documents"]), "pdf_pages": sum(d["pages"] for d in index["documents"]), "csv_records": len(index["records"]), "rows_checked": rows_checked, "spans_checked": spans_checked,
                       "unknown_work_cells": sum(r[k] is None for r in index["records"] for k in WORK)},
            "errors": errors, "limits": "Offline exact-value/text reconciliation, not OCR, semantic support, retrieval or model evaluation. Canonical fixtures detect failures and never replace extracted content."}
