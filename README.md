# UniLens

**Your university. Your knowledge. Your AI.**

A local-first academic desktop workspace for organizing course materials, reading and translating PDFs, practicing with flashcards and quizzes, asking source-grounded questions and preparing for exams. RWTH Aachen is the first university integration target, not a restriction on who can use the app.

> **Current status — development beta, unsigned desktop candidates available (7 December 2026).** Commit `f9ffeb5` passes [Checks CI](https://github.com/peteVo/unilens/actions/runs/47834869528) and [Desktop candidates run 47834869392](https://github.com/peteVo/unilens/actions/runs/47834869392) across Linux (`AppImage`, `DEB`) and Windows (`NSIS setup EXE`, `portable EXE`) with `SHA256SUMS` and packaged smoke verification (including Desktop diagnostics and local AI self-test). These are **unsigned CI test candidates**, not a signed public stable release. See [current handoff](HANDOFF.md) and [known defects](docs/DEFECTS.md).

![Earlier UniLens dashboard with synthetic demo data; not a current release screenshot](docs/assets/dashboard.png)

## Download and install

**Current unsigned desktop test candidates** (version `0.2.0`, commit `f9ffeb5`) are published as downloadable workflow artifacts on [Desktop candidates run 47834869392](https://github.com/peteVo/unilens/actions/runs/47834869392) (alongside `unilens-candidate-manifest` containing `SHA256SUMS` and `desktop-candidate.json`):

| Platform | Candidate artifact & filename | SHA-256 & CI verification |
|---|---|---|
| Windows x64 (Installer) | `unilens-windows-x64-candidates` -> `UniLens-0.2.0-windows-x64-setup.exe` | `7d76e5cb95de1f7f3fef904127ba300cf6ad92e9cb2843ac7ab3cfa5050435af` · NSIS install/smoke/uninstall verified on `windows-latest` (`startupMs: 1689`) |
| Windows x64 (Portable) | `unilens-windows-x64-candidates` -> `UniLens-0.2.0-windows-x64-portable.exe` | `72a8474a19009dab6e10b0dc4835f3f5f018b1737ef182c912fd8c96ff2f3432` · PE `MZ` payload verified on `windows-latest` |
| Linux x86_64 (AppImage) | `unilens-linux-x64-candidates` -> `UniLens-0.2.0.AppImage` | `82924d515aa158747ade259d69a6a072f522a394b6d59d30f3359d420502d268` · Extracted AppImage smoke verified on `ubuntu-latest` (`startupMs: 419`; requires FUSE on Linux hosts) |
| Linux x86_64 (Debian/Ubuntu) | `unilens-linux-x64-candidates` -> `unilens-desktop_0.2.0_amd64.deb` | `0a530614a7cb4ff5d741b03d6a01307e7b88c44040632dc8babf97bf7c17af70` · `apt-get` install/smoke/remove verified on `ubuntu-latest` (`startupMs: 919`) |

> **Important disclaimers:** Candidate binaries are **unsigned** (Windows SmartScreen may warn until Authenticode signing is enabled in a future release). Verify downloaded files against `SHA256SUMS` from `unilens-candidate-manifest` before running. Clean physical-device checks, signed updates, and guided zero-command AI runtime setup remain in progress in Phase III.

### Intended first run

1. Download the package for your operating system, then install or launch it through your file manager or graphical installer.
2. Choose English, German or Vietnamese and create a local profile, or restore a verified backup.
3. Import your courses, PDFs and calendar files.
4. Optionally configure local AI through the graphical setup. The current model manager can detect an existing Ollama runtime and manage supported models; fully graphical runtime setup and real model checks remain in progress.
5. Start studying. The offline core does not require an external account or paid AI subscription.

The end-user target is **no terminal commands, Node.js, pnpm, Git, environment variables, manual databases or developer configuration**. This target is not yet fully verified. Read the [current Quickstart](docs/QUICKSTART.md) for what is available and what remains pending.

## What UniLens is being built to do

| Area | Current status |
|---|---|
| Academic organizer | Courses, tasks, calendar imports and deadline tracking implemented; regression recovery underway |
| Library | PDF originals, annotations, folder import, indexing and exact-page evidence implemented; current packaged integration pending |
| AI learning | Persistent retrieval, Study Studio, Anki TSV import/export, translation, tutor, exam prep and concept suggestions implemented; complete GUI tests and real AI usefulness pending |
| Local AI | Optional Ollama model manager and consent-gated cloud option implemented; full runtime onboarding and live inference evidence pending |
| Backups and recovery | Native SQLite/managed-file backup and recovery implemented; Windows regression and upgrade acceptance pending |
| University connectors | Read-only framework present; workspace import integration incomplete |
| Private device access | Pairing/sync API foundations present; private HTTPS desktop connection and graphical pairing incomplete |
| Updates | Signed metadata verification foundations; production update workflow not implemented |

AI-generated explanations, translations and exam suggestions require review against the original course materials. UniLens does not submit coursework, bypass university SSO or guarantee exam results. See [privacy](docs/PRIVACY.md), [library](docs/LIBRARY.md), [assistant](docs/ASSISTANT.md), [study](docs/STUDY.md) and [concepts](docs/CONCEPTS.md) for feature details; historical guides may describe earlier scopes.

## Development and release status

Phase III (M29–M35) focuses on fixing known defects, green Windows/Linux CI, current desktop packages, graphical onboarding, integration, trusted updates, security, accessibility and real user acceptance. No new major feature expansion. [Roadmap](PLANS.md#phase-iii--end-user-readiness-and-stabilization) · [Current checkpoint](HANDOFF.md) · [Defects](docs/DEFECTS.md) · [Release checklist](docs/RELEASE_CHECKLIST.md) · [Changelog](CHANGELOG.md).

Developers: use [DEVELOPMENT.md](docs/DEVELOPMENT.md) for source setup, builds and tests. The shared [agent guide](AGENTS.md) and [orchestration protocol](docs/ORCHESTRATOR.md) govern contributor agents. [Desktop architecture](docs/DESKTOP_ARCHITECTURE.md) · [Threat model](docs/THREAT_MODEL.md) · [Third-party notices](docs/THIRD_PARTY_NOTICES.md) · [Benchmarks](docs/PERFORMANCE_BENCHMARKS.md).

## Feedback and licensing

Report reproducible issues through [GitHub Issues](https://github.com/peteVo/unilens/issues), including your platform, application version and steps to reproduce. Do not attach private coursework, credentials, calendar URLs, tokens or personal databases. Public release and root license selection remain pending; public source visibility alone is not an open-source license.
