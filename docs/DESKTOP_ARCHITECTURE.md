# Desktop architecture spike

**Status** Provisional decision with local Linux evidence. M10 retains a Windows execution gate.

## Shell and runtime

Use Electron to package UniLens's existing React and PDF.js build, the Hono API, and a Node SQLite adapter. The web and Worker entry points keep their existing D1 contracts. Electron supplies a consistent Chromium and Node runtime on both desktop platforms. Tauri would reduce the amount of browser code shipped with the app, and its system webview and sidecar approach would add a second runtime and broader PDF compatibility testing for the existing Node and PDF.js code. The current Wrangler runner remains a useful development and migration reference. Its developer tooling and two local services are outside the desktop installation target. [Electron security guidance](https://www.electronjs.org/docs/latest/tutorial/security) · [Tauri webview versions](https://v2.tauri.app/reference/webview-versions/)

## Boundaries

- The shell uses a single OS-assigned `127.0.0.1` origin. A process-scoped key added by the private Electron session gates every request, including static files. The gateway checks the host and strips the key before forwarding to Hono. Existing app-origin and session checks still apply.
- The renderer runs in Chromium's sandbox with context isolation and Node integration disabled. A narrow preload identifies the desktop runtime. Notifications are allowed only for the main frame of the local desktop window. External navigation and pop-ups remain gated while the shell link policy is developed. The bundled frontend uses its own fonts and assets.
- The OS application profile contains SQLite and two distinct owner-only local secrets. SQLite enables foreign keys and applies migrations atomically. The web and desktop paths use the same SQL migrations. The spike stores uploaded PDF parts in the local database through the existing library API. M11 covers parity, explicit backup import and recovery. The legacy workspace stays in place during desktop setup.
- Packaging embeds Electron, the backend bundle, frontend and migrations. Each packaging command disables publishing. External signing and installation gates remain in M15 and M28.

## Measurements and provisional budgets

| Measure | Observed on Omarchy x86_64 | Proposed Alpha check |
| --- | --- | --- |
| First demo heading visible | 698 ms from AppImage payload and 657 ms from DEB payload | Up to 3 s median on five cold clean-profile launches |
| PDF upload to original page and text indexed | 902 ms and 410 ms for the small synthetic PDF | Up to 3 s median on the same fixture |
| Aggregate Electron working set | 604,156 and 618,712 KiB at startup, summed across processes | Up to 650 MiB for the first desktop candidate. Report working-set aggregation and revisit shared-page accounting in M25. |
| Unpacked footprint | Approximately 412 MB before installer compression | Up to 450 MiB installed with bundled runtime, before user files |
| AppImage | Approximately 150 MiB | Up to 180 MiB |

The smoke used Electron 45.6.1 and its bundled Node 24.23.0. It verified the sandbox configuration, HTTP 403 for a direct unauthenticated loopback call, graphical local signup, original PDF rendering and indexing, and session and PDF availability after restart. Times include Playwright control overhead. The ThinkPad ran each extracted package with a fresh synthetic profile. AppImage mounting needs FUSE and DEB installation needs a Debian-based environment. Treat these values as a spike sample and measure a full distribution on clean Windows and representative Linux environments before release.

## Native workspace and legacy import

New desktop profiles keep SQLite, content-addressed managed PDF originals (`files/<2-hex>/<sha256>.pdf`), and the matching session and feed secrets together in an app-data workspace directory. Uploaded desktop PDFs stage parts in SQLite while uploading, verify their PDF header and SHA-256 on finish, commit atomically to `files/` with `fsync` + rename, and clear temporary SQLite parts so the database stays compact. Legacy or web-imported revisions stored in SQLite `library_parts` remain readable without forced migration. The native API regression uses the same Hono route fixtures as the web API. Verified backups copy both `workspace.sqlite` and every referenced managed PDF under `files/`, record `managed_files` sizes in `manifest.json`, and reject missing, tampered, symlinked, or unexpected files. The legacy importer accepts both legacy SQLite-only backups and desktop backups with managed `files/`, stages bounded copies under the same app-data parent against the combined workspace limit, checks the schema against the recorded migration history, verifies the backup, applies newer migrations and commits the directory with one rename. Only an unused desktop workspace can be selected. The original backup remains available to the matching old app for rollback.

The desktop runtime uses a 2 GiB default maximum shared across SQLite database pages and managed PDF originals. Desktop Storage in Settings lets the user choose a different limit, starting at 1 GiB (up to 8 GiB). Changing the desktop storage limit also updates the workspace's `workspace_limits` bounds (1–8 GiB library storage, 2,000–10,000 revisions, and 64–512 MiB indexed PDF search text) while keeping the web/D1 defaults (100 MB, 500 revisions, 5 MB search text) unchanged. Lowering the limit is allowed when the existing database and managed files fit. Full-storage errors return an actionable EN, DE or VI message, and failed transactions roll back. SQLite journals and backup directories use additional space.

