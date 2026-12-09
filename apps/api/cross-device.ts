import { Hono } from "hono";
import { z } from "zod";
import {
  ackAlertsInput,
  deviceAckLimit,
  filterDeviceAlerts,
  pairDeviceInput,
  pairedDeviceLimit,
  type DeviceAlert,
  type DeviceScope,
} from "../../packages/core/cross-device";
import { defaultPreferences } from "../../packages/core/index";
import { hash } from "./security";

export type CrossDeviceEnv = {
  Bindings: {
    DB: D1Database;
    PRIVATE_SYNC_ENABLED?: string;
  };
  Variables: { user: string };
};

const uuidInput = z.string().uuid();
const sinceInput = z.iso.datetime({ offset: true }).transform((value) => new Date(value).toISOString());
const changePageSize = 200;
const changePageInput = z.string().regex(/^(0|[1-9]\d{0,15})$/)
  .transform(Number).pipe(z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER));
const snapshotPageSize = 100;
const snapshotInput = z.object({
  kind: z.enum(["courses", "items"]),
  after: z.string().min(1).max(256).optional(),
});

type SyncChange = {
  id: string;
  item_id: string | null;
  title: string;
  kind: string;
  created_at: string;
  seq?: number;
};

const dayMs = 86_400_000;

type PairedDeviceRow = {
  id: string;
  user_id: string;
  device_name: string;
  scope: DeviceScope;
  created_at: string;
  expires_at: string;
  last_seen_at: string | null;
  revoked_at: string | null;
};

function randomDeviceToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return "uld_" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function presentDevice(row: PairedDeviceRow, nowIso = new Date().toISOString()) {
  return {
    id: row.id,
    device_name: row.device_name,
    scope: row.scope,
    created_at: row.created_at,
    expires_at: row.expires_at,
    last_seen_at: row.last_seen_at,
    revoked_at: row.revoked_at,
    active: row.revoked_at === null && row.expires_at > nowIso,
  };
}

/**
 * Session-authenticated device management routes mounted under `/api/devices`
 * (blocked for MCP Bearer tokens via apps/api/index.ts).
 */
export const deviceManagement = new Hono<CrossDeviceEnv>();

deviceManagement.get("/profile", (c) => {
  const enabled = c.env.PRIVATE_SYNC_ENABLED === "1";
  return c.json({
    enabled,
    authoritative: "local_desktop",
    default_exposure: "loopback_only",
    notice: enabled
      ? "Private cross-device sync is enabled behind your configured private HTTPS proxy. Local desktop remains authoritative."
      : "Private cross-device sync is off by default. No ports are exposed publicly.",
  });
});

deviceManagement.get("/", async (c) => {
  const user = c.get("user");
  const { results } = await c.env.DB.prepare(
    `SELECT id,user_id,device_name,scope,created_at,expires_at,last_seen_at,revoked_at
     FROM paired_devices WHERE user_id=?
     ORDER BY created_at DESC, id DESC LIMIT 50`,
  ).bind(user).all<PairedDeviceRow>();
  const nowIso = new Date().toISOString();
  return c.json({ devices: results.map((r) => presentDevice(r, nowIso)) });
});

deviceManagement.post("/pair", async (c) => {
  if (c.env.PRIVATE_SYNC_ENABLED !== "1") {
    return c.json({ error: "Private cross-device sync is disabled." }, 503);
  }
  const input = pairDeviceInput.parse(await c.req.json());
  const user = c.get("user");
  const db = c.env.DB;
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const expiresIso = new Date(nowMs + input.ttl_days * dayMs).toISOString();
  const token = randomDeviceToken();
  const tokenHash = await hash(token);
  const id = crypto.randomUUID();

  const row = await db.prepare(
    `INSERT INTO paired_devices(id,user_id,device_name,token_hash,scope,created_at,expires_at,last_seen_at,revoked_at)
     SELECT ?1,?2,?3,?4,?5,?6,?7,NULL,NULL
     WHERE (
       SELECT COUNT(*) FROM paired_devices
       WHERE user_id=?2 AND revoked_at IS NULL AND expires_at>?6
     ) < ?8
     RETURNING id,user_id,device_name,scope,created_at,expires_at,last_seen_at,revoked_at`,
  ).bind(id, user, input.device_name, tokenHash, input.scope, nowIso, expiresIso, pairedDeviceLimit)
    .first<PairedDeviceRow>();

  if (!row) {
    return c.json({ error: "Active paired device limit reached. Revoke an unused device first." }, 409);
  }
  c.header("Cache-Control", "no-store");
  c.header("X-Content-Type-Options", "nosniff");
  return c.json({
    device: presentDevice(row, nowIso),
    token,
    shown_once: true,
  }, 201);
});

