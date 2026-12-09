# Local performance checkpoint: graph and retrieval

**9 December 2026, revision `c8c9530`.** Both synthetic workloads met their component-level guards in all five runs. This does **not** close the packaged desktop startup, indexing or memory gates.

ThinkPad X13, AMD Ryzen 5 PRO 4650U (12 logical CPUs), Omarchy 4.6.0, Linux 7.3.6-15-omarchy x86_64; Node 26.13.1 (SQLite 3.54.1), Vitest 4.1.12. Five separate runner processes, started sequentially with file-level parallelism disabled. The machine was not rebooted and OS caches were not flushed.

| Workload | Whole-test elapsed times, in run order (ms) | Median / max | Guard and result |
|---|---|---|---|
| Deterministic graph: 150 synthetic cards and 200 relations | 129.7, 131.5, 128.7, 132.8, 118.5 | **129.7 / 132.8 ms** | Existing [interactive guard](PERFORMANCE_BENCHMARKS.md): suggestion generation plus node indexing <500 ms. Each run passed and returned 20 suggestions and 201 nodes. |
| Persistent hybrid retrieval: 120 synthetic documents, 32-dimensional deterministic embeddings, native SQLite | 107.6, 111.5, 113.9, 102.3, 108.0 | **108.0 / 113.9 ms** | Existing [test guard](../tests/persistent-retrieval.test.ts): the ten warm queries together <2,000 ms. Each run passed; all ten top results matched the labeled material and page, and both unsupported queries returned no passages. |

**What was timed:** Vitest’s per-test duration includes fixture construction and assertions, not runner startup. The retrieval duration also includes migration of a temporary database, index warmup, the comparison method, negative cases and cleanup. The inner timers are asserted but not printed. These are conservative whole-test envelopes, **not** per-query medians, user-visible interaction timings or real-model results.

## Reproduce

From the repository root with its locked dependencies already present, run the following command **five times sequentially**. For each of the two passed cases, read `testResults[].assertionResults[].duration` from the JSON report (milliseconds); take the middle of the five sorted values per case. The tests require neither a network listener nor an existing workspace.

```sh
node_modules/.bin/vitest run --no-file-parallelism --reporter=json \
  tests/knowledge-graph-suggestions.test.ts tests/persistent-retrieval.test.ts \
  -t 'scales deterministic concept|benchmark compares M17'
```

## Remaining evidence

No package matching the measured revision was present in the checkout’s release directory; the available local payload was from `699fa3c`. It was not substituted. The separate [calendar workload](../scripts/measure-local-workload.ts) times a loopback Wrangler development server, not an installed app; it was not run for this network-free checkpoint.

[Desktop acceptance](DESKTOP_ARCHITECTURE.md) still needs five cold clean-profile launches (median ≤3,000 ms), upload-to-visible-original-and-index latency (median ≤3,000 ms on the specified PDF), and the aggregate Electron working set (≤650 MiB) on relevant packages. **No RSS was measured here**; Node or Vitest memory would not establish the Electron budget. No actual model, academic records, Windows host or installed profile was used.

## Hosted installed-binary performance follow-up

