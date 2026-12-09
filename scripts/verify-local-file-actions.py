"""Offline association of one optional installed-feature report. No extraction or application launch.

python3 scripts/verify-local-file-actions.py VERIFIED_INDEX.json TARGET FEATURE_ARCHIVE_SHA256 FEATURE.zip
First independently verify the candidate index with verify-candidate-evidence.py. Pin the *feature*
ZIP digest from the trusted Actions artifact record for the expected name in that same run, not from
the unverified download. A matching report is an unsigned producer observation, not an independent
rerun of the installer or an authentication of the package. Neither input file is modified.
"""
import hashlib
import io
import json
from pathlib import Path
import re
import runpy
import stat
import sys
import zipfile

# Fixed, checked-in sibling only; shares the index producer's bounded readers, naming rules and scopes.
common = runpy.run_path(str(Path(__file__).with_name("verify-candidate-evidence.py")))
need, bounded, decode, number = (common[k] for k in ("require", "bounded", "decode", "number"))
TARGETS = common["TARGETS"]
FEATURES = {
    "linux-deb-x64": ("unilens-local-file-actions-linux", "local-file-actions-deb.json"),
    "windows-nsis-x64": ("unilens-local-file-actions-windows", "local-file-actions-nsis.json"),
}
FLAGS = {"calendarPreviewNoImport", "explicitCalendarImport", "selectedManagedPdfVerified"}


def sha256(value):
    return type(value) is str and re.fullmatch(common["SHA256"], value)


def verify(index_path, target, pin, archive_path):
    need(target in FEATURES and sha256(pin))
    index = decode(bounded(index_path, 32 * 1024))
    need(type(index) is dict and set(index) == {"repository", "runId", "attempt", "commit", "version",
                                               "artifactId", "archiveSha256", "targets", "limits"})
    need(index["repository"] == "peteVo/unilens" and re.fullmatch(r"[1-9][0-9]{0,17}", index["runId"])
         and type(index["attempt"]) is int and index["attempt"] == 1 and re.fullmatch(r"[a-f0-9]{40}", index["commit"])
         and index["version"] == "0.2.0" and number(index["artifactId"], 2**53-1) and sha256(index["archiveSha256"])
         and type(index["limits"]) is str and 0 < len(index["limits"]) <= 512)
    rows = index["targets"]
    need(type(rows) is list and len(rows) == len(TARGETS))
    by_target = {r["target"]: r for r in rows}
    need(by_target.keys() == TARGETS.keys())
    for key, (template, smoke, _, scope) in TARGETS.items():
        r = by_target[key]
        need(set(r) == {"target", "filename", "bytes", "sha256", "scope"} | ({"reportSha256"} if smoke else set())
             and r["filename"] == template.format(index["version"]) and r["scope"] == scope and sha256(r["sha256"])
             and number(r["bytes"], 1024**3) and (not smoke or sha256(r["reportSha256"])))
    artifact_name, member_name = FEATURES[target]
    blob = bounded(archive_path, 32 * 1024)
    need(hashlib.sha256(blob).hexdigest() == pin)
    with zipfile.ZipFile(io.BytesIO(blob)) as z:
        infos = z.infolist()
        need(len(infos) == 1 and not z.comment)
        i = infos[0]
        need(i.orig_filename == i.filename == member_name and not i.is_dir() and not i.comment
             and not i.flag_bits & 1 and i.compress_type in (zipfile.ZIP_DEFLATED, zipfile.ZIP_STORED)
             and stat.S_IFMT(i.external_attr >> 16) in (0, stat.S_IFREG) and not i.external_attr & 0x18
             and number(i.file_size, 2048))
        with z.open(i) as f:
            raw = f.read(2049)
        need(len(raw) == i.file_size)
    report = decode(raw)
    need(type(report) is dict and set(report) == FLAGS | {"repository", "commit", "runId", "attempt", "target",
                                                           "installerSha256", "locale", "observation"})
    need(report["observation"] == "unilens-local-file-actions-v1" and report["locale"] == "de"
         and all(report[k] is True for k in FLAGS) and report["attempt"] == "1"
         and all(report[k] == index[k] for k in ("repository", "commit", "runId"))
         and report["target"] == target and report["installerSha256"] == by_target[target]["sha256"])
    return {**report, "expectedArtifactName": artifact_name, "featureArchiveSha256": pin,
            "reportSha256": hashlib.sha256(raw).hexdigest(), "candidateIndexArchiveSha256": index["archiveSha256"]}


if __name__ == "__main__":
    if len(sys.argv) != 5:
        sys.exit("Usage: verify-local-file-actions.py VERIFIED_INDEX.json TARGET FEATURE_ARCHIVE_SHA256 FEATURE.zip")
    try:
        print(json.dumps(verify(*sys.argv[1:]), indent=2))
    except Exception:
        sys.exit("Installed feature evidence rejected: check the trusted index, target and independent feature archive pin.")
