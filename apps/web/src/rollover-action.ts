import { z } from "zod";

export type BatchResult = "archived" | "stale" | "unknown";
export type ArchiveSelection = (ids:readonly string[]) => Promise<BatchResult>;

// This action is called only after a separate confirmation. Never retry a write.
export async function archiveConfirmedSelection(ids:readonly string[], apply:(marks:Map<string,string>)=>void):Promise<BatchResult> {
  const selected = new Set(ids);
  if (selected.size !== ids.length || !ids.length || ids.length > 20 || ids.some(id=>!id.length || id.length>100)) return "stale";
  try {
    const response = await fetch("/api/courses/archive-batch",{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({archived:true,selection:ids.map(id=>({id,expectedArchivedAt:null}))}),
      mode:"same-origin", credentials:"same-origin", redirect:"error", signal:AbortSignal.timeout(15_000)});
    if (response.status === 409) return "stale";
    if (!response.ok) return "unknown";
    const {courses} = z.object({courses:z.array(z.object({id:z.string(),archived_at:z.iso.datetime()})).min(1).max(20)}).parse(await response.json());
    const marks = new Map(courses.map(c=>[c.id,c.archived_at]));
    if (courses.length !== ids.length || marks.size !== selected.size || ids.some(id=>!marks.has(id))) return "unknown";
    apply(marks); return "archived";
  } catch { return "unknown"; } // Losing a response isn't proof that nothing changed.
}
