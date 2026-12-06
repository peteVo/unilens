# UniLens — current handoff

Updated: 2026-12-06. Parent commit before this slice is `d5133ae` on `master`. Verify actual Git state before resuming; this summary is not a substitute for source or tests.

## Where to resume

- Active milestone: **M18 — AI study studio** (backend studio generation, Anki TSV round-trip and adaptive scheduling implemented and verified on synthetic fixtures; Studio UI controls and real-model usefulness evaluation remain next).
- Last integrated slice: M18 Study Studio backend & Anki sync (`packages/core/study-studio.ts`, `packages/core/study-anki.ts`, `packages/core/study-schedule.ts`, `packages/core/study.ts`, `apps/api/study.ts`, `tests/study-studio.test.ts`). Adds `POST /api/study/generate` (reviewable cited flashcard/quiz/summary/glossary drafts with verbatim quote checks, untrusted-source isolation, dedupe and zero silent writes), `GET /api/study/anki/export` and `POST /api/study/anki/import` (Anki Desktop plain-text TSV with `dry_run` preview, `studyCardLimit` accounting, quiz-safe prompt dedupe and strict quote/BOM parsing), plus 4-grade adaptive spaced repetition (`again`/`hard`/`good`/`easy`) with soft-lapse recovery and leech detection.
- Next bounded task: **M18 Slice 2** — wire localized EN/DE/VI Study Studio UI controls in `apps/web/src/Study.tsx` for selecting module chapters/lectures, generating and reviewing/editing cited drafts (with cancel and explicit save), Anki TSV export/import with dry-run preview, and 4-grade review buttons.
- Next after that: continue M19 (whole-document resumable translation with glossary/translation memory), M20 (persistent personal tutor), M21 (exam preparation), and M22 (automatic concept graph) on stable contracts while unavailable hardware, signing, and real-provider evaluation gates remain recorded as pending.

## Progress and evidence

| Scope | Status / evidence |
|---|---|
| M0–M9 | Local MVP accepted within its documented scope; historical ledger archived, not public release acceptance. |
| M10–M15 | Desktop Alpha implementation substantially delivered, verification pending: Electron, Node SQLite adapter, graphical setup, backup/import, model manager, Linux candidates and Windows portable cross-build. |
| M16 | Implementation complete, verification pending: bounded mapped reads, cooperative stop, graphical folder import, module indexing, bounded mapped-PDF fingerprint cache, managed file storage + verified backup/import/rollback, configurable desktop limits and multi-semester synthetic benchmarks passed on Linux; packaged/Windows acceptance pending. |
| M17 | Implementation complete, real-model evaluation pending: persistent model-versioned float32 SQLite embeddings (`0022`), multilingual/notation chunking, BM25 + vector RRF reranking, incremental rebuild and comparative synthetic benchmark passed on Linux. |
| M18 | In progress: reviewable cited study draft generation (`flashcard`/`quiz`/`summary`/`glossary`), Anki TSV export/import round-trip, and adaptive 4-grade spaced repetition + leech detection implemented and verified on synthetic fixtures; Study Studio UI and real-model evaluation next. |
| M19–M28 | Remaining roadmap on stable M16–M18 contracts; see PLANS.md dependencies and acceptance gates. |

- Latest hosted implementation CI: [Checks #72](https://github.com/peteVo/unilens/actions/runs/47703981771), successful conclusion for `de9b653`.
- Latest local integration checks (ThinkPad Linux): full `vitest run` passed 198 tests with 1 Windows-only skip (30/30 files); `node --test apps/desktop/native.test.mjs` passed 8/8; `tsc --noEmit`, `vite build` and `esbuild apps/desktop/backend.ts` passed. Independent static review by `unilens-reviewer` (Flash) surfaced grade/outcome consistency, provider error status mapping, post-`content_version` lapse scoping, quiz Anki dedupe, `dry_run` capacity checks and BOM/quote parsing — all fixed and re-verified.
- Local candidate artifacts were recorded at `apps/desktop/release/phase2-alpha-699fa3c/` on the ThinkPad; ignored by Git, existence on another machine not assumed. M15 evidence includes extracted AppImage/DEB payload smoke and a Windows portable cross-build, not clean installed Windows/Linux acceptance.

## Outstanding gates

Native Windows NSIS build and actual execution, clean installed OS tests, signed/trusted update channel and version-to-version installer testing, real optional AI runtime onboarding and inference, physical notifications/tray and backup rotation, managed file migration and multi-semester benchmarks. Production signing, publication and live university/provider actions remain owner-approval gated. The app does not yet have a production automatic updater.

## Resume protocol

1. Stop other active coding providers and automated resume processes before editing this checkout; inspect status, current branch, upstream and recent commits. Never reset/stash user work.
2. Identify active coding environment and use only its authorized model policy in [docs/ORCHESTRATOR.md](docs/ORCHESTRATOR.md). Verify settings; unknown or unavailable delegation means sequential work.
3. Read [AGENTS.md](AGENTS.md), [GOAL.md](GOAL.md) and relevant milestone rows/recent entries of [PLANS.md](PLANS.md); inspect source and targeted tests. Do not reload the whole historical archive or repeat M0–M15.
4. Implement, test, review and integrate one slice; update this compact handoff and append actual evidence to PLANS.md, commit locally, then proceed. Record separate implementation and external verification status. Only push if the owner expressly authorizes it.
5. For quota interruption, preserve exact local commit(s), outstanding worktree state, next task and blockers before yielding. On takeover compare Git with this summary. Never record private academic data, tokens, credentials or sensitive session transcripts.
