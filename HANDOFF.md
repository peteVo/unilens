# UniLens — current handoff

Updated: 2026-12-07. Latest verified code commit: `f58cd584c93bba9d88d0d28c581b3eda2138383d` (M30 complete for unsigned CI candidates: D006 closed for CI candidates), green on [Checks #47831863547](https://github.com/peteVo/unilens/actions/runs/47831863547) and [Desktop candidates #47831864356](https://github.com/peteVo/unilens/actions/runs/47831864356). Verify actual Git state before resuming; preserve any newer work.

## Active goal: Phase III — functional end-user readiness

Owner approved fixing all known reproducible in-scope defects and delivering a genuinely usable Windows/Linux desktop candidate with current user documentation. **M29–M35 are active**; M28 acceptance and unproven M15–M27 gates remain open. No new major features. The previous conclusion that there is no safe local work is superseded.

Read [GOAL.md](GOAL.md), [AGENTS.md](AGENTS.md), [docs/ORCHESTRATOR.md](docs/ORCHESTRATOR.md), [docs/DEFECTS.md](docs/DEFECTS.md) and relevant Phase III rows in [PLANS.md](PLANS.md). Identify the active harness and verify authorized model configuration.

## Start here: M31 (D011) — Zero-command graphical onboarding and optional AI runtime setup

1. **Completed — M29 (`5ba4f5e`, `6fe8877`, `2a54e98`):** Fixed D001–D005, closed D007 with comprehensive M18–M22 graphical E2E (`tests/e2e/phase2-workflows.spec.ts`), and fixed two real UI/API bugs uncovered by the new E2E tests (`D014` `Graph.tsx:157` `/api/graph/` 404; `D015` `ExamPrep.tsx:141,362` quiz-card `explanation` & written-answer `currentTarget` crash). [Checks #88](https://github.com/peteVo/unilens/actions/runs/47828222825) passed completely on both `ubuntu-latest` and `windows-latest`.
2. **Completed — M30 (`6212ff4`, `f58cd58`):** Added `package:win:all` (`apps/desktop/package.json`), multi-target `recordDesktopCandidateTargets` + `mergeDesktopCandidateManifests` (`scripts/desktop-artifacts.ts`, `tests/desktop-release.test.ts`), and updated `.github/workflows/desktop-candidates.yml` to build all 4 targets, test real `.deb` `apt-get` install/smoke/remove, AppImage extracted smoke with sandbox enabled, Windows NSIS install/smoke/uninstall, and portable PE `MZ` header. [Desktop candidates #47831864356](https://github.com/peteVo/unilens/actions/runs/47831864356) passed all 3 jobs (`packages (ubuntu-latest)` 2m21s, `packages (windows-latest)` 6m46s, `manifest` 19s) and uploaded `unilens-windows-x64-candidates`, `unilens-linux-x64-candidates`, and `unilens-candidate-manifest` (`SHA256SUMS`, `desktop-candidate.json`, `smoke-*.json`).
3. **Next safe task — M31 (D011):** Zero-command graphical onboarding and optional AI runtime setup: inspect current desktop onboarding/Ollama wizard (`apps/desktop/`, `apps/web/`), fix any first-run/restart/picker/keyring/tray/diagnostics gaps, ensure ordinary students can install/launch, pick language, create profile or restore backup, import coursework, and either skip AI or use a guided graphical Ollama setup (hardware-compatible model recommendations, license/disk/memory/network disclosures, progress/cancel/retry/removal, cloud-disabled local verification, and real answer test when runtime available) without terminal commands.
4. **Following tasks:** M32 (connectors & private cross-device access, D008–D009), M33 (trusted updates & recovery, D010), M34 (hardening/SBOM/benchmarks, D012), M35 (truthful user docs & final candidate acceptance, D013).

## Progress and next sequence

| Scope | Evidence/status |
|---|---|
| M0–M9 | Local MVP accepted within historical scope |
| M10–M15 | Electron/native SQLite/GUI/model manager implemented; older Linux packages and Windows portable cross-build only; NSIS, updater, current binaries and clean installs pending |
| M16–M22 | Managed files, retrieval, study, translation, tutor, exams and graph code present; complete graphical workflows and real AI usefulness pending |
| M23–M24 | Connector and device APIs present; actual connector-to-workspace and private desktop transport/pairing incomplete |
| M25–M27 | Bundle optimization, threat model, fault tests and documentation exist; external audit and current product acceptance pending |
| M28 | Not passed; earlier acceptance carried forward |
| M29 | Passed (`5ba4f5e`, `6fe8877`, `2a54e98`): D001–D005, D007, D014, D015 closed; green on Windows & Ubuntu CI ([Checks #88](https://github.com/peteVo/unilens/actions/runs/47828222825)) |
| M30 | Passed (unsigned CI candidates, `6212ff4`, `f58cd58`): 4-target Linux/Windows candidates, `SHA256SUMS`, `desktop-candidate.json`, and packaged smoke verified on [Desktop candidates #47831864356](https://github.com/peteVo/unilens/actions/runs/47831864356) |
| M31 | Next — zero-command graphical onboarding and optional AI runtime setup (D011) |
| M32–M33 | Connector/device integrations, trusted updates and recovery |
| M34–M35 | Usability/AI/security evidence, integrated functional acceptance and truthful user documentation |

Prior local report (ThinkPad): 217 passed/1 skip (37 files), native parity 68/68, native desktop 8/8, strict TypeScript/Vite/API bundle passed; those local results do not override the hosted regressions. M15 old ignored artifacts at apps/desktop/release/phase2-alpha-699fa3c/ are not proof for current code. Latest entry JS reported 264.28 kB / 79.80 kB gzip, not full installed size/RAM.

## Outstanding owner/external gates

Root LICENSE choice, production signing/release keys, clean Windows 11/Linux Ubuntu/Fedora/Arch installed-binary and physical OS/phone checks, live university access, real-model evaluations if unavailable locally, independent third-party external audit, release/publishing authorization. Continue local regression, packaging preparation, synthetic integration, hardening, GUI/docs and reproducible evaluation preparation even if external items are blocked. No public deployment, billing, private data/credentials, live university calls or unauthorized remote changes. Normal Phase III pushes and free CI verification are already authorized.

## Checkpoint contract

After every integrated slice, update this compact handoff, defect ledger and relevant PLANS status/evidence; keep README/QUICKSTART current. Record exact commands/results, commit/worktree, outstanding risks and next safe task. Distinguish tests from actual installed UI and real provider evaluation. Lead makes local commits and normal authorized pushes of tested integrated slices; inspect actual exact-SHA CI/candidate results and record run links. No force push, tags, release publication or costs. Stop only when all safe achievable acceptance work and known reproducible defects are resolved, or an exact genuine blocker prevents further safe work. Do not restart completed milestones or claim absolute bug-free status.
