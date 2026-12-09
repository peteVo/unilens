import { randomBytes } from "node:crypto";
import path from "node:path";
import { expect, it } from "vitest";
import { app } from "../apps/api/index";
import { openD1Database } from "../apps/desktop/d1-adapter.mjs";

it("archives or reopens only an exact owned, current selection, without any partial mutation or linked record changes", async () => {
  const db = openD1Database(":memory:",{migrationsDir:path.resolve("migrations")});
  const origin = "http://127.0.0.1:39124";
  const env = { DB:db as unknown as D1Database, APP_ORIGIN:origin,
    SESSION_SECRET:randomBytes(32).toString("hex"), FEED_SECRET:randomBytes(32).toString("hex"),
    ASSETS:{fetch(){throw Error("No external services");}} as unknown as Fetcher };
  const recipient = (resource:string, body:unknown, cookie="", originHeader=origin) =>
    app.request(origin + resource,{method:"POST",headers:{Origin:originHeader,Cookie:cookie,"Content-Type":"application/json"},
      body:JSON.stringify(body)},env);
  const route = "/api/courses/archive-batch";
  const author = "owner@example.test", other = "other@example.test";
  async function account(email:string) {
    const res = await recipient("/api/auth/register",{email,password:"only-synthetic-password"});
    expect(res.status).toBe(200);
    return { cookie:res.headers.get("set-cookie")!.split(";")[0],
      user:(await db.prepare("SELECT id FROM users WHERE email=?").bind(email).first<{id:string}>())!.id };
  }
  const picked = (id:string, expectedArchivedAt:string|null=null)=>({id, expectedArchivedAt});
  try {
    const {cookie,user} = await account(author), peer = await account(other);
    const insert = db.prepare("INSERT INTO courses(id,user_id,name,code,color) VALUES (?,?,'Methods','SAME','sage')");
    await db.batch([insert.bind("first",user),insert.bind("second",user),insert.bind("untouched",user),insert.bind("foreign",peer.user)]);
    await db.prepare("INSERT INTO items(id,user_id,course_id,title,kind,starts_at,status,verification) VALUES ('synthetic-item',?,'first','Date retained','assignment','2099-01-01T12:00:00.000Z','done','confirmed')").bind(user).run();
    const markers = async () => (await db.prepare("SELECT id,archived_at FROM courses ORDER BY id").all()).results;
    const originalTask = (await db.prepare("SELECT * FROM items").all()).results;
    const initial = await markers();
    const pair = {archived:true,selection:[picked("first"),picked("second")]};
    expect((await recipient(route,pair)).status).toBe(401);
    expect((await recipient(route,pair,cookie,"http://example.test")).status).toBe(403);
    expect((await recipient(route,{archived:true,selection:[picked("first"),picked("first")]},cookie)).status).toBe(400);
    for (const inaccessible of ["foreign","missing"]) {
      expect((await recipient(route,{archived:true,selection:[picked("first"),picked(inaccessible)]},cookie)).status).toBe(409);
      expect(await markers()).toEqual(initial);
    }
    const success = await recipient(route,pair,cookie);
    expect(success.status).toBe(200);
    const {courses} = await success.json() as {courses:{id:string;archived_at:string}[]};
    expect(courses.map(c=>c.id).sort()).toEqual(["first","second"]);
    const stamp = courses[0].archived_at;
    expect(new Date(stamp).toISOString()).toBe(stamp);
    expect(courses.every(c=>c.archived_at===stamp)).toBe(true);

    const afterArchive = await markers();
    expect((await recipient(route,pair,cookie)).status).toBe(409); // stale preview
    expect((await recipient(route,{archived:false,selection:[picked("first",stamp),picked("second","2000-01-01T00:00:00.000Z")]},cookie)).status).toBe(409);
    expect(await markers()).toEqual(afterArchive);
    const restore = await recipient(route,{archived:false,selection:[picked("first",stamp)]},cookie);
    expect(restore.status).toBe(200);
    expect(await restore.json()).toEqual({courses:[{id:"first",archived_at:null}]});
    expect(await markers()).toEqual(initial.map(row=>row.id==="second"?{...row,archived_at:stamp}:row));
    expect((await db.prepare("SELECT * FROM items").all()).results).toEqual(originalTask);
  } finally { db.close(); }
});
