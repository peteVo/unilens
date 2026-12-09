// Offline packaging/acceptance only; independent provenance must come from the caller.
import { buildPinsSchema, embeddedBuildSchema, packageMetadata, type EmbeddedBuildIdentity } from "../packages/core/build-identity";
type Check = {status:"absent"|"invalid"|"mismatch"} | {status:"matched"; identity:EmbeddedBuildIdentity};

/** Intended for a disposable PACKAGING checkout; caller supplies the verified checkout SHA and
 * workflow's own run/attempt. Never fall back to a workstation environment, tag or timestamp. */
export function makeEmbeddedBuildIdentity(context:unknown):EmbeddedBuildIdentity {
  const value = buildPinsSchema.safeParse(context);
  if (!value.success) throw Error("Invalid candidate build context");
  return {schemaVersion:1,...value.data};
}

/** Compare the package.json bytes from the actual independently digest-verified app.asar to
 * a separately verified candidate index. This does NOT verify those two inputs' provenance.
 * There is no internal final installer digest: that would be circular. Match isn't a signature. */
export function checkEmbeddedBuildIdentity(packagedJson:Uint8Array, verifiedIndex:unknown):Check {
  const expected = buildPinsSchema.safeParse(verifiedIndex);
  const manifest = packageMetadata(packagedJson);
  if (!expected.success || !manifest) return {status:"invalid"};
  if (manifest.version !== expected.data.version) return {status:"mismatch"};
  if (manifest.unilensBuild === undefined) return {status:"absent"};
  const found = embeddedBuildSchema.safeParse(manifest.unilensBuild);
  if (!found.success) return {status:"invalid"};
  for (const key of ["repository","version","commit","runId","attempt"] as const)
    if (found.data[key] !== expected.data[key]) return {status:"mismatch"};
  return {status:"matched",identity:found.data};
}
