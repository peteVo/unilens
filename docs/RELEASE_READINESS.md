# December 2026 local release checkpoint

This checkpoint covers UniLens on a single computer, with Ollama optional and academic records stored locally. The product and operations guides describe the full workflow and its limits. [Current status](CURRENT_STATUS.md) · [Local operation](LOCAL_USE.md) · [Roadmap ledger](../PLANS.md)

## Changes for local users

- UniLens adds a module Library, original PDF revisions and page annotations, saved translations and page-mapped export. The Assistant and exercise tutor link their evidence to original pages. Local inference and OCR require the corresponding optional models; the app handles unavailable providers. [Library](LIBRARY.md) · [Assistant](ASSISTANT.md)
- Study adds editable cited flashcards, quizzes and scheduled review. Exams indexes authorized past exams by exact original PDF revision, grades practice quizzes and plans revision from observed gaps. Concepts links topics to saved evidence, offers a full relation table and requires explicit opt-in for cross-module scope. [Study](STUDY.md) · [Past exams](STUDY.md#past-exams) · [Concepts](CONCEPTS.md)
- Linux and Windows have documented local runner setup and verified backup tooling. The application preserves the existing runtime and record identifiers. [Local operation](LOCAL_USE.md) · [Recovery and updates](RECOVERY_AND_UPDATES.md)

## Local verification

| Area | Evidence on this checkpoint |
|---|---|
| Arch Linux / ThinkPad | Node 24.13.0 and pnpm 11.25.0 with a frozen lockfile. Strict TypeScript/Vite, 181 automated tests and 43 Chromium scenarios passed. One Windows-specific test was skipped. Fresh local Wrangler applied all 20 migrations. |
| Hosted checks | The workflow runs Node 24 and Chromium on Windows and Ubuntu. Workspace signup and recovery use their own local server invocation so they exercise the normal rate limit with a fresh allowance. [Checks workflow](https://github.com/peteVo/unilens/actions/workflows/ci.yml) |
| Windows hardware | Physical Windows checks remain outstanding. Prior Windows Edge observations remain dated in the [validation history](VALIDATION.md). |
| Dependencies | The first registry audit found 30 advisories. Updates to Hono, the MCP SDK, Vitest, Wrangler and its peer types, and compatible transitive fixes reduced the resolved lockfile to zero known advisories. `pnpm peers check` passed. |
| Security and privacy | Internal review checked session middleware, origin checks, module and evidence ownership, cross-module opt-in, read-only MCP scope, bounded inputs and backup integrity. API regression tests check foreign-account GET, create, update and delete behavior, wrong-origin writes and preserved citations. [Security boundaries](SECURITY.md) |
| Accessibility | Chromium covered skip navigation, modal names, mobile Escape, narrow layout and EN/DE/VI workflows. At the 200-relation limit, the named table exposed all rows and the last row's edit control worked by keyboard at 1440 and 390 CSS pixels without whole-page horizontal overflow. |
| Performance | With a mocked API and 200 relations, five Chromium runs per width reached the full Concepts table in a median of 98 ms at 1440 px and 113 ms at 390 px, measured from keyboard activation. The diagram showed 20 of 400 topics. The main JavaScript bundle is 742.45 kB minified and 222.60 kB gzipped, above Vite's default chunk-size advisory. |
| Migration and recovery | On an upgrade from 0019 to 0020, the native Worker preserved the synthetic relation ID, module, version and citation. Both backups verified. Separate restored copies passed SQLite integrity and foreign-key checks. The pre-upgrade Worker signed in and opened the original relation from the restored 0019 snapshot with its matching secrets. |

## Update and rollback

Before a local update, verify a full backup with the matching secrets. Use `pnpm install --frozen-lockfile`, `pnpm test`, `pnpm build` and `pnpm db:migrate` as described in the update guide. Migration 0020 preserves existing relation IDs and captures the linked Study evidence as it appears during the upgrade. [Recovery and updates](RECOVERY_AND_UPDATES.md) · [Concepts](CONCEPTS.md)

A schema rollback uses the matching pre-upgrade application and full backup. Stop the local runner and servers and preserve the current database and secrets before restoring the older database and its matched secrets. The restored workspace reflects the snapshot time. [Local operation](LOCAL_USE.md)

## Remaining release gates

Public hosting, independent security and screen-reader testing, Windows hardware, real model quality, physical notification delivery and elapsed daily backup rotation require separate evidence. Hosting remains subject to the documented Free-plan CPU limit. University and provider integrations retain their existing consent and coverage limits. [Security](SECURITY.md) · [Free hosting](FREE_HOSTING.md) · [Local acceptance](LOCAL_ACCEPTANCE.md)
