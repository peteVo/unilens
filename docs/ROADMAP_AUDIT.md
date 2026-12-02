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
