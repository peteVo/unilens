# Installer upgrade and rollback: two-version acceptance gate

**Hosted synthetic upgrade and recovery passed on both platforms. Production distribution and real-device acceptance remain open.** The evidence below distinguishes package return, independent workspace restore, and an actual database schema upgrade. These are disposable-host tests, not instructions to change an installed workstation.

## What we have

- The [selected candidate evidence](CANDIDATE_EVIDENCE.md) records unsigned **0.2.0** at `0813697`. The [candidate workflow](../.github/workflows/desktop-candidates.yml) installs the amd64 DEB with APT, launches the installed executable, then removes the package. On Windows x64 it installs the NSIS setup into a test directory, launches the installed app, uninstalls it and checks a synthetic profile marker survives. It does not upgrade the same profile across versions. Extracted AppImage and portable EXE checks do not substitute for either installer.
- The previous documented candidate at `3cebdbd` also has desktop version **0.2.0**. Different commits or hashes are not different installed versions. This checkout records no verified two-version installer pair or published update channel. The [desktop package definition](../apps/desktop/package.json), not the root package version, controls both builds.
- The offline [preparation API](../scripts/prepare-desktop-update.ts) and its [native rehearsal](../tests/desktop-update-rehearsal.test.ts) show that consent, a recoverable selected backup, expected recovered identity, a fresh test-key signature, matching staged bytes and replay checks precede acceptance. Broken inputs leave acceptance unchanged. The test uses inert bytes and an unchanged installed-version marker. **Prepared is not installed:** it grants no permission to reuse a mutable path and does not roll back an OS package. [Checkout updates and record imports](RECOVERY_AND_UPDATES.md) are separate operations.

## Make the missing fixture

Use an exact retained 0.2.0 build as **A**, with matching run manifest and digest; if unavailable, rebuild from a pinned A source and record it as a new build, not the historical bytes. In isolated test source create **B** with a strictly higher numeric desktop version (for example 0.2.1, fixture only). Keep the same app ID, product name, arch, DEB name and one-click per-user NSIS identity. Keep both pinned source revisions, toolchain/lockfile identity, exact target, internal package version, size and digest for all four files; build with publishing disabled. A version-only change tests package replacement, **not** a schema upgrade. To claim migration coverage, choose genuinely different existing migration sets and add a specific observable old-to-new assertion.

Use one fresh Debian/Ubuntu amd64 guest and one fresh interactive Windows x64 guest, a disposable account on each, OS protections intact, dependencies already available and no external services needed. Copy only synthetic fixture inputs and the verified packages into each guest. Snapshot the empty guests for containment, not as rollback evidence. Get explicit permission for those guests and the install, upgrade, uninstall/reinstall and synthetic recovery exercise. Ordinary package-manager privilege in the designated Linux guest is distinct from permission to change the host. Stop if platform policy blocks an unsigned package; do not lower protections.

## Run and record separately on each guest

