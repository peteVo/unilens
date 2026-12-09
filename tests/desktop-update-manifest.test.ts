import { generateKeyPairSync, sign } from "node:crypto";
import { describe, expect, it } from "vitest";
import { preflightDesktopUpdate, type UpdateContext } from "../scripts/desktop-update-manifest";

function fixture() {
  const keys = generateKeyPairSync("ed25519");
  const nowMs = Date.parse("2030-01-03T00:00:00.000Z");
  const metadata = {
    format: "org.unilens.desktop/update-v1",
    channel: "beta", sequence: 14,
    issued_at: "2030-01-02T00:00:00.000Z", expires_at: "2030-01-05T00:00:00.000Z",
    release: { application: "org.unilens.desktop", version: "0.10.0", commit: "a".repeat(40),
      artifacts: [{ target: "linux-deb-x64", filename: "unilens-desktop_0.10.0_amd64.deb",
        bytes: 42, sha256: "1".repeat(64) }],
    },
  };
  const ctx: UpdateContext = {
    publicKey: keys.publicKey, target: "linux-deb-x64", channel: "beta", currentVersion: "0.9.9",
    highestAcceptedSequence: 13, nowMs,
  };
  function check(payload: unknown = metadata, context: UpdateContext = ctx) {
    const bytes = Buffer.from(JSON.stringify(payload));
    return preflightDesktopUpdate(bytes, sign(null, bytes, keys.privateKey), context);
  }
  return { metadata, ctx, keys, check };
}

describe("M33 offline update preflight (ephemeral test keys)", () => {
  it("authenticates channel, newer numeric version and the selected artifact without installing anything", () => {
    const { metadata, check, ctx } = fixture();
    const candidate = check();
    expect(candidate).toMatchObject({ channel: "beta", sequence: 14, version: "0.10.0",
      artifact: metadata.release.artifacts[0], commit: metadata.release.commit });
    expect(check(metadata, { ...ctx, nowMs: Date.parse(metadata.issued_at) })).toEqual(candidate);
  });
  it("rejects altered bytes, wrong keys and malformed length before accepting metadata", () => {
    const { metadata, ctx, keys } = fixture();
    const bytes = Buffer.from(JSON.stringify(metadata));
    const signature = sign(null, bytes, keys.privateKey);
    expect(() => preflightDesktopUpdate(Buffer.concat([bytes, Buffer.from(" ")]), signature, ctx)).toThrow(/signature/);
    expect(() => preflightDesktopUpdate(bytes, signature, { ...ctx, publicKey: generateKeyPairSync("ed25519").publicKey })).toThrow(/signature/);
    expect(() => preflightDesktopUpdate(bytes, signature, { ...ctx, publicKey: keys.privateKey })).toThrow(/signature/);
    expect(() => preflightDesktopUpdate(bytes, signature, { ...ctx, publicKey: generateKeyPairSync("ec", { namedCurve: "P-256" }).publicKey })).toThrow(/signature/);
    for (const bad of [Buffer.alloc(0), Buffer.alloc(65537)])
      expect(() => preflightDesktopUpdate(bad, signature, ctx)).toThrow(/size/);
    expect(() => preflightDesktopUpdate(bytes, Buffer.alloc(63), ctx)).toThrow(/size/);
  });
  it("rejects a signature from a different format, channel or release context and replayed sequences", () => {
    const { metadata, ctx, check } = fixture();
    expect(() => check(metadata.release)).toThrow(); // Signed legacy candidate is not an update manifest.
    expect(() => check({ ...metadata, trustedPublicKey: "not-an-authority" })).toThrow();
    expect(() => check({ ...metadata, release: { ...metadata.release, application: "other.product" } })).toThrow();
    expect(() => check(metadata, { ...ctx, channel: "stable" })).toThrow(/channel/);
    expect(() => check(metadata, { ...ctx, target: "windows-nsis-x64" })).toThrow(/target/);
    for (const version of ["0.10.0", "1.0.0"])
      expect(() => check(metadata, { ...ctx, currentVersion: version })).toThrow(/not newer/);
    for (const seq of [14, 15, -1, NaN])
      expect(() => check(metadata, { ...ctx, highestAcceptedSequence: seq })).toThrow(/sequence/);
  });
  it("rejects expired, future, reversed and overlong validity, including invalid caller time", () => {
    const { metadata, ctx, check } = fixture();
    for (const nowMs of [NaN, Date.parse(metadata.issued_at) - 1, Date.parse(metadata.expires_at)])
      expect(() => check(metadata, { ...ctx, nowMs })).toThrow(/validity/);
    for (const expires_at of [metadata.issued_at, "2030-01-01T00:00:00.000Z", "2030-01-09T00:00:00.001Z"])
      expect(() => check({ ...metadata, expires_at })).toThrow(/validity/);
  });
  it("preserves existing target naming, uniqueness, digest and byte limits", () => {
    const { metadata, check } = fixture();
    const original = metadata.release.artifacts[0];
    for (const artifacts of [[original, original], [{ ...original, filename: "other.deb" }],
      [{ ...original, sha256: "not-a-digest" }], [{ ...original, bytes: 0 }]])
      expect(() => check({ ...metadata, release: { ...metadata.release, artifacts } })).toThrow();
  });
});
