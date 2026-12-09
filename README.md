# UniLens

**Your university. Your knowledge. Your AI.**

A local-first academic desktop workspace for organizing course materials, reading and translating PDFs, practicing with flashcards and quizzes, asking source-grounded questions and preparing for exams. RWTH Aachen is the first university integration target, not a restriction on who can use the app.

> **Development beta: unsigned test candidates, not a stable release.** The packages below are UniLens 0.2.0 at commit `956ef59` (9 December 2026). [Linux and Windows checks](https://github.com/peteVo/unilens/actions/runs/48395152741) and the [desktop candidate build](https://github.com/peteVo/unilens/actions/runs/48395148891) passed for that revision only.

![Earlier UniLens dashboard with synthetic demo data; not a current release screenshot](docs/assets/dashboard.png)

## Download and install

Open the [candidate run’s Artifacts section](https://github.com/peteVo/unilens/actions/runs/48395148891#artifacts). Sign in to GitHub with repository access if prompted. Download `unilens-linux-x64-candidates` or `unilens-windows-x64-candidates` and extract it. The separate `unilens-candidate-manifest` artifact contains `SHA256SUMS`. Workflow retention is 30 days; an expired artifact is not a permanent download.

Compare the SHA-256 of your **extracted package**, not the ZIP, with its entry below. If it differs, do not open it. A match identifies the tested file; it is not a publisher signature. Do not bypass OS security warnings.

| Platform / package | SHA-256 | What CI verified |
|---|---|---|
| `UniLens-0.2.0.AppImage` | `1c25b81bba25c2232f636b3ef74c7b67f5430e7eb8264780f9f69837298ad1bc` | Linux x64: extracted payload launched and smoke-tested; a mounted AppImage launch was not tested. |
| `unilens-desktop_0.2.0_amd64.deb` | `85b81a993a591e0924b4f3433884b6c29e30140473b44078ff5f28dab57929e3` | Debian/Ubuntu x64: package installed, app smoke-tested and package removed on a runner. |
| `UniLens-0.2.0-windows-x64-setup.exe` | `2bd1e788e1f2bab9176c1a04175cbf5cc3848dd90f34918aceea84f6b2726428` | Windows x64: NSIS installed, app smoke-tested and uninstalled on a runner. |
| `UniLens-0.2.0-windows-x64-portable.exe` | `8b2f49d0173be0f733e79fd7437a0711c37c97bd767aa59a74526839c228fa77` | Windows x64 portable: executable header checked; the portable app was not launched. |

For Windows, prefer the setup EXE if you want the GUI path exercised by CI. On Debian/Ubuntu, prefer the DEB for the same reason. See [package evidence](docs/CANDIDATE_EVIDENCE.md) and [Quickstart](docs/QUICKSTART.md). Runner checks used synthetic data; they are not physical clean-machine acceptance.

### First run with a test candidate

1. Verify the package, then open it through your file manager or graphical installer. Use a fresh test profile and non-sensitive files.
2. Choose English, German or Vietnamese and create a local profile, or restore a verified backup.
3. Import your courses, PDFs and calendar files.
4. Optionally configure local AI through the graphical setup. The current model manager can detect an existing Ollama runtime and manage supported models; fully graphical runtime setup and real model checks remain in progress.
5. Start studying. The offline core does not require an external account or paid AI subscription.

The end-user target is **no terminal commands, Node.js, pnpm, Git, environment variables, manual databases or developer configuration**. This target is not yet fully verified. Read the [current Quickstart](docs/QUICKSTART.md) for what is available and what remains pending.

## What UniLens is being built to do

| Area | Current status |
|---|---|
| Academic organizer | Courses, tasks, calendar imports and deadline tracking implemented |
| Library | The packaged runner checks imported and indexed a synthetic PDF; original-page reading, annotations and folder import are available |
| AI learning | Persistent retrieval, Study Studio, Anki TSV import/export, translation, tutor, exam prep and concept suggestions implemented; complete GUI tests and real AI usefulness pending |
| Local AI | Optional Ollama model manager and consent-gated cloud option implemented; full runtime onboarding and live inference evidence pending |
| Backups and recovery | The packaged runner checks backed up and reopened a synthetic workspace; production upgrades and clean-machine recovery remain separate checks |
| University connectors | Manual calendar import is available. Read-only connector journeys use fixtures; no live university sync is certified |
| Private device access | Settings and a same-origin read-only preview exist. Private access is off by default; a remote phone-to-desktop service is not available |
| Updates | Signed metadata verification foundations; production update workflow not implemented |

AI-generated explanations, translations and exam suggestions require review against the original course materials. UniLens does not submit coursework, bypass university SSO or guarantee exam results. See [privacy](docs/PRIVACY.md), [library](docs/LIBRARY.md), [assistant](docs/ASSISTANT.md), [study](docs/STUDY.md) and [concepts](docs/CONCEPTS.md) for feature details; historical guides may describe earlier scopes.

## Development and release status

Phase III (M29–M35) focuses on fixing known defects, green Windows/Linux CI, current desktop packages, graphical onboarding, integration, trusted updates, security, accessibility and real user acceptance. No new major feature expansion. [Roadmap](PLANS.md#phase-iii--end-user-readiness-and-stabilization) · [Current checkpoint](HANDOFF.md) · [Defects](docs/DEFECTS.md) · [Release checklist](docs/RELEASE_CHECKLIST.md) · [Changelog](CHANGELOG.md).

Developers: use [DEVELOPMENT.md](docs/DEVELOPMENT.md) for source setup, builds and tests. The shared [agent guide](AGENTS.md) and [orchestration protocol](docs/ORCHESTRATOR.md) govern contributor agents. [Desktop architecture](docs/DESKTOP_ARCHITECTURE.md) · [Threat model](docs/THREAT_MODEL.md) · [Third-party notices](docs/THIRD_PARTY_NOTICES.md) · [Benchmarks](docs/PERFORMANCE_BENCHMARKS.md).

## Feedback and licensing

Report reproducible issues through [GitHub Issues](https://github.com/peteVo/unilens/issues), including your platform, application version and steps to reproduce. Do not attach private coursework, credentials, calendar URLs, tokens or personal databases. Public release and root license selection remain pending; public source visibility alone is not an open-source license.
