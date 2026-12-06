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
| M16 | Implementation complete, verification pending — packaged/Windows checks open; ready for M17 |
| M17–M28 | M17 next on stable M16/M14 contracts; follow dependencies below |

Lead updates this status summary and HANDOFF.md after integrated slices; actual evidence remains in the ledger. Do not equate implementation with full acceptance or treat this table as a reason to repeat completed work.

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
| B — M16–M22 | in_progress | M16 core implemented and synthetically benchmarked; start M17 persistent retrieval next. Alpha/real-AI verification continues to gate Beta acceptance. |
| C — M23–M28 | pending | After platform contracts; independent work may be prepared without unsafe publication |

Update individual status and evidence in the durable ledger and HANDOFF.md as work is integrated. Preserve all M0–M9 status/history. Blocked is not passed; distinguish implementation_complete, verification_pending, blocked and passed, and never close a release gate just because the user cannot provide hardware/credentials immediately. Keep next safe runnable task explicit.

## Durable session ledger (append/update every checkpoint)

Record date, milestone/slice, status (pending/in_progress/blocked/review/passed), branch/worktree and commit SHA, dependencies, changes, commands with actual exit/result counts, outstanding tests, blockers/authorization needed, next runnable task, and remaining review. Never store personal records, tokens or secrets. On restart read HANDOFF.md and relevant recent entries, then compare the ledger to Git and test evidence; correct stale entries rather than treating the ledger as ground truth. Archive completed phases when large, preserve entries and link their location.

Phase I (M0–M9) historical session entries are preserved in [docs/history/PHASE_I_LEDGER.md](docs/history/PHASE_I_LEDGER.md). The following is the active Phase II ledger.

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
