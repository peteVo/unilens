"""Measure selected files inside a verified UniLens DEB, without extracting or running it.

python3 scripts/inventory-candidate-deb.py VERIFIED_INDEX.json SMOKE_LINUX_DEB.json CANDIDATE.deb
Use the trusted output of verify-candidate-evidence.py, not a document from the package.
This consumes that provenance decision; it does not authenticate the input index itself.
"""
import hashlib
import json
import os
import re
import stat
import sys
import tarfile


def check(ok):
    if not ok:
        raise ValueError("unmatched evidence")


def regular(file, limit):
    check(stat.S_ISREG(os.lstat(file).st_mode))
    fd = os.open(file, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0) | getattr(os, "O_BINARY", 0))
    stream = os.fdopen(fd, "rb")
    s = os.fstat(fd)
    if not stat.S_ISREG(s.st_mode) or not 0 < s.st_size <= limit:
        stream.close()
        raise ValueError("unexpected file size")
    return stream


def small(file):
    with regular(file, 65536) as f:
        data = f.read(65537)
        check(len(data) <= 65536)
        return data


def hashed(f, size):
    h = hashlib.sha256()
    left = size
    while left:
        part = f.read(min(left, 512 * 1024))
        check(part)
        left -= len(part)
        h.update(part)
    return h.hexdigest()


class Slice:
    def __init__(self, stream, size):
        self.stream, self.remaining = stream, size

    def read(self, n):
        b = self.stream.read(min(n, self.remaining))
        self.remaining -= len(b)
        return b


# Current electron-builder DEB layout only. Do not list free-form package paths in output.
prefix = "opt/UniLens/"
fixed = {"unilens": "installed-runtime-executable", "resources/app.asar": "application-asar",
         "LICENSE.electron.txt": "electron-license-file", "LICENSES.chromium.html": "chromium-notices-file"}
for family, license_name in (("source-sans-3", "sourcesans3"), ("source-serif-4", "sourceserif4")):
    fixed["resources/app/fonts/" + license_name + "-OFL.txt"] = family + "-notice"
    for subset in ("latin", "latin-ext", "vietnamese"):
        fixed["resources/app/fonts/" + family + "-" + subset + ".woff2"] = family + "-" + subset


def payload(f, size):
    # Debian 2.0 ar members, with a single xz data tarball. Refuse alternate layouts
    # rather than substitute the host's runtime or execute maintainer scripts.
    check(f.read(8) == b"!<arch>\n")
    members = {}
    while f.tell() < size:
        h = f.read(60)
        check(len(h) == 60 and h[58:] == b"`\n" and h[48:58].strip().isdigit())
        name = h[:16].decode("ascii").rstrip(" /")
        length = int(h[48:58].strip())
        check(name in ("debian-binary", "control.tar.xz", "data.tar.xz") and name not in members)
        check(0 < length <= size - f.tell())
        members[name] = (f.tell(), length)
        f.seek(length + length % 2, 1)
    check(f.tell() == size and len(members) == 3)
    offset, length = members["debian-binary"]
    f.seek(offset)
    check(length == 4 and f.read(4) == b"2.0\n")
    offset, length = members["data.tar.xz"]
    f.seek(offset)
    out = {}
    total = 0
    with tarfile.open(fileobj=Slice(f, length), mode="r|xz") as contents:
        for i, member in enumerate(contents):
            total += member.size
            check(i < 10000 and 0 <= member.size <= 512 * 1024**2 and total <= 1024**3)
            name = member.name.removeprefix("./")
            if not name.startswith(prefix):
                continue
            relative = name[len(prefix):]
            label = fixed.get(relative)
            if re.fullmatch(r"resources/app/assets/pdf\.worker\.min-[A-Za-z0-9_-]+\.mjs", relative):
                label = "bundled-pdf-worker"
            if label:
                check(label not in out and member.isfile() and member.size > 0)
                with contents.extractfile(member) as reader:  # byte stream, never filesystem extraction
                    out[label] = {"component": label, "bytes": member.size, "sha256": hashed(reader, member.size)}
    check(set(out) == set(fixed.values()) | {"bundled-pdf-worker"})
    return [out[k] for k in sorted(out)]


def inventory(index_path, smoke_path, deb_path):
    idx = json.loads(small(index_path)); raw = small(smoke_path)
    check(idx["repository"] == "peteVo/unilens" and re.fullmatch(r"[a-f0-9]{40}", idx["commit"])
          and re.fullmatch(r"[1-9][0-9]{0,17}", idx["runId"]) and type(idx["attempt"]) is int and idx["attempt"] == 1
          and re.fullmatch(r"[a-f0-9]{64}", idx["archiveSha256"]))
    semver = r"(?:0|[1-9][0-9]{0,7})(?:\.(?:0|[1-9][0-9]{0,7})){2}"
    check(re.fullmatch(semver, idx["version"]))
    rows = [r for r in idx["targets"] if r["target"] == "linux-deb-x64"]
    check(len(rows) == 1)
    row = rows[0]
    check(row["scope"] == "installed-deb" and row["reportSha256"] == hashlib.sha256(raw).hexdigest())
    check(os.path.basename(deb_path) == row["filename"] == "unilens-desktop_" + idx["version"] + "_amd64.deb")
    smoke = json.loads(raw.decode("utf-8-sig"))
    check(smoke["platform"] == "linux" and smoke["sandboxDisabled"] is False
          and all(re.fullmatch(semver, smoke[k]) for k in ("electron", "node")))
    with regular(deb_path, 1024**3) as f:
        before = os.fstat(f.fileno())
        check(type(row["bytes"]) is int and before.st_size == row["bytes"] and hashed(f, before.st_size) == row["sha256"])
        f.seek(0)
        components = payload(f, before.st_size)
        after = os.fstat(f.fileno())
        check((before.st_size, before.st_mtime_ns, before.st_ctime_ns) == (after.st_size, after.st_mtime_ns, after.st_ctime_ns))
    return {"target": "linux-deb-x64", "runId": idx["runId"], "commit": idx["commit"], "version": idx["version"],
            "archiveSha256": idx["archiveSha256"], "debSha256": row["sha256"], "smokeSha256": row["reportSha256"],
            "runtimeReportedByInstalledSmoke": {"electron": smoke["electron"], "node": smoke["node"]},
            "measuredPackageFiles": components,
            "limits": "Selected DEB file bytes, not a release SBOM. No Chromium version, native-library or ASAR module inventory, license determination, Windows or AppImage coverage."}


if __name__ == "__main__":
    if len(sys.argv) != 4:
        sys.exit("Usage: inventory-candidate-deb.py VERIFIED_INDEX.json SMOKE_LINUX_DEB.json CANDIDATE.deb")
    try:
        print(json.dumps(inventory(*sys.argv[1:]), indent=2))
    except Exception:
        sys.exit("Packaged component inventory rejected: check verified index, smoke report, DEB pins and package layout.")
