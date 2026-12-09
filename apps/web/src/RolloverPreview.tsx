import { useLayoutEffect, useRef, useState } from "react";
import type { Course, Item } from "../../../packages/core";
import { previewSemesterRollover } from "../../../packages/core/semester-rollover";
import { useText } from "./text";

// Deliberately accepts data only, not the archive action.
export function RolloverPreview({ courses, items }: { courses: Course[]; items: Item[] }) {
  const tx = useText();
  const [open, setOpen] = useState(false);
  return <>
    <button className="secondary" aria-haspopup="dialog" onClick={() => setOpen(true)}>{tx("Preview semester rollover")}</button>
    {open && <PreviewDialog courses={courses} items={items} onClose={() => setOpen(false)} />}
  </>;
}

function PreviewDialog({ courses, items, onClose }: { courses: Course[]; items: Item[]; onClose: () => void }) {
  const tx = useText();
  const dialog = useRef<HTMLDialogElement>(null);
  const [ids, setIds] = useState<string[]>([]);
  useLayoutEffect(() => { dialog.current?.showModal(); }, []);
  const active = courses.filter(c => c.archived_at == null);
  const plan = previewSemesterRollover({ courses, items }, ids);
  const label = (c: Pick<Course, "name" | "code">) => c.code ? c.name + " (" + c.code + ")" : c.name;
  const seen = new Set<string>(), duplicate = new Set<string>();
  for (const c of active) { const text = label(c); if (seen.has(text)) duplicate.add(text); seen.add(text); }
  const display = (c: Pick<Course, "name" | "code" | "id">) => duplicate.has(label(c)) ? label(c) + " · " + c.id : label(c);
  function close() {
    // Native close restores focus immediately but queues its close event. Clear React
    // state now, so an immediate Enter on the returned trigger can open a fresh dialog.
    dialog.current?.close();
    onClose();
  }
  return <dialog ref={dialog} onCancel={e => { e.preventDefault(); close(); }}
    aria-labelledby="rollover-heading" className="rollover-preview">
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
    <button className="secondary" onClick={close}>{tx("Close")}</button>
  </dialog>;
}
