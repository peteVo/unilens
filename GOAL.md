# UniLens — product goal

Formerly htwr-gobbler. Evolve the existing local-first academic organizer into an affordable, evidence-grounded university workspace for collecting, organizing, understanding, practicing and mastering coursework. RWTH Aachen is the first integration, not a hardcoded product boundary.

## Current priority — Phase III: functional end-user readiness (approved 2026-12-07)

**Stop expanding feature scope. Deliver a reliable, usable application, not just implemented endpoints, passing unit tests or a documentation-only release candidate.** The owner wants every known reproducible defect fixed, the existing features integrated into working user journeys, and the README kept truthful and current. M29–M35 in [PLANS.md](PLANS.md#phase-iii--end-user-readiness-and-stabilization) supersede the earlier stop conclusion at M28; M15–M28 acceptance obligations remain open wherever not proven. Resume from [HANDOFF.md](HANDOFF.md), not M10.

The minimum functional product is a downloadable Windows x64 and Linux x86_64 desktop application that ordinary students can install/launch from their OS file manager or package installer, complete graphical onboarding, import a course and its materials, study and recover their data without Node, pnpm, Git, Wrangler, terminal commands, environment files, ports, manual database migration or developer assistance. AI remains optional; if enabled, guided installation/detection of the supported local runtime and model setup must work through the GUI with explicit consent and clear resource requirements. The offline core works with AI and optional network features disabled. No mandatory external account or paid subscription.

### Definition of functional acceptance

- Green complete Windows and Linux CI, native database/desktop checks, and existing plus new end-to-end tests. Reproduce/fix known failures, verify root causes, add regression coverage and rerun. No blanket timeout increases, skipped assertions or mocks standing in for a real UI.
- From the **same current implementation commit**, build identifiable installer artifacts with hashes and test actual packaged binaries, first launch, account setup, folder import, PDF/search/citations, tasks, AI workflows, settings, backups, restore, restart, upgrade/uninstall and offline behavior. Record platform and evidence; extracted payload, web browser, installed VM and physical hardware results are distinct.
- Every advertised workflow has an accessible user-visible entry point, coherent loading/error/empty/disabled states, safe cancellation/retry and persisted results where appropriate. Exercise Study Studio, Anki import/export, whole-document translation/export, tutor/history, exam preparation, concepts, connector import and optional device pairing from the UI; do not treat API-only frameworks as finished user features.
- Complete authorized connector-to-workspace and private device access contracts with synthetic services/devices first, preserving authentication, SSRF, origin/IPC and privacy boundaries. Keep unfinished or unsafe optional features visibly disabled with an explanation, not falsely advertised as working.
- Real local AI quality evaluated on representative public/licensed fixtures when a suitable runtime is already available or approved; build the reproducible evaluation harness even when weights/hardware are unavailable. Do not equate mock responses or synthetic embeddings with actual AI usefulness. Maintain safe no-AI fallback.
- Fix all known reproducible in-scope bugs; no unresolved release-blocking security, data loss, crash, broken installation or core workflow defects. Keep a severity-ranked defect ledger and disclose any genuinely external residual gate. Absolute absence of all possible software bugs cannot be proven.
- README is the user-facing product entry point: current availability/status, real verified download locations when available, GUI instructions, features with evidence and limitations, privacy and support. Keep developer commands in DEVELOPMENT.md. Never add fictional download links or imply a public release, license, signature or platform test that does not exist.

The owner authorizes normal Phase III pushes and free remote CI/candidate verification as specified in [AGENTS.md](AGENTS.md#owner-authorization--phase-iii-remote-verification-2026-12-07). Check exact-commit hosted results after meaningful slices and fix failures. Functional private candidate acceptance is distinct from stable public publication. Production signing keys, license selection, store submissions, paid services, external audit, live university access, private materials and public release still require owner authorization where applicable. These external gates do not justify stopping while local fixes, packaging preparation, synthetic integration, testing, security hardening or documentation remain runnable.

## Original desktop objective — Phase II (approved 2026-12-06)

Publish UniLens as a polished, local-first Windows and Linux desktop application for ordinary university students. Phase I M0–M9 delivered a verified local MVP; it is not the final product. Phase II is defined by [M10–M28 in PLANS.md](PLANS.md#phase-ii--desktop-product-and-public-release-approved-2026-12-06).

The finished experience is download → graphical install → launch → language/profile setup → import coursework → optional graphical AI setup → study → reliable updates. No end-user Node.js, pnpm, Wrangler, Python, Docker, Git, manual environment files, ports, database migrations, or command-line model installation. Offline academic organization remains usable without AI or an external account.

Prefer a measured Electron + existing React/TypeScript/PDF.js/Hono architecture spike, then a production-ready local SQLite and managed-files backend with migration/rollback. Retain the web/PWA/MCP adapters where practical. Do not decide the shell or rewrite the application without a reviewed ADR and working prototype.

Deliver an installable Desktop Alpha (M10–M15), intelligent Public Beta candidate (M16–M22), and Stable Release candidate (M23–M28). Improve scalable indexing, source-grounded study generation, batch layout-aware translation, personal tutoring, exam analysis, automatic concept suggestions and optional private cross-device access. Prioritize functionality that genuinely saves students time instead of merely adding manual data-entry screens.

Keep the local core free, privacy-first and accessible in English, German and Vietnamese. Optional inference providers, model downloads, university integrations and remote connectivity must have clear consent, resource limits and costs. Preserve academic records and existing capabilities. Public releases, store submissions, signing costs, live university access and private-data migration require explicit owner approval.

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

See [PLANS.md](PLANS.md) for milestones and [HANDOFF.md](HANDOFF.md) for current progress. Development execution is maintained separately in [docs/ORCHESTRATOR.md](docs/ORCHESTRATOR.md).
