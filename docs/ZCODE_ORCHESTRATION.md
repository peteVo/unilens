# UniLens — ZCode orchestration and model policy

This is the workflow contract for sessions run under **ZCode**. It is an owner-authorized exception dated 2026-12-06 and replaces the Codex model gate in [AGENTS.md](../AGENTS.md) and [docs/ORCHESTRATOR.md](ORCHESTRATOR.md) **for ZCode sessions only**. Codex sessions keep the GPT-6 Luna-only policy unchanged. A ZCode session must not modify `.codex/config.toml` or invoke Codex because of this policy. Milestones, gates, resource limits, security rules and the ledger in [PLANS.md](../PLANS.md) apply to both harnesses without change.

## Models

| Role | Required configuration |
| --- | --- |
| Orchestrator (lead) | GLM-5.4 with High reasoning effort |
| Subagent | GLM-5.3 with at most High reasoning effort: Low for simple research and documentation, Medium where the model supports it for straightforward implementation, High for complex coding, debugging and security review |

Forbidden in every delegated agent, at any depth:

- GLM-5.4 as a subagent.
- Any reasoning effort above High, including `xhigh` and `max`.
- Inherited or unspecified subagent models. This covers `model: inherit` definitions and built-in or plugin agent types that cannot be shown to pin GLM-5.3.
- Any GPT, Claude or other non-GLM-5.3 model. Other GLM variants are different models, not GLM-5.3: the provider registry lists `GLM-5.3` and `GLM-5.3-Flash` separately, so `GLM-5.3-Flash` is not an allowed substitute.
- Automatic fallback to another or a more expensive model when a spawn fails, a quota is exhausted or a model is unavailable.

## Verify before every delegation

1. List the configured models. Proceed only if a row for GLM-5.3 exists with the exact model ID, is not disabled, and note which reasoning levels it exposes. If GLM-5.3 is absent, use the sequential fallback and record that in the ledger.
2. Delegate only through custom agent definitions in `.zcode/agents/*.md` (project or user scope) that pin both the model and the level. Never spawn a built-in type such as Explore, general-purpose or a plugin agent whose definition inherits the session model.
3. A pinned definition has this frontmatter, with the provider ID copied from the model list:

   ```yaml
   ---
   name: glm-5-3-high
   description: Implementation, debugging or review worker for narrowly scoped UniLens tasks.
   model: <providerId>/GLM-5.3
   thoughtLevel: high
   ---
   ```

   Use `thoughtLevel: low` for research and documentation. `medium` is allowed only if the model list offers it. Narrow `tools` to what the task needs. Keep the definition out of the repository if its provider ID is tied to a personal account plan, and record the path in the ledger instead.
4. Check the effective runtime settings for the first spawn of a session wherever the harness exposes them: the agent's own model identity, session or rollout logs. If they do not show GLM-5.3 at the requested level, stop that agent, preserve its work and continue sequentially.
5. Pass this policy into every assignment. Nested delegation needs lead approval and identical enforcement.

If the required configuration is unavailable or cannot be verified, the orchestrator performs the task sequentially instead of spawning an incorrectly configured agent.

## Orchestrator responsibilities

The GLM-5.4 High orchestrator owns architecture and technical decisions, milestone planning and dependency management, narrowly scoped assignments, review and integration of contributions, security and migration decisions, final milestone acceptance and the durable ledger. Implementation, testing, research, documentation and independent review may be delegated to verified GLM-5.3 subagents when that saves credits.

Limit concurrency to two subagents. Do not start dynamic workflows that bypass the model or concurrency limits. Reuse a verified agent for closely related tasks, give it focused context and a narrow assignment, and serialize builds and browser tests on the ThinkPad.

## Ledger

For each delegated task record the requested model and effort, the observed identity where available, and the task and commit. Never record tokens, secrets or personal data.

## Record

- **2026-12-06 (M10 takeover).** The configured provider exposed only GLM-5.4 and GLM-5.3-Flash, and the provider registry did not offer GLM-5.3 on the active plan. No compliant subagent could be configured, so no subagent was spawned and the orchestrator worked sequentially. The Codex policy, `.codex/config.toml` and all existing gate text were left unchanged.
