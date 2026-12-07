# UniLens — universal orchestration protocol

One development protocol, multiple coding environments. [AGENTS.md](../AGENTS.md) is the common contract, [GOAL.md](../GOAL.md) the product goal, [PLANS.md](../PLANS.md) the roadmap/evidence, and [HANDOFF.md](../HANDOFF.md) the compact live checkpoint. This is a behavioral contract, not an executable scheduler or guarantee of automatic quota recovery.

## Select the active runtime policy

Identify the **coding harness** (Codex, ZCode, Antigravity), not merely the model/vendor name. Verify the actual runtime settings, available models and supported tool schemas. Owner-approved policies below apply only within their matching harness and do not authorize invoking another provider or changing its configuration. If identity is ambiguous, ask only when essential; otherwise use the current lead sequentially without delegation. Never silently fall back to an unauthorized model.

| Environment | Lead / planner | Routine delegated work | Optional escalation |
|---|---|---|---|
| Codex | Owner-selected lead | GPT-6 Luna Max only | None outside Luna |
| ZCode | GLM-5.4 High | GLM-5.3-Flash, at most High | None outside Flash |
| Antigravity | Gemini 4 Neon High | Native Gemini 4 Hydrogen executor (Medium if available); additional custom Flash-tier workers | Bounded Claude review / difficult slice, only when verified and included in quota |

All delegated roles count toward a global cap of two additional active workers (including reviews and descendants). Native Antigravity planner/executor pairing is not an extra custom worker. Nested delegation is disabled by default; if specifically approved, all restrictions and the global cap still apply. In any harness, unavailable/incorrect/unverifiable delegation means sequential work, not an expensive fallback. If an active worker violates policy, preserve its work, stop it promptly and do not rely on unverified results. Never expose private runtime transcripts, account identifiers or secrets in Git.

### Codex — hard Luna gate

- Every explicit `spawn_agent` at any depth must select `model: "gpt-6-luna"` and `reasoning_effort: "max"`, including implementation, planning, exploration, testing, reviewer, replacement and resumed agents. No GPT-6 Sol, GPT-6.2 Sol, non-Luna, inherited or unspecified workers, even for short tasks. Lead retains owner-selected model.
- Preserve `.codex/config.toml` subagent-only defaults. Validate project trust and accepted CLI configuration, then explicitly select the model on each spawn. Check effective runtime metadata where available; if identity cannot be established, stop that delegation and work sequentially. Never guess aliases or use Sol as a fallback.
- Do not use the other harness policies as exceptions to the Codex gate.

### ZCode — hard GLM-5.3-Flash gate

- Lead GLM-5.4 High. **All** subagents must be exactly GLM-5.3-Flash at Low, Medium if offered, or High; never above High. GLM-5.3 and GLM-5.3-Flash are distinct. Owner authorized Flash after registry evidence showed it was available on the Start Plan and the non-Flash variant was not. This supersedes the earlier prohibition of Flash.
- No GLM-5.4, non-Flash GLM-5.3, GPT, Claude, inherited/unspecified models, dynamic workflows bypassing limits or automatic fallback for delegated work.
- Check provider model list and pin exact model/effort in supported user/project `.zcode/agents/*.md` definitions or verified native settings. Example only: `model: <verified-provider-id>/GLM-5.3-Flash`, `thoughtLevel: high`; use the actual registry ID, not a guessed alias. Medium only if offered. Do not commit account/plan-specific identifiers or credentials; use user-scoped definitions in that case.
- Verify effective settings, pass the gate to assignments and use sequential fallback if unavailable. Do not modify .codex/config.toml or invoke Codex.
- Historical ZCode policy and takeover note are retained at [ZCODE_ORCHESTRATION.md](ZCODE_ORCHESTRATION.md) as a pointer/history, not a second active contract.

### Antigravity — Gemini by default, Claude sparingly

