import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";
import { desktopUpdateReplayStore } from "../scripts/desktop-update-replay";

type Store = ReturnType<typeof desktopUpdateReplayStore>;
type Caller = Parameters<Store["acceptStaged"]>[2];
async function samples(root: string) {
  const keys = generateKeyPairSync("ed25519");
  const content = Buffer.from("synthetic staged bytes");
  const hash = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
  const blob = { bytes: content.length, sha256: hash(content) };
  const assets = [
    { ...blob, target: "linux-deb-x64", filename: "unilens-desktop_0.2.0_amd64.deb" },
    { ...blob, target: "linux-appimage-x64", filename: "UniLens-0.2.0.AppImage" },
  ] as const;
  for (const asset of assets) await writeFile(path.join(root, asset.filename), content);
  const nowMs = Date.parse("2030-01-03T00:00:00.000Z");
  const caller: Caller = { publicKey: keys.publicKey, channel: "beta", currentVersion: "0.1.0", target: "linux-deb-x64", now: () => nowMs };
  function sample(sequence: number, channel = "beta", issued_at = "2030-01-02T00:00:00.000Z") {
    const bytes = Buffer.from(JSON.stringify({ format: "org.unilens.desktop/update-v1", channel, sequence, issued_at,
      expires_at: "2030-01-04T00:00:00.000Z", release: { application: "org.unilens.desktop", version: "0.2.0",
        commit: "a".repeat(40), artifacts: assets } }));
    const signature = sign(null, bytes, keys.privateKey);
    return { digest: hash(bytes), accept(store: Store, overrides: Partial<Caller> = {}, sig = signature) {
      const c = { ...caller, ...overrides };
      const asset = assets.find(a => a.target === c.target)!;
      return store.acceptStaged(bytes, sig, c, path.join(root, asset.filename));
    } };
  }
  return { sample, nowMs, file: path.join(root, assets[0].filename) };
}

it("persists only verified acceptance, distinguishes exact retries, and isolates app channels and targets", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "unilens-replay-"));
  const file = path.join(root, "fixture-state.sqlite");
  let db = new DatabaseSync(file);
  try {
    const { sample } = await samples(root);
    let store = desktopUpdateReplayStore(db);
    const v5 = sample(5);
    expect(store.read("beta", "linux-deb-x64")).toBeNull();
    expect(await v5.accept(store)).toEqual({ status: "accepted", sequence: 5 });
    db.close(); db = new DatabaseSync(file); store = desktopUpdateReplayStore(db);
    expect(store.read("beta", "linux-deb-x64")).toEqual({ sequence: 5, digest: v5.digest });
    expect(await v5.accept(store)).toEqual({ status: "already-accepted", sequence: 5 });
    await expect(sample(4).accept(store)).rejects.toThrow(/sequence/);
    // Same selected artifact and expiry, different signed issue time: not an exact retry.
    await expect(sample(5, "beta", "2030-01-02T00:05:00.000Z").accept(store)).rejects.toThrow(/sequence/);
    expect(await sample(1, "stable").accept(store, { channel: "stable" })).toEqual({ status: "accepted", sequence: 1 });
    expect(await sample(1).accept(store, { target: "linux-appimage-x64" })).toEqual({ status: "accepted", sequence: 1 });
    const v6 = sample(6);
    expect(await v6.accept(store)).toEqual({ status: "accepted", sequence: 6 });
    await expect(v5.accept(store)).rejects.toThrow(/sequence/);
    expect(store.read("beta", "linux-deb-x64")).toEqual({ sequence: 6, digest: v6.digest });
    expect(store.read("stable", "linux-deb-x64")?.sequence).toBe(1);
    expect(store.read("beta", "linux-appimage-x64")?.sequence).toBe(1);
  } finally { db.close(); await rm(root, { recursive: true, force: true }); }
});

it("rechecks file, signature, clock and state; failed transitions leave the previous accepted row intact", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "unilens-replay-"));
  const db = new DatabaseSync(":memory:");
  try {
    const { sample, nowMs, file } = await samples(root), store = desktopUpdateReplayStore(db);
    const v2 = sample(2), v3 = sample(3);
    await v2.accept(store);
    const previous = store.read("beta", "linux-deb-x64");
    await expect(v2.accept(store, {}, Buffer.alloc(64))).rejects.toThrow(/signature/);
    await expect(v2.accept(store, { channel: "alpha" })).rejects.toThrow(/channel/);
    for (const seq of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1])
      await expect(sample(seq).accept(store)).rejects.toThrow();
    let clockReads = 0;
    await expect(v3.accept(store, { now: () => ++clockReads === 1 ? nowMs : nowMs + 86_400_000 })).rejects.toThrow(/validity/);
    expect(clockReads).toBe(2);

    // Force a real DB error after changing a row, not a validation error before the transaction.
    db.exec(`CREATE TEMP TRIGGER fixture_fail AFTER UPDATE ON desktop_update_replay_v1
      BEGIN SELECT RAISE(FAIL, 'fixture write failure'); END`);
    await expect(v3.accept(store)).rejects.toThrow(/fixture write failure/);
    expect(db.isTransaction).toBe(false);
    expect(store.read("beta", "linux-deb-x64")).toEqual(previous);
    db.exec("DROP TRIGGER fixture_fail");
    db.exec("BEGIN");
    await expect(v3.accept(store)).rejects.toThrow(/own transaction/);
    expect(db.isTransaction).toBe(true);
    db.exec("ROLLBACK");
    await writeFile(file, "different staged bytes");
    await expect(v2.accept(store)).rejects.toThrow(/size|SHA-256/); // Exact metadata is not a file-verification shortcut.
    await expect(v3.accept(store)).rejects.toThrow(/size|SHA-256/);
    expect(store.read("beta", "linux-deb-x64")).toEqual(previous);
  } finally { db.close(); await rm(root, { recursive: true, force: true }); }
});

it("two caller connections cannot both accept conflicting metadata at the same sequence", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "unilens-replay-"));
  const file = path.join(root, "fixture-state.sqlite"), a = new DatabaseSync(file), b = new DatabaseSync(file);
  try {
    const { sample } = await samples(root), stores = [desktopUpdateReplayStore(a), desktopUpdateReplayStore(b)];
    const candidates = [sample(7), sample(7, "beta", "2030-01-02T00:01:00.000Z")];
    const results = await Promise.allSettled(candidates.map((candidate, i) => candidate.accept(stores[i])));
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
    const loser = results.find(r => r.status === "rejected");
    expect(loser?.reason.message).toMatch(/sequence/);
    const winner = candidates[results.findIndex(r => r.status === "fulfilled")];
    for (const store of stores) expect(store.read("beta", "linux-deb-x64")).toEqual({ sequence: 7, digest: winner.digest });
    expect((await winner.accept(stores[0])).status).toBe("already-accepted");
  } finally { a.close(); b.close(); await rm(root, { recursive: true, force: true }); }
});
