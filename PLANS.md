# UniLens — implementation roadmap and living ledger

This is the proposed development sequence, not a claim of implementation. The lead must reconcile it against README.md, docs/CURRENT_STATUS.md, docs/NEXT_STEPS.md, docs/ARCHITECTURE.md, docs/DECISIONS.md, docs/VALIDATION.md and actual source/tests at the start. Existing local-pilot commitments and authorization boundaries remain in force. Work can be split into independently mergeable slices; do not implement all milestones in one giant change.

## Current status and resume

Read [HANDOFF.md](HANDOFF.md) first for the implementation checkpoint, next bounded task, evidence and blockers. The current coding environment's model and delegation policy is defined only in [docs/ORCHESTRATOR.md](docs/ORCHESTRATOR.md). This roadmap is provider-neutral.

| Milestone | Current status |
|---|---|
| M0–M9 | Passed within local MVP scope; historical evidence archived |
| M10 | Architecture implemented; Windows/clean installation and repeated benchmarks pending |
| M11 | Native backend, legacy import and managed file storage/backup implemented; packaged/Windows acceptance pending |
| M12 | Desktop lifecycle implemented; physical Windows/OS integration checks pending |
| M13 | Graphical onboarding implemented; clean-system and native picker/restart checks pending |
| M14 | Model manager implemented; real runtime setup, inference and keyring checks pending |
| M15 | Candidate packages built; Windows NSIS, signing, production updater and installed acceptance pending |
| M16 | Implementation complete, verification pending — packaged/Windows checks open |
| M17 | Implementation complete, real-model evaluation pending — synthetic benchmark passed |
| M18 | Implementation complete, verification pending — Studio backend, Anki TSV, adaptive review & EN/DE/VI UI done; E2E & real-model eval open |
| M19 | Implementation complete, verification pending — resumable batch translation, glossary/TM & EN/DE/VI UI done; real-model & visual export review open |
| M20 | Implementation complete, verification pending — persistent tutor backend, cloud consent & EN/DE/VI UI done; real-model benchmark open |
| M21 | Implementation complete, verification pending — past-exam extraction, mock drafts, written rubric feedback, readiness & EN/DE/VI UI done; real-exam validation open |
| M22 | Implementation complete, verification pending — source-linked suggestions, review/accept/merge/reject EN/DE/VI UI, cross-module opt-in & scale check done; real-model accuracy eval open |
| M23 | Implementation complete, verification pending — institution catalog, SSRF/read-only Moodle API validation, encrypted revocation & synthetic tests done; live-university gate open |
| M24 | Implementation complete, verification pending — default-off private cross-device profile, per-device tokens/revocation, quiet-hours dedupe & synthetic tests done; physical phone-desktop check open |
| M25 | Implementation complete, verification pending — lazy loading & code splitting (-68.4% entry JS), a11y/narrow-layout polish & Linux benchmark report done; Windows/assistive-tech checks open |
| M26 | Implementation complete, external audit pending — threat model, license inventory & fault-injection suite done; independent external audit open |
| M27 | Implementation complete, publication gated — Quickstart, Privacy Policy, Release Checklist, Changelog, issue templates & README links done; root LICENSE & publication owner-gated |
| M28 | Acceptance remains open — local defects and integration gaps reopened in M29–M35; external publication gates tracked separately |
| M29 | Passed — D001–D005, D007, D014, D015 closed (`5ba4f5e`, `6fe8877`, `2a54e98`); green on Windows & Ubuntu CI ([Checks #88](https://github.com/peteVo/unilens/actions/runs/47828222825)) |
| M30 | Passed (unsigned CI candidates) — 4-target Linux/Windows packages, `SHA256SUMS`, `desktop-candidate.json`, and packaged smoke verified (`6212ff4`, `f58cd58`, [Desktop candidates #47831864356](https://github.com/peteVo/unilens/actions/runs/47831864356)) |
| M31 | Passed (GUI/diagnostics/mocked self-test) — `DesktopDiagnostics`, tray sync, `APPIMAGE` relaunch, RAM/disk recommendations & `Test local AI` (`f9ffeb5`, [Checks #47834869528](https://github.com/peteVo/unilens/actions/runs/47834869528), [Desktop candidates #47834869392](https://github.com/peteVo/unilens/actions/runs/47834869392)); real Ollama eval deferred to M34 |
| M32 | Synthetic ICS/Moodle flows and consent verified; isolated read-only pairing and quiet-hours behavior verified. Live institution, approved private network and physical phone pairing remain open. |
| M33 | Installed Linux and Windows schema upgrades and recovery into fresh older profiles verified; test-key readiness passed. Production trust/updater and real-user recovery remain open. |
| M34 | Synthetic grounding, focused accessibility and pinned hosted performance measured; real model, physical performance, assistive tech and independent review remain open. |
| M35 | Selected unsigned 0.2.0 candidate verified in the Linux/Windows hosted scope; see the handoff for the exact revision. Windows portable launch, mounted AppImage, clean devices and release acceptance remain open. |
| M36–M38 | In progress — pinned package inventory and JS attribution, reversible semester maintenance, and synthetic long-session reliability. See the [milestone status and remaining gates](HANDOFF.md#current-milestone-status). |
| M39 | Implemented — optional read-only manual calendar preview and exact-file/source confirmation. Synthetic EN/DE/VI checked; the German no-write preview and confirmed import were also observed in installed DEB and NSIS. |
| M40 | First slice implemented — explicit read-only check for the selected managed PDF. Complete restored SQLite originals can also be verified; mixed storage is inconclusive and mapped originals unsupported. No files are modified or exposed. Managed-original verification was observed in installed DEB and NSIS; legacy restoration is local evidence. |
| M41 | Verified in disposable installed DEB/NSIS — separate daily/manual pools and exact manual restore. Synthetic native tests cover preserved legacy, failed staging and guarded restart history. Physical recovery remains separate. |

The next acceptance milestones, **M42–M45**, are tracked in the [release acceptance plan](docs/RELEASE_ACCEPTANCE_PLAN.md): Windows signing verification, mounted AppImage, authorized live pilots, and final independent review.

The next user-facing roadmap is [M46–M50: offline study improvements](docs/OFFLINE_STUDY_ROADMAP.md). These changes do not reopen the deferred beta verification gates.

Lead updates this status summary and HANDOFF.md after integrated slices; actual evidence remains in the ledger. Do not equate implementation with full acceptance or treat this table as a reason to repeat completed work.

### Latest M37 verification: confirmed semester rollover

Preview and selection remain read-only. A second confirmation lists the exact courses and archives at most 20 in one transaction. If the selection changed, nothing is partially archived; if the response is lost, check Archived courses rather than repeating the write. Existing individual reopen remains available. Dates, files and study history do not move. Optional term labels and exact filters now apply only to My courses. There is no inferred term, no automatic archive, and no effect on deadlines; verify the installer upgrade proof before claiming packaged acceptance.

## Milestones

| ID | Work | Dependencies | Acceptance gate |
|---|---|---|---|
| M0 | Audit, rebrand, baseline | none | Inventory entry points, open PRs, tests, legacy names and persistent identities; run baseline; user-visible UniLens branding and docs; legacy compatibility verified; record risk register and exact failing gates. Repository rename separate from runtime changes. |
| M1 | Linux local operation and reliable infrastructure | M0 | Clean ThinkPad setup, safe local state, verified synthetic backup/restore, folder import portability, source status and scheduling; evaluate hosting with measured CPU/cost and no paid deployment. Background notifications/cross-device design and optional implementation behind authorization. |
| M2 | Document workspace | M0, agreed M1 storage contracts | Module library, immutable originals or explicitly mapped local files, PDF page viewer, search, annotations and selected region/text context; duplicate/revision handling, page citations, access controls, mobile and keyboard support. |
| M3 | Grounded AI engine | M2 contracts; may start fixtures after M0 | Provider adapters, local Ollama, deterministic mocks, optional external adapters, hybrid retrieval, streaming/cancellation, citation validation, explicit uncertainty, multilingual benchmark, budget/time limits and egress consent. |
| M4 | Translation | M2/M3 | EN/DE/VI configurable source/target, per-page jobs, preserved equations/graphics, side-by-side viewer, exports with original-page mapping, overflow/uncertainty and retry; visual regression fixtures including scans and formulas. |
| M5 | Exercise tutor | M2/M3 | Match exercise to relevant source pages, progressive hints, worked solutions and feedback; no automatic submission, evidence links, tests with ambiguous/missing evidence. |
| M6 | Active learning | M3/M5 contracts | Editable cited flashcards/quizzes, deterministic spaced repetition with review history and timezone tests, topic mastery estimates and clear limitations. |
| M7 | Exam preparation | M5/M6 | Past exam import with provenance, mock exams, grading rubrics, topic gaps and revision planning; avoid false prediction claims; repeatable fixture checks. |
| M8 | Knowledge graph | M3/M6 | Source-linked concept/prerequisite relations, confidence and editing, graph filtering, cross-module opt-in and performant accessible alternative view. |
| M9 | Release readiness | M0–M8 or explicitly scoped release | Regression suite, tenant/security review, dependency and accessibility checks, migration/rollback, performance and Linux/Windows support matrix, release notes; external deployment/real-world gates remain unclaimed until verified. |

### Implementation notes

- Retain React/TypeScript PWA, Hono, D1 SQLite/Wrangler and read-only MCP unless a documented ADR and migration justify changes. Keep stable storage names/cookies/worker IDs and secrets through rebranding unless explicitly migrated.
- M0 audit must identify any existing code that already implements a planned capability; extend it instead of duplicating it. Use docs/DECISIONS.md or a linked ADR for major changes.
- M1 distinguishes local development, local production runner and remote hosting. A hosted server must not receive personal records without consent. Linux OCR and official downloader availability are hypotheses to test, not assumed functionality. Do not access actual Moodle/SSO, send university email or use unsupported integrations.
- For M2–M4 use synthetic/publicly licensed fixtures, preserve original source coordinates, limit file sizes/time, handle malformed PDFs safely and keep provider egress explicit. Store source revisions so citations do not silently point to different material.
- For M3 evaluation include supported and unsupported questions, distractors, wrong-module and cross-account cases, multilingual queries, citation accuracy, provider outage, timeouts and prompt injection.
- Each milestone has API/schema, UI, tests and docs slices as appropriate. Agree interfaces before parallel implementation; serialize migrations and dependency lock changes. Use feature flags for incomplete risky behavior where justified.

### Next bounded milestones

| ID | Work | Prerequisite | Acceptance gate |
| --- | --- | --- | --- |
| M39 | Preview manual calendar imports before saving | Reuse the current parser and duplicate/conflict rules; keep manual import available offline. | Preview is bounded, shows the proposed additions/updates and unresolved conflicts without trusting unrelated source labels. Reading, opening, canceling or receiving malformed data writes nothing. Any actual save uses explicit confirmation and revalidates the current source; stale state is never retried automatically. Synthetic EN/DE/VI and both date-only/timed cases. No credential, remote URL, or quiet-hours changes. |
| M40 | Find unavailable local course PDFs without changing them | Start with the difference between managed originals, mapped locations and present text evidence; preserve the verified backup/recovery invariants. | A small read-only check distinguishes OK, missing, unreadable and uncertain within a capped scope. Never expose absolute paths or examine outside explicitly selected sources. Retry and cancel are explicit, with no silent cleanup/reindex or writes. Verify same-length wrong bytes, interrupted reads and an intact original with synthetic data before considering a real pilot. |

### M41: protect desktop recovery points

Keep previously saved flat snapshots in place. Retention for new manual backups must not consume daily slots or reset the automatic schedule, including after restart or a manual failure. Manual and daily requests may overlap but each must report its own outcome accurately. Verify with real SQLite in disposable directories and distinct daily/manual contents; legacy and updated packaged recovery must select the actual manual checkpoint instead of inferring it from folder order. Do not touch a personal backup or change headless runner behavior.

## Gates per slice

1. State scope, dependencies, branch, owner, acceptance tests and expected files.
2. Read callers, test conventions and relevant documentation. Implement minimal coherent changes and add regression tests.
3. Run targeted tests, pnpm build, and relevant browser checks. Lead runs pnpm test and PLAYWRIGHT_CHANNEL=chromium pnpm test:e2e at integration boundaries in isolated synthetic storage where feasible.
4. Review diffs for data migration, authorization, privacy, EN/DE/VI, accessibility, resource use and regressions. No secrets, generated private outputs or personal records in commits.
5. Commit locally, update ledger and evidence; push/PR only with explicit user authorization. Reconcile CI before claiming passed. Preserve user edits; no force pushes.

## Phase I historical baseline (2026-12-02)

Planning only; GitHub docs were prepared without running application tests. Existing feature claims are from repository documentation and must be revalidated locally. M0–M9 are pending implementation. Repository name change and actual Linux validation are not assumed complete. Known prior blockers: Cloudflare Free CPU limit; no direct approved university OAuth integration; closed-browser background push unimplemented; Windows physical observations and arbitrary OCR/Q&A accuracy not fully verified.

| Milestone | Status | Next action |
|---|---|---|
| M0 | passed | Audit, baseline, presentation rebrand and synthetic upgrade verified. |
| M1 | passed | Verified Linux local operation and recovery with synthetic records. Retain the local profile given the measured hosting gate. External profiles remain gated. |
| M2 | passed | Original PDF library, search, annotations and contextual text or region questions verified. Multimodal evidence continues in M3. |
| M3 | passed | Local grounding, streaming, hybrid retrieval, visual evidence and opt-in external consent verified on synthetic fixtures. Live model quality, provider usage and costs need separate evidence. |
| M4 | passed | Local paired translation, image-only page recognition and page-mapped PDF export verified with synthetic fixtures. |
| M5 | passed | Exact exercise matches, local hints, worked explanations and feedback verified with synthetic evidence. |
| M6 | passed | Editable cited flashcards and quizzes, Berlin-day scheduling, review history and transparent topic recall verified. |
| M7 | done | Past exams are indexed by exact saved PDF revision with availability, editing and archive; mock exams are server-graded with topic rubrics and gap-based revision planning. |
| M8 | passed | Source-linked concepts, explicit cross-module scope and accessible list verified with synthetic data. |
| M9 | passed | Local release verified on Linux. The hosted matrix covers Ubuntu and Windows; physical Windows and public release checks remain open. |

## Phase II — desktop product and public release (approved 2026-12-06)

M0–M9 are a completed **local MVP scope**, not a public release or proof of real AI quality. The next objective is a published, installable Windows/Linux application, not another developer-only web project. Start M10 after reviewing master `58798e3` and the successful Windows/Ubuntu Checks #65 (https://github.com/peteVo/unilens/actions/runs/47566580725). Preserve the historical ledger below. All M10–M28 are pending at this checkpoint.

### Release train and milestones

| ID | Deliverable | Dependencies | Acceptance gate |
|---|---|---|---|
| M10 | Architecture audit and desktop spike | M9 | Verify current baseline and code paths; compare Electron (preferred) with alternatives using a runnable Windows/Linux packaging spike; measure startup, RSS, disk, IPC/loopback boundaries and PDF rendering; ADR records shell/runtime/data migration choice and measurable budgets; no rewrite without evidence. |
| M11 | Native local backend and storage | M10 | Preserve Hono/core logic using a tested Node runtime and SQLite adapter (or justified equivalent); contract-test D1/SQLite parity, transactions, ownership, schema and concurrency. Managed originals in app data, configurable resource quotas, integrity hashes and crash-safe writes. Migrate legacy Gobbler/UniLens workspace via explicit verified backup/import, preserve IDs/citations/settings/encrypted data, exercise rollback; retain web adapter where practical. |
| M12 | Desktop shell and lifecycle | M10/M11 contracts | Package frontend/backend; single instance, app-data paths, graceful shutdown, background jobs, file dialogs, tray and native notifications; restrict renderer sandbox, IPC and external links; no developer ports exposed, no arbitrary shell/filesystem access. Installed app smoke on Windows and Linux; existing flows pass. |
| M13 | First-run onboarding and diagnostics | M11/M12 | Clean install opens GUI, language/local profile setup, automatic migrations/secrets, optional import and skip-AI path; no manual terminal, env files, account with external service or database setup. GUI diagnostics, backup/restore, source and model status; offline academic core tested. |
| M14 | Integrated AI model manager | M12/M13 | Detect hardware and existing Ollama, offer optional guided/runtime setup, download progress/cancel/resume/removal, integrity/license checks, memory/disk limits and safe local endpoints; no hidden network or model download. GUI cloud BYOK setup with OS-backed secret storage where available and explicit egress consent; deterministic mocks and separately approved real-model tests. CPU-only low-resource fallback; AI can be skipped. |
| M15 | Desktop installers and updater | M12–M14 | CI builds Windows x64 per-user installer and Linux x86_64 AppImage plus suitable native package; test clean install/launch/uninstall, version-to-version update, data preservation, interrupted migration/recovery. Signed/trusted update metadata and artifacts; test tampering; no auto-update from unsigned/untrusted sources. Document Linux package-manager update channels, SmartScreen/signing barriers, release artifacts and checksums. Produce candidate without public publish unless authorized. |
| M16 | Scalable document library | M11/M15 | Configurable local limits, managed filesystem and mapped folders, recursive import/watch with clear scope, deduplication/revisions, background resumable indexing, bounded CPU/RAM, safe cancellation/deletion; benchmark realistic multi-semester corpora, prevent path traversal/symlink escape; exact evidence survives restart. |
| M17 | Persistent advanced retrieval | M16/M14 | Persistent model-versioned embeddings, lexical/vector ranking and reranking, incremental rebuild, multilingual chunking and page/region/notation provenance. Compare against old 16-candidate approach with public/authorized fixture benchmark (recall, citation precision, abstention, latency, disk/RAM); wrong-module/account and injection checks. Real-model evaluation separate from mocks. |
| M18 | AI study studio | M17 | Generate editable, reviewable cited flashcards, quizzes, summaries and glossaries from selected chapters/lectures; no silent saving, dedupe, batch progress/cancel, robust review history, improved spaced repetition and Anki import/export. Evaluate usefulness, groundedness and import round-trip with real authorized examples. |
| M19 | Whole-document translation | M16/M17/M14 | Resumable batch jobs, glossary/translation memory, page mapping, original preservation and layout-aware reconstruction with overflow/uncertainty and paired fallback. Test text, scan, multi-column, tables, formulas and diagrams in EN/DE/VI; actual export fidelity visual review, no claim of perfect reconstruction. |
| M20 | Personal AI tutor | M17/M18 | Persistent module conversations with delete/export, progressive hints, adaptive explanations, visual/handwritten input, exact citations and feedback; no unsupported correctness claims or automatic coursework submission. Benchmark representative real questions and model failures; explicit consent for cloud. |
| M21 | Intelligent exam preparation | M18/M20 | Extract candidate topics/questions from authorized past exams, generate reviewable cited mock exams, support written-answer rubric feedback, revision plans and uncertainty-aware mastery; validate against representative exams, no exam prediction or guaranteed grades. |
| M22 | Automatic concept graph | M17/M18 | Propose source-linked concepts/prerequisites, review/merge/reject suggestions, confidence and editability, explicit cross-module opt-in, scalable accessible graph/table and provenance. Evaluate relationship accuracy and graph performance. |
| M23 | University integration framework | M15; independent after stable contracts | Generic calendar/folder adapters, supported institution configuration, approved Moodle API only with consent, clear stale/partial coverage and revocation. Test with synthetic connectors and documented authorization gate; no SSO bypass, scraped private data or automatic registration/submission. |
| M24 | Optional private cross-device access | M11/M15/M23 contracts | Keep local desktop authoritative; design reviewed opt-in authenticated HTTPS/private network profile for mobile PWA, trusted proxy, per-device revocation, secure secrets, no public exposure by default. Synthetic sync/reconnect/recovery, notification dedupe/quiet hours, actual phone/desktop check with authorization; no mandatory hosted service. |
| M25 | Performance, UX and accessibility | M16–M24 as applicable | Consolidated navigation/onboarding, lazy loading, background work scheduling, keyboard/screen-reader usability, high DPI and narrow layouts, theme/i18n completeness. Benchmark startup, RAM, indexing and large libraries against M10 budgets on ThinkPad and representative Windows; disclose failures and regressions. |
| M26 | Security, privacy and reliability hardening | M11–M25 | Threat model and independent review of IPC, PDF handling, local network, updater trust, secrets, tenant boundaries, AI egress/injection, dependency/license/SBOM, backups and recovery. No release-blocking findings; test tampered packages, corrupt DB, full disk, crashes, cancellation and rollback; independent external review status explicit. |
| M27 | Distribution and release documentation | M15/M25/M26 | Landing/download page, screenshots, quickstart, support/issue templates, privacy policy, license and third-party notices, changelog, package checksums/signing and release workflow. Prepare WinGet/Flathub/AUR or other channels only where supported; store submission, credentials, signing expense and publication require owner approval. |
| M28 | Release acceptance and publication candidate | M23–M27 and all required earlier gates | Test actual installer on clean Windows 11 and Linux Ubuntu/Fedora/Arch environments (VM/physical evidence labeled); first-run without developer tools, offline use, GUI AI setup, upgrades/uninstall/restore, real coursework and beta feedback; no unresolved release blockers. Produce reproducible candidate, exact artifact hashes, release checklist and approval request. Public tag/release/store submission only on explicit owner authorization. |

### Release checkpoints

- **Phase A / Desktop Alpha (M10–M15), proposed v0.2.0:** installable on clean Windows and Linux, full academic core with AI optional, automatic migration and backup, verified installer/update paths. Do not delay a useful alpha for advanced learning features. Unsigned local test builds may exist but are not a trusted public update channel.
- **Phase B / Public Beta (M16–M22), proposed v0.5.0:** scalable library, evaluated AI retrieval and generation, batch translation, tutor, exams and graph. Real AI quality and UX evidence required; beta publication requires owner approval.
- **Phase C / Stable (M23–M28), proposed v1.0.0:** reviewed optional connectivity, usability/security, packaging/docs and clean-system acceptance. Public release approval remains separate; version numbers are targets, not dates.

### Product and engineering constraints

- Ordinary users install and launch without Node.js, pnpm, Python, Wrangler, Docker, Git, manual ports or env files. Developer dependencies remain allowed in source/CI. Do not bundle unnecessary services; do not make AI or internet mandatory for core features.
- Electron is the preferred initial hypothesis, not a predetermined architecture. Verify packaged native runtime dependencies on Windows and Linux. Preserve React/TypeScript, Hono, PDF.js and the existing PWA/MCP where reasonable. Use an ADR before moving D1 to native SQLite; exercise transactional parity and legacy migration on copies only. Never automatically delete legacy state or alter stable identities without compatibility tests.
- Primary release targets: Windows x64 installer and Linux x86_64 AppImage plus DEB initially, RPM/Flatpak/AUR/WinGet evaluated in M15/M27. Document supported distro/architecture matrix and prerequisite limitations (e.g. AppImage/FUSE). Package updates via native manager where appropriate; do not promise one updater for every format.
- Local-first, free core, no advertising or external-account requirement; cloud/remote inference optional, explicit per-use data consent, no paid resources, telemetry opt-in only, no credentials or private academic data in logs, test artifacts or crash uploads. Preserve EN/DE/VI, keyboard access, provenance and account isolation.
- Model downloads require visible size/license, consent and verified integrity from approved sources; no large downloads or real paid inference by autonomous agents without approval. Use synthetic/publicly licensed fixtures, optionally authorized real data isolated from Git/CI.
- CI builds on native Windows and Linux; test installed binaries, not only web dev server. Separate packaging/build checks, installed-app smoke, actual clean VM/hardware checks, migration/rollback and real-model benchmark. Record exact OS/runtime, commands, results, candidate hashes and missing evidence. CI is not proof of physical device behavior.
- Follow the active coding environment's verified model/delegation policy in [docs/ORCHESTRATOR.md](docs/ORCHESTRATOR.md). Limit concurrency and serialize builds on the ThinkPad; continue safe independent tasks when external approval is blocking. The product roadmap does not prescribe coding models.

### Phase II live status

| Phase | Status | Next |
|---|---|---|
| A — M10–M15 | verification_pending | Linux desktop implementation and package payloads exercised locally. Windows installation, signed updates, clean-system acceptance and real optional AI onboarding remain open. |
| B — M16–M22 | verification_pending | M16–M22 core implementation complete and synthetic-verified on Linux. Real-AI quality benchmarks, visual export fidelity and Alpha platform checks continue to gate Beta acceptance. |
| C — M23–M28 | verification_pending | M23–M27 local implementation, performance/security hardening, fault-injection & release docs verified on Linux synthetic fixtures; M28 clean-OS/hardware/signing/real-AI/external-audit/publication gates remain open. |

Update individual status and evidence in the durable ledger and HANDOFF.md as work is integrated. Preserve all M0–M9 status/history. Blocked is not passed; distinguish implementation_complete, verification_pending, blocked and passed, and never close a release gate just because the user cannot provide hardware/credentials immediately. Keep next safe runnable task explicit.

## Phase III — end-user readiness and stabilization

Approved 2026-12-07. This is the active work order, not a feature-expansion phase. Preserve M0–M28 definitions, history, tests and data; reopen unmet acceptance obligations rather than marking them passed. Baseline implementation `fcac9e556a32d28a47daa07a3ef48f456a3f44f4`. Both jobs in [Checks #85](https://github.com/peteVo/unilens/actions/runs/47813643386) failed. Previous report of no safe local work is superseded. Do not repeat completed implementation unless necessary to fix a defect or prove functionality. Maintain a small severity-ranked defect ledger in [docs/DEFECTS.md](docs/DEFECTS.md); every newly found reproducible in-scope defect enters the fix/retest loop.

| ID | Work | Dependencies | Acceptance gate |
|---|---|---|---|
| M29 | Regression recovery and full user workflow E2E | Current implementation | Reproduce Windows desktop-storage timeouts at lines 66, 97, 408; investigate backup/DB/fixture timing with evidence, use bounded targeted test timeouts only if justified; no weakened assertions. Reproduce six Ubuntu browser failures in assistant.spec.ts, exams.spec.ts and study.spec.ts from traces/logs; repair actual UI/API regressions or legitimately outdated selectors without masking defects. Add end-to-end coverage of every M16–M27 exposed workflow using realistic synthetic fixtures and mocked providers: folder import/index/search/citation, Study Studio generation and explicit save, Anki TSV roundtrip, translation batches/glossary/cancel/resume/export, tutor/history/consent, exam prep, concept suggestions, settings/backup/restore. Exercise empty/loading/error/offline states, navigation, persistence, EN/DE/VI and keyboard/narrow layouts. Green complete Windows/Linux CI (including isolated auth), native SQLite parity, native desktop tests, production build; collect actual results, fix discovered regressions and repeat. |
| M30 | Current downloadable desktop candidates | M29 stable relevant slices; may prepare build workflow in parallel | Build same-commit Linux AppImage/DEB and native Windows NSIS/portable packages, no developer prerequisites; ensure packaging workflow actually builds both Windows forms, verifies package payloads/installed binaries, and uploads installers, candidate manifest, checksums and test evidence as clearly labeled workflow artifacts. Record exact commit/version/platform/hash and artifact links only when they exist. Test fresh launch, offline core, restart, backup and import using isolated profiles on actual packaged binaries, Linux supported file manager/package installer, Windows native CI install/uninstall. Clean VM/physical evidence separate. Prepare RPM or other Linux packaging only if required for a supported distro; no unnecessary distribution expansion. Do not reuse stale M15 binaries as evidence for current code. No public release without authorization. |
| M31 | Zero-command installation and graphical AI onboarding | M30 packaging contracts | Ordinary student can download, launch/install, choose language, create local profile or restore backup, and import coursework without terminal/developer tools. Fix first-run/restart/picker/keyring/tray failures; desktop diagnostics explain prerequisites and remedies graphically. Optional AI wizard detects supported Ollama, guides verified runtime installation or launches official GUI installer with explicit consent, starts/reconnects safely, recommends compatible models by hardware, shows license/disk/memory/network requirements, progress/cancel/retry/removal, verifies integrity and cloud-disabled local endpoint, tests a real answer when runtime available. Do not require shell commands or secretly download/enable paid APIs; skip AI always works. Document any platform limitation honestly. |
| M32 | Finish user-visible university and private device integration | M29 relevant API/UI contracts | Connector flows must actually import/map authorized read-only courses/events/assignments into owned workspace records with provenance, idempotent sync, deduplication, partial/stale state, revocation and safe failure, not merely count upstream records. Test synthetic Moodle/ICS services, SSRF including DNS/redirect risks and scope/tenant boundaries; no live university access. Provide accessible GUI create/test/sync/revoke. Private cross-device: implement complete opt-in authenticated private HTTPS transport compatible with restricted desktop gateway, pairing UI and phone-compatible PWA client, bounded cursor/pagination without dropped changes, token expiry/revocation, reconnect/notification dedupe and recovery; test synthetic clients and trusted proxy boundaries, do not expose internal desktop key or bypass loopback/IPC controls. Keep optional network features disabled by default; clearly label unavailable functionality. Physical phone/live-service gates remain separate. |
| M33 | Trusted updates, storage and recovery | M30 packaging and M29 data regression | Implement actual secure update check and supported user-friendly install/update path, signed metadata and artifact trust with pinned key, version/channel/platform binding, rejection of tampering/replay/downgrades, explicit consent and safe interruption; verify end-to-end using test keys and local synthetic release server, no unsigned auto-install or production secrets. Respect OS package-manager update channels. Rehearse current/legacy migrations, managed-file integrity, full disk, crash, concurrent operation, upgrade, uninstall preserving data and verified backup/rollback with synthetic profiles. Production signing/release keys and public channel remain separately gated. |
| M34 | Usability, real-AI evaluation and security | M29–M33 relevant contracts; independent slices allowed | Use actual browser/desktop visual walkthroughs with screenshots (synthetic only), fix broken navigation, confusing controls, layout/focus/contrast, localization, loading/errors and responsiveness. Measure repeated cold startup, actual app memory, realistic corpus indexing and interactive latency against documented budgets. Build executable public/licensed fixture evaluation harness for retrieval/citation/abstention, study generation, translation layout/formulas, tutor, exam rubrics and graph accuracy with quality metrics and reproducible reports. Run real local inference if installed and permitted; never claim deterministic mocks prove model quality. Verify dependency audit and license notices, generate reproducible SBOM, review IPC/auth/SSRF/crypto/updater/AI egress/backup boundaries with independent authorized reviewer, fix findings and add tests. Keep external audit and unavailable hardware evidence separate. |
| M35 | Functional acceptance and user-facing release preparation | M29–M34 and applicable earlier gates | Full green regression + fresh packaged user journey on Windows/Linux with no developer setup: install/launch, profile, import, search/reader, study, optional AI, backup/restore, restart/update. No known unresolved in-scope reproducible bugs; resolve release-blocking defects, keep any truly external/unreproducible findings explicit. README and QUICKSTART accurately reflect current supported binaries, graphical steps, current screenshots, availability, privacy and limitations; real artifact links only, developer commands in DEVELOPMENT.md. Prepare landing/download page locally if useful, release notes, artifact hashes, SBOM, support and exact remaining owner acceptance checklist. Distinguish functional private candidate from public stable release; no invented license, paid signing or publication without explicit owner approval. |

### Execution and stop rules

- M29 is immediate priority. Fix actual regressions, add tests before declaring repaired, rerun affected checks and integration gates. No blanket timeout changes, skipping flaky tests to make green, changing assertions to accept broken behavior, or papering over a missing workflow.
- Continue independent safe work while external hardware, production keys, publication or live services are blocked. A missing owner approval does not prevent local synthetic integration, builds, review or documentation. Owner authorizes normal pushes of locally checked/reviewed Phase III commits and included/free GitHub Actions and desktop candidate runs per AGENTS.md. Inspect exact-commit remote results/logs, fix failures, and rerun. If blocked by permissions/quota, report exact blocker and continue; do not claim checks passed.
- Maintain defect IDs, severity, reproduction, observed vs expected, root cause, fix commit and regression evidence. Prioritize security/data loss/crash/install blockers, then broken core workflows, then usability. Fix newly discovered in-scope defects, not speculative endless refactors. No promise of absolutely bug-free software.
- Each slice includes actual UI behavior where relevant, tests, independent review for high-risk changes, local commit, authorized push, remote CI inspection, HANDOFF and ledger update. Update README/QUICKSTART when user-visible availability or instructions change; do not wait until M35 to correct false claims.
- Distinguish `implementation_complete`, `verification_pending`, `blocked`, and `passed`; distinguish local web, synthetic, CI, packaged, installed VM, physical and real-model evidence. Do not treat API-only or mocked UI tests as full real-world acceptance. No broad new features.
- Stop only when all achievable functional gates and known reproducible defects are resolved, or a specific genuine blocker prevents further safe work. Preserve remaining owner/external acceptance requirements. No force push, unauthorized publication, paid calls, credentials, private data, or relaxed sandbox/security.

## Durable session ledger (append/update every checkpoint)

Record date, milestone/slice, status (pending/in_progress/blocked/review/passed), branch/worktree and commit SHA, dependencies, changes, commands with actual exit/result counts, outstanding tests, blockers/authorization needed, next runnable task, and remaining review. Never store personal records, tokens or secrets. On restart read HANDOFF.md and relevant recent entries, then compare the ledger to Git and test evidence; correct stale entries rather than treating the ledger as ground truth. Archive completed phases when large, preserve entries and link their location.

Phase I (M0–M9) historical session entries are preserved in [docs/history/PHASE_I_LEDGER.md](docs/history/PHASE_I_LEDGER.md). The following retains the Phase II evidence and appends Phase III stabilization checkpoints.

### 2026-12-06 · M10 desktop checkpoint recovered

- **Recovery.** The remote and local Phase II baseline was `9480298`, with no open PRs. GLM stopped at local `8c49d50` in `/home/petevo/.cache/unilens-worktrees/desktop`. The Electron sources and dependency edits were uncommitted there. Copied those five source and dependency files into `/tmp/unilens-phase2` on `codex/unilens-phase2`. The generated API bundle is reproducible and ignored. The ZCode checkout and both model policies were preserved.
- **Delegation.** One read-only review requested `gpt-6-luna` with `max`. Runtime metadata exposed agent status only, so the review was stopped promptly before relying on any result. The lead continued sequentially.
- **Implemented.** The Electron renderer uses the real OS-assigned loopback port and an origin-bound private gateway key. The bundled Node SQLite adapter returns `RETURNING` rows, preserves the API shape used by the spike and rolls back migrations and batches. The packaged app automatically creates a separate desktop profile with SQLite and persistent keys. [Desktop architecture and budgets](docs/DESKTOP_ARCHITECTURE.md)
- **Verified on the ThinkPad.** Pinned frozen offline install, strict web build and API bundling passed. `pnpm --filter @unilens/desktop test` passed all three native SQLite and gateway checks. Built an unsigned AppImage (157,120,277 bytes) and DEB (124,922,068 bytes) with publishing disabled. Both extracted payloads passed the real Electron smoke with sandboxing, signup, original PDF rendering and text indexing, and reopening the same synthetic workspace after restart.
- **Verification pending.** Windows execution, clean installed Linux runs and repeated cold-start budgets remain open. M11 can begin on the shared SQLite contract and verified legacy backup import while platform evidence is pending. Preserve the existing web adapter and exercise the native path against the same API fixtures.

### 2026-12-06 · M11 native SQLite and backup import

- **Base.** M10 `7d87e43` is integrated into local `master`. The follow-up `electron-builder --win dir --x64 --publish never --config.win.signAndEditExecutable=false` produced a local PE32+ x86-64 `UniLens.exe` and its bundled resources from Linux. This is cross-build evidence. Windows execution and a native Windows installer remain open.
- **Native contract.** `UNILENS_NATIVE_SQLITE_TEST=1 pnpm exec vitest run tests/api.test.ts` passed all 65 unchanged API assertions against the desktop adapter. The ordinary regression entry point retains its existing database test adapter. Native SQL tests exercise batch rollback, migrations and the loopback transport.
- **Legacy recovery.** The private backend import accepts a completed backup into an unused workspace with bounded input and verifies its recorded schema, original fingerprints and matching secrets. It upgrades a separate copy before committing the new workspace directory. An actual synthetic Wrangler backup at 0019 imported at 0020. Repository tests also preserve the original PDF bytes, exact Study citation, relation ID, language preference and encrypted calendar data. The original backup stays intact and a second import refuses to replace the first.
- **Checks.** `pnpm test` passed 183 with one Windows-only skip. The targeted backup and import run passed three tests, the native runner passed three tests, and `pnpm --filter @unilens/desktop build` passed strict TypeScript and bundling. A rebuilt Linux package passed the real Electron smoke with the new workspace layout.
- **Next.** M11 remains in progress for configurable managed-storage quotas and final native parity acceptance. The stable native API and storage contract allow work on M12 session shutdown, verified background backups and bounded desktop integration. M13 connects the explicit backup-import service to the graphical first-run flow.

### 2026-12-06 · M11 native storage limits

- **Base.** Native API and recovery changes were integrated as `f4e48fc`. The desktop backend now enforces a configurable SQLite page ceiling with a 2 GiB desktop default. Import applies the same cap during migration. The existing per-PDF and per-account limits remain in the shared schema. EN/DE/VI report a full workspace without exposing storage internals. The quota fixture forced a full result, then verified atomic rollback and successful writes with the remaining capacity.
- **Checks.** Four desktop native tests passed. `UNILENS_NATIVE_SQLITE_TEST=1 pnpm exec vitest run tests/api.test.ts tests/desktop-storage.test.ts tests/language.test.ts` passed 69. Strict web and backend build passed. The storage and import backend is implemented. Windows execution and GUI import/storage settings remain open. Next implement M12 desktop lifecycle and verified backups using the native contract.

### 2026-12-06 · M12 lifecycle and verified background backups

- **Base.** M11 workspace limits integrated in `7d0deee`. The shell now restores an existing window on second launch, offers an EN/DE/VI tray menu where available, drains loopback requests and waits for active backups before SQLite shutdown. The local status panel displays desktop backups and manual source-check coverage. The sandboxed preload identifies the desktop so foreground notifications can use the native path while web PWA behavior remains active.
- **Linux checks.** Five native tests and two locale tests passed. Strict build, unsigned `electron-builder --linux dir`, and the packaged smoke passed. The smoke checked the preload boundary, notification permission from the local main frame, no desktop service worker registration, reopen and a verified background backup after restart. The backup retry test used a simulated clock. Physical Windows, tray behavior across systems, actual OS notification delivery and a real 24-hour rotation remain unverified.
- **Web regression.** Chromium passed all eight scenarios for local monitoring, reminders and the production service worker on isolated synthetic Wrangler storage.
- **Next.** M13 connects the verified local account and legacy backup import to first-run UI and links the GUI to local diagnostics, backup and storage controls. Preserve the desktop sandbox and explicit import consent.

### 2026-12-06 · M13 graphical local setup and recovery

- **Base.** M12 lifecycle was integrated as `b9319e9`. M13 adds EN/DE/VI first-run language and local account setup with AI optional, desktop diagnostics, GUI storage limits and verified backups. The first-run folder picker selects a full backup in the main process. The gateway pauses and drains writes during import, leaves the previous profile and source backup in place, and opens the restored workspace on restart. The renderer has explicit methods and receives status only.
- **Linux checks.** Five native tests, four focused locale and storage tests, strict build and the packaged Electron smoke passed. The smoke used fresh profiles, changed the UI to German and back, created an account without AI, indexed a synthetic PDF, changed the quota, backed up from Settings, then imported the backup through a stubbed native picker. After a controlled quit and launch it signed in and read the original PDF from the restored workspace. Windows, actual OS picker interaction and the Restart button on a clean installed binary remain verification work.
- **Web regression.** All eight Chromium scenarios for multilingual workflows, recovery and responsive workspace behavior passed in the isolated web profile.
- **Next.** M14 detects a verified local Ollama instance and offers bounded, explicitly selected local models. The desktop continues to start and work offline with AI disabled.

### 2026-12-06 · M14 verified installed model selection

- **Base.** M13 graphical setup was integrated as `1899b2c`. The localized desktop model manager checks an installed Ollama daemon over fixed loopback, requires cloud-disabled status, and verifies the reviewed full manifest digests and sizes. It exposes Qwen2.5 1.5B and Qwen3 4B Instruct with their sizes, license and memory floors. Explicit selection enables the existing Hono Assistant, and the workspace starts with AI off by default.
- **Evidence.** Four focused model and locale tests passed. Strict build and the packaged Linux smoke passed. The smoke used mocked Ollama in the packaged process to check selection, Assistant readiness and disable, with no model weights downloaded or inference run. Only the two public registry manifests were read for digest and size evidence.
- **Next.** Implement the approved download lifecycle, protected optional cloud credentials and guided runtime setup. Real model and Linux/Windows runtime onboarding remain open. Continue independent local packaging reliability work without releasing any artifacts publicly.

### 2026-12-06 · M14 verified model transfers

- **Base.** Installed-model selection integrated as `00e64b3`. The GUI can request a supported model download with the size and license shown, display bounded progress, cancel and retry, verify the local artifact, and remove an inactive model with confirmation. Checks cover free space on the workspace volume, the pinned registry manifest and known progress layers. Ollama manages its own model volume and partial data.
- **Checks.** Six focused model and locale tests and the strict build passed. The packaged Linux smoke exercised the model download and Assistant readiness against mocked registry and daemon responses. The tests rejected a changed manifest before sending a pull and verified cancellation, retry and removal with deterministic responses. An actual runtime download and real inference remain open. Next add OS-protected optional OpenAI credentials and finish local installer candidates.

### 2026-12-06 · M14 protected optional cloud credentials

- **Base.** Model transfers integrated as `261b0a9`. Desktop Settings can save or clear a course-answer OpenAI credential. Electron main process storage uses Windows DPAPI or a recognized Linux keyring. Linux plaintext fallback is rejected. The renderer receives only status or success, and backups carry workspace secrets separately. The existing per-question excerpt consent and API budget path still applies.
- **Checks.** Six native tests passed, including mocked keyring refusal, encrypted persistence and removal. Two locale tests and all three existing targeted course-answer consent tests passed. Strict build and packaged Linux smoke passed, with the cloud feature disabled in the fresh profile. Real keyring storage and provider calls were skipped. Next wire graphical startup for an existing local Ollama installation, then prepare the unsigned M15 local candidates.

### 2026-12-06 · M14 guided local runtime startup

- **Base.** Desktop cloud key controls integrated as `85a14e2`. The app can start Ollama from fixed supported installation paths after a user action, with profile-local model files, a cloud-disabled configuration and bounded concurrency. It waits for the daemon privacy check before reporting readiness. Existing services remain under their original ownership. Setup links open only the fixed official download page.
- **Checks.** Seven native tests passed, including the mocked launch and owned-child shutdown. Two locale tests, strict build and packaged Linux smoke passed. The ThinkPad smoke used mocked Ollama and registry traffic. Clean hardware runtime installation, real model inference and production key storage remain open. Next build and verify local M15 installer candidates while the physical and signing gates remain pending.

### 2026-12-06 · M15 local desktop candidates

- **Base.** M14 guided runtime startup was integrated as `fb620e2`. M15 configures the Windows per-user NSIS installer and independent portable target, introduces a manually dispatched native package workflow, and provides a candidate manifest, checksums and a signed-metadata verification fixture. The app has no automatic update channel.
- **Linux evidence.** The AppImage and DEB built with publication disabled. Both extracted x86-64 payloads passed the sandboxed Electron smoke on the ThinkPad using isolated profiles. The tests covered graphical signup, the original PDF and text index, storage settings, backup and restore, and a fixture-backed model download. A separate smoke opened a profile created by `7d87e43` in the latest payload and kept the session and original PDF. Both checkpoint builds use version `0.2.0`; signed version-to-version installer behavior remains open.
- **Windows evidence.** Linux cross-build produced the portable self-extracting EXE containing the x64 Electron app. Building the NSIS setup stopped when the uninstaller step required Wine. The incomplete setup file was excluded. Windows executable launch, native install/uninstall and the manually dispatched hosted workflow remain unverified.
- **Checks.** `pnpm test` passed 188 tests with one Windows-only skip. The Ed25519 fixture accepted the authentic manifest and rejected a bad signature, changed payload, wrong target and downgrade. Strict desktop build and packaging passed for the Linux and Windows portable targets. Production keys, operating-system signing, trusted delivery, and installed tests on clean Windows and Linux remain open.
- **Local artifacts.** Build checkpoint `699fa3c704c38dbcc22486f8d9c5df98796cb0c8`. The three complete packages and `desktop-candidate.json` are in the ignored `apps/desktop/release/phase2-alpha-699fa3c/` on the ThinkPad. `sha256sum -c SHA256SUMS` passed for each package. AppImage payload startup was 800 ms and first PDF indexing was 370 ms. DEB payload startup was 718 ms and first PDF indexing was 392 ms. These are single samples with Playwright control overhead.
- **Next.** M16 starts with bounded mapped-folder discovery and safe reads for indexing and exact-original access. Preserve the existing mapped source identifiers and existing uploaded PDF format. Keep M15 and release acceptance open for the outstanding platform and signing evidence.

### 2026-12-06 · M16 bounded mapped-folder reads

- **Base.** M15 runtime evidence and checksums were integrated as `d8f96a4`. The local runner now bounds discovery before allocating a directory listing, preserves the existing 3,000-entry and 20-level scope, and uses the same canonical path and opened-file identity checks as the exact-original reader. A read holds up to one 50 MB file buffer. The original source and document IDs are unchanged.
- **Checks.** All four focused mapped-folder and exact-original tests passed, including identifiers across ordinary renames, nested names, a file replaced during extraction, stale fingerprints, and existing ownership and link boundaries. Strict TypeScript and the production web build passed. Verification used the ThinkPad with synthetic local files.
- **Next.** Reduce repeat work for unchanged PDFs and add cooperative stop support for local indexing. Then use the mapped-file contract for desktop folder selection and design managed files with verified backup and rollback. Clean-system platform and realistic library benchmarks remain open.

### 2026-12-06 · M16 cooperative local indexing stop

- **Base.** Mapped reads were integrated as `79a3ff5`. Local runner shutdown now cancels the active folder pass, pending database HTTP requests, the PDF subprocess and fixture-tested OCR HTTP traffic. A stopped parse does not publish an unavailable-file record. Completed page batches stay resumable and cache writes use per-call temporary files.
- **Checks.** The focused mapped library, PDF/OCR, local configuration and loopback suite passed 11 tests with one Windows-only skip. Strict TypeScript and the production build passed. Active OCR cancellation was exercised with a mocked local daemon and an actual Linux PDF render.
- **Next.** Add GUI folder import that reuses the established PDF upload contract and bounded indexing. Keep mapped monitoring and managed-files migration as separate work. Full Windows process-stop behavior, realistic corpus scaling and desktop installer acceptance remain open.

### 2026-12-06 · M16 graphical folder import

- **Base.** Cooperative local indexing stop integrated as `8a7e1ec`. The Library can now copy PDFs from an explicitly selected folder and its subfolders in EN/DE/VI. It stages the selection for confirmation, enforces batch limits, copies one PDF at a time and uses the existing module-scoped resumable upload and fingerprint checks. It can stop after a completed file and retry the remaining queue. Web browsers without directory file inputs retain individual imports.
- **Checks.** Both locale tests passed. The focused real Chromium run passed the nested folder, mixed file selection, no writes before confirmation, stop, retry and deduplication scenario and the existing PDF translation scenario. Playwright startup ran strict TypeScript and the production build against synthetic Wrangler storage. Installed desktop folder-picker evidence remains open.
- **Next.** Add bounded text indexing of pending PDF revisions at module level so folder imports become searchable without manually opening every PDF. Preserve partial coverage, resumability and exact citation navigation. Then exercise the GUI in a packaged Linux build and continue managed-storage and indexing-scale work.

### 2026-12-06 · M16 module indexing in packaged Linux

- **Base.** Graphical folder import was integrated as `8fcc8ba`. The Library processes the latest unindexed PDFs sequentially in the selected module while the view stays open. It verifies the original bytes and page count before writing bounded text through the existing library API. Finished indexes persist, and another run skips them. Stopping cancels the active item and leaves any completed indexes available. The app labels partial coverage and failures.
- **Desktop regression.** The first full package rerun reached folder import and indexing, then exposed a model-transfer inventory race. Settings now refreshes inventory before publishing completion from its poll. The second packaged smoke with a deliberately delayed synthetic transfer passed. The smoke also exercised nested folder selection and text indexing, backup/restore, sandboxing and the offline signup flow.
- **Checks.** Both locale tests, strict desktop build and the focused Linux Chromium run passed. The latter indexed both folder imports without opening them, reloaded, and navigated from search evidence to the exact original page. The unchanged page translation scenario passed alongside it. The packaged test used a Chromium file selection fixture on the ThinkPad. Native Windows and clean-system installation remain unverified.
- **Next.** Avoid repeated byte hashing for known stable mapped PDFs with a bounded in-memory cache and validate its invalidation behavior. Then design and implement the desktop managed-file and backup contract. Real multi-semester benchmarks and release acceptance remain open.

### 2026-12-06 · Multi-provider orchestration handoff (documentation)

- Baseline implementation checkpoint remains `de9b653`; no product implementation or acceptance state changed. The shared agent and orchestration rules now support multiple coding environments without duplicating goals or milestones. Phase I historical entries are preserved in the linked archive, and HANDOFF.md records the M16 next task and pending release gates. Runtime-specific model settings remain subject to local verification.

### 2026-12-06 · M16 bounded mapped-PDF fingerprint cache

- **Base.** Parent commit `6eb898b` on `master` (implementation checkpoint `de9b653`). Added `createMappedPdfCache` (default 2,048-entry LRU, metadata + SHA-256 only, no bytes buffered) and `fingerprintMappedPdf` in `scripts/mapped-pdf.ts`, integrated into `syncMaterialFolder` (`scripts/material-folders.ts`).
- **Safety & invalidation.** Opened-file verification (`O_RDONLY | O_NOFOLLOW | O_NONBLOCK`, `checkMappedDirectory`, `lstat`/`realpath`, `sameFile` across `dev`/`ino`/`size`/`mtimeNs`/`ctimeNs`/`mode`, `ino !== 0n` guard, 50 ms real-time + `settledBefore` settling check on `mtime` and `ctime`) runs before any cache hit. `readMappedPdf` and `scripts/mapped-original.ts` always read and hash fresh bytes from disk; parsing and exact-original serving remain unchanged. Deletions, symlink swaps, mode changes, oversize/empty files, same-size overwrites (even with restored `mtime`), atomic replacements, aborts and complete-pass pruning invalidate stale entries.
- **Checks.** On ThinkPad Linux: `vitest run tests/material-folders.test.ts tests/mapped-original.test.ts tests/pdf-reader.test.ts` passed 10 tests with 1 Windows-only skip; `tsc --noEmit` and `vite build` passed. Synthetic 24 × 2 MiB (48 MiB) corpus benchmark measured 178.0 ms cold streaming hash vs 13.1 ms warm cached verification (13.5× speedup, 24/24 hits). Independent read-only review via `unilens-reviewer` (Flash) surfaced test-coverage and `prunePrefix` absolute-path guard improvements, all fixed and re-verified. Windows NTFS/case/inode execution remains unverified on Linux.
- **Next.** Design and implement desktop managed file storage with a reviewed backup, import and rollback contract shared with M11 storage acceptance, plus configurable desktop document/account limits and multi-semester corpus benchmarks.

### 2026-12-06 · M11/M16 desktop managed file storage and backup contract

- **Base.** Parent commit `5ca39f4` on `master`. Added `LibraryFileStore` in `packages/core/library.ts` and `createManagedFileStore` in `apps/desktop/managed-files.ts`, wired as optional `LIBRARY_FILES` in `apps/api/library.ts`, `apps/api/index.ts` and the Electron desktop backend (`apps/desktop/main.mjs`, `backend.ts`, `background.mjs`, `desktop-controls.mjs`). Web/D1 runtimes keep `library_parts` unchanged when `LIBRARY_FILES` is absent, and desktop workspaces read legacy SQLite `library_parts` without forced migration.
- **Integrity, quotas & recovery.** Verified PDFs commit atomically (`O_EXCL | O_NOFOLLOW`, `0o600`, file + shard directory `fsync`, rename) to `<workspace>/files/<2-hex>/<sha256>.pdf` and clear temporary SQLite `library_parts` rows in one batch. Reference-counted pruning checks both `ready` and `uploading` revisions across all users/courses before deleting deduplicated files (closing `finish` vs `DELETE` races and course/upload cancellation leaks). Shared workspace storage limits account for SQLite DB + `-wal`/`-shm` + managed files and dynamically tighten SQLite `max_page_count`. `scripts/backup.ts` streams and verifies referenced managed files into `<backup>/files/` with `manifest.managed_files`, rejecting missing, tampered, symlinked or unexpected files; `apps/desktop/legacy-storage.ts` imports both legacy and managed-file backups atomically against the combined pre- and post-migration limit while keeping the source backup intact for rollback.
- **Checks.** On ThinkPad Linux: `vitest run tests/desktop-storage.test.ts tests/backup.test.ts` passed 5/5; `UNILENS_NATIVE_SQLITE_TEST=1 vitest run tests/api.test.ts` passed 65/65; `node --test apps/desktop/native.test.mjs` passed 7/7; `tsc --noEmit`, `vite build` and `esbuild apps/desktop/backend.ts` passed. Independent static review by `unilens-reviewer` (Flash) identified shared-quota/WAL enforcement, `finish` vs `DELETE` race, shard `fsync`, `readRange` `ENOENT`, post-migration import budget and symlink/manifest checks — all fixed and re-verified. Packaged Electron smoke and Windows execution remain pending.
- **Next.** Implement configurable desktop library limits (relaxing desktop per-PDF/account ceilings safely while preserving web/D1 bounds) and run realistic multi-semester corpus indexing/search benchmarks, then begin M17 persistent retrieval on the stable M16/M14 contracts.

### 2026-12-06 · M16 configurable workspace limits and multi-semester scale benchmark

- **Base.** Parent commit `53ee3c3` on `master`. Added additive migration `migrations/0021_configurable_library_limits.sql` introducing `workspace_limits` (singleton row preserving default web/D1 bounds: 100 MB, 500 revisions, 5 MB indexed text, 10 pending uploads) and updating `library_revision_capacity`, `library_revision_text_capacity` and `library_revision_text_update_capacity` triggers to read from `workspace_limits`. Desktop startup and `desktop:storage-limit` sync `workspace_limits` to the user's 1–8 GiB quota (1–8 GiB library storage, 2,000–10,000 revisions, 64–512 MiB search text) with serialized preference updates and rollback on failure. Added `workspace_limits` to `scripts/backup.ts` `additiveTables`.
- **Checks & benchmark.** On ThinkPad Linux: full `vitest run` passed 192 tests with 1 Windows-only skip (28/28 files, including 540-revision / 324 MB / >7 MiB text multi-semester restart test); `node --test apps/desktop/native.test.mjs` passed 8/8 (including `desktop:storage-limit` concurrency and rollback); `tsc --noEmit`, `vite build` and `esbuild apps/desktop/backend.ts` passed. Synthetic multi-semester benchmark (6 modules, 300 PDFs, 6,000 indexed pages, 450 MB declared PDFs, 20.01 MiB indexed text) measured 846.4 ms seed, 36.0 ms catalog load, 19.3 ms full-text search (exact hit on page 15, `partial: false`), and 159.8 MiB Node RSS. Independent static review by `unilens-reviewer` (Flash) caught concurrent preference clobbering in `desktop:storage-limit` and missing >500-revision and control tests — all fixed and re-verified. Packaged Electron and Windows checks remain open.
- **Next.** Begin M17 persistent model-versioned retrieval (chunking, SQLite embedding store, incremental invalidation, hybrid lexical+vector ranking and comparative benchmark against the 16-candidate baseline).

### 2026-12-06 · M17 persistent model-versioned hybrid retrieval

- **Base.** Parent commit `8823a9c` on `master`. Added additive migration `migrations/0022_persistent_embeddings.sql` (`retrieval_embeddings` storing compact float32 BLOB vectors scoped by `(user_id, course_id, source_kind, source_id, model, chunk_index)` with `ON DELETE CASCADE` from `courses`), multilingual/notation-aware chunking and BM25 + vector RRF reranking (`packages/core/retrieval.ts`), and SQLite-backed incremental embedding store (`apps/api/persistent-retrieval.ts`) wired into `/api/assistant/ask` (`apps/api/index.ts`) and `scripts/backup.ts` (`additiveTables`).
- **Behavior & safety.** Chunks stay page-bound with verbatim substrings for exact citation verification, fold EN/DE/VI accents (`normalizeSearch` including `ß`/`đ`), preserve mathematical/Greek notation tokens, and backfill up to `limit` after applying per-page diversity. Persisted vectors reuse matching `(source_id, chunk_index, chunk_hash, model)` entries, rebuild incrementally on edits/deletions/model-version switches/same-model dimension changes, reject non-finite vectors, honor `AbortSignal`, and isolate accounts/modules.
- **Checks & comparative benchmark.** On ThinkPad Linux: full `vitest run` passed 195 tests with 1 Windows-only skip (29/29 files); `UNILENS_NATIVE_SQLITE_TEST=1 vitest run tests/api.test.ts tests/persistent-retrieval.test.ts` passed 68/68; `node --test apps/desktop/native.test.mjs` passed 8/8; `tsc --noEmit`, `vite build` and `esbuild apps/desktop/backend.ts` passed. Synthetic 120-document / 384-dim cross-lingual benchmark measured M17 at 10/10 recall@1, 10/10 recall@8, 10/10 exact page precision, 30.9 ms cold index, 45.8 ms across 10 warm queries (4.6 ms/query, 10 embed inputs total, 114.9 MiB RSS) vs 0/10 recall and 170 embed inputs for the old 16-candidate `combineSemanticPassages` baseline; orthogonal unsupported queries abstained (`[]`) and prompt injection remained contained inside untrusted evidence. Independent static review by `unilens-reviewer` (Flash) identified same-model dimension rebuild, per-page backfill, non-finite vector checks, single-pass route retrieval/abort handling, and backup coverage — all fixed and re-verified. Real-model semantic quality evaluation remains separately gated.
- **Next.** Begin M18 AI study studio (reviewable cited study generation, dedupe, and Anki import/export round-trip) on the stable M17 contracts.

### 2026-12-06 · M18 study studio generation, Anki TSV sync and adaptive scheduling

- **Base.** Parent commit `d5133ae` on `master`. Added reviewable cited study generation (`packages/core/study-studio.ts`, `POST /api/study/generate`), Anki Desktop plain-text TSV export/import (`packages/core/study-anki.ts`, `GET /api/study/anki/export`, `POST /api/study/anki/import`), and adaptive 4-grade spaced repetition + leech detection (`packages/core/study-schedule.ts`, `packages/core/study.ts`, `apps/api/study.ts`).
- **Safety & fidelity.** `POST /api/study/generate` never writes to `study_cards` (no silent saving), treats source excerpts as untrusted data, verifies every draft's `excerpt_id` and verbatim `quote` substring against owned module pages, drops ungrounded/hallucinated items, and deduplicates against existing cards and within the batch. Anki export emits `#separator:tab` / `#html:false` / `#tags column:4` with `no-store` and `nosniff`, excludes archived cards, strips UTF-8 BOM and rejects malformed quotes on import, previews changes via `dry_run: true` respecting `studyCardLimit`, and deduplicates across both flashcards and quizzes so re-import is idempotent. Adaptive `again`/`hard`/`good`/`easy` scheduling stays strictly within `0017_study.sql` bounds (`box` 0–5, `interval_days` in `{1,3,7,14,30}`), checks grade/outcome consistency for idempotent retries, and scopes lapse counts to recent reviews since `content_version`.
- **Checks.** On ThinkPad Linux: full `vitest run` passed 198 tests with 1 Windows-only skip (30/30 files, including 3 new `tests/study-studio.test.ts` suites); `node --test apps/desktop/native.test.mjs` passed 8/8; `tsc --noEmit`, `vite build` and `esbuild apps/desktop/backend.ts` passed. Independent static review by `unilens-reviewer` (Flash) caught `grade`/`outcome` retry mismatch, unguarded provider errors, all-time lapse counting, quiz Anki dedupe, `dry_run` limit accounting and BOM/quote edge cases — all fixed and re-verified. Study Studio UI controls and real-model usefulness evaluation remain next.
- **Next.** Wire localized EN/DE/VI Study Studio UI controls in `apps/web/src/Study.tsx`, then continue M19–M22 on stable contracts.

### 2026-12-06 · M18 localized Study Studio UI

- **Base.** Parent commit `8358fa1` on `master`. Added `apps/web/src/StudyStudio.tsx` mounted in `apps/web/src/Study.tsx`, updated `apps/web/src/StudyReview.tsx` with 4-grade flashcard review controls (`Review again`, `Hard`, `Remembered`, `Easy`) and leech notices in review history, and added complete EN/DE/VI strings in `apps/web/src/locales.json` validated by `tests/language.test.ts`.
- **Checks.** On ThinkPad Linux: `vitest run tests/language.test.ts tests/study-studio.test.ts` passed 5/5 (literal translation key check passed for `StudyStudio.tsx`), `tsc --noEmit` and `vite build` passed. Interactive Chromium E2E rendering and real-model usefulness evaluation remain pending.
- **Next.** Begin M19 whole-document resumable translation (batch jobs, glossary/translation memory, page mapping and export fidelity) on the stable M16–M18 contracts.

### 2026-12-06 · M19 whole-document resumable translation, glossary and translation memory

- **Base.** Parent commit `e0ec7eb` on `master`. Added additive migration `migrations/0023_translation_glossary_memory.sql` (`translation_glossary` and `translation_memory` scoped to `(user_id, course_id, source_language, target_language)` with `ON DELETE CASCADE` from `courses` and `updated_at DESC` lookup index), extended `apps/api/page-translator.ts` (table-rule/formula preservation, course glossary injection with untrusted-data framing, exact-unit TM reuse and number-integrity filtering), added `GET /translations/status`, resumable `POST /translations/batch`, and `GET/PUT/DELETE /translations/glossary` in `apps/api/library-translations.ts`, and registered both tables in `scripts/backup.ts` `additiveTables`.
- **Safety & reliability.** Batch translation uses token-fenced per-page leases, skips already-`ready` pages for resumability, skips unavailable scanned pages until OCR is available (then labels `ocr: true, uncertain: true`), returns `409` if all claimable pages are blocked by an active lease or the 500-job limit, returns `503` while releasing the lease on `OllamaCloudStatusError`, leaves zero stuck leases on `AbortSignal` cancellation, bounds TM per course/pair to 2,000 most-recent entries, and invalidates matching TM entries immediately when a glossary term is added, updated or deleted.
- **Checks.** On ThinkPad Linux: full `vitest run` passed 199 tests with 1 Windows-only skip (31/31 files); `UNILENS_NATIVE_SQLITE_TEST=1 vitest run tests/api.test.ts tests/document-translation.test.ts` passed 66/66; `node --test apps/desktop/native.test.mjs` passed 8/8; `tsc --noEmit`, `vite build` and `esbuild apps/desktop/backend.ts` passed. Independent static review by `unilens-reviewer` (Flash) surfaced blocked-claim `409`, TM pruning/indexing, glossary anti-injection framing, glossary-to-TM invalidation and `RETURNING id` upsert — all fixed and re-verified. UI controls, real-model translation quality and visual export fidelity review remain open.
- **Next.** Wire localized EN/DE/VI batch translation and glossary controls in `apps/web/src/LibraryReader.tsx`, then implement M20 (persistent personal AI tutor) on the stable M17–M19 contracts.

### 2026-12-06 · M19 localized whole-document translation & glossary UI

- **Base.** Parent commit `ad6cdee` on `master`. Added `apps/web/src/PdfDocumentTranslation.tsx` mounted inside `apps/web/src/PdfPageTranslation.tsx` with styling in `apps/web/src/styles.css` and EN/DE/VI strings in `apps/web/src/locales.json` validated by `tests/language.test.ts`.
- **Behavior.** Provides a collapsible "Whole document & glossary" panel displaying ready/scanned/failed page progress and translation-memory counts, bounded resumable/cancellable batch translation loops that refresh the active page view on progress, and module-scoped glossary term add/list/delete.
- **Checks.** On ThinkPad Linux: `vitest run tests/language.test.ts tests/document-translation.test.ts` passed 3/3 (literal translation key check passed for `PdfDocumentTranslation.tsx`), `tsc --noEmit` and `vite build` passed. Real-model translation quality and visual export fidelity review remain open.
- **Next.** Implement M20 (persistent personal AI tutor conversations with delete/export, progressive hints, adaptive explanations and exact citations).

### 2026-12-06 · M20 persistent personal AI tutor backend

- **Base.** Parent commit `289b656` on `master`. Added additive migration `migrations/0024_tutor_conversations.sql` (`tutor_conversations` and `tutor_messages` with `ON DELETE CASCADE` from `users`/`courses`/`tutor_conversations`), core schemas and Markdown export formatter (`packages/core/tutor.ts`), and conversation routes mounted under `/api/tutor/conversations` (`apps/api/tutor-conversations.ts`, `apps/api/exercise-tutor.ts`), registered in `scripts/backup.ts` `additiveTables`.
- **Behavior & safety.** Supports module-scoped persistent conversations (50/user, 60 messages/conversation), M17 hybrid retrieval across both indexed PDFs and saved materials, progressive modes (`hint`, `next_hint`, `explain`, `worked`, `feedback`), validated local-only handwritten/diagram PNG input via `isBoundedPng` (never persisted in SQLite, routed to `LOCAL_AI_VISION_MODEL`), exact deduplicated verbatim citation verification rejecting citation ranges/marker-only prose, explicit abstention when evidence is missing, anti-injection framing and explicit no-grading/no-submission boundaries, JSON/Markdown download exports with `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`, and HMAC ticket-bound explicit cloud consent (`external-preview`/`external-turn`) sharing `assistant_external_attempts` daily quotas.
- **Checks.** On ThinkPad Linux: full `vitest run` passed 202 tests with 1 Windows-only skip (32/32 files, including 3 new `tests/tutor-conversations.test.ts` suites); `UNILENS_NATIVE_SQLITE_TEST=1 vitest run tests/api.test.ts tests/tutor-conversations.test.ts` passed 68/68; `node --test apps/desktop/native.test.mjs` passed 8/8; `tsc --noEmit`, `vite build` and `esbuild apps/desktop/backend.ts` passed. Independent static review by `unilens-reviewer` (Flash) surfaced external-provider 503 error mapping, 250-char PDF name citations, restored non-UUID course IDs, grouped/range citation validation, monotonic timestamps, concurrent-delete 404 and ticket expiry re-check — all fixed and re-verified. UI controls and real-model tutor evaluation remain open.
- **Next.** Wire localized EN/DE/VI Tutor Conversations UI in `apps/web/src/Assistant.tsx`, then implement M21 (intelligent exam preparation).

### 2026-12-06 · M20 localized Personal AI Tutor UI

- **Base.** Parent commit `afe78ec` on `master`. Added `apps/web/src/TutorConversations.tsx` mounted in `apps/web/src/Assistant.tsx`, styling in `apps/web/src/styles.css`, and EN/DE/VI entries in `apps/web/src/locales.json` validated by `tests/language.test.ts`.
- **Behavior.** Exposes module-scoped tutor sessions with creation, selection, deletion, Markdown/JSON download export, progressive modes (`hint`, `next_hint`, `explain`, `worked`, `feedback`), optional handwritten PNG upload (local vision model only, validated client-side for PNG & 1.5 MB ceiling), clickable verbatim PDF/material citations, and clear study-guidance-only disclaimer.
- **Checks.** On ThinkPad Linux: `vitest run tests/language.test.ts tests/tutor-conversations.test.ts` passed 5/5 (literal translation key check passed for `TutorConversations.tsx`), `tsc --noEmit` and `vite build` passed. Real-model tutor quality benchmarking remains open.
- **Next.** Implement M21 (intelligent exam preparation: cited past-exam candidate extraction, reviewable mock-exam drafts, written-answer rubric feedback and uncertainty-aware revision planning).

### 2026-12-07 · M21 intelligent exam preparation backend

- **Base.** Parent commit `b31cfdf` on `master`. Added `packages/core/exam-prep.ts` and `apps/api/exam-prep.ts` mounted in `apps/api/mock-exams.ts` (reusing `loadCourseTopicMastery` exported from `apps/api/study-mastery.ts`), with comprehensive synthetic tests in `tests/exam-prep.test.ts`. No schema migration required.
- **Behavior & safety.** Adds offline deterministic + optional verbatim-verified AI extraction (`POST /api/study/exams/:id/extract`), reviewable cited MCQ & written-rubric mock-exam draft generation with zero silent DB writes (`POST /api/study/exams/generate-mock`), M17-grounded written-answer rubric feedback with per-criterion `met`/`partial`/`missing`/`uncertain` status and abstention (`POST /api/study/mock/written-feedback`), and Wilson-interval uncertainty-aware readiness & revision planning (`POST /api/study/exams/readiness`). Every response includes explicit non-prediction and non-official-grading disclaimers.
- **Checks.** On ThinkPad Linux: full `vitest run` passed 206 tests with 1 Windows-only skip (33/33 files, including 4 new `tests/exam-prep.test.ts` suites); `UNILENS_NATIVE_SQLITE_TEST=1 vitest run tests/api.test.ts tests/exam-prep.test.ts` passed 69/69; `node --test apps/desktop/native.test.mjs` passed 8/8; `tsc --noEmit`, `vite build` and `esbuild apps/desktop/backend.ts` passed. Independent static review by `unilens-reviewer` (Flash) surfaced quote-length 720 alignment, unpaginated saved-material `saved_index`, archived past-exam rejection, long-page passage window preservation, safe rubric alignment, Wilson clamping/`earned<=possible`, AI extract `start_page` & 100%-rejection checks and `inPastExam` tie-breaking — all fixed and re-verified. UI controls and real-exam evaluation remain open.
- **Next.** Wire localized EN/DE/VI Exam Prep UI in `apps/web/src/Exams.tsx`, then implement M22 (automatic concept graph).

### 2026-12-07 · M21 localized Exam Prep UI

- **Base.** Parent commit `a70c330` on `master`. Added `apps/web/src/ExamPrep.tsx` mounted in `apps/web/src/Exams.tsx`, styling in `apps/web/src/styles.css`, and EN/DE/VI strings in `apps/web/src/locales.json` validated by `tests/language.test.ts`.
- **Behavior.** Exposes offline and local-AI past-exam candidate extraction with clickable source links, reviewable cited MCQ and written-rubric mock drafts (zero auto-save, one-click save to Study, inline written-answer rubric feedback), and uncertainty-aware mastery & revision planning with explicit non-prediction framing.
- **Checks.** On ThinkPad Linux: `vitest run tests/language.test.ts tests/exam-prep.test.ts` passed 6/6 (literal translation key check passed for `ExamPrep.tsx`), `tsc --noEmit` and `vite build` passed. Real-exam quality validation remains open.
- **Next.** Implement M22 (automatic concept graph: source-linked concept/prerequisite suggestions with review/merge/reject workflow, cross-module opt-in and performance evaluation).

### 2026-12-07 · M22 automatic concept graph suggestions and review UI

- **Base.** Parent commit `92d71c8` on `master`. Extended `packages/core/knowledge-graph.ts` and `apps/api/knowledge-graph.ts` with `POST /api/graph/suggestions`, added `apps/web/src/GraphSuggestions.tsx` mounted in `apps/web/src/Graph.tsx`, styling in `apps/web/src/styles.css`, EN/DE/VI strings in `apps/web/src/locales.json` validated by `tests/language.test.ts`, and synthetic + scale tests in `tests/knowledge-graph-suggestions.test.ts`. No schema migration required.
- **Behavior & safety.** Proposes source-linked concept and prerequisite relations deterministically offline or optionally via local AI strictly grounded in owned active `study_cards` (never silently writing `study_relations`), enforces explicit `include_cross_module` opt-in, matches `(pair, kind)` against existing relations to offer safe `PATCH` merges without `UNIQUE` conflicts, drops malformed/unverified/self-loop AI suggestions individually, and allows editing kind/confidence before explicit Accept, Merge or Reject.
- **Checks.** On ThinkPad Linux: full `vitest run` passed 210 tests with 1 Windows-only skip (34/34 files, including 150-card / 200-relation deterministic benchmark in ~114 ms); `UNILENS_NATIVE_SQLITE_TEST=1 vitest run tests/api.test.ts tests/knowledge-graph-suggestions.test.ts` passed 69/69; `node --test apps/desktop/native.test.mjs` passed 8/8; `tsc --noEmit`, `vite build` and `esbuild apps/desktop/backend.ts` passed. Independent static review by `unilens-reviewer` (Flash) caught `(pair, kind)` merge indexing against `study_relations` `UNIQUE`, per-item AI `.safeParse`, cross-module primary-card partitioning, multiline `normTopic` matching and `minPageByDoc` tracking — all fixed and re-verified. Real-model relationship accuracy evaluation remains open.
- **Next.** Implement M23 (university integration framework: generic calendar/folder adapters, institution config, consent-gated synthetic Moodle API adapter and revocation).

### 2026-12-07 · M23 university integration framework

- **Base.** Parent commit `9f228aa` on `master`. Added additive migration `migrations/0025_university_connectors.sql` (`university_connectors` with `ON DELETE CASCADE` from `users`), institution registry & SSRF/read-only-Moodle validation (`packages/core/connectors.ts`), connector API mounted at `/api/connectors` (`apps/api/connectors.ts`, `apps/api/index.ts`), encrypted connector verification in `scripts/backup.ts`, documentation (`docs/UNIVERSITY_CONNECTORS.md`), and synthetic tests (`tests/connectors.test.ts`, `tests/backup.test.ts`, `apps/desktop/native.test.mjs`).
- **Behavior & safety.** Supports `rwth-aachen`, `generic-ics`, `generic-folder` and `generic-moodle-api` behind explicit `consent: true` and strict HTTPS/port-443/no-userinfo/no-trailing-dot/no-private-IP/no-redirect rules plus read-only Moodle function allowlist (`core_webservice_get_site_info`, `core_enrol_get_users_courses`, `core_calendar_get_calendar_events`, `mod_assign_get_assignments`). Encrypts endpoints/tokens with `FEED_SECRET`, wipes `endpoint_enc` immediately on `/revoke`, blocks live network sync by default (`503` unless `ENABLE_LIVE_CONNECTORS=1`), sanitizes upstream errors to prevent URL/token leakage, blocks read-only MCP Bearer tokens (`403`), and exposes explicit stale/partial coverage summaries.
- **Checks.** On ThinkPad Linux: full `vitest run` passed 212 tests with 1 Windows-only skip (35/35 files); `UNILENS_NATIVE_SQLITE_TEST=1 vitest run tests/api.test.ts tests/connectors.test.ts` passed 67/67; `node --test apps/desktop/native.test.mjs` passed 8/8; `tsc --noEmit`, `vite build` and `esbuild apps/desktop/backend.ts` passed. Independent static review by `unilens-reviewer` (Flash) surfaced `crypt()` argument ordering, `parseCalendar` import, trailing-dot SSRF blocking, sanitized error notes, `FEED_SECRET` length guard, `verifyBackup` encrypted connector check, mid-sync revocation guard and MCP Bearer token `403` coverage — all fixed and re-verified. Live university testing remains explicitly owner-authorization gated.
- **Next.** Implement M24 (optional private cross-device access: authoritative local desktop design, opt-in paired device tokens & revocation, trusted-proxy private-network profile, notification dedupe/quiet hours and synthetic sync/reconnect/recovery tests).

### 2026-12-07 · M24 optional private cross-device access

- **Base.** Parent commit `bd3c7f8` on `master`. Added additive migration `migrations/0026_cross_device_access.sql` (`paired_devices` and `device_sync_acks` with `ON DELETE CASCADE`), private-network profile validator and quiet-hours/dedupe engine (`packages/core/cross-device.ts`), device pairing/revocation & bearer-only read-only sync routes (`apps/api/cross-device.ts`, `apps/api/index.ts`), backup registration (`scripts/backup.ts`), documentation (`docs/CROSS_DEVICE_ACCESS.md`), and tests (`tests/cross-device.test.ts`, `tests/backup.test.ts`, `apps/desktop/native.test.mjs`).
- **Behavior & safety.** Local desktop remains authoritative and cross-device sync is off by default (`503` unless `PRIVATE_SYNC_ENABLED=1`). Rejects `0.0.0.0`, invalid IPv4 octets, non-HTTPS remote origins and non-private CIDRs even when disabled; issues 256-bit `uld_...` tokens shown once (`Cache-Control: no-store`) and stores only SHA-256 hashes; revokes individual devices, all devices, and paired devices on account recovery; supports normalized `?since=` reconnect cursors, Berlin quiet-hours deferral (falling back to `defaultPreferences` 22:00–07:00), and bounded 500-key `device_sync_acks` deduplication (`403` for `read_only` tokens on `/ack`, `403` for MCP Bearer tokens on `/api/devices`).
- **Checks.** On ThinkPad Linux: full `vitest run` passed 214 tests with 1 Windows-only skip (36/36 files); `UNILENS_NATIVE_SQLITE_TEST=1 vitest run tests/api.test.ts tests/cross-device.test.ts` passed 67/67; `node --test apps/desktop/native.test.mjs` passed 8/8; `tsc --noEmit`, `vite build` and `esbuild apps/desktop/backend.ts` passed. Independent static review by `unilens-reviewer` (Flash) caught `?now=` expiry bypass, Bearer `/device-sync/ack` Origin blocking, strict IPv4 octet/disabled-profile validation, sub-second `?since=` normalization, `read_only` `/ack` `403` and default quiet-hours fallback — all fixed and re-verified. Physical phone-to-desktop TLS verification remains explicitly open.
- **Next.** Implement M25 (performance, lazy-loading/code-splitting, accessibility and benchmark against M10 budgets).

### 2026-12-07 · M25 performance, lazy loading, accessibility and benchmark report

- **Base.** Parent commit `a288bd6` on `master`. Converted secondary views (`Library`, `Assistant`, `Study`, `Exams`, `Graph`, `Restore`) in `apps/web/src/main.tsx` to `React.lazy` + accessible `<Suspense>` with localized EN/DE/VI loading status (`apps/web/src/locales.json`), added Rollup `manualChunks` (`vendor-react`, `vendor-zod`, `vendor-ical`, `vendor-icons`, `vendor-pdf`) in `vite.config.ts`, refined `:focus-visible` and narrow-screen (`≤600px`) stacking in `apps/web/src/styles.css`, and published [docs/PERFORMANCE_BENCHMARKS.md](docs/PERFORMANCE_BENCHMARKS.md).
- **Results.** Initial `index-*.js` entry bundle dropped from 836.12 kB (246.40 kB gzip) to 264.28 kB (79.80 kB gzip) (-68.4% raw / -67.6% gzip) with zero Vite >500 kB chunk warnings. Heavy `vendor-pdf` (436.44 kB) and secondary feature chunks now load strictly on demand.
- **Checks.** On ThinkPad Linux: `vitest run tests/language.test.ts` passed 2/2 (all 19 TSX views validated for EN/DE/VI), `tsc --noEmit` and `vite build` passed. Physical Windows 11 benchmarks, 5-run cold-launch medians and assistive-technology audits remain open.
- **Next.** Implement M26 (security, privacy and reliability hardening: threat model, fault-injection regression tests and dependency/license inventory).

### 2026-12-07 · M26 security, privacy and reliability hardening

- **Base.** Parent commit `574f3ff` on `master`. Added [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md), [docs/THIRD_PARTY_NOTICES.md](docs/THIRD_PARTY_NOTICES.md), and [tests/fault-injection.test.ts](tests/fault-injection.test.ts).
- **Coverage & disclosures.** Documents all desktop IPC, PDF/PNG, local/cross-device network, Ed25519 package trust, secret storage, tenant isolation, AI egress/injection and backup/rollback controls, inventories pinned runtime/desktop dependency licenses from `pnpm-lock.yaml`, and exercises corrupt SQLite DBs, tampered managed PDFs, tampered/downgraded Ed25519 release metadata, atomic quota rollbacks, malformed PNGs and AbortSignal cancellation. Explicitly records that an independent third-party external security audit has not yet been performed and remains a pre-v1.0 release gate.
- **Checks.** On ThinkPad Linux: `vitest run tests/fault-injection.test.ts` passed 3/3 and `tsc --noEmit` passed.
- **Next.** Implement M27 (distribution and release documentation: quickstart, privacy policy, changelog, issue templates, release checklist and distribution channel guidance without public publication).

### 2026-12-07 · M27 distribution & release documentation and final local verification

- **Base.** Parent commit `ceae7dc` on `master`. Added [docs/QUICKSTART.md](docs/QUICKSTART.md), [docs/PRIVACY.md](docs/PRIVACY.md), [docs/RELEASE_CHECKLIST.md](docs/RELEASE_CHECKLIST.md), [CHANGELOG.md](CHANGELOG.md), [.github/ISSUE_TEMPLATE/bug_report.md](.github/ISSUE_TEMPLATE/bug_report.md), [.github/ISSUE_TEMPLATE/feature_request.md](.github/ISSUE_TEMPLATE/feature_request.md), and linked them from [README.md](README.md).
- **Final local verification (ThinkPad Linux):** full `vitest run` passed 217 tests with 1 Windows-only skip (37/37 files); `UNILENS_NATIVE_SQLITE_TEST=1 vitest run tests/api.test.ts tests/fault-injection.test.ts` passed 68/68; `node --test apps/desktop/native.test.mjs` passed 8/8; `tsc --noEmit`, `vite build` (zero >500 kB chunk warnings, `index-Ag2_Ozdg.js` 264.28 kB / 79.80 kB gzip) and `esbuild apps/desktop/backend.ts` passed.
- **Next (M28 — Owner-gated).** All achievable local/synthetic M16–M27 milestones are complete on local `master`. M28 release acceptance (root `LICENSE`, clean Windows 11 & Ubuntu/Fedora/Arch installed binaries, native Windows NSIS & Authenticode/Ed25519 signing, real-AI quality evaluations, physical tray/notifications/keyring/phone-desktop checks, independent external security audit, and explicit owner publication authorization) remains open.

### 2026-12-07 · Phase III readiness review and corrective roadmap

- **Baseline.** `fcac9e5` is visible on remote master; earlier unpushed wording was stale. Checks #85 both jobs failed: Windows 213 passed, 3 timed out, 2 skipped; Ubuntu 36 browser scenarios passed and 6 failed, isolated auth stage not reached. Ubuntu unit/build passed. See docs/DEFECTS.md for exact initial defects. These findings supersede the earlier conclusion that local work is exhausted, not the historical test reports.
- **Decision.** Owner approved fixing all known reproducible defects and delivering a functional end-user desktop candidate with current user-facing README. M29–M35 track remaining engineering/acceptance obligations; normal Phase III pushes and free hosted CI/candidate verification explicitly authorized in AGENTS.md; no publication authorization implied. Start M29, then continue safe independent slices. No code/tests changed by this documentation checkpoint.

### 2026-12-07 · M29 Slice 1 — Windows storage & Assistant/Study/Exams CI recovery

- **Commit & CI.** Pushed `5ba4f5e807c1a613d9e01c45615322a5536b1e4e` (`M29: fix Windows storage timeouts and Assistant/Study/Exams browser regressions`) to `origin/master`. [Checks #86](https://github.com/peteVo/unilens/actions/runs/47822047895) passed completely on both [ubuntu-latest](https://github.com/peteVo/unilens/actions/runs/47822047895/job/146638753905) (2m54s) and [windows-latest](https://github.com/peteVo/unilens/actions/runs/47822047895/job/146638754266) (3m32s), including `pnpm test`, `pnpm build`, non-`@isolated-auth` browser tests, and `@isolated-auth` signup/recovery.
- **Root causes & fixes (D001–D005).**
  - **D001:** Added `PRAGMA synchronous=NORMAL` to WAL connections in `apps/desktop/d1-adapter.mjs` and `tests/backup.test.ts`; wrapped `legacyFixture()` in `BEGIN IMMEDIATE ... COMMIT` and batched per-course scale inserts with `db.batch()` in `tests/desktop-storage.test.ts` plus added `PRAGMA synchronous === 1` / `journal_mode === 'wal'` assertions.
  - **D002/D003/D005:** Memoized `useText()` with `useCallback(..., [language])` in `apps/web/src/text.tsx`; removed `tx` from `useCallback` deps, added `Array.isArray` response guards and cancellation cleanup in `apps/web/src/TutorConversations.tsx` (plus `StudyStudio.tsx` and `PdfDocumentTranslation.tsx`); lazy-mounted `<TutorConversations>` on accordion open in `apps/web/src/Assistant.tsx`; added E2E regression test in `tests/e2e/assistant.spec.ts`.
  - **D004:** Disambiguated `ExamPrep.tsx` controls to `Readiness target date` and `Uncertainty-aware mastery & readiness schedule` with EN/DE/VI translations (`locales.json`).
- **Independent review & local verification.** `unilens-reviewer` (`Model: "flash"`) caught `PdfDocumentTranslation.tsx` post-failure `refresh()` clearing `runBatch` error banners and impure `setActiveId` inside `setConversations` updater in `TutorConversations.tsx` — both fixed and re-verified. Local checks: `tsc --noEmit` + `vite build` + `esbuild apps/desktop/backend.ts` passed; `vitest run` passed 37/37 files; `UNILENS_NATIVE_SQLITE_TEST=1 vitest run` passed 72/72 (`api.test.ts`, `desktop-storage.test.ts`, `language.test.ts`); `node --test apps/desktop/native.test.mjs` passed 8/8; local Chromium E2E passed 43/43 non-`@isolated-auth` + 2/2 `@isolated-auth`.
- **Next.** M29 Slice 2 (D007): add comprehensive graphical Playwright E2E coverage for M16–M27 interfaces and verify on Windows/Ubuntu CI.

### 2026-12-07 · M29 Slice 2 — M18–M22 graphical E2E coverage, Concepts/ExamPrep fixes & M29 closure

- **Commits & CI.** Integrated `6fe8877` (`M29: fix Concepts /api/graph 404, ExamPrep draft bugs and add M18-M22 graphical E2E`) and `2a54e98` (`M29: avoid register rate limit in phase2-workflows E2E and stabilize Windows backup test`) to `origin/master`. [Checks #88](https://github.com/peteVo/unilens/actions/runs/47828222825) passed completely on both [ubuntu-latest](https://github.com/peteVo/unilens/actions/runs/47828222825/job/146659965836) (3m43s) and [windows-latest](https://github.com/peteVo/unilens/actions/runs/47828222825/job/146659966242) (4m49s), including `pnpm test`, `pnpm build`, all 48 non-`@isolated-auth` E2E tests, and `@isolated-auth` signup/recovery.
- **Changes & discovered defects fixed.**
  - Added `tests/e2e/phase2-workflows.spec.ts` (5 real-D1 persistence-backed workflows: Study Studio + Anki TSV roundtrip & explicit-save check; Whole-document translation + glossary persistence + 503 alert preservation + batch progress; Personal AI tutor + grounded citation + Markdown export + delete; Exam Prep local extraction + cited mock drafts + written rubric + readiness; Concept Graph suggestions reject/edit/accept + reload persistence + 375px layout).
  - **D014:** Fixed `apps/web/src/Graph.tsx:157` sending `GET /api/graph/?course_id=...` (404 in Hono) instead of `GET /api/graph?course_id=...`.
  - **D015:** Fixed `apps/web/src/ExamPrep.tsx:141` omitting `explanation: ""` on quiz card save (`400`) and `ExamPrep.tsx:362` reading `e.currentTarget.value` inside an async `setWrittenAnswers` updater.
  - Stabilized `tests/backup.test.ts` (transaction-batched initial fixture + 15s targeted timeout for 24 SQLite backup/verify cycles on Windows NTFS) and shared 1 synthetic registration across `phase2-workflows.spec.ts` to respect the per-IP `/api/auth/register` rate limit.
- **Independent review & local verification.** `unilens-reviewer` (`Model: "flash"`) confirmed `Graph.tsx` and `ExamPrep.tsx` fixes and flagged 2 test race/assertion issues + missing reload persistence check in Test 4, all resolved and re-verified (`tests/e2e/phase2-workflows.spec.ts` 5/5 in 16.5s; full non-`@isolated-auth` 48/48 in 1.3m; `vitest run tests/backup.test.ts tests/desktop-storage.test.ts` 6/6 in 3.03s; `vitest run tests/knowledge-graph.test.ts tests/knowledge-graph-suggestions.test.ts tests/exam-prep.test.ts` 10/10).
- **Next.** Begin M30 (D006): update `.github/workflows/desktop-candidates.yml` to build Windows NSIS + portable EXE and Linux AppImage/DEB candidates with `SHA256SUMS`, manifest, and downloadable CI artifacts, plus run packaged smoke checks.

### 2026-12-07 · M30 — Downloadable Linux & Windows desktop candidates (unsigned CI verification)

- **Commits & CI.** Integrated `6212ff4` (`M30: build all 4 desktop targets, merge candidate manifest and smoke-test Windows NSIS`) and `f58cd58` (`M30: test real DEB apt install and enable Linux CI userns sandbox for AppImage smoke`) to `origin/master`. [Checks #47831863547](https://github.com/peteVo/unilens/actions/runs/47831863547) passed on `f58cd58`, and [Desktop candidates #47831864356](https://github.com/peteVo/unilens/actions/runs/47831864356) passed all 3 jobs: `packages (ubuntu-latest)` (2m21s, ID `146672558140`), `packages (windows-latest)` (6m46s, ID `146672558627`), and `manifest` (19s, ID `146676823108`).
- **Artifacts & hashes (`version: 0.2.0`, `commit: f58cd584c93bba9d88d0d28c581b3eda2138383d`).**
  - `unilens-linux-x64-candidates` (281,971,918 bytes):
    - `UniLens-0.2.0.AppImage` (157,128,567 bytes, sha256 `3315ff7bfca94c53eac0c49a476006eeacdcf06f762b363e7a0bc176af2a74cf`; extracted smoke: `startupMs: 457`, `pdfMs: 245`, `workingSetKiB: 588588`, `sandboxDisabled: false`)
    - `unilens-desktop_0.2.0_amd64.deb` (125,349,984 bytes, sha256 `59a439609e23ad2546a198e765c50f91af44b30cda6d1e46fd90f7fff09493fd`; `apt-get` install/smoke/remove: `startupMs: 1925`, `pdfMs: 359`, `workingSetKiB: 419796`, `sandboxDisabled: false`)
  - `unilens-windows-x64-candidates` (269,674,267 bytes):
    - `UniLens-0.2.0-windows-x64-setup.exe` (143,118,863 bytes, sha256 `25ac455a7ab828f619dbf918d3b9b8a0f23b182c16a26810a9885c73a371c619`; NSIS install/smoke/uninstall: `startupMs: 1681`, `pdfMs: 386`, `workingSetKiB: 377296`, `sandboxDisabled: false`)
    - `UniLens-0.2.0-windows-x64-portable.exe` (126,526,831 bytes, sha256 `3bd2b73ce14e77b6ef7ffca2c2d36dbdd9382bf8d8c27a1799129ec5f15d9a85`; PE `MZ` payload verified)
  - `unilens-candidate-manifest` (1,793 bytes): merged 4-target `desktop-candidate.json`, `SHA256SUMS`, and `smoke-*.json` evidence.
- **Scope note.** Closes **D006** for unsigned CI candidates; clean physical Windows/Linux VM & hardware checks and production signing/release publication remain tracked in M28/M33/M34.
- **Next.** Begin M31 (D011): zero-command graphical onboarding and optional AI runtime setup.

### 2026-12-07 · M31 — Zero-command graphical onboarding, diagnostics & optional AI runtime setup

- **Commit & CI.** Integrated `f9ffeb51d1b2fbecbb78119622b2d2a9e2f85a54` (`M31: add desktop diagnostics, tray language sync, AppImage relaunch and local AI self-test`). [Checks #47834869528](https://github.com/peteVo/unilens/actions/runs/47834869528) passed on `ubuntu-latest` (3m23s) and `windows-latest` (4m33s), and [Desktop candidates #47834869392](https://github.com/peteVo/unilens/actions/runs/47834869392) passed all 3 jobs: `packages (ubuntu-latest)` (2m10s), `packages (windows-latest)` (6m9s), and `manifest` (16s).
- **Changes & independent review.** Added `runtime.inspect()` (`apps/desktop/ollama-runtime.mjs`), RAM/disk model recommendations, specific transfer `errorCode`s (`disk-space`, `manifest-mismatch`, `runtime-unavailable`, etc.) and `testDesktopModel` (`apps/desktop/local-models.ts`), `desktop:diagnostics`, tray language sync, `APPIMAGE` relaunch, and `desktop:runtime-start` binding re-sync (`apps/desktop/main.mjs`, `desktop-controls.mjs`, `preload.cjs`), `DesktopDiagnostics` and `DesktopModels` UI with EN/DE/VI translations (`DesktopSetup.tsx`, `DesktopModels.tsx`, `locales.json`), and `smoke.mjs` assertions (`Desktop diagnostics`, `Sandbox active`, `Test local AI`). Independent static review by `unilens-reviewer` (`Model: "flash"`) caught delayed-start `LOCAL_AI_MODEL` binding desync and fragile translated-notice detection — both fixed and re-verified.
- **Updated candidate hashes (`version: 0.2.0`, `commit: f9ffeb51d1b2fbecbb78119622b2d2a9e2f85a54`).**
  - `UniLens-0.2.0.AppImage` (`82924d515aa158747ade259d69a6a072f522a394b6d59d30f3359d420502d268`; smoke `startupMs: 419`, `pdfMs: 262`)
  - `unilens-desktop_0.2.0_amd64.deb` (`0a530614a7cb4ff5d741b03d6a01307e7b88c44040632dc8babf97bf7c17af70`; smoke `startupMs: 919`, `pdfMs: 244`)
  - `UniLens-0.2.0-windows-x64-setup.exe` (`7d76e5cb95de1f7f3fef904127ba300cf6ad92e9cb2843ac7ab3cfa5050435af`; smoke `startupMs: 1689`, `pdfMs: 374`)
  - `UniLens-0.2.0-windows-x64-portable.exe` (`72a8474a19009dab6e10b0dc4835f3f5f018b1737ef182c912fd8c96ff2f3432`)
- **Scope note.** Closes **D011** for GUI onboarding, diagnostics, and mocked self-test; real non-mocked local Ollama inference evaluation remains open in M34 where Ollama is installed.
- **Next.** Begin M32 (D008–D009): connector-to-workspace import and private cross-device access.

### 2026-12-09 — M32 ICS workspace import slice

- Synthetic connector API coverage verifies creation, workspace item provenance, repeat sync, overlap handling and revocation during fetch. Manual resync and revoke are wired into the Sources view for an existing imported connector.
- On omarchy (Node 26.13.1, pnpm 11.25.0), `pnpm build` passed and `pnpm test` reported 219 passed, 1 skipped across 37 files; `git diff --check` passed. Hosted Windows/Linux checks, a complete graphical workflow, packaged binaries and live services are not represented by these results.
- D008 remains open for course/Moodle mapping, graphical setup and first sync, and outstanding network/security verification. D009 is unchanged.

### Next development queue — M32 through M35

1. **M32 calendar setup:** Add a Sources panel that displays sync policy, saves only with consent, and supports first sync, retry, and revocation without re-displaying a private URL. Verify default-disabled behavior, account scoping, and graphical state changes on synthetic data.
2. **M32 coursework:** Define stable institution/course/assignment identities and additive, tenant-scoped mapping into existing records. Start with synthetic upstream fixtures and safe partial/failure behavior; leave live fetch and private transport gated until reviewed.
3. **M32 device access / M33 recovery:** Inventory unclosed transport, trust and rollback gates. Implement reversible local/synthetic slices first; do not expose the internal desktop server or weaken signing.
4. **M34–M35:** Verify supported packaged workflows and record what the evidence does not establish. Keep owner-only decisions in HANDOFF.md rather than pausing unrelated work.

### 2026-12-09 — M32 university calendar setup slice

- Sources offers consent, creation, first sync, retry, and revoke. The default-disabled UI leaves calendar-file import available. The private URL is not displayed on saved records.
- `pnpm build`, `pnpm test` (219 passed, 1 skipped), and the targeted Chromium run of `tests/e2e/university-calendars.spec.ts` (2 passed) on omarchy. Browser requests used synthetic fixtures; the separate API tests ran on native SQLite. The prior import commit passed [Checks #112](https://github.com/peteVo/unilens/actions/runs/48300404455). Live services, packaged desktop and the setup commit’s hosted jobs are separate.
- Parked owner-only decisions in HANDOFF.md. Continue with fixture-backed Moodle import and private device access without enabling live access.

### 2026-12-09 — M32 Moodle course import slice

- Implemented fixture-backed course mapping using only the token owner's identity, requiring both consented scopes. Derived stable account/site/course identifiers, preserved user edits on repeat/reconnect, retained courses on revoke, and avoided upstream URL/token persistence in workspace records. Malformed results fail without writes.
- On omarchy, targeted connector tests, `pnpm build`, full `pnpm test`, and `git diff --check` passed. Live university access, packaged binaries and hosted exact-commit verification are not represented by these checks.
- Next: bounded Moodle calendar/assignment mapping with owned course association, then Moodle setup UI and private pairing. Owner decisions remain batched in HANDOFF.md.

### 2026-12-09 — M32 Moodle assignment deadlines slice

- Fetch the assignment scope only with an explicit bounded list of courses from the already-consented token-owner enrollment lookup. Import dated assignments into owned courses with stable IDs and source provenance; keep completion, skip duplicates and unowned/undated records, and retain prior items through revocation.
- On omarchy, pnpm build and pnpm test passed (220 passed, 1 skipped) with native SQLite synthetic fixtures, no real university requests. Prior scripts for [calendar setup](https://github.com/peteVo/unilens/actions/runs/48307857100) and [Moodle courses](https://github.com/peteVo/unilens/actions/runs/48308208746) passed on Windows and Ubuntu; the deadlines commit has its own hosted run.
- Next: map Moodle calendar scopes without duplicate assignment deadlines, surface the Moodle setup workflow, and keep real service/device decisions queued in HANDOFF.md.

### 2026-12-09 — M32 Moodle course calendar slice

- Restrict upstream course selection and workspace writes to the token owner's consented enrollments. Import visible course events with stable IDs and exclude assignment echoes, out-of-scope events, and duplicates.
- Connector fixtures verify filters, update without duplication, durations and tenant ownership. Build and full unit checks passed on omarchy; no real university calls or installed-candidate checks were made. Previous assignments commit `f69e036` passed [Windows/Ubuntu checks](https://github.com/peteVo/unilens/actions/runs/48309832818).
- Next: Moodle setup and consent from Sources, private device pairing and transport, then recovery/hardening and acceptance gates.

### 2026-12-09 — M32 Moodle graphical setup slice

- Added the Moodle setup form in Sources with required consent, masked token, independent optional read-only permissions, first-sync action, partial-result feedback, retry, and revocation. Live access remains disabled by default.
- On omarchy, `pnpm build`, `pnpm test` (220 passed, 1 skipped) and the Chromium university-connections browser suite (3 passed with synthetic API responses) passed. This is not a packaged desktop or live university result.
- Next D009: prove that bounded paging cannot lose same-timestamp changes, then exercise opt-in pairing and phone-view workflows with synthetic clients. Do not expose the restricted desktop gateway or widen existing network access.

### 2026-12-09 — M32 private-device change paging slice

- Migration 0027 backfills per-workspace ordering and assigns new change sequences transactionally. The optional `after` cursor records the last delivered change even across same-timestamp rows, page caps, deletions and late inserts. No auth, listener or default network settings changed.
- Omarchy: `pnpm test` (220 passed, 1 skipped), `pnpm build`, native desktop tests (8 passed), and all migrations on temporary local D1 passed. Synthetic API tests cover 407 changes and tenant isolation. Previous Moodle event commit `1e742e6` passed [Windows and Ubuntu checks](https://github.com/peteVo/unilens/actions/runs/48317939861).
- Next: cursor-safe course/item snapshots, pairing UI and phone client behind the existing authorization gates, then prove a restricted private HTTPS boundary without enabling live exposure.

### 2026-12-09 — M32 paired-device course/item snapshot slice

- Added bounded, account-scoped keyset paging using immutable IDs and matching indexes. Kept the optional device sync flag off and existing endpoint contracts unchanged.
- On omarchy: build, full unit tests (220 passed, 1 skipped), native desktop contract checks (8 passed) and temporary local D1 migrations passed; fixture covers 204 courses and 509 items with a second tenant. [Moodle setup CI](https://github.com/peteVo/unilens/actions/runs/48318338054) passed on Windows and Ubuntu, including both browser suites.
- Next: graphical pairing and a synthetic phone view, then a reviewed private transport that never exposes the desktop gateway. Physical phone and live network tests remain separate owner gates.

### 2026-12-09 — M32 paired-device settings slice

- Added gated graphical pairing, one-time token display/copy, expiration/scope controls, and independent revocation while sync is off. No network exposure changed.
- Omarchy: `pnpm build`, `pnpm test` (220 passed, 1 skipped) and Chromium `tests/e2e/private-devices.spec.ts` (2 passed). Browser requests and tokens were synthetic. Earlier change-paging commit `cf10edf` passed [Windows and Ubuntu checks](https://github.com/peteVo/unilens/actions/runs/48318881917), including browser regression and isolated registration/recovery.
- Next: a same-origin phone view using a session-only credential in memory and scoped read-only snapshot/change API; add synthetic client coverage and keep private transport off until the boundary is verified.


### 2026-12-09 — milestone re-audit and M32 Settings repair

- Compared current source, test entry points and pinned verification with M0–M35 in [the milestone audit](docs/ROADMAP_AUDIT.md#december-9-milestone-re-audit); added measurable post-acceptance M36–M38 without moving the release gates.
- [Checks #120](https://github.com/peteVo/unilens/actions/runs/48319982354) failed four Settings scenarios on both runners. Reproduced the crash on the built UI; validated pair/list/profile/revoke responses, fixed the revoke payload handling, and added two failure/retry cases. Strict TypeScript, Vite and targeted Chromium passed (11/11); [Exact GitHub checks for `391bdb3`](https://github.com/peteVo/unilens/actions/runs/48353944739) passed on Windows and Ubuntu, including isolated auth; D016 closed.
- Continue D008 via the actual UI and native storage with synthetic upstream fixtures only; no live service or new listener exposure.


### 2026-12-09 — M32 integrated synthetic university import

- Through the real Sources interface and API backed by migrated native SQLite, verify a Moodle course and assignment after two syncs, no duplicates or credentials in returned records/browser storage, clear on revoke and retain records after reload. Also verify the published ICS deadline appears in Tasks without disclosing its private URL.
- Strict TypeScript, Vite and all five targeted Chromium tests passed on omarchy. Hosted checks and network policy review remain open; the fixture substitutes only the upstream and performs no live university access.


### 2026-12-09 — M32 read-only phone preview

- Separate same-origin browser preview with an ephemeral bearer, explicit paged courses/items, bounded request/body and no cookies, redirects, referrer or persistent workspace cache. Default-off transport and the restricted desktop gateway remain unchanged.
- Strict TypeScript/Vite and nine focused Chromium scenarios passed on omarchy, including paging, terminal authorization errors, reload, timeout and disconnect during a pending read. Hosted and physical evidence are separate. Change/alert UI and private boundary review remain on M32.


### 2026-12-09 — M33 signed metadata preflight and localization coverage

- Added bounded, versioned signed-update metadata checked offline with externally supplied Ed25519 trust anchor, expected target/channel, version, freshness and replay sequence. This verifies metadata, not downloaded bytes or the installation process; no production wiring.
- On integrated omarchy master: strict TypeScript and nine local tests passed across update preflight, existing candidate/installer helpers and language coverage for university, paired devices and phone preview. [Connector CI for `fc4e19b`](https://github.com/peteVo/unilens/actions/runs/48354740924) passed the Windows and Ubuntu matrix and both browser suites; live network review is separate.


### 2026-12-09 — M32 bounded read-only device change feed

- Added bearer-only, user-scoped change pages without requiring the legacy combined read. Preview uses the monotonic cursor for next-page and explicit check-for-new, keeps one page in memory and rejects invalid order or access.
- On omarchy strict TypeScript/Vite, focused native API (3), localization (2), and targeted Chromium (10) passed. Two-account fixtures, tied timestamps, missing sequence numbers, auth errors and no browser persistence are covered. Hosted and physical verification remain separate.

### 2026-12-09 — M33 staged file verification

- Authenticate update metadata before reading candidate bytes. Check canonical filename, regular non-link file, bounded size, stable identity and streamed digest; preserve existing candidate formats and record only signed metadata. A later launcher cannot treat this result as a stable reference to a mutable file.
- Ten focused candidate/update tests passed on integrated omarchy master; strict TypeScript passed in the implementation worktree. No execution, fetch, production signing or persistent replay state. The earlier phone preview passed [Windows/Ubuntu checks](https://github.com/peteVo/unilens/actions/runs/48355748913), including both browser suites.


### 2026-12-09 — M33 native backup, upgrade and recovery rehearsal

- Rehearsed online backup of a disposable profile at migration 0026, upgrade using the actual desktop adapter, clean rollback of a deliberately failed migration, and recovery into a separate unused directory. Verified records, change order, database integrity and matching synthetic keys. Original profile, prior trial edit and backup stay unchanged.
- Ten related native storage/fault/recovery tests passed on integrated omarchy master; strict TypeScript passed in the isolated implementation. Installer and OS rollback, current exact hosted checks and production updater remain separate.


### 2026-12-09 — M32 offline private-read policy

- [Review](docs/PRIVATE_TRANSPORT_REVIEW.md) recommends a dedicated private HTTPS boundary, not gateway forwarding. Added a pure classifier that is off by default and admits only the two bounded read contracts after explicit enablement, without cookies or a desktop key. It is not authentication, transport or an authorization to enable either.
- On integrated omarchy master six targeted policy/API checks passed; strict TypeScript passed in the implementation worktree. Windows/Ubuntu [change-feed CI](https://github.com/peteVo/unilens/actions/runs/48357037109) passed both browser suites. Local in-process adapter and alert semantics, approved host/TLS and physical device evidence are separate.


### 2026-12-09 — M34 deterministic grounding report

- Five fixed synthetic questions: multilingual supported lexical recall@1 3/3, exact material/page/quote citations 3/3, missing-fact abstention and wrong-module/no provider call verified. Reports scripted responses only.
- Thirty-three targeted cases passed on integrated omarchy master. The report CLI rejects out-of-scope arguments and fixture regressions return nonzero. Real model, hybrid retrieval, usability and platform evidence are distinct open gates.


### 2026-12-09 — M34 local measurement and license evidence

- Five runs each of the existing graph and native SQLite synthetic benchmarks met their component guards; see [test envelope measurements](docs/LOCAL_PERFORMANCE_CHECKPOINT.md). Five clean start samples, Electron aggregate memory and UI timings remain open.
- [Local installed dependency inventory](docs/LOCAL_DEPENDENCY_INVENTORY.md) counts 101 declared package/version/license rows; runtime, native platform assets, fonts, notice reconciliation and valid release SBOM are separate. Corrected the desktop esbuild version in the notices. No external advisories or license determination performed.
- Started the existing [unsigned Windows/Linux candidate workflow](https://github.com/peteVo/unilens/actions/runs/48359281007) for `3cebdbd` to replace stale packaged evidence, without adding a release or tag.


### 2026-12-09 — M32 in-process private-read integration

- Connect the default-off classifier to the dedicated device router in-process. Reconstruct only allowed reads using the device bearer; do not forward desktop cookies or gateway credentials. Minimize response fields/bytes and do not log failing backend diagnostics on this boundary.
- Nine focused native API and policy/adapter tests passed on integrated omarchy master. Strict TypeScript passed in the implementation worktree. No listener or production gateway integration, no actual device/transport acceptance.


### 2026-12-09 — M34 keyboard/narrow preview and M35 candidate evidence

- Reproduced focus loss on pairing in the built preview, then verified keyboard access through connect, loading, tab changes, pagination, revocation and disconnect, at 320 CSS pixels. Strict TypeScript/Vite and 11 Chromium cases passed in the implementation worktree; integrated localization checks passed. Physical assistive-tech acceptance is separate.
- [Exact packaged evidence](docs/CANDIDATE_EVIDENCE.md) for `3cebdbd`: Linux AppImage/DEB and Windows installer passed smoke; Windows portable executable structure was verified but not launched. Downloaded four-target hash manifest matched SHA256SUMS. No release or installation on a personal workspace.


### 2026-12-09 — M33 offline replay acceptance and M35 user docs

- Verified staged metadata and bytes feed a transaction-scoped, channel/target replay record; exact already-accepted retries still reverify, and stale/conflicting sequences or failures do not replace accepted state. Thirteen focused cases passed on integrated omarchy master. No installer, production wiring or rollback guarantee across replacement of the trusted state database.
- README and Quickstart now match the four hashes and acceptance scope for the proven unsigned `3cebdbd` packages. [New exact smoke](https://github.com/peteVo/unilens/actions/runs/48361381600) for `0813697` adds actual packaged Settings/Sources assertions for disabled remote features and retained manual import; outcome is separate.


### 2026-12-09 — M35 verified packaged default-off acceptance

- Both standard CI jobs and the unsigned candidate run passed at `0813697`. DEB and Windows installer runner smoke and extracted AppImage read `defaultOffScreensVerified: true`. The portable EXE is still header-only; the test does not turn on remote access.
- Downloaded and compared all four per-binary hashes in the combined manifest and SHA256SUMS. README, Quickstart and [candidate evidence](docs/CANDIDATE_EVIDENCE.md) now reference that exact verified package. No stable release, real university access or personal installation.


### 2026-12-09 — M34 Sources keyboard revocation and removal

- Reproduced focus loss on failed revocation at 320 CSS pixels. Verified focus remains on retries, does not get stolen when a user moves elsewhere, and lands on the retained row or section after success. No connector policy change.
- Six Chromium scenarios plus strict TypeScript/Vite passed in the implementation worktree; integrated localization checks passed. Live university, physical and screen-reader testing are separate.


### 2026-12-09 — M32 fail-closed connector adapter

- Supersede the historical live flag: sync now requires an explicit connector adapter and never falls back to ambient network access. No production adapter or live settings were enabled.
- Four native connector tests passed on omarchy, including flag-only default off, zero global fetch calls, preserved state, revocation and synthetic imports. Outbound destination control and live institution pilot remain separate.


### 2026-12-09 — M33 readiness composition and M35 guide guard

- Test real native backup verification/recovery together with signed staged artifact and replay acceptance, using disposable data and test keys. Tampering or missing backup cannot advance the accepted sequence; the valid case never changes installed version. Five focused cases passed on integrated omarchy master. Not a real installer flow.
- An offline guide test fails stale candidate links, revisions and per-binary hashes against the selected evidence table. Four focused cases passed. Live artifact and checksum authenticity remain separate.


### 2026-12-09 — M34 record restore status and keyboard retry

- Built UI reproduced focus loss on cancel and a second-write prompt after a successful restore followed by refresh failure. Fixed focus/retry and distinguish accepted records from a stale view. Two narrow Chromium cases passed in the implementation worktree; integrated TypeScript and localization passed. No actual user records restored.


### 2026-12-09 — M34 PDF keyboard edge and packaged performance sampling

- Verified the PDF reader retains actionable keyboard focus at the first and last pages by rendering real synthetic PDF bytes with the built app at 320 CSS pixels. Two Chromium passes, strict TypeScript/Vite in the implementation worktree, and integrated localization checks.
- Added an offline five-sample summary contract and an optional existing candidate workflow mode for actual installed DEB/NSIS smoke captures. [Exact run](https://github.com/peteVo/unilens/actions/runs/48365891035) pending; no earlier single sample is relabeled, and private networking/release remain disabled.


### 2026-12-09 — M34 hosted five-sample package measurements

- [Verified actual package run](https://github.com/peteVo/unilens/actions/runs/48365891035): five fresh-profile launches each on an installed Linux DEB and Windows NSIS artifact. Median startup 489/1157 ms, median fixture PDF 353/386 ms, max initial memory 599832/380728 KiB; the first Linux DEB startup was 4426 ms. Both median/initial component budgets passed; same-run OS caches were not flushed. [Evidence, limitations and reproduction](docs/LOCAL_PERFORMANCE_CHECKPOINT.md#hosted-installed-binary-performance-follow-up).
- Kept the chosen verified candidate in the end-user guides unchanged. The new benchmark evidence is not a standalone physical install, launch of Windows portable, retained memory result or public release.


### 2026-12-09 — M34 Study review keyboard scoring

- Verified that revealing an answer does not focus a grade or write a score. Deliberate scoring uses stable feedback, suppresses a repeat Enter while busy, and lets the user exit to the empty due list. Two synthetic Chromium scenarios passed in the implementation worktree, including a 320 CSS pixel keyboard journey; integrated localization passed.


### 2026-12-09 — M34 Today and Tasks keyboard edit round trip

- Reproduced focus loss on cancel in both views. Stable keyed row markup returns focus to the same updated item after cancel or deliberate save. Four built Chromium cases passed, including existing deadline ordering; no synthetic cancel writes or real records changed.


### 2026-12-09 — M33 callable offline update preparation

- Explicit consent, disposable verified backup recovery, independent recovered-identity check and cleanup must precede validation of signed staged bytes and replay recording. Thirteen focused cases passed on integrated omarchy master. No offered executable, retained scratch path, production updater wiring or installed-version change.

### M32 Show saved Moodle permissions and verify both course imports (from 4e4cbda)

Verified origin/master 4e4cbda, feat/cross-platform-mvp ancestor, no open PRs. pnpm install --frozen-lockfile and pnpm build passed. pnpm exec vitest run tests/{connectors,language,backup,desktop-recovery-rehearsal,managed-index-process-recovery,desktop-reminder-receipts,desktop-backup-pools,desktop-backup-history,reminders,backend-bundle-inventory,renderer-bundle-inventory}.test.ts --maxWorkers=2 passed 23/23. GOBBLER_TEST_PORT=5198 pnpm exec playwright test -c holiday.config.ts university-journey university-calendars task-edit-keyboard pdf-reader-keyboard reminder-resume passed 13/13. Temporary override used /usr/bin/chromium and python3 -m http.server 5198 --bind 127.0.0.1 --directory dist because local-server alone needs Wrangler. Journey routes API to real app and SQLite with synthetic upstream. Other UI fixtures include mocks.

### M36 Retain verified ELF types in partial CycloneDX output (from d20c2c1)

for file in tests/manual/test_candidate_bom.py tests/{candidate-evidence,candidate-deb-inventory,candidate-nsis-inventory,selected-linux-pair-inventory,pdfjs-notices-inventory}.test.py; do python3 -B "$file"; done passed 4+5+4+7+3+5 = 28 synthetic checks.

### M37 Verify course deadlines survive migration rollback and restore (from acf663c)

pnpm exec vitest run tests/desktop-recovery-rehearsal.test.ts tests/desktop-backup-pools.test.ts tests/backup.test.ts --maxWorkers=2 passed 5/5.

### M38 Check overnight reminder delivery across simultaneous tabs (from c479ed2)

GOBBLER_TEST_PORT=5198 pnpm exec playwright test -c holiday.config.ts reminder-resume --repeat-each=2 passed 2/2 with system Chromium and the M32 override. Prior 13-test run also covered PDF focus and Tasks keyboard and semester filters.

### M32, M37 and M38 follow-up from 9c60d21

- D008 now distinguishes the existing persisted gap summary from normal limited coverage. A calendar 503 leaves a warning through reload. Two clean retries clear it without duplicating either course item. The warning-only case is covered by the API fixture. No schema or credential changes.
- After typing the new snapshot assertion, `pnpm build` passed. `GOBBLER_TEST_PORT=5198 pnpm exec playwright test -c holiday.config.ts university-journey university-calendars` passed 6/6 on the final UI. See M32 above for the temporary static Chromium override.
- `GOBBLER_TEST_PORT=5199 REUSE_SERVER=1 pnpm exec playwright test -c holiday.config.ts --output=/tmp/rollover course-archive course-terms desktop-first-run-recovery desktop-backup-status` passed 10/10 with intercepted fixture routes and webServer disabled. Includes EN/DE/VI archive and term controls.
- `pnpm db:migrate` applied through 0031 locally. Initial Wrangler startup returned 503 without synthetic secrets. After generating disposable secrets as in CI, `CLOUDFLARE_CF_FETCH_ENABLED=false pnpm exec playwright test -c local-check.config.ts --output=/tmp/recovery2 'e2e/recovery.spec.ts' 'e2e/restore.spec.ts'` passed 3/3. Temporary system Chromium config ran local-server and `pnpm exec wrangler dev --local --ip 127.0.0.1 --port 8787 --var APP_ORIGIN:http://127.0.0.1:5173` after build. Sign-in recovery used local D1. Restore UI used intercepted fixtures including keyboard retry at 320px.
- Full `pnpm exec vitest run --maxWorkers=2` passed 71 files, 305 tests and one Windows-only skip. First run caught misplaced candidate handoff evidence, corrected above. Concurrent browser load caused a later 5-second PDF case timeout. Isolated full rerun passed unchanged in 33.11 seconds.
- Publication check after d111650. GitHub rejected private commit email before creating any remote ref. Recreated unpublished commits with the existing public no-reply identity. Corrected checkpoint links and documented optional ELF evidence. `pnpm exec vitest run tests/candidate-docs.test.ts` passed 5/5 and `python3 -B tests/manual/test_candidate_bom.py` passed 4/4.

### D012 local review from e615884, connector requests

- A synthetic disconnect during enrollment still produced three upstream requests instead of two. Rechecking account and consent before dispatch now stops the assignment call with 409. This does not cancel a request already dispatched. No default or live transport changes.
- Cross-account sync returned 404 before any upstream call. A synthetic SQLite item failure rolled back courses, sources and items together. The API marked the attempt failed without exposing the storage message. No changes to partial-scope handling.
- Before fixes, `pnpm exec vitest run tests/connectors.test.ts tests/backup.test.ts` had 5 passing and 2 failing. After both fixes, `pnpm exec vitest run tests/{connectors,backup,desktop-recovery-rehearsal,desktop-storage,desktop-backup-pools,desktop-backup-history}.test.ts --maxWorkers=2` passed 22/22. This is a same-writer review. Independent internal and external review remain open.

### D012 local review, backup boundaries after 4c7bdf3

- The local writer followed a linked backup directory in the synthetic fixture. Creation, verification and legacy import now reject a linked final directory including junctions. The desktop preview and pool guards already checked their roots. This does not address concurrent filesystem replacement or arbitrary ancestor links.
- `pnpm build` passed. `pnpm exec vitest run --maxWorkers=2` passed 307 tests in 71 files with one Windows-only skip. `cd apps/desktop && node --test native.test.mjs` passed 8/8. `GOBBLER_TEST_PORT=5198 pnpm exec playwright test -c .d12.config.ts university-journey university-calendars desktop-backup-status desktop-first-run-recovery` passed 10/10 using the temporary M32 static-server/system Chromium override. Real UI and local SQLite connector journey with synthetic Moodle. Desktop IPC fixtures do not establish installed recovery.

### D012 package metadata at 738c353

The offline command in docs/LOCAL_DEPENDENCY_INVENTORY.md reproduced all 101 rows and the recorded TSV hash. `git diff 4761daa HEAD -- package.json apps/desktop/package.json pnpm-lock.yaml` was empty. The inventory ledger lists the selected artifact IDs and missing attribution evidence. Verified file samples do not establish complete component coverage.
