# UniLens — Codex orchestration protocol

This document is the contract for **Codex** sessions. Sessions run under ZCode follow the separate model and delegation policy in [ZCODE_ORCHESTRATION.md](ZCODE_ORCHESTRATION.md); milestones, gates, resource limits and ledger rules are shared.

Primary development machine: ThinkPad X13 running Omarchy (Arch Linux). This document is a workflow contract, not an executable orchestration system. Use actual available Codex features and permissions; do not invent agent tools, flags, background guarantees or model access.

## Start and resume

Lead reads AGENTS.md, GOAL.md, PLANS.md, README.md, relevant docs and code. Inspect git status --short, git branch --show-current, git remote -v, current commits, PRs if authorized/available, node/pnpm versions, disk/RAM/CPU and existing test ports. Do not print credential-bearing remote URLs or secret values. If dirty, preserve changes and use a separate authorized branch/worktree or stop conflicting edits. Establish baseline with the pinned dependencies and an isolated synthetic test environment; record pre-existing failures. No live university access or provider calls needed.

The lead retains the user-selected model and owns final acceptance. **Every subagent must be GPT-6 Luna only. Never spawn any Sol agent (including GPT-6.2 Sol), any other non-Luna model, or a default/unspecified agent.** The rule covers all roles, independent reviewers, auxiliary tasks and descendants. Existing Luna Max reasoning is retained.

Before each spawn, use explicit `model: "gpt-6-luna"` and `reasoning_effort: "max"` in the supported tool schema. The checked-in `.codex/config.toml` sets subagent-only defaults under `[agents]`; confirm these are accepted by the installed CLI/project trust and preserve the lead model. Explicit arguments remain required. Do not guess unsupported aliases, omit the model, or switch to Sol if quota, configuration or a spawn fails. Execute sequentially if no verified Luna delegation is possible. Inspect effective runtime metadata when available; stop a wrong-model or unverifiable agent promptly, preserve its work, and recover only unfinished tasks locally or with verified Luna. Inherit the rule in all assignment packets. No nested spawn without lead approval and identical model enforcement.

## Roles and ownership

| Role | Responsibility |
|---|---|
| Lead/orchestrator | Scope, dependencies, contracts, task ownership, branch/worktree setup, review, integration, ledger, final gates. |
| Desktop engineer (Luna) | Electron spike, sandboxed IPC, packaged native runtime, lifecycle, tray and notifications. |
| Backend/storage engineer (Luna) | Hono runtime parity, native SQLite, file storage, migration, indexing, recovery. |
| AI engineer (Luna) | Model manager, inference, retrieval, provenance, OCR/translation and real-model evaluation. |
| Learning engineer (Luna) | Study generation, tutor, spaced repetition, exams and concepts. |
| UI/UX engineer (Luna) | First-run, document UX, accessibility, localization, responsive desktop/mobile. |
| Release engineer (Luna) | Windows/Linux packaging, CI, signed updates, documentation and release candidates. |
| QA/security reviewer (Luna) | Independent regression, threat model, installed-app and migration review. Prefer read-only review until assigned fixes. |

Roles are capabilities, not simultaneous processes. Start with at most two implementation workers plus lead on the ThinkPad; reduce to one if resources or tool limits require it. Serialize builds, browsers, package installs and real model/OCR workloads. No local large model download, Docker, sudo or remote desktop connection by default. Use mocks and fixture-backed adapters for routine tests. Optional desktop GPU serving is a separately approved later task, never expose a model endpoint publicly without authentication/network review.

## Delegation packet

Each task must state:
- milestone ID and desired outcome; relevant existing files and contracts;
- isolated branch/worktree and exclusive write scope; read-only paths;
- dependencies, acceptance tests, explicit exclusions and risk boundaries;
- commands and time/resource budget suitable for this machine;
- return contract: commit SHA, changed files, tests actually run/results, remaining issues, migration/compatibility concerns, recommended next steps.

Subagents do not spawn additional agents without lead approval. Do not edit PLANS.md or shared integration files concurrently; send ledger updates to lead. Do not merge, push, change remotes, deploy or use credentials unless specifically authorized. No destructive git operations; do not overwrite existing state.

