# Partial candidate file inventory for review

Use the [offline exporter](../scripts/export-verified-candidate-bom.py) only with the earlier [verified candidate index](../scripts/verify-candidate-evidence.py) and the corresponding verified [Debian](../scripts/inventory-candidate-deb.py) or [installed Windows NSIS](../scripts/inventory-candidate-nsis.py) report. Obtain both report digests independently from the review record. Do not treat hashes calculated from untrusted input at invocation time as independent approval.

```sh
python3 scripts/export-verified-candidate-bom.py TARGET INDEX INDEX_SHA256 VERIFIED_INVENTORY INVENTORY_SHA256
```

The two supported targets are `linux-deb-x64` and `windows-nsis-x64`. It rechecks artifact, build, archive and smoke cross-references, permits only fixed filenames or component labels, and emits deterministic [CycloneDX 1.6](https://cyclonedx.org/docs/1.6/json/) JSON with `incomplete` composition. The Debian report contains measured packaged bytes; the NSIS report contains observations of four selected files after install. It does not authenticate the input review, describe ultimate package origin, build a dependency graph, assert licenses or establish publisher trust. It does not support AppImage or portable exports from those reports; payload equality evidence alone does not promote them to fully inventoried targets.

With the exact [selected candidate](CANDIDATE_EVIDENCE.md), the exporter produced 18 Debian and four installed NSIS file records. Both documents passed a structural check with the official CycloneDX 1.6 JSON Schema. The synthetic tests reject mismatched inputs and unapproved labels. This remains a partial review input, not a release SBOM or a license decision.

For DEB reports created with `--native`, the exporter retains measured `ET_EXEC` and `ET_DYN` values as the file property `unilens:evidence:elf-type`. The runtime appears once under `installed-runtime-executable` after both measurements agree. Older reports without ELF types leave the property absent. An `ET_DYN` header can describe either a position-independent executable or a shared object. The property alone cannot identify linked dependencies.
