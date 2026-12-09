"""Offline byte comparison for selected 0.2.0 candidate run 48414836910.
Usage: python3 scripts/inventory-selected-linux-pair.py EXACT.AppImage EXACT.deb
Optional Linux-only developer tool: a local C compiler and libsquashfuse
development headers/library are required. No package is installed or executed.
"""
import json
import os
from pathlib import Path
import runpy
import struct
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
deb = runpy.run_path(str(HERE / "inventory-candidate-deb.py"))
check = deb["check"]
APP = "b1b85ae06f562c350c66a943eac36b14e21b8dc18ef610191892e44e7ff98a14"
DEB = "79d6a0cd02c8a63e0b28ee8bf63865353d7a8f0b9fc28b519785fd2ed0c69fec"
PDF = "resources/app/assets/pdf.worker.min-CjEcRF4W.mjs"


def offset(f, size):
    f.seek(0)
    h = f.read(64)
    check(len(h) == 64 and h[:7] == b"\x7fELF\x02\x01\x01")
    start = struct.unpack_from("<Q", h, 40)[0]
    width, count = struct.unpack_from("<HH", h, 58)
    end = start + width * count
    check(start >= 64 and width == 64 and count > 0 and end + 4 <= size)
    f.seek(end)
    check(f.read(4) == b"hsqs")
    return end


def stamp(f):
    st = os.fstat(f.fileno())
    return st.st_size, st.st_mtime_ns, st.st_ctime_ns


def pinned(f, size, digest):
    check(deb["hashed"](f, size) == digest and not f.read(1))
    f.seek(0)


def members(rows, native):
    labels = {row["component"]: row for row in rows}
    paths = {path: labels[label] for path, label in deb["fixed"].items()}
    paths[PDF] = labels["bundled-pdf-worker"]
    check(set(native) == {"unilens", "chrome-sandbox", "chrome_crashpad_handler",
                          "libffmpeg.so", "libvk_swiftshader.so", "libvulkan.so.1"})
    for name in native:
        if name in paths:
            check(all(paths[name][key] == native[name][key] for key in ("bytes", "sha256")))
        paths[name] = native[name]
    check(len(paths) == 18)
    return paths


def compare(image_path, deb_path):
    with deb["regular"](image_path, 256*1024**2) as image, deb["regular"](deb_path, 256*1024**2) as pkg:
        im, dp = stamp(image), stamp(pkg)
        pinned(image, im[0], APP)
        pinned(pkg, dp[0], DEB)
        start = offset(image, im[0])
        native = {}
        wanted = members(deb["payload"](pkg, dp[0], native), native)
        with tempfile.TemporaryDirectory(prefix="unilens-archive-reader.") as work:
            helper = str(Path(work) / "reader")
            # Compile only our fixed source, not anything from either package.
            subprocess.run(["cc", str(HERE / "read-squashfs-member.c"), "-o", helper, "-lsquashfuse"],
                           cwd=work, check=True, timeout=30)
            matches = []
            for name, row in sorted(wanted.items()):
                fd = image.fileno()
                args = [helper, str(fd), str(start), name, str(row["bytes"])]
                with subprocess.Popen(args, pass_fds=(fd,), stdin=subprocess.DEVNULL,
                                      stdout=subprocess.PIPE) as child:
                    try:
                        actual = deb["hashed"](child.stdout, row["bytes"])
                        check(child.stdout.read(1) == b"" and child.wait(timeout=10) == 0)
                    finally:
                        if child.poll() is None:
                            child.kill()
                check(actual == row["sha256"])
                matches.append({"file": name, "bytes": row["bytes"], "sha256": actual})
        check(im == stamp(image) and dp == stamp(pkg))
    return {"schemaVersion": 1, "candidateRun": "48414836910", "appImageSha256": APP, "debSha256": DEB,
            "squashfsOffset": start, "matches": matches,
            "scope": "Fixed regular-file contents only. No mounts, wrapper execution, permissions, SBOM or license determination."}


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    try:
        print(json.dumps(compare(*sys.argv[1:]), indent=2))
    except (ValueError, KeyError, OSError, subprocess.SubprocessError):
        sys.exit("Linux comparison unavailable or rejected: check exact pins, installed compiler/libsquashfuse and file layout.")
