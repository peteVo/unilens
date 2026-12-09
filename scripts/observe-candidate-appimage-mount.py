"""Hosted-only mount diagnostic. No app, AppRun, installation or extraction."""
import ctypes.util
import hashlib
import os
from pathlib import Path
import platform
import signal
import stat
import subprocess
import sys
import tempfile
import time

NAME = "UniLens-0.2.0.AppImage"
SHA256 = "b1b85ae06f562c350c66a943eac36b14e21b8dc18ef610191892e44e7ff98a14"
SIZE = 157173588


def fuse_mounts(text):
    # This runtime generates simple .mount_* names. Reject escaped paths
    # rather than interpreting arbitrary mountpoint text as a command/path.
    points = {}
    for line in text.splitlines():
        left, sep, right = line.partition(" - ")
        a, b = left.split(), right.split()
        if sep and len(a) >= 6 and len(b) >= 2 and (b[0] == "fuse" or b[0].startswith("fuse.")):
            points[a[4]] = ("ro" in a[5].split(","), a[0])
    return points


def mounted():
    return fuse_mounts(Path("/proc/self/mountinfo").read_text())


def exact_observation(output, baseline, current):
    for line in output.splitlines():
        path = Path(line)
        if (len(line) < 512 and path.is_absolute() and path.name.startswith(".mount_")
                and "\\" not in line and line not in baseline and current.get(line, (False,))[0]):
            return line
    return None


def signal_owned(group, sig):
    try:
        os.killpg(group, sig)
    except ProcessLookupError:
        pass


def run(candidate):
    if (os.environ.get("GITHUB_ACTIONS") != "true" or os.environ.get("RUNNER_ENVIRONMENT") != "github-hosted"
            or platform.system() != "Linux" or platform.machine() != "x86_64" or os.geteuid() == 0):
        raise SystemExit("BLOCKED: requires the designated standard-user GitHub-hosted Ubuntu runner")
    info = candidate.lstat()
    if candidate.name != NAME or not stat.S_ISREG(info.st_mode) or info.st_size != SIZE:
        raise SystemExit("REFUSED: unexpected candidate")
    with candidate.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != SHA256:
            raise SystemExit("REFUSED: candidate digest")
    if not Path("/dev/fuse").is_char_device() or not os.access("/dev/fuse", os.R_OK | os.W_OK):
        raise SystemExit("BLOCKED: /dev/fuse unavailable to the runner user")
    baseline = mounted()
    # Never recursively remove a path that might still contain a mount.
    # This entire disposable runner is discarded after the job.
    scratch = tempfile.mkdtemp(prefix="unilens-mount-probe.", dir=os.environ["RUNNER_TEMP"])
    try:
        with tempfile.TemporaryFile() as output:
            proc = subprocess.Popen([str(candidate), "--appimage-mount"], cwd=scratch,
                                    env={"HOME": scratch, "TMPDIR": scratch, "PATH": "/usr/bin:/bin", "LC_ALL": "C"},
                                    start_new_session=True, stdin=subprocess.DEVNULL, stdout=output,
                                    stderr=subprocess.DEVNULL)
            observed = None
            try:
                until = time.monotonic() + 15
                while time.monotonic() < until and proc.poll() is None:
                    text = os.pread(output.fileno(), 4096, 0).decode("ascii", "replace")
                    observed = exact_observation(text, baseline, mounted())
                    if observed:
                        break
                    time.sleep(.15)
            finally:
                # The verified runtime normally handles SIGINT and unmounts. All
                # signals target only the new process group; never unmount by name.
                for sig, duration in [(signal.SIGINT, 5), (signal.SIGTERM, 2), (signal.SIGKILL, 2)]:
                    if proc.poll() is not None:
                        break
                    signal_owned(proc.pid, sig)
                    try:
                        proc.wait(timeout=duration)
                    except subprocess.TimeoutExpired:
                        pass
                if proc.poll() is None:
                    raise SystemExit("BLOCKED: runtime did not terminate within deadline")
                # No unrelated FUSE activity is expected on this disposable runner.
                # If any new mount remains, do not claim clean teardown.
                until = time.monotonic() + 3
                while set(mounted()) - set(baseline) and time.monotonic() < until:
                    time.sleep(.15)
                try:
                    os.killpg(proc.pid, 0)
                except ProcessLookupError:
                    pass
                else:
                    raise SystemExit("BLOCKED: runtime process group remained; discard runner")
                if set(mounted()) - set(baseline):
                    raise SystemExit("BLOCKED: new FUSE mount still present; discard runner")
            if not observed:
                fuse2 = bool(ctypes.util.find_library("fuse"))
                raise SystemExit("BLOCKED: no new read-only FUSE mount matched the pinned runtime output "
                                 f"(runtime return code {proc.returncode}; libfuse2 listed: {fuse2}). "
                                 "No installation or fallback attempted.")
    finally:
        try:
            os.rmdir(scratch)  # succeeds only if empty
        except OSError:
            raise SystemExit("BLOCKED: probe scratch not empty; discard runner")
    print("OBSERVED: exact candidate runtime mounted read-only and mount disappeared after stopping it. "
          "GUI, default application launch, Electron sandbox, and physical-device acceptance NOT tested.")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("usage: observe-candidate-appimage-mount.py /path/to/selected/AppImage")
    run(Path(sys.argv[1]).absolute())
