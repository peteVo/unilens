# Changelog

All notable changes to UniLens are documented in this file. Version numbers follow target milestones; public releases occur only upon explicit owner authorization.

## [Unreleased] — Offline-first beta preparation

- Calendar imports can preview changes without writing and require a separate confirmation to save.
- The Library can explicitly check one selected managed PDF original without changing it.
- Daily and manual desktop backups retain separate recovery points; a synthetic opt-out/re-enable race for an unsent reminder was fixed.
- The [beta plan](docs/BETA_RELEASE_PLAN.md) covers Windows 11 x64 NSIS and Ubuntu 24.04 x64 DEB with manual updates. Device acceptance, signing, independent review and distribution are not complete. See the [pilot packet draft](docs/BETA_PILOT_PACKET.md) for user-facing notes and support.

## [Development history] — Phase II Desktop & Advanced Learning Candidate (M10–M27)

### Desktop Architecture & Storage (M10–M16)
- **M10–M15:** Electron desktop shell with sandboxed renderer, narrow preload IPC, origin-bound loopback gateway, bundled Node SQLite D1 adapter, graphical EN/DE/VI first-run onboarding and backup import/restore, verified background backups, tray/lifecycle management, verified local Ollama model manager (`Qwen2.5 1.5B`, `Qwen3 4B Instruct`), OS-keyring/DPAPI optional OpenAI credential storage, and unsigned Linux AppImage/DEB + Windows portable candidate packaging with Ed25519 release-metadata verification.
- **M16:** Bounded mapped-PDF folder reads and cooperative stop, graphical recursive folder import and module-level sequential text indexing, bounded 2,048-entry LRU mapped-PDF fingerprint cache (`O_NOFOLLOW` + inode/stat settling checks), content-addressed desktop managed PDF originals (`<workspace>/files/<2-hex>/<sha256>.pdf`) with combined SQLite + file quota enforcement and verified backup/import/rollback, and configurable desktop library limits (`migrations/0021_configurable_library_limits.sql`, 1–8 GiB).

### Advanced Local AI & Learning Suite (M17–M22)
- **M17:** Persistent model-versioned float32 SQLite embeddings (`migrations/0022_persistent_embeddings.sql`), EN/DE/VI + mathematical/Greek notation chunking, BM25 + vector RRF reranking, incremental rebuild, and comparative synthetic benchmark.
- **M18:** AI Study Studio (`POST /api/study/generate`) for reviewable cited flashcards, quizzes, summaries and glossaries (zero silent saves), Anki Desktop plain-text TSV export/import with dry-run preview and deduplication, adaptive 4-grade spaced repetition + leech detection, and localized EN/DE/VI UI.
- **M19:** Whole-document resumable batch translation (`migrations/0023_translation_glossary_memory.sql`), module-scoped glossary CRUD with anti-injection framing and automatic stale-TM invalidation, bounded 2,000-entry translation memory, formula/table/OCR preservation, and localized EN/DE/VI batch & glossary controls.
- **M20:** Persistent module-scoped personal AI tutor conversations (`migrations/0024_tutor_conversations.sql`), progressive hints/worked steps/feedback modes grounded via M17 hybrid retrieval, local-only validated handwritten PNG input (never stored in SQLite), JSON/Markdown export (`no-store`/`nosniff`), HMAC single-use cloud consent tickets, and localized EN/DE/VI UI.
- **M21:** Intelligent exam preparation with offline deterministic and optional AI past-exam candidate extraction, reviewable cited MCQ & written-rubric mock drafts (zero silent saves), M17-grounded written-answer rubric feedback, Wilson-interval uncertainty-aware mastery & revision planning (no exam prediction or grade guarantees), and localized EN/DE/VI UI.
- **M22:** Automatic concept graph proposals (`POST /api/graph/suggestions`) using deterministic offline and optional local AI analysis of owned active study cards, zero silent mutations, `(pair, kind)` merge detection, explicit cross-module opt-in, EN/DE/VI accept/merge/reject review UI, and 150-card/200-relation scale benchmark.

### Connectivity, Performance, Security & Release Docs (M23–M27)
- **M23:** Consent-gated read-only university integration framework (`migrations/0025_university_connectors.sql`), institution allowlists, SSRF/redirect/read-only Moodle API function validation, encrypted credentials verified in backups, immediate secret wipe on revocation, and default-off live-access gate.
- **M24:** Optional private cross-device access (`migrations/0026_cross_device_access.sql`) keeping local desktop authoritative and disabled by default (`PRIVATE_SYNC_ENABLED`), strict private-network/HTTPS profile validation, 256-bit SHA-256-hashed per-device tokens with single/bulk/recovery revocation, incremental reconnect cursors, Berlin quiet-hours deferral, and bounded notification deduplication.
- **M25:** Lazy-loaded secondary views (`React.lazy` + accessible `<Suspense>`) and vendor code splitting cutting initial `index-*.js` from 836.12 kB to 264.28 kB (-68.4%, zero >500 kB chunk warnings), keyboard/narrow-layout polish, and Linux performance benchmark report.
- **M26:** Comprehensive threat model (`docs/THREAT_MODEL.md`), pinned third-party license inventory (`docs/THIRD_PARTY_NOTICES.md`), and fault-injection regression suite (`tests/fault-injection.test.ts`).
- **M27:** End-user Quickstart (`docs/QUICKSTART.md`), Privacy Policy (`docs/PRIVACY.md`), Release & Distribution Checklist (`docs/RELEASE_CHECKLIST.md`), Changelog, and GitHub issue templates.

## [0.1.0] — Phase I Local MVP (M0–M9, Archived)
- Local web/PWA + Hono + D1 SQLite workspace with RWTH Moodle `.ics` import, immutable PDF library & viewer, grounded local Q&A, per-page translation, exercise tutor, spaced-repetition study cards, past/mock exams, manual knowledge graph, and read-only MCP server. Historical ledger preserved in `docs/history/PHASE_I_LEDGER.md`.
