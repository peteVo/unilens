"""python3 -B tests/candidate-deb-inventory.test.py (stdlib; no install or app launch)."""
import hashlib
import io
import json
from pathlib import Path
import runpy
import subprocess
import sys
import tarfile
import tempfile
import unittest

script = Path(__file__).resolve().parents[1] / "scripts" / "inventory-candidate-deb.py"
module = runpy.run_path(str(script))
sha = lambda b: hashlib.sha256(b).hexdigest()


def deb_fixture(omit=None, content_for=None, extra_names=()):
    data = io.BytesIO()
    with tarfile.open(fileobj=data, mode="w:xz") as tf:
        names = [*module["fixed"], "resources/app/assets/pdf.worker.min-abc123.mjs", "unlisted-file", *extra_names]
        for name in names:
            if name == omit:
                continue
            member = tarfile.TarInfo("./opt/UniLens/" + name)
            content = (content_for or {}).get(name, ("synthetic " + name).encode())
            member.size = len(content); tf.addfile(member, io.BytesIO(content))
    result = bytearray(b"!<arch>\n")
    for name, body in (("debian-binary", b"2.0\n"), ("control.tar.xz", b"inert"), ("data.tar.xz", data.getvalue())):
        result += f"{name+'/':16}{0:<12}{0:<6}{0:<6}{'100644':8}{len(body):<10}`\n".encode() + body
        if len(body) % 2:
            result += b"\n"
    return bytes(result)


class PackagedSubset(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.index = self.root / "index.json"
        self.smoke = self.root / "smoke.json"
        self.deb = self.root / "unilens-desktop_0.2.0_amd64.deb"
        self.raw = b'{"platform":"linux","sandboxDisabled":false,"electron":"45.6.1","node":"24.23.0"}'
        self.smoke.write_bytes(self.raw)
        self.stage(deb_fixture())

    def stage(self, blob):
        self.deb.write_bytes(blob)
        self.idx = dict(repository="peteVo/unilens", runId="123", commit="a"*40, attempt=1, archiveSha256="b"*64,
                        version="0.2.0", targets=[dict(target="linux-deb-x64", scope="installed-deb", filename=self.deb.name,
                        sha256=sha(blob), bytes=len(blob), reportSha256=sha(self.raw))])
        self.index.write_text(json.dumps(self.idx))

    def verify(self):
        return module["inventory"](self.index, self.smoke, self.deb)

    def test_hashes_actual_fixed_set_and_uses_only_bound_runtime_versions(self):
        result = self.verify()
        self.assertEqual(result["runtimeReportedByInstalledSmoke"], {"electron":"45.6.1","node":"24.23.0"})
        files = {f["component"]: f for f in result["measuredPackageFiles"]}
        self.assertEqual(sorted(files), [f["component"] for f in result["measuredPackageFiles"]])
        self.assertEqual(len(files), 13)
        self.assertEqual(files["electron-license-file"]["sha256"], sha(b"synthetic LICENSE.electron.txt"))
        self.assertNotIn("unlisted-file", str(result))
        cli = subprocess.run([sys.executable, "-B", str(script), str(self.index), str(self.smoke), str(self.deb)], capture_output=True, check=True)
        self.assertEqual(json.loads(cli.stdout), result)

    def test_native_reports_direct_elf_headers_and_whole_bytes_only(self):
        elf = bytearray(64)
        elf[:7] = b"\x7fELF\x02\x01\x01"
        elf[16:24] = bytes.fromhex("02003e0001000000")
        elf[52:54] = b"\x40\x00"
        exe = bytes(elf) + b"synthetic runtime"
        elf[16] = 3
        library = bytes(elf) + b"synthetic library"
        data = {"unilens": exe, "libffmpeg.so": library, "resources/nested.node": library}
        self.stage(deb_fixture(content_for=data, extra_names=["libffmpeg.so", "resources/nested.node"]))
        cli = [sys.executable, "-B", str(script), "--native", str(self.index), str(self.smoke), str(self.deb)]
        report = json.loads(subprocess.run(cli, capture_output=True, check=True).stdout)
        self.assertEqual(report["measuredPackageFiles"], self.verify()["measuredPackageFiles"])
        self.assertEqual(report["nativePayload"]["files"], [
            {"name": "libffmpeg.so", "elfType": "ET_DYN", "bytes": len(library), "sha256": sha(library)},
            {"name": "unilens", "elfType": "ET_EXEC", "bytes": len(exe), "sha256": sha(exe)}])
        self.assertNotIn("nested.node", str(report))
        self.assertNotIn("nativePayload", self.verify())
        for content, names in [
                ({"unilens": exe[:-25]}, []),
                ({"unilens": exe[:18] + b"\xb7\x00" + exe[20:]}, []),
                ({"unilens": exe, "unreviewed-helper": library}, ["unreviewed-helper"]),
                ({"unilens": exe, "libffmpeg.so": b"text only"}, ["libffmpeg.so"]),
                ({"unilens": exe, "libffmpeg.so": library}, ["libffmpeg.so", "libffmpeg.so"])]:
            with self.subTest(names=names):
                self.stage(deb_fixture(content_for=content, extra_names=names))
                attempt = subprocess.run(cli, capture_output=True)
                self.assertNotEqual(attempt.returncode, 0)
                self.assertFalse(attempt.stdout)
                self.assertNotIn(str(self.root).encode(), attempt.stderr)
                self.assertNotIn(b"unreviewed-helper", attempt.stderr)

    def test_rejects_relabelled_tampered_or_incomplete_deb(self):
        self.deb.write_bytes(self.deb.read_bytes()[:-1])
        with self.assertRaises(ValueError): self.verify()
        self.stage(deb_fixture("LICENSES.chromium.html"))
        with self.assertRaises(ValueError): self.verify()
        self.idx["targets"][0]["target"] = "linux-appimage-x64"
        self.index.write_text(json.dumps(self.idx))
        with self.assertRaises(ValueError): self.verify()

    def test_rejects_report_from_another_capture(self):
        self.smoke.write_bytes(self.raw + b"\n")
        cli = subprocess.run([sys.executable, "-B", str(script), str(self.index), str(self.smoke), str(self.deb)], capture_output=True)
        self.assertNotEqual(cli.returncode, 0)
        self.assertFalse(cli.stdout)
        self.assertNotIn(str(self.root).encode(), cli.stderr)


if __name__ == "__main__":
    unittest.main()
