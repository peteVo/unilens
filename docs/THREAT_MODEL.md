# UniLens — Security, Privacy & Reliability Threat Model (M26)

Updated: 2026-12-07.

> **Independent External Security Audit Status:** Internal per-slice static security reviews (`unilens-reviewer`) and automated regression/fault-injection suites have been completed for M10–M26. **No independent third-party external security audit has been performed yet.** External review remains an explicit pre-v1.0 release gate.

## 1. Assets & Trust Boundaries

| Asset | Storage / Location | Protection |
| --- | --- | --- |
| User credentials & recovery keys | `users` (`password_hash`, `salt`), `sessions`, `recovery_keys` | PBKDF2-SHA256 (100,000 iterations), SHA-256 hashed session/recovery/API/device tokens, single-display secrets (`Cache-Control: no-store`). |
| University calendar URLs & Moodle API tokens | `sources.feed_cipher`, `university_connectors.endpoint_enc` | AES-GCM encrypted with `FEED_SECRET` (≥32 chars); never returned in API responses; wiped to `NULL` on revocation; decrypted & validated in `verifyBackup`. |
| Optional OpenAI BYOK key | Desktop main process `safeStorage` | Windows DPAPI or verified Linux keyring only; Linux plaintext fallback explicitly refused (`apps/desktop/cloud-key.mjs`). |
| Student PDFs, annotations, tutor sessions, study cards | Local SQLite (`workspace.sqlite`) + managed originals (`files/<2-hex>/<sha256>.pdf`) | Owner-only file permissions (`0o600`), SHA-256 content addressing, `O_EXCL | O_NOFOLLOW` + `fsync` + atomic rename, strict `user_id`/`course_id` scoping. |
| Paired mobile device tokens | `paired_devices.token_hash` | 256-bit random `uld_...` tokens shown once; SHA-256 hashed at rest; individual, bulk, and account-recovery revocation. |

## 2. Attack Surfaces & Mitigations

### 2.1 Electron Desktop Shell & IPC (`apps/desktop/main.mjs`, `preload.cjs`, `server.mjs`)
- **Threats:** Arbitrary code execution from compromised renderer, unauthorized local filesystem reads, cross-origin loopback hijacking.
- **Controls:** `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`; narrow `preload.cjs` IPC allowlist exposing only bounded status/action methods; OS-assigned `127.0.0.1` loopback port gated by a process-scoped request header injected only by Electron's private session and stripped before Hono; external navigation and popups restricted to fixed safe URLs.

### 2.2 PDF, Mapped Folders, OCR & Handwritten PNG Handling (`apps/api/library.ts`, `library-png.ts`, `scripts/mapped-pdf.ts`)
- **Threats:** Path traversal, symlink escape, TOCTOU file replacement, decompression bombs, corrupt PNG/PDF crashes.
- **Controls:** Uploaded PDFs verified for `%PDF-` header, size ceiling and SHA-256 before atomic commit; mapped-folder reads open with `O_RDONLY | O_NOFOLLOW | O_NONBLOCK`, canonicalize realpaths inside the allowed root, verify `(dev, ino, size, mtimeNs, ctimeNs, mode)` and 50 ms settling guard; `isBoundedPng` validates PNG header, IHDR bounds (≤4096×4096), bit depth, chunk framing, and CRC-32 checksums **without decompressing untrusted pixel data**; handwritten tutor PNGs are never stored in SQLite.

### 2.3 Local Network, CSRF & Cross-Device Access (`apps/api/index.ts`, `apps/api/cross-device.ts`, `apps/api/connectors.ts`)
- **Threats:** CSRF from malicious websites targeting `127.0.0.1`, accidental public port exposure, SSRF against loopback/cloud metadata/internal LAN, token replay.
- **Controls:** Same-origin `Origin` header check on all cookie-authenticated mutating `/api/*` requests; `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`; cross-device sync disabled by default (`503` unless `PRIVATE_SYNC_ENABLED=1`) with `validatePrivateNetworkProfile` rejecting `0.0.0.0`, non-HTTPS remote origins, invalid IPv4 octets, and public CIDRs; university connectors enforce HTTPS port 443, block private/loopback/trailing-dot/IP-literal hosts, block HTTP redirects (`redirect: "manual"` + `opaqueredirect`), enforce read-only Moodle function allowlists, sanitize upstream error notes, and require an explicitly supplied connector adapter. The old flag cannot enable ambient network requests, and no reviewed production adapter is configured.