deviceManagement.post("/:id/revoke", async (c) => {
  const id = uuidInput.parse(c.req.param("id"));
  const user = c.get("user");
  const nowIso = new Date().toISOString();
  const updated = await c.env.DB.prepare(
    `UPDATE paired_devices SET revoked_at=COALESCE(revoked_at, ?1)
     WHERE id=?2 AND user_id=?3
     RETURNING id,user_id,device_name,scope,created_at,expires_at,last_seen_at,revoked_at`,
  ).bind(nowIso, id, user).first<PairedDeviceRow>();
  if (!updated) return c.json({ error: "Paired device not found." }, 404);
  return c.json({ device: presentDevice(updated, nowIso) });
});

deviceManagement.post("/revoke-all", async (c) => {
  const user = c.get("user");
  const nowIso = new Date().toISOString();
  const res = await c.env.DB.prepare(
    "UPDATE paired_devices SET revoked_at=?1 WHERE user_id=?2 AND revoked_at IS NULL",
  ).bind(nowIso, user).run();
  return c.json({ ok: true, revoked_count: res.meta.changes ?? 0 });
});

/**
 * Paired-device bearer-authenticated read-only sync & alert acknowledgement routes,
 * mounted at `/api/device-sync` (strictly gated behind `PRIVATE_SYNC_ENABLED === "1"`).
 */
export const deviceSyncRoutes = new Hono<{
  Bindings: { DB: D1Database; PRIVATE_SYNC_ENABLED?: string };
}>();

async function authenticateDevice(db: D1Database, authHeader: string | undefined, nowIso: string) {
  if (!authHeader?.startsWith("Bearer ")) return null;
  const rawToken = authHeader.slice(7).trim();
  if (!rawToken.startsWith("uld_") || rawToken.length < 32) return null;
  const tokenHash = await hash(rawToken);
  return db.prepare(
    `SELECT id,user_id,device_name,scope,created_at,expires_at,last_seen_at,revoked_at
     FROM paired_devices
     WHERE token_hash=?1 AND revoked_at IS NULL AND expires_at>?2`,
  ).bind(tokenHash, nowIso).first<PairedDeviceRow>();
}

