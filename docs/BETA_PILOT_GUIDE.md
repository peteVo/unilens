# UniLens offline pilot: learner guide

**Draft for a future approved pilot.** No installer is offered here. Wait for the pilot organizer to identify the exact package and how to verify its origin. Stop if the package does not match those instructions, Windows shows a publisher or SmartScreen warning, or your package manager reports a trust error. Do not override warnings.

## Planned pilot platforms

| Platform | Planned package |
| --- | --- |
| Windows 11, x64 | Per-user setup installer; use your normal user account. Not the portable EXE. |
| Ubuntu 24.04, x64 | DEB through the normal graphical package installer; open UniLens from the app menu. Not an AppImage. |

These are planned targets, not a compatibility guarantee. Other systems, live university sync, phone access, model features and automatic updates aren't part of this pilot. You don't need a university login or AI account. After installation, the workflow below is intended to work offline.

## Try it with sample files

Use the [sample calendar](beta-samples/sample-calendar.ics) (one all-day event on 15 January 2030) and the [synthetic two-page PDF](../tests/fixtures/blank-page.pdf). Both are optional and contain no real coursework.

1. Open UniLens, choose your language and select **Create local account**. Use a fresh workspace and synthetic data rather than your real semester records. Keep any recovery key private.
2. Select **Add course** and add a sample dated task for that course. Find the task in **Tasks**, mark it complete, then quit and reopen UniLens to check that it stayed complete.
3. Under **Sources → Import calendar**, choose a non-sensitive `.ics` file. Use **Preview changes** first; select **Confirm import** only if the preview looks right. The file is a snapshot, not an automatically refreshed feed.
4. In **Library**, select **Import PDF** and choose a sample document. Open a saved original page to check that you can read it. You can do this without a model.

A date without a time is not a midnight deadline. UniLens groups date-only tasks by their Berlin calendar day and doesn't invent timed alerts for date-only or unverified tasks. Check the original course notice for the actual cutoff. The local calendar isn't proof that an unlisted deadline doesn't exist.

## Keep a recovery point

In **Settings → Desktop storage**, select **Back up now** and wait for verification to succeed. Keep a protected copy of the dated backup folder outside your workspace; backups take disk space beyond the workspace limit. To rehearse recovery, use **Choose backup folder** during first run in a separate unused test workspace, then restart and sign in to check the records and PDF. Never overwrite your working profile or experiment on your only backup. Before any manual package change, save a new verified copy and follow the pilot's version-specific instructions. See [desktop backup and recovery](RECOVERY_AND_UPDATES.md#desktop-app-backups).

If a step fails, note your OS, installer version, the last step that worked, and the error with any personal details removed. Don't include real files, calendar links, account details, secrets or backups.
