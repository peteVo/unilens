import copy
import hashlib
import pathlib
import runpy
import tempfile
import unittest

m = runpy.run_path(str(pathlib.Path(__file__).resolve().parents[2] / "scripts/export-verified-candidate-bom.py"))


def evidence(target):
    deb = target == "linux-deb-x64"
    common = dict(commit="a" * 40, archiveSha256="b" * 64, version="1.2.3", runId="40")
    artifact = dict(target=target, sha256="d" * 64, bytes=12345, reportSha256="c" * 64,
                    scope=m["OPTIONS"][target], filename=(
                        "unilens-desktop_1.2.3_amd64.deb" if deb else "UniLens-1.2.3-windows-x64-setup.exe"))
    idx = {**common, "repository": "peteVo/unilens", "attempt": 1, "targets": [artifact]}
    inv = {**common, "target": target, "smokeSha256": "c" * 64}
    rows = lambda names, key: [{key: name, "bytes": 50, "sha256": "e" * 64} for name in sorted(names)]
    if deb:
        inv.update(debSha256="d" * 64, measuredPackageFiles=rows(m["LINUX"], "component"),
                   nativePayload={"files": rows({"unilens", "chrome-sandbox"}, "name")})
    else:
        inv.update(repository=idx["repository"], attempt=1, schema=1, installer=copy.deepcopy(artifact),
                   files=rows(m["WIN"], "name"))
    return idx, inv


class CandidateBom(unittest.TestCase):
    def test_partial_identity_for_both_supported_targets(self):
        for target in m["OPTIONS"]:
            i, a = evidence(target)
            d = m["export"](i, a, target)
            self.assertEqual(d["compositions"], [{"aggregate": "incomplete", "assemblies": ["artifact:" + target]}])
            self.assertEqual(d["metadata"]["component"]["hashes"][0]["content"], "d" * 64)
            self.assertNotIn("licenses", d)
            self.assertNotIn("dependencies", d)
            self.assertEqual(len(d["components"]), 14 if target.startswith("linux") else 4)
            self.assertEqual(len({x["bom-ref"] for x in d["components"]}), len(d["components"]))

    def test_mismatch_and_unexpected_paths_fail_closed(self):
        target = "linux-deb-x64"
        for key in ["commit", "archiveSha256", "debSha256", "smokeSha256", "target"]:
            i, a = evidence(target)
            a[key] = "f" * 64
            with self.assertRaises(ValueError):
                m["export"](i, a, target)
        for key, change in [("component", "../dev/secret"), ("bytes", True), ("sha256", "invalid")]:
            i, a = evidence(target)
            a["measuredPackageFiles"][0][key] = change
            with self.assertRaises(ValueError):
                m["export"](i, a, target)
        i, a = evidence(target)
        a["nativePayload"]["files"][1]["sha256"] = "0" * 64
        with self.assertRaises(ValueError):
            m["export"](i, a, target)

    def test_native_header_evidence_is_scoped_and_allowlisted(self):
        target = "linux-deb-x64"
        index, report = evidence(target)
        helper, runtime = report["nativePayload"]["files"]
        helper["elfType"], runtime["elfType"] = "ET_EXEC", "ET_DYN"
        components = m["export"](index, report, target)["components"]
        observed = {c["name"]: p["value"] for c in components for p in c["properties"]
                    if p["name"] == "unilens:evidence:elf-type"}
        self.assertEqual(observed, {"installed-runtime-executable": "ET_DYN", "chrome-sandbox": "ET_EXEC"})
        helper["elfType"] = "/private/path"
        with self.assertRaises(ValueError):
            m["export"](index, report, target)

    def test_inputs_require_pins_and_unique_json_fields(self):
        with tempfile.TemporaryDirectory() as d:
            f = pathlib.Path(d) / "in.json"
            for data, valid in [(b'{"a":1}', True), (b'{"a":1,"a":2}', False)]:
                f.write_bytes(data)
                sha = hashlib.sha256(data).hexdigest()
                if valid:
                    self.assertEqual(m["read_pin"](f, sha), {"a": 1})
                else:
                    with self.assertRaises(ValueError):
                        m["read_pin"](f, sha)
                with self.assertRaises(ValueError):
                    m["read_pin"](f, "0" * 64)


if __name__ == "__main__":
    unittest.main()
