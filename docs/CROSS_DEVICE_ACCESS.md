# UniLens — Optional Private Cross-Device Access (M24)

UniLens is **local-first with the desktop workspace as the single authoritative source of truth**. Cross-device mobile PWA access is completely optional and **off by default**.

## Default Posture & Security Boundaries

- **Off by default:** `PRIVATE_SYNC_ENABLED` is unset, loopback (`127.0.0.1`) is the only bound interface, and `/api/device-sync` returns `503`.
- **No public exposure / no mandatory hosted service:** `validatePrivateNetworkProfile` rejects `0.0.0.0`, `::`, plain `http://` on non-loopback hosts, and public CIDR allowlists.
- **Desktop transport is not available yet.** The desktop gateway is reserved for the app. Do not forward its internal port or expose its access key. An eventual opt-in private HTTPS entry point must be reviewed separately and expose only the paired-device surface, not the desktop gateway.

## Per-Device Pairing & Revocation

1. On the authoritative desktop session, **Settings → Paired devices** lists and revokes devices. If private sync is already enabled, it can also create a time-limited, read-only token. `POST /api/devices/pair` rejects issuance when sync is disabled and otherwise returns a random 256-bit `uld_...` bearer token once (`Cache-Control: no-store`). The screen keeps it only until the user dismisses it or leaves; it does not persist the token in browser storage.
2. SQLite stores only the SHA-256 `token_hash` in `paired_devices` (max 10 active devices per account, TTL 1–90 days).
3. `POST /api/devices/:id/revoke` immediately invalidates a single lost or retired device without interrupting other paired devices or primary sessions; `POST /api/devices/revoke-all` revokes all devices immediately.
4. Read-only MCP Bearer tokens cannot manage or pair devices (`403`).

## Read-Only Sync, Reconnect & Quiet-Hours Notification Dedupe

- Paired devices can page change records through `GET /api/device-sync?after=0`, then send the last processed response’s `change_page.after` until `has_more` is false. A subsequent poll resumes from the same cursor. This sequence is account-scoped and does not rely on clock timestamps. The legacy `since` parameter cannot be combined with `after`. Use bearer-authenticated `GET /api/device-sync/snapshot?kind=courses` and `?kind=items` separately to read the current workspace in pages of 100. Pass each previous page’s `next_after` as `after` until it is null. Each page is a live read ordered by stable ID, not a transaction spanning requests; start a fresh read to pick up concurrent edits or inserts. Snapshot and change cursors are not interchangeable. Paired clients acknowledge delivered notifications via `POST /api/device-sync/ack`.
- `device_sync_acks` (bounded to 500 keys per device) prevents duplicate alerts across offline reconnects and app restarts.
- Quiet hours from `reminder_preferences` (`Europe/Berlin`) defer approaching deadline notifications cleanly (`deferred_quiet_hours`), with equal start/end times pausing all automatic alerts.

## Read-only browser preview

An authenticated desktop user can open **Settings → Open read-only phone preview**. This only tests the UI at the same UniLens address; it does not connect a phone or enable networking. On an already authorized same-origin endpoint, paste the token into the masked field to page through courses, dated items, or changes. Changes use a separate bounded bearer-only response so the preview need not fetch the older combined workspace payload. The preview does not use account cookies, store records or tokens across reloads, edit coursework, or send notifications.

## Verification Status

- Verified on ThinkPad Linux with synthetic profile validation, pairing/revocation, offline reconnect cursors, notification dedupe, and quiet-hours tests (`tests/cross-device.test.ts`).
- Actual physical phone-to-desktop TLS/private-network verification requires owner hardware and explicit authorization and remains tracked as an open external gate.
