"""Run offline with: python3 -B tests/candidate-evidence.test.py"""
import hashlib
import io
import json
from pathlib import Path
import runpy
import subprocess
import sys
import tempfile
import unittest
from zipfile import ZipFile

script = Path(__file__).resolve().parents[1] / "scripts" / "verify-candidate-evidence.py"
module = runpy.run_path(str(script))
verify = module["verify"]
commit = "b" * 40


class CandidateEvidence(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.run = {"id": 375, "run_attempt": 1, "repository": {"id": 789, "full_name": "peteVo/unilens"},
                    "head_repository": {"id": 789}, "head_sha": commit, "path": ".github/workflows/desktop-candidates.yml",
                    "status": "completed", "conclusion": "success", "event": "workflow_dispatch"}
        self.artifact = {"id": 102, "name": "unilens-candidate-manifest",
                         "workflow_run": {"id": 375, "head_sha": commit, "repository_id": 789, "head_repository_id": 789}}
        self.manifest = {"application": "org.unilens.desktop", "commit": commit, "version": "0.2.0", "artifacts": []}
        self.files = {}
        sums = []
        for n, (target, (name, report, platform, _)) in enumerate(module["TARGETS"].items(), 1):
            name, digest = name.format("0.2.0"), str(n) * 64
            self.manifest["artifacts"].append(dict(target=target, filename=name, sha256=digest, bytes=n))
            sums.append(digest + "  " + name)
            if report:
                self.files[report] = json.dumps(dict(platform=platform, electron="45.6.1", node="24.23.0",
                    workingSetKiB=100, startupMs=20, pdfMs=12, mockDownload=False, sandboxDisabled=False, defaultOffScreensVerified=True))
        self.files["SHA256SUMS"] = "\n".join(sums) + "\n"

    def stage(self):
        self.files["desktop-candidate.json"] = json.dumps(self.manifest)
        blob = io.BytesIO()
        with ZipFile(blob, "w") as archive:
            for name, value in self.files.items():
                archive.writestr(name, value)
        data = blob.getvalue()
        digest = hashlib.sha256(data).hexdigest()
        self.artifact["digest"] = "sha256:" + digest
        files = [self.root/name for name in ("run.json","artifact.json","merged.zip")]
        files[0].write_text(json.dumps(self.run)); files[1].write_text(json.dumps(self.artifact)); files[2].write_bytes(data)
        return ["375", commit, digest, *(str(p) for p in files)]

    def test_complete_metadata_is_not_portable_gui_or_sbom(self):
        args = self.stage()
        result = verify(*args)
        self.assertEqual(len(result["targets"]), 4)
        portable = result["targets"][-1]
        self.assertEqual(portable["scope"], "manifest-only-no-gui-report")
        self.assertNotIn("reportSha256", portable)
        self.assertEqual(sum("reportSha256" in row for row in result["targets"]), 3)
        cli = subprocess.run([sys.executable, "-B", str(script), *args], text=True, capture_output=True, check=True)
        self.assertEqual(json.loads(cli.stdout), result)
        self.assertNotIn(str(self.root), cli.stdout)

    def test_archived_bytes_not_just_filenames(self):
        args = self.stage()
        (self.root/"merged.zip").write_bytes((self.root/"merged.zip").read_bytes() + b"changed")
        cli = subprocess.run([sys.executable, "-B", str(script), *args], text=True, capture_output=True)
        self.assertNotEqual(cli.returncode, 0)
        self.assertFalse(cli.stdout)
        self.assertNotIn(str(self.root), cli.stderr)

    def test_wrong_run_commit_attempt_and_bundle_name(self):
        for obj, field, invalid in ((self.run,"run_attempt",2),(self.run,"conclusion","failure"),
                (self.artifact,"name","unilens-performance-Windows"),(self.artifact["workflow_run"],"id",376),
                (self.artifact["workflow_run"],"head_repository_id",701),(self.manifest,"commit","a"*40)):
            with self.subTest(field=field):
                old = obj[field]; obj[field] = invalid
                with self.assertRaises(ValueError): verify(*self.stage())
                obj[field] = old

    def test_missing_or_misplaced_report_and_checksum(self):
        key = "smoke-windows-nsis.json"; saved = self.files.pop(key)
        with self.assertRaises(ValueError): verify(*self.stage())
        self.files[key] = self.files["smoke-linux-deb.json"]
        with self.assertRaises(ValueError): verify(*self.stage())
        self.files[key] = saved
        self.files["smoke-windows-portable.json"] = saved
        with self.assertRaises(ValueError): verify(*self.stage())
        del self.files["smoke-windows-portable.json"]
        self.files["SHA256SUMS"] = self.files["SHA256SUMS"].replace("1"*64,"a"*64)
        with self.assertRaises(ValueError): verify(*self.stage())

    def test_refuses_unexpected_smoke_field_even_with_matching_archive_pin(self):
        name = "smoke-linux-deb.json"; report = json.loads(self.files[name])
        report["profile"] = "not-for-output"; self.files[name] = json.dumps(report)
        with self.assertRaises(ValueError): verify(*self.stage())


if __name__ == "__main__":
    unittest.main()
