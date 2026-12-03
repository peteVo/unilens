import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Course } from "../../../packages/core/index";
import type { LibraryDocument, LibraryUpload } from "../../../packages/core/library";
import { MaterialReader, PdfReader } from "./LibraryReader";
import {
  LibraryHttpError,
  libraryJson,
  removeLibraryDocument,
  uploadLibraryPdf,
} from "./libraryClient";
import { useLocale, useText } from "./text";

function PdfImport({
  courseId,
  documents,
  saved,
}: {
  courseId: string;
  documents: LibraryDocument[];
  saved: (upload: LibraryUpload) => void;
}) {
  const tx = useText();
  const controller = useRef<AbortController | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [target, setTarget] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [progress, setProgress] = useState("");
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => () => controller.current?.abort(), []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || controller.current) return;
    const abort = new AbortController();
    controller.current = abort;
    const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(90_000)]);

    setFailed(false);
    setMessage("");
    setProgress(tx("Checking the PDF…"));
    try {
      const upload = await uploadLibraryPdf(
        file,
        {
          course_id: courseId,
          ...(target && { document_id: target }),
          name: file.name.slice(0, 250),
          source_url: sourceUrl.trim(),
        },
        signal,
        (completed, total) => setProgress(tx("Saving PDF parts {0} of {1}…", completed, total)),
      );
      signal.throwIfAborted();
      if (upload.state !== "ready") throw new Error("Unfinished upload");
      setFile(null);
      if (fileInput.current) fileInput.current.value = "";
      setTarget("");
      setSourceUrl("");
      setMessage(tx("PDF saved in this module."));
      saved(upload);
    } catch (error) {
      if (abort.signal.aborted) return;
      setFailed(true);
      if (error instanceof LibraryHttpError && error.status === 409) {
        setMessage(tx("This upload conflicts with a saved file or the library is full."));
      } else {
        const validation = error instanceof Error ? error.message : "";
        setMessage(
          validation === "Choose a PDF up to 10 MB." ||
            validation === "Choose a PDF with at most 200 pages." ||
            validation === "This PDF could not be opened."
            ? tx(validation)
            : tx("The PDF could not be saved. Try importing the same file again."),
        );
      }
    } finally {
      if (!abort.signal.aborted) setProgress("");
      if (controller.current === abort) controller.current = null;
    }
  }

  return (
    <details className="library-upload">
      <summary>{tx("Import PDF")}</summary>
      <form onSubmit={submit}>
        <label>
          {tx("PDF file · up to 10 MB and 200 pages")}
          <input
            ref={fileInput}
            type="file"
            accept=".pdf,application/pdf"
            required
            disabled={!!progress}
            onChange={(event) => {
              setFile(event.currentTarget.files?.[0] ?? null);
              setMessage("");
            }}
          />
        </label>
        <label>
          {tx("Save PDF as")}
          <select
            value={target}
            disabled={!!progress}
            onChange={(event) => setTarget(event.currentTarget.value)}
          >
            <option value="">{tx("New document")}</option>
            {documents.filter(({ kind }) => kind === "pdf").map(({ id, name }) => (
              <option key={id} value={id}>{tx("Revision of {0}", name)}</option>
            ))}
          </select>
        </label>
        <label>
          {tx("Original source link (optional)")}
          <input
            type="url"
            maxLength={4000}
            value={sourceUrl}
            disabled={!!progress}
            onChange={(event) => setSourceUrl(event.currentTarget.value)}
          />
        </label>
        <div className="library-upload-actions">
          <button type="submit" className="primary" disabled={!file || !!progress}>
            {tx("Save PDF")}
          </button>
          {progress && (
            <button type="button" className="text-button" onClick={() => {
              controller.current?.abort();
              controller.current = null;
              setProgress("");
              setMessage(tx("Upload stopped. Import the same PDF to resume."));
            }}>
              {tx("Stop upload")}
            </button>
          )}
        </div>
        {progress && <p role="status">{progress}</p>}
        {message && <p role={failed ? "alert" : "status"}>{message}</p>}
      </form>
    </details>
  );
}

function searchableTitle(title: string) {
  return title.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    .replaceAll("ß", "ss").replaceAll("đ", "d");
}

type Catalog = { course: string; documents: LibraryDocument[] };

