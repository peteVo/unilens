import path from "node:path";
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { app } from "../apps/api/index";
import { openD1Database } from "../apps/desktop/d1-adapter.mjs";
import { isPastDue } from "../packages/core";

it("keeps DATE boundaries and identities across a timezone change and repeated manual file import", async () => {
  const home = process.env.TZ;
  const db = openD1Database(":memory:",{migrationsDir:path.resolve("migrations")});
  const origin = "https://calendar-fixture.invalid", env = {DB:db as unknown as D1Database,APP_ORIGIN:origin,
    SESSION_SECRET:randomBytes(32).toString("hex"),FEED_SECRET:randomBytes(32).toString("hex"),
    ASSETS:{fetch:()=>{throw Error("unused");}} as unknown as Fetcher};
  const calendar = ["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//UniLens//Synthetic dates//EN",
    "BEGIN:VEVENT","UID:spring","SUMMARY:Spring assignment","DTSTART;VALUE=DATE:20260329","DTEND;VALUE=DATE:20260330","END:VEVENT",
    "BEGIN:VEVENT","UID:autumn","SUMMARY:Autumn assignment","DTSTART;VALUE=DATE:20261025","END:VEVENT", // implicit exclusive end is the next date
    "BEGIN:VEVENT","UID:timed","SUMMARY:Timed assignment","DTSTART:20260329T003000Z","DTEND:20260329T013000Z","END:VEVENT",
    "END:VCALENDAR",""].join("\r\n");
  try {
    process.env.TZ = "Europe/Berlin";
    const register = await app.request(origin+"/api/auth/register",{method:"POST",headers:{Origin:origin,"Content-Type":"application/json"},
      body:JSON.stringify({email:"dates@example.test",password:"synthetic-password"})},env);
    expect(register.ok).toBe(true);
    const cookie = register.headers.get("Set-Cookie")!.split(";")[0];
    const upload = () => app.request(origin+"/api/import",{method:"POST",headers:{Origin:origin,"Content-Type":"application/json",Cookie:cookie},
      body:JSON.stringify({name:"Synthetic date boundaries",text:calendar})},env);
    const rows = async () => (await db.prepare("SELECT id,external_id,starts_at,ends_at,all_day FROM items ORDER BY external_id").all()).results;
    expect((await upload()).status).toBe(200);
    const first = await rows();
    expect(first).toEqual([
      {id:expect.any(String),external_id:"autumn",starts_at:"2026-10-25T00:00:00.000Z",ends_at:"2026-10-26T00:00:00.000Z",all_day:1},
      {id:expect.any(String),external_id:"spring",starts_at:"2026-03-29T00:00:00.000Z",ends_at:"2026-03-30T00:00:00.000Z",all_day:1},
      {id:expect.any(String),external_id:"timed",starts_at:"2026-03-29T00:30:00.000Z",ends_at:"2026-03-29T01:30:00.000Z",all_day:0},
    ]);
    // Date-only deadlines are live all day in Berlin, not overdue at the UTC storage sentinel.
    for (const [index,before,after] of [[0,"2026-10-25T22:59:59Z","2026-10-25T23:00:00Z"],[1,"2026-03-29T21:59:59Z","2026-03-29T22:00:00Z"]] as const) {
      const item = {all_day:Boolean(first[index].all_day),starts_at:String(first[index].starts_at)};
      expect(isPastDue(item,new Date(before))).toBe(false); expect(isPastDue(item,new Date(after))).toBe(true);
    }
    process.env.TZ = "America/Los_Angeles";
    expect((await upload()).status).toBe(200);
    expect(await rows()).toEqual(first);
    expect(await db.prepare("SELECT COUNT(*) AS n FROM changes").first("n")).toBe(3);
    expect(await db.prepare("SELECT COUNT(*) AS n FROM sources").first("n")).toBe(1);
  } finally { if (home===undefined) delete process.env.TZ; else process.env.TZ=home; db.close(); }
});
