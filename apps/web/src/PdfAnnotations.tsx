import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  annotationRegion,
  type AnnotationRegion,
  type PdfAnnotation,
} from "../../../packages/core/annotations";
import { libraryJson } from "./libraryClient";
import { useText } from "./text";

type Props = {
  revisionId: string;
  page: number;
  quote: string;
  region: AnnotationRegion | null;
  selecting: boolean;
  onRegion: (region: AnnotationRegion | null) => void;
  onToggleSelection: () => void;
  onPreview: (region: AnnotationRegion) => void;
  onClear: () => void;
};

const coordinateLabels = {
  left: "Left (%)",
  top: "Top (%)",
  width: "Width (%)",
  height: "Height (%)",
} as const;

export function PdfAnnotations({
  revisionId,
  page,
  quote,
  region,
  selecting,
  onRegion,
  onToggleSelection,
  onPreview,
  onClear,
}: Props) {
  const tx = useText();
  const [annotations, setAnnotations] = useState<PdfAnnotation[]>([]);
  const [revision, refresh] = useState(0);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [note, setNote] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const mutation = useRef<AbortController | null>(null);
  const noteInput = useRef<HTMLTextAreaElement>(null);
  const endpoint = "/revisions/" + encodeURIComponent(revisionId) + "/annotations";

  useEffect(() => {
    const request = new AbortController();
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(15_000)]);
    setState("loading");
    void libraryJson<{ annotations: PdfAnnotation[] }>(endpoint + "?page=" + page, { signal })
      .then(({ annotations }) => {
        if (signal.aborted) return;
        setAnnotations(annotations);
        setState("ready");
      }).catch(() => {
        if (!request.signal.aborted) setState("failed");
      });
    return () => request.abort();
  }, [endpoint, page, revision]);

  useEffect(() => () => mutation.current?.abort(), []);

  async function mutate(method: string, id: string | null, body?: object) {
    if (mutation.current) return false;
    const request = new AbortController();
    mutation.current = request;
    setWorking(true);
    setError("");
    try {
      await libraryJson(endpoint + (id === null ? "" : "/" + encodeURIComponent(id)), {
        method,
        headers: body && { "Content-Type": "application/json" },
        body: body && JSON.stringify(body),
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(15_000)]),
      });
      if (request.signal.aborted) return false;
      refresh((count) => count + 1);
      return true;
    } catch {
      if (!request.signal.aborted)
        setError("The annotation could not be saved or removed.");
      return false;
    } finally {
      mutation.current = null;
      if (!request.signal.aborted) setWorking(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!note.trim()) return;
    if (!editing && region && !annotationRegion.safeParse(region).success) {
      setError("Keep the annotation region inside the page.");
      return;
    }
    if (!await mutate(editing ? "PATCH" : "POST", editing, editing
      ? { note }
      : { page, note, quote, region }))
      return;
    setNote("");
    const wasEditing = Boolean(editing);
    setEditing(null);
    if (!wasEditing) onClear();
  }

  function chooseRegion(form: HTMLFormElement) {
    const data = new FormData(form);
    const value = (key: keyof AnnotationRegion) => Number(data.get(key)) / 100;
    const selected = annotationRegion.safeParse({
      left: value("left"),
      top: value("top"),
      width: value("width"),
      height: value("height"),
    });
    if (!selected.success) {
      setError("Keep the annotation region inside the page.");
      return;
    }
    setError("");
    onRegion(selected.data);
  }

  return (
    <section className="pdf-annotations" aria-label={tx("Page annotations")}>
      <h3>{tx("Page annotations")}</h3>
      {state === "loading" && <p role="status">{tx("Loading annotations…")}</p>}
      {state === "failed" && (
        <div>
          <p role="alert">{tx("The annotations could not be loaded.")}</p>
          <button type="button" className="text-button" onClick={() => refresh((count) => count + 1)}>
            {tx("Retry")}
          </button>
        </div>
      )}
      {annotations.length > 0 && (
        <ul className="pdf-annotation-list">
          {annotations.map((item) => (
            <li key={item.id}>
              <p>{item.note}</p>
              {item.quote && <blockquote>{item.quote}</blockquote>}
              <div className="pdf-annotation-actions">
                {item.region && (
                  <button type="button" className="text-button"
                    onClick={() => onPreview(item.region!)}>
                    {tx("Show annotated region")}
                  </button>
                )}
                <button type="button" className="text-button" disabled={working} onClick={() => {
                  setEditing(item.id);
                  setNote(item.note);
                  noteInput.current?.focus();
                }}>{tx("Edit annotation")}</button>
                <button type="button" className="text-button danger" disabled={working}
                  onClick={async () => {
                    if (!confirm(tx("Remove this annotation?"))) return;
                    if (await mutate("DELETE", item.id) && editing === item.id) {
                      setEditing(null);
                      setNote("");
                    }
                  }}>{tx("Remove annotation")}</button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {!editing && (
        <>
          <div className="pdf-annotation-actions">
            <button type="button" className="text-button" aria-pressed={selecting}
              onClick={onToggleSelection}>
              {selecting ? tx("Cancel region selection") : tx("Select a region on the page")}
            </button>
            {(region || quote) && (
              <button type="button" className="text-button" onClick={onClear}>
                {tx("Clear selection")}
              </button>
            )}
          </div>
          {selecting && <p role="status">{tx("Drag over the original page or enter coordinates below.")}</p>}
          {quote && <blockquote>{quote}</blockquote>}
          {region && <p role="status">{tx("Page region selected.")}</p>}
          <details>
            <summary>{tx("Set region coordinates")}</summary>
            <form onSubmit={(event) => {
              event.preventDefault();
              chooseRegion(event.currentTarget);
            }}>
              <div className="pdf-annotation-coordinates">
                {Object.entries(coordinateLabels).map(([field, label]) => (
                  <label key={field}>
                    {tx(label)}
                    <input type="number" name={field} min="0" max="100" step="0.1" required />
                  </label>
                ))}
              </div>
              <button type="submit" className="secondary">{tx("Use this region")}</button>
            </form>
          </details>
        </>
      )}
      <form onSubmit={(event) => void submit(event)}>
        <label>
          {editing ? tx("Edit note") : tx("Note on this page")}
          <textarea ref={noteInput} value={note} rows={3} maxLength={4000} required
            disabled={working} onChange={(event) => setNote(event.currentTarget.value)} />
        </label>
        <div className="pdf-annotation-actions">
          <button type="submit" className="secondary" disabled={working || !note.trim()}>
            {tx("Save annotation")}
          </button>
          {editing && (
            <button type="button" className="text-button" disabled={working}
              onClick={() => { setEditing(null); setNote(""); }}>
              {tx("Cancel editing")}
            </button>
          )}
        </div>
      </form>
      {error && <p role="alert">{tx(error)}</p>}
    </section>
  );
}
