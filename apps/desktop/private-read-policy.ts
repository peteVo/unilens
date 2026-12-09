// Offline policy only. No listener, gateway key, network, database, or fallback route.
type ReadOperation =
  | { kind: "snapshot"; collection: "courses" | "items"; after: string | null }
  | { kind: "changes"; after: number };

type Decision =
  | { readonly allowed: false }
  | {
    readonly allowed: true;
    readonly operation: ReadOperation;
    /** Pass only to a trusted device-token lookup. An allow here is NOT authorization. */
    readonly resolveDevice: <T>(lookup: (rawDeviceToken: string) => T) => T;
  };

const denied = Object.freeze({ allowed: false } as const);
const targetLimit = 4096; // Covers percent-encoded UTF-8 snapshot IDs of up to 256 UTF-16 units.

function readOperation(target: string): ReadOperation | null {
  if (typeof target !== "string" || target.length > targetLimit) return null;
  const split = target.indexOf("?");
  if (split < 0) return null;
  // Do not let URL resolution normalize an arbitrary path into an approved operation.
  const path = target.slice(0, split);
  if (path !== "/api/device-sync/snapshot" && path !== "/api/device-sync/changes") return null;
  const raw = target.slice(split + 1);
  const query = new URLSearchParams(raw);
  if (query.toString() !== raw) return null; // Only the canonical encoding emitted by the preview.
  const after = query.get("after");
  if (path === "/api/device-sync/changes") {
    if (query.size !== 1 || after === null || !/^(?:0|[1-9]\d{0,15})$/.test(after)) return null;
    const seq = Number(after);
    return Number.isSafeInteger(seq) && String(seq) === after ? { kind: "changes", after: seq } : null;
  }
  const collection = query.get("kind");
  if (collection !== "courses" && collection !== "items") return null;
  if (query.size !== (after === null ? 1 : 2)) return null; // No unknown keys or duplicates.
  if (after !== null && (!after.length || after.length > 256 || /[\u0000-\u001f\u007f]/.test(after) ||
      /uld_[0-9a-f]{64}/.test(after))) return null;
  return { kind: "snapshot", collection, after };
}

/** The caller must supply explicit local opt-in and the raw origin-relative request target.
 * A later adapter still has to verify expiry, revocation, scope and record ownership on every read.
 * Do not log operations: snapshot cursors can be private. No headers, raw URL or enumerable bearer.
 */
export function classifyPrivateRead(input: {
  enabled?: boolean; method: string; target: string; headers: Pick<Headers, "get">;
}): Decision {
  if (input.enabled !== true || input.method !== "GET" || input.headers.get("cookie") !== null) return denied;
  const authorization = input.headers.get("authorization");
  if (authorization === null || authorization.length !== "Bearer uld_".length + 64 || !/^Bearer uld_[0-9a-f]{64}$/.test(authorization))
    return denied;
  const operation = readOperation(input.target);
  if (!operation) return denied;
  const token = authorization.slice("Bearer ".length);
  return { allowed: true, operation, resolveDevice: lookup => lookup(token) };
}
