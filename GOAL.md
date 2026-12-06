# UniLens — product goal

Formerly htwr-gobbler. Evolve the existing local-first academic organizer into an affordable, evidence-grounded university workspace for collecting, organizing, understanding, practicing and mastering coursework. RWTH Aachen is the first integration, not a hardcoded product boundary.

## Current objective — Phase II (approved 2026-12-06)

Publish UniLens as a polished, local-first Windows and Linux desktop application for ordinary university students. Phase I M0–M9 delivered a verified local MVP; it is not the final product. Phase II is defined by [M10–M28 in PLANS.md](PLANS.md#phase-ii--desktop-product-and-public-release-approved-2026-12-06).

The finished experience is download → graphical install → launch → language/profile setup → import coursework → optional graphical AI setup → study → reliable updates. No end-user Node.js, pnpm, Wrangler, Python, Docker, Git, manual environment files, ports, database migrations, or command-line model installation. Offline academic organization remains usable without AI or an external account.

Prefer a measured Electron + existing React/TypeScript/PDF.js/Hono architecture spike, then a production-ready local SQLite and managed-files backend with migration/rollback. Retain the web/PWA/MCP adapters where practical. Do not decide the shell or rewrite the application without a reviewed ADR and working prototype.

Deliver an installable Desktop Alpha (M10–M15), intelligent Public Beta candidate (M16–M22), and Stable Release candidate (M23–M28). Improve scalable indexing, source-grounded study generation, batch layout-aware translation, personal tutoring, exam analysis, automatic concept suggestions and optional private cross-device access. Prioritize functionality that genuinely saves students time instead of merely adding manual data-entry screens.

Keep the local core free, privacy-first and accessible in English, German and Vietnamese. Optional inference providers, model downloads, university integrations and remote connectivity must have clear consent, resource limits and costs. Preserve academic records and existing capabilities. Public releases, store submissions, signing costs, live university access and private-data migration require explicit owner approval.

Every subagent and reviewer, at any depth, must use GPT-6 Luna only; never spawn Sol or any other model. Retain the current Luna Max reasoning default. The lead may keep the user's selected model. If delegation cannot satisfy the Luna requirement, perform work sequentially. That rule is for Codex sessions; ZCode sessions follow [docs/ZCODE_ORCHESTRATION.md](docs/ZCODE_ORCHESTRATION.md).

### Public-release acceptance

- Clean Windows 11 and Linux Ubuntu/Fedora/Arch installations tested with actual packaged binaries, no developer prerequisites; first run, update, uninstall and migration/rollback verified.
- Graphical optional AI setup, reliable offline core, verified data backups and restores, no silent cloud egress.
- Representative real academic workflows and AI quality measured with authorized/public material; synthetic provider tests are not sufficient to certify quality.
- Measured startup/RAM/indexing, keyboard and screen-reader access, independent security review, verified signing/update trust, license/SBOM review and no release-blocking bugs.
- Download page, support and privacy documentation, exact artifact hashes, release notes, beta feedback and owner approval before publication. Do not claim completion for unverified platform or external gates.

## Outcome

A student can import or synchronize a module's authorized coursework, see reliable deadlines and changes, read a lecture in its original or translated language, ask questions about text/formulas/diagrams with page citations, find material relevant to an exercise, learn with hints and retrieval practice, and prepare for exams using a transparent topic mastery model. The same workspace is usable on laptop and phone. Local operation works without a paid AI subscription; optional services require explicit configuration and consent.

## Scope and product priorities

1. Preserve the existing academic dashboard, modules, calendar/source imports, tasks, source health, reminders, recovery, local assistant, EN/DE/VI UI, MCP and backups.
2. Rebrand the user-facing application to UniLens without disrupting existing records, credentials, identifiers or installed deployments. Audit the real code, not just docs.
3. Provide reliable Linux-native local operation, document ingestion, monitoring and recovery; design optional secure cross-device sync. Resolve the documented Cloudflare Free CPU gate through measurement and alternatives, not by silently enabling billing.
4. Build a module-oriented document library and PDF workspace with original-page access, annotations, selected-text/region contextual Q&A, multimodal evidence and citations.
5. Improve grounded AI with hybrid retrieval, explicit unsupported responses, provider/model abstraction, configurable privacy policies, streaming and bounded resource use. Local Ollama first; cloud providers (OpenAI, Gemini, OpenRouter or compatible endpoints) optional and independently tested. Never silently transmit course material.
6. Add original/translated side-by-side reading and exportable translated PDFs; preserve diagrams, equations, page mapping, original content and layout where feasible; report overflow and fidelity limits.
7. Add exercise-to-lecture matching, progressive hints, worked explanations, user-answer feedback and source-grounded learning; do not submit university coursework or impersonate students.
8. Add editable source-linked flashcards and quizzes, spaced repetition, transparent mastery estimates, past-exam indexing, mock exams, revision plans and cross-module concept relationships.
9. Ship a tested, accessible, maintainable PWA with clear setup, migration, rollback, reproducible evaluation and honest feature/coverage limits.

## Non-goals and constraints

No full rewrite by default; no mandatory paid provider, scraping behind SSO, borrowed OAuth client IDs, credential collection, bypassing MFA, unauthorized deployment, personal-data migration or cloud upload. No claims of official affiliation, complete Moodle coverage, perfect OCR/translation, guaranteed exam prediction, or automatic registration/submission. No caching private records offline without an explicit reviewed security design. Protect copyright and course access; keep source material account-scoped, no public sharing by default.

## Release acceptance

The lead verifies old workflows on synthetic fixtures before and after changes; additive migrations and restore rehearsals preserve IDs and records; Linux clean setup, build, automated tests and browser checks are reproducible; Windows regressions are checked in CI where possible and physical checks remain explicitly outstanding. Document workflows cite exact original pages, decline unsupported questions, isolate tenants and show provenance; translated outputs preserve a page mapping and visibly mark uncertain extraction. AI errors and missing providers degrade safely. Core local functions are usable without billing. Any real integration, hosting, GPU performance, notification delivery or external security gate needs separate evidence and authorization.

See PLANS.md for milestones and docs/ORCHESTRATOR.md for execution.
