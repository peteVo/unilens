// Offline packaging/acceptance contract only. Neither a registered runtime source nor a signing scheme.
import { z } from "zod";

const version = z.string().regex(/^(?:0|[1-9]\d{0,7})(?:\.(?:0|[1-9]\d{0,7})){2}$/);
const pins = z.object({
  repository:z.literal("peteVo/unilens"), version, commit:z.string().length(40).regex(/^[0-9a-f]+$/),
  runId:z.string().regex(/^[1-9]\d{0,17}$/), attempt:z.int().min(1).max(9999),
});
const record = pins.extend({schemaVersion:z.literal(1)}).strict();
type Embedded = z.infer<typeof record>;
type Check = {status:"absent"|"invalid"|"mismatch"} | {status:"matched"; identity:Embedded};

/** Intended for a disposable PACKAGING checkout; caller supplies the verified checkout SHA and
 * workflow's own run/attempt. Never fall back to a workstation environment, tag or timestamp. */
export function makeEmbeddedBuildIdentity(context:unknown):Embedded {
  const value = pins.safeParse(context);
  if (!value.success) throw Error("Invalid candidate build context");
  return {schemaVersion:1,...value.data};
}

/** Compare the package.json bytes from the actual independently digest-verified app.asar to
 * a separately verified candidate index. This does NOT verify those two inputs' provenance.
 * There is no internal final installer digest: that would be circular. Match isn't a signature. */
export function checkEmbeddedBuildIdentity(packagedJson:Uint8Array, verifiedIndex:unknown):Check {
  const expected = pins.safeParse(verifiedIndex);
  if (!expected.success || !packagedJson.byteLength || packagedJson.byteLength > 64*1024) return {status:"invalid"};
  try {
    const value:unknown = JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(packagedJson));
    const manifest = z.object({name:z.literal("@unilens/desktop"),version,unilensBuild:z.unknown().optional()}).safeParse(value);
    if (!manifest.success) return {status:"invalid"};
    if (manifest.data.version !== expected.data.version) return {status:"mismatch"};
    if (manifest.data.unilensBuild === undefined) return {status:"absent"}; // current unsigned 0.2.0 packages
    const found = record.safeParse(manifest.data.unilensBuild);
    if (!found.success) return {status:"invalid"};
    for (const key of ["repository","version","commit","runId","attempt"] as const)
      if (found.data[key] !== expected.data[key]) return {status:"mismatch"};
    return {status:"matched",identity:found.data};
  } catch { return {status:"invalid"}; }
}
