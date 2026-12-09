import { useLayoutEffect, useRef, useState } from "react";
import type { Course, Item } from "../../../packages/core";
import { previewSemesterRollover } from "../../../packages/core/semester-rollover";
import { useText } from "./text";

import type { ArchiveSelection, BatchResult } from "./rollover-action";
type Props = {courses:Course[]; items:Item[]; onArchive:ArchiveSelection; onDone:(n:number)=>void};
export function RolloverPreview(props:Props) {
  const tx = useText();
  const [open, setOpen] = useState(false);
  return <>
    <button className="secondary" aria-haspopup="dialog" onClick={() => setOpen(true)}>{tx("Preview semester rollover")}</button>
    {open && <PreviewDialog {...props} onClose={() => setOpen(false)} />}
  </>;
}

function PreviewDialog({ courses, items, onArchive, onDone, onClose }:Props & {onClose:()=>void}) {
  const tx = useText();
  const dialog = useRef<HTMLDialogElement>(null);
  const [ids, setIds] = useState<string[]>([]);
  useLayoutEffect(() => { dialog.current?.showModal(); }, []);
  const [review,setReview] = useState<{id:string; label:string}[]|null>(null);
  const [problem,setProblem] = useState<Exclude<BatchResult,"archived">|null>(null);
  const [pending,setPending] = useState(false);
  const running = useRef(false), cancel = useRef<HTMLButtonElement>(null), reviewButton = useRef<HTMLButtonElement>(null);
  const focusReview = useRef(false);
  useLayoutEffect(()=>{
    if (review) cancel.current?.focus();
    else if (focusReview.current) {focusReview.current=false; reviewButton.current?.focus();}
  },[review]);
  const active = courses.filter(c => c.archived_at == null);
  const plan = previewSemesterRollover({ courses, items }, ids);
  const label = (c: Pick<Course, "name" | "code">) => c.code ? c.name + " (" + c.code + ")" : c.name;
  const seen = new Set<string>(), duplicate = new Set<string>();
  for (const c of active) { const text = label(c); if (seen.has(text)) duplicate.add(text); seen.add(text); }
  const display = (c: Pick<Course, "name" | "code" | "id">) => duplicate.has(label(c)) ? label(c) + " · " + c.id : label(c);
  function close() {
    // Native close restores focus immediately but queues its close event. Clear React
    // state now, so an immediate Enter on the returned trigger can open a fresh dialog.
    if (running.current) return;
    dialog.current?.close();
    onClose();
  }
  const eligible = ids.length > 0 && ids.length <= 20 && plan.wouldArchive.length === ids.length;
  async function confirm() {
    if (!review || running.current || problem) return;
    if (!eligible || review.some(row=>!plan.wouldArchive.some(c=>c.id===row.id))) {cancel.current?.focus(); setProblem("stale"); return;}
    running.current=true; setPending(true);
    let outcome:BatchResult;
    try {outcome=await onArchive(review.map(row=>row.id));} catch {outcome="unknown";}
    running.current=false; setPending(false);
    if (outcome==="archived") {onDone(review.length); close();}
    else {setProblem(outcome); cancel.current?.focus();}
  }
  return <dialog ref={dialog} onCancel={e => { e.preventDefault(); close(); }}
    aria-labelledby="rollover-heading" className="rollover-preview">
    {review ? <>
      <h2 id="rollover-heading">{tx("Confirm course archive")}</h2>
      <p>{tx("Archive these courses? Dates, files, and study history stay in place. You can reopen each course individually.")}</p>
      <ul>{review.map(c=><li key={c.id}>{c.label}</li>)}</ul>
      {problem && <p role="alert">{tx(problem==="stale"
        ? "This selection changed. No courses were archived by this request. Reload the page before reviewing again."
        : "The archive result could not be confirmed. Reload the page and check Archived courses before trying again.")}</p>}
      <button type="button" className="secondary" aria-disabled={pending} ref={cancel} onClick={()=>{
        if (running.current) return;
        if (problem) close(); else {focusReview.current=true;setReview(null);}
      }}>{tx(problem ? "Close" : "Cancel")}</button>
      {!problem && <button type="button" className="primary" aria-disabled={pending} onClick={()=>void confirm()}>
        {tx("Archive selected courses ({0})",review.length)}</button>}
      {pending && <p role="status">{tx("Archiving selected courses…")}</p>}
    </> : <>
    <h2 id="rollover-heading">{tx("Preview semester rollover")}</h2>
    <p>{tx("Select courses you might archive. This preview counts linked assignments without changing any records.")}</p>
    {active.length ? <fieldset><legend>{tx("Active courses")}</legend>
      {active.map(c => <label className="checkbox-label" key={c.id}>
        <input type="checkbox" checked={ids.includes(c.id)} onChange={e => {
          const checked = e.currentTarget.checked;
          setIds(previous => checked ? [...previous, c.id] : previous.filter(id => id !== c.id));
        }} /> {display(c)}
      </label>)}
    </fieldset> : <p>{tx("No active courses to preview.")}</p>}
    <p role="status">{tx("Courses in this preview: {0}", plan.wouldArchive.length)}</p>
    {plan.wouldArchive.length > 0 && <ul>{plan.wouldArchive.map(c =>
      <li key={c.id}><strong>{display(c)}</strong> · {tx("Linked assignments: {0}", c.linkedAssignments)}</li>)}</ul>}
    {(plan.alreadyArchived > 0 || plan.unavailable > 0) && <p>{tx("No longer eligible: {0}", plan.alreadyArchived + plan.unavailable)}</p>}
    {ids.length>20 && <p>{tx("Review up to 20 courses at a time to archive them.")}</p>}
    <button className="secondary" onClick={close}>{tx("Close")}</button>
    {eligible && <button type="button" className="secondary" ref={reviewButton}
      onClick={()=>setReview(plan.wouldArchive.map(c=>({id:c.id,label:display(c)})))}>{tx("Review archive selection")}</button>}
    </>}
  </dialog>;
}
