import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { hash } from "../apps/api/security";
import { openD1Database } from "../apps/desktop/d1-adapter.mjs";
import { readPrivateWorkspace } from "../apps/desktop/private-read-adapter";

const a = "uld_" + "1".repeat(64), b = "uld_" + "2".repeat(64);
const dead = "uld_" + "3".repeat(64), stale = "uld_" + "4".repeat(64);
const route = "/api/device-sync/", snapshot = route + "snapshot?kind=courses", updates = route + "changes?after=0";
const date = "2030-01-01T00:00:00.000Z";
afterEach(() => vi.restoreAllMocks());

async function fixture() {
  const db = openD1Database(":memory:", { migrationsDir: path.resolve("migrations") });
  try {
    for (const owner of ["a", "b"]) {
      await db.batch([
        db.prepare("INSERT INTO users(id,email,password_hash,salt,created_at) VALUES (?,?,'hash','salt',?)")
          .bind(owner, owner + "@example.test", date),
        db.prepare("INSERT INTO courses(id,user_id,name,code,color) VALUES (?,?,?,'CS','private-color')")
          .bind("c-" + owner, owner, "Course " + owner),
        db.prepare(`INSERT INTO items(id,user_id,course_id,title,kind,starts_at,status,verification,description)
          VALUES (?,?,?,?,'exam',?,'open','confirmed','private detail')`).bind("i-" + owner, owner, "c-" + owner, "Item " + owner, date),
        db.prepare("INSERT INTO changes(id,user_id,item_id,title,kind,created_at) VALUES (?,?,?,?,'added',?)")
          .bind("d-" + owner, owner, "i-" + owner, "Change " + owner, date),
      ]);
    }
    for (const [id, owner, token, expired, revoked] of [
      ["dev-a", "a", a, false, false], ["dev-b", "b", b, false, false],
      ["revoked", "a", dead, false, true], ["expired", "a", stale, true, false],
    ] as const) {
      await db.prepare(`INSERT INTO paired_devices(id,user_id,device_name,token_hash,scope,created_at,expires_at,revoked_at)
        VALUES (?,?,'Synthetic phone',?,'read_only','2000-01-01',?,?)`)
        .bind(id, owner, await hash(token), expired ? "2001-01-01" : "2099-01-01", revoked ? "2000-01-02" : null).run();
    }
    return db;
  } catch (e) { db.close(); throw e; }
}
const auth = (token: string) => ({ authorization: "Bearer " + token });
function call(db: ReturnType<typeof openD1Database>, target: string, token = a, enabled: boolean | undefined = true,
  method = "GET", headers: HeadersInit = auth(token)) {
  return readPrivateWorkspace({ target, method, headers: new Headers(headers) },
    { db: db as unknown as D1Database, enabled });
}

it("reads only each device owner's projected rows using the real routes without a network fetch", async () => {
  const db = await fixture();
  const network = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("network not allowed"));
  try {
    for (const [owner, token] of [["a", a], ["b", b]]) {
      const expected = [
        [snapshot, { kind: "courses", next_after: null, records: [{ id: "c-" + owner, name: "Course " + owner, code: "CS" }] }],
        [route + "snapshot?kind=items", { kind: "items", next_after: null,
          records: [{ id: "i-" + owner, title: "Item " + owner, starts_at: date, all_day: 0 }] }],
        [updates, { kind: "changes", after: "1", has_more: false, records: [
          { seq: 1, id: "d-" + owner, title: "Change " + owner, kind: "added", created_at: date },
        ] }],
      ] as const;
      for (const [target, content] of expected) {
        const response = await call(db, target, token);
        expect(response.status).toBe(200);
        expect(response.headers.get("cache-control")).toBe("no-store");
        expect(response.headers.get("referrer-policy")).toBe("no-referrer");
        expect(response.headers.get("set-cookie")).toBeNull();
        expect(response.headers.get("access-control-allow-origin")).toBeNull();
        expect(await response.json()).toEqual(content);
      }
    }
    expect(await (await call(db, route + "changes?after=1")).json()).toEqual({ kind: "changes", records: [], after: "1", has_more: false });
    expect(await (await call(db, snapshot + "&after=c-a")).json()).toEqual({ kind: "courses", records: [], next_after: null });
    expect(network).not.toHaveBeenCalled();
  } finally { db.close(); }
});

it("uses the same cache-safe denial for disabled, unauthorized, malformed, or unsupported reads", async () => {
  const db = await fixture();
  try {
    const input = { method: "GET", target: snapshot, headers: new Headers(auth(a)) };
    const denied = [
      readPrivateWorkspace(input, { db: db as unknown as D1Database }), call(db, snapshot, a, false),
      call(db, updates, dead), call(db, updates, stale), call(db, snapshot, "uld_" + "0".repeat(64)),
      call(db, snapshot, a, true, "GET", { cookie: "session=fixture" }),
      call(db, snapshot, a, true, "GET", { ...auth(a), cookie: "session=fixture" }),
      call(db, "/api/devices"), call(db, "/api/device-sync?after=0"), call(db, route + "ack", a, true, "POST"),
      call(db, updates + "&after=2"), call(db, snapshot + "&extra=1"),
    ];
    for (const response of await Promise.all(denied)) {
      expect(response.status).toBe(403);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(await response.json()).toEqual({ error: "Device read unavailable." });
    }
    await db.prepare("UPDATE paired_devices SET revoked_at=? WHERE id='dev-a'").bind(date).run();
    expect((await call(db, snapshot)).status).toBe(403);
    expect((await call(db, snapshot, b)).status).toBe(200);
    expect(await db.prepare("SELECT COUNT(*) AS n FROM device_sync_acks").first("n")).toBe(0);
  } finally { db.close(); }
});

it("fails closed on oversized or invalid results and does not print backend failures", async () => {
  const db = await fixture();
  try {
    await db.prepare("UPDATE courses SET color=? WHERE id='c-a'").bind("s".repeat(512 * 1024)).run();
    expect((await call(db, snapshot)).status).toBe(403);
    await db.prepare("UPDATE courses SET color='sage', name=? WHERE id='c-a'").bind("s".repeat(251)).run();
    expect((await call(db, snapshot)).status).toBe(403);
  } finally { db.close(); }
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const failed = await call(db, snapshot);
  expect(failed.status).toBe(403);
  expect(await failed.json()).toEqual({ error: "Device read unavailable." });
  expect(log).not.toHaveBeenCalled();
});
