import path from "node:path";
import { randomBytes } from "node:crypto";
import { expect, test } from "vitest";
import { app } from "../apps/api/index";
import { openD1Database } from "../apps/desktop/d1-adapter.mjs";

test("desktop claims require a current enabled account; atomic pairs do not race and bounded retention never evicts live receipts", async () => {
  const db = openD1Database(":memory:", { migrationsDir: path.resolve("migrations") });
  const origin = "http://127.0.0.1:39101";
  const env = {
    DB: db as unknown as D1Database, APP_ORIGIN: origin, DESKTOP_REMINDER_RECEIPTS: true,
    SESSION_SECRET: randomBytes(32).toString("hex"), FEED_SECRET: randomBytes(32).toString("hex"),
    ASSETS: { fetch: () => { throw Error("not used"); } } as unknown as Fetcher,
  };
  const keys = ["e".repeat(64), "f".repeat(64)];
  try {
    async function register(email: string) {
      const r = await app.request(origin+"/api/auth/register", {method:"POST", headers:{ Origin:origin, "Content-Type":"application/json" },
        body: JSON.stringify({email,password:"synthetic-password"}) },env);
      expect(r.ok).toBe(true);
      const id = await db.prepare("SELECT id FROM users WHERE email=?").bind(email).first("id") as string;
      await db.prepare("INSERT INTO preferences(user_id,reminders) VALUES (?,1)").bind(id).run();
      return { id, email, cookie:r.headers.get("set-cookie")!.split(";")[0] };
    }
    const a = await register("first@example.test"), b = await register("second@example.test");
    const post = (who: typeof a, op: Record<string,unknown>, opts: { header?: Record<string,string>; desktop?:boolean } = {}) =>
      app.request(origin+"/api/desktop/reminders", { method:"POST", headers:{ Origin:origin, Cookie:who.cookie, "Content-Type":"application/json", ...opts.header },
        body:JSON.stringify({ email:who.email, ...op }) },{...env, DESKTOP_REMINDER_RECEIPTS:opts.desktop ?? true});
    const count = (id: string) => db.prepare("SELECT count(*) AS n FROM desktop_reminder_receipts WHERE user_id=?").bind(id).first("n");
    const claim = {op:"claim",keys};
    expect((await post(a,claim,{desktop:false,header:{"x-unilens-desktop":"true"}})).status).toBe(404);
    expect((await post(a,claim,{header:{Origin:""}})).status).toBe(403);
    expect((await post(a,claim,{header:{Cookie:""}})).status).toBe(401);
    expect((await post(a,claim,{header:{Authorization:"Bearer synthetic"}})).status).toBe(403);
    expect((await post(a,{...claim, email:b.email})).status).toBe(409);
    expect((await post(a,{op:"claim",keys:["not-a-digest"]})).status).toBe(400);
    expect((await post(a,{op:"claim",keys:[...keys,keys[0]]})).status).toBe(400);
    expect(await count(a.id)).toBe(0);
    const start = async () => (await post(a,{op:"start"})).json() as Promise<{since:number}>;
    const activated = await start();
    expect(activated.since).toBeGreaterThan(0);
    expect(await start()).toEqual(activated);
    const attempts = await Promise.all([post(a,claim),post(a,claim)]);
    const winners = await Promise.all(attempts.map(r => r.json() as Promise<{claim:string|null}>));
    expect(winners.filter(w => w.claim === null)).toHaveLength(1);
    const token = winners.find(w => w.claim !== null)!.claim;
    expect(token).toEqual(expect.any(String));
    expect(await count(a.id)).toBe(2);
    expect(await (await post(a,{op:"claim",keys:[keys[1]]})).json()).toEqual({claim:null});
    expect(await (await post(b,claim)).json()).toEqual({claim:expect.any(String)});
    await post(b,{op:"release",claim:token});
    expect(await count(a.id)).toBe(2);
    expect(await count(b.id)).toBe(2);
    await post(a,{op:"release",claim:token}); // known failed delivery; other account untouched
    expect(await count(a.id)).toBe(0);
    expect(await count(b.id)).toBe(2);
    // Two distinct outstanding receipts. Only the exact known-unsent one can be released;
    // a different account, email mismatch or unrelated token cannot remove either.
    const pendingToken = (await (await post(a,claim)).json() as {claim:string}).claim;
    const retainedKey = "a".repeat(64);
    const retained = {op:"claim",keys:[retainedKey]};
    expect(await (await post(a,retained)).json()).toEqual({claim:expect.any(String)});
    expect(await count(a.id)).toBe(3);
    await db.prepare("UPDATE preferences SET reminders=0 WHERE user_id=?").bind(a.id).run();
    expect((await post(a,claim)).status).toBe(409);
    expect((await post(a,{op:"start"})).status).toBe(409);
    expect((await post(a,{op:"release",email:b.email,claim:pendingToken})).status).toBe(409);
    expect((await post(b,{op:"release",claim:pendingToken})).status).toBe(200);
    expect((await post(a,{op:"release",claim:crypto.randomUUID()})).status).toBe(200);
    expect(await count(a.id)).toBe(3);
    expect((await post(a,{op:"release",claim:pendingToken})).status).toBe(200);
    expect(await count(a.id)).toBe(1);
    expect(await count(b.id)).toBe(2);
    expect(await db.prepare("SELECT desktop_reminder_since FROM preferences WHERE user_id=?").bind(a.id).first("desktop_reminder_since")).toBeNull();
    await db.prepare("UPDATE preferences SET reminders=1 WHERE user_id=?").bind(a.id).run();
    expect(await (await post(a,retained)).json()).toEqual({claim:null});
    const before = Date.now();
    expect(await (await post(a,claim)).json()).toEqual({claim:expect.any(String)});
    const expiry = await db.prepare("SELECT min(expires_ms) AS t FROM desktop_reminder_receipts WHERE user_id=? AND digest IN (?,?)").bind(a.id,...keys).first("t") as number;
    expect(expiry).toBeGreaterThanOrEqual(before + 8*86400000);
    await db.prepare("UPDATE desktop_reminder_receipts SET expires_ms=0 WHERE user_id=?").bind(a.id).run();
    await db.prepare(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<4096)
      INSERT INTO desktop_reminder_receipts SELECT ?, printf('%064x',i), 'synthetic', ? FROM n`).bind(a.id,expiry).run();
    expect((await post(a,claim)).status).toBe(409); // expired pair pruned; no capacity ahead of live (unrelated) records
    expect(await count(a.id)).toBe(4096);
    expect(await count(b.id)).toBe(2);
    await db.prepare("UPDATE desktop_reminder_receipts SET expires_ms=0 WHERE user_id=? AND digest IN (SELECT digest FROM desktop_reminder_receipts WHERE user_id=? LIMIT 2)").bind(a.id,a.id).run();
    expect(await (await post(a,claim)).json()).toEqual({claim:expect.any(String)});
    expect(await count(a.id)).toBe(4096);
  } finally { db.close(); }
});
