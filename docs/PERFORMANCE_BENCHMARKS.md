# UniLens — Performance, UX & Accessibility Benchmarks (M25)

Measured on primary development hardware: **ThinkPad X13 / Omarchy (Arch Linux x86_64, 12 CPU threads, 14 GiB RAM)** against provisional budgets defined in [docs/DESKTOP_ARCHITECTURE.md](DESKTOP_ARCHITECTURE.md).

> **Scope notice:** All measurements below are Linux synthetic/local benchmarks. Representative Windows 11, clean-system cold launch medians (5 runs), and physical high-DPI screen-reader audits remain open external verification gates.

## 1. Frontend Bundle & Lazy-Loading Results

Secondary academic views (`Library`, `Assistant`, `Study`, `Exams`, `Graph`, `Restore`) are code-split via `React.lazy` + accessible `<Suspense fallback={<p role="status">}>` and vendor chunks (`vendor-react`, `vendor-zod`, `vendor-ical`, `vendor-icons`, `vendor-pdf`).

| Metric | Before M25 | After M25 | Delta |
| --- | ---: | ---: | ---: |
| Main entry chunk (`index-*.js`) | 836.12 kB (246.40 kB gzip) | 264.28 kB (79.80 kB gzip) | **-68.4% raw / -67.6% gzip** |
| Largest initial JS chunk warning (>500 kB) | 1 warning (`index-*.js`) | **0 warnings** | Resolved |
| On-demand chunks (`Library`, `Assistant`, `Exams`, `Study`, `Graph`, `Restore`) | Eagerly loaded | 60.6 / 38.3 / 30.5 / 27.4 / 20.8 / 3.1 kB | Loaded only on tab open |
| PDF.js core (`vendor-pdf`) | Loaded with Library | 436.44 kB (130.63 kB gzip) | Deferred until Library/PDF open |

## 2. Corpus, Retrieval & Graph Benchmarks (ThinkPad Linux, Synthetic Fixtures)

| Workload | Corpus / Input | Measured Result | M10 / Target Budget | Status |
| --- | --- | --- | --- | --- |
| M16 mapped-PDF fingerprint cache | 24 × 2 MiB (48 MiB) local PDFs | 178.0 ms cold → 13.1 ms warm (13.5× speedup, 24/24 hits) | Minimize repeat hashing | Pass (Linux synthetic) |
| M16 multi-semester SQLite + managed files | 6 modules, 300 PDFs, 6,000 pages, 450 MB PDFs, 20.01 MiB text | 846.4 ms seed, 36.0 ms catalog, 19.3 ms FTS search, 159.8 MiB Node RSS | < 650 MiB total app RAM | Pass (Linux synthetic) |
| M17 persistent hybrid retrieval | 120 docs, 384-dim float32 SQLite BLOBs | 30.9 ms cold index, 4.6 ms/warm query, 10/10 recall@1, 114.9 MiB RSS | Fast local interactive Q&A | Pass (Linux synthetic) |
| M22 deterministic concept graph | 150 active cards, 200 relations across 4 modules | 114 ms suggestions + 201-node indexing | < 500 ms interactive | Pass (Linux synthetic) |
| M15 packaged Linux startup (prior checkpoint `699fa3c`) | Extracted AppImage / DEB synthetic profile | 800 ms / 718 ms startup, 370 ms / 392 ms first PDF index | ≤ 3,000 ms median | Single-sample; 5-run median pending |

## 3. Accessibility & Localization Checks

- **EN/DE/VI completeness:** `tests/language.test.ts` validates all 19 TSX views (`main.tsx`, `Actions.tsx`, `SearchResults.tsx`, `ReminderSettings.tsx`, `Restore.tsx`, `Assistant.tsx`, `Exams.tsx`, `ExamPrep.tsx`, `Graph.tsx`, `GraphSuggestions.tsx`, `DesktopSetup.tsx`, `DesktopModels.tsx`, `DesktopCloud.tsx`, `Library.tsx`, `LibraryReader.tsx`, `PdfAnnotations.tsx`, `PdfDocumentTranslation.tsx`, `StudyStudio.tsx`, `TutorConversations.tsx`) for zero unlocalized English JSX text and exact `{0}` placeholder parity across German and Vietnamese.
- **Keyboard & motion:** Skip-to-content link (`.skip-link`), `:focus-visible` outlines on interactive controls and collapsible `<summary>` toggles, `aria-live="polite"` / `role="status"` / `role="alert"` announcements, `@media (prefers-reduced-motion: reduce)`, and narrow-screen (`≤ 600px` / `≤ 800px`) stacking rules.
- **Open disclosures:** Full NVDA/VoiceOver/Orca screen-reader walk-throughs, Windows 11 startup/RAM budgets, and Electron multi-process shared-page RSS accounting remain open until physical Windows & clean-Linux testing is executed.
