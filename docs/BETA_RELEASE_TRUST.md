# Beta trust, review and distribution intake

This is a handoff, not evidence that a package is trusted or that an owner has approved payment or publication. The two-target scope is fixed for preparation in the [beta plan](BETA_RELEASE_PLAN.md).

## Signing and provenance checklist

1. **Name an authorized publisher and custodian.** Prefer an existing, authorized publicly trusted Authenticode signer if available. If there is none, compare an eligible public-trust service or certificate authority. Microsoft's [current signing options](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options) list different eligibility for individuals and organizations in the EU. For a qualifying open-source project, [SignPath's open-source program](https://signpath.io/solutions/open-source-community) is an option to evaluate only after the license and sharing scope are decided. Do not open an account, upload binaries, or buy anything based on this checklist.
2. **Freeze source and approve a signing operation.** Record the exact reviewed source revision and build run, authorized signing identity, independently supplied public certificate fingerprint, key custodian, approved signer scope and who can stop or revoke access. The Windows signing keys stay with the approved custodian. Use a separate approved authenticity record for the DEB and both download hashes, not a bare checksum or an updater enabled in the app.
3. **Verify the final files, not pre-signing hashes.** On an approved Windows verification host, compare the pinned installer digest and certificate with the [existing verifier](../scripts/verify-windows-candidate-signature.ps1), then independently validate the signature, timestamp and certificate trust using [Microsoft SignTool](https://learn.microsoft.com/en-us/windows/desktop/seccrypto/signtool). Review and verify the installed executable as applicable. Independently validate the Linux download's manifest signature against the separately trusted public key and compare both final file digests. A valid signature does not establish a [SmartScreen](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation) pass. Do not bypass warnings.
4. **Retest changed bytes.** Any new build, signing step or post-signing change invalidates prior digest-specific approval. Stop and regenerate the applicable evidence before the package is eligible for the pilot.

## Offline final-file verification rehearsal

The [beta trust verifier](../scripts/verify-beta-installers.ts) requires an independently approved commit, compact UTF-8 manifest SHA-256, and the trusted Ed25519 public key's SHA-256 over DER SPKI bytes. The exact manifest format is the existing desktop release descriptor (exactly DEB and NSIS) wrapped as `{"purpose":"unilens-beta-first-install-v1","release":{...}}`, encoded with `JSON.stringify` and no trailing newline. Pass the raw detached signature and the two final files:

```sh
node --import tsx scripts/verify-beta-installers.ts MANIFEST SIGNATURE PUBLIC_KEY_DER KEY_SHA256 MANIFEST_SHA256 COMMIT DEB NSIS_EXE
```

Ephemeral fixtures only: correct signature/hashes, and rejection of the wrong key pin, unapproved revision or manifest, tampered or ambiguous manifest, duplicate/extra target, or mismatched installer bytes. This check is for trusted operators, not a requirement for student PCs; it does not replace Windows Authenticode, authorize publication, create signing keys, or validate any production signature. No release manifest was signed here.

## Reviewer brief (draft; not sent)

Review only the Windows 11 x64 NSIS and Ubuntu 24.04 x64 DEB beta targets. Start with the [current review packet](RELEASE_REVIEW_PACKET.md), but do not assume its unsigned baseline is the final release candidate. We will supply only owner-approved source and artifact references, target hashes, nonsecret issue reports and synthetic fixtures. Cover the local trust boundaries, profile and file permissions, no silent network use, manual recovery/upgrade, accessibility of core flows, shipped components and notices, and signing/distribution verification. Return a per-target finding list with severity, affected digest, remediation and retest status. No direct production or university testing is requested. Do not contact a reviewer or share artifacts until Pete approves the recipient and scope.

## Go/no-go record (one per candidate)

Record build revision, immutable release candidate ID, both post-signing SHA-256 values, approved signer/public pin, signed-manifest verification, test matrix status by target, review dispositions, release notes, named support/rollback owner, audience and explicit distribution approval. Missing or conflicting items, failed trust checks, unexpected data loss/egress, or a release-blocking install or recovery defect mean **no-go**. If the pilot is stopped, suspend access as approved, retain the affected artifacts and logs privately, and provide only the verified recovery instructions. Wider publication remains separate.
