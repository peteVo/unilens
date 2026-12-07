# UniLens — current handoff

Updated: 2026-12-07. Parent commit before this slice is `ceae7dc` on `master`. Verify actual Git state before resuming; this summary is not a substitute for source or tests.

## Where to resume

- Active milestone: **M28 — Release acceptance and publication candidate (externally gated)** — all achievable local/synthetic milestones M16–M27 are implemented, reviewed, verified on ThinkPad Linux, and committed locally on `master` (unpushed). No further safe unblocked local milestones remain until owner provides hardware, signing keys, real-model evaluation, external audit, and explicit publication approval.
- Last integrated slice: M27 distribution and release documentation (`docs/QUICKSTART.md`, `docs/PRIVACY.md`, `docs/RELEASE_CHECKLIST.md`, `CHANGELOG.md`, `.github/ISSUE_TEMPLATE/bug_report.md`, `.github/ISSUE_TEMPLATE/feature_request.md`, `README.md`). Documents end-user desktop installation & offline first-run setup, local-first privacy guarantees, reproducible build/checksum/SBOM/Ed25519 release verification, target distribution channels, changelog across Phase I & II, privacy-safe bug/feature templates, and the open M28 owner-approval gates.
- Next bounded task: **M28 (Owner-gated)** — add root `LICENSE`, run clean-system Windows 11 & Linux (Ubuntu/Fedora/Arch) installed-binary acceptance, sign Windows NSIS/portable & Ed25519 release metadata with production keys, execute real-AI quality evaluations against Ollama models, complete independent third-party external security audit, and obtain explicit owner authorization before pushing or publishing.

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
| M23 | Implementation complete, verification pending: university integration framework (`0025`), institution allowlists, SSRF/redirect/read-only Moodle API validation, AES-GCM encrypted credentials verified in backups, immediate revocation wipe, default-off live-access gate and synthetic connector tests passed on Linux; owner-authorized live-connector verification remains gated. |
| M24 | Implementation complete, verification pending: authoritative local-desktop cross-device profile (`0026`), default-off `PRIVATE_SYNC_ENABLED` gate, per-device 256-bit hashed tokens with single/all/recovery revocation, reconnect cursors, Berlin quiet-hours deferral, notification deduplication and synthetic tests passed on Linux; physical phone-desktop verification remains gated. |
| M25 | Implementation complete, verification pending: lazy-loaded views + vendor code-splitting (-68.4% initial JS, zero >500 kB warnings), EN/DE/VI localization across 19 TSX views, keyboard/narrow-layout polish and Linux benchmark report done; Windows/clean-system cold-launch medians and assistive-tech audits remain open. |
| M26 | Implementation complete, external audit pending: threat model, pinned third-party license inventory and fault-injection regression tests (corrupt DB, tampered PDF/Ed25519 manifest, quota rollback, malformed PNG, abort cancellation) passed on Linux; independent third-party external security audit remains an open pre-v1.0 gate. |
| M27 | Implementation complete, publication gated: end-user Quickstart, Privacy Policy, Release Checklist, Changelog, GitHub issue templates and README links added; root `LICENSE`, store/package submissions and public release require owner authorization. |
| M28 | Blocked on external/owner gates: clean-OS Windows 11 & Linux installs, native Windows NSIS/signing, production Ed25519 release keys, real-AI quality evals, physical tray/notifications/keyring/phone-desktop checks, external security audit, and explicit publication approval. |

- Latest hosted implementation CI: [Checks #72](https://github.com/peteVo/unilens/actions/runs/47703981771), successful conclusion for `de9b653`.
- Latest local integration checks (ThinkPad Linux): full `vitest run` passed 217 tests with 1 Windows-only skip (37/37 files); `UNILENS_NATIVE_SQLITE_TEST=1 vitest run tests/api.test.ts tests/fault-injection.test.ts` passed 68/68; `node --test apps/desktop/native.test.mjs` passed 8/8; `tsc --noEmit`, `vite build` (zero >500 kB chunk warnings, `index-*.js` 264.28 kB / 79.80 kB gzip) and `esbuild apps/desktop/backend.ts` passed.
- Local candidate artifacts were recorded at `apps/desktop/release/phase2-alpha-699fa3c/` on the ThinkPad; ignored by Git, existence on another machine not assumed. M15 evidence includes extracted AppImage/DEB payload smoke and a Windows portable cross-build, not clean installed Windows/Linux acceptance.

## Outstanding gates

Native Windows NSIS build and actual execution, clean installed OS tests, signed/trusted update channel and version-to-version installer testing, real optional AI runtime onboarding and inference, physical notifications/tray and backup rotation, managed file migration and multi-semester benchmarks. Production signing, publication and live university/provider actions remain owner-approval gated. The app does not yet have a production automatic updater.

## Resume protocol

1. Stop other active coding providers and automated resume processes before editing this checkout; inspect status, current branch, upstream and recent commits. Never reset/stash user work.
2. Identify active coding environment and use only its authorized model policy in [docs/ORCHESTRATOR.md](docs/ORCHESTRATOR.md). Verify settings; unknown or unavailable delegation means sequential work.
3. Read [AGENTS.md](AGENTS.md), [GOAL.md](GOAL.md) and relevant milestone rows/recent entries of [PLANS.md](PLANS.md); inspect source and targeted tests. Do not reload the whole historical archive or repeat M0–M15.
4. Implement, test, review and integrate one slice; update this compact handoff and append actual evidence to PLANS.md, commit locally, then proceed. Record separate implementation and external verification status. Only push if the owner expressly authorizes it.
5. For quota interruption, preserve exact local commit(s), outstanding worktree state, next task and blockers before yielding. On takeover compare Git with this summary. Never record private academic data, tokens, credentials or sensitive session transcripts.
