#!/usr/bin/env python3
"""Read pinned local candidate evidence. Output a two-file unsigned rehearsal manifest only."""
import argparse
import hashlib
import json
import os
import re
import stat
import sys
import zipfile
from contextlib import contextmanager


def require(ok, message):
    if not ok:
        raise ValueError(message)


def unique(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result, "duplicate JSON key")
        result[key] = value
    return result


def digest(value):
    return isinstance(value, str) and re.fullmatch(r"[a-f0-9]{64}", value)


def stamp(fd):
    info = os.fstat(fd)
    return (info.st_mode, info.st_size, info.st_mtime_ns, info.st_ctime_ns)


@contextmanager
def checked(path, pin, cap):
    require(digest(pin), "invalid trusted SHA-256 pin")
    fd = os.open(path, os.O_RDONLY | os.O_NONBLOCK | os.O_NOFOLLOW)
    with os.fdopen(fd, "rb") as stream:
        before = stamp(fd)
        require(stat.S_ISREG(before[0]) and 0 < before[1] <= cap, "invalid input file")
        require(hashlib.file_digest(stream, "sha256").hexdigest() == pin, "input pin mismatch")
        stream.seek(0)
        yield stream
        require(stamp(fd) == before, "verified input changed during inspection")


def manifest(index, index_sha256, linux_zip, linux_sha256, windows_zip, windows_sha256):
    with checked(index, index_sha256, 1 << 20) as stream:
        raw = stream.read((1 << 20) + 1)
    require(hashlib.sha256(raw).hexdigest() == index_sha256, "index changed")
    data = json.loads(raw, object_pairs_hook=unique)
    require(data["repository"] == "peteVo/unilens" and re.fullmatch(r"[0-9a-f]{40}", data["commit"])
            and re.fullmatch(r"[1-9][0-9]{0,17}", data["runId"])
            and type(data["attempt"]) is int and data["attempt"] == 1, "unexpected candidate identity")
    version = data["version"]
    require(re.fullmatch(r"(?:0|[1-9][0-9]{0,7})(?:\.(?:0|[1-9][0-9]{0,7})){2}", version), "unexpected version")
    names = {
        "linux-deb-x64": f"unilens-desktop_{version}_amd64.deb",
        "linux-appimage-x64": f"UniLens-{version}.AppImage",
        "windows-nsis-x64": f"UniLens-{version}-windows-x64-setup.exe",
        "windows-portable-x64": f"UniLens-{version}-windows-x64-portable.exe",
    }
    rows = {r["target"]: r for r in data["targets"]}
    require(len(data["targets"]) == 4 and rows.keys() == names.keys(), "unexpected index target set")
    for target, row in rows.items():
        require(row["filename"] == names[target] and digest(row["sha256"])
                and type(row["bytes"]) is int and 0 < row["bytes"] <= 1 << 29, "unexpected indexed file")
    files = []
    for platform, target, reports, path, pin in [
        ("linux", "linux-deb-x64", ["deb", "appimage"], linux_zip, linux_sha256),
        ("windows", "windows-nsis-x64", ["nsis"], windows_zip, windows_sha256),
    ]:
        allowed = {n for t, n in names.items() if t.startswith(platform + "-")}
        allowed.update([f"SHA256SUMS-{platform}", f"desktop-candidate-{platform}.json"])
        allowed.update(f"smoke-{platform}-{r}.json" for r in reports)
        with checked(path, pin, 1 << 30) as stream, zipfile.ZipFile(stream) as archive:
            members = archive.infolist()
            require(len(members) == len(allowed) and {m.orig_filename for m in members} == allowed,
                    "unexpected archive members")
            for m in members:
                require(not m.flag_bits & 1 and not m.is_dir()
                        and stat.S_IFMT(m.external_attr >> 16) in (0, stat.S_IFREG),
                        "nonregular archive member")
            row = rows[target]
            member = archive.getinfo(names[target])
            require(member.file_size == row["bytes"], "selected file size mismatch")
            with archive.open(member) as content:
                require(hashlib.file_digest(content, "sha256").hexdigest() == row["sha256"],
                        "selected file SHA-256 mismatch")
        files.append({k: row[k] for k in ("target", "filename", "bytes", "sha256")})
    return {"schema": 1, "purpose": "unsigned-rehearsal-only", "publicationAuthorized": False,
            "source": {k: data[k] for k in ("repository", "runId", "attempt", "commit", "version")},
            "indexSha256": index_sha256, "files": files}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, epilog="Supply independently trusted pins, not hashes from untrusted input.")
    for arg in ("index", "index-sha256", "linux-zip", "linux-sha256", "windows-zip", "windows-sha256"):
        parser.add_argument("--" + arg, required=True)
    try:
        print(json.dumps(manifest(**vars(parser.parse_args())), indent=2))
    except (ValueError, KeyError, TypeError, OSError, zipfile.BadZipFile, RuntimeError) as error:
        sys.exit(f"Beta rehearsal refused: {error}")
