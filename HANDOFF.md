# UniLens — current handoff

Updated: 2026-12-07. Implementation baseline `fcac9e556a32d28a47daa07a3ef48f456a3f44f4` is visible on remote master. Later documentation commits may be HEAD. Verify actual Git state before resuming; preserve any newer work.

## Active goal: Phase III — functional end-user readiness

Owner approved fixing all known reproducible in-scope defects and delivering a genuinely usable Windows/Linux desktop candidate with current user documentation. **M29–M35 are active**; M28 acceptance and unproven M15–M27 gates remain open. No new major features. The previous conclusion that there is no safe local work is superseded.

Read [GOAL.md](GOAL.md), [AGENTS.md](AGENTS.md), [docs/ORCHESTRATOR.md](docs/ORCHESTRATOR.md), [docs/DEFECTS.md](docs/DEFECTS.md) and relevant Phase III rows in [PLANS.md](PLANS.md). Identify the active harness and verify authorized model configuration.

## Start here: M29

1. Inspect latest branch/commits and CI, stop other active writers. Preserve user edits. Reproduce the baseline failures on available local/CI environments; do not assume earlier failures still exist if already fixed.
2. [Checks #85](https://github.com/peteVo/unilens/actions/runs/47813643386) both jobs failed for the M27 baseline. [Windows](https://github.com/peteVo/unilens/actions/runs/47813643386/job/146610150131): 213 passed, 3 failed (desktop-storage.test.ts:66,97,408 5s timeouts), 2 skipped. Diagnose storage/import timing and behavior, not blanket timeout increases.
3. [Ubuntu](https://github.com/peteVo/unilens/actions/runs/47813643386/job/146610150515): unit/build passed; browser 36 passed, 6 failed. Assistant material title empty (line 129), missing question control (409,522,713), ambiguous Exam date (exams:149), missing Practice an exercise (study:123). Isolated auth not reached. Inspect traces/source; fix real regressions, correct obsolete selectors only with evidence, add regression tests.
4. Add E2E coverage for new workflows (M16–M27) and run full relevant suites. Green both platforms, native parity, desktop suite and production build are required. Owner has explicitly authorized normal Phase III pushes and free hosted CI/candidate workflow runs per AGENTS.md. Push locally checked integrated fixes, inspect the exact SHA's Windows/Linux results and logs, fix failures, and rerun. If permissions/quota block remote verification, record the exact blocker and continue local work; do not invent green results. Update defect ledger, handoff and PLANS; continue M30 and independent safe slices.

## Progress and next sequence

| Scope | Evidence/status |
|---|---|
| M0–M9 | Local MVP accepted within historical scope |
| M10–M15 | Electron/native SQLite/GUI/model manager implemented; older Linux packages and Windows portable cross-build only; NSIS, updater, current binaries and clean installs pending |
| M16–M22 | Managed files, retrieval, study, translation, tutor, exams and graph code present; complete graphical workflows and real AI usefulness pending |
| M23–M24 | Connector and device APIs present; actual connector-to-workspace and private desktop transport/pairing incomplete |
| M25–M27 | Bundle optimization, threat model, fault tests and documentation exist; external audit and current product acceptance pending |
| M28 | Not passed; earlier acceptance carried forward |
| M29 | Active: regressions/graphical E2E |
| M30–M31 | Current package artifacts/install tests, zero-command GUI setup and optional AI |
| M32–M33 | Connector/device integrations, trusted updates and recovery |
| M34–M35 | Usability/AI/security evidence, integrated functional acceptance and truthful user documentation |

Prior local report (ThinkPad): 217 passed/1 skip (37 files), native parity 68/68, native desktop 8/8, strict TypeScript/Vite/API bundle passed; those local results do not override the hosted regressions. M15 old ignored artifacts at apps/desktop/release/phase2-alpha-699fa3c/ are not proof for current code. Latest entry JS reported 264.28 kB / 79.80 kB gzip, not full installed size/RAM.

## Outstanding owner/external gates

Root LICENSE choice, production signing/release keys, clean Windows 11/Linux Ubuntu/Fedora/Arch installed-binary and physical OS/phone checks, live university access, real-model evaluations if unavailable locally, independent third-party external audit, release/publishing authorization. Continue local regression, packaging preparation, synthetic integration, hardening, GUI/docs and reproducible evaluation preparation even if external items are blocked. No public deployment, billing, private data/credentials, live university calls or unauthorized remote changes. Normal Phase III pushes and free CI verification are already authorized.

## Checkpoint contract

After every integrated slice, update this compact handoff, defect ledger and relevant PLANS status/evidence; keep README/QUICKSTART current. Record exact commands/results, commit/worktree, outstanding risks and next safe task. Distinguish tests from actual installed UI and real provider evaluation. Lead makes local commits and normal authorized pushes of tested integrated slices; inspect actual exact-SHA CI/candidate results and record run links. No force push, tags, release publication or costs. Stop only when all safe achievable acceptance work and known reproducible defects are resolved, or an exact genuine blocker prevents further safe work. Do not restart completed milestones or claim absolute bug-free status.
