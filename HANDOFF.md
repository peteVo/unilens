# UniLens — current handoff

Updated: 2026-12-06. Parent commit before this slice is `8823a9c` on `master`. Verify actual Git state before resuming; this summary is not a substitute for source or tests.

## Where to resume

- Active milestone: **M18 — AI study studio** (M17 core persistent retrieval implementation complete on synthetic Linux fixtures; real-model retrieval quality evaluation remains open).
- Last integrated slice: M17 persistent model-versioned retrieval (`migrations/0022_persistent_embeddings.sql`, `packages/core/retrieval.ts`, `apps/api/persistent-retrieval.ts`, wired into `/api/assistant/ask` in `apps/api/index.ts`, verified in `scripts/backup.ts` and `tests/persistent-retrieval.test.ts`). Persists float32 BLOB embeddings keyed by `(user_id, course_id, source_kind, source_id, model, chunk_index)` with SHA-256 chunk hashes, incremental rebuild on edits/deletions/dimension changes, multilingual (EN/DE/VI + `ß`/`đ`) and mathematical notation chunking/BM25, and hybrid RRF + cross-signal reranking with page-diversity backfill.
- Next bounded task: **M18 Slice 1** — reviewable, source-cited study generation (flashcards, quizzes, summaries and glossaries from selected module material/revisions with explicit review before saving, duplicate detection, and Anki TSV/APKG-compatible import/export round-trip). Inspect existing `apps/api/study.ts`, `packages/core/study.ts`, and `apps/web/src/Study.tsx` first to extend rather than duplicate.
- Next after that: continue M19–M22 independent safe implementation slices on stable contracts while unavailable hardware, signing, and real-provider evaluation gates remain recorded as pending.

## Progress and evidence

| Scope | Status / evidence |
|---|---|
| M0–M9 | Local MVP accepted within its documented scope; historical ledger archived, not public release acceptance. |
| M10–M15 | Desktop Alpha implementation substantially delivered, verification pending: Electron, Node SQLite adapter, graphical setup, backup/import, model manager, Linux candidates and Windows portable cross-build. |
| M16 | Implementation complete, verification pending: bounded mapped reads, cooperative stop, graphical folder import, module indexing, bounded mapped-PDF fingerprint cache, managed file storage + verified backup/import/rollback, configurable desktop limits and multi-semester synthetic benchmarks passed on Linux; packaged/Windows acceptance pending. |
| M17 | Implementation complete, real-model evaluation pending: persistent model-versioned float32 SQLite embeddings (`0022`), multilingual/notation chunking, BM25 + vector RRF reranking, incremental rebuild and comparative synthetic benchmark passed on Linux. |
| M18–M28 | Starting M18 on stable M17/M16/M14 contracts; see PLANS.md dependencies and acceptance gates. |

- Latest hosted implementation CI: [Checks #72](https://github.com/peteVo/unilens/actions/runs/47703981771), successful conclusion for `de9b653`.
- Latest local integration checks (ThinkPad Linux): full `vitest run` passed 195 tests with 1 Windows-only skip (29/29 files); `UNILENS_NATIVE_SQLITE_TEST=1 vitest run tests/api.test.ts tests/persistent-retrieval.test.ts` passed 68/68; `node --test apps/desktop/native.test.mjs` passed 8/8; `tsc --noEmit`, `vite build` and `esbuild apps/desktop/backend.ts` passed. Synthetic 120-document / 384-dim cross-lingual benchmark measured M17 at 10/10 recall@1 and 10/10 exact page precision (4.6 ms/warm query, 10 embed inputs total, 114.9 MiB RSS) vs 0/10 recall and 170 embed inputs for the old 16-candidate baseline. Independent static review by `unilens-reviewer` (Flash) completed and all actionable findings fixed.
- Local candidate artifacts were recorded at `apps/desktop/release/phase2-alpha-699fa3c/` on the ThinkPad; ignored by Git, existence on another machine not assumed. M15 evidence includes extracted AppImage/DEB payload smoke and a Windows portable cross-build, not clean installed Windows/Linux acceptance.

## Outstanding gates

Native Windows NSIS build and actual execution, clean installed OS tests, signed/trusted update channel and version-to-version installer testing, real optional AI runtime onboarding and inference, physical notifications/tray and backup rotation, managed file migration and multi-semester benchmarks. Production signing, publication and live university/provider actions remain owner-approval gated. The app does not yet have a production automatic updater.

## Resume protocol

1. Stop other active coding providers and automated resume processes before editing this checkout; inspect status, current branch, upstream and recent commits. Never reset/stash user work.
2. Identify active coding environment and use only its authorized model policy in [docs/ORCHESTRATOR.md](docs/ORCHESTRATOR.md). Verify settings; unknown or unavailable delegation means sequential work.
3. Read [AGENTS.md](AGENTS.md), [GOAL.md](GOAL.md) and relevant milestone rows/recent entries of [PLANS.md](PLANS.md); inspect source and targeted tests. Do not reload the whole historical archive or repeat M0–M15.
4. Implement, test, review and integrate one slice; update this compact handoff and append actual evidence to PLANS.md, commit locally, then proceed. Record separate implementation and external verification status. Only push if the owner expressly authorizes it.
5. For quota interruption, preserve exact local commit(s), outstanding worktree state, next task and blockers before yielding. On takeover compare Git with this summary. Never record private academic data, tokens, credentials or sensitive session transcripts.
