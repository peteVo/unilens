import { randomBytes } from "node:crypto";
import path from "node:path";
import { expect, it } from "vitest";
import { app } from "../apps/api/index";
import { openD1Database } from "../apps/desktop/d1-adapter.mjs";
import type { Snapshot } from "../packages/core";
import { searchWorkspace } from "../packages/core/search";

it("the existing read-only bearer snapshot stays complete for its owner, and either search scope cannot return another account's rows", async () => {
  const local = "http://127.0.0.1:39106", db = openD1Database(":memory:",{migrationsDir:path.resolve("migrations")});
  const env = {DB:db as unknown as D1Database, APP_ORIGIN:local, SESSION_SECRET:randomBytes(32).toString("hex"), FEED_SECRET:randomBytes(32).toString("hex"),
    ASSETS:{fetch:()=>{throw Error("No network");}} as unknown as Fetcher};
  try {
    const users = [];
    for (const id of ["first","second"]) {
      const post = (route:string, body:unknown, cookie="") => app.request(local+"/api/"+route,{
        method:"POST",headers:{Origin:local,Cookie:cookie,"Content-Type":"application/json"},body:JSON.stringify(body),
      },env);
      const registration = await post("auth/register",{email:id+"@example.test",password:"synthetic-search-password"});
      expect(registration.ok).toBe(true);
      const cookie = registration.headers.get("set-cookie")!.split(";")[0];
      const ids: string[] = [];
      for (const role of ["active","archive"]) {
        const response = await post("courses",{name:"Shared term title",code:id},cookie);
        expect(response.ok).toBe(true); const { id: course } = await response.json() as {id:string}; ids.push(course);
        if (role==="archive") expect((await post("courses/"+course+"/archive",{archived:true},cookie)).ok).toBe(true);
      }
      const issued = await post("mcp-token",{},cookie); expect(issued.ok).toBe(true);
      const {token}=await issued.json() as {token:string}; users.push({cookie,token,ids});
    }
    for (const {cookie,token,ids} of users) {
      for (const headers of [new Headers({Cookie:cookie}),new Headers({Authorization:"Bearer "+token})]) {
        const res = await app.request(local+"/api/data",{headers},env);
        expect(res.ok).toBe(true);
        const snapshot = await res.json() as Snapshot;
        const select = (scope?: "active"|"archived") => searchWorkspace(snapshot,"shared term",scope).map(r=>r.record.id);
        expect(select().sort()).toEqual([...ids].sort()); // unchanged call made by search_academic_data
        expect(select("active")).toEqual([ids[0]]); expect(select("archived")).toEqual([ids[1]]);
      }
    }
  } finally { db.close(); }
});
