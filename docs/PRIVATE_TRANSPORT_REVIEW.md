# D009: private phone access without exposing the desktop gateway

**Decision proposed:** keep remote access off. Develop a separate, read-only paired-device entry point; do not forward the desktop gateway. This review is not an implementation, an independent security sign-off, or approval to enable access on a host.

## What exists today

[The native gateway](../apps/desktop/server.mjs) binds to loopback and checks the expected Host and an app-only access key. It serves the desktop UI and application API, not a phone API. [Settings](../apps/web/src/PrivateDevices.tsx) can list and revoke devices while sync is off, and issue expiring credentials when enabled. Pairing alone does not enable networking. [The preview](../apps/web/src/PrivatePhone.tsx) uses same-origin, bounded reads without account cookies. It is not a private phone connection.

Forwarding the gateway would give a network intermediary the authority needed to reach desktop-only surfaces. Filtering that gateway by URL would make future desktop routes part of the security boundary. **Reject it**, including schemes that inject its access key upstream. The broader shared-account PWA described in [earlier design notes](CROSS_DEVICE.md) is not the scope of this pilot.

## Proposed boundary

- **Authority and consent.** The desktop remains authoritative. Its owner separately enables one reviewed private HTTPS origin, then issues a per-device token in the authenticated desktop session. Show who can reach that origin and how to disable it before consent. No discovery, automatic exposure, hosted relay or fallback to public HTTP. Disabling access must stop remote reads without disabling local work or revocation; require fresh pairing before a disabled pilot resumes.
- **Small surface.** Serve a dedicated inert phone shell and its fixed assets, not the desktop SPA or a general static-file handler. Only the bounded course/item snapshot and ordered change reads are eligible. Admit their exact GET operations and documented cursor parameters; project only the fields needed by the phone. No generic API forwarding, combined legacy sync response, account cookies/login, documents, files, setup, admin, IPC, backups, mutations or alert acknowledgements. A token with alert scope gets no additional operations here.
- **Every read is authenticated.** Reuse the [device authorization rules](../apps/api/cross-device.ts): resolve the bearer token by its stored hash; check server-side expiry and revocation and derive workspace ownership from that device, never from a client-supplied account. Do not send desktop credentials to the phone or the intermediary. A leaked device token is usable until revoked or expired; neither TLS nor private addressing removes that risk.
- **Transport and privacy.** Require the selected private network, valid TLS and exact host/origin. A [profile passing validation](../packages/core/cross-device.ts) is not proof of network isolation or peer identity. Trust proxy assertions only from the specifically trusted peer; never infer trust from arbitrary forwarded headers. No redirects, permissive cross-origin reads, cache of private responses, service-worker persistence or credential-bearing URLs. Return generic failures. Exclude authorization headers, cookies, record content and private cursor values from logs, traces and analytics.
- **Offline behavior.** No background polling, offline writes, cached private pages or queued delivery. Check for changes only on request. On disconnect, reload, failed verification or terminal auth error, clear private state and ignore late responses. A device already showing a page cannot learn of remote revocation while offline: revocation denies subsequent reads, not retroactive erasure of a screen.

## Acceptance before enabling a host

| Gate | Evidence required |
|---|---|
| Default-off and route policy | **Synthetic, no listener:** an in-process policy test shows no access when disabled; only the fixed shell/assets and two bounded GET operations can pass when enabled. All other methods, paths and unsupported query forms are denied without invoking desktop APIs. |
| Identity and data limits | **Synthetic, native SQLite:** two accounts, distinct devices, expired and revoked tokens, and cookie-only clients. Each successful page contains only that workspace’s allowed fields, within row/byte bounds; malformed and stale cursors cannot cause cross-account reads. No remote operation changes workspace records. |
| Browser and lifecycle | **Synthetic, browser:** fixed-origin reads without cookies, redirects or referrers; no private cache or stored token. Check page-size/time limits, late responses, disable/re-enable, explicit re-pairing, and failure messages. Verify synthetic credential markers and content are absent from captured diagnostics. Existing [preview](../tests/e2e/private-phone.spec.ts) and [API](../tests/cross-device.test.ts) tests are partial evidence, not ingress tests. |
| Host/network trust | **Deferred:** nominate host, private network, TLS termination, certificate validation, trusted intermediary (if any), and who operates each. Review the concrete design and rollback/off switch before asking the owner to enable a pilot. Address range and HTTPS alone are insufficient evidence. |
| Physical phone | **Separate owner authorization:** named devices, private network and synthetic account only. Demonstrate pairing, bounded reads, loss/reconnection, revoke and shutdown; confirm no public exposure or change to the desktop gateway. No real academic records needed. |

**In-process checkpoint:** the [classifier](../apps/desktop/private-read-policy.ts) and [adapter](../apps/desktop/private-read-adapter.ts) implement an isolated allow/deny and projection contract with [synthetic fixtures](../tests/private-read-adapter.test.ts). Neither is bound to a listener or wired to the desktop gateway. A listener, deployment, persistent mobile credentials, third-party push and lock-screen notification delivery each remain out of scope. Existing quiet-hours and dedupe logic is not evidence that a phone received an alert.


### Local TLS rehearsal

`node --import tsx tests/manual/private-read-tls.ts` (native SQLite and local OpenSSL 3+) tests the in-process adapter through a disposable port on `127.0.0.1` with uniquely generated test trust. It verifies refusal of untrusted certificates, default-off denial, authorized projection and denial after revocation. No account data, key or listener is retained; there is no campus, phone, shared gateway, or production trust in the test. This is complementary evidence before selecting a reviewed pilot host, not a way to serve the phone preview.
