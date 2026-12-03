# UniLens — implementation roadmap and living ledger

This is the proposed development sequence, not a claim of implementation. The lead must reconcile it against README.md, docs/CURRENT_STATUS.md, docs/NEXT_STEPS.md, docs/ARCHITECTURE.md, docs/DECISIONS.md, docs/VALIDATION.md and actual source/tests at the start. Existing local-pilot commitments and authorization boundaries remain in force. Work can be split into independently mergeable slices; do not implement all milestones in one giant change.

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

## Initial status (2026-12-02)

Planning only; GitHub docs were prepared without running application tests. Existing feature claims are from repository documentation and must be revalidated locally. M0–M9 are pending implementation. Repository name change and actual Linux validation are not assumed complete. Known prior blockers: Cloudflare Free CPU limit; no direct approved university OAuth integration; closed-browser background push unimplemented; Windows physical observations and arbitrary OCR/Q&A accuracy not fully verified.

| Milestone | Status | Next action |
|---|---|---|
| M0 | passed | Audit, baseline, presentation rebrand and synthetic upgrade verified. |
| M1 | passed | Verified Linux local operation and recovery with synthetic records. Retain the local profile given the measured hosting gate. External profiles remain gated. |
| M2 | in_progress | Build the module library and original-page PDF workspace using the agreed storage contract. |
| M3–M9 | pending | Select slices after verified dependencies. |

## Durable session ledger (append/update every checkpoint)

Record date, milestone/slice, status (pending/in_progress/blocked/review/passed), branch/worktree and commit SHA, dependencies, changes, commands with actual exit/result counts, outstanding tests, blockers/authorization needed, next runnable task, and remaining review. Never store personal records, tokens or secrets. On restart compare ledger to git and test evidence; correct stale entries rather than treating the ledger as ground truth.

### 2026-12-02 · M0 baseline and compatibility audit

- **Passed baseline.** Lead ran the pre-change synthetic checkout at `0dbf707` in `/tmp/unilens-baseline`. `master` matched the local tracking ref and `gh pr list --state open` returned zero pull requests. The [roadmap audit](docs/ROADMAP_AUDIT.md) inventories entry points, existing features, persistent identifiers, test results and risk gates.
- **Linux checks.** Node 24.13.0 and pnpm 11.25.0. Frozen offline install, all ten local migrations, `pnpm test` (85 passed, 2 Windows-only skips), `pnpm build`, and Chromium (37 passed) succeeded. Sandbox-denied native execution and loopback access required approved retries. No academic records or original local secrets were used.
- **Rebrand in progress.** The branding agent owns `codex/unilens-m0` in `/tmp/unilens-m0`. Preserve application origin, PWA identity, local and hosted runtime identifiers, and record formats. Lead owns the ledger, final review and a browser/SQLite upgrade with pre-change records. The next dependent slice is Linux runner and folder/backup validation in M1.

### 2026-12-02 · M0 rebrand and upgrade

- **Passed and integrated.** The brand slice `f6cfbb1` from `codex/unilens-m0` was merged into local `master` as `97068d4`. The presentation changes cover the web app, install manifest, EN/DE/VI copy and reminders, the record download filename, tool descriptions and operator docs. The audit lists the legacy identifiers retained. The README image is a new Chromium capture of the signed-out demo.
- **Post-change checks.** Pinned frozen offline install, `pnpm test` (85 passed, 2 Windows-only skips), `pnpm build`, and `PLAYWRIGHT_CHANNEL=chromium GOBBLER_TEST_PORT=5273 pnpm test:e2e --reporter=line` (37 passed) succeeded. The agent ran these against a separate fresh synthetic database in `/tmp/unilens-m0`. Native Windows startup, hardware install/notification behavior and remote CI for the local commits remain unverified.
- **Upgrade rehearsal.** The lead switched from the actual old build to the new build on the same origin and temporary local SQLite database. The old session, read-only MCP token, browser reminder key, course and calendar records remained valid. Restoring the pre-upgrade export skipped existing records. Reimport of the original fixture retained IDs and change history while refreshing its verification timestamp. The service worker refreshed the old cached manifest to UniLens within the original shell cache and manifest ID. No production data was copied.
- **Next.** M1 reuses the existing runner, D1 state, explicit folder mappings and backup formats. Validate manual daily operation and restart on Linux, fixture-backed restore and source status, then assess bounded scanned-page rendering and no-billing hosting. Physical sleep/startup, external hosting, closed-browser notifications and shared-device operation need separate evidence.

