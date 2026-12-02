# Optional cross-device access and notifications

The local Linux and Windows profiles bind to loopback. The optional cross-device profile would keep one authoritative workspace and give a phone and laptop authenticated access over HTTPS. Both clients would use the same server-side records and normal account permissions. Disconnected clients could open the existing offline shell. There would be no offline queue of private edits in the first profile.

## Trust boundary

An operator would explicitly enable a reviewed private HTTPS endpoint on a trusted host or private network. Keep the internal server, inspector, runner configuration, backup directories, and operator routes on loopback. The external route would expose only the compiled PWA and public application API. Configure one exact external write origin and verify the external scheme and host at the application boundary. Trust forwarding headers only from the selected proxy. Require valid TLS, secure session cookies, rate-limited sign-in, closed registration for a private pilot and the existing per-account checks for every record, document and original-page request. Session renewal and revocation must still apply to each device. Never derive paths from browser-supplied local filenames or expose private file URLs that outlive authorization.

Synchronization within this profile means reading and writing the same database. Retain the current account and calendar identities and keep full database backups beside their matching secrets on the operator's host. Client refresh shows new records when connectivity returns. A separate replication protocol would need an explicit conflict and deletion policy, device revocation, encrypted backups and tests for interrupted uploads and concurrent edits.

## Notification paths

The runner can check sources while the browser is closed. Foreground browser notifications depend on an open app and the device's permission. An optional background Web Push design would use per-account, per-device subscriptions with explicit browser opt-in and a Settings remove action. Store subscription credentials as private data, exclude them from record exports and clear a device subscription after expiry or revocation. Queue confirmed, timed deadline events with a stable idempotency key and short expiry. Send a generic lock-screen message by default and open the same-origin item only after account authorization. Honor Berlin quiet hours and recheck completion, updated deadlines and account/device revocation before retrying. Keep failures visible and avoid re-sending a stale warning after downtime.

Push providers receive connection metadata and an encrypted message. Operator and user consent must precede any external delivery. An OS-local notifier on the same host could serve a closed desktop browser without a push service. It would have its own opt-in and would only reach that host while it can run. [Web Push protocol](https://www.rfc-editor.org/rfc/rfc8030.html), [Web Push encryption](https://www.rfc-editor.org/rfc/rfc8291.html).

## Acceptance before enabling either profile

| Gate | Required evidence with synthetic records |
|---|---|
| Network boundary | Verified HTTPS, exact write origin, unauthorized and cross-account requests denied, runner and inspection endpoints inaccessible from the phone and proxy, private responses absent from caches. |
| Shared records | Real desktop and phone sign-in, stable record IDs and updates across both, expired/revoked access rejected, harmless disconnect/reconnect, origination and job states visible. |
| Recovery | Back up and restore to a separate profile with matching keys, compare record IDs and ciphertext readability, confirm stale sessions and subscriptions can be revoked. |
| Background notifications | Real closed-browser and device permission tests, deduplication across retries, quiet hours, changed/cancelled item, opt-out, expiration and outage behavior. |
| Operator approval | Explicit host and networking scope, retention and backup responsibilities, approved external traffic and published quota or cost limits. |