## Phase II execution priorities

Read the M10–M28 gates in PLANS.md. Start with the architecture spike, native backend/storage contracts and real installed-app smoke. Do not parallelize incompatible migrations, package/lockfile modifications or desktop IPC contracts. Keep existing web/CI workflows passing. Follow release train: Desktop Alpha M10–M15, Public Beta M16–M22, Stable M23–M28. Public distribution is a separate owner-approved gate; prepare candidate builds and document exact evidence without unauthorized publication.

Minimize credit consumption: at most two active implementation workers on the ThinkPad; use reviewers sequentially when possible, reuse verified Luna agents for closely related tasks, pass focused context and explicit acceptance tests, avoid repeated broad audits and unnecessary duplicate test runs. Never substitute Sol to accelerate work. Serialize package builds/browser/OCR jobs and checkpoint before usage interruption. Record model/effort requested, observed identity where available, and task/commit in the ledger without private session data.

## Execution loop

1. Lead picks smallest unblocked slice from PLANS.md, writes task packet, resolves contracts and creates isolated branches/worktrees when permitted. Independent tasks only; serialize schema/lockfile/common components.
2. Delegate or execute; require tests and clean task commits. If an agent fails, inspect logs, retry a bounded fix or reassign once; record persistent blockers and continue unrelated safe slices.
3. Review changed files and tests against contracts. Require independent review for tenant auth, migrations, secrets, AI egress, backup/restore and persistent identifier changes.
4. Integrate one reviewed slice at a time using non-destructive Git operations, run targeted then shared gates; if integration fails isolate regression and fix or revert only own changes. Never hide failures by weakening tests.
5. Update PLANS.md ledger and relevant docs before selecting next task. Preserve reproducibility, local setup, EN/DE/VI, and existing behavior. Do not advance a dependent milestone until acceptance is met or scope explicitly revised.
6. At a stop condition record exact branch/commits/worktree locations, results, outstanding risks and the next task. Resume by validating repository state and ledger.

## Local setup / test guidance

Use Node.js 24 and pnpm 11.25.0 as pinned. From an isolated clean checkout use pnpm install --frozen-lockfile, create .dev.vars from example only if absent (distinct random secrets, never commit), pnpm db:migrate, pnpm build, pnpm test. Use pnpm exec playwright install chromium if needed, then PLAYWRIGHT_CHANNEL=chromium pnpm test:e2e. Check documented port overrides and isolate local Wrangler data from personal state. Start app with pnpm dev (loopback) or documented finished-build runner. Read actual package scripts before using commands. Do not assume Windows runner works on Linux; document and test equivalent Linux path rather than replacing Windows support.

## Stop and permission gates

Stop or defer if rate/usage limits, exhausted memory/disk, conflicting user changes, unavailable credentials, security issues, destructive migration, external network/service cost, or an approval-gated action blocks work. Continue independent safe tasks where possible. No circumventing sandbox/permissions or claiming unattended continuation. No actual deployments, paid services, university account interactions or uploads of private documents without specific user approval. Do not force push, auto-merge PRs or change repository settings without explicit authorization. Report real failures and evidence, not optimistic status.

## Suggested Phase II lead prompt

Read AGENTS.md, GOAL.md, PLANS.md and docs/ORCHESTRATOR.md. Develop UniLens on my ThinkPad running Omarchy. Start M10 and autonomously implement the approved M10–M28 desktop release roadmap in tested, reviewable slices. Preserve completed M0–M9 and all existing data and functionality. Produce installable Windows/Linux release candidates with GUI setup and optional AI; no end-user terminal or developer tooling. **All subagents and descendants MUST be GPT-6 Luna only, explicitly model gpt-6-luna with existing max reasoning. NEVER spawn Sol or any other model. If Luna is unavailable, work sequentially.** At most two implementation workers, bounded resource use and independent review. Implement, test, integrate, commit locally and update PLANS.md; continue the next unblocked milestone. Do not publish, deploy, incur costs, push, access live university systems, transfer private data or change remotes without specific authorization. Stop at verified completion or no safe runnable work; preserve a resumable checkpoint.
