import hashlib
import io
import json
from pathlib import Path
import runpy
import shutil
import stat
import subprocess
import sys
import tempfile
import unittest
import warnings
import zipfile

script = Path(__file__).resolve().parents[1] / "scripts" / "verify-local-file-actions.py"
module = runpy.run_path(str(script))
verify, targets, features = (module[k] for k in ("verify", "TARGETS", "FEATURES"))
H = lambda data: hashlib.sha256(data).hexdigest()


class FeatureEvidence(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp(prefix="unilens-feature-evidence-"))
        self.addCleanup(shutil.rmtree, self.dir)
        self.index_file, self.z = self.dir/"index.json", self.dir/"fixture.zip"
        self.index = {"repository": "peteVo/unilens", "commit": "1"*40, "runId": "12345", "attempt": 1,
                      "version": "0.2.0", "archiveSha256": "7"*64, "artifactId": 17, "limits": "Synthetic index.",
                      "targets": [{"target": k, "filename": name.format("0.2.0"), "bytes": 42, "sha256": H(k.encode()),
                                   "scope": scope, **({"reportSha256": H(report.encode())} if report else {})}
                                  for k, (name, report, _, scope) in targets.items()]}
        self.index_file.write_text(json.dumps(self.index))
        self.target = "linux-deb-x64"
        self.member = features[self.target][1]

    def report(self, target):
        return {"observation": "unilens-local-file-actions-v1", "locale": "de", "calendarPreviewNoImport": True,
                "explicitCalendarImport": True, "selectedManagedPdfVerified": True, "repository": "peteVo/unilens",
                "commit": self.index["commit"], "runId": self.index["runId"], "attempt": "1", "target": target,
                "installerSha256": H(target.encode())}

    def bundle(self, entries):
        b = io.BytesIO()
        with zipfile.ZipFile(b, "w", zipfile.ZIP_DEFLATED) as z:
            for member, raw in entries:
                z.writestr(member, raw)
        blob = b.getvalue()
        self.z.write_bytes(blob)
        return H(blob)

    def test_two_separately_pinned_targets_and_cli(self):
        for target, (artifact, member) in features.items():
            raw = (json.dumps(self.report(target))+"\n").encode()
            pin = self.bundle([(member, raw)])
            result = verify(self.index_file,target,pin,self.z)
            self.assertEqual(result, {**self.report(target),"expectedArtifactName": artifact, "featureArchiveSha256": pin,
                                      "candidateIndexArchiveSha256": self.index["archiveSha256"], "reportSha256": H(raw)})
            p = subprocess.run([sys.executable,str(script),str(self.index_file),target,pin,str(self.z)], capture_output=True, check=True)
            self.assertEqual(json.loads(p.stdout), result)
            self.assertFalse(p.stderr)

    def test_report_semantics_exact_types_and_keys(self):
        for key, value in [("commit","2"*40),("repository","other"),("runId","2"),("attempt",1),("attempt","2"),
                           ("target","windows-nsis-x64"),("installerSha256",H(b"windows-nsis-x64")),("locale","en"),
                           ("observation","other"),("calendarPreviewNoImport",1),("explicitCalendarImport",False),
                           ("selectedManagedPdfVerified","true"),("extra","private data")]:
            with self.subTest(key=key,value=value):
                raw = json.dumps({**self.report(self.target),key:value})
                pin = self.bundle([(self.member,raw)])
                with self.assertRaises(ValueError): verify(self.index_file,self.target,pin,self.z)
        raw=json.dumps(self.report(self.target))
        for bad in ['{"attempt":"1",'+raw[1:],json.dumps({k:v for k,v in self.report(self.target).items() if k!="locale"})]:
            pin=self.bundle([(self.member,bad)])
            with self.assertRaises(ValueError): verify(self.index_file,self.target,pin,self.z)

    def test_target_archive_member_count_pins_and_bounds(self):
        raw=json.dumps(self.report(self.target))
        regular=(self.member,raw)
        link=zipfile.ZipInfo(self.member);link.external_attr=(stat.S_IFLNK|0o777)<<16
        for entries in [[],[regular,("other","not expected")],[regular,regular],[("folder/"+self.member,raw)],
                        [(features["windows-nsis-x64"][1],raw)],[(self.member," "*2049+raw)],[(link,raw)]]:
            with warnings.catch_warnings():
                warnings.simplefilter("ignore",UserWarning);pin=self.bundle(entries)
            with self.assertRaises(ValueError): verify(self.index_file,self.target,pin,self.z)
        pin=self.bundle([regular])
        for target,digest in [(self.target,"0"*64),("windows-nsis-x64",pin),("windows-portable-x64",pin)]:
            with self.assertRaises(ValueError): verify(self.index_file,target,digest,self.z)
        self.z.write_bytes(self.z.read_bytes()+b" "*32768)
        with self.assertRaises(ValueError): verify(self.index_file,self.target,H(self.z.read_bytes()),self.z)

    def test_index_rejects_noncanonical_or_ambiguous_context(self):
        pin=self.bundle([(self.member,json.dumps(self.report(self.target)))])
        rows=self.index["targets"]
        for patch in [{"attempt":True},{"runId":12345},{"version":"0.2.1"},{"repository":"other"},
                      {"targets":rows[:-1]+[rows[1]]},{"targets":rows+[rows[1]]},
                      {"targets":[rows[0],{**rows[1],"scope":"manifest-only-no-gui-report"},*rows[2:]]}]:
            self.index_file.write_text(json.dumps({**self.index,**patch}))
            with self.assertRaises((ValueError,TypeError)): verify(self.index_file,self.target,pin,self.z)
        self.index_file.write_text('{"attempt":1,'+json.dumps(self.index)[1:])
        with self.assertRaises(ValueError): verify(self.index_file,self.target,pin,self.z)


if __name__=="__main__":
    unittest.main()
