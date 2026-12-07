# UniLens — developer setup and implementation reference

These instructions are for contributors, **not ordinary students installing a desktop package**. Start with [AGENTS.md](../AGENTS.md), [HANDOFF.md](../HANDOFF.md), [PLANS.md](../PLANS.md), and [the orchestration protocol](ORCHESTRATOR.md). This guide retains the earlier README's web/local-runner setup and feature inventory for reference. Phase III supersedes stale acceptance or deployment statements; inspect actual source and scripts before using them.

## Native desktop development and candidate builds

Use Node.js 24 and pnpm 11.25.0. Install dependencies with the frozen lockfile. Inspect apps/desktop/package.json and [DESKTOP_ARCHITECTURE.md](DESKTOP_ARCHITECTURE.md). Use the actual package scripts for native desktop build/test/launch and packaging. Current candidate targets are AppImage/DEB on Linux and NSIS/portable on Windows. The desktop-candidates GitHub workflow is the native Windows build path when no Windows machine is available locally. Do not treat a cross-build or extracted payload as clean-system installation evidence. Use separate synthetic profiles for tests; never overwrite a personal workspace.

Phase III requires green local and hosted regression checks, actual current-commit package artifacts with hashes, installed smoke tests, and traceable acceptance evidence. [Release checklist](RELEASE_CHECKLIST.md) and [defect ledger](DEFECTS.md) describe the active gates.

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

Clone or copy the repository, install Node.js 24 and pnpm 11.25.0, then follow the setup above to create **new local** `.dev.vars` secrets and apply migrations. Do not copy `.wrangler/` or `.dev.vars` from this machine as part of a source checkout; local records, account credentials, feed encryption keys and backups are private operational data. To move an existing workspace, use the verified recovery process in [Local use](LOCAL_USE.md) and [Recovery and updates](RECOVERY_AND_UPDATES.md), preserving the matching database and secrets together. Reconnect local course folders on the new computer. See [Current status](CURRENT_STATUS.md) for supported environments and known gaps, [Architecture](ARCHITECTURE.md) for the code map, and [Decisions](DECISIONS.md) for design constraints.

The logged-out view is a clearly labeled, read-only sample workspace. Sign in → **Create an account** opens an empty personal workspace. This is a UniLens account, separate from RWTH SSO. Do not reuse your RWTH password.

For daily Linux or Windows use, the local runner serves the finished build, checks connected feeds every 30 minutes while the computer is awake, and keeps seven verified daily backups. Sources and Settings show its current status. The [local operation guide](LOCAL_USE.md) explains Linux account setup, optional user service startup and the Windows sign-in shortcut. `pnpm start` serves the finished app and API manually. `pnpm dev` serves live development sources. Use `pnpm local` for automatic checks and backups.

## Historical implementation inventory (verify against current source and acceptance ledger)

- The module Library keeps original PDFs, revisions and page links. Read the original alongside a saved EN/DE/VI translation, use local OCR for image-only pages, or print a PDF with the original images and translated text. See [Module library](LIBRARY.md).
- Practice with cited flashcards and quiz cards, scheduled reviews, and topic recall estimates. See [Study](STUDY.md).
- Index authorized past exams by original PDF revision, grade mock exams from quiz cards, and plan revision from observed topic gaps. See [Exams](STUDY.md#past-exams).
- Connect topics to cited evidence and view prerequisites within or between modules. See [Concepts](CONCEPTS.md).

- Local course Q&A in Assistant: save a module's PDF text or pasted material, ask questions through Ollama and inspect supporting quotations/page references. Account/module isolation, duplicate uploads, explicit unsupported answers and engine failures are handled. No AI API charge. Mapped folders from the official RWTH downloader supply new/changed PDFs automatically, with unavailable-file coverage and dates offered for review. See [local assistant setup and limits](ASSISTANT.md).

- App-wide reading-desk redesign with 17px body text, 16px controls and supporting sizes of at least 14px, self-hosted English/German/Vietnamese font subsets, light/dark themes and mobile layouts. See the [UI revamp plan](UI_REVAMP_PLAN.md).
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
- Configurable foreground reminders (1 hour to 1 week), deadline-change alerts with old/new dates, EN/DE/VI notification text, explicit permission/failure status, immediate test alerts, Berlin quiet hours and per-browser duplicate suppression with two-tab coordination where supported. Clicking an alert opens its item. See [reminder behavior](REMINDERS.md). **Keep UniLens open; no background Web Push yet.**
- PWA manifest, PNG installation icons, service worker and offline app shell. **Private records are not cached for offline reading.**
- Eleven official-SDK MCP tools reading the same API, including undated next actions, with revocable, expiring, read-only tokens.

Completing a task here **does not submit it to Moodle**.

Settings also provides a validated, previewed restore of missing records from a UniLens or htwr-gobbler JSON export. Existing records remain unchanged. Calendar identities survive reconnection and new dates require review. See [recovery and updates](RECOVERY_AND_UPDATES.md) for full backups and the Linux and Windows update procedures.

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

See [app completion roadmap](NEXT_STEPS.md), [validation](VALIDATION.md), [integration research](INTEGRATIONS.md), [deployment](DEPLOYMENT.md), [security](SECURITY.md), [MCP setup](MCP.md), and [implementation plan](IMPLEMENTATION_PLAN.md).

## Historical web/local-runner limits (verify against current code)

Calendar checks cover **published calendar entries only**. They do not establish that every exercise PDF, announcement or submission was checked. Full Moodle REST access through RWTH SSO/MFA has not been established. UniLens’s own direct course discovery, university email, Dynexite, Google Calendar writes and background push are not implemented. The official RWTH downloader can supply local course folders automatically; see [Assistant](ASSISTANT.md) for mapping and optional Windows scheduling. Ollama provides local course Q&A.

Recurring iCalendar events and VTODO task calendars are rejected explicitly; export individual VEVENTs for now. Imports are bounded at 500 events and 2 MB. Missing entries in a rolling export are retained because absence does not reliably prove deletion; explicit cancellations are dismissed. File imports have no automatic polling. Feed freshness is considered current for one hour, so larger installations with more than 10 feeds can show stale checks until a later cron run.

The manual document-date review supports text PDFs under 10 MB, at most 20 pages and 20,000 characters. Manual Assistant uploads support 200 pages and 500,000 text characters. Connected folders support PDFs up to 50 MB/2,000 original pages, with resumable extraction and bounded material parts. Scanned pages use local `glm-ocr:latest` through Ollama with Windows native rendering or Poppler and util-linux on Linux. Qwen3 remains the question-answering model. OCR text, citations and date suggestions are marked for checking against the original, especially handwriting and formulas. Local parsing recognizes dates like `Abgabe bis zum 20.10.2026 um 16:00 Uhr` and `Anmeldung bis 22. Oktober 2026`. Other formats and relative dates can be missed. Impossible or ambiguous DST times are skipped. Empty results do not prove there are no deadlines. Originals remain in the connected folders. The optional external AI date extractor requires separate operator configuration and explicit consent and may incur provider charges. See [Assistant setup and limits](ASSISTANT.md).

Approved staging is deployed with synthetic test records only. Native CPU measurements exceed the Workers Free allowance, so personal migration and scheduled checks are stopped pending a hosting decision; see [deployment evidence](DEPLOYMENT.md). Authentication includes protected sessions, recovery keys, tenant checks and edge throttling; email ownership verification and a full external security assessment remain release work. Foreground reminders require a confirmed deadline with a known time.

