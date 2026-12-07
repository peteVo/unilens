# UniLens — Release, Packaging & Distribution Checklist (M28–M35)

This document defines the repeatable release verification workflow and separates **locally completed engineering work** from **owner-gated external verification and publication steps**.

> **Publication boundary:** Do not publish GitHub Releases, push release tags, upload packages to stores (WinGet, Flathub, AUR), or purchase signing certificates without explicit owner authorization.

## Phase III functional acceptance (active)

- [ ] Resolve all known reproducible defects in [DEFECTS.md](DEFECTS.md); green complete hosted Windows/Linux CI for the exact release-candidate commit, including graphical workflows and isolated-auth tests.
- [ ] Build and upload current native Windows NSIS/portable and Linux AppImage/DEB candidate artifacts via the desktop-candidates workflow; record artifact links, hashes, exact commit and actual packaged/installed smoke. Do not publish a release.
- [ ] Verify ordinary student GUI installation/onboarding, offline core, optional guided AI runtime/model setup, all advertised user workflows, update/upgrade, migration and restore. Verify connector-to-workspace and private device access using synthetic services first.
- [ ] Fix security, reliability, accessibility and performance findings, evaluate AI with real local models when permitted, produce SBOM and independent scoped review evidence. Record external gates separately.
- [ ] Keep README and QUICKSTART truthful, with current actual links and tested graphical instructions; contributor commands belong in DEVELOPMENT.md. No unsupported public download claim or false acceptance.

The owner authorizes normal Phase III pushes of reviewed/tested slices and included/free GitHub Actions/desktop candidate runs under [AGENTS.md](../AGENTS.md#owner-authorization--phase-iii-remote-verification-2026-12-07). Check remote results and fix failures. This does not authorize public releases, release tags, paid usage, signing expenses or deployment.

## 1. Reproducible Build & Artifact Verification Workflow

1. **Frozen install & full regression checks:**
   - `pnpm install --frozen-lockfile`
   - `pnpm test` (Vitest suite)
   - `UNILENS_NATIVE_SQLITE_TEST=1 pnpm exec vitest run tests/api.test.ts`
   - `pnpm --filter @unilens/desktop test` (`node --test apps/desktop/native.test.mjs`)
   - `pnpm build` (`tsc --noEmit` + code-split `vite build`, zero >500 kB chunk warnings)
   - `pnpm --filter @unilens/desktop bundle:api`
2. **Native packaging workflow:**
   - Trigger `.github/workflows/desktop-candidates.yml` manually (`workflow_dispatch`) to build native Linux (`AppImage`, `.deb`) and Windows (`NSIS` per-user installer) candidates with `--publish never`. M30 must extend the workflow to build the Windows portable `.exe` and upload all verified candidate artifacts, then verify the exact-commit run.
3. **Checksums, SBOM & Signed Metadata:**
   - Generate `SHA256SUMS` across all built installer artifacts and verify `sha256sum -c SHA256SUMS`.
   - Generate CycloneDX/SPDX SBOM from the release commit's `pnpm-lock.yaml` (see [docs/THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)).
   - Sign `desktop-candidate.json` with the owner's offline Ed25519 release key and verify via `verifyDesktopInstaller` (`scripts/desktop-artifacts.ts`).

## 2. Target Distribution Channels

| Platform / Format | Status | Update Path | Notes |
| --- | --- | --- | --- |
| Linux `x86_64` AppImage | Configured (`package:linux`) | Manual checksum/signed release verification | Requires FUSE2/3 on host or `--appimage-extract-and-run`. |
| Linux `x86_64` `.deb` | Configured (`package:linux`) | Native apt / signed repository (future) | Tested extracted payload on ThinkPad Linux; clean Ubuntu/Debian install pending. |
| Windows `x64` NSIS per-user installer | Configured (`package:win`) | Signed installer upgrade | Requires native Windows runner (Linux cross-build cannot build NSIS uninstaller without Wine). |
| Windows `x64` portable `.exe` | Configured (`package:win:portable`) | Manual replacement | Cross-built on Linux; physical Windows 11 launch pending. |
| WinGet / Flathub / AUR / RPM | Future / Owner-gated | Native package manager | Do not submit manifests until v1.0 release signing and clean-OS verification pass. |

## 3. Remaining external / owner acceptance gates (M28 / M35)

- [ ] **Repository license selection:** Add root `LICENSE` file matching owner's chosen open-source license.
- [ ] **Clean-OS installer acceptance:** Run actual install, first-run without dev tools, offline academic core, upgrade, uninstall (preserving app data), and backup restore on clean **Windows 11**, **Ubuntu**, **Fedora**, and **Arch Linux** (VM/physical labeled).
- [ ] **Windows native signing & SmartScreen:** Sign Windows NSIS & portable binaries with owner Authenticode certificate; configure production Ed25519 release signing key and trusted update channel (if enabled).
- [ ] **Real-AI quality benchmarks:** Evaluate M17 retrieval, M18 Study Studio, M19 document translation (including visual export fidelity), M20 tutor, M21 exam prep, and M22 concept graph against real local Ollama models (`Qwen2.5 1.5B`, `Qwen3 4B`) and representative authorized coursework.
- [ ] **Physical OS integration:** Verify tray, native desktop notifications, 24-hour backup rotation, OS keyring/DPAPI, high-DPI/screen-reader usability, and optional private phone-to-desktop TLS sync on physical hardware.
- [ ] **Independent external security audit:** Complete third-party security review of [docs/THREAT_MODEL.md](THREAT_MODEL.md) and desktop/IPC/crypto code.
- [ ] **Owner publication authorization:** Explicit owner approval before pushing tags, publishing GitHub Releases, or submitting to package channels.
