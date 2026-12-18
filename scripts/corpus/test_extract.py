import copy
import csv
import io
import json
import tempfile
import unittest
from pathlib import Path

import pypdf
from pypdf.generic import DictionaryObject, NameObject, DecodedStreamObject
from extract import COLUMNS, WORK, byte_hash, digest, extract, parse_csv, resolve_passage, safe_source, write_json_exclusive


def pdf_bytes(text="Native heading: outcome table", blank=False):
    writer = pypdf.PdfWriter()
    page = writer.add_blank_page(width=400, height=400)
    if not blank:
        font = DictionaryObject({NameObject("/Type"): NameObject("/Font"), NameObject("/Subtype"): NameObject("/Type1"), NameObject("/BaseFont"): NameObject("/Helvetica")})
        page[NameObject("/Resources")] = DictionaryObject({NameObject("/Font"): DictionaryObject({NameObject("/F1"): writer._add_object(font)})})
        stream = DecodedStreamObject()
        stream.set_data(("BT /F1 12 Tf 20 360 Td (" + text + ") Tj ET").encode())
        page[NameObject("/Contents")] = writer._add_object(stream)
    buffer = io.BytesIO()
    writer.write(buffer)
    return buffer.getvalue()


def csv_bytes(changes=None):
    row = dict(zip(COLUMNS, ["pilot-001", "metric-1", "candidate", "routine", "10", "8", "7", "2", "12.5", "", "3", "0", "empty_cell_is_unknown", "true", "pilot-001-outcomes", "m1"]))
    row.update(changes or {})
    buffer = io.StringIO(newline="")
    writer = csv.DictWriter(buffer, fieldnames=COLUMNS, lineterminator="\n")
    writer.writeheader()
    writer.writerow(row)
    return buffer.getvalue().encode()


class ExtractionTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.bundle = Path(self.temp.name)
        (self.bundle / "corpus/pilot-001").mkdir(parents=True)
        self.documents = []
        self.add_document("outcomes.pdf", pdf_bytes())
        self.add_document("metrics.csv", csv_bytes())
        self.manifest = {"corpus_version": "test-1", "synthetic": True,
                         "description": "MANIFEST_SENTINEL_DO_NOT_INDEX",
                         "packs": [{"pack_id": "pilot-001", "synthetic": True, "documents": self.documents}]}
        self.save_manifest()
        for directory in ["evaluation", "developer", "tools"]:
            (self.bundle / directory).mkdir()
            (self.bundle / directory / "private.txt").write_text("PRIVATE_SENTINEL_DO_NOT_INDEX")
        (self.bundle / "corpus/pilot-001/unlisted.pdf").write_bytes(pdf_bytes("UNLISTED_SENTINEL"))

    def tearDown(self):
        self.temp.cleanup()

    def add_document(self, filename, data):
        (self.bundle / "corpus/pilot-001" / filename).write_bytes(data)
        pdf = filename.endswith(".pdf")
        self.documents.append({"document_id": "pilot-001-" + filename.split(".")[0], "document_version": "1.0", "synthetic": True,
                               "path": "corpus/pilot-001/" + filename, "media_type": "application/pdf" if pdf else "text/csv", "sha256": byte_hash(data),
                               "page_count" if pdf else "data_rows": 1, "developer_note": "PRIVATE_SENTINEL_DO_NOT_INDEX"})

    def save_manifest(self):
        (self.bundle / "corpus/manifest.json").write_text(json.dumps(self.manifest))

    def test_actual_pdf_and_typed_csv_preserve_unknown_units_and_real_locators(self):
        result = extract(self.bundle)
        self.assertEqual(result["status"], "extracted")
        self.assertEqual(len(result["documents"]), 2)
        self.assertEqual(len(result["passages"]), 2)
        pdf = next(p for p in result["passages"] if p["locator"]["kind"] == "pdf_page")
        self.assertIn("Native heading: outcome table", pdf["text"])
        self.assertEqual(pdf["locator"]["physical_page"], 1)
        record = result["records"][0]
        self.assertEqual(record["handling_minutes"], 12.5)
        self.assertIsNone(record["review_minutes"])
        self.assertEqual(record["fallback_minutes"], 0)
        self.assertEqual(record["unresolved"], 2)
        self.assertEqual(record["locator"]["document_id"], "pilot-001-metrics")
        self.assertEqual(record["locator"]["columns"], COLUMNS)
        self.assertEqual(record["locator"]["data_row"], 1)
        self.assertFalse(record["source_hint"]["verified_pdf_location"])
        self.assertNotIn("physical_page", record["locator"])
        for passage in result["passages"]:
            self.assertEqual(resolve_passage(result, passage["passage_id"], passage["locator"]), passage)

    def test_exact_allowlist_and_field_projection_exclude_non_sources(self):
        serialized = json.dumps(extract(self.bundle))
        for sentinel in ["MANIFEST_SENTINEL", "PRIVATE_SENTINEL", "UNLISTED_SENTINEL", "developer_note"]:
            self.assertNotIn(sentinel, serialized)

    def test_modified_bytes_fail_without_json_or_original_text_fallback(self):
        original = extract(self.bundle)
        (self.bundle / "corpus/pilot-001/outcomes.pdf").write_bytes(pdf_bytes("Changed evidence"))
        result = extract(self.bundle)
        self.assertEqual(result["status"], "partial_failure")
        self.assertNotEqual(result["index_digest"], original["index_digest"])
        failed = next(d for d in result["documents"] if d["document_id"].endswith("outcomes"))
        self.assertEqual(failed["error"], "document_hash_mismatch")
        self.assertFalse(any(p["locator"]["kind"] == "pdf_page" for p in result["passages"]))
        self.assertEqual(len(result["records"]), 1)

    def test_textless_and_corrupt_sources_keep_explicit_terminal_outcomes(self):
        for data, expected in [(pdf_bytes(blank=True), "textless_pdf_page"), (b"not a pdf", "parser_error:")]:
            (self.bundle / self.documents[0]["path"]).write_bytes(data)
            self.documents[0]["sha256"] = byte_hash(data)
            self.save_manifest()
            result = extract(self.bundle)
            failed = next(d for d in result["documents"] if d["document_id"].endswith("outcomes"))
            self.assertTrue(failed["error"].startswith(expected), failed)
            self.assertEqual(result["status"], "partial_failure")
            self.assertFalse(result["extraction_config"]["ocr"])

    def test_path_traversal_cross_pack_and_symlinks_are_rejected(self):
        for path in ["developer/private.txt", "corpus/pilot-001/../../developer/private.txt", "corpus/pilot-002/outcomes.pdf", "/tmp/leak.pdf", "corpus/pilot-001/manifest.json"]:
            with self.assertRaises(ValueError):
                safe_source(self.bundle, "pilot-001", path)
        link = self.bundle / "corpus/pilot-001/link.pdf"
        link.symlink_to(self.bundle / "developer/private.txt")
        with self.assertRaisesRegex(ValueError, "source_symlink"):
            safe_source(self.bundle, "pilot-001", "corpus/pilot-001/link.pdf")

    def test_duplicate_documents_unsupported_media_and_count_mismatch_rejected(self):
        self.documents.append(copy.deepcopy(self.documents[0]))
        self.save_manifest()
        with self.assertRaises(ValueError):
            extract(self.bundle)
        self.documents.pop()
        self.documents[0]["media_type"] = "image/png"
        self.save_manifest()
        with self.assertRaisesRegex(ValueError, "unsupported_media_type"):
            extract(self.bundle)
        self.documents[0]["media_type"] = "application/pdf"
        self.documents[0]["page_count"] = 2
        self.save_manifest()
        result = extract(self.bundle)
        self.assertEqual(next(d for d in result["documents"] if d["document_id"].endswith("outcomes"))["error"], "page_count_mismatch")

    def test_numeric_failures_unknowns_and_missing_rows_are_not_coerced(self):
        for value in ["NaN", "Infinity", "-1", "1e3", "9007199254740992", "0.1234567890123456789"]:
            with self.assertRaises(ValueError):
                parse_csv(csv_bytes({"review_minutes": value}), "pilot-001")
        for changes in [{"eligible": ""}, {"observed": "11"}, {"successful": "9"}, {"unresolved": "0"}, {"pack_id": "pilot-002"}, {"observed": "8.5"}]:
            with self.assertRaises(ValueError):
                parse_csv(csv_bytes(changes), "pilot-001")
        rows = parse_csv(csv_bytes(), "pilot-001")
        self.assertEqual(sum(r[k] is None for r in rows for k in WORK), 1)

    def test_index_and_locator_binding_refuse_changed_page_document_hash_or_data(self):
        index = extract(self.bundle)
        passage = next(p for p in index["passages"] if p["locator"]["kind"] == "pdf_page")
        for key, value in [("physical_page", 2), ("document_id", "pilot-002-outcomes"), ("document_sha256", "0" * 64)]:
            locator = {**passage["locator"], key: value}
            with self.assertRaisesRegex(ValueError, "unresolved_passage"):
                resolve_passage(index, passage["passage_id"], locator)
        index["passages"][0]["text"] += "forged"
        with self.assertRaisesRegex(ValueError, "index_digest_mismatch"):
            resolve_passage(index, passage["passage_id"], passage["locator"])

    def test_offline_reconciliation_detects_disagreement_without_replacing_extraction(self):
        from reconcile import reconcile
        repo = self.bundle / "repo"
        (repo / "data/demo").mkdir(parents=True)
        record = parse_csv(csv_bytes(), "pilot-001")[0]
        text = "Native heading: outcome table"
        packet = {"metrics": [{"id": "metric-1", "variant": record["variant"], "slice": record["slice"],
                               **{key: record[key] for key in ["eligible", "observed", "successful", "unresolved"]},
                               "human_minutes": {key.removesuffix("_minutes"): record[key] for key in WORK}}],
                  "sources": [{"id": "pilot-data", "spans": [{"id": "m1", "text": text}]}]}
        path = "data/demo/quality-regression.json"
        data = json.dumps(packet).encode()
        (repo / path).write_bytes(data)
        (self.bundle / "developer/provenance.json").write_text(json.dumps({
            "source_inputs": [{"path": path, "sha256": byte_hash(data)}],
            "packs": [{"pack_id": "pilot-001", "source_path": path}]}))
        (self.bundle / "developer/source-map.json").write_text(json.dumps({"mappings": [{
            "pack_id": "pilot-001", "source_id": "pilot-data", "span_id": "m1", "text_sha256": byte_hash(text.encode()),
            "document_id": "pilot-001-outcomes", "pages": [1]}]}))
        index = extract(self.bundle)
        self.assertEqual(reconcile(index, self.bundle, repo)["status"], "passed")
        index["records"][0]["handling_minutes"] = 13
        index["index_digest"] = digest({key: value for key, value in index.items() if key != "index_digest"})
        report = reconcile(index, self.bundle, repo)
        self.assertEqual(report["status"], "failed")
        self.assertTrue(any(error["kind"] == "metric_value_mismatch" for error in report["errors"]))
        self.assertEqual(index["records"][0]["handling_minutes"], 13)

    def test_capture_no_overwrite_and_deterministic_digest(self):
        first, second = extract(self.bundle), extract(self.bundle)
        self.assertEqual(first, second)
        path = self.bundle / "index.json"
        write_json_exclusive(path, first)
        with self.assertRaises(FileExistsError):
            write_json_exclusive(path, second)
        self.assertEqual(json.loads(path.read_text()), first)


if __name__ == "__main__":
    unittest.main(verbosity=2)
