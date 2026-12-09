# Unsigned desktop candidate evidence

**9 December 2026 · UniLens 0.2.0 · exact commit `3cebdbdb87147338fc53e6ea3d03ffac8fa33318`.** [Desktop candidates run](https://github.com/peteVo/unilens/actions/runs/48359281007) succeeded on Ubuntu and Windows, and the merged four-target manifest job passed. The downloaded metadata's commit matches the run and its four manifest digests match `SHA256SUMS`. These are unsigned workflow artifacts, not a published release or a claim about a newer commit. File bytes were verified when recording each runner's manifest; this checkpoint did not locally download or install those bytes.

| Package | SHA-256 | Packaged verification |
|---|---|---|
| `UniLens-0.2.0.AppImage` | `11394d71135e4dbb27ab5cbf9deaf0a16c6adc85b2c0fa5f008aca7aae666856` | Extracted AppImage smoke |
| `unilens-desktop_0.2.0_amd64.deb` | `c2f3537dc2a2b8a04e2066ad3bb0684c6bf9cc539f0fd2751f653c214ea346ca` | Runner package install, smoke and remove |
| `UniLens-0.2.0-windows-x64-setup.exe` | `a084baee85361a3559b5c91ff8850c46538d12938db863350963dce03b864b65` | Runner installer, installed app smoke and uninstall |
| `UniLens-0.2.0-windows-x64-portable.exe` | `15c6bb0e61905ae085a0abf61a4c8ba73ba414f9811c1336d05a7f169a5fd41a` | Packaged executable structure; no portable launch smoke |

The [packaged smoke script](../apps/desktop/smoke.mjs) used a fresh synthetic profile, local signup, PDF import/index, diagnostics, optional AI mock path and backup/import. The three recorded runs reported `sandboxDisabled: false`, Electron 45.6.1 and bundled Node 24.23.0. No external provider or academic account was tested.

| Target | Startup | PDF import/index | Initial aggregate working set |
|---|---:|---:|---:|
| AppImage | 433 ms | 348 ms | 587788 KiB |
| DEB | 959 ms | 353 ms | 417556 KiB |
| Windows NSIS | 1769 ms | 389 ms | 379844 KiB |

These are single runner observations, not five-sample medians or physical clean-system acceptance. This does not close installer update/rollback, portable GUI acceptance, platform accessibility, phone transport or public distribution gates.
