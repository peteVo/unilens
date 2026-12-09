# UniLens — Third-Party Software Notices & Dependency Inventory (M26/M27)

UniLens is open-source academic workspace software. Direct runtime dependencies are pinned in `pnpm-lock.yaml` and verified offline with `pnpm install --frozen-lockfile`.

## Direct Production Dependencies (`package.json`)

| Package | Pinned Version | License | Purpose |
| --- | --- | --- | --- |
| `@modelcontextprotocol/sdk` | 1.32.2 | MIT | Optional read-only Model Context Protocol server |
| `hono` | 4.13.23 | MIT | Local & web HTTP API router and middleware |
| `ical.js` | 2.2.1 | MPL-2.0 | RFC 5545 `.ics` calendar parsing |
| `jose` | 6.2.12 | MIT | HS256 session and single-use consent JWT signing/verification |
| `lucide-react` | 0.577.0 | ISC | Interface iconography |
| `pdfjs-dist` | 6.4.299 | Apache-2.0 | Local PDF rendering and text extraction |
| `react` | 19.3.0 | MIT | UI component runtime |
| `react-dom` | 19.3.0 | MIT | Browser DOM renderer |
| `zod` | 4.6.7 | MIT | Strict schema validation for API, IPC, storage and AI outputs |

## Desktop Runtime & Packaging (`apps/desktop/package.json`)

| Package | Pinned Version | License | Purpose |
| --- | --- | --- | --- |
| `electron` | 45.6.1 | MIT (bundles Chromium / Node.js under their respective BSD/MIT/Apache licenses) | Desktop window, sandboxed Chromium renderer and bundled Node.js SQLite runtime |
| `electron-builder` | 26.18.0 | MIT | Packaging Linux AppImage/DEB and Windows installer/portable artifacts (build-time only) |
| `esbuild` | 0.25.12 (desktop importer) | MIT | Desktop backend bundling (build-time only) |

## Optional External Local AI Models (User-Initiated Only, Not Bundled)

UniLens ships with **zero** bundled model weights. If a user explicitly chooses to download an optional local model via Ollama:
- **Qwen2.5 1.5B Instruct** — Apache-2.0
- **Qwen3 4B Instruct** — Apache-2.0

## SBOM & License Audit Notes

- Full transitive dependency graph is deterministically locked in `pnpm-lock.yaml` (no unpinned ranges in lockfile).
- Before public v1.0 distribution, generate a machine-readable CycloneDX/SPDX SBOM from the release commit's `pnpm-lock.yaml` and attach it alongside `SHA256SUMS` and signed release metadata.
