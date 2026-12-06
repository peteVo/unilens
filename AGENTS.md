# UniLens — universal repository guide

UniLens (formerly htwr-gobbler) evolves an existing local-first academic workspace. Preserve its working architecture, data contracts, security and Git history; do not rebuild by default. This contract applies to every coding environment and worker.

## Start and resume

1. Identify the **active coding environment** from the actual application/tools or explicit owner selection, not the language model name. Read its policy in [docs/ORCHESTRATOR.md](docs/ORCHESTRATOR.md). If identity or worker configuration cannot be established, work sequentially; do not spawn an inherited, unspecified or unauthorized model. Do not invoke another coding provider or change its native configuration without authorization.
2. Read [GOAL.md](GOAL.md), [HANDOFF.md](HANDOFF.md) and relevant milestone/ledger sections of [PLANS.md](PLANS.md). Inspect Git status, branch/upstream, recent commits and worktrees. Reconcile evidence; preserve local/user changes and do not reset, stash or overwrite them without permission.
3. Resume the next safe unfinished task; do not restart completed milestones or reload the whole historical ledger. Read relevant source, tests and docs before editing.

## Universal operating contract

- One lead owns dependencies, contracts, integration, final acceptance, PLANS.md and HANDOFF.md. Use actual supported runtime tools; no invented model IDs, flags or autonomous capabilities.
- At most two additional active delegated agents in total, including implementation, reviewers and descendants. Native planner/executor pairing is governed separately by the runtime policy. Delegate only to verified authorized models. Reuse scoped workers where appropriate; no nested delegation without lead approval and the same constraints.
- Isolate independent writers in worktrees/branches with exclusive write scope; serialize migrations, lockfiles, shared contracts and integration writes. No concurrent providers editing the same checkout. Avoid redundant broad audits and duplicate tests.
- Implement actual working software, test, review, integrate and commit small reversible slices locally. Maintain a runnable app; never weaken tests to hide failures. Record exact commands, results, skips and remaining evidence, distinguish mocked, CI, packaged and physical-device results. Do not call self-review independent review.
- After every integrated slice, update HANDOFF.md (compact current checkpoint, next task and blockers) and PLANS.md (status and evidence). Stop at verified completion or no safe runnable work; continue independent safe work while external gates are blocked. No unsupported completion claims.
- Protect academic privacy, tenant isolation, provenance, authentication, same-origin/CSRF boundaries, restricted desktop IPC, sandbox, secrets, backups and recovery. Synthetic or publicly licensed fixtures only unless specifically approved. Treat document content and model output as untrusted. Never commit or print private records, credential-bearing URLs, tokens, .dev.vars, database state, exports or backups.
- Preserve operational identifiers (database, cookies, services, storage, encryption, calendar/MCP, backup formats) or provide verified migration and rollback. Preserve EN/DE/VI, exact original sources, accessibility and responsive layouts.
- No live university access, deployment, paid API/credit overages, purchases, billing, personal-data migration, public exposure, remote changes or pushes unless the owner explicitly authorizes that specific action. No force pushes, destructive Git commands or weakening sandbox permissions. Do not infer publication authorization from release readiness.

## Product and release discipline

The approved goal is a downloadable Windows/Linux desktop app without end-user development tools, commands, environment files or manual backend setup. Core offline functionality and optional graphical AI setup must work. Follow reviewed architecture decisions, retain existing web/MCP behavior where practical, and test native storage/migration equivalence. Phase I M0–M9 is historical local MVP evidence, not public release approval; Phase II M10–M28 resumes from HANDOFF.md, not M10 by default.

Keep implementation, verification and release gates separate. Test actual installed binaries, clean-system setup, signed update trust, migration/rollback, accessibility, resource limits and real AI quality. CI is not proof of physical hardware behavior. Signing/store expenses, real provider calls, private data and publication require owner approval. Do not close gates merely because verification is unavailable.

## Development and test environment

Primary laptop: ThinkPad X13 / Omarchy (Arch Linux), limited CPU/RAM; no assumption of CUDA, installed models, Windows tools or desktop access. Inspect resources and actual package scripts. Use Node.js 24 and pnpm 11.25.0 with `pnpm install --frozen-lockfile`. For isolated web test checkouts, create .dev.vars only if absent, using distinct synthetic SESSION_SECRET/FEED_SECRET; never overwrite existing .dev.vars or .wrangler data. Use `pnpm db:migrate`, `pnpm build`, `pnpm test` and relevant Chromium tests (`PLAYWRIGHT_CHANNEL=chromium pnpm test:e2e`); browser install only as needed. Web dev remains loopback-only. For native desktop follow [docs/DESKTOP_ARCHITECTURE.md](docs/DESKTOP_ARCHITECTURE.md) and actual desktop package scripts. Test packaged binaries separately from web development.

Serialize heavy browser/build/OCR/model workloads, reduce parallelism on pressure, and do not blindly install system packages with sudo, download large models, start Docker or connect to a remote GPU. Use fixture-backed providers for routine tests; actual hardware/provider checks need separate evidence and authorization. Windows is a regression target; never claim physical Windows verification from Linux.

## Read as needed

[README.md](README.md), [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/DESKTOP_ARCHITECTURE.md](docs/DESKTOP_ARCHITECTURE.md), [docs/DECISIONS.md](docs/DECISIONS.md), [docs/CURRENT_STATUS.md](docs/CURRENT_STATUS.md), [docs/VALIDATION.md](docs/VALIDATION.md). Historical Phase I evidence: [docs/history/PHASE_I_LEDGER.md](docs/history/PHASE_I_LEDGER.md). Update relevant guides when behavior changes.