### 2.4 Updater & Release Package Trust (`scripts/desktop-artifacts.ts`)
- **Threats:** MitM package tampering, unsigned binary updates, downgrade attacks, wrong-platform installs.
- **Controls:** No unsigned automatic updater is shipped; `verifyDesktopInstaller` (`scripts/desktop-artifacts.ts`) verifies Ed25519 signatures over exact metadata, SHA-256 artifact digests, target platform/arch match, and strict non-downgrade version checks. Production signing keys and OS notarization/SmartScreen remain owner-gated (M15/M28).

### 2.5 Tenant Isolation & Read-Only MCP Boundaries (`apps/api/index.ts`)
- **Threats:** Cross-account IDOR, privilege escalation from read-only MCP Bearer tokens.
- **Controls:** Every DB query binds `user_id=?` (and `course_id=?` where module-scoped); composite/cascade FKs prevent cross-tenant linking; read-only MCP Bearer tokens are strictly restricted to `GET /api/data` and `GET /api/me` (`403` on all mutating endpoints and on `/api/connectors`, `/api/devices`, `/api/tutor`, etc.).

### 2.6 AI Egress & Prompt Injection (`apps/api/assistant.ts`, `assistant-external.ts`, `tutor-conversations.ts`, `exam-prep.ts`, `page-translator.ts`)
- **Threats:** Hidden cloud data exfiltration, prompt injection embedded inside untrusted PDFs/glossary/attempts, hallucinated citations or fabricated grades.
- **Controls:** Local Ollama requires `127.0.0.1:11434` with cloud features verified disabled (`requireLocalOllama`); all AI prompts frame document text, student attempts, glossary terms, and history as untrusted data; outputs are parsed against strict JSON schemas and verbatim-checked against owned source excerpts/IDs (rejecting citation ranges and dropping/rejecting unverified items); optional OpenAI calls require two-step preview + HMAC-SHA256 single-use expiring consent ticket bound to exact excerpts + daily account/workspace attempt limits; raw images never leave the local device.

### 2.7 Backups, Quotas & Crash/Rollback Reliability (`scripts/backup.ts`, `apps/desktop/legacy-storage.ts`, `managed-files.ts`)
- **Threats:** Full-disk corruption, partial failed migrations, tampered backup restores, orphaned files.
- **Controls:** Combined SQLite + `-wal`/`-shm` + managed-file quota tightens SQLite `PRAGMA max_page_count` dynamically; failed transactions roll back atomically; `createBackup` / `verifyBackup` check SQLite `PRAGMA quick_check`, `PRAGMA foreign_key_check`, row counts, SHA-256 of every managed PDF (rejecting missing/tampered/symlinked/extra files), and decrypt/validate `sources.feed_cipher` and `university_connectors.endpoint_enc`; `importLegacyWorkspace` upgrades a staged copy against combined limits before atomic rename and leaves the source backup untouched for rollback.

## 3. Fault-Injection & Verification Evidence

Exercised automatically on ThinkPad Linux via `tests/fault-injection.test.ts`, `tests/backup.test.ts`, `tests/desktop-storage.test.ts`, `tests/desktop-release.test.ts`, and `apps/desktop/native.test.mjs`:
- Corrupt SQLite database inside backup rejected without creating/overwriting workspace.
- Tampered managed PDF and tampered manifest rejected with checksum mismatch.
- Tampered Ed25519 release signature, changed artifact hash, wrong target and downgrade rejected.
- Quota/full-disk exhaustion rolls back oversized writes atomically while keeping workspace readable/writable.
- Malformed PNGs (corrupt CRC, invalid header, oversized/zero dimensions, trailing garbage) rejected safely without decompression.
- Aborted retrieval and interrupted staged import leave zero corrupted state.

## 4. Open Pre-Release Security Gates

1. Independent third-party security audit (not yet performed).
2. Production code-signing certificates (Windows Authenticode / SmartScreen, signed Linux release metadata) and clean-system installer verification.
3. Live DNS-rebinding defense review if owner ever enables live `generic-*` connectors outside institutional host allowlists.
