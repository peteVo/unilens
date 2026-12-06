# UniLens — current handoff

Updated: 2026-12-07. Parent commit before this slice is `a70c330` on `master`. Verify actual Git state before resuming; this summary is not a substitute for source or tests.

## Where to resume

- Active milestone: **M22 — automatic concept graph** (M21 core implementation complete with verification pending; M22 source-linked concept/prerequisite suggestions with explicit review/accept/merge/reject, cross-module opt-in, and scalable accessible table/graph view is next).
- Last integrated slice: M21 Slice 2 localized intelligent exam preparation UI (`apps/web/src/ExamPrep.tsx`, `apps/web/src/Exams.tsx`, `apps/web/src/styles.css`, `apps/web/src/locales.json`, `tests/language.test.ts`). Adds offline & local-AI past-exam candidate extraction with clickable PDF citations, reviewable MCQ/written mock drafts (zero auto-save, one-click save to Study, inline written-answer rubric feedback), and uncertainty-aware readiness & revision planning in EN/DE/VI.
- Next bounded task: **M22** — extend `packages/core/knowledge-graph.ts` and `apps/api/knowledge-graph.ts` with source-linked concept & prerequisite suggestion proposals (`POST /api/graph/suggestions` — deterministic offline + optional local AI grounded in owned active `study_cards`, never silently mutating `study_relations`), explicit accept/merge/reject review UI in `apps/web/src/Graph.tsx`, cross-module opt-in, performance benchmark, tests and Flash review.
- Next after that: continue M23 (university integration framework), M24 (optional private cross-device access profile & synthetic tests), M25 (performance/lazy-loading/code-splitting/a11y), M26 (security threat model, fault-injection & SBOM/dependency audit) and M27 (distribution & release documentation) while hardware, signing, real-AI quality and publication gates remain recorded as pending.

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
| M21 | Implementation complete, verification pending: past-exam candidate extraction, reviewable cited mock-exam generation, written-answer rubric feedback, uncertainty-aware mastery/revision planning and localized EN/DE/VI Exam Prep UI verified on synthetic fixtures; real-exam quality validation pending. |
| M22–M28 | Remaining roadmap on stable M16–M21 contracts; see PLANS.md dependencies and acceptance gates. |

- Latest hosted implementation CI: [Checks #72](https://github.com/peteVo/unilens/actions/runs/47703981771), successful conclusion for `de9b653`.
- Latest local integration checks (ThinkPad Linux): `vitest run tests/language.test.ts tests/exam-prep.test.ts` passed 6/6 (literal EN/DE/VI key coverage passed for `ExamPrep.tsx`), `tsc --noEmit` and `vite build` passed. Full suite at `a70c330` passed 206 tests with 1 Windows-only skip (33/33 files) and `node --test apps/desktop/native.test.mjs` passed 8/8.
- Local candidate artifacts were recorded at `apps/desktop/release/phase2-alpha-699fa3c/` on the ThinkPad; ignored by Git, existence on another machine not assumed. M15 evidence includes extracted AppImage/DEB payload smoke and a Windows portable cross-build, not clean installed Windows/Linux acceptance.

## Outstanding gates

Native Windows NSIS build and actual execution, clean installed OS tests, signed/trusted update channel and version-to-version installer testing, real optional AI runtime onboarding and inference, physical notifications/tray and backup rotation, managed file migration and multi-semester benchmarks. Production signing, publication and live university/provider actions remain owner-approval gated. The app does not yet have a production automatic updater.

## Resume protocol

1. Stop other active coding providers and automated resume processes before editing this checkout; inspect status, current branch, upstream and recent commits. Never reset/stash user work.
2. Identify active coding environment and use only its authorized model policy in [docs/ORCHESTRATOR.md](docs/ORCHESTRATOR.md). Verify settings; unknown or unavailable delegation means sequential work.
3. Read [AGENTS.md](AGENTS.md), [GOAL.md](GOAL.md) and relevant milestone rows/recent entries of [PLANS.md](PLANS.md); inspect source and targeted tests. Do not reload the whole historical archive or repeat M0–M15.
4. Implement, test, review and integrate one slice; update this compact handoff and append actual evidence to PLANS.md, commit locally, then proceed. Record separate implementation and external verification status. Only push if the owner expressly authorizes it.
5. For quota interruption, preserve exact local commit(s), outstanding worktree state, next task and blockers before yielding. On takeover compare Git with this summary. Never record private academic data, tokens, credentials or sensitive session transcripts.
