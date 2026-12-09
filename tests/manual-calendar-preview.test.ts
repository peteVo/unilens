import path from "node:path";
import { randomBytes } from "node:crypto";
import { expect, test } from "vitest";
import { app } from "../apps/api/index";
import { openD1Database } from "../apps/desktop/d1-adapter.mjs";

type Event=[uid:string, start:string, title:string];
const date:Event=["fixture-date",";VALUE=DATE:20300901","Private assignment due"];
const timed:Event=["fixture-time",":20300831T233000Z","Private lecture"];
function file(events:Event[]){
  return ["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Test//EN",...events.flatMap(([uid,start,title])=>
    ["BEGIN:VEVENT","UID:"+uid,"DTSTART"+start,"SUMMARY:"+title,"END:VEVENT"]),"END:VCALENDAR",""].join("\r\n");
}
const origin="http://fixture.invalid";
test("manual preview returns only bounded UID/hash counts or conflicts, with zero native SQLite writes",async()=>{
  const db=openD1Database(":memory:",{migrationsDir:path.resolve("migrations")});
  const env={DB:db as unknown as D1Database,APP_ORIGIN:origin,SESSION_SECRET:randomBytes(32).toString("hex"),FEED_SECRET:randomBytes(32).toString("hex"),
    ASSETS:{fetch:()=>{throw Error("No external service");}} as unknown as Fetcher};
  const post=(endpoint:string,body:unknown,cookie="",site=origin,token="")=>app.request(origin+"/api"+endpoint,{method:"POST",
    headers:{Origin:site,Cookie:cookie,"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{})},body:JSON.stringify(body)},env);
  const account=async(email:string)=>{
    const r=await post("/auth/register",{email,password:"only-synthetic-password"});expect(r.ok).toBe(true);return r.headers.get("set-cookie")!.split(";")[0];
  };
  const changes=()=>db.prepare("SELECT total_changes() AS n").first("n");
  const name="Private source title", body=(events:Event[],source_id?:string)=>({name,text:file(events),...(source_id?{source_id}:{})});
  const check=async(input:unknown,cookie:string,status:number,expected:object)=>{
    const before=await changes(),r=await post("/import/preview",input,cookie);
    expect(r.status).toBe(status);expect(r.headers.get("Cache-Control")).toBe("no-store");expect(await r.json()).toEqual(expected);
    expect(await changes()).toEqual(before);
  };
  const ready=(added:number,updated:number,unchanged:number)=>({state:"ready",added,updated,unchanged});
  const overlap={state:"conflict",reason:"overlap"};
  try{
    const a=await account("preview@example.test"),b=await account("other@example.test");
    const fresh=body([date,timed]);const before=await changes();
    expect((await post("/import/preview",fresh)).status).toBe(401);
    expect((await post("/import/preview",fresh,a,"https://other.example")).status).toBe(403);
    expect(await changes()).toBe(before);
    const token=await (await post("/mcp-token",{},a)).json() as {token:string};
    expect((await post("/import/preview",fresh,"",origin,token.token)).status).toBe(403);
    await check(fresh,a,200,ready(2,0,0));await check(fresh,a,200,ready(2,0,0));
    await check(body([]),a,200,ready(0,0,0));
    expect(await db.prepare("SELECT count(*) AS n FROM sources").first("n")).toBe(0);
    const saved=await post("/import",fresh,a);expect(await saved.json()).toEqual({imported:2,changed:2});
    const source=String(await db.prepare("SELECT id FROM sources").first("id"));
    await check({...fresh,name:"Unrelated display name"},a,200,ready(0,0,2));
    const moved:Event=[date[0],";VALUE=DATE:20300902",date[2]];
    const newEvent:Event=["new",":20300904T110000Z","Private lab"];
    const different=body([moved,timed,newEvent]);
    await check(different,a,409,overlap); // same label is not proof of source, and partial UID overlap does not auto-merge
    await check({...different,source_id:source},a,200,ready(1,1,1));
    await check(fresh,b,200,ready(2,0,0)); // foreign UID matches disclose neither existence nor counts
    await check(body([date],source),b,404,{state:"unavailable"});
    await check({name,text:"private unsupported content"},a,400,{state:"invalid"});
    await check({name,text:42,extra:"private"},a,400,{state:"invalid"});
    await check(body([date,date],source),a,400,{state:"invalid"});
    const excessive=Array.from({length:501},(_,i):Event=>["uid-"+i,date[1],"Private oversized fixture"]);
    await check(body(excessive),a,400,{state:"invalid"});
    await db.prepare("UPDATE sources SET status='syncing',last_attempt=? WHERE id=?").bind(new Date().toISOString(),source).run();
    await check(body([date],source),a,409,{state:"conflict",reason:"busy"});
    await db.prepare("UPDATE sources SET status='connected' WHERE id=?").bind(source).run();
    const exact=await post("/import",{...different,source_id:source},a);expect(await exact.json()).toEqual({imported:3,changed:2});
    await check({...different,source_id:source},a,200,ready(0,0,3));
    const separate:Event=["different",":20300920T130000Z","Private seminar"];
    await check(body([separate],source),a,200,ready(1,0,0));
    expect((await post("/import",body([separate]),a)).ok).toBe(true);
    // No preview is a durable permission: the UID now belongs to a different source.
    const stale=await post("/import",body([separate],source),a);expect(stale.status).toBe(400);
    expect(await db.prepare("SELECT COUNT(*) AS n FROM items WHERE external_id=?").bind(separate[0]).first("n")).toBe(1);
    await check(body([separate,date]),a,409,overlap); // more than one possible source
    await check(body([separate],source),a,409,overlap); // explicitly chosen source cannot claim another calendar's UID
    await db.prepare("UPDATE sources SET kind='feed' WHERE id=?").bind(source).run();
    await check(different,a,409,overlap);
    await check(body([date],source),a,404,{state:"unavailable"});
  }finally{db.close();}
});
