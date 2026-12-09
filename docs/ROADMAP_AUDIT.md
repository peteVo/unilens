# UniLens roadmap audit

The 2 December 2026 audit started from a clean `master` at `0dbf707`, matching the locally tracked `origin/master`. GitHub reported zero open pull requests. The configured remote already uses the repository name `peteVo/UniLens`. That repository name is separate from application and deployment identifiers.

## Application and test entry points

| Entry point | Existing behavior and roadmap implications |
|---|---|
| [React PWA](../apps/web/src/main.tsx) and [service worker](../apps/web/public/sw.js) | Today, modules, task/event and next-action management, calendar, sources, search, settings, recovery, EN/DE/VI and foreground reminders are present. Offline caching covers the app shell. Keep existing same-origin requests and access controls when adding document views. |
| [Hono API](../apps/api/index.ts), [calendar sync](../apps/api/sync.ts) and [restore](../apps/api/restore.ts) | Account records live in SQLite/D1. Existing migrations `0001`–`0010` cover accounts, calendars and identities, changes, recovery, dated evidence, actions, reminders, materials, mapped folders and PDFs with resumable page batches. Calendar file imports, subscriptions and restore already handle identity preservation. |
| [Assistant](../apps/web/src/Assistant.tsx), [assistant API](../apps/api/assistant.ts) and [material contracts](../packages/core/materials.ts) | Modules already have a text material inventory, manual PDF/text imports, mapped-folder imports, page-numbered evidence, OCR markers and PDF date review. Text documents do not provide immutable original bytes or revision-addressed page URLs. Existing Q&A ranks text excerpts, answers specific calendar questions from saved records, uses loopback Ollama and checks returned citations. Keep those flows while extending retrieval and the document model. The optional consent-gated OpenAI path serves date extraction separately. |
| [Runner](../scripts/local.ts), [gateway](../scripts/local-server.ts), [backup](../scripts/backup.ts), [folder bridge](../scripts/material-folders.ts) and [PDF reader](../scripts/pdf-reader.ts) | Finished-build serving, source polling, PDF extraction and checked backups have shared Node code. Installed sign-in/update support and native scanned-page rendering are Windows-specific. Start Linux support with the existing runner, namespace and configuration rather than a second data store. |
| [MCP adapter](../apps/mcp/index.ts) | The stdio client exposes scoped read-only queries through the same HTTP API. The browser suite includes an actual MCP process and separate mock scenarios for provider, reminder and source failure behavior. |
| [Package scripts](../package.json), [Vitest](../vitest.config.ts), [Playwright](../playwright.config.ts) and [CI](../.github/workflows/ci.yml) | Local entry points are `pnpm dev`, `pnpm start`, `pnpm local` and `pnpm mcp`. Tests use synthetic fixtures, local D1 and Chromium in the Ubuntu CI job. The compatibility baseline requires the lockfile, all ten local migrations, strict TypeScript and the production build. |

The October [status](CURRENT_STATUS.md), [local pilot roadmap](NEXT_STEPS.md), [decisions](DECISIONS.md) and [validation](VALIDATION.md) provide historical evidence. Prior device observations apply to the Windows environment reported there. A roadmap migration or new feature needs fresh evidence for its own acceptance gate.

## Pre-change Linux baseline

The detached checkout at `/tmp/unilens-baseline` used Node.js 24.13.0, pnpm 11.25.0, Wrangler 4.151.0 and Playwright's installed Chromium 156.0.8078.4. The system Node was 26.12.0, so Node 24 was fetched into temporary storage. The first sandboxed attempt failed with `EPERM` while starting the native esbuild process, and the sandbox refused a probe loopback listener. The approved retries used a scratch dependency store, fresh synthetic secrets and local D1. The recorded machine had 12 logical CPUs, 14 GiB RAM and 415 GiB free disk in the primary checkout.

