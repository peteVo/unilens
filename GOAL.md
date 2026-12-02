# UniLens — product goal

Formerly htwr-gobbler. Evolve the existing local-first academic organizer into an affordable, evidence-grounded university workspace for collecting, organizing, understanding, practicing and mastering coursework. RWTH Aachen is the first integration, not a hardcoded product boundary.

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
