# UniLens — current handoff

Updated: 2026-12-07. Latest verified code commit: `5ba4f5e807c1a613d9e01c45615322a5536b1e4e` (`M29: fix Windows storage timeouts and Assistant/Study/Exams browser regressions`), green on [Checks #86](https://github.com/peteVo/unilens/actions/runs/47822047895) (`ubuntu-latest` + `windows-latest`, including `@isolated-auth`). Verify actual Git state before resuming; preserve any newer work.

## Active goal: Phase III — functional end-user readiness

Owner approved fixing all known reproducible in-scope defects and delivering a genuinely usable Windows/Linux desktop candidate with current user documentation. **M29–M35 are active**; M28 acceptance and unproven M15–M27 gates remain open. No new major features. The previous conclusion that there is no safe local work is superseded.

Read [GOAL.md](GOAL.md), [AGENTS.md](AGENTS.md), [docs/ORCHESTRATOR.md](docs/ORCHESTRATOR.md), [docs/DEFECTS.md](docs/DEFECTS.md) and relevant Phase III rows in [PLANS.md](PLANS.md). Identify the active harness and verify authorized model configuration.

## Start here: M29 Slice 2 (D007) & M30 (D006)

1. **Completed in M29 Slice 1 (`5ba4f5e`):** Fixed D001–D005 without weakening assertions or inflating timeouts. [Checks #86](https://github.com/peteVo/unilens/actions/runs/47822047895) passed completely on both [ubuntu-latest](https://github.com/peteVo/unilens/actions/runs/47822047895/job/146638753905) (2m54s) and [windows-latest](https://github.com/peteVo/unilens/actions/runs/47822047895/job/146638754266) (3m32s), including `pnpm test`, `pnpm build`, non-`@isolated-auth` browser tests, and `@isolated-auth` signup/recovery tests.
2. **Next safe task — M29 Slice 2 (D007):** Add comprehensive graphical Playwright E2E coverage for M16–M27 UIs (Study Studio + Anki TSV roundtrip, whole-document batch translation + glossary + error/cancel/resume, Personal AI tutor sessions + export/delete, Exam Prep extraction/written rubric/readiness, Concept Graph suggestions accept/merge/reject, Settings/backup/locale/narrow-layout checks), run locally and verify green Windows/Ubuntu CI.
3. **Following task — M30 (D006):** Update `.github/workflows/desktop-candidates.yml` as needed to build current Linux AppImage/DEB and Windows NSIS/portable EXE candidates from the current commit with `SHA256SUMS`, candidate manifest, and packaged smoke verification, then dispatch and inspect artifacts.

## Progress and next sequence

| Scope | Evidence/status |
|---|---|
| M0–M9 | Local MVP accepted within historical scope |
| M10–M15 | Electron/native SQLite/GUI/model manager implemented; older Linux packages and Windows portable cross-build only; NSIS, updater, current binaries and clean installs pending |
| M16–M22 | Managed files, retrieval, study, translation, tutor, exams and graph code present; complete graphical workflows and real AI usefulness pending |
| M23–M24 | Connector and device APIs present; actual connector-to-workspace and private desktop transport/pairing incomplete |
| M25–M27 | Bundle optimization, threat model, fault tests and documentation exist; external audit and current product acceptance pending |
| M28 | Not passed; earlier acceptance carried forward |
| M29 | In progress — Slice 1 (`5ba4f5e`, D001–D005) green on Windows & Ubuntu CI ([Checks #86](https://github.com/peteVo/unilens/actions/runs/47822047895)); Slice 2 (M16–M27 graphical E2E / D007) next |
| M30–M31 | Current package artifacts/install tests, zero-command GUI setup and optional AI |
| M32–M33 | Connector/device integrations, trusted updates and recovery |
| M34–M35 | Usability/AI/security evidence, integrated functional acceptance and truthful user documentation |

Prior local report (ThinkPad): 217 passed/1 skip (37 files), native parity 68/68, native desktop 8/8, strict TypeScript/Vite/API bundle passed; those local results do not override the hosted regressions. M15 old ignored artifacts at apps/desktop/release/phase2-alpha-699fa3c/ are not proof for current code. Latest entry JS reported 264.28 kB / 79.80 kB gzip, not full installed size/RAM.

## Outstanding owner/external gates

Root LICENSE choice, production signing/release keys, clean Windows 11/Linux Ubuntu/Fedora/Arch installed-binary and physical OS/phone checks, live university access, real-model evaluations if unavailable locally, independent third-party external audit, release/publishing authorization. Continue local regression, packaging preparation, synthetic integration, hardening, GUI/docs and reproducible evaluation preparation even if external items are blocked. No public deployment, billing, private data/credentials, live university calls or unauthorized remote changes. Normal Phase III pushes and free CI verification are already authorized.

## Checkpoint contract

After every integrated slice, update this compact handoff, defect ledger and relevant PLANS status/evidence; keep README/QUICKSTART current. Record exact commands/results, commit/worktree, outstanding risks and next safe task. Distinguish tests from actual installed UI and real provider evaluation. Lead makes local commits and normal authorized pushes of tested integrated slices; inspect actual exact-SHA CI/candidate results and record run links. No force push, tags, release publication or costs. Stop only when all safe achievable acceptance work and known reproducible defects are resolved, or an exact genuine blocker prevents further safe work. Do not restart completed milestones or claim absolute bug-free status.
