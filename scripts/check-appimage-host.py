#!/usr/bin/env python3
"""Read-only preflight for an ordinary user's mounted x64 UniLens AppImage trial.

Run on the actual intended Linux account, preferably a fresh disposable VM.
Does not read or execute an AppImage, open a device, mount anything, or change
host policy. Exit 2 = blocked; exit 0 = no listed blocker, NOT a launch pass.
"""
import json
import os
import platform
import stat


def device_kind():
    try:
        # Match the target seen by this process, including a device symlink.
        mode = os.stat("/dev/fuse").st_mode
    except FileNotFoundError:
        return "missing"
    except OSError:
        return "unknown"
    if not stat.S_ISCHR(mode):
        return "not-character-device"
    if not os.access("/dev/fuse", os.R_OK | os.W_OK):
        return "permission-check-failed"
    return "character-device-access-check-passed"


def assess(system, machine, uid, fuse):
    blockers = []
    if system != "Linux":
        blockers.append("linux-required")
    if machine.lower() not in ("x86_64", "amd64"):
        blockers.append("native-x64-target-required")
    if uid is None or uid == 0:
        blockers.append("standard-user-required")
    if fuse != "character-device-access-check-passed":
        blockers.append("fuse-device-unavailable-or-unverified")
    return {
        "schemaVersion": 1,
        "status": "blocked" if blockers else "no-listed-blocker",
        "fuseDevice": fuse,
        "blockers": blockers,
        "mountedRuntime": "not-tested",
        "electronSandbox": "not-tested",
        "guiFirstRunAndExit": "not-tested",
    }


if __name__ == "__main__":
    system = platform.system()
    report = assess(system, platform.machine(), getattr(os, "geteuid", lambda: None)(),
                    device_kind() if system == "Linux" else "not-applicable")
    print(json.dumps(report, sort_keys=True))
    raise SystemExit(2 if report["blockers"] else 0)
