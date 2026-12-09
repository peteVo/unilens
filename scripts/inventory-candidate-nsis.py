"""Read-only Windows NSIS component evidence; no subprocess, extraction or installation.

On the trusted, quiescent disposable Windows candidate runner, after its own install/smoke,
before uninstall: python scripts/inventory-candidate-nsis.py capture VERSION > capture.json
Offline: python scripts/inventory-candidate-nsis.py verify VERIFIED_INDEX.json CAPTURE_SHA256 capture.json
Supply a trusted verify-candidate-evidence.py index AND a capture from the same trusted job
with an independently pinned capture hash. JSON content alone cannot establish origin.
"""
import ctypes
import hashlib
import json
import os
from pathlib import Path, PureWindowsPath
import re
import stat
import sys

TARGET = "windows-nsis-x64"
REPO = "peteVo/unilens"
MIB = 1024**2
# Exact required flat filenames only. Do not discover names or traverse installed subtrees.
FILES = {"UniLens.exe": ("AMD64-PE32+-executable", 512*MIB),
         "ffmpeg.dll": ("AMD64-PE32+-dll", 64*MIB),
         "LICENSE.electron.txt": ("notice-file", MIB),
         "LICENSES.chromium.html": ("notice-file", 64*MIB)}
VERSION = r"(?:0|[1-9][0-9]{0,7})(?:\.(?:0|[1-9][0-9]{0,7})){2}"
HEX = r"[a-f0-9]{64}"


def need(ok):
    if not ok:
        raise ValueError("invalid evidence")


def parse(data):
    def unique(pairs):
        d = dict(pairs)
        need(len(d) == len(pairs))
        return d
    return json.loads(data.decode("utf-8-sig"), object_pairs_hook=unique)


def check_context(c):
    need(c["repository"] == REPO and c["target"] == TARGET and type(c["attempt"]) is int and c["attempt"] == 1
         and re.fullmatch(r"[1-9][0-9]{0,17}", c["runId"]) and re.fullmatch(r"[a-f0-9]{40}", c["commit"])
         and re.fullmatch(VERSION, c["version"]))


def measure(stream, cap, expected=None):
    digest = hashlib.sha256()
    size = 0
    head = bytearray()
    while part := stream.read(min(512*1024, cap + 1 - size)):
        size += len(part)
        need(size <= cap)
        digest.update(part)
        if expected and len(head) < 66048:
            head.extend(part[:66048-len(head)])
    need(size > 0)
    if expected and expected.startswith("AMD64"):
        need(head[:2] == b"MZ")
        offset = int.from_bytes(head[60:64], "little")
        header = head[offset:]
        u16 = lambda at: int.from_bytes(header[at:at+2], "little")
        need(64 <= offset <= 65536 and len(header) >= 136 and header[:4] == b"PE\0\0"
             and u16(4) == 0x8664 and 1 <= u16(6) <= 96 and 112 <= u16(20) <= 4096
             and offset + 24 + u16(20) + 40*u16(6) <= size and u16(24) == 0x20b
             and u16(22) & 2 and bool(u16(22) & 0x2000) == expected.endswith("-dll"))
    return {"bytes": size, "sha256": digest.hexdigest()}


def local_path(raw):
    # No UNC, device namespace, relative, ADS, dot components or trailing alias characters.
    need(isinstance(raw, str) and re.fullmatch(r"[A-Za-z]:\\[^/]+", raw))
    parts = raw[3:].split("\\")
    need(all(re.fullmatch(r"[A-Za-z0-9_. -]{1,128}", p) and p[-1] not in ". " and
             not re.fullmatch(r"(?i)(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?", p) for p in parts))
    need(len(parts) <= 32 and len(raw) < 248)
    return PureWindowsPath(raw)


def attributes_ok(attrs, directory):
    return not (attrs & (0x400 | 0x40)) and bool(attrs & 0x10) == directory  # reparse/device/directory


