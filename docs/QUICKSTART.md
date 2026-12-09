# Try UniLens with a test workspace

These instructions are for the **unsigned UniLens 0.2.0 candidate at commit `4761daa`**, not a signed stable release or a newer build. The [desktop candidate run](https://github.com/peteVo/unilens/actions/runs/48414836910) and [regular Linux/Windows checks](https://github.com/peteVo/unilens/actions/runs/48414838314) passed for this revision. Use non-sensitive sample files and a fresh profile.

## 1. Download and verify the package

1. Open [Artifacts on the candidate run](https://github.com/peteVo/unilens/actions/runs/48414836910#artifacts). Sign in to GitHub with access to the repository if prompted. Download the artifact for your platform and extract the ZIP. GitHub retains these artifacts for 30 days; the link is not a permanent installer.
2. Use a local checksum tool to calculate SHA-256 for the **extracted file**. Compare it with the matching filename in [the verified four-package table](CANDIDATE_EVIDENCE.md) or `SHA256SUMS` in the same run’s `unilens-candidate-manifest` artifact. If the digest differs, stop. A match does not make an unsigned file signed.
3. Choose the appropriate file below. Don’t bypass an OS security warning. If the package cannot be opened normally, stop rather than disabling a protection.

| System | Artifact and file | What is known |
|---|---|---|
| Windows x64 | `unilens-windows-x64-candidates` → `UniLens-0.2.0-windows-x64-setup.exe` | Recommended Windows test path: open the installer. CI installed, launched and uninstalled it. |
| Windows x64, portable | Same artifact → `UniLens-0.2.0-windows-x64-portable.exe` | No installer is needed, but CI checked only the executable header, not a portable launch. |
| Debian/Ubuntu x64 | `unilens-linux-x64-candidates` → `unilens-desktop_0.2.0_amd64.deb` | Open with your graphical package installer. The runner installed, launched and removed this package. |
| Other compatible Linux x64 | Same Linux artifact → `UniLens-0.2.0.AppImage` | Your host must support AppImage launching (normally FUSE and an executable file). CI launched the **extracted payload**, not a mounted AppImage. |

## 2. Open a workspace

Choose English, German or Vietnamese. Select **Create local account** to start a fresh test workspace. No university login, developer tools, external account or AI subscription is needed for this path. To test recovery instead, use **Choose backup folder** with a verified test backup and an unused workspace. Do not point a candidate at your only copy.

## 3. Add a course and sample material

Add a course, open **Library**, and use **Import PDF** to select a sample file. Open the saved original page and check the indexing status. **Check original** verifies only the selected PDF without changing it. Mapped originals are unsupported, and mixed legacy storage may be inconclusive. For a calendar file use **Sources → Import calendar** and select an exported `.ics`. Manual import does not enable automatic checks. Select **Preview changes** to see counts without importing, then choose **Confirm import** to save. You can also filter My courses by optional term labels. In **My courses → Preview semester rollover**, selection is read-only until you explicitly confirm Archive. You can reopen courses individually without moving their coursework. Do not enter your university SSO password or private feed URL to try the sample workflow. The read-only phone preview does not connect a phone or enable networking.

## 4. Skip or try local AI

You can read and organize materials without a model. Local AI requires a compatible installed Ollama runtime and model; runtime installation is separate. Only request a model download if you accept its size and license. The packaged AI self-test used a synthetic provider, not a live model quality evaluation. Optional cloud AI is off by default and requires separate credentials and consent; it can incur provider charges.

## 5. Back up before changing versions

In **Settings → Desktop storage**, choose **Back up now** and wait for confirmation. Keep a verified copy outside the workspace. Manual backups have their own seven slots; they do not replace scheduled backups. Older dated folders remain in place. Backups use space outside the workspace limit. The candidate smoke checked backup and import with a synthetic profile, not recovery of a real machine. There is no production trusted update channel. See the [release checklist](RELEASE_CHECKLIST.md) for what remains.

For source builds see [DEVELOPMENT.md](DEVELOPMENT.md). If reporting a problem, include the platform, candidate commit and steps, not private files, credentials or calendar URLs.
