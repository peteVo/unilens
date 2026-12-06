# ZCode — compatibility pointer and history

The single active model and execution policy is now [docs/ORCHESTRATOR.md](ORCHESTRATOR.md#zcode--hard-glm-53-flash-gate). Read it with [AGENTS.md](../AGENTS.md) and [HANDOFF.md](../HANDOFF.md). This file does not create an alternate policy.

Historical record (2026-12-06 M10 takeover): the configured plan exposed GLM-5.4 and GLM-5.3-Flash, not non-Flash GLM-5.3. Under the original GLM-5.3 requirement, no compliant worker could be spawned and ZCode worked sequentially. The owner subsequently authorized GLM-5.3-Flash with at most High effort for all ZCode workers; the universal protocol supersedes the old prohibition. Earlier policy remains available in Git history. Codex's separate Luna-only rule and .codex/config.toml remain unchanged.