| Stage | Action and required observation |
| --- | --- |
| A installed | Install A normally (APT local DEB; per-user NSIS setup). Confirm OS package inventory/uninstall registration **and** desktop diagnostics report A. In one dedicated profile create a fake account, course, due item and managed PDF. Record an independent expected identity/count ledger and fixture PDF hash; confirm its first page opens. |
| Recovery point | Produce a full A backup including matching application secrets and managed PDF. Hold an unchanged copy outside the profile and package paths. Verify it by importing a copy into an empty A-compatible test profile; sign in, compare record IDs/relationships and render the PDF. A JSON record export, VM snapshot or uninstall marker is not this backup. Close the app fully. |
| B prepared | In isolated tooling use the callable preparation helper with explicit consent, independently trusted **ephemeral test key**, B metadata for the exact target/channel and installed A version, and the recovered fixture identity. Require `prepared` and `installAuthorized: false`. Before the separate approved OS action recheck the selected file against the pinned digest in controlled staging. A mismatch or failed recovery ends the run without an install. |
| A → B, same profile | Install the newer DEB as an upgrade of the same package; run the newer NSIS setup as the same user over the same location. No uninstall, blank profile or manual file replacement between versions. Check one installed product, B in OS inventory and diagnostics, same sign-in and pre-existing IDs/counts with no duplicates, and the PDF renders. Add a B-only due item, restart B and confirm it persists. |
| B → A, package only | Stop B. Preserve the B profile and record evidence before any uninstall; prevent A from opening that profile. On Linux test an operator-selected downgrade to the exact earlier DEB through the normal package manager if supported. On Windows use the registered B uninstaller (data retention configured), then install A under the same account. If Linux instead needs remove/reinstall, label that separately, not an in-place downgrade. Confirm installed A, one registration, B absent, and B data preserved. Decline/stop an automatic relaunch if it cannot be isolated. Do **not** repurpose the forward-update verifier to authorize a downgrade. |
| A data recovered independently | Open A with a **new empty** test profile. Use first-run backup import to select the preserved A recovery point, restart and sign in. Require exact pre-upgrade fixture IDs, account ownership, counts and relationships, readable PDF with expected digest, no B-only item, and unchanged original backup. The preserved B copy is not overwritten. Newer edits are deliberately absent from the older recovery point; restoring them is not promised. |

**Verdict:** record each stage as pass, failed or not run for its specific OS, A/B digests, versions and restore point. Record installer/uninstaller results, inventory and app versions, identity/count comparisons, recovery outcome and final cleanup. Retain no profile, secret values or screenshots in a public report. Dispose of the guests. A whole-VM rewind is containment only. Never infer Windows success from Linux, physical-machine acceptance from runner results, or automatic rollback from a successful operator recovery.

Unsigned internal fixture builds and isolated test-key preparation need no production signing identity. Provisioning/dispatch, paid resources or installation require authorization for that environment. Production key custody, publisher signing, release numbering, distribution, automatic installation and any real-user recovery remain separate owner decisions. No binaries were built, fetched or launched for this plan.


### Offline pair preflight

The [pair verifier](../scripts/verify-installer-rehearsal-pair.ts) accepts one DEB or NSIS target and two independently pinned local manifests/files. It rejects identical or non-increasing versions even if their source revisions differ, and checks canonical target, independent full commit and SHA-256, file size and actual bytes separately. Use it before staging test-key metadata or touching an OS. A successful preflight supplies no signer trust, internal installed-version, launch, or rollback evidence.


### Same-profile application observation

The [rehearsal harness](../tests/manual/rehearse-installed-profile.mjs) is a test-only companion to the separate package-manager steps. It seeds a new synthetic account/course on installed A, then checks the original disposable profile and exact visible course ID, no duplicates, sandbox constraints and installed app version under B. It never adopts an operator-provided profile path nor installs software. Local validation covers syntax/malformed input refusal only. Backup restoration, package inventory and operating-system rollback require separate assertions.


### Optional course-only installed recovery check

The [opt-in Linux runner workflow](../.github/workflows/installer-upgrade-deb.yml) now separates dependency setup, A installation, same-profile B upgrade, A package return, and fresh-profile import. Its optional recovery mode holds two full native snapshots of a *course-only* synthetic fixture. It checks the original course ID and account in a fresh A profile, verifies the B-only course is absent there, and rechecks both retained snapshots. It does not open B data under A, upload backups, or claim managed-PDF, schema-migration, automatic rollback or real-user recovery evidence. The native test checks the snapshot reader and rejects altered or mismatched snapshots.

### Build-only 0.2.1 fixture B

