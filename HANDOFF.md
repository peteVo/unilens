# UniLens — current handoff

Updated: 2026-12-06. Parent commit before this slice is `5ca39f4` on `master`. Verify actual Git state before resuming; this summary is not a substitute for source or tests.

## Where to resume

- Active milestone: **M16 — scalable document library**.
- Last integrated slice: desktop managed file storage and verified backup/import/rollback contract (`apps/desktop/managed-files.ts`, `apps/api/library.ts`, `apps/api/index.ts`, `scripts/backup.ts`, `apps/desktop/legacy-storage.ts`, desktop shell). Uploaded desktop PDFs move atomically (`fsync` file + shard dir + rename) into content-addressed `<workspace>/files/<2-hex>/<sha256>.pdf` and clear temporary SQLite `library_parts` rows while preserving legacy SQLite parts, shared DB+WAL+files quota accounting, multi-user deduplication and reference-safe deletion across `ready` and `uploading` revisions. Verified backups package and checksum `files/` with tamper/symlink/extra-file rejection, and `importLegacyWorkspace` stages bounded copies against combined workspace limits while keeping source backups intact for rollback.
- Next bounded task: configurable desktop library scale limits (migration and runtime limits for larger PDFs/multi-semester libraries while keeping web/D1 defaults safe) plus realistic multi-semester corpus indexing/search benchmarks to close M16 local verification.
- Next after that: resume M17 (persistent model-versioned retrieval, lexical/vector ranking and fixture benchmark) on stable M16/M14 contracts. Continue independent safe work while unavailable hardware/signing/real-provider gates are recorded; do not mark those gates passed.

## Progress and evidence

| Scope | Status / evidence |
|---|---|
| M0–M9 | Local MVP accepted within its documented scope; historical ledger archived, not public release acceptance. |
| M10–M15 | Desktop Alpha implementation substantially delivered, verification pending: Electron, Node SQLite adapter, graphical setup, backup/import, model manager, Linux candidates and Windows portable cross-build. |
| M16 | In progress: bounded mapped reads, cooperative indexing cancellation, graphical folder import, module indexing, bounded mapped-PDF fingerprint cache and desktop managed file storage + verified backup/import/rollback verified on synthetic fixtures. |
| M17–M28 | Remaining roadmap; see PLANS.md dependencies and acceptance gates. |

- Latest hosted implementation CI: [Checks #72](https://github.com/peteVo/unilens/actions/runs/47703981771), successful conclusion for `de9b653`.
- Latest local slice checks (ThinkPad Linux): `vitest run tests/desktop-storage.test.ts tests/backup.test.ts` (5 passed), `UNILENS_NATIVE_SQLITE_TEST=1 vitest run tests/api.test.ts` (65 passed), `node --test apps/desktop/native.test.mjs` (7 passed), `tsc --noEmit`, `vite build` and `esbuild apps/desktop/backend.ts` all passed. Independent static review by `unilens-reviewer` (Flash) surfaced quota/WAL/race/fsync/symlink findings, all fixed and re-verified.
- Local candidate artifacts were recorded at `apps/desktop/release/phase2-alpha-699fa3c/` on the ThinkPad; ignored by Git, existence on another machine not assumed. M15 evidence includes extracted AppImage/DEB payload smoke and a Windows portable cross-build, not clean installed Windows/Linux acceptance.

## Outstanding gates

Native Windows NSIS build and actual execution, clean installed OS tests, signed/trusted update channel and version-to-version installer testing, real optional AI runtime onboarding and inference, physical notifications/tray and backup rotation, managed file migration and multi-semester benchmarks. Production signing, publication and live university/provider actions remain owner-approval gated. The app does not yet have a production automatic updater.

## Resume protocol

1. Stop other active coding providers and automated resume processes before editing this checkout; inspect status, current branch, upstream and recent commits. Never reset/stash user work.
2. Identify active coding environment and use only its authorized model policy in [docs/ORCHESTRATOR.md](docs/ORCHESTRATOR.md). Verify settings; unknown or unavailable delegation means sequential work.
3. Read [AGENTS.md](AGENTS.md), [GOAL.md](GOAL.md) and relevant milestone rows/recent entries of [PLANS.md](PLANS.md); inspect source and targeted tests. Do not reload the whole historical archive or repeat M0–M15.
4. Implement, test, review and integrate one slice; update this compact handoff and append actual evidence to PLANS.md, commit locally, then proceed. Record separate implementation and external verification status. Only push if the owner expressly authorizes it.
5. For quota interruption, preserve exact local commit(s), outstanding worktree state, next task and blockers before yielding. On takeover compare Git with this summary. Never record private academic data, tokens, credentials or sensitive session transcripts.
