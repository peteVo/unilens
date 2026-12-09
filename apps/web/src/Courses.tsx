import { useLayoutEffect, useRef, useState } from "react";
import { ArrowRight, BookOpen } from "lucide-react";
import {courseTermLabel, type Course, type Item} from "../../../packages/core";
import type { ArchiveSelection } from "./rollover-action";
import { RolloverPreview } from "./RolloverPreview";
import { useText } from "./text";

type TermResult = "saved" | "stale" | "unknown";
type SaveTerm = (course:Course, label:string|null)=>Promise<TermResult>;

export function Courses({ courses, items, signedIn, onTasks, onLibrary, onEdit, onArchive, onArchiveBatch, onTerm }: {
  courses: Course[]; items: Item[]; signedIn: boolean;
  onTasks: (c: Course) => void; onLibrary: (c: Course) => void; onEdit: (c: Course) => void;
  onArchiveBatch: ArchiveSelection; onTerm: SaveTerm;
  onArchive: (c: Course, archived: boolean) => Promise<void>;
}) {
  const tx = useText();
  const [archived, setArchived] = useState(false), [pending, setPending] = useState(false);
  const [notice, setNotice] = useState(""), [error, setError] = useState("");
  const inFlight = useRef(false);
  const activeFilter = useRef<HTMLButtonElement>(null), archivedFilter = useRef<HTMLButtonElement>(null);
  const [term, setTerm] = useState("all"), [editingTerm,setEditingTerm] = useState<Course|null>(null);
  const termFilter=useRef<HTMLSelectElement>(null), termTrigger=useRef<HTMLButtonElement|null>(null), restoreFocus=useRef(false);
  const courseLabel=(c:Course)=>c.code ? c.name+" ("+c.code+")" : c.name;
  const seen=new Set<string>(), duplicates=new Set<string>();
  for(const c of courses){const label=courseLabel(c);if(seen.has(label))duplicates.add(label);seen.add(label);}
  const identify=(c:Course)=>duplicates.has(courseLabel(c)) ? courseLabel(c)+" · "+c.id : courseLabel(c);
  // Prefix actual values: user labels can literally be "all" or "ungrouped".
  const labels = new Set(courses.flatMap(c=>c.term_label ? [c.term_label] : []));
  if(term.startsWith("label:")) labels.add(term.slice(6)); // preserve an emptied selection until the user changes it
  const visible = courses.filter(c => Boolean(c.archived_at) === archived &&
    (term === "all" || (term === "ungrouped" ? !c.term_label : c.term_label != null && term === "label:"+c.term_label)));
  useLayoutEffect(()=>{
    if(!editingTerm && restoreFocus.current){
      restoreFocus.current=false;
      (termTrigger.current?.isConnected ? termTrigger.current : termFilter.current)?.focus();
    }
  },[editingTerm]);

  async function move(c: Course, button: HTMLButtonElement) {
    if (inFlight.current) return;
    inFlight.current = true; setPending(true); setNotice(""); setError("");
    const next = !c.archived_at;
    try {
      await onArchive(c, next);
      setNotice(next ? tx("{0} is now in Archived courses.", c.name) : tx("{0} is now in Active courses.", c.name));
      // The activating card leaves this list. Offer its destination without switching lists
      // or stealing focus if the person has already moved to another control.
      if (document.activeElement === button || (!button.isConnected && document.activeElement === document.body))
        (next ? archivedFilter : activeFilter).current?.focus();
    } catch {
      setError(tx("Could not confirm the change. Check the course list before trying again."));
    } finally { inFlight.current = false; setPending(false); }
  }

  return <section className="course-browser">
    <div className="tabs" role="group" aria-label={tx("Course list filter")}>
      {[false, true].map(value => <button key={String(value)} ref={value ? archivedFilter : activeFilter}
        aria-pressed={archived === value} className={archived === value ? "selected" : ""}
        onClick={() => { setArchived(value); setNotice(""); setError(""); }}>
        {value ? tx("Archived courses") : tx("Active courses")}
      </button>)}
    </div>
    <p className="muted small">{tx("Find archived courses using the Archived courses filter here or in search. Dates, files and study history stay in place.")}</p>
    {signedIn && <RolloverPreview courses={courses} items={items} onArchive={onArchiveBatch}
      onDone={n => {setError(""); setNotice(tx("Courses archived: {0}. You can reopen them individually in Archived courses.",n));}} />}
    {signedIn && <>
      <label>{tx("Filter courses by term")}
        <select style={{maxWidth:"100%"}} ref={termFilter} value={term} aria-describedby="course-term-scope"
          onChange={e=>{setTerm(e.target.value);setNotice("");setError("");}}>
          <option value="all">{tx("All terms")}</option><option value="ungrouped">{tx("No term assigned")}</option>
          {[...labels].sort().map(label=><option key={label} value={"label:"+label}>{tx("Course term: {0}",label)}</option>)}
        </select>
      </label>
      <p id="course-term-scope" className="small muted">{tx("This filter changes only the course list, not deadlines or the rollover preview.")}</p>
    </>}
    <p role="status" className="small">{notice}</p>
    {error && <p className="alert error" role="alert">{error}</p>}
    <div className="course-grid">
      {visible.map(c => {
        const label = identify(c);
        return <article className="course-card" key={c.id} aria-label={label}>
          <div className="section-heading"><span className={`course-monogram ${c.color}`}>{c.code.split(" ")[0] || c.name.slice(0, 2)}</span><BookOpen size={22} /></div>
          <p className="eyebrow">{c.code || tx("PERSONAL COURSE")}</p>
          <h2>{c.name}</h2>
          {signedIn && duplicates.has(courseLabel(c)) && <p className="muted small">{tx("Course ID: {0}",c.id)}</p>}
          {signedIn && c.term_label && <p className="small" style={{overflowWrap:"anywhere"}}>{tx("Course term: {0}",c.term_label)}</p>}
          {c.archived_at && <p className="small">{tx("Archived course")}</p>}
          <p className="muted">{items.filter(i => i.course_id === c.id && i.status === "open" && i.kind === "assignment").length} {tx("open assignments")}</p>
          <div className="course-actions">
            <button className="text-button" onClick={() => onTasks(c)}>{tx("View coursework")}<ArrowRight size={15}/></button>
            {signedIn && <button className="text-button" onClick={() => onLibrary(c)}>{tx("Open module library")}</button>}
            <button className="text-button" onClick={() => onEdit(c)}>{tx("Edit")}</button>
            {signedIn && <button className="text-button" aria-haspopup="dialog" aria-label={tx("Edit course term: {0}",label)}
              onClick={e=>{termTrigger.current=e.currentTarget; setError("");setNotice("");setEditingTerm(c);}}>{tx("Edit course term")}</button>}
            {signedIn && <button className="text-button" aria-disabled={pending}
              aria-label={c.archived_at ? tx("Reopen course: {0}", label) : tx("Archive course: {0}", label)}
              onClick={e => void move(c, e.currentTarget)}>
              {c.archived_at ? tx("Reopen course") : tx("Archive course")}
            </button>}
          </div>
        </article>;
      })}
      {!visible.length && <p className="empty"><BookOpen size={23}/>{term!=="all" ? tx("No courses match this term filter.") : archived ? tx("No archived courses.") :
        courses.length ? tx("No active courses. You can reopen an archived course.") : tx("Add your first course to organize tasks.")}</p>}
    </div>
    {editingTerm && <TermDialog course={editingTerm} display={identify(editingTerm)} onSave={onTerm}
      onClose={(saved,uncertain)=>{
        restoreFocus.current=true;setEditingTerm(null);
        if(saved)setNotice(tx("Course term saved."));
        if(uncertain)setError(tx("The term change could not be confirmed. Reload the workspace and check the label before trying again."));
      }} />}
  </section>;
}


