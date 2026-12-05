# UniLens — Codex orchestration protocol

Primary development machine: ThinkPad X13 running Omarchy (Arch Linux). This document is a workflow contract, not an executable orchestration system. Use actual available Codex features and permissions; do not invent agent tools, flags, background guarantees or model access.

## Start and resume

Lead reads AGENTS.md, GOAL.md, PLANS.md, README.md, relevant docs and code. Inspect git status --short, git branch --show-current, git remote -v, current commits, PRs if authorized/available, node/pnpm versions, disk/RAM/CPU and existing test ports. Do not print credential-bearing remote URLs or secret values. If dirty, preserve changes and use a separate authorized branch/worktree or stop conflicting edits. Establish baseline with the pinned dependencies and an isolated synthetic test environment; record pre-existing failures. No live university access or provider calls needed.

The lead retains the user-selected model and remains responsible for architecture, security and final acceptance. Every `spawn_agent` call must explicitly set `model: "gpt-6-luna"` and `reasoning_effort: "max"`. This applies to every delegated role and all descendants. Include the same rule in each assignment. Codex supports subagent-only defaults under `[agents]` via `default_subagent_model` and `default_subagent_reasoning_effort`. Explicit arguments are still required.

Check each newly spawned agent's effective model and reasoning effort in available runtime metadata. Report when the runtime omits this information. On resumption, recover commits, worktree changes and outstanding requirements before interrupting active agents with different or unverified settings. Assign only unfinished work to GPT-6 Luna Max. If the requested combination is unavailable or rejected, the lead executes the work sequentially.

## Roles and ownership

| Role | Responsibility |
|---|---|
| Lead/orchestrator | Scope, dependencies, contracts, task ownership, branch/worktree setup, review, integration, ledger, final gates. |
| Repository/platform agent | Rebrand compatibility, Linux runtime, backup/recovery, sync/hosting research, operational docs. |
| Document/UI agent | Library, viewer, annotations, responsive/accessibility/i18n, translation UX. |
| AI/data agent | Retrieval, model adapters, source provenance, citation checks, OCR/translation algorithms and evaluation. |
| Learning agent | Exercise tutor, review scheduling, quizzes, mastery and graphs once contracts exist. |
| QA/security reviewer | Independent regression, tenant/egress/prompt injection checks, migration and accessibility review. Prefer read-only review until explicitly assigned fixes. |

Roles are capabilities, not simultaneous processes. Start with at most two implementation workers plus lead on the ThinkPad; reduce to one if resources or tool limits require it. Serialize builds, browsers, package installs and real model/OCR workloads. No local large model download, Docker, sudo or remote desktop connection by default. Use mocks and fixture-backed adapters for routine tests. Optional desktop GPU serving is a separately approved later task, never expose a model endpoint publicly without authentication/network review.

## Delegation packet

Each task must state:
- milestone ID and desired outcome; relevant existing files and contracts;
- isolated branch/worktree and exclusive write scope; read-only paths;
- dependencies, acceptance tests, explicit exclusions and risk boundaries;
- commands and time/resource budget suitable for this machine;
- return contract: commit SHA, changed files, tests actually run/results, remaining issues, migration/compatibility concerns, recommended next steps.

Subagents do not spawn additional agents without lead approval. Do not edit PLANS.md or shared integration files concurrently; send ledger updates to lead. Do not merge, push, change remotes, deploy or use credentials unless specifically authorized. No destructive git operations; do not overwrite existing state.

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

## Suggested initial lead prompt

Read AGENTS.md, GOAL.md, PLANS.md and docs/ORCHESTRATOR.md. I am developing UniLens locally on my ThinkPad with Omarchy Linux. Act as lead orchestrator. Audit the current repository and establish a synthetic baseline; then complete M0 in small tested slices. Delegate independent work to at most two implementation agents where supported; use sequential roles otherwise. Preserve existing data and all functionality, keep the ledger updated and proceed to the next safe unblocked milestone after verified acceptance. Do not spend money, deploy, access live university systems, push or change remotes without my explicit authorization. At any interruption leave a reproducible checkpoint.
