import path from "node:path";
import { randomBytes } from "node:crypto";
import { expect,test,vi } from "vitest";
import { app } from "../apps/api/index";
import { openD1Database } from "../apps/desktop/d1-adapter.mjs";

const calendar=(rows:[string,string,string][])=>["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Fixture//EN",
  ...rows.flatMap(([uid,date,title])=>["BEGIN:VEVENT","UID:"+uid,"DTSTART;VALUE=DATE:"+date,"SUMMARY:"+title,"END:VEVENT"]),
  "END:VCALENDAR",""].join("\r\n");
function gate(){let open!:()=>void;const wait=new Promise<void>(done=>open=done);return {open,wait};}

test("two manual confirmations for distinct file sources cannot commit the same new event UID twice",async()=>{
  const db=openD1Database(":memory:",{migrationsDir:path.resolve("migrations")});
  const origin="http://127.0.0.1:39131",env={DB:db as unknown as D1Database,APP_ORIGIN:origin,
    SESSION_SECRET:randomBytes(32).toString("hex"),FEED_SECRET:randomBytes(32).toString("hex"),ASSETS:{fetch:()=>{throw Error("unused");}} as unknown as Fetcher};
  const post=(endpoint:string,body:unknown,cookie="")=>app.request(origin+"/api"+endpoint,{method:"POST",headers:{Origin:origin,Cookie:cookie,"Content-Type":"application/json"},body:JSON.stringify(body)},env);
  const firstBatch=gate(), releaseFirst=gate();
  try{
    const account=await post("/auth/register",{email:"calendar@example.test",password:"synthetic-calendar-only"});
    const cookie=account.headers.get("set-cookie")!.split(";")[0];
    const seed=async(label:string,uid:string)=>{
      const res=await post("/import",{name:label,text:calendar([[uid,"20300401","Preserved "+uid]])},cookie);
      expect(res.status).toBe(200);
      return String(await db.prepare("SELECT id FROM sources WHERE name=?").bind(label).first("id"));
    };
    const a=await seed("Source A","a"),b=await seed("Source B","b");
    const A={source_id:a,name:"Source A",text:calendar([["a","20300410","A edit must roll back"],["only-a","20300405","A insert must roll back"],["shared","20300403","A's event"]])};
    const B={source_id:b,name:"Source B",text:calendar([["b","20300402","Edited B"],["shared","20300409","B's event"],["extra","20300410","Only in B"]])};
    const before=await db.prepare("SELECT total_changes() AS n").first("n");
    for(const input of [A,B])expect((await post("/import/preview",input,cookie)).status).toBe(200);
    expect(await db.prepare("SELECT total_changes() AS n").first("n")).toBe(before);
    // Stop A after classification, just before its transactional SQLite batch. B then
    // performs its full ordinary confirmation and owns the overlapping UID when A resumes.
    const actual=db.batch.bind(db);
    const blocked=vi.spyOn(db,"batch").mockImplementationOnce(async stmts=>{firstBatch.open();await releaseFirst.wait;return actual(stmts);});
    const paused=post("/import",A,cookie);
    await firstBatch.wait;
    const winner=await post("/import",B,cookie);expect(winner.status).toBe(200);
    releaseFirst.open();const loser=await paused;blocked.mockRestore();
    const items=(await db.prepare("SELECT external_id,source_id,title FROM items ORDER BY external_id").all()).results;
    expect(items).toEqual([{external_id:"a",source_id:a,title:"Preserved a"},{external_id:"b",source_id:b,title:"Edited B"},
      {external_id:"extra",source_id:b,title:"Only in B"},{external_id:"shared",source_id:b,title:"B's event"}]);
    expect(loser.status).toBe(400); // same status and localized explanation as a pre-existing explicit-source overlap
    expect(await loser.json()).toEqual({error:"These events already belong to another calendar. Connect the feed by replacing its existing file source; no events were imported."});
    expect(await db.prepare("SELECT count(*) AS n FROM changes").first("n")).toBe(5);
    // Don't reinterpret a different backend failure as a concurrent calendar collision.
    vi.spyOn(db,"batch").mockRejectedValueOnce(new Error("Synthetic storage failure"));
    const unrelated=await post("/import",{source_id:a,name:"Source A",text:calendar([["only-a","20300405","A insert"]])},cookie);
    expect(await unrelated.json()).toEqual({error:"Synthetic storage failure"});
    expect((await db.prepare("SELECT external_id,source_id,title FROM items ORDER BY external_id").all()).results).toEqual(items);
    expect(await db.prepare("SELECT count(*) AS n FROM changes").first("n")).toBe(5);
  }finally{releaseFirst.open();db.close();}
});
