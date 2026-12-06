# UniLens — current handoff

Updated: 2026-12-06. Parent commit before this slice is `ad6cdee` on `master`. Verify actual Git state before resuming; this summary is not a substitute for source or tests.

## Where to resume

- Active milestone: **M20 — personal AI tutor** (M19 core implementation complete with verification pending; M20 persistent module tutor conversations with delete/export, progressive hints, adaptive explanations, visual/handwritten input compatibility and exact citations is next).
- Last integrated slice: M19 Slice 2 localized whole-document translation & glossary UI (`apps/web/src/PdfDocumentTranslation.tsx`, `apps/web/src/PdfPageTranslation.tsx`, `apps/web/src/styles.css`, `apps/web/src/locales.json`, `tests/language.test.ts`). Adds a collapsible "Whole document & glossary" panel inside the PDF translation sidebar with progress counts (ready/scanned/failed + translation memory count), resumable/cancellable bounded batch execution, refresh, and module glossary add/list/delete in EN/DE/VI.
- Next bounded task: **M20** — persistent module-scoped personal AI tutor conversations (`migrations/0024_tutor_conversations.sql`), progressive hints/adaptive explanations grounded via M17 `retrieveModulePassages` with exact verbatim citations, delete/export (JSON & Markdown), explicit cloud consent compatibility, tests, independent Flash review, and EN/DE/VI UI controls.
- Next after that: continue M21 (exam preparation), M22 (automatic concept graph), and M23–M27 independent safe implementation slices on stable contracts while unavailable hardware, signing, and real-provider evaluation gates remain recorded as pending.

## Progress and evidence

| Scope | Status / evidence |
|---|---|
| M0–M9 | Local MVP accepted within its documented scope; historical ledger archived, not public release acceptance. |
| M10–M15 | Desktop Alpha implementation substantially delivered, verification pending: Electron, Node SQLite adapter, graphical setup, backup/import, model manager, Linux candidates and Windows portable cross-build. |
| M16 | Implementation complete, verification pending: bounded mapped reads, cooperative stop, graphical folder import, module indexing, bounded mapped-PDF fingerprint cache, managed file storage + verified backup/import/rollback, configurable desktop limits and multi-semester synthetic benchmarks passed on Linux; packaged/Windows acceptance pending. |
| M17 | Implementation complete, real-model evaluation pending: persistent model-versioned float32 SQLite embeddings (`0022`), multilingual/notation chunking, BM25 + vector RRF reranking, incremental rebuild and comparative synthetic benchmark passed on Linux. |
| M18 | Implementation complete, verification pending: reviewable cited study generation (`flashcard`/`quiz`/`summary`/`glossary`), Anki TSV export/import round-trip, adaptive 4-grade spaced repetition + leech detection, and localized EN/DE/VI Study Studio UI verified on synthetic fixtures; Chromium visual E2E and real-model usefulness evaluation pending. |
| M19 | Implementation complete, verification pending: resumable whole-document batch translation API, module-scoped glossary CRUD, bounded translation memory with stale invalidation, formula/table/OCR preservation and localized EN/DE/VI batch & glossary UI verified on synthetic fixtures; real-model translation quality and visual export fidelity review pending. |
| M20–M28 | Remaining roadmap on stable M16–M19 contracts; see PLANS.md dependencies and acceptance gates. |

- Latest hosted implementation CI: [Checks #72](https://github.com/peteVo/unilens/actions/runs/47703981771), successful conclusion for `de9b653`.
- Latest local integration checks (ThinkPad Linux): `vitest run tests/language.test.ts tests/document-translation.test.ts` passed 3/3 (including literal EN/DE/VI key coverage for `PdfDocumentTranslation.tsx`), `tsc --noEmit` and `vite build` passed. Full suite at `ad6cdee` passed 199 tests with 1 Windows-only skip (31/31 files) and `node --test apps/desktop/native.test.mjs` passed 8/8.
- Local candidate artifacts were recorded at `apps/desktop/release/phase2-alpha-699fa3c/` on the ThinkPad; ignored by Git, existence on another machine not assumed. M15 evidence includes extracted AppImage/DEB payload smoke and a Windows portable cross-build, not clean installed Windows/Linux acceptance.

## Outstanding gates

Native Windows NSIS build and actual execution, clean installed OS tests, signed/trusted update channel and version-to-version installer testing, real optional AI runtime onboarding and inference, physical notifications/tray and backup rotation, managed file migration and multi-semester benchmarks. Production signing, publication and live university/provider actions remain owner-approval gated. The app does not yet have a production automatic updater.

## Resume protocol

1. Stop other active coding providers and automated resume processes before editing this checkout; inspect status, current branch, upstream and recent commits. Never reset/stash user work.
2. Identify active coding environment and use only its authorized model policy in [docs/ORCHESTRATOR.md](docs/ORCHESTRATOR.md). Verify settings; unknown or unavailable delegation means sequential work.
3. Read [AGENTS.md](AGENTS.md), [GOAL.md](GOAL.md) and relevant milestone rows/recent entries of [PLANS.md](PLANS.md); inspect source and targeted tests. Do not reload the whole historical archive or repeat M0–M15.
4. Implement, test, review and integrate one slice; update this compact handoff and append actual evidence to PLANS.md, commit locally, then proceed. Record separate implementation and external verification status. Only push if the owner expressly authorizes it.
5. For quota interruption, preserve exact local commit(s), outstanding worktree state, next task and blockers before yielding. On takeover compare Git with this summary. Never record private academic data, tokens, credentials or sensitive session transcripts.