deviceSyncRoutes.get("/", async (c) => {
  if (c.env.PRIVATE_SYNC_ENABLED !== "1") {
    return c.json({ error: "Private cross-device sync is disabled." }, 503);
  }
  const nowIso = new Date().toISOString();
  const sinceParam = c.req.query("since");
  const afterParam = c.req.query("after");
  const after = afterParam === undefined ? undefined : changePageInput.safeParse(afterParam);
  if ((after && !after.success) || (sinceParam !== undefined && after !== undefined)) {
    return c.json({ error: "Use one valid device change cursor." }, 400);
  }
  const afterSeq = after?.data;
  const sinceIso = sinceParam ? sinceInput.parse(sinceParam) : null;

  const device = await authenticateDevice(c.env.DB, c.req.header("Authorization"), nowIso);
  if (!device) return c.json({ error: "Invalid, expired, or revoked device token." }, 401);

  await c.env.DB.prepare("UPDATE paired_devices SET last_seen_at=?1 WHERE id=?2")
    .bind(nowIso, device.id).run();

  const db = c.env.DB;
  const user = device.user_id;
  const [coursesRes, itemsRes, changesRes, prefsRow, acksRes] = await Promise.all([
    db.prepare("SELECT id,name,code,color FROM courses WHERE user_id=? ORDER BY name,id")
      .bind(user).all<{ id: string; name: string; code: string; color: string }>(),
    db.prepare(
      `SELECT id,course_id,title,kind,starts_at,ends_at,all_day,status,verification
       FROM items WHERE user_id=? ORDER BY starts_at,id LIMIT 500`,
    ).bind(user).all<{
      id: string; course_id: string | null; title: string; kind: string;
      starts_at: string; ends_at: string | null; all_day: number; status: string; verification: string;
    }>(),
    afterSeq !== undefined
      ? db.prepare(
        `SELECT change.id,change.item_id,change.title,change.kind,change.created_at,ordered.seq
         FROM device_change_order ordered JOIN changes change
           ON change.id=ordered.change_id AND change.user_id=ordered.user_id
         WHERE ordered.user_id=?1 AND ordered.seq>?2
         ORDER BY ordered.seq LIMIT ?3`,
      ).bind(user, afterSeq, changePageSize + 1).all<SyncChange>()
      : sinceIso
      ? db.prepare(
        `SELECT id,item_id,title,kind,created_at FROM changes
         WHERE user_id=?1 AND created_at>?2 ORDER BY created_at,id LIMIT 200`,
      ).bind(user, sinceIso).all<SyncChange>()
      : db.prepare(
        `SELECT id,item_id,title,kind,created_at FROM changes
         WHERE user_id=?1 ORDER BY created_at DESC,id DESC LIMIT 50`,
      ).bind(user).all<SyncChange>(),
    db.prepare(
      "SELECT quiet_start,quiet_end FROM preferences WHERE user_id=?",
    ).bind(user).first<{ quiet_start: number; quiet_end: number }>(),
    db.prepare("SELECT dedupe_key FROM device_sync_acks WHERE device_id=?")
      .bind(device.id).all<{ dedupe_key: string }>(),
  ]);

  const page = afterSeq === undefined ? changesRes.results : changesRes.results.slice(0, changePageSize);
  const changes = page.map(({ seq: _seq, ...row }) => row);
  const changePage = afterSeq === undefined ? null : {
    after: String(page.at(-1)?.seq ?? afterSeq),
    has_more: changesRes.results.length > changePageSize,
  };

  const formatHour = (h: number) => `${String(h).padStart(2, "0")}:00`;
  const quietStartHour = prefsRow?.quiet_start ?? defaultPreferences.quiet_start;
  const quietEndHour = prefsRow?.quiet_end ?? defaultPreferences.quiet_end;

  const ackedSet = new Set(acksRes.results.map((r) => r.dedupe_key));
  const nowMs = Date.parse(nowIso);
  const horizonMs = nowMs + 7 * dayMs;
  const candidateAlerts: DeviceAlert[] = device.scope === "sync_readonly_alerts"
    ? itemsRes.results
      .filter((item) => {
        if (item.status !== "open" || item.all_day === 1) return false;
        const startMs = Date.parse(item.starts_at);
        return Number.isFinite(startMs) && startMs >= nowMs && startMs <= horizonMs;
      })
      .map((item) => ({
        dedupe_key: `due:${item.id}:${item.starts_at}`,
        item_id: item.id,
        title: item.title,
        kind: item.kind,
        starts_at: item.starts_at,
      }))
    : [];

  const alertResult = filterDeviceAlerts({
    alerts: candidateAlerts,
    ackedKeys: ackedSet,
    quietStart: formatHour(quietStartHour),
    quietEnd: formatHour(quietEndHour),
    nowIso,
  });

  c.header("Cache-Control", "no-store");
  c.header("X-Content-Type-Options", "nosniff");
  return c.json({
    authoritative: "local_desktop",
    cursor: nowIso,
    since: sinceIso,
    device: { id: device.id, device_name: device.device_name, scope: device.scope },
    courses: coursesRes.results,
    items: itemsRes.results,
    changes,
    ...(changePage ? { change_page: changePage } : {}),
    alerts: alertResult,
  });
});

