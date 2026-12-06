# UniLens — current handoff

Updated: 2026-12-06. Parent commit before this slice is `e0ec7eb` on `master`. Verify actual Git state before resuming; this summary is not a substitute for source or tests.

## Where to resume

- Active milestone: **M19 — whole-document translation** (batch resumable backend, glossary, translation memory and layout/formula/table preservation verified on synthetic fixtures; whole-document translation UI controls, visual export fidelity review and M20 personal tutor are next).
- Last integrated slice: M19 whole-document resumable translation, glossary & translation memory (`migrations/0023_translation_glossary_memory.sql`, `apps/api/page-translator.ts`, `apps/api/library-translations.ts`, `scripts/backup.ts`, `apps/desktop/native.test.mjs`, `tests/backup.test.ts`, `tests/document-translation.test.ts`). Adds `GET /translations/status`, resumable `POST /translations/batch` (bounded pages, lease-fenced claims, 409 on blocked lease/limit, 503 on cloud status, abort-safe cleanup), module-scoped `translation_glossary` CRUD (200-entry cap, anti-injection framing, automatic stale-TM invalidation on update/delete) and bounded `translation_memory` (2,000-entry LRU pruning per course/pair, exact-unit reuse without re-querying the model, number-corruption excluded).
- Next bounded task: **M19 Slice 2** — wire localized EN/DE/VI whole-document batch progress/resume/cancel and glossary controls into `apps/web/src/LibraryReader.tsx`, then start **M20** (persistent personal AI tutor conversations with delete/export, progressive hints, and exact citations).
- Next after that: continue M21 (exam preparation), M22 (automatic concept graph), and M23–M26 independent safe implementation slices on stable contracts while unavailable hardware, signing, and real-provider evaluation gates remain recorded as pending.

## Progress and evidence

| Scope | Status / evidence |
|---|---|
| M0–M9 | Local MVP accepted within its documented scope; historical ledger archived, not public release acceptance. |
| M10–M15 | Desktop Alpha implementation substantially delivered, verification pending: Electron, Node SQLite adapter, graphical setup, backup/import, model manager, Linux candidates and Windows portable cross-build. |
| M16 | Implementation complete, verification pending: bounded mapped reads, cooperative stop, graphical folder import, module indexing, bounded mapped-PDF fingerprint cache, managed file storage + verified backup/import/rollback, configurable desktop limits and multi-semester synthetic benchmarks passed on Linux; packaged/Windows acceptance pending. |
| M17 | Implementation complete, real-model evaluation pending: persistent model-versioned float32 SQLite embeddings (`0022`), multilingual/notation chunking, BM25 + vector RRF reranking, incremental rebuild and comparative synthetic benchmark passed on Linux. |
| M18 | Implementation complete, verification pending: reviewable cited study generation (`flashcard`/`quiz`/`summary`/`glossary`), Anki TSV export/import round-trip, adaptive 4-grade spaced repetition + leech detection, and localized EN/DE/VI Study Studio UI verified on synthetic fixtures; Chromium visual E2E and real-model usefulness evaluation pending. |
| M19 | In progress: resumable whole-document batch translation API, module-scoped glossary CRUD, bounded translation memory with stale invalidation, and formula/table/OCR preservation verified on synthetic fixtures; batch UI controls and visual export fidelity review next. |
| M20–M28 | Remaining roadmap on stable M16–M19 contracts; see PLANS.md dependencies and acceptance gates. |

- Latest hosted implementation CI: [Checks #72](https://github.com/peteVo/unilens/actions/runs/47703981771), successful conclusion for `de9b653`.
- Latest local integration checks (ThinkPad Linux): full `vitest run` passed 199 tests with 1 Windows-only skip (31/31 files); `UNILENS_NATIVE_SQLITE_TEST=1 vitest run tests/api.test.ts tests/document-translation.test.ts` passed 66/66; `node --test apps/desktop/native.test.mjs` passed 8/8; `tsc --noEmit`, `vite build` and `esbuild apps/desktop/backend.ts` passed. Independent static review by `unilens-reviewer` (Flash) surfaced blocked-claim 409, bounded TM pruning/index, glossary anti-injection framing and glossary-to-TM invalidation — all fixed and re-verified.
- Local candidate artifacts were recorded at `apps/desktop/release/phase2-alpha-699fa3c/` on the ThinkPad; ignored by Git, existence on another machine not assumed. M15 evidence includes extracted AppImage/DEB payload smoke and a Windows portable cross-build, not clean installed Windows/Linux acceptance.

## Outstanding gates

Native Windows NSIS build and actual execution, clean installed OS tests, signed/trusted update channel and version-to-version installer testing, real optional AI runtime onboarding and inference, physical notifications/tray and backup rotation, managed file migration and multi-semester benchmarks. Production signing, publication and live university/provider actions remain owner-approval gated. The app does not yet have a production automatic updater.

## Resume protocol

1. Stop other active coding providers and automated resume processes before editing this checkout; inspect status, current branch, upstream and recent commits. Never reset/stash user work.
2. Identify active coding environment and use only its authorized model policy in [docs/ORCHESTRATOR.md](docs/ORCHESTRATOR.md). Verify settings; unknown or unavailable delegation means sequential work.
3. Read [AGENTS.md](AGENTS.md), [GOAL.md](GOAL.md) and relevant milestone rows/recent entries of [PLANS.md](PLANS.md); inspect source and targeted tests. Do not reload the whole historical archive or repeat M0–M15.
4. Implement, test, review and integrate one slice; update this compact handoff and append actual evidence to PLANS.md, commit locally, then proceed. Record separate implementation and external verification status. Only push if the owner expressly authorizes it.
5. For quota interruption, preserve exact local commit(s), outstanding worktree state, next task and blockers before yielding. On takeover compare Git with this summary. Never record private academic data, tokens, credentials or sensitive session transcripts.
