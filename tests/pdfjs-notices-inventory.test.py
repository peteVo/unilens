import hashlib
import json
from pathlib import Path
import runpy
import struct
import tempfile
import unittest

TOOL = runpy.run_path(str(Path(__file__).resolve().parents[1] / "scripts/inventory-pdfjs-notices.py"))


class PdfNotices(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.ref = self.root / "pkg"
        self.ref.mkdir()
        self.asar = self.root / "sample"
        self.tree = {"files": {}}
        self.body = bytearray()
        self.manifest = dict(zip(("name", "version", "license"), TOOL["EXPECTED"]))
        self.labels = {}
        for rel in ("package.json", *TOOL["NOTICES"]):
            b = json.dumps(self.manifest).encode() if rel == "package.json" else rel.encode()
            f = self.ref / rel
            f.parent.mkdir(parents=True, exist_ok=True)
            f.write_bytes(b + (b"\n" if rel == "package.json" else b""))
            parts = ("node_modules/pdfjs-dist/" + rel).split("/")
            node = self.tree
            for part in parts[:-1]:
                node = node["files"].setdefault(part, {"files": {}})
            label = {"offset": str(len(self.body)), "size": len(b)}
            self.labels[rel] = node["files"][parts[-1]] = label
            self.body.extend(b)

    def check(self, raw=None, replace_len=None, pin=None):
        raw = json.dumps(self.tree).encode() if raw is None else raw
        content = raw + bytes(-len(raw) % 4)
        head = struct.pack("<4I", 4, len(content)+8, len(content)+4, len(raw) if replace_len is None else replace_len)
        self.asar.write_bytes(head + content + self.body)
        pin = pin or hashlib.sha256(self.asar.read_bytes()).hexdigest()
        return TOOL["inventory"](self.asar, pin, self.ref)

    def test_scoped_success_with_reformatted_manifest(self):
        got = self.check()
        self.assertEqual(len(got["noticesMatchingReference"]), 11)
        self.assertFalse(got["manifest"]["bytesMatchReference"])
        self.assertTrue(got["manifest"]["metadataMatches"])

    def test_pin_and_header(self):
        for kwargs in ({"pin": "0"*64}, {"replace_len": 5*1024*1024}, {"raw": b'{"files":{},"files":{}}'}):
            with self.subTest(kwargs=kwargs), self.assertRaises(ValueError):
                self.check(**kwargs)

    def test_invalid_archive_entries(self):
        leaf = self.labels["LICENSE"]
        for patch in ({"link": "outside"}, {"unpacked": True}, {"offset": "-1"},
                      {"offset": "9999999999"}, {"offset": "0"}, {"size": True}, {"size": 0}):
            saved = leaf.copy()
            with self.subTest(patch=patch), self.assertRaises(ValueError):
                leaf.update(patch)
                self.check()
            leaf.clear()
            leaf.update(saved)

    def test_reference_disagreement_and_links(self):
        (self.ref / "LICENSE").write_text("wrong")
        with self.assertRaises(ValueError):
            self.check()
        (self.ref / "LICENSE").unlink()
        (self.ref / "LICENSE").symlink_to(self.ref / "cmaps/LICENSE")
        with self.assertRaises(ValueError):
            self.check()

    def test_missing_notice_or_wrong_metadata(self):
        p = self.ref / "package.json"
        old = p.read_bytes()
        p.write_text(json.dumps({**self.manifest, "license": "MIT"}))
        with self.assertRaises(ValueError):
            self.check()
        p.write_bytes(old)
        (self.ref / "wasm/LICENSE_QCMS").unlink()
        with self.assertRaises(OSError):
            self.check()


if __name__ == "__main__":
    unittest.main()