def locked_read(path, reader):
    """Pin each local ancestor before opening its child. Never follow a reparse-point leaf.
    Share READ only: fail if a writer/deleter already owns an incompatible handle;
    retain parents until the last byte is read. Operates only on the designated hosted tree.
    """
    import msvcrt
    from ctypes import wintypes as w
    from contextlib import ExitStack
    k = ctypes.WinDLL("kernel32", use_last_error=True)
    create = k.CreateFileW
    create.argtypes = [w.LPCWSTR, w.DWORD, w.DWORD, w.LPVOID, w.DWORD, w.DWORD, w.HANDLE]
    create.restype = w.HANDLE
    class Info(ctypes.Structure):
        _fields_ = [("attrs", w.DWORD), ("times", w.FILETIME*3), ("volume", w.DWORD),
                    ("sizeHi", w.DWORD), ("sizeLo", w.DWORD), ("links", w.DWORD), ("index", w.DWORD*2)]
    info = k.GetFileInformationByHandle
    info.argtypes = [w.HANDLE, ctypes.POINTER(Info)]
    k.CloseHandle.argtypes = [w.HANDLE]
    k.GetFileType.argtypes = [w.HANDLE]
    k.GetDriveTypeW.argtypes = [w.LPCWSTR]
    need(k.GetDriveTypeW(path.anchor) == 3)  # local fixed disk on trusted runner
    with ExitStack() as stack:
        # The fixed drive anchor is the trusted root; pin every named component below it.
        for item in [*reversed(path.parents[:-1]), path]:
            directory = item != path
            # OPEN_EXISTING | OPEN_REPARSE_POINT; BACKUP_SEMANTICS permits directory handles.
            h = create(str(item), 0x80 if directory else 0x80000000, 1, None, 3, 0x02200000, None)
            need(h not in (None, ctypes.c_void_p(-1).value))
            cleanup = ExitStack()
            stack.enter_context(cleanup)
            cleanup.callback(k.CloseHandle, h)
            st = Info()
            need(info(h, ctypes.byref(st)) and k.GetFileType(h) == 1 and attributes_ok(st.attrs, directory))
            if not directory:
                need(st.links == 1)  # refuse even a fixed-name hard-link alias
                fd = msvcrt.open_osfhandle(h, os.O_RDONLY | os.O_BINARY)
                cleanup.pop_all()  # ownership moved to the CRT descriptor
                with os.fdopen(fd, "rb") as f:
                    return reader(f)


def small(f):
    raw = f.read(65537)
    need(0 < len(raw) <= 65536)
    return raw


def capture(version, env, read=locked_read):
    need(os.name == "nt" and env["GITHUB_ACTIONS"] == "true" and env["RUNNER_ENVIRONMENT"] == "github-hosted"
         and env["RUNNER_OS"] == "Windows" and env["RUNNER_ARCH"] == "X64" and env["GITHUB_RUN_ATTEMPT"] == "1"
         and env["GITHUB_WORKFLOW"] == "Desktop candidates" and env["GITHUB_EVENT_NAME"] == "workflow_dispatch")
    c = {"repository": env["GITHUB_REPOSITORY"], "target": TARGET, "commit": env["GITHUB_SHA"], "version": version,
         "attempt": 1, "runId": env["GITHUB_RUN_ID"]}
    check_context(c)
    root = local_path(env["RUNNER_TEMP"]) / "unilens-installed"
    release = local_path(env["GITHUB_WORKSPACE"]) / "apps" / "desktop" / "release"
    name = "UniLens-" + version + "-windows-x64-setup.exe"
    installer = read(release / name, lambda f: measure(f, 1024*MIB))
    smoke = read(release / "smoke-windows-nsis.json", small)
    s = parse(smoke)
    need(s["platform"] == "win32" and s["sandboxDisabled"] is False and s["defaultOffScreensVerified"] is True)
    rows = []
    for n, (kind, cap) in sorted(FILES.items()):
        rows.append({"name": n, "kind": kind, **read(root / n, lambda f: measure(f, cap, kind))})
    return {"schema": 1, **c, "installer": installer, "smokeSha256": hashlib.sha256(smoke).hexdigest(), "files": rows}


