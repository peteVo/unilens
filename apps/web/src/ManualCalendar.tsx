import { useEffect, useRef, useState } from "react";
import type { Source } from "../../../packages/core/index";
import { useText } from "./text";

type Payload = {name:string; source_id?:string; text:string};
type Review = {file:File; payload:Payload; added:number; updated:number; unchanged:number};
const overlap = "These events overlap existing calendars. Update the existing file source or check its connected feed; no new import was created.";
const uncertain = "Import could not be confirmed. Reload the workspace and check Sources before trying again.";
const count = (v:unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 500;

// React's autoFocus focuses at mount, before the parent opens its native dialog.
function calendarInitialField(field:HTMLInputElement|null){if(field) field.autofocus=true;}

export function ManualCalendar({sources, importLabel, onSaving, onSaved}:{
  sources:Source[]; importLabel:string; onSaving:(value:boolean)=>void; onSaved:()=>void;
}) {
  const tx=useText(), form=useRef<HTMLFormElement>(null), feedback=useRef<HTMLDivElement>(null);
  const active=useRef<AbortController|null>(null), saving=useRef(false);
  const [phase,setPhase]=useState<"idle"|"preview"|"apply">("idle"), [review,setReview]=useState<Review|null>(null);
  const [reviewMode,setReviewMode]=useState(false), [error,setError]=useState(""), [unknown,setUnknown]=useState(false);
  useEffect(()=>()=>{active.current?.abort();active.current=null;},[]);
  function changed(){
    if(saving.current || unknown)return;
    active.current?.abort();active.current=null;
    setPhase("idle");setReview(null);setError("");
  }
  function focusResult(){
    requestAnimationFrame(()=>{if(feedback.current && (document.activeElement===document.body || (document.activeElement instanceof HTMLButtonElement && form.current?.contains(document.activeElement)))) feedback.current.focus();});
  }
  async function run(mode:"preview"|"apply"){
    if(!form.current || active.current || unknown || !form.current.reportValidity())return;
    const fields=new FormData(form.current), file=(form.current.elements.namedItem("file") as HTMLInputElement).files?.[0];
    if(!file)return;
    const name=String(fields.get("name")), source_id=String(fields.get("source_id")||"")||undefined;
    if(!name.trim()){setError("Enter a source name.");focusResult();return;}
    if(file.size>2_000_000){setError("Choose a file under 2 MB.");focusResult();return;}
    const prior=review;
    if(mode==="apply" && reviewMode && (!prior || prior.file!==file || prior.payload.name!==name || prior.payload.source_id!==source_id)){
      changed();return;
    }
    const op=new AbortController();active.current=op;setPhase(mode);setError("");
    if(mode==="preview"){setReviewMode(true);setReview(null);}
    else{saving.current=true;onSaving(true);}
    let sent=false;
    try{
      const payload=mode==="apply" && prior ? prior.payload : {name,source_id,text:await file.text()};
      if(active.current!==op)return;
      sent=true;
      const res=await fetch(mode==="preview"?"/api/import/preview":"/api/import",{
        method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",redirect:"error",cache:"no-store",
        body:JSON.stringify(payload),signal:AbortSignal.any([op.signal,AbortSignal.timeout(20_000)]),
      });
      const raw:unknown=await res.json().catch(()=>null);
      const v=raw && typeof raw==="object" && !Array.isArray(raw)?raw as Record<string,unknown>:{};
      if(active.current!==op)return;
      if(mode==="preview"){
        if(res.ok && v?.state==="ready" && count(v.added) && count(v.updated) && count(v.unchanged) && v.added+v.updated+v.unchanged<=500){
          setReview({file,payload,added:v.added,updated:v.updated,unchanged:v.unchanged});
        }else if(res.status===409 && v?.state==="conflict" && v.reason==="overlap")setError(overlap);
        else if(res.status===409 && v?.state==="conflict" && v.reason==="busy")setError("A check for this source is already running.");
        else if(res.status===404 && v?.state==="unavailable")setError("Import source not found");
        else if(res.status===400 && v?.state==="invalid")setError("Check the source name and choose a supported .ics file. Nothing was imported.");
        else setError("Preview unavailable. Nothing was imported.");
      }else if(res.ok && count(v?.imported) && count(v.changed) && v.changed<=v.imported){
        onSaved();return;
      }else if([400,404,409,413].includes(res.status) && typeof v?.error==="string"){
        setReview(null);setError(v.error);
      }else{
        setReview(null);setUnknown(true);setError(uncertain);
      }
    }catch{
      if(active.current!==op)return;
      setReview(null);
      if(mode==="apply" && sent){setUnknown(true);setError(uncertain);}
      else setError("Preview or file read unavailable. Nothing was imported.");
    }finally{
      if(active.current===op){
        active.current=null;setPhase("idle");
        if(mode==="apply"){saving.current=false;onSaving(false);}
        focusResult();
      }
    }
  }
  return <form ref={form} onChange={changed} onSubmit={e=>{e.preventDefault();void run("preview");}}>
    <p className="muted">{tx("Export an .ics calendar from Moodle or RWTHonline. Recurring calendars currently require an export of individual events.")}</p>
    <label>{tx("Source name")}<input ref={calendarInitialField} name="name" required maxLength={100} defaultValue={tx("University calendar")} disabled={phase==="apply" || unknown}/></label>
    <label>{tx("Calendar to update")}<select name="source_id" disabled={phase==="apply" || unknown}>
      <option value="">{tx("Detect automatically")}</option>
      {sources.filter(s=>s.kind==="file").map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
    </select></label>
    <label>{tx("Calendar file")}<input name="file" type="file" accept=".ics,text/calendar" required disabled={phase==="apply" || unknown}/></label>
    <p className="muted small">{tx("Repeat uploads are matched by their event IDs, even if the source name changes. For partially overlapping exports, choose the existing source above. File imports do not check automatically.")}</p>
    <div ref={feedback} tabIndex={-1}>
      {error && <p className="alert error" role="alert">{tx(error)}</p>}
      {phase!=="idle" && <p role="status">{phase==="preview"?tx("Previewing calendar…"):tx("Importing…")}</p>}
      {review && phase==="idle" && <p role="status">{tx("New: {0}. Updated: {1}. Unchanged: {2}.",review.added,review.updated,review.unchanged)}{" "}
        {tx("Nothing has been imported. The calendar is checked again when you confirm.")}</p>}
    </div>
    <div className="modal-actions">
      <button type="submit" className={review?"secondary":"primary"} aria-disabled={phase!=="idle" || unknown}>{tx("Preview changes")}</button>
      <button type="button" className={review?"primary":"secondary"} disabled={phase!=="idle" || unknown || (reviewMode && !review)}
        onClick={()=>void run("apply")}>{reviewMode?tx("Confirm import"):importLabel}</button>
    </div>
  </form>;
}
