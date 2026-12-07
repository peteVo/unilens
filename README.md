# UniLens

Formerly **htwr-gobbler**. Existing accounts, app origins and record exports work with the UniLens name. The [local release checkpoint](docs/RELEASE_READINESS.md) records validated environments, update steps and remaining checks. See the [product goal](GOAL.md) and [roadmap](PLANS.md) for scope and progress. Development follows the shared [agent guide](AGENTS.md), [multi-provider orchestration protocol](docs/ORCHESTRATOR.md) and [current handoff](HANDOFF.md).

A calmer academic workspace for RWTH students. React + TypeScript PWA, Hono/Cloudflare Worker, D1 SQLite, and a read-only MCP server. **Working development MVP; university-wide monitoring is not complete.**

![UniLens dashboard showing synthetic demo data](docs/assets/dashboard.png)

## Roadmap to a published desktop app

Phase I (M0–M9) is a validated local-development MVP. Phase II targets graphical Windows/Linux installers, automated native setup and upgrades, optional AI model management, scalable AI-assisted learning and a public-release candidate. See the [M10–M28 roadmap](PLANS.md#phase-ii--desktop-product-and-public-release-approved-2026-12-06). Local desktop candidate builds exist for Linux (AppImage/DEB) and Windows (portable cross-build), but clean-system acceptance, signing, production updater and public distribution remain pending. See [HANDOFF.md](HANDOFF.md) and [desktop architecture](docs/DESKTOP_ARCHITECTURE.md) for current evidence; the instructions below are for developer setup, not an end-user installer.

## Run locally

Install Node.js 24 and pnpm 11.25.0, then from the repository root:

```sh
pnpm install --frozen-lockfile
```

Copy `.dev.vars.example` to `.dev.vars`. Set `SESSION_SECRET` and `FEED_SECRET` to **different** random values of at least 32 characters. Generate each with:

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
pnpm db:migrate
pnpm build
pnpm dev
```

Open **http://127.0.0.1:5173**. Use this address rather than `localhost` so the configured write origin matches. The API runs at `http://127.0.0.1:8787`. No Cloudflare account is required for local development. Academic records persist in `.wrangler/state`; that directory and all secrets are ignored by Git. For an existing prepared checkout, do not overwrite `.dev.vars`.

### Moving to another computer

Clone or copy the repository, install Node.js 24 and pnpm 11.25.0, then follow the setup above to create **new local** `.dev.vars` secrets and apply migrations. Do not copy `.wrangler/` or `.dev.vars` from this machine as part of a source checkout; local records, account credentials, feed encryption keys and backups are private operational data. To move an existing workspace, use the verified recovery process in [Local use](docs/LOCAL_USE.md) and [Recovery and updates](docs/RECOVERY_AND_UPDATES.md), preserving the matching database and secrets together. Reconnect local course folders on the new computer. See [Current status](docs/CURRENT_STATUS.md) for supported environments and known gaps, [Architecture](docs/ARCHITECTURE.md) for the code map, and [Decisions](docs/DECISIONS.md) for design constraints.

The logged-out view is a clearly labeled, read-only sample workspace. Sign in → **Create an account** opens an empty personal workspace. This is a UniLens account, separate from RWTH SSO. Do not reuse your RWTH password.

For daily Linux or Windows use, the local runner serves the finished build, checks connected feeds every 30 minutes while the computer is awake, and keeps seven verified daily backups. Sources and Settings show its current status. The [local operation guide](docs/LOCAL_USE.md) explains Linux account setup, optional user service startup and the Windows sign-in shortcut. `pnpm start` serves the finished app and API manually. `pnpm dev` serves live development sources. Use `pnpm local` for automatic checks and backups.

## What works

- The module Library keeps original PDFs, revisions and page links. Read the original alongside a saved EN/DE/VI translation, use local OCR for image-only pages, or print a PDF with the original images and translated text. See [Module library](docs/LIBRARY.md).
- Practice with cited flashcards and quiz cards, scheduled reviews, and topic recall estimates. See [Study](docs/STUDY.md).
- Index authorized past exams by original PDF revision, grade mock exams from quiz cards, and plan revision from observed topic gaps. See [Exams](docs/STUDY.md#past-exams).
- Connect topics to cited evidence and view prerequisites within or between modules. See [Concepts](docs/CONCEPTS.md).

- Local course Q&A in Assistant: save a module's PDF text or pasted material, ask questions through Ollama and inspect supporting quotations/page references. Account/module isolation, duplicate uploads, explicit unsupported answers and engine failures are handled. No AI API charge. Mapped folders from the official RWTH downloader supply new/changed PDFs automatically, with unavailable-file coverage and dates offered for review. See [local assistant setup and limits](docs/ASSISTANT.md).

- App-wide reading-desk redesign with 17px body text, 16px controls and supporting sizes of at least 14px, self-hosted English/German/Vietnamese font subsets, light/dark themes and mobile layouts. See the [UI revamp plan](docs/UI_REVAMP_PLAN.md).
- Responsive Today dashboard, course management, task/event CRUD, completion and dismissal, source URLs, evidence and verification states.
- Module-linked next-action checklists for setup and course reviews without a known deadline. Original instructions and coverage notes stay visible; completion/reopening is separate from dated assignments and never performs a university registration or submission.
- Assignments are the default Tasks view. Moodle calendar categories identify modules automatically; those modules appear with tasks and calendar deadlines. Ordinary Übung sessions are tutorials, while “ist fällig” entries are assignments. Times remain the exported instants.
- Persistent account-scoped D1 records; another browser/device sees the same records when connected to the same deployed backend. Visible signed-in views refresh every minute and on focus/connectivity return. Local development is intentionally loopback-only.
- One-use account recovery keys generated after password confirmation in Settings. Recovery preserves records and revokes old sessions and MCP tokens. Operators can close registration for a private pilot.
- Day/week/month calendars and course/type filters; Berlin display and DST-aware calendar boundaries. Global search finds all item statuses/types, next actions, modules and sources, with module codes, saved notes and date evidence. Results open the correct editor or detail view; German/Vietnamese diacritics do not block matches.
- `.ics` import/reimport with stable UID deduplication, automatic recognition of repeated file calendars, content-hash updates, meaningful change history, cancellation handling, and retained records when a check fails.
- Allowlisted RWTHmoodle calendar subscription, encrypted URLs, manual checks, bounded retry, source locks and a scheduled Worker handler. Local cron requires an explicit trigger; deployed cron selects the 10 oldest-attempted feeds every 30 minutes.
- Local PDF text extraction with module selection and page evidence, numeric/German month-name dates and explicit date-only candidates. Re-reading the same document date reopens its task; revised documents can update a selected task while retaining its identity and completion state. Every new or revised candidate starts as **needs review**.
- Today prioritizes recent earlier deadlines for open tasks and shows the module and previous/new dates. Date-only tasks remain due today throughout their Berlin calendar day; an unknown cutoff stays explicit.
- Optional, consent-gated OpenAI extraction of pasted/extracted text. An exact source quotation is required. No live provider request was made during development.
- English/German/Vietnamese interface, forms, help, status/error messages, search metadata, reminders and accessibility labels; light/dark/system theme with account preferences. Original course content and quotations remain unchanged. Native browser controls and third-party diagnostics can retain their original language.
- Configurable foreground reminders (1 hour to 1 week), deadline-change alerts with old/new dates, EN/DE/VI notification text, explicit permission/failure status, immediate test alerts, Berlin quiet hours and per-browser duplicate suppression with two-tab coordination where supported. Clicking an alert opens its item. See [reminder behavior](docs/REMINDERS.md). **Keep UniLens open; no background Web Push yet.**
- PWA manifest, PNG installation icons, service worker and offline app shell. **Private records are not cached for offline reading.**
- Eleven official-SDK MCP tools reading the same API, including undated next actions, with revocable, expiring, read-only tokens.

Completing a task here **does not submit it to Moodle**.

Settings also provides a validated, previewed restore of missing records from a UniLens or htwr-gobbler JSON export. Existing records remain unchanged. Calendar identities survive reconnection and new dates require review. See [recovery and updates](docs/RECOVERY_AND_UPDATES.md) for full backups and the Linux and Windows update procedures.

## Try the import pipeline

1. Create a course in **My courses** and a manual task in **Tasks & deadlines**.
2. In **Sources → Import calendar**, choose `tests/fixtures/calendar.ics`. These are synthetic test events, not real RWTH deadlines.
3. Import it again with **Detect automatically**, even using another source name. Its existing calendar is reused; no duplicate events or change notifications should appear. Partially overlapping exports require selecting the existing file source explicitly.
4. Change one event's date in your own copy and reimport into that source. Its record updates and a change appears on Today.
5. Upload an invalid file into that same source: the failed check remains visible and the old records survive.
6. In **Settings → Review document text**, choose a module and select `tests/fixtures/exercise.pdf`. **Find explicit dates locally**, inspect the page evidence, then **Review and save**. It stays unverified until you confirm against the original. Repeat the review to reopen the same saved date; use the optional existing-task selector for a revised document.

For a real authorized export, sign in to RWTHmoodle yourself, open the calendar's export controls, and either download an `.ics` file or obtain your personal HTTPS export URL. Add the latter with **Connect Moodle calendar**, then **Check now**. Never commit or share that URL; it may grant access to private events.

## Checks

```sh
pnpm test
pnpm build
pnpm exec playwright install chromium
```

On Windows with Edge installed, run `pnpm test:e2e`. On Linux or when using the downloaded browser, set `PLAYWRIGHT_CHANNEL=chromium` before running `pnpm test:e2e`. Tests start their own local API and finished-build gateway, and refuse to reuse occupied ports. If another app uses port 5173, set `GOBBLER_TEST_PORT=5273`; the API still needs port 8787. In PowerShell, use `$env:GOBBLER_TEST_PORT='5273'` before the command. `REUSE_SERVER=1` is an explicit override for an already prepared synthetic UniLens test environment. Browser tests create synthetic accounts and records in the local development database; use a separate checkout if you want isolated test storage. CI runs unit/API tests, build, and Chromium browser/MCP checks.

See [app completion roadmap](docs/NEXT_STEPS.md), [validation](docs/VALIDATION.md), [integration research](docs/INTEGRATIONS.md), [deployment](docs/DEPLOYMENT.md), [security](docs/SECURITY.md), [MCP setup](docs/MCP.md), and [implementation plan](docs/IMPLEMENTATION_PLAN.md).

## Known limits and next work

Calendar checks cover **published calendar entries only**. They do not establish that every exercise PDF, announcement or submission was checked. Full Moodle REST access through RWTH SSO/MFA has not been established. UniLens’s own direct course discovery, university email, Dynexite, Google Calendar writes and background push are not implemented. The official RWTH downloader can supply local course folders automatically; see [Assistant](docs/ASSISTANT.md) for mapping and optional Windows scheduling. Ollama provides local course Q&A.

Recurring iCalendar events and VTODO task calendars are rejected explicitly; export individual VEVENTs for now. Imports are bounded at 500 events and 2 MB. Missing entries in a rolling export are retained because absence does not reliably prove deletion; explicit cancellations are dismissed. File imports have no automatic polling. Feed freshness is considered current for one hour, so larger installations with more than 10 feeds can show stale checks until a later cron run.

The manual document-date review supports text PDFs under 10 MB, at most 20 pages and 20,000 characters. Manual Assistant uploads support 200 pages and 500,000 text characters. Connected folders support PDFs up to 50 MB/2,000 original pages, with resumable extraction and bounded material parts. Scanned pages use local `glm-ocr:latest` through Ollama with Windows native rendering or Poppler and util-linux on Linux. Qwen3 remains the question-answering model. OCR text, citations and date suggestions are marked for checking against the original, especially handwriting and formulas. Local parsing recognizes dates like `Abgabe bis zum 20.10.2026 um 16:00 Uhr` and `Anmeldung bis 22. Oktober 2026`. Other formats and relative dates can be missed. Impossible or ambiguous DST times are skipped. Empty results do not prove there are no deadlines. Originals remain in the connected folders. The optional external AI date extractor requires separate operator configuration and explicit consent and may incur provider charges. See [Assistant setup and limits](docs/ASSISTANT.md).

Approved staging is deployed with synthetic test records only. Native CPU measurements exceed the Workers Free allowance, so personal migration and scheduled checks are stopped pending a hosting decision; see [deployment evidence](docs/DEPLOYMENT.md). Authentication includes protected sessions, recovery keys, tenant checks and edge throttling; email ownership verification and a full external security assessment remain release work. Foreground reminders require a confirmed deadline with a known time.

## User & Release Documentation

- [Quickstart Guide](docs/QUICKSTART.md) — installing desktop builds, offline first-run setup, optional Ollama AI, and backups
- [Privacy Policy](docs/PRIVACY.md) — local-first data guarantees, optional opt-in network features, and deletion/export
- [Desktop Architecture](docs/DESKTOP_ARCHITECTURE.md) — Electron sandbox, native SQLite, managed PDF storage, and quotas
- [University Connectors](docs/UNIVERSITY_CONNECTORS.md) — consent-gated read-only calendar, folder, and Moodle Web Services API framework
- [Cross-Device Access](docs/CROSS_DEVICE_ACCESS.md) — default-off private-network profile, per-device revocation, and quiet-hours dedupe
- [Performance & Accessibility Benchmarks](docs/PERFORMANCE_BENCHMARKS.md) — ThinkPad Linux measurements against M10 budgets
- [Threat Model](docs/THREAT_MODEL.md) & [Third-Party Notices](docs/THIRD_PARTY_NOTICES.md) — security controls, fault-injection evidence, and dependency licenses
- [Release & Distribution Checklist](docs/RELEASE_CHECKLIST.md) & [Changelog](CHANGELOG.md) — reproducible build verification, channels, and open M28 gates
