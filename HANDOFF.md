# UniLens — current handoff

Updated: 2026-12-07. Parent commit before this slice is `574f3ff` on `master`. Verify actual Git state before resuming; this summary is not a substitute for source or tests.

## Where to resume

- Active milestone: **M27 — distribution and release documentation** (M26 security threat model, third-party license inventory and fault-injection regression suite verified on Linux; M27 quickstart, privacy policy, changelog, issue templates, distribution channels and release checklist documentation — without public publication or store submission — is next).
- Last integrated slice: M26 security, privacy and reliability hardening (`docs/THREAT_MODEL.md`, `docs/THIRD_PARTY_NOTICES.md`, `tests/fault-injection.test.ts`). Documents assets, trust boundaries, controls across Electron IPC, PDF/PNG handling, local/cross-device networking, Ed25519 package trust, secrets, tenant isolation, AI egress/injection and backups/recovery (explicitly stating no independent third-party external audit has occurred yet), inventories pinned production/desktop dependency licenses, and exercises corrupt SQLite DBs, tampered managed PDFs, tampered/downgraded Ed25519 release metadata, atomic quota rollbacks, malformed PNGs and AbortSignal cancellation.
- Next bounded task: **M27** — add user-facing release & distribution documentation (`docs/PRIVACY.md`, `docs/QUICKSTART.md`, `docs/RELEASE_CHECKLIST.md`, `CHANGELOG.md`, `.github/ISSUE_TEMPLATE/` bug/feature templates, and README links), then run a final full verification pass across the entire repository and present a clean checkpoint summary distinguishing completed implementation from open external M28 gates.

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
| M27–M28 | M27 release/distribution documentation next; M28 clean-system/Windows/signing/real-AI/publication gates remain owner-gated. |

- Latest hosted implementation CI: [Checks #72](https://github.com/peteVo/unilens/actions/runs/47703981771), successful conclusion for `de9b653`.
- Latest local integration checks (ThinkPad Linux): `vitest run tests/fault-injection.test.ts` passed 3/3 and `tsc --noEmit` passed. Full suite verification runs at M27 integration boundary.
- Local candidate artifacts were recorded at `apps/desktop/release/phase2-alpha-699fa3c/` on the ThinkPad; ignored by Git, existence on another machine not assumed. M15 evidence includes extracted AppImage/DEB payload smoke and a Windows portable cross-build, not clean installed Windows/Linux acceptance.

## Outstanding gates

Native Windows NSIS build and actual execution, clean installed OS tests, signed/trusted update channel and version-to-version installer testing, real optional AI runtime onboarding and inference, physical notifications/tray and backup rotation, managed file migration and multi-semester benchmarks. Production signing, publication and live university/provider actions remain owner-approval gated. The app does not yet have a production automatic updater.

## Resume protocol

1. Stop other active coding providers and automated resume processes before editing this checkout; inspect status, current branch, upstream and recent commits. Never reset/stash user work.
2. Identify active coding environment and use only its authorized model policy in [docs/ORCHESTRATOR.md](docs/ORCHESTRATOR.md). Verify settings; unknown or unavailable delegation means sequential work.
3. Read [AGENTS.md](AGENTS.md), [GOAL.md](GOAL.md) and relevant milestone rows/recent entries of [PLANS.md](PLANS.md); inspect source and targeted tests. Do not reload the whole historical archive or repeat M0–M15.
4. Implement, test, review and integrate one slice; update this compact handoff and append actual evidence to PLANS.md, commit locally, then proceed. Record separate implementation and external verification status. Only push if the owner expressly authorizes it.
5. For quota interruption, preserve exact local commit(s), outstanding worktree state, next task and blockers before yielding. On takeover compare Git with this summary. Never record private academic data, tokens, credentials or sensitive session transcripts.
