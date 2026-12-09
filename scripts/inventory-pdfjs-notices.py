"""Read-only scoped PDF.js notice comparison: ASAR, independently known SHA-256,
and an explicitly selected local pdfjs-dist package directory. Prints hashes
and fixed public labels only. Does not unpack, execute or fetch a package.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
import stat
import struct
import sys

NOTICES = ("LICENSE", "cmaps/LICENSE", "iccs/LICENSE", "standard_fonts/LICENSE_FOXIT",
           "standard_fonts/LICENSE_LIBERATION", "wasm/LICENSE_JBIG2", "wasm/LICENSE_OPENJPEG",
           "wasm/LICENSE_PDFJS_JBIG2", "wasm/LICENSE_PDFJS_OPENJPEG", "wasm/LICENSE_PDFJS_QCMS",
           "wasm/LICENSE_QCMS")
EXPECTED = ("pdfjs-dist", "6.4.299", "Apache-2.0")


def need(ok):
    if not ok:
        raise ValueError("unverified input")


def sha(b):
    return hashlib.sha256(b).hexdigest()


def unique_object(pairs):
    out = {}
    for key, value in pairs:
        need(key not in out)
        out[key] = value
    return out


def obj(b):
    return json.loads(b.decode("utf-8"), object_pairs_hook=unique_object)


def metadata(b):
    d = obj(b)
    need(isinstance(d, dict) and tuple(d.get(k) for k in ("name", "version", "license")) == EXPECTED)


def source(root, rel):
    # The explicitly chosen root may itself be the pnpm package symlink.
    # None of the selected files or their subdirectories may redirect.
    p = root / rel
    need(p.resolve(strict=True) == p)
    st = p.stat()
    need(stat.S_ISREG(st.st_mode) and 0 < st.st_size <= 65536)
    with p.open("rb") as f:
        b = f.read(65537)
    need(len(b) == st.st_size)
    return b


def entry(header, rel):
    node = header
    for part in ("node_modules/pdfjs-dist/" + rel).split("/"):
        need(isinstance(node, dict) and "link" not in node and "unpacked" not in node
             and isinstance(node.get("files"), dict) and part in node["files"])
        node = node["files"][part]
    need(isinstance(node, dict) and not ({"files", "link", "unpacked"} & node.keys())
         and type(node.get("size")) is int and 0 < node["size"] <= 65536
         and isinstance(node.get("offset"), str) and re.fullmatch(r"0|[1-9][0-9]{0,9}", node["offset"]))
    return int(node["offset"]), node["size"]


def inventory(archive, expected_sha, reference):
    need(re.fullmatch(r"[a-f0-9]{64}", expected_sha))
    st = archive.lstat()
    need(stat.S_ISREG(st.st_mode) and 16 < st.st_size <= 128 * 1024**2)
    root = reference.resolve(strict=True)
    need(root.is_dir())
    files, spans = [], []
    with archive.open("rb") as f:
        need(hashlib.file_digest(f, "sha256").hexdigest() == expected_sha)
        f.seek(0)
        first, header_size, pickle_size, length = struct.unpack("<4I", f.read(16))
        need(first == 4 and 0 < length <= 4 * 1024**2 and pickle_size == 4 + length + (-length % 4)
             and header_size == 4 + pickle_size and 8 + header_size < st.st_size)
        header = obj(f.read(length))
        need(f.read(-length % 4) == bytes(-length % 4))
        for rel in ("package.json", *NOTICES):
            offset, size = entry(header, rel)
            start = 8 + header_size + offset
            end = start + size
            need(end <= st.st_size and all(end <= lo or start >= hi for lo, hi in spans))
            spans.append((start, end))
            f.seek(start)
            b = f.read(size)
            need(len(b) == size)
            ref = source(root, rel)
            if rel == "package.json":
                metadata(b)
                metadata(ref)
                manifest = {"bytes": size, "sha256": sha(b), "referenceSha256": sha(ref),
                            "metadataMatches": True, "bytesMatchReference": b == ref}
            else:
                need(b == ref)
                files.append({"file": rel, "bytes": size, "sha256": sha(b)})
    return {"schemaVersion": 1, "asarSha256": expected_sha, "package": EXPECTED[0],
            "version": EXPECTED[1], "declaredLicense": EXPECTED[2], "manifest": manifest,
            "noticesMatchingReference": files,
            "scope": "Fixed PDF.js notice files only; not a full SBOM, origin check, or license determination."}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("asar", type=Path)
    parser.add_argument("expected_asar_sha256")
    parser.add_argument("reference_pdfjs_package", type=Path)
    args = parser.parse_args()
    try:
        result = inventory(args.asar, args.expected_asar_sha256, args.reference_pdfjs_package)
    except (ValueError, KeyError, TypeError, OSError, RecursionError, struct.error):
        print("PDF.js notice evidence did not verify", file=sys.stderr)
        return 1
    print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
