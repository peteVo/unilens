# Unsigned desktop candidate evidence

**9 December 2026 · UniLens 0.2.0 · exact commit `0813697b6c75eb4c4b11ebd8cc19909579a495f7`.** [Desktop candidates run](https://github.com/peteVo/unilens/actions/runs/48361381600) succeeded on Ubuntu and Windows, and the merged four-target manifest job passed. The downloaded metadata's commit matches the run and its four manifest digests match `SHA256SUMS`. These are unsigned workflow artifacts, not a published release or a claim about a newer commit. The runner verified file bytes when producing each manifest. The selected DEB has since been independently hashed and inspected without a local installation.

| Package | SHA-256 | Packaged verification |
|---|---|---|
| `UniLens-0.2.0.AppImage` | `49365fe0653b4edd514b79696c8aff6a49f9bc1231309c841da7be69284eeafb` | Extracted AppImage smoke |
| `unilens-desktop_0.2.0_amd64.deb` | `6026cfeb373abe54748d8b1d083ec143b62f9c9843ad334ec19d3b8398a21f50` | Runner package install, smoke and remove |
| `UniLens-0.2.0-windows-x64-setup.exe` | `ffc3c53cc8150dffe12fff6af4f789e2923502fd6411d664f21b92ff3d0f1c56` | Runner installer, installed app smoke and uninstall |
| `UniLens-0.2.0-windows-x64-portable.exe` | `4b5c773ffce83cedd31881ba5c3ad1bb03f0add435360b06c5ddb2763d65dfe7` | Packaged executable structure; no portable launch smoke |

The [packaged smoke script](../apps/desktop/smoke.mjs) used a fresh synthetic profile, local signup, PDF import/index, diagnostics, optional AI mock path and backup/import. The three recorded runs reported `sandboxDisabled: false`, Electron 45.6.1 and bundled Node 24.23.0. Each result also reports `defaultOffScreensVerified: true`: university sync and private pairing were off, token issuance was absent and the manual calendar import dialog remained available. No external provider or academic account was tested.

| Target | Startup | PDF import/index | Initial aggregate working set |
|---|---:|---:|---:|
| AppImage | 581 ms | 367 ms | 593640 KiB |
| DEB | 2847 ms | 375 ms | 417544 KiB |
| Windows NSIS | 2190 ms | 378 ms | 378876 KiB |

These are single runner observations, not five-sample medians or physical clean-system acceptance. This does not close installer update/rollback, portable GUI acceptance, platform accessibility, phone transport or public distribution gates.

The previous unsigned package checkpoint at `3cebdbd` is available in [its historical run](https://github.com/peteVo/unilens/actions/runs/48359281007), not the file hashes above. Workflow artifacts are time-limited.


## Independent offline checks for this exact run

- The [archive verifier](../scripts/verify-candidate-evidence.py) checked downloaded merged metadata artifact `16311614680` against its archive SHA-256 `a38f14e5bcf50f5113a507740ff7cc7c082f8f176aa0b43c4e0ccfcbc5c712d1` and the successful first run attempt. It linked four target descriptors and three smoke reports to that archive and checked the four manifest digests, without relying on filename matching across downloads. The portable wrapper has no GUI report.
- The [DEB component reader](../scripts/inventory-candidate-deb.py) checked the selected DEB bytes against the table above and the matching installed smoke against SHA-256 `6590fdb69212b80df1ca5703cdac4c0aece2c6671cbd44677ae14e736c7eff54`. It measured 13 files directly from the package (runtime executable, application archive, PDF worker, six fonts and four notices). Electron 45.6.1 and Node 24.23.0 are from that digest-matched installed report, not inferred from filenames. This is a selected Linux inventory, not a full release SBOM, an approval of licensing, or a Windows/AppImage inventory.

## Reconstructing the backend JavaScript inventory

The [offline backend inventory](../scripts/inventory-backend-bundle.ts) rebuilds the desktop API in memory using the supported esbuild recipe and lists a dependency only if an input contributes bytes and the full staged bundle matches exactly. The local verification found Hono, ical.js, jose and Zod, with external Node built-ins recorded separately. This is local reconstruction evidence, not a claim about the candidate above, the Vite renderer, Electron native runtime, the complete ASAR or a release SBOM.
