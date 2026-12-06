# UniLens — current handoff

Updated: 2026-12-06. Parent commit before this slice is `6eb898b` on `master` (previous implementation checkpoint `de9b653`). Verify actual Git state before resuming; this summary is not a substitute for source or tests.

## Where to resume

- Active milestone: **M16 — scalable document library**.
- Last integrated slice: bounded LRU in-memory fingerprint cache for settled mapped PDFs (`scripts/mapped-pdf.ts`, `scripts/material-folders.ts`). Opened-file verification, symlink/path boundaries and exact-byte checks for parsing and original serving are unchanged; settled unchanged files reuse their cached SHA-256 while modifications (including same-size overwrites with restored mtime), replacements, mode changes, deletions and boundary failures invalidate immediately.
- Next bounded task: design and implement managed desktop file storage with a reviewed backup/import/rollback contract; address outstanding per-document and account limits, background indexing and realistic multi-semester scale. M11 storage acceptance and M16 share this contract.
- Next after that: resumable background indexing and realistic multi-semester corpus benchmarks to close M16 local verification, then resume M17 only on stable M16/M14 contracts. Continue independent safe work while unavailable hardware/signing/real-provider gates are recorded; do not mark those gates passed.

## Progress and evidence

| Scope | Status / evidence |
|---|---|
| M0–M9 | Local MVP accepted within its documented scope; historical ledger archived, not public release acceptance. |
| M10–M15 | Desktop Alpha implementation substantially delivered, verification pending: Electron, Node SQLite adapter, graphical setup, backup/import, model manager, Linux candidates and Windows portable cross-build. |
| M16 | In progress: bounded mapped reads, cooperative indexing cancellation, graphical folder import, module indexing and bounded mapped-PDF fingerprint cache verified on synthetic fixtures. |
| M17–M28 | Remaining roadmap; see PLANS.md dependencies and acceptance gates. |

- Latest hosted implementation CI: [Checks #72](https://github.com/peteVo/unilens/actions/runs/47703981771), successful conclusion for `de9b653`.
- Latest local slice checks (ThinkPad Linux): `vitest run tests/material-folders.test.ts tests/mapped-original.test.ts tests/pdf-reader.test.ts` passed 10 tests with 1 Windows-only skip; `tsc --noEmit` and `vite build` passed; synthetic 24 × 2 MiB (48 MiB) mapped-PDF fingerprint benchmark measured 178.0 ms cold vs 13.1 ms warm (13.5× speedup, 24/24 hits). Independent static review by `unilens-reviewer` (Flash) completed and all actionable findings addressed.
- Local candidate artifacts were recorded at `apps/desktop/release/phase2-alpha-699fa3c/` on the ThinkPad; ignored by Git, existence on another machine not assumed. M15 evidence includes extracted AppImage/DEB payload smoke and a Windows portable cross-build, not clean installed Windows/Linux acceptance.

## Outstanding gates

Native Windows NSIS build and actual execution, clean installed OS tests, signed/trusted update channel and version-to-version installer testing, real optional AI runtime onboarding and inference, physical notifications/tray and backup rotation, managed file migration and multi-semester benchmarks. Production signing, publication and live university/provider actions remain owner-approval gated. The app does not yet have a production automatic updater.

## Resume protocol

1. Stop other active coding providers and automated resume processes before editing this checkout; inspect status, current branch, upstream and recent commits. Never reset/stash user work.
2. Identify active coding environment and use only its authorized model policy in [docs/ORCHESTRATOR.md](docs/ORCHESTRATOR.md). Verify settings; unknown or unavailable delegation means sequential work.
3. Read [AGENTS.md](AGENTS.md), [GOAL.md](GOAL.md) and relevant milestone rows/recent entries of [PLANS.md](PLANS.md); inspect source and targeted tests. Do not reload the whole historical archive or repeat M0–M15.
4. Implement, test, review and integrate one slice; update this compact handoff and append actual evidence to PLANS.md, commit locally, then proceed. Record separate implementation and external verification status. Only push if the owner expressly authorizes it.
5. For quota interruption, preserve exact local commit(s), outstanding worktree state, next task and blockers before yielding. On takeover compare Git with this summary. Never record private academic data, tokens, credentials or sensitive session transcripts.