// Capture the course and its old label at open; a later update must not silently rebase a draft.
function TermDialog({course,display,onSave,onClose}:{course:Course;display:string;onSave:SaveTerm;onClose:(saved:boolean,uncertain:boolean)=>void}){
  const tx=useText(), original=course.term_label??null;
  const dialog=useRef<HTMLDialogElement>(null),entry=useRef<HTMLInputElement>(null),dismiss=useRef<HTMLButtonElement>(null),running=useRef(false);
  const [draft,setDraft]=useState(original??""),[busy,setBusy]=useState(false),[problem,setProblem]=useState<"stale"|"unknown"|null>(null);
  const label=draft.trim()||null, valid=label===null||courseTermLabel.safeParse(label).success;
  useLayoutEffect(()=>{dialog.current?.showModal();entry.current?.focus();},[]);
  useLayoutEffect(()=>{if(problem)dismiss.current?.focus();},[problem]);
  const close=(saved=false)=>{if(running.current)return;dialog.current?.close();onClose(saved,problem==="unknown");};
  async function save(){
    if(running.current||problem||!valid||label===original)return;
    running.current=true;setBusy(true);let outcome:TermResult;
    try{outcome=await onSave(course,label);}catch{outcome="unknown";}
    running.current=false;setBusy(false);
    if(outcome==="saved")close(true);else setProblem(outcome);
  }
  return <dialog className="rollover-preview" aria-labelledby="course-term-heading" ref={dialog} onCancel={e=>{e.preventDefault();close();}}>
    <h2 id="course-term-heading">{tx("Edit course term")}</h2>
    <p style={{overflowWrap:"anywhere"}}>{display}</p>
    <form onSubmit={e=>{e.preventDefault();void save();}}>
      <label>{tx("Course term")}<input ref={entry} maxLength={64} value={draft} readOnly={busy||!!problem} aria-invalid={!valid} aria-describedby="course-term-help"
        onChange={e=>setDraft(e.target.value)} /></label>
      <p id="course-term-help" className="small muted">{tx("Enter a term label, or leave it blank to remove it. This does not archive the course.")}</p>
      {!valid && <p role="alert">{tx("Use a single line of plain text, up to 64 characters.")}</p>}
      {busy && <p role="status">{tx("Saving…")}</p>}
      {problem && <p role="alert">{tx(problem==="stale" ? "The term changed. Your edit was not saved. Close and review the current course label." :
        "The term change could not be confirmed. Reload the workspace and check the label before trying again.")}</p>}
      <button type="button" className="secondary" ref={dismiss} aria-disabled={busy} onClick={()=>close()}>{tx(problem?"Close":"Cancel")}</button>
      {!problem && <button type="submit" className="primary" disabled={label===original||!valid} aria-disabled={busy}>{tx("Save course term")}</button>}
    </form>
  </dialog>;
}
