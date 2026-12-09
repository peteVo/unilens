# Unsigned desktop candidate evidence

**9 December 2026 · UniLens 0.2.0 · exact commit `f3ea2fd5631f51fac66d81632cb8b36021e66c78`.** The [desktop candidate build](https://github.com/peteVo/unilens/actions/runs/48404392248) and [ordinary Linux and Windows checks](https://github.com/peteVo/unilens/actions/runs/48404393644) passed for this revision only. The merged evidence ties all four targets and three smoke reports to the pinned run. These are unsigned, time-limited development artifacts, not a published release.

| Package | SHA-256 | Packaged verification |
|---|---|---|
| `UniLens-0.2.0.AppImage` | `ace5dcf9f20fe20f87542244a225146bb8fe3c4857ce9ee3d86e5fff2f25d43d` | Extracted AppImage smoke, not a mounted wrapper launch |
| `unilens-desktop_0.2.0_amd64.deb` | `cadd910e5c1dc636e5c0595fe41dfa379bb82e7ddd0c8dcc888cc9eb0cdee014` | Ubuntu 24.04 package install, smoke and remove |
| `UniLens-0.2.0-windows-x64-setup.exe` | `3edc267a5b2a29912e4eabcacb4848503d070bcc4ad9060658fa0e03f05207d2` | Runner installer, installed app smoke and uninstall |
| `UniLens-0.2.0-windows-x64-portable.exe` | `33da8035cfa1dfb023fc95997a5285216e95d86c4386361b3da110be9e7266aa` | Executable header only; no portable launch smoke |

The [packaged smoke](../apps/desktop/smoke.mjs) used a fresh synthetic profile, local sign-up, PDF import/index, diagnostics, AI mock and backup/import. All three reports record Electron 45.6.1 and bundled Node 24.23.0, sandbox enabled and both university sync and private pairing off; the manual calendar import remained available. This Ubuntu run left the host-wide namespace sandbox policy unchanged. No live model, institution, physical device or production updater was tested.

| Target | Startup | PDF import/index | Initial aggregate working set |
|---|---:|---:|---:|
| AppImage extracted payload | 506 ms | 354 ms | 585524 KiB |
| Installed DEB | 1341 ms | 351 ms | 598896 KiB |
| Installed Windows NSIS | 1477 ms | 418 ms | 379588 KiB |

These are single runner observations, not five-sample medians or physical cold-system acceptance. The DEB was ready in 1,341 ms in this run, but this is one sample. The [five-sample and phase follow-ups](LOCAL_PERFORMANCE_CHECKPOINT.md) are from the prior pinned DEB and must not be conflated with this build.

## Independent offline checks for this exact run

- Verified first-attempt merged artifact `16335337380` (ZIP SHA-256 `650cb3689b5124d322d8d1d670016330d06bfb4820e17c6d9759d7835a355c38`), three smoke reports, both platform ZIPs and the actual hashes of all four packages. Matched the packaged DEB ASAR label to the same-run index. CI also matched labels in installed NSIS and extracted AppImage, not the portable runtime. Labels do not verify the publisher.
- Measured 13 selected Linux package files, including six x86-64 ELF files. The same-run [Windows inventory](../scripts/inventory-candidate-nsis.py) verified the main executable, ffmpeg DLL and two notices (artifact `16336296409`, ZIP SHA-256 `5a0161f6045c5f4f42a0306016be354705274656a5bc4add1b12b57d52161e59`). Partial inventory is not full runtime attribution, license review or a release SBOM.
- The [backend inventory](../scripts/inventory-backend-bundle.ts) rebuilt the exact 1,543,470-byte API stored in the DEB ASAR (SHA-256 `f64a674d6beec044e89d95f1734b76eb9e07eee17e56c96f1a3981928a03a84d`), including inputs from four npm packages. The [renderer inventory](../scripts/inventory-renderer-bundle.ts) byte-matched all 23 emitted files from the exact revision, including 20 JavaScript chunks and entry HTML (SHA-256 `6e3a272af324d25003452a509c81ce39644682d19701fdaeda5226a6f57a25c5`); seven npm packages contributed rendered modules. The emitted PDF worker also matched the pinned `pdfjs-dist@6.4.299` distribution worker exactly (1,264,342 bytes, SHA-256 `9536359f1b8367850d485731ca1d5e45c159a7b7a0912325e539937aa21ceb18`). The package declares Apache-2.0; this does not prove a separate license file shipped, attribute embedded dependencies, or certify the full native/runtime bundle.
- The [separate feature report verifier](../scripts/verify-local-file-actions.py) matched both exact installed-package observations to their installer digests. Linux artifact `16335301600` (ZIP SHA-256 `e94010b3b6dd367535faceda2b6e9222acc3149b1d51d0d15ea272f3ba4d2029`) and Windows artifact `16334129292` (ZIP SHA-256 `fd3914a8ed4ec46bb7d19dad3497d70d2e3ecde3d008f9faf537a61128d7d711`) report the German UI in a fresh disposable profile: preview creates no events, explicit confirmation creates exactly one synthetic all-day event, and **Check original** verifies only the selected managed PDF. Not tested through AppImage or the Windows portable launcher.

The packaged app includes verification of complete legacy SQLite originals too; that path was exercised against local synthetic/restored data, not the installed runner observation. There is no background scan or file repair. The later concurrent-calendar conflict message change is not in this package.

## Previously selected candidate: `9b9bab9` (not the download above)

- Verified first-attempt merged artifact `16333677038` (ZIP SHA-256 `8564e71c952abbe820a2ddc3ca7b6f2c449e62ac4028af9690990c6c5f9c8600`) and all three smoke reports. Matched both platform ZIP digests and hashed all four actual extracted members against the table.
- Matched the exact DEB ASAR build label to the independent candidate index. CI also matched installed NSIS and extracted AppImage labels, not the portable runtime. The label is not a publisher signature.
- Checked 13 selected Linux package files including six direct x86-64 ELF files (247,022,840 bytes). The [renderer inventory](../scripts/inventory-renderer-bundle.ts) separately byte-matched all 23 emitted renderer files (20 JS chunks, CSS, PDF worker and entry HTML SHA-256 `bdc6eaab63b3a737545927dcf29ba67ee1cf9636e6c391e89ca2f07338b1f135`); seven npm packages contributed rendered modules. The [backend inventory](../scripts/inventory-backend-bundle.ts) independently rebuilt the exact 1,537,739-byte ASAR API (SHA-256 `9aa4063b98bbc5ca20aaa3fb06ff97644ab2ee97b84e8fd91db13f3abb6e807e`); four npm packages contributed. These measurements are not a complete runtime or license inventory.
- Matched the separate Windows installed-file inventory artifact `16334331324` (ZIP SHA-256 `4f9edc997bd6280cc381226602284ae55d8be15903515d47663887c4030b5115`; report SHA-256 `56976e0f7682c693aa8840effd8fa2863a6989622f5367ced78f3f14fd1228ab`) to this installer and smoke evidence. It measured the main executable, ffmpeg DLL and two notices. This does not certify publisher trust, license completeness or a full SBOM.

That candidate includes optional term labels, read-only calendar preview with explicit confirmation, and managed PDF read retry. Ordinary browser checks cover those features; the installed smoke did not click through the new preview. The later per-PDF **Check original** action is not in these binaries.

## Previously selected candidate: `956ef59` (not the download above)

- Verified the first-attempt merged artifact `16332180138` (SHA-256 `10adcc18e526798301051c28e787e9980c1b822eb6d120cd583053f258d45d7c`) and three smoke reports. Separately matched the Linux and Windows artifact archives and hashed all four actual extracted members against the table.
- Matched the installed DEB's actual ASAR build label to the independent candidate index. CI also matched the installed NSIS and extracted AppImage labels, not the portable runtime. The descriptive label does not verify the publisher.
- The [Linux DEB inventory](../scripts/inventory-candidate-deb.py) checked 13 selected files, including six direct x86-64 ELF files (247,022,840 bytes). The [backend inventory](../scripts/inventory-backend-bundle.ts) reconstructed the actual bundled API byte-for-byte (SHA-256 `79a4bd666d90332c1ef64ddf80d03648b3bf364e2716b1b5f65ae89cad1621ce`). The [renderer inventory](../scripts/inventory-renderer-bundle.ts) separately byte-matched all 23 emitted files in this same DEB: 20 generated JavaScript chunks, entry HTML (SHA-256 `f4b63942c34d1c878ab9c78d4020fc64ff413239a0d04b84d454c106dd6de987`), CSS and the emitted PDF worker. Seven npm packages contributed rendered modules. Copied assets, worker source attribution and a complete runtime or license inventory remain out of scope.
- The [Windows installed-file inventory](../scripts/inventory-candidate-nsis.py) independently matched the same-run installed NSIS evidence and installer/smoke hashes, using artifact `16331076056` (ZIP SHA-256 `f2fc49f352689903cd5a93257fa6b81d0075e9763689d8fd35552e393948e466`; report SHA-256 `09e49515f99d5f98de8a7579a69ca8e5d7a305209e8179f587a4689ecb6a954b`). Its four measured files were the main executable, ffmpeg DLL, Electron notice and Chromium notices. This does not certify installation derivation, publisher trust, notice completeness, license compliance or a full SBOM.

That candidate includes confirmed semester archiving, both all-day calendar fixes, and first-run backup retry, but predates managed PDF read retry.

## Previously selected candidate: `ce1153f` (not the download above)

- The [archive verifier](../scripts/verify-candidate-evidence.py) matched the successful first attempt and merged artifact `16328850857`, SHA-256 `e42de6306308f69c48aa2c9152b7e434cc727cb63253f080dd1c5f3067d4bd3b`, and the three smoke reports and four target checksums. The Windows portable file has no GUI report.
- Independently hashed the Linux ZIP (`08c6513a539422c7162efae965f57813a0cc81ade4e3b25ec7220caed45cea0a`) and extracted DEB, then verified thirteen selected package files with the [DEB inventory](../scripts/inventory-candidate-deb.py) and six direct x86-64 ELF files (247,022,840 bytes), and exact installed smoke SHA-256 `b92c28c995cdabdaa702528e1031aa905a398251545f023df81f62bfe2121a1c`.
- The [backend inventory](../scripts/inventory-backend-bundle.ts) reconstructed the DEB's actual ASAR `build/api.mjs` byte-for-byte (SHA-256 `f3f3786609808b68708a9aad3f9e14a3bca8e10e35e1874de96cd42fe9ac8d80`). Its contributors were Hono, ical.js, jose and Zod.
- The [renderer inventory](../scripts/inventory-renderer-bundle.ts) byte-matched all 23 emitted files in the same DEB: 20 generated JS chunks, the entry HTML (SHA-256 `a965712f3da955ce703bc86feae530a422a8cdcbb65ad6265ebf70c33aa08783`), CSS and the emitted PDF worker. Seven npm packages contributed actual rendered JS modules. Worker attribution, copied assets, complete native dependencies, licensing review and a full release SBOM remain out of scope.

Previous unsigned candidates include [`b6bdc6c`](https://github.com/peteVo/unilens/actions/runs/48383276413) and [`0813697`](https://github.com/peteVo/unilens/actions/runs/48361381600). They have the same 0.2.0 version but different bytes. The [installed upgrade and recovery evidence](INSTALLER_UPDATE_ACCEPTANCE.md) still refers to its own exact A and B packages, not this fresh candidate.

## Separately verified build-label rehearsal

The opt-in [build-label rehearsal](https://github.com/peteVo/unilens/actions/runs/48391885755) and its [exact standard checks](https://github.com/peteVo/unilens/actions/runs/48391885753) passed at `93cd853f9a2cf0030c35fb3fd1831b84d42f1f0c`. Runner checks matched the packaged manifest in installed DEB/NSIS and extracted AppImage; portable remained header-only. Independently verified the merged archive `16327773916` (SHA-256 `add2723d0d63b8f056759a2e7a8f3f67d85c35e2350b37022db7014dab7695c4`), then matched the separately hashed DEB (`13667fa435c78741f8c964fc34672c50861bb31c912b32d3bd0073b5267f3d38`) and its own embedded label against the verified report. The label helps identify a build; it does not verify its publisher. This rehearsal is not the selected download and does not include subsequent calendar or course changes.
