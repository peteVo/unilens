# Local dependency and notice inventory (not a release SBOM)

**9 December 2026 · revision `3cebdbd` · Omarchy Linux x86_64 · pnpm 11.25.0.** The installed production graph contained **101 distinct package/version/declared-license rows**: 88 MIT, 8 ISC, 2 BSD-3-Clause, and one each Apache-2.0, BSD-2-Clause and MPL-2.0. All nine direct root dependencies matched the versions and license identifiers in [the notices table](THIRD_PARTY_NOTICES.md). Ten additional listed native canvas variants were absent from this installation (other OS/architecture/libc combinations). These are manifest declarations, not license-text or redistribution determinations.

## Reproduce the local inventory

From the checkout root with its locked dependencies already installed. Prints sorted, headerless UTF-8 TSV to stdout (name, version, declared license); paths are used only for local reads. No registry access, installation, or output artifact is required. `pnpm licenses list --prod --json` was also tried offline: the installed store lacked a required package index (`ERR_PNPM_MISSING_PACKAGE_INDEX_FILE`), so no licenses-command result is claimed.

```bash
set -o pipefail
npm_config_offline=true pnpm list --prod --depth Infinity --json | python3 -c '
import json, sys
from pathlib import Path
roots = json.load(sys.stdin)
assert isinstance(roots, list) and roots, "pnpm list failed"
rows = set()
missing = set()
def visit(node):
    for group in ("dependencies", "optionalDependencies"):
        for name, child in node.get(group, {}).items():
            f = Path(child["path"]) / "package.json"
            visit(child)  # pnpm may expand a deduplicated node at a later occurrence.
            if not f.is_file():
                missing.add((name, child.get("version", "?"))); continue
            pkg = json.loads(f.read_text(encoding="utf-8"))
            lic = pkg.get("license") or "NOASSERTION"
            if not isinstance(lic, str): lic = json.dumps(lic, sort_keys=True)
            rows.add((pkg["name"], pkg["version"], lic))
for root in roots: visit(root)
for row in sorted(rows): print("\t".join(row))
print(f"{len(rows)} installed rows; {len(missing)} listed but absent", file=sys.stderr)'
```

On this installation the LF-terminated TSV had SHA-256 `8c2674147136336639313af191e425611cbf8766e5bf887738790edb48352b65`; the [lockfile](../pnpm-lock.yaml) had SHA-256 `36b6badcbc8f16e22d8606c742ee11a3db90db6a533374bde94ea1c4e0b36461`. Compare other platforms separately. A list made with `--lockfile-only` would answer a different question.

## What escapes a production-only package list?

| Component | Evidence and gap |
|---|---|
| Web and backend bundles | The [desktop recipe](../apps/desktop/package.json) includes a bundled backend, renderer assets and migrations. An installed package can support a separate workspace feature without ending up in a particular bundle; conversely individual workers, icons and static assets can ship without separate dependency rows. The list alone proves neither inclusion nor notice delivery. |
| Fonts | [Six WOFF2 assets and two notices](../apps/web/public/fonts) are tracked: Source Sans 3 and Source Serif 4, Latin, Latin Extended and Vietnamese. Both notice files declare SIL Open Font License 1.1. They are outside pnpm’s installed production graph. |
| Runtime and build tools | Electron 45.6.1 is declared as a **dev dependency but its runtime ships**. Inventory shipped Chromium/Node/native components and corresponding notices, not just Electron’s npm wrapper. Electron Builder 26.18.0 and esbuild are packaging tools, not evidence that their entire trees ship. Correction for this revision: the desktop importer resolves esbuild to **0.25.12**, not the 0.28.2 shown in the legacy notices table. |
| Actual packaging evidence | No package for `3cebdbd` was present locally. Read-only inspection of the **older** `699fa3c` DEB confirmed its digest matched its candidate manifest (`6227b2734e9a794dc991aa77275f3a682c6cd2ff00bdcf9f5d4bfb17119f14ea`). Its file listing included both OFL notices, all six font assets, the PDF.js worker, app ASAR, `LICENSE.electron.txt` and `LICENSES.chromium.html`. This was a file-presence check, not a content audit or evidence for current candidates. |

**Release gate:** for each exact AppImage, DEB, Windows NSIS and Windows portable candidate, record its digest, reconcile the packaged files (including ASAR, native runtimes and installer-specific components) with the locked sources and notice texts, then generate and validate a machine-readable release SBOM. Treat build tools and optional externally installed model weights separately. No registry advisory scan, external review, or license selection took place. The missing root project license remains an owner decision, not a license implied by third-party packages.


For structured output, pipe the path-free TSV above to `node --import tsx scripts/report-local-dependencies.ts`. This offline command emits stable JSON, exact declared-label counts, redacted nonstandard declarations, and distinct locked/TSV digests. It verifies neither inclusion in the produced binaries nor their licenses or provenance; packaged runtime, native assets, notices and format validation remain necessary for a release SBOM.

### Direct native files in the hosted `b6bdc6c` Debian package

The [offline DEB inventory](../scripts/inventory-candidate-deb.py) also supports `--native`. It reuses the verified archive stream and reports headers and whole-file SHA-256 digests for direct regular ELF files under the packaged application directory. On the independently pinned [DEB for run 48383276413](https://github.com/peteVo/unilens/actions/runs/48383276413) (SHA-256 `2988424f26f96e67695ccbfa9f91c63797ebfaec4a9d5672c51b7033aada114b`), it measured six ELF64 little-endian x86-64 files totaling **247,022,840 bytes**. The application executable, Chromium sandbox/crash helpers, FFmpeg and Vulkan/SwiftShader binaries all use `ET_DYN`; that header type does not imply they are all shared libraries.

No executable ran and no package was installed. Nested ASAR/native files, linkage and host versions, Windows/AppImage, licensing conclusions and a complete release SBOM remain unverified.

## D012 Linux recheck on the holiday branch

At `738c353` the offline command above reproduced 101 rows with the same TSV SHA-256. The lockfile SHA-256 was `36b6badcbc8f16e22d8606c742ee11a3db90db6a533374bde94ea1c4e0b36461`. The lockfile and both package manifests matched selected candidate `4761daa`. The ten listed but absent entries were optional `@napi-rs/canvas-*` platform packages at 1.0.11, including Windows x64 MSVC. Their absence on this Linux installation says nothing about inclusion in a Windows binary.

The [selected run](https://github.com/peteVo/unilens/actions/runs/48414836910) still listed the Linux and Windows archives (16340387548 and 16339891566), merged manifest (16339749527) and installed Windows sample (16337654511). See [already verified byte comparisons](CANDIDATE_EVIDENCE.md). These archives predate the branch fixes. No candidate rebuild or new binary download was needed for the metadata comparison.

The remaining inputs for a complete SBOM are a component and version map for the packaged ASAR and native runtime files on both platforms, source and license attribution for the installer and portable wrappers and bundled third-party components, and reconciliation of those mappings with shipped notices and the installed Windows tree beyond the four measured files. Payload equality cannot supply those mappings. The project license decision remains separate. The current exporter intentionally limits evidence to selected DEB and installed NSIS records. No full release or new branch binary is certified.