def verify(index, capture_raw, pin):
    need(len(capture_raw) <= 65536 and re.fullmatch(HEX, pin) and hashlib.sha256(capture_raw).hexdigest() == pin)
    c = parse(capture_raw)
    check_context(c)
    need(set(c) == {"schema","repository","target","commit","version","attempt","runId","installer","smokeSha256","files"}
         and type(c["schema"]) is int and c["schema"] == 1)
    need(all(type(c[k]) is type(index[k]) and c[k] == index[k] for k in ("repository","commit","version","attempt","runId"))
         and re.fullmatch(HEX, index["archiveSha256"]) and isinstance(index["targets"], list) and len(index["targets"]) == 4)
    selected = [r for r in index["targets"] if r["target"] == TARGET]
    need(len(selected) == 1)
    r = selected[0]
    need(r["scope"] == "installed-nsis" and r["filename"] == "UniLens-" + c["version"] + "-windows-x64-setup.exe"
         and re.fullmatch(HEX, r["reportSha256"]) and c["smokeSha256"] == r["reportSha256"]
         and re.fullmatch(HEX, r["sha256"]) and type(r["bytes"]) is int and 0 < r["bytes"] <= 1024*MIB
         and c["installer"] == {"sha256":r["sha256"],"bytes":r["bytes"]} and type(c["installer"]["bytes"]) is int)
    need(isinstance(c["files"], list) and len(c["files"]) == len(FILES))
    for row, n in zip(c["files"], sorted(FILES)):
        kind, cap = FILES[n]
        need(set(row) == {"name","kind","bytes","sha256"} and row["name"] == n and row["kind"] == kind
             and type(row["bytes"]) is int and 0 < row["bytes"] <= cap and re.fullmatch(HEX, row["sha256"]))
    return {**c, "captureSha256": pin, "archiveSha256": index["archiveSha256"],
            "scope": "Four allowlisted files in a trusted disposable installed NSIS tree; PE identity is header-only.",
            "limits": "Installer and smoke pins match selected evidence. Not proof of installation derivation, signature, license content, complete SBOM, or portable execution."}


def local_document(path):
    p = Path(path)
    need(".." not in p.parts)
    if os.name == "nt":
        return locked_read(local_path(str(p.absolute())), small)
    # Offline verification on POSIX: open relative to pinned directory handles, never
    # follow a named link. A FIFO or oversized regular file cannot stall the verifier.
    from contextlib import ExitStack
    p = p.absolute()
    with ExitStack() as stack:
        parent = os.open(p.anchor, os.O_DIRECTORY | os.O_RDONLY)
        stack.callback(os.close, parent)
        for name in p.parts[1:-1]:
            parent = os.open(name, os.O_DIRECTORY | os.O_RDONLY | os.O_NOFOLLOW, dir_fd=parent)
            stack.callback(os.close, parent)
        fd = os.open(p.name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=parent)
        with os.fdopen(fd, "rb") as f:
            s = os.fstat(fd)
            need(stat.S_ISREG(s.st_mode) and 0 < s.st_size <= 65536)
            return small(f)


if __name__ == "__main__":
    try:
        args = sys.argv[1:]
        if len(args) == 2 and args[0] == "capture":
            report = capture(args[1], os.environ)
        elif len(args) == 4 and args[0] == "verify":
            report = verify(parse(local_document(args[1])), local_document(args[3]), args[2])
        else:
            sys.exit("Usage: inventory-candidate-nsis.py capture VERSION | verify VERIFIED_INDEX.json CAPTURE_SHA256 CAPTURE.json")
        print(json.dumps(report, sort_keys=True, indent=2))
    except Exception:
        sys.exit("Windows installed inventory rejected: check runner, selected evidence and fixed layout.")
