import hashlib
import json
import pathlib
import runpy
import tempfile
import unittest
import zipfile

manifest = runpy.run_path(str(pathlib.Path(__file__).resolve().parents[1] / "scripts/beta-rehearsal.py"))["manifest"]


class Rehearsal(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = pathlib.Path(tmp.name)
        rows = []
        self.args = {}
        for platform, pairs, reports in [
            ("linux", [("linux-deb-x64", "unilens-desktop_1.2.3_amd64.deb"),
                       ("linux-appimage-x64", "UniLens-1.2.3.AppImage")], ["deb", "appimage"]),
            ("windows", [("windows-nsis-x64", "UniLens-1.2.3-windows-x64-setup.exe"),
                         ("windows-portable-x64", "UniLens-1.2.3-windows-x64-portable.exe")], ["nsis"]),
        ]:
            path = self.root / (platform + ".zip")
            with zipfile.ZipFile(path, "w") as archive:
                for target, name in pairs:
                    body = target.encode()
                    rows.append(dict(target=target, filename=name, bytes=len(body), sha256=hashlib.sha256(body).hexdigest()))
                    archive.writestr(name, body)
                for name in [f"SHA256SUMS-{platform}", f"desktop-candidate-{platform}.json",
                             *(f"smoke-{platform}-{r}.json" for r in reports)]:
                    archive.writestr(name, b"fixture")
            self.args[platform + "_zip"] = path
            self.args[platform + "_sha256"] = hashlib.sha256(path.read_bytes()).hexdigest()
        self.data = dict(repository="peteVo/unilens", runId="1", attempt=1, commit="1"*40, version="1.2.3", targets=rows)

    def verify(self, **overrides):
        path = self.root / "index.json"
        path.write_text(json.dumps(self.data))
        return manifest(**(self.args | dict(index=path, index_sha256=hashlib.sha256(path.read_bytes()).hexdigest()) | overrides))

    def test_exact_unsigned_outputs(self):
        result = self.verify()
        self.assertEqual([x["target"] for x in result["files"]], ["linux-deb-x64", "windows-nsis-x64"])
        self.assertFalse(result["publicationAuthorized"])
        self.assertEqual(result, self.verify())

    def test_input_pin(self):
        with self.assertRaisesRegex(ValueError, "pin mismatch"):
            self.verify(windows_sha256="0"*64)

    def test_wrong_target(self):
        self.data["targets"][1]["target"] = "linux-rpm"
        with self.assertRaisesRegex(ValueError, "target set"):
            self.verify()

    def test_wrong_filename(self):
        self.data["targets"][0]["filename"] = "../candidate.deb"
        with self.assertRaisesRegex(ValueError, "indexed file"):
            self.verify()

    def test_wrong_inner_hash(self):
        self.data["targets"][2]["sha256"] = "0"*64
        with self.assertRaisesRegex(ValueError, "SHA-256 mismatch"):
            self.verify()

    def test_unexpected_file_even_with_pinned_zip(self):
        path = self.args["linux_zip"]
        with zipfile.ZipFile(path, "a") as archive:
            archive.writestr("other", b"x")
        with self.assertRaisesRegex(ValueError, "archive members"):
            self.verify(linux_sha256=hashlib.sha256(path.read_bytes()).hexdigest())


if __name__ == "__main__":
    unittest.main()