- Preferred native Orchestrator configuration: Gemini 4 Neon High planner and Gemini 4 Hydrogen executor at Medium when offered (otherwise economical supported Hydrogen level). Owner selects/checks these under Settings → Models → Orchestrator Settings. Verify active configuration and plan; do not assume every setting is available.
- Routine extra workers use only the checked-in custom agents in `.agents/agents/` with explicit `model: flash`, supported tools and sandbox. No inherited, unspecified, Pro-tier, Neon or Carbon additional workers. Avoid Boost, Swarm, Teamwork, dynamic workflows and built-in agents whose model cannot be verified; do not guess exact model IDs or thinking levels from a tier.
- **Optional Anthropic escalation, owner-authorized 2026-12-06, only inside Antigravity:** use Claude for unusually difficult architecture decisions, migration/IPC/security review, stubborn debugging, or a release-blocking risk after normal Gemini work identifies a concrete need. Prefer a single bounded read-only review or a small targeted fix. If the installed model selector offers them within the subscription, Claude Opus 5.5 may be explicitly selected as a temporary planner or review lead; Claude Sonnet 5.5 may be explicitly selected as a temporary executor/reviewer. Use the actual offered names/levels; never fabricate a model or claim a custom `pro` tier pins Claude. The native planner/executor settings or a separately scoped local conversation are the supported selection route; if automatic explicit selection is not exposed, record an optional owner handoff and continue Gemini work.
- **Quota discipline:** default Gemini handles routine implementation, exploration, tests, docs and integration. At most one bounded Claude escalation per milestone unless owner approves another; only use remaining included quota, never buy credits or enable overages. Do not run Claude continuously, make it a permanent executor, spawn Claude descendants, or require Claude to pass a gate. Record the concrete question, model, observed identity where available, result and reason. Return to default Gemini afterward. If Claude is unavailable/exhausted or would require paid usage, continue with authorized Gemini or record the unresolved independent review gate. No fallback to a paid/external API. This exception is not available in Codex/ZCode.
- The model tier in custom-agent YAML is not proof of exact model or effort. Check runtime where possible; use no additional workers if their Flash tier cannot be established. Browser/visual testing is welcome only through authorized local synthetic workflows, never access private accounts or use an unverified extra model. Keep sandbox enabled and overages off.
- Native configuration references: [models](https://antigravity.google/docs/models/), [custom subagents](https://antigravity.google/docs/subagents/), [customization discovery](https://antigravity.google/docs/customization-discovery/). Version/plan differences must be checked locally. Claude optional escalation is a development policy, not an Anthropic integration in the UniLens product.

## Start and resume

Lead reads AGENTS.md, GOAL.md, HANDOFF.md and relevant PLANS.md sections, then README/relevant docs and source. Inspect git status --short, branch, upstream, recent commits, worktrees, PRs if authorized/available, versions, resources and test ports. Do not print credential-bearing remotes. Stop other writers/auto-resumers before editing the same checkout; preserve dirty work and use isolated authorized worktrees or stop conflicting changes. Compare implementation checkpoint to Git; avoid repeated full audits. Use pinned dependencies and isolated synthetic state. Verify targeted baseline; record pre-existing failures. No live university access or real provider calls required for routine implementation.

## Roles and ownership

| Role | Responsibility |
|---|---|
| Lead | Scope, dependencies, contracts, task ownership, review, integration, ledger/handoff, final gates |
| Desktop engineer | Native shell, sandboxed IPC, runtime, lifecycle, tray and notifications |
| Backend/storage engineer | Runtime parity, SQLite, managed files, migration, indexing, recovery |
| AI engineer | Model manager, retrieval, provenance, OCR/translation and evaluation |
| Learning engineer | Study generation, tutor, spaced repetition, exams and concepts |
| UI/UX engineer | Onboarding, document UX, accessibility, localization and responsive layouts |
| Release engineer | Windows/Linux packaging, CI, signing/update trust, release candidates and docs |
| QA/security reviewer | Independent scoped regression, threat model, installed-app and migration review |

Roles are capabilities, not simultaneous processes. Choose the active provider's authorized workers for any role. Reduce concurrency on the ThinkPad; serialize builds, browsers, dependency installs and real model/OCR. No large downloads, Docker, sudo or remote GPU connections by default. Never expose a model endpoint without reviewed authentication and network boundaries.

## Delegation packet

Each assignment specifies milestone, desired outcome, relevant files/contracts, isolated worktree/branch and exclusive write scope, dependencies, acceptance tests, exclusions and risk boundaries, resource/command limits, and authorized model. Workers return commit SHA or scoped diff, changed files, actual commands/results, skipped checks, risks and next steps. Reviewers default to read-only. Lead alone writes PLANS.md/HANDOFF.md/docs/DEFECTS.md and integrates/pushes within the authorized scope. No nested spawn by default, no independent push/deploy/credential use or destructive Git. Record requested/observed model and effort where supported, task and commit without personal runtime data.

## Execution loop and release priorities

1. Pick smallest safe unfinished slice using HANDOFF.md and PLANS.md dependencies. Preserve M0–M9 and current Phase II implementation; do not restart M10. Resolve shared contracts before parallel work; serialize schema, lockfiles and integration paths.
2. Delegate only verified independent work or execute sequentially. Implement actual changes and targeted regression tests. If an agent fails, recover work and retry a bounded fix once; record persistent blocker and continue unrelated safe tasks.
3. Review changes against contracts and security, migration, provenance and privacy. Independent review is required for high-risk changes as applicable; if unavailable, distinguish lead self-review and leave the required independent gate open rather than fabricating it.
4. Integrate reviewed slices non-destructively, run targeted then shared gates at integration boundaries. Fix or revert only own changes; never weaken tests. Keep web and desktop builds passing.
5. Update HANDOFF.md (implementation checkpoint/next action/status/blockers) and PLANS.md (actual evidence and status) before moving on. Make local commits; identify code checkpoint or parent rather than attempting to embed a commit's own hash inside it. Only lead writes shared ledger files. Do not require chat history for resumption. Archive completed phase logs with links and preserve evidence.
6. Continue the next safe slice. At interruption record exact worktree/branch/commits, uncommitted changes, test results, outstanding gates and next task. Verify Git on provider handover. Do not promise unsupervised quota recovery.

Active work is Phase III M29–M35; reopen unmet M15–M28 acceptance, start with the actual defect ledger and fix CI, then verify installed user journeys. No feature expansion. A partially verified dependency may expose a stable contract for independent work but cannot satisfy an unresolved release gate. Prioritize installable binaries, native storage/migration and user onboarding; no publication until authorized. Reuse verified workers and tests, provide focused context, avoid broad repeated audits, serialize heavy work, and do not consume premium models just because a worker fails.

## Local setup and verification

Node.js 24 and pnpm 11.25.0, frozen install; read actual scripts before running. Isolated synthetic web state with distinct generated secrets only if absent; pnpm db:migrate, pnpm build, pnpm test, relevant PLAYWRIGHT_CHANNEL=chromium pnpm test:e2e. For packaged app follow docs/DESKTOP_ARCHITECTURE.md and apps/desktop/package.json; verify installed application independently of web/dev tests. Do not overwrite .dev.vars or .wrangler, use personal profiles or claim physical Windows from Linux. Record actual counts and evidence. Test real AI quality, actual clean-system installs, signed update trust, rollback and physical devices as separate acceptance gates.

## Remote verification loop

Follow the explicit owner authorization in [AGENTS.md](../AGENTS.md#owner-authorization--phase-iii-remote-verification-2026-12-07). The lead runs relevant local checks, integrates, commits and pushes coherent tested slices normally (never force), checks the exact SHA's Windows/Linux CI and investigates failures from logs/traces. Reproduce, fix, add regression coverage, push the repair and inspect remote results again. Run the existing free desktop-candidates workflow for current tested commits when required, inspect native packaging and downloadable artifact evidence. No publication or paid usage. A pending/failed/skipped or older-SHA check is not a pass. Log CI links and actual outcomes; keep working on independent safe tasks while checks run. If remote access, quota or branch protection prevents verification, document the blocker and continue local work; do not stop solely because M28 has external gates.

## Stop and authorization gates

Defer on quota, resource exhaustion, conflicting user edits, unavailable credentials, security risks, destructive migration or approval-gated actions; continue independent safe tasks. No circumventing permissions, force push, unauthorized remote changes, billing, overages, store/signing expenses, publication, deployment, live university access or private uploads without specific owner authorization. No automatic external-provider fallback. Separate implementation complete from verification pending, blocked and passed.

## Universal start/resume prompt

Read AGENTS.md, GOAL.md, HANDOFF.md and relevant PLANS.md sections plus docs/ORCHESTRATOR.md. Identify the active coding environment and strictly follow its authorized model, delegation, resource and security policy. Recover current progress from Git and HANDOFF.md; preserve existing work and continue the first safe unfinished slice of M29–M35 and carried-forward acceptance, without restarting completed milestones. Implement, test, review, integrate, commit and push authorized slices; inspect exact-commit remote CI, fix failures, update HANDOFF.md, PLANS.md, docs/DEFECTS.md and user-facing docs after each slice, and continue until all achievable functional gates pass or no safe work remains. Record pending external evidence honestly. No unauthorized spending, pushes, publication, deployment or private-data access. Start implementation now.
