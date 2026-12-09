"""Offline verifier for the exact merged Actions metadata archive, not installer bytes.

python3 scripts/verify-candidate-evidence.py RUN_ID COMMIT ARCHIVE_SHA256 RUN.json ARTIFACT.json BUNDLE.zip
Supply independent pins and saved, trusted REST run/artifact records for peteVo/unilens.
All three files are local; no archive extraction, network requests or signing-key trust.
"""

import hashlib
import io
import json
import os
import re
import stat
import sys
import zipfile


TARGETS = {
    "linux-appimage-x64": ("UniLens-{}.AppImage", "smoke-linux-appimage.json", "linux", "extracted-appimage"),
    "linux-deb-x64": ("unilens-desktop_{}_amd64.deb", "smoke-linux-deb.json", "linux", "installed-deb"),
    "windows-nsis-x64": ("UniLens-{}-windows-x64-setup.exe", "smoke-windows-nsis.json", "win32", "installed-nsis"),
    "windows-portable-x64": ("UniLens-{}-windows-x64-portable.exe", None, None, "manifest-only-no-gui-report"),
}
SHA256 = r"[a-f0-9]{64}"
VERSION = r"(?:0|[1-9][0-9]{0,7})(?:\.(?:0|[1-9][0-9]{0,7})){2}"


def require(condition):
    if not condition:
        raise ValueError("unmatched evidence")


def unique(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result)
        result[key] = value
    return result


def decode(data):
    return json.loads(data.decode("utf-8-sig"), object_pairs_hook=unique)


def number(n, high):
    return type(n) is int and 0 < n <= high


def bounded(file, cap):
    require(stat.S_ISREG(os.lstat(file).st_mode))
    flags = os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0) | getattr(os, "O_BINARY", 0)
    with os.fdopen(os.open(file, flags), "rb") as stream:
        info = os.fstat(stream.fileno())
        require(stat.S_ISREG(info.st_mode) and number(info.st_size, cap))
        data = stream.read(cap + 1)
        require(len(data) == info.st_size)
        return data


def verify(run_id, commit, digest, run_file, artifact_file, zip_file):
    require(re.fullmatch(r"[1-9][0-9]{0,17}", run_id) and re.fullmatch(r"[0-9a-f]{40}", commit) and re.fullmatch(SHA256, digest))
    run = decode(bounded(run_file, 256 * 1024))
    artifact = decode(bounded(artifact_file, 64 * 1024))
    repo = run["repository"]
    require(repo["full_name"] == "peteVo/unilens" and number(repo["id"], 2**53-1))
    require(type(run["head_repository"]["id"]) is int and run["head_repository"]["id"] == repo["id"]
            and type(run["id"]) is int and run["id"] == int(run_id) and run["head_sha"] == commit)
    # The artifact REST record doesn't independently identify a rerun attempt; never
    # pair a later attempt with an older retained artifact by run ID alone.
    require(run["path"] == ".github/workflows/desktop-candidates.yml" and run["event"] == "workflow_dispatch"
            and run["status"] == "completed" and run["conclusion"] == "success" and type(run["run_attempt"]) is int and run["run_attempt"] == 1)
    source = artifact["workflow_run"]
    require(all(type(source[k]) is int for k in ("id", "repository_id", "head_repository_id"))
            and source["id"] == int(run_id) and source["head_sha"] == commit and source["repository_id"] == repo["id"]
            and source["head_repository_id"] == repo["id"] and artifact["name"] == "unilens-candidate-manifest"
            and number(artifact["id"], 2**53-1) and artifact["digest"] == "sha256:" + digest)
    blob = bounded(zip_file, 256 * 1024)
    require(hashlib.sha256(blob).hexdigest() == digest)
    expected = {"desktop-candidate.json", "SHA256SUMS"} | {v[1] for v in TARGETS.values() if v[1]}
    with zipfile.ZipFile(io.BytesIO(blob)) as archive:
        members = archive.infolist()
        require(len(members) == len(expected) and {i.filename for i in members} == expected)
        files = {}
        for member in members:
            require(number(member.file_size, 65536) and member.compress_type in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED))
            with archive.open(member) as stream:
                files[member.filename] = stream.read(65537)
            require(len(files[member.filename]) == member.file_size)

    manifest = decode(files["desktop-candidate.json"])
    require(set(manifest) == {"application", "version", "commit", "artifacts"} and manifest["application"] == "org.unilens.desktop"
            and manifest["commit"] == commit and re.fullmatch(VERSION, manifest["version"]))
    rows = manifest["artifacts"]
    require(isinstance(rows, list) and len(rows) == len(TARGETS))
    by_target = {r["target"]: r for r in rows}
    require(by_target.keys() == TARGETS.keys())
    checksums = []
    results = []
    runtimes = set()
    for target, (template, report, platform, scope) in TARGETS.items():
        row = by_target[target]
        require(set(row) == {"target", "filename", "sha256", "bytes"} and row["filename"] == template.format(manifest["version"])
                and number(row["bytes"], 1024**3) and re.fullmatch(SHA256, row["sha256"]))
        checksums.append(row["sha256"] + "  " + row["filename"])
        evidence = {"target": target, "filename": row["filename"], "sha256": row["sha256"], "bytes": row["bytes"], "scope": scope}
        if report:
            smoke = decode(files[report])
            require(set(smoke) == {"platform", "electron", "node", "workingSetKiB", "startupMs", "pdfMs",
                                   "mockDownload", "sandboxDisabled", "defaultOffScreensVerified"})
            require(smoke["platform"] == platform and smoke["sandboxDisabled"] is False and smoke["defaultOffScreensVerified"] is True
                    and type(smoke["mockDownload"]) is bool and all(number(smoke[k], 2**53-1) for k in ("workingSetKiB", "startupMs", "pdfMs"))
                    and all(re.fullmatch(VERSION, smoke[k]) for k in ("electron", "node")))
            runtimes.add((smoke["electron"], smoke["node"]))
            evidence["reportSha256"] = hashlib.sha256(files[report]).hexdigest()
        results.append(evidence)
    require(len(runtimes) == 1 and sorted(files["SHA256SUMS"].decode("utf-8-sig").splitlines()) == sorted(checksums))
    return {"repository": repo["full_name"], "runId": run_id, "attempt": 1, "commit": commit, "version": manifest["version"],
            "artifactId": artifact["id"], "archiveSha256": digest, "targets": results,
            "limits": "Reports are associated by producer filenames and OS, not embedded target attestations. No local installer-byte, SBOM, real-device, upgrade/rollback or portable GUI verification."}


if __name__ == "__main__":
    if len(sys.argv) != 7:
        sys.exit("Usage: verify-candidate-evidence.py RUN_ID COMMIT ARCHIVE_SHA256 RUN.json ARTIFACT.json BUNDLE.zip")
    try:
        print(json.dumps(verify(*sys.argv[1:]), indent=2))
    except Exception:
        sys.exit("Candidate evidence rejected: check independent pins, run and artifact records, archive and per-target reports.")
