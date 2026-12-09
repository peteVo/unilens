# Unsigned desktop candidate evidence

**9 December 2026 · UniLens 0.2.0 · exact commit `ce1153fd765f355d108688ac3da42d804274213b`.** The [desktop candidate build](https://github.com/peteVo/unilens/actions/runs/48389076510) and [ordinary Linux and Windows checks](https://github.com/peteVo/unilens/actions/runs/48389051444) passed for this revision only. The merged evidence ties all four targets and three smoke reports to the pinned run. These are unsigned, time-limited development artifacts, not a published release.

| Package | SHA-256 | Packaged verification |
|---|---|---|
| `UniLens-0.2.0.AppImage` | `518cbc7bef11f28f0ba474ee452214e5cf7f09c36248e87e6f2898e7e4475b1e` | Extracted AppImage smoke, not a mounted wrapper launch |
| `unilens-desktop_0.2.0_amd64.deb` | `dee8bcbf4fb90c3d879d47c2a7d99155ad770f8a781b9a99321067d0aed549d4` | Ubuntu 24.04 package install, smoke and remove |
| `UniLens-0.2.0-windows-x64-setup.exe` | `90ee897e6a297843048d43628bf2ba4fdef98095448433a0860e89510ef9f5e0` | Runner installer, installed app smoke and uninstall |
| `UniLens-0.2.0-windows-x64-portable.exe` | `d5dc3021779ae742a13803f923cdf6a6b72a3fec3c26c43baac7b987f2c34e58` | Executable header only; no portable launch smoke |

The [packaged smoke](../apps/desktop/smoke.mjs) used a fresh synthetic profile, local sign-up, PDF import/index, diagnostics, AI mock and backup/import. All three reports record Electron 45.6.1 and bundled Node 24.23.0, sandbox enabled and both university sync and private pairing off; the manual calendar import remained available. This Ubuntu run left the host-wide namespace sandbox policy unchanged. No live model, institution, physical device or production updater was tested.

| Target | Startup | PDF import/index | Initial aggregate working set |
|---|---:|---:|---:|
| AppImage extracted payload | 476 ms | 356 ms | 583416 KiB |
| Installed DEB | 770 ms | 354 ms | 601780 KiB |
| Installed Windows NSIS | 1618 ms | 368 ms | 385176 KiB |

These are single runner observations, not five-sample medians or physical cold-system acceptance. The DEB was ready in 770 ms in this run, but this is one sample. The [five-sample and phase follow-ups](LOCAL_PERFORMANCE_CHECKPOINT.md) are from the prior pinned DEB and must not be conflated with this build.

## Independent offline checks for this exact run

- The [archive verifier](../scripts/verify-candidate-evidence.py) matched the successful first attempt and merged artifact `16328850857`, SHA-256 `e42de6306308f69c48aa2c9152b7e434cc727cb63253f080dd1c5f3067d4bd3b`, and the three smoke reports and four target checksums. The Windows portable file has no GUI report.
- Independently hashed the Linux ZIP (`08c6513a539422c7162efae965f57813a0cc81ade4e3b25ec7220caed45cea0a`) and extracted DEB, then verified thirteen selected package files with the [DEB inventory](../scripts/inventory-candidate-deb.py) and six direct x86-64 ELF files (247,022,840 bytes), and exact installed smoke SHA-256 `b92c28c995cdabdaa702528e1031aa905a398251545f023df81f62bfe2121a1c`.
- The [backend inventory](../scripts/inventory-backend-bundle.ts) reconstructed the DEB's actual ASAR `build/api.mjs` byte-for-byte (SHA-256 `f3f3786609808b68708a9aad3f9e14a3bca8e10e35e1874de96cd42fe9ac8d80`). Its contributors were Hono, ical.js, jose and Zod.
- The [renderer inventory](../scripts/inventory-renderer-bundle.ts) byte-matched all 23 emitted files in the same DEB: 20 generated JS chunks, the entry HTML (SHA-256 `a965712f3da955ce703bc86feae530a422a8cdcbb65ad6265ebf70c33aa08783`), CSS and the emitted PDF worker. Seven npm packages contributed actual rendered JS modules. Worker attribution, copied assets, complete native dependencies, licensing review and a full release SBOM remain out of scope.

Previous unsigned candidates include [`b6bdc6c`](https://github.com/peteVo/unilens/actions/runs/48383276413) and [`0813697`](https://github.com/peteVo/unilens/actions/runs/48361381600). They have the same 0.2.0 version but different bytes. The [installed upgrade and recovery evidence](INSTALLER_UPDATE_ACCEPTANCE.md) still refers to its own exact A and B packages, not this fresh candidate.

## Separately verified build-label rehearsal

The opt-in [build-label rehearsal](https://github.com/peteVo/unilens/actions/runs/48391885755) and its [exact standard checks](https://github.com/peteVo/unilens/actions/runs/48391885753) passed at `93cd853f9a2cf0030c35fb3fd1831b84d42f1f0c`. Runner checks matched the packaged manifest in installed DEB/NSIS and extracted AppImage; portable remained header-only. Independently verified the merged archive `16327773916` (SHA-256 `add2723d0d63b8f056759a2e7a8f3f67d85c35e2350b37022db7014dab7695c4`), then matched the separately hashed DEB (`13667fa435c78741f8c964fc34672c50861bb31c912b32d3bd0073b5267f3d38`) and its own embedded label against the verified report. The label helps identify a build; it does not verify its publisher. This rehearsal is not the selected download and does not include subsequent calendar or course changes.