## First-run and graphical recovery

First-run setup chooses the display language and opens local account creation. The academic core runs offline with the packaged backend. The user can set up AI later. The alternative **Choose backup folder** flow uses a native directory picker, pauses writes, verifies the full snapshot and opens the imported workspace after the app restarts. The source backup stays available for rollback. Settings can create a verified on-device backup with one action. The renderer calls a short list of native actions from the local main frame and receives status values. File paths and backup credentials stay in the main process.

## Desktop lifecycle

The app lock selects one instance per profile. A second launch restores the existing window. On systems with a tray, the tray can hide or restore the window and quit. Closing the window quits the app. Quit waits for an active backup and drains loopback requests before closing SQLite.

The desktop writes a verified backup after an account exists and then daily while the app runs. The local monitoring panel shows the last successful backup and reports failures. Failed backups retain the previous success and retry after an hour. Desktop calendar refresh currently runs on explicit request. Desktop reminders use Chromium's native notification path, and the web PWA retains its service worker. Physical notification delivery and restart deduplication are still verification work.

## Optional local models

Settings can check an installed Ollama daemon at `127.0.0.1:11434`. UniLens requires cloud features to be disabled and compares the reported size and full manifest digest for each supported model with the reviewed registry values. Qwen2.5 1.5B is the smaller CPU-only option, and Qwen3 4B Instruct is the larger option. Both model pages identify the Apache 2.0 license. Users explicitly select a verified model or keep AI off. The academic workspace and backups work without Ollama. [Ollama inventory API](https://docs.ollama.com/api/tags) · [Qwen2.5 1.5B](https://ollama.com/library/qwen2.5:1.5b) · [Qwen3 4B Instruct](https://ollama.com/library/qwen3:4b-instruct)

Downloads begin from the labeled model button. UniLens checks the workspace volume for the advertised size plus 1 GiB of headroom, verifies the registry manifest and limits progress to the reviewed layers. Ollama owns the partial files and its configured model volume. Retrying a cancelled transfer reissues the same pull. Removal requires confirmation and is available after the model is deselected. [Ollama pull API](https://docs.ollama.com/api/pull)

When a daemon is unavailable, the desktop can launch Ollama from a supported installation path on explicit request. This process binds to loopback, uses profile-local model storage and sets a one-model, one-request limit. The app verifies the cloud-disabled status before reporting readiness and stops only the process it started. The official setup page is available from the same panel. Clean systems still need an Ollama installation for optional AI. [Ollama setup](https://ollama.com/download)

## Optional cloud key

Desktop Settings can store an OpenAI API key for course answers using the OS-backed Electron key store. On Linux the control requires a supported secret service or KWallet. The encrypted credential stays in the desktop profile, outside workspace backups. UniLens displays the selected GPT-4.1 mini provider and keeps the existing exact-excerpt review and send approval for every question. Saving the credential involves no provider request. [Electron safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage) · [OpenAI model documentation](https://developers.openai.com/api/docs/models/gpt-4.1-mini)

## Developer checks

Use Node 24 and pnpm 11.25.0. `pnpm install --frozen-lockfile` installs the workspace. `pnpm --filter @unilens/desktop test` runs native SQLite and gateway checks. `pnpm --filter @unilens/desktop package:linux` builds local AppImage and DEB artifacts. `pnpm --filter @unilens/desktop package:win` builds the Windows installer on a Windows build machine. Run `node apps/desktop/smoke.mjs <path-to-packaged-executable>` in a graphical session. The smoke creates a temporary profile, imports a synthetic PDF and enables Chromium sandboxing. CI evidence and actual installed-system acceptance are tracked separately in [PLANS.md](../PLANS.md).

## Installer candidates and updates

The Linux AppImage is a standalone x86-64 download. On supported Debian-based systems the DEB installs with the system package manager and can be upgraded through that manager when a trusted channel is available. AppImage updates will use a separately verified download. The Windows NSIS package targets per-user installation and keeps app data on uninstall. The separate `package:win:portable` target provides a local Windows executable for testing without a setup wizard. Both Windows targets require their own clean-system tests. Unsigned Windows candidates can display SmartScreen warnings. [Microsoft app reputation guidance](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation)

The manual Desktop candidates workflow exercises Linux payloads and the native Windows install, launch and uninstall path. Packaging disables publication. `pnpm exec tsx scripts/desktop-artifacts.ts <directory> <build-commit> windows-nsis-x64` writes the unsigned candidate manifest and `SHA256SUMS` for the two Linux packages and the completed Windows installer. Use `windows-portable-x64` for a directory containing the portable candidate instead. Verify a local copy with `sha256sum -c SHA256SUMS`. The fixtures exercise Ed25519 metadata verification, version checks, and installer SHA-256 verification. Production updates require a trusted signing key, OS-signing evidence, and an approved delivery channel.
