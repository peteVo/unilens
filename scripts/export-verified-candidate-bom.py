"""Export a partial CycloneDX 1.6 file inventory from independently pinned reports.

Not a release SBOM, authenticator, dependency graph, or license determination.
Only existing selected DEB and installed NSIS verifier output is supported.
"""
import argparse
import hashlib
import json
import os
import re
import stat


def require(condition):
    if not condition:
        raise ValueError("invalid or unmatched candidate evidence")


def digest(value):
    require(isinstance(value, str) and re.fullmatch(r"[a-f0-9]{64}", value))
    return value


def distinct_pairs(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result)
        result[key] = value
    return result


def read_pin(path, expected):
    digest(expected)
    # Never follow a final-component symlink or block on a FIFO.
    check = os.lstat(path)
    require(stat.S_ISREG(check.st_mode))
    fd = os.open(path, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0)
                 | getattr(os, "O_BINARY", 0))
    with os.fdopen(fd, "rb") as f:
        opened = os.fstat(f.fileno())
        require(stat.S_ISREG(opened.st_mode) and os.path.samestat(check, opened))
        raw = f.read(262145)
    require(0 < len(raw) <= 262144 and hashlib.sha256(raw).hexdigest() == expected)
    return json.loads(raw.decode("utf-8"), object_pairs_hook=distinct_pairs)


OPTIONS = {
    "linux-deb-x64": "installed-deb",
    "windows-nsis-x64": "installed-nsis",
}
WIN = {"LICENSE.electron.txt", "LICENSES.chromium.html", "UniLens.exe", "ffmpeg.dll"}
LINUX = {"application-asar", "bundled-pdf-worker", "chromium-notices-file",
         "electron-license-file", "installed-runtime-executable"} | {
    "source-" + font + "-" + part
    for font in ("sans-3", "serif-4") for part in ("latin", "latin-ext", "notice", "vietnamese")
}
NATIVE = {"unilens", "chrome-sandbox", "chrome_crashpad_handler", "libffmpeg.so", "libEGL.so",
          "libGLESv2.so", "libvk_swiftshader.so", "libvulkan.so.1"}


def source_identity(index, report, target):
    require(target in OPTIONS and isinstance(index, dict) and isinstance(report, dict))
    require(index["repository"] == "peteVo/unilens" and type(index["attempt"]) is int and index["attempt"] == 1)
    for k, pattern in {"commit": r"[a-f0-9]{40}", "runId": r"[1-9][0-9]{0,17}",
                       "version": r"[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}"}.items():
        require(isinstance(index[k], str) and re.fullmatch(pattern, index[k]))
        require(index[k] == report[k])
    require(report["target"] == target and digest(index["archiveSha256"]) == report["archiveSha256"])
    matches = [row for row in index["targets"] if row["target"] == target]
    require(len(matches) == 1)
    artifact = matches[0]
    v = index["version"]
    expected = f"unilens-desktop_{v}_amd64.deb" if target == "linux-deb-x64" else f"UniLens-{v}-windows-x64-setup.exe"
    require(artifact["filename"] == expected and artifact["scope"] == OPTIONS[target])
    require(digest(artifact["reportSha256"]) == report["smokeSha256"])
    return artifact


def measure(row):
    require(type(row["bytes"]) is int and 0 < row["bytes"] <= 1024**3)
    return row["bytes"], digest(row["sha256"])


def measures(rows, key, allowed, require_all=True):
    require(isinstance(rows, list) and 0 < len(rows) <= len(allowed))
    out = {}
    for row in rows:
        name = row[key]
        require(isinstance(name, str) and name in allowed and name not in out)
        out[name] = measure(row)
    if require_all:
        require(set(out) == allowed)
    return out


def prop(name, value):
    return {"name": "unilens:evidence:" + name, "value": str(value)}


def export(index, report, target):
    artifact = source_identity(index, report, target)
    size, sha = measure(artifact)
    elf_types = {}
    if target == "linux-deb-x64":
        require(report["debSha256"] == sha)
        files = measures(report["measuredPackageFiles"], "component", LINUX)
        native = report.get("nativePayload")
        if native is not None:
            rows = measures(native["files"], "name", NATIVE, False)
            require(rows.pop("unilens", None) == files["installed-runtime-executable"])
            files.update(rows)
            for row in native["files"]:
                if "elfType" in row:
                    require(row["elfType"] in ("ET_EXEC", "ET_DYN"))
                    # The DEB verifier measures the runtime twice. Keep one component.
                    name = "installed-runtime-executable" if row["name"] == "unilens" else row["name"]
                    elf_types[name] = row["elfType"]
        scope = "selected packaged regular files"
    else:
        require(report["repository"] == index["repository"] and type(report["attempt"]) is int and report["attempt"] == 1)
        require(type(report["schema"]) is int and report["schema"] == 1)
        require(measure(report["installer"]) == (size, sha))
        files = measures(report["files"], "name", WIN)
        scope = "selected files observed after installation; not a wrapper inventory"
    root = "artifact:" + target
    return {
        "$schema": "http://cyclonedx.org/schema/bom-1.6.schema.json",
        "bomFormat": "CycloneDX", "specVersion": "1.6", "version": 1,
        "metadata": {"component": {"type": "application", "bom-ref": root, "name": artifact["filename"],
                                  "version": index["version"], "hashes": [{"alg": "SHA-256", "content": sha}]},
                     "properties": [prop("coverage", scope), prop("run", index["runId"]),
                                    prop("commit", index["commit"]), prop("archive-sha256", index["archiveSha256"]),
                                    prop("artifact-bytes", size)]},
        "components": [{"type": "file", "bom-ref": "observed-file:" + name, "name": name,
                        "hashes": [{"alg": "SHA-256", "content": checksum}],
                        "properties": [prop("bytes", count)] + (
                            [prop("elf-type", elf_types[name])] if name in elf_types else [])} for name, (count, checksum) in sorted(files.items())],
        "compositions": [{"aggregate": "incomplete", "assemblies": [root]}],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("target", choices=OPTIONS)
    parser.add_argument("index")
    parser.add_argument("index_sha256")
    parser.add_argument("inventory")
    parser.add_argument("inventory_sha256")
    arg = parser.parse_args()
    try:
        index = read_pin(arg.index, arg.index_sha256)
        report = read_pin(arg.inventory, arg.inventory_sha256)
        print(json.dumps(export(index, report, arg.target), sort_keys=True))
    except (ValueError, KeyError, TypeError, OSError, AttributeError, RecursionError):
        parser.exit(2, "Unmatched, unsafe or malformed candidate evidence. No BOM emitted.\n")


if __name__ == "__main__":
    main()
