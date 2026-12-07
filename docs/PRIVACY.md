# UniLens — Privacy Policy

Updated: 2026-12-07.

UniLens is designed from the ground up as **local-first, private academic software**.

## What Stays on Your Device

By default, **100% of your academic data stays strictly on your own computer**:
- Local account credentials (PBKDF2-SHA256 password hash, never transmitted)
- Courses, tasks, calendar events, notes, and deadlines
- Uploaded PDFs (`files/<2-hex>/<sha256>.pdf`), extracted text, annotations, and persistent search embeddings
- Study flashcards, quizzes, review history, past-exam indices, tutor conversations, translation glossaries/memory, and concept graphs
- Verified local backups

## What UniLens Never Collects

- **No telemetry, analytics, crash uploads, or advertising trackers** by default.
- **No external UniLens account** required to install or use the application.
- **No university SSO passwords** and **no portal scraping**; UniLens never logs into university portals on your behalf or submits coursework.

## Optional Network Features (Explicit User Opt-In Only)

1. **Local AI (Ollama):** Runs exclusively over loopback (`127.0.0.1:11434`). UniLens verifies Ollama cloud features are disabled before sending course excerpts. Handwritten PNG crops attached in the tutor are sent only to your local vision model and are **never stored in SQLite**.
2. **Optional Cloud AI (BYOK OpenAI):** Disabled unless you save your own API key in **Settings** (protected by Windows DPAPI or Linux keyring; plaintext fallback is refused). Every cloud request requires a two-step preview showing the exact excerpts and history to be sent plus single-use explicit consent.
3. **University Connectors:** Read-only calendar feeds and approved Moodle Web Services API tokens require explicit consent, are encrypted at rest (`AES-GCM`), and are immediately wiped when you click **Revoke**.
4. **Optional Private Cross-Device Sync:** Off by default (`loopback_only`). If you explicitly enable it behind your own private HTTPS network (such as Tailscale Serve or WireGuard), access uses revocable per-device tokens while your desktop stays the single source of truth.

## Export & Deletion

- Export your academic records as JSON anytime in **Settings** (credentials and secrets are excluded), export study cards as Anki TSV, and export tutor conversations as JSON or Markdown.
- Deleting a course cascades cleanly across its materials, embeddings, study cards, past exams, tutor conversations, and concept relations. Revoking a connector or paired device immediately invalidates access.