// Keep the preview independent of the legacy combined response (all courses, items and alerts).
deviceSyncRoutes.get("/changes", async (c) => {
  if (c.env.PRIVATE_SYNC_ENABLED !== "1")
    return c.json({ error: "Private cross-device sync is disabled." }, 503);
  const db = c.env.DB;
  const device = await authenticateDevice(db, c.req.header("Authorization"), new Date().toISOString());
  if (!device) return c.json({ error: "Invalid, expired, or revoked device token." }, 401);
  const query = new URL(c.req.url).searchParams;
  const after = changePageInput.safeParse(query.get("after"));
  if (query.size !== 1 || !after.success)
    return c.json({ error: "Use one valid device change cursor." }, 400);

  const { results } = await db.prepare(
    `SELECT ordered.seq, change.id, change.title, change.kind, change.created_at
     FROM device_change_order ordered JOIN changes change
       ON change.id=ordered.change_id AND change.user_id=ordered.user_id
     WHERE ordered.user_id=?1 AND ordered.seq>?2
     ORDER BY ordered.seq LIMIT ?3`,
  ).bind(device.user_id, after.data, snapshotPageSize + 1).all<{
    seq: number; id: string; title: string; kind: string; created_at: string;
  }>();
  const records = results.slice(0, snapshotPageSize);
  c.header("Cache-Control", "no-store");
  c.header("X-Content-Type-Options", "nosniff");
  return c.json({ kind: "changes", records, after: String(records.at(-1)?.seq ?? after.data),
    has_more: results.length > snapshotPageSize });
});

deviceSyncRoutes.get("/snapshot", async (c) => {
  if (c.env.PRIVATE_SYNC_ENABLED !== "1") {
    return c.json({ error: "Private cross-device sync is disabled." }, 503);
  }
  const nowIso = new Date().toISOString();
  const db = c.env.DB;
  const device = await authenticateDevice(db, c.req.header("Authorization"), nowIso);
  if (!device) return c.json({ error: "Invalid, expired, or revoked device token." }, 401);

  const input = snapshotInput.safeParse({ kind: c.req.query("kind"), after: c.req.query("after") });
  if (!input.success) return c.json({ error: "Use a valid snapshot kind and cursor." }, 400);
  const { kind, after } = input.data;
  // Use immutable IDs rather than fields that can move during pagination, such as a due date.
  const result = await (kind === "courses"
    ? db.prepare(`SELECT id,name,code,color FROM courses WHERE user_id=?1 AND id>?2 ORDER BY id LIMIT ?3`)
    : db.prepare(`SELECT id,course_id,title,kind,starts_at,ends_at,all_day,status,verification
                   FROM items WHERE user_id=?1 AND id>?2 ORDER BY id LIMIT ?3`)
  ).bind(device.user_id, after ?? "", snapshotPageSize + 1).all<{ id: string }>();
  const records = result.results.slice(0, snapshotPageSize);
  const nextAfter = result.results.length > snapshotPageSize ? records.at(-1)?.id ?? null : null;
  c.header("Cache-Control", "no-store");
  c.header("X-Content-Type-Options", "nosniff");
  return c.json({ kind, records, next_after: nextAfter });
});

deviceSyncRoutes.post("/ack", async (c) => {
  if (c.env.PRIVATE_SYNC_ENABLED !== "1") {
    return c.json({ error: "Private cross-device sync is disabled." }, 503);
  }
  const nowIso = new Date().toISOString();
  const device = await authenticateDevice(c.env.DB, c.req.header("Authorization"), nowIso);
  if (!device) return c.json({ error: "Invalid, expired, or revoked device token." }, 401);
  if (device.scope !== "sync_readonly_alerts") {
    return c.json({ error: "This paired device token is read-only." }, 403);
  }
  const input = ackAlertsInput.parse(await c.req.json());

  const uniqueKeys = [...new Set(input.dedupe_keys)];
  const statements = uniqueKeys.map((key) =>
    c.env.DB.prepare(
      `INSERT INTO device_sync_acks(device_id,user_id,dedupe_key,acked_at)
       VALUES (?1,?2,?3,?4)
       ON CONFLICT(device_id,dedupe_key) DO UPDATE SET acked_at=excluded.acked_at`,
    ).bind(device.id, device.user_id, key, nowIso),
  );
  // Keep ack table bounded per device.
  statements.push(
    c.env.DB.prepare(
      `DELETE FROM device_sync_acks
       WHERE device_id=?1 AND dedupe_key NOT IN (
         SELECT dedupe_key FROM device_sync_acks
         WHERE device_id=?1 ORDER BY acked_at DESC, dedupe_key DESC LIMIT ?2
       )`,
    ).bind(device.id, deviceAckLimit),
  );
  await c.env.DB.batch(statements);
  c.header("Cache-Control", "no-store");
  return c.json({ ok: true, acked: uniqueKeys.length });
});
