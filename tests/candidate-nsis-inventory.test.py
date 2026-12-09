"""Synthetic-only: no installer, desktop process, Windows junction or profile is opened."""
from contextlib import redirect_stdout
import copy
import hashlib
import importlib.util
import io
import json
import runpy
import sys
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("inv", Path(__file__).parents[1] / "scripts/inventory-candidate-nsis.py")
inv = importlib.util.module_from_spec(spec)
spec.loader.exec_module(inv)


def pe(dll):
    data = bytearray(512)
    data[:2] = b"MZ"
    data[60:64] = (128).to_bytes(4, "little")
    data[128:132] = b"PE\0\0"
    for offset, value in [(4,0x8664), (6,1), (20,240), (22,2 | (0x2000 if dll else 0)), (24,0x20b)]:
        data[128+offset:130+offset] = value.to_bytes(2, "little")
    return bytes(data)


class WindowsInventory(unittest.TestCase):
    def setUp(self):
        self.files = {"UniLens.exe": pe(False), "ffmpeg.dll": pe(True), "LICENSE.electron.txt": b"notice fixture",
                      "LICENSES.chromium.html": b"html fixture", "UniLens-0.2.0-windows-x64-setup.exe": b"fixture only",
                      "smoke-windows-nsis.json": b'{"platform":"win32","sandboxDisabled":false,"defaultOffScreensVerified":true}'}
        self.env = {"RUNNER_ENVIRONMENT":"github-hosted","GITHUB_ACTIONS":"true","RUNNER_OS":"Windows","RUNNER_ARCH":"X64",
                    "GITHUB_WORKFLOW":"Desktop candidates","GITHUB_EVENT_NAME":"workflow_dispatch",
                    "GITHUB_RUN_ATTEMPT":"1","GITHUB_REPOSITORY":inv.REPO,"GITHUB_SHA":"1"*40,"GITHUB_RUN_ID":"1234",
                    "RUNNER_TEMP":r"D:\fake temp","GITHUB_WORKSPACE":r"D:\fake workspace"}
        self.seen = []
        self.c = self.collect()
        row = {"target":inv.TARGET,"filename":"UniLens-0.2.0-windows-x64-setup.exe","scope":"installed-nsis",
               "reportSha256":self.c["smokeSha256"], **self.c["installer"]}
        self.index = {k:self.c[k] for k in ("runId","commit","attempt","version","repository")}
        self.index.update(archiveSha256="a"*64, targets=[{"target":x} for x in ["linux-deb-x64","linux-appimage-x64","windows-portable-x64"]]+[row])

    def collect(self):
        def read(path, reader):
            self.seen.append(str(path))
            return reader(io.BytesIO(self.files[path.name]))
        with patch.object(inv.os, "name", "nt"):
            return inv.capture("0.2.0", self.env, read)

    def verify(self, c=None, index=None):
        raw = json.dumps(c or self.c).encode()
        return inv.verify(index or self.index, raw, hashlib.sha256(raw).hexdigest())

    def test_exact_allowlist_observations_and_pins(self):
        self.assertEqual(len(self.seen), 6)
        self.assertEqual(self.seen[2:], [str(inv.local_path(self.env["RUNNER_TEMP"]) / "unilens-installed" / n) for n in sorted(inv.FILES)])
        report = self.verify()
        self.assertEqual(report["files"],[{"name":n,"kind":inv.FILES[n][0], "bytes":len(self.files[n]),
                             "sha256":hashlib.sha256(self.files[n]).hexdigest()} for n in sorted(inv.FILES)])
        self.assertEqual(self.c, self.collect())
        self.assertNotIn("fake temp", json.dumps(report))
        self.assertNotIn("fake workspace", json.dumps(report))
        self.assertIn("Not proof", report["limits"])

    def test_invalid_context_does_not_read(self):
        for key,bad in [("RUNNER_ENVIRONMENT","self-hosted"),("RUNNER_OS","Linux"),("RUNNER_ARCH","ARM64"),
                        ("GITHUB_RUN_ATTEMPT","2"),("GITHUB_WORKFLOW","Checks"),("GITHUB_EVENT_NAME","push"),("GITHUB_REPOSITORY","other/repo"),("RUNNER_TEMP",r"D:\tmp\..\else")]:
            with self.subTest(key=key), patch.dict(self.env,{key:bad}), self.assertRaises(ValueError):
                self.collect()
        self.assertEqual(len(self.seen), 6)

    def test_file_bounds_and_pe_evidence(self):
        for data,kind,cap in [(b"",None,10),(b"123",None,2),(b"MZ","AMD64-PE32+-executable",32),
                             (pe(True),"AMD64-PE32+-executable",1024),(pe(False),"AMD64-PE32+-dll",1024),
                             (pe(False)[:300],"AMD64-PE32+-executable",1024)]:
            with self.subTest(kind=kind),self.assertRaises(ValueError):
                inv.measure(io.BytesIO(data),cap,kind)
        for offset,bad in [(132,b"\x64\xaa"),(152,b"\x0b\x01"),(60,b"\xff"*4)]:
            data=bytearray(pe(False)); data[offset:offset+len(bad)]=bad
            with self.assertRaises(ValueError):
                inv.measure(io.BytesIO(data),1024,"AMD64-PE32+-executable")

    def test_paths_and_attribute_refusals(self):
        for path in [r"\\machine\dir",r"C:\tmp\nul.txt",r"C:\tmp\foo:bar",r"C:\other.\tree",r"C:\tmp\.\tree","tmp"]:
            with self.assertRaises(ValueError):
                inv.local_path(path)
        self.assertFalse(inv.attributes_ok(0x410,True))  # directory reparse point (e.g. junction)
        self.assertFalse(inv.attributes_ok(0x400,False))
        self.assertFalse(inv.attributes_ok(0x10,False))
        self.assertTrue(inv.attributes_ok(0x10,True))
        self.assertTrue(inv.attributes_ok(0x20,False))

    def test_verify_cli_with_disposable_documents(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp); index = base / "index.json"; capture = base / "capture.json"
            index.write_text(json.dumps(self.index), encoding="utf-8")
            blob = json.dumps(self.c).encode(); capture.write_bytes(blob)
            argv = [inv.__file__, "verify", str(index), hashlib.sha256(blob).hexdigest(), str(capture)]
            out = io.StringIO()
            with patch.object(sys, "argv", argv), redirect_stdout(out):
                runpy.run_path(inv.__file__, run_name="__main__")
            self.assertEqual(json.loads(out.getvalue()), self.verify())

    def test_bounded_offline_cli_documents(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp); doc = base / "capture.json"; doc.write_bytes(b"ok")
            self.assertEqual(inv.local_document(doc), b"ok")
            doc.write_bytes(b"x"*65537)
            with self.assertRaises(ValueError):
                inv.local_document(doc)
            if inv.os.name == "posix":
                alias = base / "alias"; alias.symlink_to(base, target_is_directory=True)
                with self.assertRaises(OSError):
                    inv.local_document(alias / "capture.json")
                link = base / "link"; link.symlink_to(doc)
                with self.assertRaises(OSError):
                    inv.local_document(link)

    def test_pinned_index_and_capture_refuse_cross_context_or_rows(self):
        for k,val in [("runId","2"),("commit","3"*40),("attempt",True),("version","0.2.1")]:
            with self.assertRaises(ValueError):
                self.verify(index={**self.index,k:val})
        for k,val in [("scope","manifest-only-no-gui-report"),("reportSha256","b"*64),("bytes",20),
                      ("sha256","c"*64),("target","windows-portable-x64")]:
            ix=copy.deepcopy(self.index); ix["targets"][-1][k]=val
            with self.assertRaises(ValueError):
                self.verify(index=ix)
        for change in [lambda c:c["files"].pop(), lambda c:c["files"].__setitem__(1,c["files"][0]),
                       lambda c:c["files"][0].update(name=r"C:\Users\private"), lambda c:c.update(extra="freeform")]:
            c=copy.deepcopy(self.c); change(c)
            with self.assertRaises(ValueError):
                self.verify(c)
        with self.assertRaises(ValueError):
            inv.verify(self.index,b"{}", "0"*64)
        with self.assertRaises(ValueError):
            inv.parse(b'{"key":1,"key":2}')


if __name__ == "__main__":
    unittest.main()
