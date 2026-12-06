# UniLens — current handoff

Updated: 2026-12-06. Parent commit before this slice is `53ee3c3` on `master`. Verify actual Git state before resuming; this summary is not a substitute for source or tests.

## Where to resume

- Active milestone: **M17 — persistent advanced retrieval** (M16 core implementation complete on synthetic Linux fixtures; packaged/Windows acceptance remains open).
- Last integrated slice: configurable desktop workspace library limits (`migrations/0021_configurable_library_limits.sql`, `applyDesktopWorkspaceLimits` in `apps/desktop/managed-files.ts`, `main.mjs`, `desktop-controls.mjs`, `scripts/backup.ts`) and realistic multi-semester scale verification. Web/D1 defaults (100 MB, 500 revisions, 5 MB indexed text) are preserved while desktop workspaces scale cleanly with the user's 1–8 GiB quota (2,000–10,000 revisions, 64–512 MiB indexed text).
- Next bounded task: **M17 Slice 1** — persistent model-versioned passage embeddings in SQLite (additive migration `0022`), deterministic multilingual/notation-aware chunking with page provenance, incremental invalidation/rebuild on document or model change, and hybrid lexical + vector RRF ranking that replaces the old 16-candidate reservoir bottleneck while keeping tenant/module isolation, injection safety, and fixture benchmarks.
- Next after that: benchmark persistent hybrid retrieval vs the old 16-candidate baseline on a synthetic multilingual/distractor/abstention/wrong-module corpus, then continue M18 (AI study studio) on stable M17 contracts while unavailable hardware/signing/real-provider gates remain recorded as pending.

## Progress and evidence

| Scope | Status / evidence |
|---|---|
| M0–M9 | Local MVP accepted within its documented scope; historical ledger archived, not public release acceptance. |
| M10–M15 | Desktop Alpha implementation substantially delivered, verification pending: Electron, Node SQLite adapter, graphical setup, backup/import, model manager, Linux candidates and Windows portable cross-build. |
| M16 | Implementation complete, verification pending: bounded mapped reads, cooperative stop, graphical folder import, module indexing, bounded mapped-PDF fingerprint cache, managed file storage + verified backup/import/rollback, configurable desktop limits and multi-semester synthetic benchmarks passed on Linux; packaged/Windows acceptance pending. |
| M17–M28 | Starting M17 on stable M16/M14 contracts; see PLANS.md dependencies and acceptance gates. |

- Latest hosted implementation CI: [Checks #72](https://github.com/peteVo/unilens/actions/runs/47703981771), successful conclusion for `de9b653`.
- Latest local integration checks (ThinkPad Linux): full `vitest run` passed 192 tests with 1 Windows-only skip (28/28 files); `node --test apps/desktop/native.test.mjs` passed 8/8; `tsc --noEmit`, `vite build` and `esbuild apps/desktop/backend.ts` passed. Multi-semester synthetic corpus benchmark (6 modules, 300 PDFs, 6,000 pages, 450 MB declared PDFs, 20.01 MiB indexed text) measured 36.0 ms catalog load, 19.3 ms full-text search (exact hit on page 15), and 159.8 MiB Node RSS. Independent static review by `unilens-reviewer` (Flash) completed and all actionable findings fixed.
- Local candidate artifacts were recorded at `apps/desktop/release/phase2-alpha-699fa3c/` on the ThinkPad; ignored by Git, existence on another machine not assumed. M15 evidence includes extracted AppImage/DEB payload smoke and a Windows portable cross-build, not clean installed Windows/Linux acceptance.

## Outstanding gates

Native Windows NSIS build and actual execution, clean installed OS tests, signed/trusted update channel and version-to-version installer testing, real optional AI runtime onboarding and inference, physical notifications/tray and backup rotation, managed file migration and multi-semester benchmarks. Production signing, publication and live university/provider actions remain owner-approval gated. The app does not yet have a production automatic updater.

## Resume protocol

1. Stop other active coding providers and automated resume processes before editing this checkout; inspect status, current branch, upstream and recent commits. Never reset/stash user work.
2. Identify active coding environment and use only its authorized model policy in [docs/ORCHESTRATOR.md](docs/ORCHESTRATOR.md). Verify settings; unknown or unavailable delegation means sequential work.
3. Read [AGENTS.md](AGENTS.md), [GOAL.md](GOAL.md) and relevant milestone rows/recent entries of [PLANS.md](PLANS.md); inspect source and targeted tests. Do not reload the whole historical archive or repeat M0–M15.
4. Implement, test, review and integrate one slice; update this compact handoff and append actual evidence to PLANS.md, commit locally, then proceed. Record separate implementation and external verification status. Only push if the owner expressly authorizes it.
5. For quota interruption, preserve exact local commit(s), outstanding worktree state, next task and blockers before yielding. On takeover compare Git with this summary. Never record private academic data, tokens, credentials or sensitive session transcripts.
