# UniLens — current handoff

Updated: **2026-12-09**. Verify Git state before resuming and preserve any newer work. The selected unsigned 0.2.0 package is from commit `4761daa`: [candidate run](https://github.com/peteVo/unilens/actions/runs/48414836910), [exact checks](https://github.com/peteVo/unilens/actions/runs/48414838314), and [verified download evidence](docs/CANDIDATE_EVIDENCE.md).

## Holiday readiness branch

D019 (4c7bdf3) checks connector consent before each request. D020 (738c353) rejects linked backup roots at creation, verification and legacy import. The same-writer review verified tenant isolation and atomic SQLite rollback. Independent review remains open.

From master `4e4cbda`, the branch exposes selected Moodle permissions (`d20c2c1`), preserves measured ELF types in partial BOM output (`acf663c`), checks deadline rollback and clean recovery (`c479ed2`), and simulates overnight reminders across two tabs (`9c60d21`). The Sources card (`d111650`) also retains gap warnings after reload. See PLANS.md for synthetic evidence. The selected candidate above predates these changes.

Next evidence requires reviewed connector networking, packaged component and license mappings for expanded inventory, and physical long-session and assistive-technology checks. Keep live access disabled.

## Current milestone status

Hosted or synthetic evidence is not the same as physical, real-user or production acceptance. The [historical audit](docs/ROADMAP_AUDIT.md#december-9-milestone-re-audit) remains a snapshot of the earlier baseline.

| Scope | Verified | Still open |
| --- | --- | --- |
| **M28–M31: readiness, repair, packaging and onboarding** | M29 targeted regressions, M30 unsigned four-target builds, M31 graphical onboarding and mock AI self-test. | M28 release acceptance and optional runtime onboarding on clean systems. |
| **M32: connectors and private device** | Synthetic ICS/Moodle import and revocation; local all-day import and editor checks across offsets; scoped read-only preview, isolated loopback TLS and silent quiet-hours/reconnect. Both features remain off by default. | Real institution, approved private network and physical phone pairing. No remote alert delivery. |
| **M33: trusted updates and recovery** | [Hosted Linux and Windows](docs/INSTALLER_UPDATE_ACCEPTANCE.md#verified-installed-schema-upgrade-and-independent-recovery) applied real schema changes, preserved the original PDF and restored old data in a separate older profile. Exact fixture test-key readiness passed without install authorization. | Production signing/key custody, a shipping trust channel/updater and real-user recovery. |
| **M34–M35: hardening and current candidate** | Unsigned installed DEB/NSIS and extracted AppImage smoke; synthetic accessibility and grounding; prior pinned DEB median 437 ms; updated guides. | Slow first launch, independently cold/physical performance, real model evaluation, independent review, mounted AppImage and Windows portable launch, clean-device acceptance. |
| **M36: release evidence** | Verified archives and all four package hashes, 13 selected Linux components and four installed Windows files. Byte-matched renderer, backend and PDF worker in the selected DEB. | Complete native/renderer inventory and license review for release; full SBOM not verified. |
| **M37: semester rollover** | Reversible course archive, archived Search and Tasks filters, retained coursework, separately confirmed archive of up to 20 courses, and explicit private term labels with a course-only filter. [Hosted 0031 upgrade and recovery](docs/INSTALLER_UPDATE_ACCEPTANCE.md#follow-up-verify-course-term-schema-0031) passed. | Term controls included in the selected candidate; no implicit archive or hidden deadlines. |
| **M38: long-session reliability** | Synthetic indexing restarts, explicit recovery of interrupted managed PDF reads, and foreground reminder deduplication across desktop port changes. | Physical suspend/resume, actual OS notifications and resource use over representative long sessions. |
| **M39: manual calendar preview** | Read-only preview counts proposed additions, changes and unchanged events; reviewed file/source requires separate confirmation and current-data revalidation. | Observed after actual DEB and NSIS installation; no live feeds. |
| **M40: local original integrity** | Explicit localized Library control checks one selected managed PDF or a complete restored SQLite original. Mixed or incomplete parts are inconclusive; mapped files are unsupported. | Managed-original path observed after actual DEB and NSIS installation. Legacy verified locally; no background scans or repair. |
| **M41: desktop backup retention** | Separate future daily/manual pools and cadence preserve the flat backups; seven daily and eight manual runs with real synthetic SQLite verified distinct recovery points. | Split and manual restore passed in [disposable DEB/NSIS](https://github.com/peteVo/unilens/actions/runs/48407592314). Selected DEB and NSIS proved separate manual/daily folders after restart and restored the exact manual copy. Clock isolation and recorded-vs-verified history were tested with synthetic native/browser fixtures. |

Read [GOAL.md](GOAL.md), [AGENTS.md](AGENTS.md), [orchestration](docs/ORCHESTRATOR.md), [defects](docs/DEFECTS.md) and the relevant [plans](PLANS.md). Continue safe independent work; real accounts, production keys, publication and physical devices require separate scope.

## Offline study additions

The [M46–M50 roadmap](docs/OFFLINE_STUDY_ROADMAP.md) tracks the Overdue filter (including dismissed/Berlin-day/320px wrapping checks), recovery-choice guidance (`e27f0b7`: pool convention, PDF/account counts, daily/manual timestamps, record-only restore clarity), loss-aware PDF export (`8107f84`: conservative table-row and logic-notation fallback), exact reference checks & no-AI fallback, and offline phone-preview clarity. These development changes do not reopen deferred release signing, clean-device checks or live integrations, and do not change the selected test downloads.

## Remaining acceptance outside disposable local testing

The active queue is [M42–M45: release acceptance](docs/RELEASE_ACCEPTANCE_PLAN.md). The owner has deferred device/live tests for now. Current offline improvements add repeatable release inventory, early update-metadata refusal before recovery, and a reminder opt-out race fix (D018). The overnight reminder fix passed [exact CI](https://github.com/peteVo/unilens/actions/runs/48433012743) and produced a [separately verified unsigned development build](docs/CANDIDATE_EVIDENCE.md#overnight-reminder-fix-development-build-not-the-selected-download-above). No existing default download was relabeled, and the hosted results do not close external acceptance. Independent local preparation can proceed without activating external gates.

- **Clean and physical systems:** the unsigned portable launch attempt stopped at [Windows SmartScreen](docs/WINDOWS_PORTABLE_ACCEPTANCE.md#separate-windows-pc-observation-2026-12-09); retest with an approved signed candidate. Run the normally mounted Linux AppImage on an explicitly authorized clean system. Confirm offline first run, cold startup, OS notifications/suspend and assistive technology; do not lower platform protections to obtain a pass.
- **Real integrations:** an authorized institutional test account, a reviewed connector adapter, and separately approved private HTTPS/physical phone pairing. Real model evaluation needs an approved model, hardware and permitted records. Hosted fixtures do not establish these results.
- **Release:** owner-approved signing/key custody, trusted update channel, independent security and license review, complete release inventory, and explicit publication approval. Candidate checksums and labels do not establish publisher trust.

## Earlier development checkpoints

### M32 calendar checkpoint (2026-12-09)

The first M32 slice imports ICS events into workspace items with a dedicated source, stable identity, cross-source deduplication and consent checks at commit time. Sources can resync or revoke after initial API sync; revocation preserves prior records. On omarchy, Node 26.13.1 and pnpm 11.25.0: `pnpm build` passed, `pnpm test` passed (219 passed, 1 skipped, 37 files). Exact-commit hosted CI and graphical first-sync are not yet verified. Next: finish connector setup UI, course mapping and Moodle ingestion using synthetic data, then private device access.

### M32 calendar setup checkpoint (2026-12-09)

Sources now has a consent-gated university calendar form, first sync, retry, and disconnect. Disabled environments explain the policy and still support file import. On omarchy, `pnpm build` and `pnpm test` passed (219 passed, 1 skipped); the two Chromium browser tests passed with a synthetic API. This is not a live upstream, packaged desktop, or physical-device result. Prior import commit `7c0427d` passed [Windows and Ubuntu Checks #112](https://github.com/peteVo/unilens/actions/runs/48300404455); setup commit CI is separate. Next: derive stable Moodle course/event/assignment mapping and build fixture-backed import without enabling live access.

### M32 Moodle course import checkpoint (2026-12-09)

Moodle's consented course scope now adds owned workspace courses using the token owner's Moodle identity. Per-account, per-site course IDs make retry and reconnect idempotent and preserve local edits. No credentials or Moodle user ID are stored in the course rows. Fixtures verify a missing consented identity makes no enrollment call, malformed input writes nothing, revocation retains courses, and separate accounts get separate records. `pnpm build`, full `pnpm test`, and `git diff --check` passed. Next safe slice: map Moodle calendar items/assignment deadlines to owned courses and design the optional Moodle setup UI. No live university requests were made; exact-commit hosted CI is separate.

### M32 Moodle assignment deadlines checkpoint (2026-12-09)

The assignment scope sends only course IDs returned by the consented token owner's enrollment lookup, then imports dated assignments as workspace items with stable per-account/site identity and source provenance. It skips unowned/undated rows, retains earlier records on partial results, preserves completion on due-date updates, and blocks writes if consent is revoked before commit. No live university requests were made. Next: map Moodle calendar events alongside assignment deadlines without duplicate task entries, then finish the Moodle setup UI. Private device transport and the owner-only gates below remain open.

### M32 Moodle course calendar checkpoint (2026-12-09)

Moodle calendar sync requests only courses from the consented enrollment lookup. It imports visible, non-group course events with stable IDs and an end time when supplied. Hidden, personal, site, group, category and unowned events are excluded. Assignment-module echoes are skipped because the assignment scope owns those deadlines. Builds and tests use synthetic data only. The previous deadline commit `f69e036` passed [Windows and Ubuntu checks](https://github.com/peteVo/unilens/actions/runs/48309832818). Next: graphical Moodle token setup and opt-in scope selection, then private device access without changing the existing security gates.

### M32 Moodle setup checkpoint (2026-12-09)

Sources → University connections supports graphical Moodle setup with a masked, non-redisplayed token, explicit course access consent and optional calendar/deadline scopes. The user initiates first sync separately and sees partial results; disconnect retains earlier imports. The build, 220 unit tests (1 skipped), and 3 synthetic Chromium workflow tests passed on omarchy. No live university requests were made. Next: D009, first eliminate dropped paging results and build a synthetic pairing journey before designing any network listener. Keep private access off by default.

### M32 private-device change paging checkpoint (2026-12-09)

The optional read-only device endpoint now supports `after=0` and per-workspace sequence cursors. It pages by insertion order without skipping equal timestamps, reusing a deleted cursor, or exposing another account's records. The legacy timestamp query still works; future clients should use `change_page.after`. Verified on omarchy with 407 synthetic changes (including timestamp ties), native desktop contract tests (8 passed), the full unit suite (220 passed, 1 skipped), build, and the complete migration chain on temporary local D1. No listener/config changes or phone access were made. Next: page the initial course/item snapshot too, then add a synthetic pairing journey and private transport boundary tests.

### M32 paired-device snapshot checkpoint (2026-12-09)

Authenticated `/api/device-sync/snapshot` now pages courses and items separately by stable ID, up to 100 rows per page. Synthetic tests page through 204 courses and 509 items, validate tenant isolation and revocation, and check disabled/cookie-only rejection. On omarchy, the build, 220 unit tests (1 skipped), 8 native desktop contract tests and the local D1 migration chain passed. The previous graphical Moodle setup commit `e35db14` passed [Windows and Ubuntu checks](https://github.com/peteVo/unilens/actions/runs/48318338054), including both browser suites. No networking was enabled and there is no phone client yet. Next: pairing controls and a synthetic phone client that keeps read-only device credentials out of persistent storage.

### M32 paired-device settings checkpoint (2026-12-09)

Settings → Paired devices lists and revokes devices even while sync is off, and issues time-limited, read-only tokens only if private sync was already enabled. The token is shown once in memory and cleared when dismissed or leaving Settings. The server now blocks token issuance with sync disabled. On omarchy, the build, 220 unit tests (1 skipped) and 2 synthetic Chromium pairing scenarios passed. The earlier device change commit `cf10edf` passed [Windows/Ubuntu checks](https://github.com/peteVo/unilens/actions/runs/48318881917), including both browser suites. Next: a synthetic same-origin read-only phone view with in-memory token and bounded snapshot paging; private TLS transport, physical pairing and release remain separate gates.

## Milestone audit (2026-12-09)

At `ba14416`, the checkout was clean and matched the fetched upstream. See [the audit and downstream backlog](docs/ROADMAP_AUDIT.md#december-9-milestone-re-audit). [Snapshot CI](https://github.com/peteVo/unilens/actions/runs/48319579817) passed both platforms. [Pairing commit CI](https://github.com/peteVo/unilens/actions/runs/48319982354) failed the same four existing Settings scenarios on both platforms; each run had 49 passing and four failing browser checks. The Settings repair below supersedes that failure. M36–M38 are planned, not started; they do not dilute the M32–M35 acceptance gates.

## M32 Settings repair (2026-12-09)

The graphical Settings crash was reproduced in Chromium before a fix. The panel now validates device replies, confines unavailable-data feedback to the panel, refuses pairing when setup data is invalid, and reads the server's actual revoke response. On omarchy strict TypeScript/Vite, diff checks and all 11 targeted language, reminders, restore and pairing Chromium tests passed. [Exact hosted CI](https://github.com/peteVo/unilens/actions/runs/48353944739) for `391bdb3` passed both platforms, including both browser suites. D016 is closed. Network exposure stays unchanged.

## M32 connector journey (2026-12-09)

The production browser UI, real API, signup/session and migrated in-memory desktop SQLite now run together in fixture-backed Moodle and ICS import tests; only the university upstream is simulated. On omarchy strict TypeScript/Vite and all five connector browser checks passed. [Exact hosted CI](https://github.com/peteVo/unilens/actions/runs/48354740924) for `fc4e19b` passed both platforms and browser suites; connector network review remains pending. No live university requests were made.

## M32 read-only phone preview (2026-12-09)

Settings links to a same-origin, read-only browser preview. It reads one bounded course/item page at a time without the desktop session cookie, stores no token or records in persistent browser storage, and clears memory on disconnect, reload, or when a read returns an expiry or revocation error. On omarchy strict TypeScript/Vite and nine targeted Chromium tests passed. No listener or gateway changed. [Exact hosted CI](https://github.com/peteVo/unilens/actions/runs/48355748913) for `3695d58` passed Windows and Ubuntu, including both browser suites. Alert presentation, reviewed private transport and physical phone pairing remain unverified. M33 test-key trust validation may proceed independently of these gates.

## M33 offline update preflight (2026-12-09)

The test-key verifier checks an Ed25519 signature on the exact bytes before opening the metadata. It then checks a pinned expected channel/target, strictly newer version, a monotonic caller-held replay sequence and a short validity window. Existing candidate packaging format and file verification remain unchanged. Omarchy strict TypeScript and nine targeted update, candidate and localization checks passed. There is still no production key, downloader, installer launch, durable replay state, or update UI. Keep artifact-byte verification, consent and recovery mandatory before any update execution.

## M32 read-only device change feed (2026-12-09)

The preview now has a Changes view with explicit next-page, refresh and check-for-new controls. Its separate bearer-only endpoint projects at most 100 records; sequence, not timestamp, determines progress. Synthetic SQLite/API checks cover tied timestamps, gaps, exact page shape, different accounts, disabled mode and revoked tokens. Strict TypeScript/Vite, five targeted unit checks and ten Chromium checks passed locally. No listener, gateway, alert delivery, or account permissions changed. Hosted verification, dedicated transport review and physical pairing remain open; the next independent M33 task verifies staged file bytes against the signed metadata without installing them.

## M33 verified staged update file (2026-12-09)

Offline staged-file verifier checks signed metadata first, then binds the local candidate's name, regular-file identity, length and SHA-256 to the approved descriptor. It does not launch, move, persist state, or authorize later execution from a mutable path. Ten focused update/candidate tests passed on omarchy, plus strict TypeScript in the implementation worktree. Next: synthetic backup/upgrade/recovery rehearsal. Transport and production updater integration remain separate.

## M33 native recovery rehearsal (2026-12-09)

A synthetic native profile using the actual pre-sequence schema was backed up through the production helper, upgraded into a new profile, and recovered from the original verified backup after a deliberately failed migration in the disposable trial. Account/course/change identities, equal-timestamp change ordering, database integrity and the matching synthetic encryption key were preserved. Ten shared recovery checks passed on omarchy, with strict TypeScript in the implementation worktree. This is data recovery to a fresh profile, not installer or OS rollback. [Offline metadata CI](https://github.com/peteVo/unilens/actions/runs/48356193081) for `c71d0eb` passed Windows and Ubuntu, including both browser suites.

## M32 private phone boundary (2026-12-09)

[Design review](docs/PRIVATE_TRANSPORT_REVIEW.md) rules out forwarding the desktop gateway. A separate offline, default-deny classifier now restricts eligible requests to explicitly enabled, cookie-free bounded snapshot/change reads and requires a syntactically valid device bearer. Six policy/API tests passed on omarchy, alongside strict TypeScript in the implementation worktree. There is no listener or integration. The future adapter must independently verify device ownership/expiry/revocation, honor projection and trust boundaries, and receive separate host/network/physical-pilot approval. [Change feed CI](https://github.com/peteVo/unilens/actions/runs/48357037109) for `da752c1` passed both platforms and browser suites.

## M34 deterministic grounding report (2026-12-09)

An executable JSON report uses the production lexical retrieval and grounded citation path on fixed EN/DE/VI fixtures with scripted responses. Supported recall@1 and exact citations were 3/3; both unsupported and wrong-module checks passed. Wrong-module evidence never reached the provider. Thirty-three targeted checks passed on omarchy, including stable CLI output and intentionally failed fixture cases. This is not a real-model, persistent hybrid retrieval or paid provider evaluation. Next: current synthetic performance evidence and safe independent acceptance work.

## M34 local performance and installed dependency evidence (2026-12-09)

Five serial trials passed existing graph/retrieval component guards. Median whole-test envelopes were 129.7 ms and 108.0 ms; no packaged startup, per-query, Windows or Electron working-set conclusion is implied. See [measurements](docs/LOCAL_PERFORMANCE_CHECKPOINT.md). The [installed license inventory](docs/LOCAL_DEPENDENCY_INVENTORY.md) found 101 listed local production package/version/license rows; the current release SBOM must still include platform/runtime/asset notices. [Unsigned candidates](docs/CANDIDATE_EVIDENCE.md) for `3cebdbd` passed both platform jobs and the four-target checksum manifest; no release was published. [Offline private-policy CI](https://github.com/peteVo/unilens/actions/runs/48358470380) passed Windows and Ubuntu.

## M32 in-process paired read adapter (2026-12-09)

The offline classifier now has an in-process adapter that reconstructs only the two allowed reads, uses the existing device authorization routes (no gateway credentials), limits the returned data and turns rejected or failed reads into the same no-store response. Nine local policy, adapter and native API tests passed, including separate accounts, revoked/expired devices, bounded results and no network calls. Nothing binds or serves this adapter. Private host/TLS selection, alerts, transport and a physical pairing pilot remain open.

## M34 phone preview keyboard and narrow-screen access (2026-12-09)

The built preview lost focus after keyboard pairing. Focus now remains on meaningful controls through connect, switched views, pending reads, page transitions, errors and disconnect. Chromium verified the keyboard-only journey at 320 CSS pixels, including a long title without horizontal overflow. Strict TypeScript/Vite and 11 targeted scenarios passed in the implementation worktree. This is not a physical phone or screen-reader result. Next: default-off checks in the packaged smoke journey.

## M33 offline staged-update replay state (2026-12-09)

An explicit caller-owned SQLite transition re-verifies signed metadata and staged file bytes before committing a monotonic high-water mark by channel and target. Exact signed-envelope retries remain distinct; stale and conflicting updates cannot overwrite the mark, and failed writes roll back. Thirteen update/candidate tests passed on omarchy, including reopen and overlapping verification. The helper is not wired to a production updater and cannot protect a reverted copy of the entire trusted database. The test-key installer workflow and real OS recovery remain open. The [packaged default-off smoke](https://github.com/peteVo/unilens/actions/runs/48361381600) for `0813697` passed Windows and Linux and its combined manifest; see [candidate evidence](docs/CANDIDATE_EVIDENCE.md).

## M34 university Sources keyboard access (2026-12-09)

At 320 CSS pixels, a failed revocation left keyboard focus inactive in the built app. Focus stays on the control when retry is possible and moves to an appropriate heading only when a focused control is removed. Six synthetic Chromium connector journeys passed in the implementation worktree, including native persistence fixtures. No live university, physical phone or assistive-tech certification.

## M32 fail-closed university connector transport (2026-12-09)

A legacy configuration flag no longer enables ambient fetch. Sync availability and execution require an explicitly supplied connector adapter; no production adapter was added. Four native connector tests passed, including zero fallback fetch calls, flag-only disabled state, preserved status and revocation. Synthetic Moodle/ICS journeys and manual calendar import remain available; reviewed outbound transport and the separately authorized live pilot are still open.

## M33 composed offline update readiness rehearsal (2026-12-09)

A synthetic caller uses the actual verified-backup and native recovery helpers before accepting staged, signed update bytes into the replay store. Missing/tampered backups or wrong candidate bytes leave update acceptance unchanged. The favorable path preserves the installed-version marker because it does not install. Five targeted cases passed on integrated omarchy master. The caller is test-only; an update UI, production trust and OS installation/rollback still need their own evidence.

## M34 restore keyboard and committed-write feedback (2026-12-09)

The built restore screen now keeps a keyboard retry available on a failed write and returns focus to the file field after cancel or success. A successful write followed by a failed UI refresh reports restored counts and reload guidance, not a second restore prompt. Two Chromium restore scenarios passed with synthetic uploads and responses; integrated TypeScript and localization passed. Data verification and confirmation remain required.

## M34 PDF reader keyboard access and packaged timing (2026-12-09)

At a page boundary the built PDF reader lost keyboard focus as the active Previous/Next control disabled. It now focuses the page selector only at that boundary, preserving repeated navigation through intermediate pages. Two 320 CSS pixel Chromium runs rendered an actual synthetic three-page PDF and returned to the selected catalog entry. No screen-reader or physical-device claim. The [opt-in packaged run](https://github.com/peteVo/unilens/actions/runs/48365891035) for `ed29226` passed. Five fresh profiles each yielded 489 ms median DEB and 1,157 ms median NSIS startup, with 4,426 ms for the first DEB launch. See [measurements and scope](docs/LOCAL_PERFORMANCE_CHECKPOINT.md#hosted-installed-binary-performance-follow-up). Not a release or physical cold-start result.

## M34 Study review keyboard access (2026-12-09)

When Reveal answer disappears, keyboard focus now moves to the answer, not a score. A deliberate grade moves focus to stable feedback, suppresses repeat submission while pending, then permits closing the empty due list. Two built Chromium scenarios passed in the implementation worktree, including the 320 CSS pixel synthetic keyboard journey and retry/history; no real AI or assistive-tech claim.

## M34 machine-readable local dependency inventory (2026-12-09)

An offline CLI now converts the documented path-free TSV to bounded deterministic JSON, including the actual checkout lockfile and sorted TSV digests. The measured local input was 101 declared package/version/license rows; nonstandard declarations are counted but not printed. Two focused tests passed on integrated omarchy master. The report is useful for comparisons and is not a platform release SBOM.

## M35 portable Windows acceptance scope (2026-12-09)

[Portable acceptance plan](docs/WINDOWS_PORTABLE_ACCEPTANCE.md) distinguishes the actual Windows launcher wrapper and its child app from a PE-header check, unpacked-app launch or NSIS install. The evidence today is header-only. A suitable Windows host must run the exact wrapper with its synthetic profile, record first-run behavior and bound cleanup without lowering sandbox protections. No host was activated or package executed for this note.

## M34 Today and Tasks keyboard editing (2026-12-09)

The built app now keeps the due-item row stable when an edit dialog opens or closes. On both Today and Tasks, cancel discards the synthetic draft without a write and restores focus; intentional save restores focus to the updated item. Four 320 CSS pixel/deadline Chromium cases passed in the implementation worktree, and integrated localization passed. Next active work revisits the manual update-preparation gap (M33), not a claim of installer completion.

## M33 manual offline update preparation (2026-12-09)

An explicit caller can now decline or prepare without executing an installer. Consent is checked before work; a correctly identified backup must recover into scratch and clean up before signed-file/replay acceptance. A failure returns a bounded status, not file paths. Thirteen focused cases passed on integrated omarchy master. The test-key helper is not wired to a live updater and explicitly does not authorize later launch. Next: isolated TLS rehearsal and continue the installer/real-pilot gates independently.

## M32 disposable TLS read rehearsal (2026-12-09)

The dedicated read adapter passed a test over actual TLS on a random loopback port using only an ephemeral certificate and disposable SQLite. Empty client trust, default-off and revoked credentials were rejected; a trusted, authorized request received only the synthetic course projection. See [the manual rehearsal](docs/PRIVATE_TRANSPORT_REVIEW.md#local-tls-rehearsal). No service remains enabled. Intended network, certificate model and physical phone pairing still require a separately reviewed and approved pilot.

## M35 portable Windows preflight (2026-12-09)

Added a [manual pilot script](tests/manual/windows-portable-acceptance.ps1) that requires a disposable non-admin Windows host and independently verified commit/file digest. It does not launch a process. An optional bounded operator observation records only reported UI startup and closure, not wrapper exit, process cleanup or sandbox attestation. Static checks on omarchy passed; PowerShell execution and real portable acceptance remain open.

## M33 two-version installer acceptance plan (2026-12-09)

The [installer plan](docs/INSTALLER_UPDATE_ACCEPTANCE.md) identifies both verified package sets as 0.2.0: different commits and hashes do not test a version upgrade. The plan requires a genuinely newer fixture on disposable Linux/Windows hosts and separates same-profile upgrade, package return and independently verified older data recovery. No installer ran. Windows CI now parses the portable preflight script without executing it; the actual portable launcher still needs a proper Windows observation.

## M33 two-version installer preflight (2026-12-09)

An offline CLI now rejects same-version candidates and verifies two independent commit/digest pins and both exact staged files for one Linux DEB or Windows NSIS target. It returns bounded metadata and does not install or inspect the running system. [Acceptance plan](docs/INSTALLER_UPDATE_ACCEPTANCE.md#offline-pair-preflight) still requires a genuine higher-version fixture and same-profile operating-system rehearsal.

## M33 same-profile installer rehearsal harness (2026-12-09)

Added separate application-observation phases to seed a disposable profile on A and verify persistence and exact installed app version on B. Syntax and invalid-input refusal passed on omarchy, without launching an app. The [fixture B build](https://github.com/peteVo/unilens/actions/runs/48372340796) passed on both runners with no publication or install; Linux 0.2.1 archive/package/control were independently checked. See [fixture evidence](docs/INSTALLER_UPDATE_ACCEPTANCE.md#build-only-021-fixture-b). The [Ubuntu 24.04 hosted rehearsal](https://github.com/peteVo/unilens/actions/runs/48377682529) passed an actual A→B package upgrade on one synthetic course, A package return, and separate fresh A profile recovery with the B data untouched. The [Windows hosted rehearsal](https://github.com/peteVo/unilens/actions/runs/48378645984) passed direct A→B NSIS upgrade, matched B uninstall/A reinstall, and the same fresh-profile course-only recovery. Both platforms later preserved the exact managed PDF and then repeated the rehearsal with two actual schema migrations; see the [verified installer evidence](docs/INSTALLER_UPDATE_ACCEPTANCE.md#verified-installed-schema-upgrade-and-independent-recovery). Actual device tests, portable launch, production signing and a shipping update channel remain open.

## Progress and next sequence

| Scope | Evidence/status |
|---|---|
| M0–M9 | Local MVP accepted within historical scope |
| M10–M15 | Electron/native SQLite/GUI/model manager implemented; older Linux packages and Windows portable cross-build only; NSIS, updater, current binaries and clean installs pending |
| M16–M22 | Managed files, retrieval, study, translation, tutor, exams and graph code present; complete graphical workflows and real AI usefulness pending |
| M23–M24 | Connector and device APIs present; actual connector-to-workspace and private desktop transport/pairing incomplete |
| M25–M27 | Bundle optimization, threat model, fault tests and documentation exist; external audit and current product acceptance pending |
| M28 | Not passed; earlier acceptance carried forward |
| M29 | Passed (`5ba4f5e`, `6fe8877`, `2a54e98`): D001–D005, D007, D014, D015 closed; green on Windows & Ubuntu CI ([Checks #88](https://github.com/peteVo/unilens/actions/runs/47828222825)) |
| M30 | Passed (unsigned CI candidates, `6212ff4`, `f58cd58`): 4-target Linux/Windows candidates, `SHA256SUMS`, `desktop-candidate.json`, and packaged smoke verified |
| M31 | Passed (GUI/diagnostics/mocked self-test, `f9ffeb5`): green on [Checks #47834869528](https://github.com/peteVo/unilens/actions/runs/47834869528) and [Desktop candidates #47834869392](https://github.com/peteVo/unilens/actions/runs/47834869392); live Ollama eval deferred to M34 |
| M32 | Active — Settings is green; connector network review and private phone client/transport remain (D008–D009) |
| M33–M35 | Trusted updates/recovery, usability/AI/security evidence, integrated functional acceptance and truthful user documentation |
| M36–M38 | Post-acceptance backlog; no new publication authority |

Prior local report (ThinkPad): 217 passed/1 skip (37 files), native parity 68/68, native desktop 8/8, strict TypeScript/Vite/API bundle passed; those local results do not override the hosted regressions. M15 old ignored artifacts at apps/desktop/release/phase2-alpha-699fa3c/ are not proof for current code. Latest entry JS reported 264.28 kB / 79.80 kB gzip, not full installed size/RAM.

## Owner decisions to batch later

- **License and publication:** Choose a root license and separately approve any public release or store submission.
- **Trust and device verification:** Decide on production signing/key custody and arrange clean Windows/Linux installs and a physical phone pairing check. Continue synthetic tests without waiting.
- **Real integrations and audit:** Authorize any live university test, private material, paid inference, or independent external audit separately. Keep live access off by default and use synthetic or public fixtures meanwhile.

## Outstanding owner/external gates

Root LICENSE choice, production signing/release keys, clean Windows 11/Linux Ubuntu/Fedora/Arch installed-binary and physical OS/phone checks, live university access, real-model evaluations if unavailable locally, independent third-party external audit, release/publishing authorization. Continue local regression, packaging preparation, synthetic integration, hardening, GUI/docs and reproducible evaluation preparation even if external items are blocked. No public deployment, billing, private data/credentials, live university calls or unauthorized remote changes. Normal Phase III pushes and free CI verification are already authorized.

## Checkpoint contract

After every integrated slice, update this compact handoff, defect ledger and relevant PLANS status/evidence; keep README/QUICKSTART current. Record exact commands/results, commit/worktree, outstanding risks and next safe task. Distinguish tests from actual installed UI and real provider evaluation. Lead makes local commits and normal authorized pushes of tested integrated slices; inspect actual exact-SHA CI/candidate results and record run links. No force push, tags, release publication or costs. Stop only when all safe achievable acceptance work and known reproducible defects are resolved, or an exact genuine blocker prevents further safe work. Do not restart completed milestones or claim absolute bug-free status.