[Rehearsal run 48372340796](https://github.com/peteVo/unilens/actions/runs/48372340796) built both Linux DEB and Windows NSIS using exact source `df82081b89838c9759ef5e853562f2337432721c` plus the recorded, disposable desktop-version-only override (0.2.0 → 0.2.1). On omarchy, the Linux artifact ZIP matched GitHub's published archive digest, its extracted package SHA-256 matched the manifest, and the actual DEB control entry identifies `unilens-desktop` 0.2.1 amd64. DEB SHA-256: `93d03faf3ca3e3ad50f2bfcf614387b56bc2d70110355b6cf9d671f26f844c0a`. The Windows artifact ZIP also matched GitHub’s published archive digest, and its extracted setup matched the pinned SHA-256 `6435b68c62e6b892476a79abebbe531125a355ebaea96f830e52720522f19c7c`. Checking the actual Windows installation and installed version is separate. These are rehearsal-only, time-limited outputs, not the selected user download candidates, a signed upgrade, or any install/rollback evidence.


### Verified hosted Linux result

[Ubuntu 24.04 run 48377682529](https://github.com/peteVo/unilens/actions/runs/48377682529) (harness/workflow `4de36f2`) passed all stages and cleanup. It verified the package SHA-256 pins, installed A **0.2.0** and seeded a synthetic account/course, used APT to upgrade directly to B **0.2.1**, and confirmed the same account and course ID in the original profile. After recording a B-only course and retaining both full synthetic snapshots, it returned to the exact A package via APT. The installed A imported the retained older backup into a **fresh separate profile** with the original identity and no B-only course; both retained snapshots still matched their fingerprints. A did not open B’s profile.

This passes the **course-only Ubuntu hosted** slice. A DEB SHA-256 is `6026cfeb373abe54748d8b1d083ec143b62f9c9843ad334ec19d3b8398a21f50`; B is `93d03faf3ca3e3ad50f2bfcf614387b56bc2d70110355b6cf9d671f26f844c0a`. It does not certify Windows, a physical device, managed-file restore in the installed application, schema migration, production update signing or automatic rollback. M33 remains open.


### Verified hosted Windows package result

[Windows x64 run 48377768085](https://github.com/peteVo/unilens/actions/runs/48377768085) (harness/workflow `541cfdb`) verified both pinned NSIS setup files, checked the executable and the exact per-user registry entry for A **0.2.0**, and used the B **0.2.1** installer directly over the installation. The installed B observed the same course ID and account in the original profile. It then used B’s matched per-user uninstaller, reinstalled exact A without opening the B profile, confirmed A’s executable and registration, and removed the test installation.

A NSIS SHA-256 is `ffc3c53cc8150dffe12fff6af4f789e2923502fd6411d664f21b92ff3d0f1c56`; B is `6435b68c62e6b892476a79abebbe531125a355ebaea96f830e52720522f19c7c`. This was a remove-and-reinstall of the previous Windows package, not an in-place downgrade or a restore of older workspace data. The separate [Windows recovery run 48378645984](https://github.com/peteVo/unilens/actions/runs/48378645984) at `843cb77` then passed the full course-only variant: A recovered the original account and course ID from the retained older backup in a new empty profile; the B-only course stayed out of that profile and both checkpoints retained their exact fingerprints. This is hosted synthetic recovery, not an actual updater or a real-user rollback guarantee. The portable wrapper, physical acceptance, managed-file restore and shipping updates remain separate.


### Managed PDF evidence across versions

[Ubuntu 24.04 run 48380604124](https://github.com/peteVo/unilens/actions/runs/48380604124), at `d7d8a3b`, passed the opt-in variant. The test imported a pinned two-page PDF into the synthetic course, checked the exact document and revision identities and original SHA-256, and rendered page one in A, upgraded B, and the fresh A profile restored from the retained older backup. Both retained snapshots matched their fingerprints, including the managed original. This supplements the course-only evidence, not Windows or physical acceptance. The matching [Windows x64 run 48381099758](https://github.com/peteVo/unilens/actions/runs/48381099758), at `28a4132`, also verified the same managed PDF and revision in the installed A, upgraded B and restored fresh A. These known installer pairs did not change the schema.


A separate opt-in schema variant checks that the early A recovery point has neither of the two new migrations, that the newer B workspace ran both migrations while preserving the existing synthetic identity and document, and that fresh A uses the original backup rather than opening B data. Both migration marks and the resulting table/column are checked from native snapshots. It still does not ship an automatic updater or assert backwards compatibility for opening a newer workspace with A.


### Verified installed schema upgrade and independent recovery

[Ubuntu 24.04 run 48382159568](https://github.com/peteVo/unilens/actions/runs/48382159568) and [Windows x64 run 48382211785](https://github.com/peteVo/unilens/actions/runs/48382211785), both at `8f795f9`, used the original verified A and the **distinct** [fixture build 48381449337](https://github.com/peteVo/unilens/actions/runs/48381449337) from `cf9f9a0` plus the disposable 0.2.1 version override. New B DEB SHA-256: `5da8ff0729c09985404831b57bb7a4077ea1f904e9f8cb4ee2b652993c19e397`; new B NSIS SHA-256: `fb5c03ebf366e6abe37d0212bb57d8617c987374e9e1fdd30348dee30bece566`. Both artifact archives and installer files were independently hashed. The Linux payload contained byte-identical copies of the two reviewed migration files.

The installed B preserved the original account, course ID and exact pinned PDF on each platform. Only its retained snapshot had the reminder-receipt and course-archive migrations, including the applied schema; the A backup did not. After exact A package return, a new separate A workspace recovered the same original course and PDF with the original schema, without B-only data. A never opened the B profile; both snapshots retained their fingerprints. This is not a backward-schema guarantee, automatic rollback, production signing, a public update channel or physical-machine acceptance.

### Separate test-key readiness on the actual fixture bytes

The [offline rehearsal](../tests/manual/preflight-installed-fixture-update.ts) ran locally on both exact fixture installers above. For each it verified a temporary Ed25519 test signature over the independently pinned bytes, confirmed an independently seeded synthetic recovery point in another scratch workspace, and recorded `prepared` with `installAuthorized: false`. A false checksum was rejected on the same DEB bytes. No installer was launched by this check; it ran separately from the hosted installer evidence. No production key or signature was involved.

### Follow-up: verify course-term schema 0031

The disposable-only installer rehearsals can select `exercise_term_label_migration` with data recovery (not the older 0029/0030 migration switch). Pin an exact 0030 A candidate and an exact 0031-or-later fixture B. Verify the original course is ungrouped on first B launch; set a known synthetic label explicitly through the packaged app, and verify only that course has the label in the retained B backup. A recovery still goes into a separate fresh profile and must not contain the new column or B-only data. Keep both retained backups unchanged. Local checkpoint tests do not certify actual installed packages; record the exact hosted run IDs separately after they pass.


Both hosted rehearsals passed: [installed Ubuntu DEB](https://github.com/peteVo/unilens/actions/runs/48399427231) and [installed Windows per-user NSIS](https://github.com/peteVo/unilens/actions/runs/48399434340). A was the exact selected unsigned 0.2.0 candidate `956ef5995085023aa5f5eb911587c95c5b8702f5` from [48395148891](https://github.com/peteVo/unilens/actions/runs/48395148891). B was a separate unsigned, disposable fixture from [48398515801](https://github.com/peteVo/unilens/actions/runs/48398515801) at `e12cd3d3fadceb542d14ba306dadfccb8908090c`, with only the package version overridden to 0.2.1 for the rehearsal.

| Fixture B | Independently verified installer SHA-256 |
| --- | --- |
| Debian x64 | `d30aba5dd946503f8f33d708be26d97455b8607ada2772cc49310b61086dc535` |
| Windows NSIS x64 | `3968e884d83a3b0311788b45fceeb71dc1843588c84e5ea552edcd7120924dd4` |

Both upgraded the existing synthetic account and course, verified the course started ungrouped, saved and backed up an explicit label only in B, and opened the same two-page 815-byte managed PDF before and after the upgrade. A was then downgraded or reinstalled and recovered into a separate fresh profile without opening B data. The original course ID and PDF were intact; the B-only course and 0031 column were absent, and both retained backup snapshots were unchanged. This is not a production release, trusted updater, physical-device run, or rollback of the upgraded profile itself.
