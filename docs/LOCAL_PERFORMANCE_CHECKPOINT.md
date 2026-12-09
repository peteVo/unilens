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