| Command | Result at `0dbf707` |
|---|---|
| `pnpm install --frozen-lockfile --offline --store-dir /tmp/unilens-pnpm-store` | Passed. 259 packages linked from the copied cache. |
| `pnpm db:migrate` | Passed. All ten migrations applied to a fresh local D1 database. |
| `pnpm test` | Passed. 85 passed and two Windows-only OCR checks skipped across 13 files. The backup test used a restored SQLite snapshot with synthetic feed ciphertext. |
| `pnpm build` | Passed strict TypeScript and Vite. Existing Zod annotation and bundle-size warnings remained. |
| `PLAYWRIGHT_CHANNEL=chromium GOBBLER_TEST_PORT=5273 pnpm test:e2e --reporter=line` | Passed all 37 scenarios, including account persistence, restore, calendar identity, deadlines, mocked reminders/provider failure, PWA shell, EN/DE/VI, keyboard layouts and live local stdio MCP. |

## Compatibility inventory

| Area | Existing identity or contract |
|---|---|
| Deployment and database | Worker and package name `htwr-gobbler`, D1 database `gobbler`, binding `DB`, existing migration filenames, schema and durable record IDs. Wrangler state is under `.wrangler/state`. |
| Accounts, feeds and coursework | Cookie `session`, session/recovery/token hashes, `SESSION_SECRET`, `FEED_SECRET`, feed cipher, source and calendar event keys, material hashes including `gobbler-pdf-v2:`, and original academic content. |
| Browser | Local origin `http://127.0.0.1:5173`, API port 8787, manifest ID/start URL `/`, icon and service worker URLs, cache `gobbler-shell-v2`, reminder persistence keys, Web Locks namespace and notification tags. |
| Runner | `.wrangler/local` config/status/backup paths, `Gobbler.lnk`, `Gobbler Moodle downloads`, port/test environment variables, `X-Gobbler-Local-Key` with the `local-runner:` key derivation, and `X-Gobbler-Build`. |
| Restore and backup | JSON record schema and original IDs, backup `workspace.sqlite`, `secrets.json`, `manifest.json`, checksum and verification procedure. The record export filename is presentation. |
| MCP | `gobbler-mcp-server`, tools and response shapes, `GOBBLER_URL`, `GOBBLER_TOKEN` and saved client configuration. |

## Risks and open gates

| Risk | Evidence and next gate |
|---|---|
| Disturbing private records or installed integrations | Keep rebrand changes at the presentation boundary. Verify account, calendar, restore, reminders, MCP and offline-shell workflows using synthetic state, including pre-change data. |
| Confusing local development with daily-use Linux operation | Validate the actual runner, folder bridge and full backup/restore on Linux in an isolated checkout. Treat native OCR, unattended startup, suspend/resume and device notifications as distinct checks. |
| Stale or incomplete university coverage | Calendar sync represents published events. Mapped folders represent files actually available on disk. Keep source health, OCR provenance and due-date review visible. Direct university access requires an approved integration. |
| Cloudflare Free CPU ceiling | Historic synthetic staging measured 32–43 ms for sign-in, 118 ms for first import and 66 ms for unchanged import against a 10 ms allowance. The gate failed. Measure representative local alternatives and keep provider cost and authorization explicit. See [deployment evidence](DEPLOYMENT.md). |
| Private documents, retrieval and sync | Source originals, revisions, annotations and citations need account checks. Provider processing needs explicit egress consent, time/size limits, safe failure modes and untrusted-text handling. Phone/network sync and closed-browser notifications need a separate design and device evidence. |
| Release evidence gaps | Physical Windows and phone acceptance, independent accessibility/security review, remote runtime and provider checks, and OCR/model quality across unseen documents remain distinct from deterministic tests. |

## December 9 milestone re-audit

Baseline: clean omarchy `master` at `ba14416`, same SHA fetched from origin. Source, test entry points, existing evidence and exact hosted jobs were compared against the milestones. This is an evidence audit, not a fresh run of every historical acceptance test. "Passed" below is limited to the named scope.

