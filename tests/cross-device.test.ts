import path from "node:path";
import { SignJWT } from "jose";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  filterDeviceAlerts,
  isWithinQuietHours,
  validatePrivateNetworkProfile,
} from "../packages/core/cross-device";
import { app } from "../apps/api/index";
import { hash } from "../apps/api/security";
import { openD1Database } from "../apps/desktop/d1-adapter.mjs";

const migrationsDir = path.resolve("migrations");
const sessionSecret = "m24-cross-device-session-secret-0123456789abcdef";
const feedSecret = "m24-cross-device-feed-secret-0123456789abcdef";
const userA = "11111111-1111-4111-8111-111111111111";

function openTestDb() {
  return openD1Database(":memory:", { migrationsDir }) as unknown as D1Database & { close(): void };
}

async function createSessionCookie(db: D1Database, userId: string, email: string) {
  await db.prepare("INSERT INTO users(id,email,password_hash,salt,created_at) VALUES (?,?,'h','s','2026-10-01T00:00:00Z')")
    .bind(userId, email).run();
  await db.prepare("INSERT INTO preferences(user_id,language,theme,reminders,quiet_start,quiet_end) VALUES (?,'en','system',1,22,7)")
    .bind(userId).run();
  const jwt = await new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setExpirationTime("2h")
    .sign(new TextEncoder().encode(sessionSecret));
  await db.prepare("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES (?,?,'2099-01-01T00:00:00Z')")
    .bind(await hash(jwt), userId).run();
  return `session=${jwt}`;
}

