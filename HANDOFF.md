# UniLens — current handoff

Updated: 2026-12-06. The **implementation checkpoint** is `de9b653c79dda82756eb3fd70a33a246455eca1d` on `master`. Later documentation-only commits may be HEAD. Verify actual Git state before resuming; this summary is not a substitute for source or tests.

## Where to resume

- Active milestone: **M16 — scalable document library**.
- Last integrated slice: module-level pending PDF indexing and packaged Linux folder workflow. Indexing is sequential while the Library view is open; finished text indexes persist, cancellation stops the active item, and search navigates to the exact original page.
- Next bounded task: avoid repeated byte hashing for stable mapped PDFs with a size-bounded in-memory cache. Inspect existing mapped-file identity, fingerprint and opened-file verification; invalidate on replacement, modification, deletion or identity change, and do not weaken the existing exact-byte checks, symlink/path boundaries or source IDs. Add regression tests for stale entries, same-size changes and cache bounds; measure the effect with synthetic fixtures.
- Next after that: design and implement managed desktop file storage with a reviewed backup/import/rollback contract; address outstanding per-document and account limits, background indexing and realistic multi-semester scale. M11 storage acceptance and M16 share this contract.
- Resume M17 only on stable M16/M14 contracts. Continue independent safe work while unavailable hardware/signing/real-provider gates are recorded; do not mark those gates passed.

## Progress and evidence

| Scope | Status / evidence |
|---|---|
| M0–M9 | Local MVP accepted within its documented scope; historical ledger archived, not public release acceptance. |
| M10–M15 | Desktop Alpha implementation substantially delivered, verification pending: Electron, Node SQLite adapter, graphical setup, backup/import, model manager, Linux candidates and Windows portable cross-build. |
| M16 | In progress: bounded mapped reads, cooperative indexing cancellation, graphical folder import and module indexing verified on synthetic fixtures. |
| M17–M28 | Remaining roadmap; see PLANS.md dependencies and acceptance gates. |

- Latest hosted implementation CI: [Checks #72](https://github.com/peteVo/unilens/actions/runs/47703981771), successful conclusion for `de9b653`.
- Last slice ledger reports both locale tests, strict desktop build, focused Linux Chromium regression and packaged Electron smoke passed. Delayed synthetic model-transfer regression fixed. M15 recorded 188 passing tests and one Windows-only skip; do not present that as a fresh count for HEAD.
- Local candidate artifacts were recorded at `apps/desktop/release/phase2-alpha-699fa3c/` on the ThinkPad; ignored by Git, existence on another machine not assumed. M15 evidence includes extracted AppImage/DEB payload smoke and a Windows portable cross-build, not clean installed Windows/Linux acceptance.

## Outstanding gates

Native Windows NSIS build and actual execution, clean installed OS tests, signed/trusted update channel and version-to-version installer testing, real optional AI runtime onboarding and inference, physical notifications/tray and backup rotation, managed file migration and multi-semester benchmarks. Production signing, publication and live university/provider actions remain owner-approval gated. The app does not yet have a production automatic updater.

## Resume protocol

1. Stop other active coding providers and automated resume processes before editing this checkout; inspect status, current branch, upstream and recent commits. Never reset/stash user work.
2. Identify active coding environment and use only its authorized model policy in [docs/ORCHESTRATOR.md](docs/ORCHESTRATOR.md). Verify settings; unknown or unavailable delegation means sequential work.
3. Read [AGENTS.md](AGENTS.md), [GOAL.md](GOAL.md) and relevant milestone rows/recent entries of [PLANS.md](PLANS.md); inspect source and targeted tests. Do not reload the whole historical archive or repeat M0–M15.
4. Implement, test, review and integrate one slice; update this compact handoff and append actual evidence to PLANS.md, commit locally, then proceed. Record separate implementation and external verification status. Only push if the owner expressly authorizes it.
5. For quota interruption, preserve exact local commit(s), outstanding worktree state, next task and blockers before yielding. On takeover compare Git with this summary. Never record private academic data, tokens, credentials or sensitive session transcripts.