[Opt-in candidate run 48365891035](https://github.com/peteVo/unilens/actions/runs/48365891035) succeeded on both platform jobs and the combined manifest at exact commit `ed292264d5ef4f95df6dfb5b4576e579c671c258`. The two performance bundles each contain five fresh-profile, sequential launches of the same installed package on one hosted runner. Their candidate manifests match the selected entries in the combined SHA-256 manifest. The offline summary required five matching distinct reports, renderer sandbox enabled and consistent bundled Electron 45.6.1 / Node 24.23.0. No personal records or real model calls.

| Package | Startup samples (ms, order) | Median startup | Median PDF fixture | Max initial app working set |
|---|---|---|---|---|
| Linux DEB | 4426, 498, 480, 479, 489 | 489 ms | 353 ms | 599832 KiB (~586 MiB) |
| Windows NSIS | 1926, 1105, 1156, 1195, 1157 | 1157 ms | 386 ms | 380728 KiB (~372 MiB) |

Both sets met the 3,000 ms median startup/PDF and 650 MiB initial working-set targets. **The first DEB launch took 4,426 ms**, above 3,000 ms; the median does not capture that first-run cost. OS caches were not flushed, so these are hosted fresh-profile measurements, not independently cold starts or proof of a physical-machine budget. No five-launch claim is made for AppImage or Windows portable; there is no portable launch evidence. Full workload memory and clean-device repeatability remain separate. Existing end-user download instructions continue to reference their specifically selected, independently checked candidate.

Reproduce the summary from the two small performance artifacts using `node --import tsx scripts/summarize-desktop-smoke.ts linux-deb-x64 capture1 capture2 capture3 capture4 capture5` (or `windows-nsis-x64`), passing the matching capture directories from the same runner. The helper does not establish provenance by itself.

## Exact earlier 0.2.0 DEB follow-up

[Ubuntu 24.04 timing run 48385450119](https://github.com/peteVo/unilens/actions/runs/48385450119) at `b7abe02` downloaded and installed the already-built [then-selected candidate](https://github.com/peteVo/unilens/actions/runs/48383276413) `b6bdc6c`, rather than building another package. It verified full DEB SHA-256 `2988424f26f96e67695ccbfa9f91c63797ebfaec4a9d5672c51b7033aada114b` and confirmed cleanup. Timing archive `16326382374` independently matched SHA-256 `6ab2a883e9bacb41f4388b6dc16996bdcb1fc0f040e08bf429d8bce2c84a3586`. Recalculating the metrics from all five captured manifests and reports reproduced the summary.

| Series in run order | Samples | Summary |
| --- | --- | --- |
| Fresh-profile startup | 3648, 437, 431, 442, 422 ms | median **437 ms** |
| Synthetic PDF upload through rendering and indexing | 349, 348, 245, 244, 345 ms | median **345 ms** |
| Initial aggregate Electron working set | 416724, 587896, 584792, 597476, 588172 KiB | max **597476 KiB** (~583 MiB) |

The median startup and PDF targets of 3,000 ms and the maximum initial 650 MiB target passed. **The first launch took 3.648 seconds**; in the separate package smoke the first launch was 3.741 seconds. The slower first run remains worth profiling; neither run establishes independently cold starts or performance on a physical computer. Only the selected Linux DEB was measured in this follow-up.

### Startup phase diagnostic (separate run)

[Hosted phase run 48387152212](https://github.com/peteVo/unilens/actions/runs/48387152212) used the same independently pinned DEB and did not run full smoke beforehand. The phase archive independently matched SHA-256 `b934ffa1ded4375165ae4790ec2a9388738feead3aa9111bf1f0930302d0af72`. First run: 4,180 ms awaited Electron launch, first window already available when checked, 78 ms selecting English, 9 ms to a visible Today heading, and another 7,385 ms for the combined demo-label and Playwright actionability check. Through-Today totals in order were **4,267, 427, 416, 404, 397 ms**. The extra combined check took **7,385, 40, 39, 36, 41 ms**, respectively.

These are host-observed test boundaries, not Electron CPU attribution. The late control check includes test-tool stability and event hit-testing, so this does not prove a physical user could not click for 7.4 seconds. The next phase version splits demo-label visibility, visible/enabled button and the trial click; the original smoke and archived first results stay unchanged.

### Split first-action timing

[Hosted run 48387888795](https://github.com/peteVo/unilens/actions/runs/48387888795), exact same DEB, verified and removed on a disposable Ubuntu runner. The phase archive independently matched SHA-256 `a34d45bc73339215aa9044d73e13564a08ed02069df3e81ca586fd8a405a0ffe`. First launch awaited Electron for **3,828 ms** and reached Today in **3,921 ms**; the visible demo label and the visible/enabled setup button followed within another **10 ms**. The **6,020 ms** remaining was observed inside the Playwright trial click, which checks stability and event hit-testing but does not click. Subsequent trials took 35–44 ms. This isolates the long post-heading sample to the automation trial boundary, not page/button initialization, but does not itself prove the actual input latency on a physical computer. The first Electron launch remains above budget at this boundary; no particular in-app startup operation has been blamed or changed.

### Bounds around owned Electron main-process creation

[Hosted run 48390674228](https://github.com/peteVo/unilens/actions/runs/48390674228) used the same earlier DEB as the phase diagnostics (not the newly selected candidate), no full smoke before timing, and removed the test installation. The five reports were independently checked from archive SHA-256 `b948d55335e3fe7ff3e0df51ee7d7847684d6f59a202fcf3bb67d0dfa5b2baa6`. The diagnostic uses only a host monotonic interval, Linux boot-clock bounds, and the Playwright-owned process’s own creation tick after the UI check. It never reports process identifiers or raw timing origins.

| Launch sample (ms, sequence) | Before owned process creation (bounds) | After creation to launch await return (bounds) |
| --- | ---:| ---:|
| 800 | 0–20 | 780–800 |
| 349 | 0–10 | 338–349 |
| 275 | 0–20 | 254–275 |
| 435 | 0–10 | 425–436 |
| 618 | 0–20 | 598–619 |

The earlier 3.8–4.2-second first launch did **not** repeat in this hosted guest. These bounds show where time fell in this run, not what caused the earlier outlier; time after PID creation is not CPU time or application initialization. No product startup change was made based on these observations.
