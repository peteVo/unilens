# UniLens — end-user Quickstart

**Current status (7 December 2026): development beta.** Current public installers are not yet available or fully verified. Earlier candidate binaries are not proof for the latest implementation. See [README](../README.md), [known defects](DEFECTS.md), and [handoff](../HANDOFF.md) for availability and test status. This guide describes the intended graphical experience; the lead updates it as current packages pass testing. Do not follow these instructions as a guarantee that an unavailable package can already be installed.

## 1. Download, install and launch

When a verified package is available, use the actual versioned download and verification information in the [README](../README.md). During development, current candidate links may be provided through [GitHub Actions](https://github.com/peteVo/unilens/actions) after native builds and checks. Candidate artifacts are not stable releases.

| System | Graphical installation target |
|---|---|
| Windows x64 | Run the per-user setup EXE from File Explorer; portable EXE is an alternative. |
| Linux AppImage | Use your file manager's Properties/Permissions to allow execution, then open the AppImage. |
| Debian / Ubuntu | Open the DEB with the graphical package installer and follow its prompts. |

These paths require OS-supported graphical launching/installation and any applicable runtime prerequisites (for example AppImage FUSE). Clean-platform verification and a graphical resolution path for missing prerequisites are Phase III tasks. Do not require terminal commands, developer tools, Git, environment variables or manual database setup. Do not bypass OS security warnings or use unsigned/untrusted updates; candidate signature status must be stated honestly.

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
