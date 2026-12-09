import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { access, cp, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, it, vi } from "vitest";
import { openD1Database } from "../apps/desktop/d1-adapter.mjs";
import { desktopDatabaseName, desktopSecretsName } from "../apps/desktop/legacy-storage";
import { createBackup } from "../scripts/backup";
import { desktopUpdateReplayStore } from "../scripts/desktop-update-replay";
import { prepareDesktopUpdate } from "../scripts/prepare-desktop-update";

it("rehearses recovery before accepting a verified staged candidate without changing the installed version", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "unilens-update-readiness-"));
  const at = (name: string) => path.join(root, name);
  const state = new DatabaseSync(at("caller-state.sqlite"));
  try {
    const migrationsDir = path.resolve("migrations");
    const dbPath = (dir: string) => path.join(dir, desktopDatabaseName);
    const workspace = at("synthetic-profile"), backups = at("backups");
    const course = { id: "c1", user_id: "u1", name: "Synthetic geometry" };
    const secrets = { SESSION_SECRET: "fixture-session-key-".repeat(3), FEED_SECRET: "fixture-feed-key-".repeat(3) };
    const clock = new Date("2030-01-03T00:00:00.000Z");
    const db = openD1Database(dbPath(workspace), { migrationsDir });
    try {
      await db.batch([
        db.prepare("INSERT INTO users(id,email,password_hash,salt,created_at) VALUES ('u1','fixture@example.test','fixture','salt',?)").bind(clock.toISOString()),
        db.prepare("INSERT INTO courses(id,user_id,name,code,color) VALUES (?,?,?,'SYN','sage')").bind(course.id, course.user_id, course.name),
      ]);
      await createBackup(dbPath(workspace), backups, secrets, clock);
    } finally { db.close(); }
    const dirs = await readdir(backups);
    expect(dirs).toHaveLength(1);
    const good = path.join(backups, dirs[0]), damaged = at("damaged-backup");
    await cp(good, damaged, { recursive: true });
    const manifestFile = path.join(damaged, "manifest.json");
    await writeFile(manifestFile, JSON.stringify({ ...JSON.parse(await readFile(manifestFile, "utf8")), sha256: "0".repeat(64) }));

    // Synthetic installed-version marker and inert, non-executable test bytes (not a package).
    const installed = at("fixture-installed-version.txt");
    await writeFile(installed, "0.1.0");
    const bytes = Buffer.from("synthetic staged update fixture");
    const sha = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");
    const target = "linux-deb-x64", filename = "unilens-desktop_0.2.0_amd64.deb";
    const staged = at(filename), keys = generateKeyPairSync("ed25519");
    const envelope = Buffer.from(JSON.stringify({ format: "org.unilens.desktop/update-v1",
      channel: "beta", sequence: 2, issued_at: "2030-01-02T00:00:00.000Z", expires_at: "2030-01-04T00:00:00.000Z",
      release: { application: "org.unilens.desktop", version: "0.2.0", commit: "a".repeat(40),
        artifacts: [{ target, filename, bytes: bytes.length, sha256: sha(bytes) }] } }));
    const signature = sign(null, envelope, keys.privateKey);
    await writeFile(staged, bytes);
    const store = desktopUpdateReplayStore(state);
    const accepted = () => store.read("beta", target);
    const backupHash = sha(await readFile(path.join(good, "workspace.sqlite")));
    const originalAccept = store.acceptStaged.bind(store);
    let recoveryCalls = 0, allowIdentity = true, scratch = "";
    async function confirmRecoveredCopy(trial: string) {
      recoveryCalls++;
      scratch = path.dirname(trial); // Observed only in this test to check cleanup ordering.
      const snapshot = new DatabaseSync(dbPath(trial), { readOnly: true });
      try { expect(snapshot.prepare("SELECT id,user_id,name FROM courses").all()).toEqual([course]); }
      finally { snapshot.close(); }
      expect(JSON.parse(await readFile(path.join(trial, desktopSecretsName), "utf8"))).toEqual(secrets);
      return allowIdentity;
    }
    const accept = vi.spyOn(store, "acceptStaged").mockImplementation(async (...args) => {
      await expect(access(scratch)).rejects.toMatchObject({ code: "ENOENT" });
      return originalAccept(...args);
    });
    const request = { consent: true, backupDirectory: good, migrationsDir, confirmRecoveredCopy, replay: store,
      candidate: { metadata: envelope, signature, stagedFile: staged, trust: { publicKey: keys.publicKey,
        channel: "beta" as const, target: "linux-deb-x64" as const, currentVersion: await readFile(installed, "utf8"),
        now: () => clock.getTime() } } };
    expect(await prepareDesktopUpdate({ ...request, consent: false,
      get backupDirectory(): string { throw new Error("Must not inspect inputs without consent"); },
    })).toEqual({ status: "consent-required", installAuthorized: false });
    expect(recoveryCalls).toBe(0);
    // A missing recovery source is a tripwire: the metadata-specific result is returned
    // without attempting import, without confirming a recovered copy and without saving state.
    for (const candidate of [
      { ...request.candidate, signature: Buffer.alloc(64) },
      { ...request.candidate, trust: { ...request.candidate.trust, now: () => Date.parse("2030-01-05") } },
    ]) {
      expect(await prepareDesktopUpdate({ ...request, backupDirectory: at("not-read"), candidate }))
        .toEqual({ status: "metadata-not-accepted", installAuthorized: false });
      expect(accepted()).toBeNull();
      expect(recoveryCalls).toBe(0);
    }
    for (const backupDirectory of [at("missing-backup"), damaged]) {
      expect(await prepareDesktopUpdate({ ...request, backupDirectory })).toEqual({ status: "recovery-not-confirmed", installAuthorized: false });
      expect(accepted()).toBeNull();
    }
    expect(recoveryCalls).toBe(0);
    allowIdentity = false;
    expect(await prepareDesktopUpdate(request)).toEqual({ status: "recovery-not-confirmed", installAuthorized: false });
    await expect(access(scratch)).rejects.toMatchObject({ code: "ENOENT" });
    expect(accept).not.toHaveBeenCalled();
    expect(accepted()).toBeNull();

    allowIdentity = true;
    await writeFile(staged, Buffer.alloc(bytes.length)); // same size, wrong digest
    expect(await prepareDesktopUpdate(request)).toEqual({ status: "candidate-not-accepted", installAuthorized: false });
    expect(accepted()).toBeNull();
    await writeFile(staged, bytes);
    expect(await prepareDesktopUpdate(request)).toEqual({ status: "prepared", sequence: 2, installAuthorized: false });
    expect(accepted()).toEqual({ sequence: 2, digest: sha(envelope) });
    const stale = Buffer.from(envelope.toString().replace('"sequence":2', '"sequence":1'));
    const countBeforeStale = recoveryCalls;
    expect(await prepareDesktopUpdate({ ...request, candidate: { ...request.candidate,
      metadata: stale, signature: sign(null, stale, keys.privateKey) } }))
      .toEqual({ status: "metadata-not-accepted", installAuthorized: false });
    expect(recoveryCalls).toBe(countBeforeStale);
    expect(accepted()).toEqual({ sequence: 2, digest: sha(envelope) });
    expect(await prepareDesktopUpdate(request)).toEqual({ status: "already-prepared", sequence: 2, installAuthorized: false });
    await writeFile(staged, Buffer.alloc(bytes.length));
    expect(await prepareDesktopUpdate(request)).toEqual({ status: "candidate-not-accepted", installAuthorized: false });
    expect(accepted()).toEqual({ sequence: 2, digest: sha(envelope) });
    expect(await readFile(installed, "utf8")).toBe("0.1.0");
    expect(sha(await readFile(path.join(good, "workspace.sqlite")))).toBe(backupHash);
  } finally { state.close(); await rm(root, { recursive: true, force: true }); }
});
