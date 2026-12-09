# Windows portable candidate: what would count as a launch

**Current status: wrapper launch unverified.** The [candidate workflow](../.github/workflows/desktop-candidates.yml) checks the portable EXE's size and PE header; its GUI smoke launches the **installed NSIS** app. Neither proves that double-clicking the portable file reaches UniLens. Five-run NSIS captures do not change this.

The [desktop package definition](../apps/desktop/package.json) produces a separate portable EXE. The locally installed electron-builder `app-builder-lib@26.18.0` template (`templates/nsis/portable.nsi`) extracts the app, forwards parameters, waits for the extracted executable, propagates its exit code and removes the extraction directory on normal exit. The wrapper and its app window therefore need not have the same PID. Source inspection is not evidence that an emitted EXE launched on Windows.

## Smallest proposed hosted check

Use one opt-in Windows runner step **after** current candidate verification and NSIS uninstall. Keep it separate from installed-package smoke, performance budgets and publication.

1. Select the sole `windows-portable-x64` descriptor from this run's Windows manifest. Require the exact commit, filename, byte length and SHA-256 to match the staged wrapper. Use a disposable runner account and a unique scratch directory, with fresh per-process user data, app data and temp locations. Use the same user-data argument as the [existing smoke](../apps/desktop/smoke.mjs); launch the verified wrapper itself, not its extracted child. The built-in synthetic first-run workspace suffices; no import, sign-in or model.
2. Run an ordinary non-elevated GUI launch under a Windows Job Object owned by this test, assigned **before** the wrapper can spawn descendants. Use a hard deadline (e.g. 90 seconds to ready, 15 seconds to exit) and terminate-on-job-close. If the hosted session cannot contain the process tree or inspect an interactive window, report the gate unavailable; never fall back to killing processes by executable name.
3. Observe the app through Windows UI Automation. Require a visible top-level window belonging to a process in that job, **and** page content inside that window: the desktop setup heading and language combobox from [DesktopSetup](../apps/web/src/DesktopSetup.tsx) on a fresh English profile. Select English and require the **Today** workspace heading. A splash, process handle, window title, extracted file or exit code alone is not readiness. Do not start a debugger, enable remote inspection, disable Electron sandboxing or bypass a Windows warning. UI Automation does not attest renderer isolation: the [installed smoke's](../apps/desktop/smoke.mjs) runtime preference assertions must remain separately labeled.
4. Close only the observed owned window. Require normal wrapper exit with code zero, no remaining owned processes, and cleanup of the scratch profile/extraction; guard cleanup by the originally created scratch directory. On timeout, close only the job and record failure. Retain the commit, target, digest, readiness checks, exit status and cleanup outcome, not screenshots, user paths or a profile archive.

**Pass:** this exact wrapper launched, displayed its actual first-run controls and workspace, and exited cleanly under the ordinary sandbox settings. This is not a portable-specific runtime sandbox attestation, a physical Windows/SmartScreen sign-off, or a full install/uninstall test. If the accessibility tree or containment is unsupported, leave portable GUI acceptance open. A separately authorized tester can open the same checksum-verified wrapper on a disposable Windows account, observe those controls, close it and record the result or blocking warning without bypassing it.

No Windows wrapper, GUI or hosted job was executed while preparing this note on Omarchy.


### Manual pilot preflight

The [supervised PowerShell script](../tests/manual/windows-portable-acceptance.ps1) checks an explicitly selected portable artifact against independently provided expected commit and SHA-256. It defaults to preflight only. On a disposable non-admin Windows x64 test host the optional observation mode prompts the operator to launch normally, observe setup/Today and close only that window. It does not launch or terminate anything, attest the runtime sandbox, prove wrapper exit or clean up the host. Static checks were performed on omarchy; PowerShell parsing and the Windows observation have not yet been verified.