### 2026-12-02 · M1 Linux operation, recovery and hosting

- **Runner passed.** `f8fc04b` from `codex/unilens-m1-runner` in `/tmp/unilens-m1-runner` was merged as `430e742`. Frozen offline install, all 10 migrations, 41 focused tests, strict build and `systemd-analyze verify` passed. Three synthetic foreground lifecycle cycles and `pnpm local --once` released both ports and the runner lock cleanly. The rehearsal checked duplicate launch, Unicode folder import, account-scoped source failure reporting, owner-only permissions and restoration of the same workspace IDs, completion and material evidence from an active backup.
- **Linux scan rendering passed.** `0f5bef4` from `codex/unilens-m1-ocr` in `/tmp/unilens-m1-ocr` was merged as `227b701`. Six focused tests passed with one Windows-only skip. The Linux tests rendered a real fixture through Poppler with a bounded subprocess and used mocked loopback inference. Missing renderer/limiter, retry and original-page provenance were checked.
- **Integrated regression passed.** The detached checkout `/tmp/unilens-m1-test` used Node 24.13.0 and pnpm 11.25.0 with a fresh synthetic configuration. Frozen offline install, `pnpm test` (88 passed, 1 Windows-only skip), strict TypeScript/Vite, local migrations and `PLAYWRIGHT_CHANNEL=chromium GOBBLER_TEST_PORT=5273 pnpm test:e2e --reporter=line` (37 passed) succeeded. A combined run ended with SIGTERM during browser scenario 29. The two verified test server groups were stopped and the standalone rerun passed from fresh synthetic state.
- **Hosting decision and boundaries.** The [ThinkPad benchmark](docs/FREE_HOSTING.md#synthetic-workload-on-the-thinkpad) measured 23.8/77.5/42.5 ms mean local process CPU for sign-in/226-event import/reimport. The prior native staging measurements keep Cloudflare Free gated. The documented alternatives include the functioning no-subscription local profile and a modeled, unprovisioned Netlify/Turso pilot. [Private access and notifications](docs/CROSS_DEVICE.md) remain designs pending authorization and device tests. Actual systemd activation, physical sleep and a full daily backup interval, Windows runtime, and real Linux OCR model accuracy were not exercised.
- **M2 dependency.** `94ebbd0` records the [document storage contract](docs/ARCHITECTURE.md#document-storage-contract-for-the-library). Use existing module and material data, preserve exact revision/page provenance and include any new original storage in verified full backups.

### 2026-12-02 · M2 library and original pages

- **In progress.** The first integration pairs an authenticated module library with uploaded, immutable PDF revisions and a browser PDF.js viewer. Existing extracted material remains accessible with its saved page number and availability. Use a staged, bounded upload to keep part reads and writes within D1 limits. A completed revision requires exact part lengths and a verified SHA-256 digest. Pending uploads stay out of reader/search results. The [shared data contract](packages/core/library.ts) defines the limits and response types.
- **Remaining M2 gates.** Validate fresh and existing databases, backup of originals, cross-account isolation and interrupted uploads with synthetic PDFs. Continue with connected originals, original-page citation navigation, annotations, text/region context and module search. Leave M2 in progress until all document-workspace acceptance criteria have evidence.

### 2026-12-03 · CI support and M2 recovery

- **CI prepared.** The checks workflow now targets Ubuntu and Windows with pinned Node 24 and pnpm 11.25.0, synthetic secrets and Chromium. YAML parsing and the changed Bash steps passed local syntax checks. The hosted jobs have not run for these local commits.
- **Storage recovered.** Both implementation agents reached a usage limit. The lead reviewed their existing diffs and committed the storage slice as `8a04f80` on `codex/unilens-m2-storage` in `/tmp/unilens-m2-storage`. The independent integration checkout `/tmp/unilens-m2-integration` applied `0011_pdf_library.sql` over a seeded M1 database. Real local Wrangler checks verified old records and text page, account/module checks, idempotent staged multipart upload, exact byte reconstruction, revision provenance, and private response headers. A pre-library backup verified and the new snapshot passed verification with PDF originals.
- **Reader review.** Recovered code in `/tmp/unilens-m2-reader` and added a Chromium test using live local API and checked-in synthetic PDFs. Combined `pnpm test` passed 91 tests with one Windows-only skip. The browser test initially exposed a TypeScript Buffer typing conflict in its download assertion. The lead changed that assertion to compare byte arrays and started the focused rerun.

### 2026-12-03 · M2.1 library and PDF reader integrated

- **Passed.** The storage branch added migration 0011 and bounded uploads with overlapping retries. The reader branch added module browsing, title search, revision selection, PDF.js pages and original download. Both were merged locally as `dc0249a` and `139c774`. The user workflow is documented in [Module library](docs/LIBRARY.md).
- **Independent review.** `283648d` rejects a duplicate upload that explicitly targets a different document. The reader uses the actual PDF.js page count even if upload metadata is wrong. The focused run passed 42 API/backup/language tests and one Chromium scenario covering the corrected reader. Concurrent start, identical repeated writes and concurrent finalize returned one revision on real local Wrangler D1.
- **Integrated checks.** Prior to those two focused fixes, all 38 Chromium scenarios passed in `/tmp/unilens-m2-integration` using `PLAYWRIGHT_CHANNEL=chromium GOBBLER_TEST_PORT=5273 pnpm test:e2e --reporter=line`. The post-review browser run rebuilt the final app with strict TypeScript. Existing Zod annotation and bundle size warnings remain. Windows browser and remote CI execution remain unverified.
- **Next.** M2 remains in progress. Extend the library to open the indexed revision in an explicitly mapped local file and link Assistant citations to exact saved pages. Then add content search, annotations and selected text or region context for grounded questions.

### 2026-12-03 · M2.2 exact citations and mapped originals

- **Citations passed.** `198d4d3` from `/tmp/unilens-m2-citations` merged as `da1f222`. Assistant citations open the account's saved material at the cited original page or pasted excerpt. The API distinguishes the original page number from the saved list position. The API/language run passed 41 checks. Chromium opened original page 17 at saved entry position 2 using a mocked answer and real persisted material. Strict TypeScript/Vite passed.
- **Mapped originals in review.** Runtime work lives in `/tmp/unilens-m2-mapped` on `codex/unilens-m2-mapped`. The reader and catalog changes are in `/tmp/unilens-m2-mapped-reader` on `codex/unilens-m2-mapped-reader`. The initial reader check passed with a mocked file response, including page 2 and a stale fingerprint. The native gateway and the complete mapped-folder workflow still require integration checks.

### 2026-12-03 · M2.2 mapped originals integrated and M3 fixture baseline

- **Mapped originals passed.** Runtime `d56c029` and reader `f8a68ca` were merged locally as `e120b2c` and `b3e4d11`. The catalog pins a unique indexed fingerprint. The loopback server requires the account's existing folder mapping and compares the unchanged bytes before serving them. It refuses encoded route aliases, ambiguous digests, changed files and other accounts. Original files stay in their mapped folders.
- **Mapped verification.** The worker ran 44 focused checks and a strict build, applied all 11 migrations on fresh D1, and exercised actual owner and outsider sessions through the production gateway and Vite. The lead ran `pnpm test` with 93 passed and one Windows-only skip in `/tmp/unilens-m2-integration`. A separate real folder-runner, gateway and Chromium rehearsal verified owner-only exact bytes, page 2 and refusal after file replacement. A first rehearsal reached the correct API but used a brittle module-select locator. The corrected harness passed without changing application behavior.
- **M3 fixtures passed.** `b1380e8` from `/tmp/unilens-m3-eval` merged as `bef937e`. The focused run passed 16 tests, including 11 new deterministic cases in EN/DE/VI, with a successful strict build. See [grounded answer evaluation](docs/GROUNDED_EVAL.md). Mocks establish retrieval and citation behavior. Provider adapters, egress consent, real model quality, streaming and the rest of M3 remain incomplete.
- **Next M2 slice.** Revision annotations and text or region selection are in `/tmp/unilens-m2-notes` on `codex/unilens-m2-notes`. Initial integrated unit suite passed 105 tests with one Windows-only skip, strict build passed, and the synthetic pre-annotation backup and additive migration 0012 passed. Focused post-review and Chromium verification are in progress. Content search and contextual questions remain the next M2 gates.

### 2026-12-03 · M2.3 revision annotations integrated

- **Passed.** `0036a44` on `codex/unilens-m2-notes` merged as `c0278b4`. Uploaded originals support notes anchored to the parsed page, selected text and normalized page coordinates. Pointer selection and keyboard coordinate entry both work. Note edits preserve the original anchor. The server validates ownership, a ready revision and bounded client anchors. PDF.js determines the page shown in the reader.
- **Verification.** In `/tmp/unilens-m2-integration`, `pnpm test` passed 105 checks with one Windows-only skip; the final focused API, language and backup rerun passed 43 checks; strict TypeScript/Vite and all 38 Chromium scenarios passed. The library scenario exercised original bytes, annotations, exact page and revision isolation, editing, mapped access and stale fingerprint refusal. Migration 0012 applied to the existing synthetic library, and pre- and post-migration backups verified. The independent reviewer checked migration, backup and ownership behavior.
- **Next.** M2.4 adds page-text indexing and module-wide content search. Uploads and legacy extracted materials stay account-scoped and results open the exact saved page or uploaded revision. Contextual questions and multimodal evidence remain open.

### 2026-12-03 · M2.4 module page search integrated

- **Passed.** Storage `a17b807` from `/tmp/unilens-m2-text-store` merged as `3113b9c`. Reader `c551ee0` from `/tmp/unilens-m2-text-reader` merged as `46d545a`. Search matches uploaded selectable PDF text and available saved excerpts in the active module. Results preserve the original wording, revision, page and OCR indicator. The browser indexes an uploaded revision when opened and reports failed, partial or empty extraction. See [Module library](docs/LIBRARY.md).
- **Review and recovery.** Independent review checked tenant scoping in both search reads, per-account quota triggers, retry semantics and backup compatibility. Search reads projection rows in byte-bounded groups. A legacy row can be read alone up to the existing material limit. The final `pnpm db:migrate` applied additive migration 0013 over the restored, verified pre-upgrade synthetic database. Backup tests verified compatibility and the restored search table alongside the originals and annotations. The integrated `pnpm local --backup` verified both before migration and after Chromium populated the new index.
- **Checks.** In `/tmp/unilens-m2-integration`, `pnpm test` passed 107 checks with one Windows-only skip. The browser command ran a strict TypeScript/Vite build. `PLAYWRIGHT_CHANNEL=chromium GOBBLER_TEST_PORT=5273 pnpm test:e2e --reporter=line` passed 37 scenarios, including the exact revision and original-page searches. The workspace signup received HTTP 429 after the suite used the local per-IP allowance. A standalone rerun with the normal limit passed the remaining scenario. Windows browser and remote CI execution remain unverified.
- **Next.** M2.5 adds an explicit question from selected PDF text or the selectable text within a selected region. Use the existing loopback Ollama adapter, check quoted evidence against the indexed original revision and page, and decline missing evidence. Image and diagram understanding needs a separate reviewed vision adapter. The API slice uses `codex/unilens-m2-context-api` in `/tmp/unilens-m2-context-api`. Reader and UI slice uses `codex/unilens-m2-context-reader` in `/tmp/unilens-m2-context-reader`.
