import { z } from "zod";

const version = z.string().regex(/^(?:0|[1-9]\d{0,7})(?:\.(?:0|[1-9]\d{0,7})){2}$/);
export const buildPinsSchema = z.object({
  repository:z.literal("peteVo/unilens"), version, commit:z.string().length(40).regex(/^[0-9a-f]+$/),
  runId:z.string().regex(/^[1-9]\d{0,17}$/), attempt:z.int().min(1).max(9999),
});
export const embeddedBuildSchema = buildPinsSchema.extend({schemaVersion:z.literal(1)}).strict();
export type EmbeddedBuildIdentity = z.infer<typeof embeddedBuildSchema>;

export function packageMetadata(bytes:Uint8Array) {
  if (bytes.byteLength === 0 || bytes.byteLength > 64 * 1024) return null;
  try {
    const raw:unknown = JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
    const result = z.object({name:z.literal("@unilens/desktop"),version,unilensBuild:z.unknown().optional()}).safeParse(raw);
    return result.success ? result.data : null;
  } catch { return null; }
}

// A strictly parsed package claim, not proof of the publisher or a match to an external artifact.
export function recordedBuild(value:unknown, appVersion:string):EmbeddedBuildIdentity|null {
  const parsed = embeddedBuildSchema.safeParse(value);
  return parsed.success && parsed.data.version === appVersion ? parsed.data : null;
}
