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
