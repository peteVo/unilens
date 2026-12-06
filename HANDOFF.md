# UniLens — current handoff

Updated: 2026-12-07. Parent commit before this slice is `92d71c8` on `master`. Verify actual Git state before resuming; this summary is not a substitute for source or tests.

## Where to resume

- Active milestone: **M23 — university integration framework** (Phase B M16–M22 core implementation is now complete with synthetic verification; Phase C M23–M27 safe local/synthetic implementation and hardening slices are next).
- Last integrated slice: M22 automatic concept graph (`packages/core/knowledge-graph.ts`, `apps/api/knowledge-graph.ts`, `apps/web/src/GraphSuggestions.tsx`, `apps/web/src/Graph.tsx`, `apps/web/src/styles.css`, `apps/web/src/locales.json`, `tests/language.test.ts`, `tests/knowledge-graph-suggestions.test.ts`). Adds `POST /api/graph/suggestions` (offline deterministic + optional local AI grounded strictly in owned active `study_cards`, zero silent mutations, exact `(pair, kind)` merge detection, explicit `include_cross_module` opt-in, EN/DE/VI review/edit/accept/merge/reject UI, and 150-card / 200-relation scale benchmark).
- Next bounded task: **M23** — university integration framework (generic calendar/folder connector registry & institution adapter config, approved synthetic Moodle API adapter contract behind explicit consent & revocation with clear stale/partial coverage notices, zero live university access or SSO scraping).
- Next after that: **M24** (reviewed opt-in private cross-device profile design + per-device token/revocation & synthetic sync/reconnect/quiet-hours tests), **M25** (lazy-loading/code-splitting to resolve the >500 kB Vite chunk warning, a11y & performance benchmark), **M26** (threat model, fault-injection & dependency/license/SBOM hardening), and **M27** (distribution/quickstart/privacy/third-party/release workflow docs). Hardware, signing, real-AI quality and publication gates remain recorded as pending.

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
| M22 | Implementation complete, verification pending: source-linked concept/prerequisite suggestion engine (offline deterministic + verified local AI), zero-silent-mutation review/accept/merge/reject EN/DE/VI UI, explicit cross-module opt-in and 150-card/200-relation scale benchmark passed on Linux; real-model relationship accuracy evaluation pending. |
| M23–M28 | Phase C roadmap next on stable Phase A–B contracts; see PLANS.md dependencies and acceptance gates. |

- Latest hosted implementation CI: [Checks #72](https://github.com/peteVo/unilens/actions/runs/47703981771), successful conclusion for `de9b653`.
- Latest local integration checks (ThinkPad Linux): full `vitest run` passed 210 tests with 1 Windows-only skip (34/34 files, including literal EN/DE/VI key coverage for `GraphSuggestions.tsx` and 4 `tests/knowledge-graph-suggestions.test.ts` suites); `UNILENS_NATIVE_SQLITE_TEST=1 vitest run tests/api.test.ts tests/knowledge-graph-suggestions.test.ts` passed 69/69; `node --test apps/desktop/native.test.mjs` passed 8/8; `tsc --noEmit`, `vite build` and `esbuild apps/desktop/backend.ts` passed. Independent static review by `unilens-reviewer` (Flash) surfaced `(pair, kind)` merge indexing against `study_relations` `UNIQUE`, per-item AI `.safeParse`, cross-module primary-card partitioning, multiline `normTopic` matching and `minPageByDoc` tracking — all fixed and re-verified.
- Local candidate artifacts were recorded at `apps/desktop/release/phase2-alpha-699fa3c/` on the ThinkPad; ignored by Git, existence on another machine not assumed. M15 evidence includes extracted AppImage/DEB payload smoke and a Windows portable cross-build, not clean installed Windows/Linux acceptance.

## Outstanding gates

Native Windows NSIS build and actual execution, clean installed OS tests, signed/trusted update channel and version-to-version installer testing, real optional AI runtime onboarding and inference, physical notifications/tray and backup rotation, managed file migration and multi-semester benchmarks. Production signing, publication and live university/provider actions remain owner-approval gated. The app does not yet have a production automatic updater.

## Resume protocol

1. Stop other active coding providers and automated resume processes before editing this checkout; inspect status, current branch, upstream and recent commits. Never reset/stash user work.
2. Identify active coding environment and use only its authorized model policy in [docs/ORCHESTRATOR.md](docs/ORCHESTRATOR.md). Verify settings; unknown or unavailable delegation means sequential work.
3. Read [AGENTS.md](AGENTS.md), [GOAL.md](GOAL.md) and relevant milestone rows/recent entries of [PLANS.md](PLANS.md); inspect source and targeted tests. Do not reload the whole historical archive or repeat M0–M15.
4. Implement, test, review and integrate one slice; update this compact handoff and append actual evidence to PLANS.md, commit locally, then proceed. Record separate implementation and external verification status. Only push if the owner expressly authorizes it.
5. For quota interruption, preserve exact local commit(s), outstanding worktree state, next task and blockers before yielding. On takeover compare Git with this summary. Never record private academic data, tokens, credentials or sensitive session transcripts.
