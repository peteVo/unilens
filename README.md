# UniLens

**Your university. Your knowledge. Your AI.**

A local-first academic desktop workspace for organizing course materials, reading and translating PDFs, practicing with flashcards and quizzes, asking source-grounded questions and preparing for exams. RWTH Aachen is the first university integration target, not a restriction on who can use the app.

> **Current status — development beta, not a stable release (7 December 2026).** The desktop architecture and substantial learning functionality exist. Functional readiness is now the priority. The latest reviewed implementation baseline, `fcac9e5`, passed the reported local Linux unit/build checks but [failed hosted Windows storage and Ubuntu browser regressions](https://github.com/peteVo/unilens/actions/runs/47813643386). Older Linux desktop candidates were exercised; current Windows/Linux packages and complete end-user workflows still need verification. See [current handoff](HANDOFF.md) and [known defects](docs/DEFECTS.md).

![Earlier UniLens dashboard with synthetic demo data; not a current release screenshot](docs/assets/dashboard.png)

## Download and install

**There is not yet a verified current public installer release.** Do not download unknown binaries or use development instructions as a substitute for a supported installation. When available, tested public packages will be linked here with exact versions and verification information.

| Platform | Planned download | Current evidence |
|---|---|---|
| Windows x64 | Per-user NSIS installer; portable EXE | Earlier portable cross-build; latest native installer and installed tests pending |
| Linux x86_64 | AppImage; DEB for Debian/Ubuntu | Earlier package payloads exercised on ThinkPad Linux; latest builds and clean installation pending |
| Other supported Linux systems | Appropriate graphical package/launch path | Compatibility testing pending |

Follow [GitHub Actions](https://github.com/peteVo/unilens/actions) for development and candidate verification. Workflow artifacts are for testing, not public stable releases; download instructions will be updated when current verified artifacts exist.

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
