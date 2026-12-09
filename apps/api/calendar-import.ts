// Read-only planning shared with mutation. Plans are observations, not authorization;
// an import resolves its source and rereads matching records under its own lock.
import { z } from "zod";
import { parseCalendar, type ImportedEvent } from "../../packages/core/index";
import { hash } from "./security";

export const manualImportInput = z.object({
  text:z.string().max(2_000_000), name:z.string().trim().min(1).max(100), source_id:z.string().optional(),
});
export const overlapMessage = "These events overlap existing calendars. Update the existing file source or check its connected feed; no new import was created.";
export class CalendarOverlap extends Error {
  constructor(){super("These events already belong to another calendar. Connect the feed by replacing its existing file source; no events were imported.");}
}

type Selection = {state:"selected"; id:string; parsed?:ImportedEvent[]} |
  {state:"missing"} | {state:"overlap"} | {state:"invalid"; message:string};
export async function selectManualSource(db:D1Database,user:string,{source_id,text,name}:z.infer<typeof manualImportInput>):Promise<Selection>{
  if(source_id){
    const row=await db.prepare("SELECT id FROM sources WHERE id=? AND user_id=? AND kind='file'").bind(source_id,user).first();
    // Preserve existing import semantics: an explicit source parses only after its lock.
    return row ? {state:"selected",id:source_id} : {state:"missing"};
  }
  let parsed:ImportedEvent[];
  try{parsed=parseCalendar(text);}catch(err){return {state:"invalid",message:err instanceof Error ? err.message : "Import failed"};}
  const uids=parsed.map(e=>e.external_id).sort();
  const {results:matches}=await db.prepare(
    `SELECT s.id,s.kind,COUNT(*) AS matched FROM sources s JOIN items i ON i.source_id=s.id AND i.user_id=s.user_id
      WHERE s.user_id=? AND i.external_id IN (SELECT value FROM json_each(?)) GROUP BY s.id LIMIT 2`,
  ).bind(user,JSON.stringify(uids)).all<{id:string;kind:string;matched:number}>();
  if(matches.length>1 || matches.some(s=>s.kind!=="file" || s.matched!==parsed.length))return {state:"overlap"};
  return {state:"selected",id:matches[0]?.id || "ics-"+await hash(JSON.stringify([user,uids.length ? uids : name])),parsed};
}

export const sourceLeaseCutoff=()=>new Date(Date.now()-120_000).toISOString();
type Prior = {id:string; external_id:string; content_hash:string|null; starts_at:string; all_day:number};
export async function calendarUidsBelongElsewhere(db:D1Database,user:string,source:string,uids:string){
  return Boolean(await db.prepare("SELECT id FROM items WHERE user_id=? AND source_id IS NOT NULL AND source_id!=? AND external_id IN (SELECT value FROM json_each(?)) LIMIT 1")
    .bind(user,source,uids).first());
}

export async function classifyCalendar(db:D1Database,user:string,source:string,events:ImportedEvent[]){
  // parseCalendar bounds the list to 500 distinct UIDs. Never scan/return the full source.
  const uids=JSON.stringify(events.map(e=>e.external_id));
  if(await calendarUidsBelongElsewhere(db,user,source,uids))throw new CalendarOverlap();
  const {results}=await db.prepare(
    "SELECT id,external_id,content_hash,starts_at,all_day FROM items WHERE user_id=? AND source_id=? AND external_id IN (SELECT value FROM json_each(?))",
  ).bind(user,source,uids).all<Prior>();
  const existing=new Map(results.map(i=>[i.external_id,i]));
  const rows=[];
  for(const event of events){
    const old=existing.get(event.external_id),digest=await hash(JSON.stringify(event));
    rows.push({event,old,digest,action:!old?"added" as const:old.content_hash===digest?"unchanged" as const:"updated" as const});
  }
  return rows;
}
