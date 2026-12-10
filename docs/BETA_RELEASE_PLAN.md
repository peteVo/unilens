# UniLens: offline-first beta release plan

**Preparation scope fixed on 10 December 2026; distribution still unapproved.** Prepare the smallest useful beta: x64 Windows 11 via a signed per-user NSIS installer and x64 Ubuntu 24.04 via DEB. A student should be able to install without developer tools, create a local workspace, use courses/tasks/calendar and PDF originals offline, and restore a verified backup. Advertise only tested behavior. The [overnight unsigned build and its exact CI](CANDIDATE_EVIDENCE.md#overnight-reminder-fix-development-build-not-the-selected-download-above) give us a baseline, not a release artifact or clean-device pass.

**Not on the beta critical path if omitted from distribution and claims:** Windows portable, mounted AppImage, other Linux distributions, live Moodle and phone pairing, unverified model features and automatic updates. Keep unverified integrations off and manual updates explicit. Existing M42–M45 full acceptance remains in the [broader plan](RELEASE_ACCEPTANCE_PLAN.md); postponing a target does not mark its acceptance passed. If portable or AppImage must ship in the beta, bring its normal-launch tests back onto the critical path before candidate freeze.

## Gates in order

| Gate | Owner | Evidence required to move on |
| --- | --- | --- |
| 1. Freeze scope | Pete approves; development lead prepares | Two installer targets and manual updates are fixed for preparation (see below). Audience, support ownership and distribution consent are required before the actual pilot. No new features after freeze unless required for security, data integrity or installation. |
| 2. Establish publisher and distribution trust | Pete approves signing identity/key custody and license direction; lead prepares verification | Produce versioned candidates from a pinned, green source revision. Verify the signed Windows installer and native binaries as applicable, timestamp and publisher identity; record final post-signing hashes. Verify the approved authenticity mechanism for the DEB and published manifest, not just a bare checksum. Retest the exact final files; don't bypass OS warnings. No signer setup, expense or publication without separate approval. |
| 3. Prove ordinary use and recovery | Lead coordinates approved clean Windows/Ubuntu test systems | Standard-user graphical first run with ordinary OS protections and no developer tools. Check offline setup and local sign-in, course/task workflow, file-calendar preview and confirmed import, PDF open, reminder behavior as advertised, keyboard and screen-reader access for install/setup/core, and backup/restart/restore. Rehearse manual update from a supported earlier build, uninstall without deleting data unexpectedly, and a documented return-to-older-version recovery in a separate profile. Record OS, exact digest, result and limits; a hosted smoke alone doesn't count. |
| 4. Clear review and handoff | Independent reviewer reviews; lead remediates; Pete approves license/release terms | Review installed targets for security, privacy, accessibility and recovery risks. Build and reconcile a release component inventory and third-party notices against those exact packages; the [partial output](PARTIAL_CANDIDATE_BOM.md) isn't clearance. Close release-blocking findings and retest changed bytes. Prepare beta notes, a support/privacy contact route and clear manual recovery/update steps. Start this in parallel with signing and clean-machine setup once reviewer scope and sharing are approved. |
| 5. Go/no-go and staged distribution | Pete approves the exact files and audience | All in-scope gates passed, final hashes unchanged, no unresolved security/data loss/install/recovery blockers, and a named support/rollback owner. Distribute first to a small approved group, with a pre-agreed stop rule (bad signature, broken install, data loss or privacy issue). If any of those happens, pause downloads, retain evidence, and direct testers to the verified recovery instructions. Wider publication is a separate decision after pilot feedback. |

## Supported beta setup

| Target | Offered once accepted | Out of scope |
| --- | --- | --- |
| Windows 11 x64 | Timestamped signed per-user NSIS installer; normal launch under unchanged safeguards | Portable EXE, older Windows, ARM |
| Ubuntu 24.04 x64 | Authenticated DEB and explicit manual update | AppImage, other distributions, ARM |
| Both | Local workspace, courses and tasks, calendar-file import, managed PDF originals, manual backup and restore, and documented foreground reminders if they pass clean-system acceptance | Automatic updates, live Moodle, phone pairing and unverified model features; do not enable or advertise them for beta |

## Ready for the next gates

- [Two-target rehearsal](../scripts/beta-rehearsal.py): check an independently pinned candidate index and both platform ZIPs on Linux. It emits only the NSIS and DEB identity and checksums, explicitly unsigned and not authorized for publication. Verified against exact overnight candidate `29d64cf`; it does not create or sign an installer.
- [Device runbook](BETA_DEVICE_RUNBOOK.md): per-target pass/block worksheet for approved clean machines and final bytes. No device check has been run for this beta.
- [Trust and review handoff](BETA_RELEASE_TRUST.md): publisher/key custody, exact artifact evidence, reviewer brief and stop criteria. No reviewer has been contacted.
- [Draft release notes and pilot support handoff](BETA_PILOT_PACKET.md): instructions for later, not an invitation or publication.
- [Draft learner guide and sample files](BETA_PILOT_GUIDE.md) and [beta privacy notes](PRIVACY.md): a graphical local setup, examples and accurate limitations; not yet distributed.

## Current decisions

- **Approved for preparation:** the two installers, offline scope and manual updates. Only change code necessary to prepare or to fix an acceptance blocker.
- **Not approved:** the signer or key custodian, any payment, product license direction, actual device tests, reviewer contact, pilot recipients or distribution. Do not request private keys, payment details, passwords, or real coursework in chat.
- **Deferred by the owner:** signer selection, final release verification and device acceptance. Prepare the user materials and reviewer scope now; keep every deferred gate open. Do not ask the owner to supply a signer, test a device, contact a reviewer or distribute until they resume that scope.
