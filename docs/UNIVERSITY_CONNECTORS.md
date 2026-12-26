# UniLens — University Integration Framework (M23)

UniLens treats university data integration as **read-only, consent-gated, transparent, and revocable**.

## Checking a synthetic Moodle connection

Live sync is disabled. Use the synthetic browser journey in `tests/e2e/university-journey.spec.ts` to exercise **Sources → University connections**. Never enter real university credentials in the fixture.

1. Choose Moodle and consent to identity and enrolled courses. Calendar events and assignment deadlines are separate opt-ins.
2. Save and review the selected permissions on the connection card. Saving makes no upstream request.
3. Choose **Sync Moodle**. A missing scope response or upstream warning leaves a gap notice on the card across reloads. A successful retry clears it. Courses and deadlines from previous imports remain available.
4. Choose **Disconnect** to revoke access and erase stored credentials. Imported records remain in the workspace.

## Supported Connector Types

1. **Generic & Institution HTTPS Calendar Feeds (`ics_calendar`)**
   - Strict HTTPS on port 443 only; blocks HTTP, embedded URL credentials, loopback/private/link-local hosts, raw IP literals, and HTTP redirects.
   - Institution allowlists (e.g., `rwth-aachen` -> `moodle.rwth-aachen.de`) prevent misdirected credentials.
   - A successful sync imports calendar items into the workspace and attributes them to a dedicated Sources entry. Repeated syncs update by event UID without duplicates; overlaps with another source are skipped. The feed URL and upstream event URLs are not copied to workspace items.
   - From **Sources → University connections**, provide a name and a private calendar URL, explicitly allow read/import, then choose **Save calendar connection** followed by **Sync calendar**. Use **Disconnect** to revoke credentials without removing imported events. When live sync is disabled, use the existing calendar-file import instead.
   - Always reports `partial` coverage: calendar feeds cover published events only, not course PDFs, announcements, submissions, or grades.

2. **Local Read-Only Course Folders (`local_folder`)**
   - Maps local course folders read-only via the desktop library or local runner without modifying user files or sending network requests.

3. **Approved Moodle Web Services REST API (`moodle_api`)**
   - Targets only `/webservice/rest/server.php` over HTTPS using `POST` body parameters (never putting `wstoken` in query strings or logs).
   - **Strict read-only function allowlist**:
     - `core_webservice_get_site_info`
     - `core_enrol_get_users_courses`
     - `core_calendar_get_calendar_events`
     - `mod_assign_get_assignments`
   - Any write, coursework submission, exam registration, or unapproved function is rejected by `assertReadOnlyMoodleFunction`.
   - Course import needs consent for both site information and enrolled courses. It uses only the token owner's ID returned by Moodle, requests no enrollment count, and imports up to 200 courses per response. Existing records and local edits are retained during sync and revocation. In **Sources → University connections**, select **Moodle**, enter an approved HTTPS Web Services URL and a personal read-only token, and select any optional calendar/deadline permissions. Confirm the read-only consent, save the connection, then choose **Sync Moodle**; **Disconnect** revokes credentials and retains imports. With consent for assignment metadata and enrollment, dated assignments become workspace deadlines only for the courses returned by the token owner’s enrollment lookup. Due dates can update without resetting completion; unseen entries are not deleted. With consent for course calendars and enrollment, visible events for enrolled courses are imported with start and optional end times. The import excludes hidden, site, personal, category and group events. Assignment calendar echoes are skipped because assignment metadata provides the deadline.

## Security, Privacy & Authorization Gate

- **No SSO bypass or portal scraping:** UniLens never automates institutional login forms, stores university passwords, or scrapes HTML portals.
- **Explicit user consent:** Creating any connector requires `consent: true` with explicit read-only scopes recorded in `university_connectors.consent_given_at`.
- **Encrypted at rest, never re-displayed:** Connector URLs and personal API tokens are encrypted with AES-GCM using `FEED_SECRET` (`endpoint_enc`) and are never returned by `GET /api/connectors`.
- **Immediate revocation:** `POST /api/connectors/:id/revoke` wipes `endpoint_enc = NULL`, sets `revoked_at` and `last_status = 'revoked'`, and blocks further syncs while keeping previously imported academic records intact.
- **Live access remains unverified and off.** The former `ENABLE_LIVE_CONNECTORS` flag no longer enables requests. With no explicitly supplied adapter, connector sync returns `503`; imported records, revocation and manual calendar import remain available. URL validation, blocked redirects and fixture tests do not establish that production connections stay within an approved destination. Complete an independent review of outbound destination enforcement before requesting any live enablement. Automated connector tests use only synthetic upstream fixtures (`CONNECTOR_FETCH`).
- **Stale & partial coverage notices:** Every connector reports `coverage.covered`, `coverage.not_covered`, and `coverage.stale` (>24h since `last_sync_at`, never checked, or revoked).
