# UniLens — current handoff

Updated: 2026-12-07. Parent commit before this slice is `b31cfdf` on `master`. Verify actual Git state before resuming; this summary is not a substitute for source or tests.

## Where to resume

- Active milestone: **M21 — intelligent exam preparation** (past-exam candidate extraction, reviewable cited mock-exam draft generation, written-answer rubric feedback and uncertainty-aware readiness/revision planning backend verified on synthetic fixtures; localized EN/DE/VI UI controls are next).
- Last integrated slice: M21 Slice 1 intelligent exam preparation backend (`packages/core/exam-prep.ts`, `apps/api/exam-prep.ts`, `apps/api/mock-exams.ts`, `apps/api/study-mastery.ts`, `tests/exam-prep.test.ts`). Adds `POST /api/study/exams/:id/extract` (offline deterministic EN/DE/VI heading/point extraction + optional verbatim-verified AI extraction, rejecting archived/unavailable exams), `POST /api/study/exams/generate-mock` (zero silent saves, MCQ + written rubric drafts verified against owned PDF/material excerpts), `POST /api/study/mock/written-feedback` (M17-grounded rubric criteria with exact citations and abstention) and `POST /api/study/exams/readiness` (Wilson-interval uncertainty-aware mastery and revision schedule without exam predictions or grade guarantees).
- Next bounded task: **M21 Slice 2** — wire localized EN/DE/VI exam preparation UI (`apps/web/src/ExamPrep.tsx` mounted in `apps/web/src/Exams.tsx`, `apps/web/src/locales.json`, `tests/language.test.ts`), then start **M22** (automatic concept graph).
- Next after that: continue M22 (automatic concept graph) and M23–M27 independent safe implementation slices on stable contracts while unavailable hardware, signing, and real-provider evaluation gates remain recorded as pending.

## Progress and evidence

| Scope | Status / evidence |
|---|---|
| M0–M9 | Local MVP accepted within its documented scope; historical ledger archived, not public release acceptance. |
| M10–M15 | Desktop Alpha implementation substantially delivered, verification pending: Electron, Node SQLite adapter, graphical setup, backup/import, model manager, Linux candidates and Windows portable cross-build. |
| M16 | Implementation complete, verification pending: bounded mapped reads, cooperative stop, graphical folder import, module indexing, bounded mapped-PDF fingerprint cache, managed file storage + verified backup/import/rollback, configurable desktop limits and multi-semester synthetic benchmarks passed on Linux; packaged/Windows acceptance pending. |
| M17 | Implementation complete, real-model evaluation pending: persistent model-versioned float32 SQLite embeddings (`0022`), multilingual/notation chunking, BM25 + vector RRF reranking, incremental rebuild and comparative synthetic benchmark passed on Linux. |
| M18 | Implementation complete, verification pending: reviewable cited study generation (`flashcard`/`quiz`/`summary`/`glossary`), Anki TSV export/import round-trip, adaptive 4-grade spaced repetition + leech detection, and localized EN/DE/VI Study Studio UI verified on synthetic fixtures; Chromium visual E2E and real-model usefulness evaluation pending. |
| M19 | Implementation complete, verification pending: resumable whole-document batch translation API, module-scoped glossary CRUD, bounded translation memory with stale invalidation, formula/table/OCR preservation and localized EN/DE/VI batch & glossary UI verified on synthetic fixtures; real-model translation quality and visual export fidelity review pending. |
| M20 | Implementation complete, verification pending: persistent module-scoped tutor conversations (`0024`), M17 hybrid retrieval, progressive hints/feedback, local-only handwritten PNG input, exact verbatim citations, JSON/Markdown export, delete cascade, HMAC ticket-bound cloud consent and localized EN/DE/VI UI verified on synthetic fixtures; real-model tutor quality benchmark pending. |
| M21 | In progress: past-exam candidate extraction, reviewable cited mock-exam generation, written-answer rubric feedback and uncertainty-aware mastery/revision planning backend verified on synthetic fixtures; EN/DE/VI UI controls and real-exam quality validation next. |
| M22–M28 | Remaining roadmap on stable M16–M21 contracts; see PLANS.md dependencies and acceptance gates. |

- Latest hosted implementation CI: [Checks #72](https://github.com/peteVo/unilens/actions/runs/47703981771), successful conclusion for `de9b653`.
- Latest local integration checks (ThinkPad Linux): full `vitest run` passed 206 tests with 1 Windows-only skip (33/33 files); `UNILENS_NATIVE_SQLITE_TEST=1 vitest run tests/api.test.ts tests/exam-prep.test.ts` passed 69/69; `node --test apps/desktop/native.test.mjs` passed 8/8; `tsc --noEmit`, `vite build` and `esbuild apps/desktop/backend.ts` passed. Independent static review by `unilens-reviewer` (Flash) surfaced quote-length 720 alignment, unpaginated saved-material `saved_index`, archived past-exam rejection, long-page passage window preservation, safe rubric alignment, Wilson clamping/`earned<=possible`, AI extract `start_page` & 100%-rejection checks and `inPastExam` tie-breaking — all fixed and re-verified.
- Local candidate artifacts were recorded at `apps/desktop/release/phase2-alpha-699fa3c/` on the ThinkPad; ignored by Git, existence on another machine not assumed. M15 evidence includes extracted AppImage/DEB payload smoke and a Windows portable cross-build, not clean installed Windows/Linux acceptance.

## Outstanding gates

Native Windows NSIS build and actual execution, clean installed OS tests, signed/trusted update channel and version-to-version installer testing, real optional AI runtime onboarding and inference, physical notifications/tray and backup rotation, managed file migration and multi-semester benchmarks. Production signing, publication and live university/provider actions remain owner-approval gated. The app does not yet have a production automatic updater.

## Resume protocol

1. Stop other active coding providers and automated resume processes before editing this checkout; inspect status, current branch, upstream and recent commits. Never reset/stash user work.
2. Identify active coding environment and use only its authorized model policy in [docs/ORCHESTRATOR.md](docs/ORCHESTRATOR.md). Verify settings; unknown or unavailable delegation means sequential work.
3. Read [AGENTS.md](AGENTS.md), [GOAL.md](GOAL.md) and relevant milestone rows/recent entries of [PLANS.md](PLANS.md); inspect source and targeted tests. Do not reload the whole historical archive or repeat M0–M15.
4. Implement, test, review and integrate one slice; update this compact handoff and append actual evidence to PLANS.md, commit locally, then proceed. Record separate implementation and external verification status. Only push if the owner expressly authorizes it.
5. For quota interruption, preserve exact local commit(s), outstanding worktree state, next task and blockers before yielding. On takeover compare Git with this summary. Never record private academic data, tokens, credentials or sensitive session transcripts.
