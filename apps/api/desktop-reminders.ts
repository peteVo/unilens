import { Hono } from "hono";
import { z } from "zod";

type Env = { Bindings: { DB: D1Database; DESKTOP_REMINDER_RECEIPTS?: boolean }; Variables: { user: string } };
const digest = z.string().regex(/^[0-9a-f]{64}$/);
const email = z.email().max(254); // guard against a renderer whose session changed mid-check, never an owner selector
const input = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("start"), email }),
  z.strictObject({ op: z.literal("claim"), email, keys: z.array(digest).min(1).max(2) }),
  z.strictObject({ op: z.literal("release"), email, claim: z.uuid() }),
]);
const capacity = 4096;
const retention = 8 * 86_400_000; // both upcoming and changed deadlines are eligible for at most seven days
export const desktopReminders = new Hono<Env>();

desktopReminders.post("/", async c => {
  // Mounted after the session and origin guards. Only the local packaged server sets this binding.
  if (c.env.DESKTOP_REMINDER_RECEIPTS !== true) return c.notFound();
  const parsed = input.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "Invalid reminder request." }, 400);
  const v = parsed.data, db = c.env.DB, owner = c.get("user"), now = Date.now();
  // An exact outstanding claim may need cleanup after the renderer learned of opt-out.
  // This is not permission to start or claim while disabled. Never select by email alone.
  const allowed = await db.prepare(
    "SELECT p.desktop_reminder_since AS since FROM preferences p JOIN users u ON u.id=p.user_id WHERE u.id=? AND u.email=? AND (p.reminders=1 OR ?='release')"
  ).bind(owner, v.email, v.op).first<{ since: number | null }>();
  if (!allowed) return c.json({ error: "Reminders unavailable." }, 409);

  if (v.op === "start") {
    if (allowed.since !== null) return c.json({ since: allowed.since });
    const row = await db.prepare("UPDATE preferences SET desktop_reminder_since=COALESCE(desktop_reminder_since,?) WHERE user_id=? AND reminders=1 RETURNING desktop_reminder_since AS since")
      .bind(now, owner).first<{ since: number }>();
    return row ? c.json({ since: row.since }) : c.json({ error: "Reminders unavailable." }, 409);
  }
  if (v.op === "release") {
    // Only undo this exact unannounced claim, not older receipts for the same item.
    await db.prepare("DELETE FROM desktop_reminder_receipts WHERE user_id=? AND claim=?").bind(owner, v.claim).run();
    return c.json({ released: true });
  }
  const [first, related] = [...new Set(v.keys)], claim = crypto.randomUUID();
  // Reserve before notifying: two renderer origins can't both win. A crash between
  // commit and delivery can lose one alert; never retry a possibly delivered one.
  const statements = [
    db.prepare("DELETE FROM desktop_reminder_receipts WHERE user_id=? AND expires_ms<=?").bind(owner, now),
    db.prepare(`INSERT OR IGNORE INTO desktop_reminder_receipts(user_id,digest,claim,expires_ms)
      SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM preferences WHERE user_id=? AND reminders=1)
      AND (SELECT count(*) FROM desktop_reminder_receipts WHERE user_id=?)<=?`)
      .bind(owner, first, claim, now + retention, owner, owner, capacity - (related ? 2 : 1)),
  ];
  if (related) statements.push(db.prepare(`INSERT OR IGNORE INTO desktop_reminder_receipts(user_id,digest,claim,expires_ms)
    SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM desktop_reminder_receipts WHERE user_id=? AND digest=? AND claim=?)`)
    .bind(owner, related, claim, now + retention, owner, first, claim));
  statements.push(db.prepare("SELECT claim FROM desktop_reminder_receipts WHERE user_id=? AND digest=?").bind(owner, first));
  const result = await db.batch<{ claim: string }>(statements);
  const recorded = result.at(-1)?.results[0];
  if (!recorded) return c.json({ error: "Reminders unavailable." }, 409); // full or just disabled: never evict a live receipt
  return c.json({ claim: recorded.claim === claim ? claim : null });
});