| Milestone | What is implemented and evidenced | Unmet acceptance / next check |
|---|---|---|
| M0–M9 | Historical local MVP, including the rebrand, local operation, document reader, grounded Q&A, translation, tutoring, practice, exams and concepts. See [Phase I evidence](history/PHASE_I_LEDGER.md). | Preserve existing behavior; do not extend historical Linux/fixture evidence to clean OS, physical devices, release or arbitrary model quality. |
| M10–M12 | Electron architecture/desktop lifecycle, native SQLite, managed originals and legacy/storage recovery paths. Native tests and earlier packaged smoke exist. | Current clean-system installs and lifecycle evidence, plus current baseline cold-start/RSS and verified upgrade/rollback. M33–M35. |
| M13–M15 | Graphical onboarding/diagnostics and optional model manager; Windows NSIS/portable and Linux AppImage/DEB candidates built under M30. | Clean-system, native picker/keyring and real inference evidence; desktop signed updates and installed upgrade/restore not passed. M31 evidence is scoped, M33–M35 carry the remainder. |
| M16–M17 | Library, managed/mapped imports and persistent retrieval are implemented; fixture tests cover ownership and citations. | Current packaged workflow and realistic corpus benchmarks; real multilingual retrieval/citation/abstention evaluation. M34–M35. |
| M18–M22 | Study Studio/TSV, translation, tutor, exams and graph have persistence-backed browser journeys from M29. | Real-model usefulness, layout/export fidelity and rubric/relationship accuracy are not certified by mock fixtures. M34–M35. |
| M23 | ICS and Moodle course/assignment/calendar import and consent controls implemented, with separate browser and connector fixtures. | An integrated synthetic UI-to-workspace journey and reviewed networking; live institutional access is separately gated. D008/M32. |
| M24 | Scoped device credentials, revocation, deadline alert dedupe and paging exist. | Settings regression, read-only client, reviewed private transport and physical phone pairing. D009/D016/M32. |
| M25–M27 | Bundle splitting, accessibility work, risk/fault tests and distribution docs exist. | Current Windows performance and assistive tech, independent security audit, release-commit SBOM, current installer docs and owner license/publication. M34–M35. |
| M28 | Release-readiness checklist exists; acceptance not passed. | Carry remaining clean-OS, integration, signing, external review, feedback and publication evidence forward. |
| M29 | Earlier user workflows passed Windows and Ubuntu CI. | The current branch is not green: [Checks #120](https://github.com/peteVo/unilens/actions/runs/48319982354) reports 49 passing and four failing non-isolated browser tests on each OS. Restore Settings first (D016). |
| M30 | All four unsigned CI targets and candidate checksums were verified for earlier pinned commits. | Current commit and clean installed workflow must be reverified; no physical or signed release claim. |
| M31 | GUI diagnostics, tray, AppImage relaunch and mocked AI self-test verified. | Real inference and clean-system optional setup remain M34–M35 gates. |
| M32 | Substantial implementation; [snapshot CI](https://github.com/peteVo/unilens/actions/runs/48319579817) passed on both OSes. | Fix D016, then close D008/D009 with integrated tests, phone view and boundary review. |
| M33 | Release metadata test helpers and recovery primitives exist; operator steps are not a desktop updater. | Test-key signed update and rehearsed native migration/recovery. |
| M34 | Mock evaluations and earlier performance/accessibility/security evidence exist. | Current measurements, real local inference evaluation where available, reproducible SBOM and independent review. |
| M35 | Documentation and unsigned candidate infrastructure exist. | Fresh end-to-end packaged acceptance on both OSes and docs verified against those binaries. |

### Post-acceptance development backlog

| Milestone | Dependency | Acceptance |
|---|---|---|
| M36 — Repeatable release evidence | M35 working candidate | One reproducible candidate evidence index binds commit, artifact checksums, SBOM, OS/install results and limitations. A local verifier rejects a missing, mismatched or stale report with synthetic fixtures. No public release or signing-key change. |
| M37 — Semester rollover without losing evidence | M35 stable storage and recovery | Validate an opt-in archive/restore journey on representative multi-term fixtures. Current views are decluttered; archived coursework stays searchable by explicit filter and retains citations, originals, dates and review history across restart, export and restore. No auto-deletion or external storage. |
| M38 — Long-session reliability | M35 benchmarks and M37 representative fixture | Establish a repeatable synthetic soak check for document indexing, reminders and background refresh across suspend/resume and restart. Detect stale jobs, duplicate notifications, growing queues and resource regressions against recorded baselines. Fix confirmed defects; keep diagnostics local. |

After these milestones, review actual failures and measured friction, choose the next small in-scope improvement with explicit evidence and acceptance, then implement, verify and record it. Do not treat a backlog as authorization for unrelated expansion, costs, publication, private-data use or live connections. If there is no evidence-backed runnable improvement, retain the exact blocker rather than creating speculative work.

**M37 baseline (9 December):** The [two-term synthetic rehearsal](../tests/semester-rollover-fidelity.test.ts) verifies that archiving an individual card and restoring a full native backup preserve distinct same-named courses, due dates, page citations, original PDF bytes and review history across restart. The narrower records JSON merge keeps dates and course links but does not restore study cards, review history or managed files. No semester-level archive, filter or search was implemented or certified here.

**M38 indexing baseline (9 December):** The [mapped-PDF restart regression](../tests/folder-index-restart-soak.test.ts) uses native SQLite, a real synthetic mapped file and an injected extractor outcome. A timed-out file cooled down without extra parses, retained 10/11 pages across restart, then converged to one file and 11 unique page-evidence records. Across 72 simulated refresh attempts and 11 database reopens the extractor ran three times. This does not measure real PDF parsing, resource growth, physical suspend/resume or reminder delivery.

**M38 reminder baseline (9 December):** The [foreground reminder test](../tests/e2e/reminder-resume.spec.ts) uses intercepted Chromium requests and a fake notification sink. At the end of quiet hours an eligible deadline appears once, an already missed deadline is not replayed, and same-origin reopening does not repeat delivery. An origin-changing reopen reannounced an eligible reminder in local observations; desktop dynamically assigns its loopback port. Cross-restart persistence needs a focused fix. No OS, real device or physical suspend was exercised.

**M38 reminder persistence fix:** The desktop uses its existing authenticated local API and SQLite to reserve receipt hashes per signed-in account. Random loopback ports remain unchanged. Tests with a mock notification sink show the same reminder does not replay after a fresh renderer opens on a different port and the native database reopens. The store is capped and expires old receipts; denied permission or an unavailable ledger does not announce. A crash between the durable receipt and the OS notification can still lose one alert. This does not claim actual OS delivery, suspend/resume coverage, or cross-version migration of previous browser-only receipts.

**M37 course-archive contract:** The signed-in owner can mark a single course archived or reopen it; repeated archive writes preserve the original marker. Backup recovery and the additive records merge preserve archive state and links, and older records without a marker remain active. This is a data/API slice only; the course UI, whole-term grouping, and calendar/search behavior remain separate.

**M37 course controls:** My courses opens in Active and offers a separate Archived list. An explicit archive or reopen action updates only the course marker, and the UI keeps coursework/library links and explains that dates, files and history remain. The 320 px keyboard journey exercises a write failure and retry, list focus, reload persistence and a linked assignment in English, German and Vietnamese. Global search behavior, whole-term grouping and calendar scoping remain separate.

**M37 search scope:** Workspace search opens in Active and offers Archived explicitly, grouping by exact course identity rather than name. Unassigned workspace records remain available in Active. Existing read-only integrations retain their prior all-record behavior. The new browser cases open saved archived evidence and return focus to the originating result. This does not add whole-PDF indexing, hide deadlines, or introduce a whole-semester bulk action.

**M37 Tasks scope:** Tasks keeps All coursework by default so archiving does not silently hide deadlines. Active and Archived are explicit view filters, and links from My courses and Workspace Search open the exact course, even for identical course names. This preserves reminder eligibility and existing Today/Calendar behavior. The three localized keyboard journeys verify the archive state, exact course links and unchanged deadlines without a data write from the filter.

**M32 read-only quiet-hours boundary:** The [synthetic preview test](../tests/e2e/private-phone-quiet.spec.ts) uses the built renderer and in-process native SQLite adapter. An explicit read still displays a dated item and change, but crossing quiet hours or reconnecting does not start a background request, prompt, notification, worker or acknowledgement. The preview has no reviewed projection for personal alert eligibility. No phone, listener, private network or real notifications were used.

**M37 rollover preview groundwork:** The read-only model accepts explicitly selected course IDs from the current signed-in account. It previews active selections and their linked assignment counts without inferring terms from dates or codes, showing foreign/stale identifiers, or guessing PDF and review counts. This does not implement bulk archiving or change any stored records.

**M37 preview interface:** My courses offers a localized read-only dialog for explicitly selecting active courses and reviewing linked assignment counts. Closing it discards the selection; it sends no write and makes no changes to the course, calendar, reminders or existing single-course archive controls. Bulk term tagging and a reversible batch command are still separate.

**M34 desktop diagnostics:** An unavailable diagnostics read now announces that state rather than leaving a blank panel or displaying old security readings. Refresh remains keyboard-focusable, suppresses duplicate in-flight requests and announces either current results or unavailability. Built Chromium tests cover null, failure and successful retry in English, German and Vietnamese with a synthetic desktop bridge, not physical device diagnostics.

**M34/M35 optional AI and offline setup:** A failed local model inventory read announces unavailability and does not leave outdated setup/download choices visible while checking. Synthetic first-run registration still opens ordinary coursework without any model, runtime start, external setup or provider action. Built EN/DE/VI browser journeys verify that behavior; native model onboarding and real inference remain separate.

**M32 manual calendar fallback:** With university sync disabled, the built interface refused an ambiguous overlapping calendar file without writing records. Explicitly selecting the existing calendar let the user retry the retained file. Native SQLite and the reloaded workspace showed the same completed assignment ID at the revised deadline, one source, and the new assignment left open. The test used a synthetic local file and in-process API; it is not a live connector result.

**M38 backup status:** If desktop backup monitoring is temporarily unavailable, it now distinguishes that from an empty history and marks the last verified date as historical. A synthetic native-scheduler test confirms a failed manual attempt preserves the earlier verified date, and a later success advances it. No backup disk bytes or real user profile was exercised.

**M35 first-run recovery:** A refused or malformed backup import now offers a clear retry rather than silently dropping the busy state. Cancel stays quiet, and a verified response still requires an explicit restart; an unavailable restart explains how to reopen. Localized synthetic browser tests retain ordinary new-account setup, keyboard focus and duplicate-request protection. No real backup chooser or OS restart ran.

**M37 batch archive contract:** A current, explicitly selected set of up to 20 courses can be archived or reopened in a single authenticated SQLite statement. All IDs must be owned and their prior status must match. A stale, missing or foreign selection makes no writes and does not disclose which ID failed. The native test verifies all-or-none behavior, explicit reopen and unchanged linked coursework. No term inference, background archive or UI shortcut added by this contract.

**M32/M34 all-day calendar dates:** Imported all-day ICS entries now preserve literal exclusive end dates, including an implicit next day, across spring/fall daylight-saving transitions. A native account import and repeat test verifies identical IDs and no extra changes across switched host time zones; timed events and reminder eligibility are unchanged. This applies on future import; it does not silently rewrite previously saved entries.
