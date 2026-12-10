# UniLens offline beta: pilot packet (draft, not for distribution)

Use this packet only after the [beta release gates](BETA_RELEASE_PLAN.md) and later distribution approval. This is not a download page, published release, or statement that either installer has passed final verification.

## Release notes draft

UniLens is a local workspace for organizing courses and deadlines, importing calendar files, and reading managed PDFs. Start with a sample course, a non-sensitive PDF, and a calendar file. No university login is required for these workflows. See the [learner guide and sample files](BETA_PILOT_GUIDE.md) and [privacy notes](PRIVACY.md).

- **Calendar:** preview additions or changes before importing. Nothing is imported until you confirm. Review dates after importing; an event with a date but no time is not a timed deadline.
- **PDFs:** open saved originals from the Library. **Check original** checks one selected managed copy without editing it. It does not repair or recover missing files.
- **Backups and reminders:** daily and manual backups have separate retention. Turning reminders off and back on no longer leaves a known-unsent desktop reservation blocking the next eligible alert. Keep UniLens open for foreground reminders; device delivery is subject to final acceptance.
- **Scope:** Windows 11 x64 per-user installer and Ubuntu 24.04 x64 DEB only. Portable Windows and AppImage builds are not offered in this beta. Manual updates only; no live Moodle, phone pairing or model-quality promises.

## Private tester feedback draft

Use only the support route supplied with the approved pilot invitation. No support address, reviewer, tester, or audience is designated by this draft. Ask for the OS/version, UniLens build, exact error text, first failing step, expected result and whether the same behavior is reproducible with a fresh sample workspace. An example in one message:

> OS/version: … · UniLens build: … · Steps using sample data: … · Expected: … · Observed: …

Do not send coursework, account email, PDFs, screenshots with identifying content, private calendar URLs, backups, recovery keys or tokens. Do not post a suspected security or privacy issue on a public tracker. Keep a sanitized description and route it privately to the designated owner rather than trying to reproduce it on a real profile.

## Operator handoff and stop rules

Before any invitation, fill in: approved audience and distribution channel; release version and exact two package hashes; official instructions; named support and rollback owner; internal handling path for private reports. Use the [clean-device worksheet](BETA_DEVICE_RUNBOOK.md) for acceptance results and the [trust handoff](BETA_RELEASE_TRUST.md) for the later go/no-go. Do not borrow the hashes or links from a different build.

**Pause the pilot** for an unexpected OS trust warning, install failure that blocks ordinary use, inaccessible core workflow, unexpected data loss, failed restore, or a privacy/security report. Tell affected testers to stop installing or migrating and keep their current workspace and backups untouched. Record affected versions, preserve evidence privately, and provide only the relevant verified [recovery instructions](RECOVERY_AND_UPDATES.md). Resume only after the fix has been retested on the affected target and distribution has been reapproved.
