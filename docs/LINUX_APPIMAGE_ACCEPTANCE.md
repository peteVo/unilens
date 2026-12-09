# Linux AppImage normal-launch pilot

The [selected unsigned candidate](CANDIDATE_EVIDENCE.md) passed extracted Linux payload smoke. That test does not mount the AppImage. A reliable normal launch requires both a usable mount and ordinary Electron sandbox operation; a desktop icon, FUSE device, or process start alone proves neither.

## Hosted runtime-only result

The [opt-in Ubuntu 24.04 run](https://github.com/peteVo/unilens/actions/runs/48429100768) independently matched the original candidate run/commit, the Linux archive and the exact AppImage digest. Its evidence fixtures passed. The pinned runtime's `--appimage-mount` probe returned 1 without an observed read-only FUSE mount; the runner's library lookup did not list FUSE 2. This suggests an unavailable runtime dependency, but does not diagnose the portable binary on a compatible clean system. No software was installed, no host policy changed, no extraction fallback was used, and the app itself was not launched. Do not retry the same environment unchanged as a substitute for the clean-account test.

## Disposable test account

Use a standard non-admin account on an explicitly approved clean Linux x64 system or VM. Keep its default sandboxing and security policy. Download the exact candidate before the offline observation, check the selected artifact's SHA-256 from the evidence page, and record the result. A mismatch stops the test. Do not copy any personal profile into the test account.

1. Optionally run `python3 scripts/check-appimage-host.py` from that account. **Blocked** means a listed basic prerequisite was missing or unverified. **No listed blocker** is not a FUSE or launch pass. Prefer recording what the system is missing to configuring or weakening a development/security environment.
2. Ensure the file is marked executable as an ordinary user. Start the AppImage itself, as downloaded, without extraction options, policy or sandbox overrides, extra tooling flags, or administrative privileges. For offline first-run acceptance, do this with the approved disposable machine offline; use synthetic data only. Stop and record any OS or application error without bypassing it.
3. While UniLens is running, verify the FUSE mount belongs to the AppImage you just launched. Use a read-only mount table observation, such as the target and filesystem type from `findmnt`, and match the actual running executable to that mount, not an unrelated FUSE entry. Do not publish local paths or raw process details.
4. Choose English at setup, verify **Today** appears, and close the app normally. Check that the just-observed mount goes away without forced unmount or broader process cleanup. If the mount or clean exit cannot be observed, leave that part open.

Record candidate commit and file digest, distro/version and VM versus physical hardware, whether the machine was offline, exact categories of mount/first-run/exit observed, and any blocker. This does not cover installed Debian behavior, physical desktop features or a release authorization.