describe("M24 optional private cross-device access", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("validates private-network profiles and quiet-hours notification deduplication", () => {
    const valid = validatePrivateNetworkProfile({
      enabled: true,
      public_origin: "https://thinkpad.tailnet.ts.net/",
      trusted_proxy_hops: 1,
      allowed_cidrs: ["100.64.0.0/10", "127.0.0.1/32"],
      bind_host: "127.0.0.1",
    });
    expect(valid.enabled).toBe(true);
    expect(valid.public_origin).toBe("https://thinkpad.tailnet.ts.net");

    expect(() => validatePrivateNetworkProfile({
      enabled: true,
      public_origin: "https://thinkpad.tailnet.ts.net",
      trusted_proxy_hops: 1,
      allowed_cidrs: ["100.64.0.0/10"],
      bind_host: "0.0.0.0",
    })).toThrow(/0\.0\.0\.0/);

    expect(() => validatePrivateNetworkProfile({
      enabled: true,
      public_origin: "https://thinkpad.tailnet.ts.net",
      trusted_proxy_hops: 1,
      allowed_cidrs: ["100.64.0.0/10"],
      bind_host: "10.999.0.1",
    })).toThrow(/0\.0\.0\.0/);

    expect(() => validatePrivateNetworkProfile({
      enabled: false,
      trusted_proxy_hops: 0,
      allowed_cidrs: ["0.0.0.0/0"],
      bind_host: "127.0.0.1",
    })).toThrow(/non-private CIDR/);

    expect(() => validatePrivateNetworkProfile({
      enabled: true,
      public_origin: "http://192.168.1.50:8788",
      trusted_proxy_hops: 0,
      allowed_cidrs: ["192.168.0.0/16"],
      bind_host: "127.0.0.1",
    })).toThrow(/HTTPS/);

    expect(() => validatePrivateNetworkProfile({
      enabled: true,
      public_origin: "https://example.com",
      trusted_proxy_hops: 1,
      allowed_cidrs: ["0.0.0.0/0"],
      bind_host: "127.0.0.1",
    })).toThrow(/non-private CIDR/);

    // 23:30 Berlin (22:30 UTC in CET winter) is inside 22:00-07:00 quiet hours
    expect(isWithinQuietHours("2026-11-10T22:30:00Z", "22:00", "07:00")).toBe(true);
    // 14:00 Berlin (13:00 UTC in CET winter) is outside 22:00-07:00 quiet hours
    expect(isWithinQuietHours("2026-11-10T13:00:00Z", "22:00", "07:00")).toBe(false);
    // Equal start & end pauses all automatic notifications
    expect(isWithinQuietHours("2026-11-10T13:00:00Z", "08:00", "08:00")).toBe(true);

    const filtered = filterDeviceAlerts({
      alerts: [
        { dedupe_key: "k1", item_id: "i1", title: "Sheet 1", kind: "assignment", starts_at: "2026-11-11T12:00:00Z" },
        { dedupe_key: "k2", item_id: "i2", title: "Sheet 2", kind: "assignment", starts_at: "2026-11-12T12:00:00Z" },
      ],
      ackedKeys: new Set(["k1"]),
      quietStart: "22:00",
      quietEnd: "07:00",
      nowIso: "2026-11-10T13:00:00Z",
    });
    expect(filtered.deduplicated).toBe(1);
    expect(filtered.deliverable).toHaveLength(1);
    expect(filtered.deliverable[0].dedupe_key).toBe("k2");
  });

  it("keeps cross-device sync off by default, supports pairing, reconnect cursor, dedupe acks, quiet hours, per-device revocation and MCP isolation", async () => {
    const db = openTestDb();
    try {
      const cookie = await createSessionCookie(db, userA, "a@example.test");
      await db.batch([
        db.prepare("INSERT INTO courses(id,user_id,name,code,color) VALUES ('c1',?,'Algorithms','ALGO','#3366cc')").bind(userA),
        db.prepare(
          `INSERT INTO items(id,user_id,course_id,title,kind,starts_at,all_day,status,verification)
           VALUES ('item1',?,'c1','Sheet 4 Deadline','assignment','2026-11-12T10:00:00Z',0,'open','confirmed')`,
        ).bind(userA),
        db.prepare(
          `INSERT INTO changes(id,user_id,item_id,title,kind,created_at)
           VALUES ('chg1',?,'item1','Sheet 4 Deadline','created','2026-11-10T12:00:00Z')`,
        ).bind(userA),
      ]);

      const call = (p: string, init: RequestInit = {}, enableSync = false) =>
        app.fetch(
          new Request(`http://localhost${p}`, {
            ...init,
            headers: { Origin: "http://localhost", ...(init.headers ?? {}) },
          }),
          {
            DB: db,
            APP_ORIGIN: "http://localhost",
            SESSION_SECRET: sessionSecret,
            FEED_SECRET: feedSecret,
            ...(enableSync ? { PRIVATE_SYNC_ENABLED: "1" } : {}),
          } as never,
        );

      // Default profile reports disabled & /api/device-sync returns 503
      const prof = (await (await call("/api/devices/profile", { headers: { Cookie: cookie } })).json()) as { enabled: boolean; authoritative: string };
      expect(prof.enabled).toBe(false);
      expect(prof.authoritative).toBe("local_desktop");
      expect((await call("/api/device-sync", { headers: { Authorization: "Bearer uld_fake" } }, false)).status).toBe(503);

      expect((await call("/api/devices/pair", {
        method: "POST",
        headers: { Cookie: cookie, "Content-Type": "application/json" },
        body: JSON.stringify({ device_name: "Synthetic disabled", scope: "read_only", ttl_days: 30 }),
      })).status).toBe(503);

      // Pin server clock to daytime 2026-11-10T13:00:00.000Z (14:00 Berlin) for deterministic sync
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-11-10T13:00:00.000Z"));

      // Pair two devices; raw tokens returned once with no-store
      const pair1Res = await call("/api/devices/pair", {
        method: "POST",
        headers: { Cookie: cookie, "Content-Type": "application/json" },
        body: JSON.stringify({ device_name: "Android Phone", scope: "sync_readonly_alerts", ttl_days: 30 }),
      }, true);
      expect(pair1Res.status).toBe(201);
      expect(pair1Res.headers.get("cache-control")).toBe("no-store");
      const pair1 = (await pair1Res.json()) as { device: { id: string }; token: string };
      expect(pair1.token.startsWith("uld_")).toBe(true);

      const pair2 = (await (await call("/api/devices/pair", {
        method: "POST",
        headers: { Cookie: cookie, "Content-Type": "application/json" },
        body: JSON.stringify({ device_name: "Tablet", scope: "read_only", ttl_days: 1 }),
      }, true)).json()) as { device: { id: string }; token: string };

      // List never exposes tokens
      const listText = await (await call("/api/devices", { headers: { Cookie: cookie } }, true)).text();
      expect(listText).not.toContain(pair1.token);
      expect(listText).not.toContain(pair2.token);

      // Sync Device 1 during daytime (13:00 UTC = 14:00 Berlin): delivers 1 alert
      const sync1 = (await (await call(
        "/api/device-sync",
        { headers: { Authorization: `Bearer ${pair1.token}` } },
        true,
      )).json()) as {
        cursor: string;
        courses: unknown[];
        items: unknown[];
        alerts: { deliverable: { dedupe_key: string }[]; quiet_hours_active: boolean };
      };
      expect(sync1.courses).toHaveLength(1);
      expect(sync1.items).toHaveLength(1);
      expect(sync1.alerts.quiet_hours_active).toBe(false);
      expect(sync1.alerts.deliverable).toHaveLength(1);

      // Non-browser Bearer client (NO Origin header!) can POST /api/device-sync/ack
      const ackRes = await app.fetch(
        new Request("http://localhost/api/device-sync/ack", {
          method: "POST",
          headers: { Authorization: `Bearer ${pair1.token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ dedupe_keys: [sync1.alerts.deliverable[0].dedupe_key] }),
        }),
        {
          DB: db,
          APP_ORIGIN: "http://localhost",
          SESSION_SECRET: sessionSecret,
          FEED_SECRET: feedSecret,
          PRIVATE_SYNC_ENABLED: "1",
        } as never,
      );
      expect(ackRes.status).toBe(200);

      // Read-only device (pair2) is rejected 403 from mutating device_sync_acks
      const roAck = await app.fetch(
        new Request("http://localhost/api/device-sync/ack", {
          method: "POST",
          headers: { Authorization: `Bearer ${pair2.token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ dedupe_keys: ["k"] }),
        }),
        {
          DB: db,
          APP_ORIGIN: "http://localhost",
          SESSION_SECRET: sessionSecret,
          FEED_SECRET: feedSecret,
          PRIVATE_SYNC_ENABLED: "1",
        } as never,
      );
      expect(roAck.status).toBe(403);

      // Add a new item + sub-second change right after cursor to verify normalized ?since= comparison
      await db.batch([
        db.prepare(
          `INSERT INTO items(id,user_id,course_id,title,kind,starts_at,all_day,status,verification)
           VALUES ('item2',?,'c1','Quiz 2','exam','2026-11-13T09:00:00Z',0,'open','confirmed')`,
        ).bind(userA),
        db.prepare(
          `INSERT INTO changes(id,user_id,item_id,title,kind,created_at)
           VALUES ('chg2',?,'item2','Quiz 2','created','2026-11-10T13:00:00.250Z')`,
        ).bind(userA),
      ]);

      // Advance server clock into Berlin quiet hours (22:30 UTC = 23:30 Berlin):
      vi.setSystemTime(new Date("2026-11-10T22:30:00.000Z"));
      const syncQuiet = (await (await call(
        `/api/device-sync?since=${encodeURIComponent("2026-11-10T13:00:00Z")}`,
        { headers: { Authorization: `Bearer ${pair1.token}` } },
        true,
      )).json()) as {
        changes: { id: string }[];
        alerts: { deliverable: unknown[]; deduplicated: number; deferred_quiet_hours: number; quiet_hours_active: boolean };
      };
      expect(syncQuiet.changes.map((c) => c.id)).toEqual(["chg2"]);
      expect(syncQuiet.alerts.quiet_hours_active).toBe(true);
      expect(syncQuiet.alerts.deduplicated).toBe(1);
      expect(syncQuiet.alerts.deferred_quiet_hours).toBe(1);
      expect(syncQuiet.alerts.deliverable).toHaveLength(0);

      // Incremental paging cannot lose ties or return another account's records.
      const userB = "22222222-2222-4222-8222-222222222222";
      await createSessionCookie(db, userB, "b@example.test");
      await db.batch([
        db.prepare(`WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<405)
          INSERT INTO changes(id,user_id,item_id,title,kind,created_at)
          SELECT printf('page-%03d', n),?,NULL,'Synthetic change','created','2026-11-10T13:00:00.250Z'
          FROM seq ORDER BY n DESC`).bind(userA),
        db.prepare(`INSERT INTO changes(id,user_id,item_id,title,kind,created_at)
          VALUES ('foreign-change',?,NULL,'Another account','created','2026-11-10T13:00:00.250Z')`).bind(userB),
      ]);
      const deviceHeaders = { Authorization: `Bearer ${pair1.token}` };
      const getPage = async (after: string) => {
        const response = await call(`/api/device-sync?after=${after}`, { headers: deviceHeaders }, true);
        expect(response.status).toBe(200);
        return (await response.json()) as {
          changes: { id: string; seq?: number }[];
          change_page: { after: string; has_more: boolean };
        };
      };
      expect((await call("/api/device-sync?after=-1", { headers: deviceHeaders }, true)).status).toBe(400);
      expect((await call("/api/device-sync?after=0&since=2026-11-10T13:00:00Z", { headers: deviceHeaders }, true)).status).toBe(400);
      const pagedIds: string[] = [];
      let after = "0";
      for (const [size, hasMore] of [[200, true], [200, true], [7, false]] as const) {
        const page = await getPage(after);
        expect(page.change_page.has_more).toBe(hasMore);
        expect(page.changes).toHaveLength(size);
        expect(page.changes.every((entry) => entry.seq === undefined)).toBe(true);
        pagedIds.push(...page.changes.map((entry) => entry.id));
        after = page.change_page.after;
      }
      expect(new Set(pagedIds).size).toBe(407);
      expect(pagedIds).not.toContain("foreign-change");
      expect(pagedIds.slice(0, 3)).toEqual(["chg1", "chg2", "page-405"]);
      expect(pagedIds.at(-1)).toBe("page-001");
      // A late insert with the same timestamp is still visible even after deleting the prior last row.
      await db.batch([
        db.prepare("DELETE FROM changes WHERE id='page-001'"),
        db.prepare(`INSERT INTO changes(id,user_id,item_id,title,kind,created_at)
          VALUES ('new-tied-change',?,NULL,'Late arrival','created','2026-11-10T13:00:00.250Z')`).bind(userA),
      ]);
      const last = await getPage(after);
      expect(last.changes).toEqual([expect.objectContaining({ id: "new-tied-change" })]);
      expect(Number(last.change_page.after)).toBe(Number(after) + 1);
      expect(last.change_page.has_more).toBe(false);
      expect((await getPage(last.change_page.after)).change_page.after).toBe(last.change_page.after);

      await db.batch([
        db.prepare(`WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<203)
          INSERT INTO courses(id,user_id,name,code,color)
          SELECT printf('snap-course-%03d', n),?,'Same name','','sage' FROM seq`).bind(userA),
        db.prepare(`WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<507)
          INSERT INTO items(id,user_id,course_id,title,kind,starts_at,all_day,status,verification)
          SELECT printf('snap-item-%03d', n),?,'c1','Same title','assignment',
                 '2026-11-12T10:00:00Z',0,'open','confirmed' FROM seq`).bind(userA),
        db.prepare(`INSERT INTO courses(id,user_id,name,code,color) VALUES ('foreign-course',?,'Private name','','sage')`).bind(userB),
        db.prepare(`INSERT INTO items(id,user_id,course_id,title,description,kind,starts_at,all_day,status,verification)
          VALUES ('foreign-item',?,'foreign-course','Private title','Private detail','assignment',
                  '2026-11-12T10:00:00Z',0,'open','confirmed')`).bind(userB),
      ]);
      expect((await call("/api/device-sync/snapshot?kind=items", { headers: deviceHeaders }, false)).status).toBe(503);
      expect((await call("/api/device-sync/snapshot?kind=items", { headers: { Cookie: cookie } }, true)).status).toBe(401);
      expect((await call("/api/device-sync/snapshot?kind=unknown", { headers: deviceHeaders }, true)).status).toBe(400);
      for (const [kind, expected] of [["courses", 204], ["items", 509]] as const) {
        let start = "";
        const ids = new Set<string>();
        for (let count = 0; count <= Math.floor(expected / 100); count++) {
          const response = await call(`/api/device-sync/snapshot?kind=${kind}${start ? "&after=" + encodeURIComponent(start) : ""}`,
            { headers: deviceHeaders }, true);
          expect(response.status).toBe(200);
          expect(response.headers.get("cache-control")).toBe("no-store");
          const page = (await response.json()) as { kind: string; records: { id: string }[]; next_after: string | null };
          expect(page.kind).toBe(kind);
          expect(page.records).toHaveLength(Math.min(100, expected - count * 100));
          for (const record of page.records) {
            expect(record.id.startsWith("foreign-")).toBe(false);
            expect(record).not.toHaveProperty("description");
            expect(ids.has(record.id)).toBe(false);
            ids.add(record.id);
          }
          if (count < Math.floor(expected / 100)) {
            expect(page.next_after).toBe(page.records.at(-1)?.id);
            start = page.next_after!;
          } else {
            expect(page.next_after).toBeNull();
          }
        }
        expect(ids.size).toBe(expected);
      }

      // Per-device revocation invalidates Device 1 while Device 2 keeps working
      expect((await call(`/api/devices/${pair1.device.id}/revoke`, {
        method: "POST",
        headers: { Cookie: cookie },
      }, true)).status).toBe(200);
      expect((await call("/api/device-sync/snapshot?kind=items", { headers: deviceHeaders }, true)).status).toBe(401);
      expect((await call("/api/device-sync", {
        headers: { Authorization: `Bearer ${pair1.token}` },
      }, true)).status).toBe(401);
      expect((await call("/api/device-sync", {
        headers: { Authorization: `Bearer ${pair2.token}` },
      }, true)).status).toBe(200);

      // Expired device token rejected 401 even if client sends an old ?now= parameter
      vi.setSystemTime(new Date("2026-11-12T00:00:00.000Z"));
      expect((await call("/api/device-sync?now=2026-11-10T13:00:00Z", {
        headers: { Authorization: `Bearer ${pair2.token}` },
      }, true)).status).toBe(401);

      // Revoke-all succeeds cleanly
      const revAll = await call("/api/devices/revoke-all", { method: "POST", headers: { Cookie: cookie } }, true);
      expect(revAll.status).toBe(200);

      // Read-only MCP Bearer token cannot access /api/devices
      const mcpTok = "unilens-mcp-readonly-device-check";
      await db.prepare("INSERT INTO api_tokens(token_hash,user_id,expires_at) VALUES (?,?,'2099-01-01')")
        .bind(await hash(mcpTok), userA).run();
      expect((await call("/api/devices", { headers: { Authorization: `Bearer ${mcpTok}` } }, true)).status).toBe(403);
    } finally {
      db.close();
    }
  });
});

