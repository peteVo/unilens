# Unsigned desktop candidate evidence

**9 December 2026 · UniLens 0.2.0 · exact commit `b6bdc6cc79ff7423806ff6fac8a3b01f98361da9`.** The [desktop candidate build](https://github.com/peteVo/unilens/actions/runs/48383276413) and [ordinary Linux and Windows checks](https://github.com/peteVo/unilens/actions/runs/48383278176) passed for this revision only. The merged evidence ties all four targets and three smoke reports to the pinned run. These are unsigned, time-limited development artifacts, not a published release.

| Package | SHA-256 | Packaged verification |
|---|---|---|
| `UniLens-0.2.0.AppImage` | `dbe86a6650b6096a36ae493a5fd218d75a437a7dd41cb29009334d83e07ba76b` | Extracted AppImage smoke, not a mounted wrapper launch |
| `unilens-desktop_0.2.0_amd64.deb` | `2988424f26f96e67695ccbfa9f91c63797ebfaec4a9d5672c51b7033aada114b` | Ubuntu 24.04 package install, smoke and remove |
| `UniLens-0.2.0-windows-x64-setup.exe` | `0f27320bd0e45bb85b53cf5d1c09a6e1f531a0ef4b0d599cfd7d702e164d5c17` | Runner installer, installed app smoke and uninstall |
| `UniLens-0.2.0-windows-x64-portable.exe` | `20e89115b92bb7e5f3f9a2c08099cabc5a0b44fa2e912bcf5ba18f356458d26b` | Executable header only; no portable launch smoke |

The [packaged smoke](../apps/desktop/smoke.mjs) used a fresh synthetic profile, local sign-up, PDF import/index, diagnostics, AI mock and backup/import. All three reports record Electron 45.6.1 and bundled Node 24.23.0, sandbox enabled and both university sync and private pairing off; the manual calendar import remained available. This Ubuntu run left the host-wide namespace sandbox policy unchanged. No live model, institution, physical device or production updater was tested.

| Target | Startup | PDF import/index | Initial aggregate working set |
|---|---:|---:|---:|
| AppImage extracted payload | 438 ms | 350 ms | 588164 KiB |
| Installed DEB | 3741 ms | 246 ms | 416716 KiB |
| Installed Windows NSIS | 2019 ms | 363 ms | 378208 KiB |

These are single runner observations, not five-sample medians or physical cold-system acceptance. The installed DEB took longer than the three-second target on this run. The [five-sample follow-up on this exact DEB](LOCAL_PERFORMANCE_CHECKPOINT.md#exact-selected-020-deb-follow-up) met the median startup and PDF limits; its first launch still took 3.648 seconds.

## Independent offline checks for this exact run

- The [archive verifier](../scripts/verify-candidate-evidence.py) matched the successful first attempt and merged artifact `16326106537`, SHA-256 `5db3387e63a8d95e93b82a5e277e0d8348a3d2aae11447c8b5c7ad5f334d1796`, and the three smoke reports and four target checksums. The Windows portable file has no GUI report.
- Independently hashed the Linux ZIP (`ab7785d9a6bd4985ed42cdccbbd0beed20f70aa259b4100481a2f7520ca035a9`) and extracted DEB, then verified thirteen selected package files with the [DEB inventory](../scripts/inventory-candidate-deb.py) and exact installed smoke SHA-256 `fc64f55222dc91d576416bcf9dc05f5da03bc03aa665152304d9a9f0b42a34b6`.
- The [backend inventory](../scripts/inventory-backend-bundle.ts) reconstructed the DEB's actual ASAR `build/api.mjs` byte-for-byte (SHA-256 `f3f3786609808b68708a9aad3f9e14a3bca8e10e35e1874de96cd42fe9ac8d80`). Its contributors were Hono, ical.js, jose and Zod.
- The [renderer inventory](../scripts/inventory-renderer-bundle.ts) byte-matched all 23 emitted files in the same DEB: 20 generated JS chunks, the entry HTML (SHA-256 `bbdfb7252c1d75a30b60a0c6384776ad10d61c15828b3d972c19ba067b657822`), CSS and the emitted PDF worker. Seven npm packages contributed actual rendered JS modules. Worker attribution, copied assets, complete native dependencies, licensing review and a full release SBOM remain out of scope.

The previous selected unsigned candidate was [`0813697`](https://github.com/peteVo/unilens/actions/runs/48361381600); it has the same 0.2.0 version but different bytes. The [installed upgrade and recovery evidence](INSTALLER_UPDATE_ACCEPTANCE.md) still refers to its own exact A and B packages, not this fresh candidate.
