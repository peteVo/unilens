import { describe, expect, it } from "vitest";
import { classifyPrivateRead } from "../apps/desktop/private-read-policy";

const token = "uld_" + "a".repeat(64);
const authorization = "Bearer " + token;
const snapshot = "/api/device-sync/snapshot";
const changes = "/api/device-sync/changes";

function read(target: string, method = "GET", headers: HeadersInit = { authorization }, enabled = true) {
  return classifyPrivateRead({ enabled, target, method, headers: new Headers(headers) });
}

describe("offline private phone read policy (not a listener or credential verifier)", () => {
  it("maps only canonical bounded reads, without serializing the bearer or handing off headers", () => {
    const after = "Seminar Süd · 3";
    const cases = [
      [snapshot + "?kind=courses", { kind: "snapshot", collection: "courses", after: null }],
      [snapshot + "?" + new URLSearchParams({ kind: "items", after }), { kind: "snapshot", collection: "items", after }],
      [changes + "?after=0", { kind: "changes", after: 0 }],
      [changes + "?after=9007199254740991", { kind: "changes", after: Number.MAX_SAFE_INTEGER }],
    ] as const;
    for (const [target, operation] of cases) {
      const result = read(target);
      expect(result.allowed).toBe(true);
      if (!result.allowed) throw Error("Expected operation");
      expect(result.operation).toEqual(operation);
      expect(JSON.parse(JSON.stringify(result))).toEqual({ allowed: true, operation });
      // Only a downstream trusted lookup decides the owner; policy never guesses identity from the token.
      expect(result.resolveDevice(received => received === token ? "synthetic lookup" : null)).toBe("synthetic lookup");
    }
  });

  it("is off by default, denies cookies even with a bearer, and does not expose input on refusal", () => {
    const target = snapshot + "?kind=courses";
    const denied = { allowed: false };
    expect(classifyPrivateRead({ target, method: "GET", headers: new Headers({ authorization }) })).toEqual(denied);
    expect(read(target, "GET", { authorization }, false)).toEqual(denied);
    for (const headers of [{}, { cookie: "session=fixture" }, { cookie: "", authorization },
      { authorization: "Bearer not-a-device" }, { authorization: token }]) {
      expect(read(target, "GET", new Headers(headers as Record<string, string>))).toEqual(denied);
    }
  });

  it("rejects operations outside the two read contracts and malformed or ambiguous cursors", () => {
    const valid = snapshot + "?kind=items";
    for (const method of ["POST", "HEAD", "OPTIONS"]) expect(read(valid, method)).toEqual({ allowed: false });
    for (const target of ["/", "/api/devices", "/api/device-sync?after=0", "/api/device-sync/ack", "/api/library",
      snapshot, snapshot + "?kind=files", valid + "&kind=items", valid + "&extra=1",
      valid + "&after=", valid + "&after=" + "x".repeat(257), valid + "&after=" + token,
      changes + "?", changes + "?after=01", changes + "?after=-1", changes + "?after=1.5",
      changes + "?after=1&after=2", changes + "?after=2&kind=items", changes + "?after=9007199254740992",
      changes + "?after=" + "1".repeat(4100)]) {
      expect(read(target)).toEqual({ allowed: false });
    }
  });
});
