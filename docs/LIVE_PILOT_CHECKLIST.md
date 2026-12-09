# M44 live pilot checklist (not enabled)

These are two separately approved tests, with synthetic records only. Current evidence is a fixture-backed connector and a loopback-only read adapter; neither is an enablement decision. Record who authorized the scope in a private channel, not in the repository. Never paste passwords, tokens, private URLs, screenshots of records or private network details into issues, logs or chat.

## University connector

- Before starting: obtain an institution-authorized, dedicated test account and a narrowly scoped Web Services token. Have an independent reviewer check the proposed adapter's outbound destination enforcement and credential handling against [the connector rules](UNIVERSITY_CONNECTORS.md#security-privacy--authorization-gate). Keep the live path disabled until both are done. No browser sign-in automation or campus credentials outside the approved UI.
- In an isolated UniLens workspace, arrange one test course with one dated assignment and one course calendar event. Add an unconsented scope or out-of-scope fixture as a negative control. Save only the approved scopes, then explicitly sync. Confirm the test course and expected items appear once with the expected due/date values and the negative control stays absent. Repeat the same sync; counts and existing user state must not change.
- Disconnect in UniLens, then verify reconnect/sync cannot reuse the revoked credential and existing imports remain. The institution-side token owner revokes the test token separately. Stop on any unexpected destination, writes, expanded scope, or sensitive evidence in logs; disable the integration and notify the responsible owner rather than retrying.

## Private phone

- Before starting: approve the named disposable desktop and physical phone, private network, exact HTTPS origin, trust and rollback with the responsible owner. Review the [transport boundary](PRIVATE_TRANSPORT_REVIEW.md). Do not expose the ordinary desktop gateway or add public ingress, relays or fallback HTTP to make the test pass.
- In a disposable account, confirm access is off before explicit enrollment. Pair only the chosen phone. Verify it reads only the selected account's limited test records, with a second account as a negative control. Test network loss/reconnect, manual refresh and quiet-hours behavior. Treat local in-app behavior and actual OS-delivered notifications as separate checks; the read-only pilot does not enable push.
- Revoke the device while it is online and verify the next read is denied. Disable access, verify new reads still fail and desktop work continues, and verify any remaining pilot listener is shut down. Delete only the synthetic workspace and pilot material by the agreed disposal procedure; preserve no credentials or private record contents.

## Report

For each pilot capture commit, candidate digest, broad environment, approved scope category, observation (pass / blocked / fail), cleanup outcome and remaining limits. Record only counts and synthetic status observations. Leave the milestone open if an external authorization, trust assumption or cleanup result cannot be verified.
