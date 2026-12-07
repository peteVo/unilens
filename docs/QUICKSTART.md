# UniLens — Quickstart Guide

UniLens is a **local-first academic workspace** for organizing semester deadlines, reading and indexing course PDFs, active study (flashcards, quizzes, Anki sync), document translation, grounded AI tutoring, exam preparation, and concept mapping — without requiring developer tools, terminal commands, or mandatory cloud accounts.

## 1. Install & Launch

- **Linux (`x86_64`):**
  - **AppImage:** Download `UniLens-<version>.AppImage`, verify its SHA-256 hash against `SHA256SUMS`, mark executable (`chmod +x`), and launch (requires FUSE2/3 or `--appimage-extract-and-run`).
  - **Debian / Ubuntu (`.deb`):** Verify `unilens-desktop_<version>_amd64.deb` against `SHA256SUMS`, install with `sudo apt install ./unilens-desktop_<version>_amd64.deb`, and open **UniLens** from your app launcher.
- **Windows (`x64`):**
  - **Per-user installer:** Verify `UniLens-<version>-windows-x64-setup.exe` against `SHA256SUMS` and run (no administrator privileges required).
  - **Portable:** Verify `UniLens-<version>-windows-x64-portable.exe` and run directly.

## 2. First-Run Setup (100% Offline Core)

1. Choose your display language (**English**, **Deutsch**, or **Tiếng Việt**).
2. Create a local account (stored exclusively on your computer in SQLite) **or** click **Choose backup folder** to import an existing verified UniLens backup.
3. AI is **optional and off by default** — skip AI setup to use deadlines, PDF library, search, annotations, study cards, Anki sync, past-exam tracking, and concept graphs completely offline.

## 3. Importing Course Materials & Calendars

- **PDF Library:** Select a module and import individual PDFs or an entire folder recursively. UniLens keeps exact original PDF bytes locally and indexes text with exact page citations.
- **Calendars & Connectors:** Import an `.ics` calendar file or connect a consent-gated read-only calendar feed. Calendar sources always label partial coverage (published events only — never submissions or grades).

## 4. Optional Local AI Setup (Ollama)

1. Install [Ollama](https://ollama.com) on your computer.
2. Open **Settings → Local AI** inside UniLens to start or detect Ollama on loopback (`127.0.0.1:11434`) with cloud features disabled.
3. Explicitly choose a reviewed local model (**Qwen2.5 1.5B** for CPU-only laptops or **Qwen3 4B Instruct** for stronger hardware) after inspecting its size and Apache-2.0 license.
4. Optional OpenAI BYOK credentials can be configured in **Settings** (stored in OS keyring/DPAPI); every external request requires explicit preview and per-question excerpt consent.

## 5. Backups, Storage Limits & Recovery

- UniLens automatically creates verified daily local backups (retaining 7 copies) and lets you trigger an on-device backup anytime in **Settings**.
- Adjust your local workspace storage ceiling (**1 GiB – 8 GiB**) in **Settings → Desktop Storage**.
- Generate and save your one-time **Recovery key** in **Settings** in case you forget your local password.
