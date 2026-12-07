# UniLens — end-user Quickstart

**Current status (7 December 2026): development beta with unsigned CI test candidates.** Current unsigned installer candidates (version `0.2.0`, commit `f9ffeb5`) are available as workflow artifacts in [Desktop candidates run 47834869392](https://github.com/peteVo/unilens/actions/runs/47834869392). These are **not** a signed public stable release. See [README](../README.md), [known defects](DEFECTS.md), and [handoff](../HANDOFF.md) for exact hashes, verification scope, and open Phase III items.

## 1. Download, install and launch

Download the candidate archive and `unilens-candidate-manifest` (`SHA256SUMS` + `desktop-candidate.json`) from [Desktop candidates run 47834869392](https://github.com/peteVo/unilens/actions/runs/47834869392) (or the latest verified run listed in [README](../README.md)), and verify the file checksum against `SHA256SUMS`. Candidate artifacts are unsigned test builds, not stable releases.

| System | Candidate filename & graphical installation target |
|---|---|
| Windows x64 | `UniLens-0.2.0-windows-x64-setup.exe`: run the per-user setup EXE from File Explorer (or use `UniLens-0.2.0-windows-x64-portable.exe`). Note: unsigned build; Windows SmartScreen may prompt. |
| Linux AppImage | `UniLens-0.2.0.AppImage`: use your file manager's Properties/Permissions to allow execution, then open the AppImage (requires FUSE on the host). |
| Debian / Ubuntu | `unilens-desktop_0.2.0_amd64.deb`: open the DEB with the graphical package installer and follow its prompts. |

These paths require OS-supported graphical launching/installation and any applicable runtime prerequisites (for example AppImage FUSE). Clean-platform physical verification and guided graphical resolution for missing prerequisites continue in M31/M34. Do not require terminal commands, developer tools, Git, environment variables or manual database setup. Do not bypass OS security warnings for unknown binaries; always verify `SHA256SUMS` from the workflow manifest artifact.

## 2. First run

Choose English, German or Vietnamese. Create a new local profile, or use the backup import option for a verified workspace. The intended offline core works without an external account or AI. First-run, data persistence and restore must pass current package acceptance. Do not use personal coursework or backups in contributor testing.

## 3. Import coursework and study

Select a module, import PDFs or a folder and index its text. Review original page citations, tasks and imported calendar events. Study tools include flashcards/quizzes, Anki TSV import/export, translation, tutoring, exam preparation and concept suggestions. These implementations need comprehensive end-to-end testing and real AI evaluation; consult the current status rather than assume every workflow is verified.

Read-only calendar import remains the available baseline; new university connector-to-workspace integration and optional phone access are unfinished. Never enter your university SSO password into UniLens or bypass access policies.

## 4. Optional local AI

The existing model manager can detect a supported installed Ollama runtime and offer model downloads. Current runtime installation is separate; the target is a guided graphical installation or official GUI installer flow, then verified cloud-disabled local startup and model selection. Choose a model suited to available hardware and confirm network/storage/license information before downloading. Cancel/retry safely and skip AI if unavailable.

Optional cloud AI is off by default and requires your own credentials and explicit excerpt consent; it can incur provider charges. No cloud account is mandatory.

## 5. Backup, recovery and update

Use the graphical backup/recovery settings; preserve a verified copy outside the workspace. Current backup/recovery and storage controls are implemented but need current package acceptance on Windows/Linux. A production trusted update channel is not yet available; do not install unverified packages or overwrite your only workspace. See [release checklist](RELEASE_CHECKLIST.md).

Developer setup is separate: [DEVELOPMENT.md](DEVELOPMENT.md). Report reproducible failures with platform/version and steps, without private course files, credentials or calendar URLs.
