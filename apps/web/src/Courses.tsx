import { useRef, useState } from "react";
import { ArrowRight, BookOpen } from "lucide-react";
import type { Course, Item } from "../../../packages/core";
import type { ArchiveSelection } from "./rollover-action";
import { RolloverPreview } from "./RolloverPreview";
import { useText } from "./text";

export function Courses({ courses, items, signedIn, onTasks, onLibrary, onEdit, onArchive, onArchiveBatch }: {
  courses: Course[]; items: Item[]; signedIn: boolean;
  onTasks: (c: Course) => void; onLibrary: (c: Course) => void; onEdit: (c: Course) => void;
  onArchiveBatch: ArchiveSelection;
  onArchive: (c: Course, archived: boolean) => Promise<void>;
}) {
  const tx = useText();
  const [archived, setArchived] = useState(false), [pending, setPending] = useState(false);
  const [notice, setNotice] = useState(""), [error, setError] = useState("");
  const inFlight = useRef(false);
  const activeFilter = useRef<HTMLButtonElement>(null), archivedFilter = useRef<HTMLButtonElement>(null);
  const visible = courses.filter(c => Boolean(c.archived_at) === archived);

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
    <p role="status" className="small">{notice}</p>
    {error && <p className="alert error" role="alert">{error}</p>}
    <div className="course-grid">
      {visible.map(c => {
        const label = c.code ? c.name + " (" + c.code + ")" : c.name;
        return <article className="course-card" key={c.id} aria-label={label}>
          <div className="section-heading"><span className={`course-monogram ${c.color}`}>{c.code.split(" ")[0] || c.name.slice(0, 2)}</span><BookOpen size={22} /></div>
          <p className="eyebrow">{c.code || tx("PERSONAL COURSE")}</p>
          <h2>{c.name}</h2>
          {c.archived_at && <p className="small">{tx("Archived course")}</p>}
          <p className="muted">{items.filter(i => i.course_id === c.id && i.status === "open" && i.kind === "assignment").length} {tx("open assignments")}</p>
          <div className="course-actions">
            <button className="text-button" onClick={() => onTasks(c)}>{tx("View coursework")}<ArrowRight size={15}/></button>
            {signedIn && <button className="text-button" onClick={() => onLibrary(c)}>{tx("Open module library")}</button>}
            <button className="text-button" onClick={() => onEdit(c)}>{tx("Edit")}</button>
            {signedIn && <button className="text-button" aria-disabled={pending}
              aria-label={c.archived_at ? tx("Reopen course: {0}", label) : tx("Archive course: {0}", label)}
              onClick={e => void move(c, e.currentTarget)}>
              {c.archived_at ? tx("Reopen course") : tx("Archive course")}
            </button>}
          </div>
        </article>;
      })}
      {!visible.length && <p className="empty"><BookOpen size={23}/>{archived ? tx("No archived courses.") :
        courses.length ? tx("No active courses. You can reopen an archived course.") : tx("Add your first course to organize tasks.")}</p>}
    </div>
  </section>;
}