export function Library({
  courses,
  initialCourse,
  citation,
}: {
  courses: Course[];
  initialCourse: string;
  citation?: { materialId: string; page: number | null };
}) {
  const tx = useText();
  const locale = useLocale();
  const [course, setCourse] = useState(initialCourse);
  const courseId = courses.find(({ id }) => id === course)?.id || courses[0]?.id || "";
  const [search, setSearch] = useState("");
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [failedRequest, setFailedRequest] = useState("");
  const [selection, setSelection] = useState<{
    document: string;
    revision: string;
    originalPage?: number | null;
  } | null>(citation ? { document: citation.materialId, revision: "", originalPage: citation.page } : null);
  const [removing, setRemoving] = useState(false);
  const [removeFailed, setRemoveFailed] = useState(false);
  const deletion = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!courseId) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]);
    const request = courseId + "/" + refresh;
    void libraryJson<{ documents: LibraryDocument[] }>(
      "?course_id=" + encodeURIComponent(courseId),
      { signal },
    ).then(({ documents }) => {
      if (!signal.aborted) setCatalog({ course: courseId, documents });
    }).catch(() => {
      if (!controller.signal.aborted) setFailedRequest(request);
    });
    return () => controller.abort();
  }, [courseId, refresh]);

  useEffect(() => () => deletion.current?.abort(), []);

  if (!courseId) return <p className="empty">{tx("Add a course before importing PDFs.")}</p>;

  const documents = catalog?.course === courseId ? catalog.documents : [];
  const terms = searchableTitle(search).trim().split(/\s+/).filter(Boolean);
  const matches = documents.filter(({ name }) => terms.every((term) => searchableTitle(name).includes(term)));
  const selected = documents.find(({ id }) => id === selection?.document);
  const revision = selected?.revisions.find(({ id }) => id === selection?.revision) ?? selected?.revisions[0];
  const source = revision?.source_url ?? selected?.source_url;

  function selectDocument(document: LibraryDocument) {
    setSelection({ document: document.id, revision: "" });
    setRemoveFailed(false);
  }

  async function removeDocument(document: LibraryDocument) {
    if (deletion.current || !confirm(tx("Remove this PDF and all its revisions?"))) return;
    const controller = new AbortController();
    deletion.current = controller;
    setRemoving(true);
    setRemoveFailed(false);
    try {
      await removeLibraryDocument(
        document.id,
        AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]),
      );
      if (controller.signal.aborted) return;
      setSelection(null);
      setCatalog((current) => current && {
        ...current,
        documents: current.documents.filter(({ id }) => id !== document.id),
      });
      setRefresh((value) => value + 1);
    } catch {
      if (!controller.signal.aborted) setRemoveFailed(true);
    } finally {
      deletion.current = null;
      if (!controller.signal.aborted) setRemoving(false);
    }
  }

  return (
    <div className="library-layout">
      <section className="library-catalog" aria-label={tx("Module documents")}>
        <label>
          {tx("Module")}
          <select value={courseId} disabled={removing} onChange={(event) => {
            setCourse(event.currentTarget.value);
            setSelection(null);
            setSearch("");
            setRemoveFailed(false);
          }}>
            {courses.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label>
          {tx("Search document titles")}
          <input type="search" maxLength={200} value={search} onChange={(event) => setSearch(event.currentTarget.value)} />
        </label>
        <PdfImport key={courseId} courseId={courseId} documents={documents} saved={({ document_id, revision_id }) => {
          setSelection({ document: document_id, revision: revision_id });
          setSearch("");
          setRefresh((value) => value + 1);
        }} />
        {failedRequest === courseId + "/" + refresh ? (
          <div className="library-catalog-error">
            <p role="alert">{tx("Module documents could not be loaded.")}</p>
            <button type="button" className="text-button" onClick={() => setRefresh((value) => value + 1)}>{tx("Retry")}</button>
          </div>
        ) : catalog?.course !== courseId ? (
          <p role="status">{tx("Loading module documents…")}</p>
        ) : matches.length ? (
          <ul className="library-list">
            {matches.map((document) => (
              <li key={document.kind + "/" + document.id}>
                <button type="button" aria-pressed={selected?.id === document.id} disabled={removing}
                  onClick={() => selectDocument(document)}>
                  <strong>{document.name}</strong>
                  <span className="small muted">
                    {document.kind === "pdf"
                      ? tx("Original PDF")
                      : document.available
                        ? tx("Saved text")
                        : tx("Source unavailable")}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">{terms.length ? tx("No titles match your search.") : tx("This module has no saved documents.")}</p>
        )}
      </section>
      {catalog?.course === courseId && selection?.originalPage !== undefined && !selected && (
        <p role="status">{tx("This cited material is no longer available.")}</p>
      )}
      {selected && (
        <section className="library-reader" aria-label={tx("Document reader")}>
          <div className="library-reader-header">
            <h2>{selected.name}</h2>
            {selected.kind === "pdf" && (
              <label>
                {tx("PDF revision")}
                <select value={revision?.id ?? ""} onChange={(event) => setSelection({
                  document: selected.id, revision: event.currentTarget.value,
                })}>
                  {selected.revisions.map(({ id, created_at, name }, index) => (
                    <option key={id} value={id}>
                      {tx("Revision {0} · {1} · {2}", selected.revisions.length - index,
                        new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(created_at)), name)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {source && <a className="text-button library-source-link" href={source} target="_blank" rel="noreferrer">{tx("Open original source")}</a>}
          </div>
          {revision ? (
            <PdfReader key={revision.id} source={{ revision }} />
          ) : selected.available && selected.kind === "material" ? (
            <MaterialReader
              key={selected.id + "/" + String(selection?.originalPage)}
              materialId={selected.id}
              initialPage={selection?.originalPage}
              mapped={selected.mapped_sha256 ? {
                name: selected.name, sha256: selected.mapped_sha256,
              } : undefined}
            />
          ) : (
            <p className="muted">{tx("Source unavailable")}</p>
          )}
          {selected.kind === "pdf" && (
            <div className="library-remove">
              <button type="button" className="text-button danger" disabled={removing} onClick={() => void removeDocument(selected)}>{tx("Remove PDF")}</button>
              {removeFailed && <p role="alert">{tx("The PDF could not be removed.")}</p>}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