it("projects only the authenticated device’s bounded forward change journal", async () => {
  const db = openTestDb();
  try {
    const userB = "22222222-2222-4222-8222-222222222222";
    const cookie = await createSessionCookie(db, userA, "change-a@example.test");
    await createSessionCookie(db, userB, "change-b@example.test");
    const device = "fixture-device", token = "uld_" + "9".repeat(64);
    const created = "2026-11-10T13:00:00.250Z";
    await db.batch([
      db.prepare(`INSERT INTO paired_devices(id,user_id,device_name,token_hash,scope,created_at,expires_at)
        VALUES (?,?,'Read only',?,'read_only',?,'2099-01-01T00:00:00Z')`).bind(device, userA, await hash(token), created),
      db.prepare(`WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<103)
        INSERT INTO changes(id,user_id,title,kind,created_at) SELECT printf('s-%03d', n),?,'Due','added',?
        FROM seq ORDER BY n DESC`).bind(userA, created),
      db.prepare("INSERT INTO changes(id,user_id,title,kind,created_at) VALUES ('foreign',?,'Private','added',?)")
        .bind(userB, created),
      db.prepare("DELETE FROM changes WHERE id='s-102'"),
    ]);
    const auth = { Authorization: "Bearer " + token };
    const get = (query: string, headers: HeadersInit = auth, enabled = true) => app.fetch(
      new Request("http://localhost/api/device-sync/changes" + query, { headers }),
      { DB: db, SESSION_SECRET: sessionSecret, PRIVATE_SYNC_ENABLED: enabled ? "1" : undefined } as never,
    );
    expect((await get("?after=0", auth, false)).status).toBe(503);
    expect((await get("?after=0", { Cookie: cookie })).status).toBe(401);
    expect((await get("?after=0", { Authorization: "Bearer uld_invalid" })).status).toBe(401);
    for (const bad of ["", "?after=01", "?after=9007199254740992", "?after=0&after=1", "?after=0&since=0"])
      expect((await get(bad)).status).toBe(400);
    async function read(after: string) {
      const response = await get("?after=" + after);
      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("no-store");
      return await response.json() as { kind: string; after: string; has_more: boolean;
        records: { seq: number; id: string; created_at: string }[] };
    }
    const first = await read("0");
    expect(Object.keys(first).sort()).toEqual(["after", "has_more", "kind", "records"]);
    expect(first.kind).toBe("changes");
    expect(first.records).toHaveLength(100);
    expect(first.records[0]).toEqual({ seq: 1, id: "s-103", title: "Due", kind: "added", created_at: created });
    expect(first.after).toBe("101");
    expect(first.has_more).toBe(true);
    const second = await read(first.after);
    expect(second.after).toBe("103");
    expect(second.has_more).toBe(false);
    const all = [...first.records, ...second.records];
    expect(all.map(r => r.id)).toEqual(Array.from({ length: 103 }, (_, i) =>
      "s-" + String(103 - i).padStart(3, "0")).filter(id => id !== "s-102"));
    expect(await read(second.after)).toEqual({ kind: "changes", after: "103", records: [], has_more: false });
    await db.prepare("INSERT INTO changes(id,user_id,title,kind,created_at) VALUES ('late',?,'Later arrival','updated',?)")
      .bind(userA, created).run();
    const late = await read(second.after);
    expect(late.after).toBe("104");
    expect(late.records.map(r => r.id)).toEqual(["late"]);
    await db.prepare("UPDATE paired_devices SET revoked_at=? WHERE id=?").bind(created, device).run();
    expect((await get("?after=104")).status).toBe(401);
  } finally { db.close(); }
});
