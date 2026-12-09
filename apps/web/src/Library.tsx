import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Course } from "../../../packages/core/index";
import {
  libraryAccountBytes,
  libraryMaxPdfBytes,
  type LibraryDocument,
  type LibraryUpload,
} from "../../../packages/core/library";
import type { LibrarySearchResult } from "../../../packages/core/library-text";
import { CheckPdfOriginal } from "./CheckPdfOriginal";
import { MaterialReader, PdfReader } from "./LibraryReader";
import {
  LibraryHttpError,
  libraryJson,
  removeLibraryDocument,
  uploadLibraryPdf,
} from "./libraryClient";
import { indexSavedLibraryPdf } from "./libraryText";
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

function PdfFolderImport({ courseId, refresh }: { courseId: string; refresh: () => void }) {
  const tx = useText();
  const controller = useRef<AbortController | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [rejected, setRejected] = useState(0);
  const [current, setCurrent] = useState(0);
  const [available, setAvailable] = useState<number | null>(null);
  const [selectionError, setSelectionError] = useState(false);

  useEffect(() => () => {
    const active = controller.current;
    controller.current = null;
    active?.abort();
  }, []);

  function choose(list: FileList | null) {
    setAvailable(null);
    setRejected(0);
    setFiles([]);
    setSelectionError(false);
    if (!list?.length) return;
    if (list.length > 3000) {
      setSelectionError(true);
      return;
    }
    const pdfs = Array.from(list).filter((file) => file.name.toLowerCase().endsWith(".pdf"));
    const eligible = pdfs.filter(({ size }) => size > 0 && size <= libraryMaxPdfBytes);
    if (eligible.length > 50 || eligible.reduce((bytes, file) => bytes + file.size, 0) > libraryAccountBytes) {
      setSelectionError(true);
      return;
    }
    setRejected(list.length - eligible.length);
    setFiles(eligible.sort((a, b) => a.webkitRelativePath.localeCompare(b.webkitRelativePath)));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (controller.current || !files.length) return;
    const abort = new AbortController();
    controller.current = abort;
    setAvailable(null);
    let completed = 0;
    let position = 0;
    const retry: File[] = [];
    try {
      for (; position < files.length && !abort.signal.aborted; position++) {
        setCurrent(position + 1);
        const file = files[position];
        const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(90_000)]);
        try {
          const result = await uploadLibraryPdf(file, { course_id: courseId, name: file.name.slice(0, 250) }, signal);
          if (result.state !== "ready") throw new Error("Unfinished upload");
          completed++;
        } catch {
          if (abort.signal.aborted) break;
          retry.push(file);
        }
      }
    } finally {
      if (controller.current === abort) {
        controller.current = null;
        setFiles(retry.concat(files.slice(position)));
        setAvailable(completed);
        setCurrent(0);
        if (completed) refresh();
      }
    }
  }

  if (!("webkitdirectory" in HTMLInputElement.prototype)) return null;
  return (
    <details className="library-upload">
      <summary>{tx("Import PDF folder")}</summary>
      <form onSubmit={submit}>
        <label>
          {tx("Folder of PDFs")}
          <input type="file" disabled={!!current} ref={(input) => { if (input) input.webkitdirectory = true; }}
            onChange={(event) => {
              choose(event.currentTarget.files);
              event.currentTarget.value = "";
            }} />
        </label>
        {selectionError && <p role="alert">{tx("Choose a smaller folder. A batch can include up to 3,000 entries and 50 PDFs totaling up to 100 MB.")}</p>}
        {rejected > 0 && <p>{tx("Skipped {0} entries. Only nonempty PDF files up to 10 MB can be imported.", rejected)}</p>}
        {current === 0 && files.length > 0 && <p>{tx("{0} PDFs selected, including subfolders.", files.length)}</p>}
        <div className="library-upload-actions">
          <button type="submit" className="primary" disabled={!files.length || !!current}>
            {available === null ? tx("Copy PDFs to this module") : tx("Retry remaining PDFs")}
          </button>
          {current > 0 && <button type="button" className="text-button" onClick={() => controller.current?.abort()}>{tx("Stop upload")}</button>}
        </div>
        {current > 0 && <p role="status">{tx("Importing PDF {0} of {1}…", current, files.length)}</p>}
        {available !== null && <p role="status">{tx("{0} PDFs available in this module. {1} remain in the batch.", available, files.length)}</p>}
      </form>
    </details>
  );
}

function ModuleTextIndex({ documents, refresh }: { documents: LibraryDocument[]; refresh: () => void }) {
  const tx = useText();
  const controller = useRef<AbortController | null>(null);
  const revisions = documents.flatMap(({ revisions: [latest] }) => latest && !latest.text_indexed ? [latest] : []);
  const [progress, setProgress] = useState<{ current: number; total: number } | null>(null);
  const [summary, setSummary] = useState<{ processed: number; partial: number; failed: number } | null>(null);

  useEffect(() => () => {
    const active = controller.current;
    controller.current = null;
    active?.abort();
  }, []);

  async function start() {
    if (controller.current || !revisions.length) return;
    const abort = new AbortController();
    controller.current = abort;
    setSummary(null);
    const counts = { processed: 0, partial: 0, failed: 0 };
    try {
      for (const [index, revision] of revisions.entries()) {
        if (abort.signal.aborted) break;
        setProgress({ current: index + 1, total: revisions.length });
        try {
          const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(60_000)]);
          const result = await indexSavedLibraryPdf(revision, signal);
          counts.processed++;
          if (result.partial) counts.partial++;
        } catch {
          if (!abort.signal.aborted) counts.failed++;
        }
      }
    } finally {
      if (controller.current === abort) {
        controller.current = null;
        setSummary(counts);
        setProgress(null);
        if (counts.processed || abort.signal.aborted) refresh();
      }
    }
  }

  if (!revisions.length && !progress && !summary) return null;
  return (
    <div className="library-upload">
      <div className="library-upload-actions">
        <button type="button" className="secondary" disabled={!!progress || !revisions.length} onClick={() => void start()}>
          {tx("Index new PDF pages")}
        </button>
        {progress && <button type="button" className="text-button" onClick={() => controller.current?.abort()}>{tx("Stop PDF indexing")}</button>}
      </div>
      {progress && <p role="status">{tx("Indexing PDF {0} of {1}… Keep Library open to finish.", progress.current, progress.total)}</p>}
      {summary && <p role="status">{tx("Processed PDFs ({0}). Partial results ({1}). Failed ({2}).", summary.processed, summary.partial, summary.failed)}</p>}
    </div>
  );
}

function searchableTitle(title: string) {
  return title.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    .replaceAll("ß", "ss").replaceAll("đ", "d");
}

type Catalog = { course: string; documents: LibraryDocument[] };
export type LibraryCitation = {
  documentId: string;
  revisionId?: string | null;
  page: number | null;
  savedIndex?: number | null;
};

export function Library({
  courses,
  initialCourse,
  citation,
}: {
  courses: Course[];
  initialCourse: string;
  citation?: LibraryCitation;
}) {
  const tx = useText();
  const locale = useLocale();
  const [course, setCourse] = useState(initialCourse);
  const courseId = courses.find(({ id }) => id === course)?.id || courses[0]?.id || "";
  const [search, setSearch] = useState("");
  const [searchPageText, setSearchPageText] = useState(false);
  const [submitted, setSubmitted] = useState<{ course: string; query: string } | null>(null);
  const [searchResult, setSearchResult] = useState<LibrarySearchResult | null>(null);
  const [searchFailed, setSearchFailed] = useState(false);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [failedRequest, setFailedRequest] = useState("");
  const [selection, setSelection] = useState<{
    document: string;
    revision: string;
    originalPage?: number | null;
    savedIndex?: number | null;
    visit?: number;
  } | null>(citation ? {
    document: citation.documentId, revision: citation.revisionId ?? "",
    originalPage: citation.page, savedIndex: citation.savedIndex,
  } : null);
  const [removing, setRemoving] = useState(false);
  const [removeFailed, setRemoveFailed] = useState(false);
  const deletion = useRef<AbortController | null>(null);
  const searchVisit = useRef(0);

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

  useEffect(() => {
    if (!searchPageText || !submitted || submitted.course !== courseId) return;
    const request = new AbortController();
    const params = new URLSearchParams({ course_id: courseId, query: submitted.query });
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(15_000)]);
    void libraryJson<LibrarySearchResult>("/search?" + params, { signal })
      .then((result) => {
        if (!signal.aborted) setSearchResult(result);
      }).catch(() => {
        if (!request.signal.aborted) setSearchFailed(true);
      });
    return () => request.abort();
  }, [courseId, searchPageText, submitted]);

  if (!courseId) return <p className="empty">{tx("Add a course before importing PDFs.")}</p>;

  const documents = catalog?.course === courseId ? catalog.documents : [];
  const terms = searchableTitle(search).trim().split(/\s+/).filter(Boolean);
  const matches = documents.filter(({ name }) => terms.every((term) => searchableTitle(name).includes(term)));
  const selected = documents.find(({ id }) => id === selection?.document);
  const revision = selection?.revision
    ? selected?.revisions.find(({ id }) => id === selection.revision)
    : selected?.revisions[0];
  const source = selection?.revision && !revision ? undefined : revision?.source_url ?? selected?.source_url;

  function selectDocument(document: LibraryDocument) {
    setSelection({ document: document.id, revision: "" });
    setRemoveFailed(false);
  }

  function discardSearch() {
    setSubmitted(null);
    setSearchResult(null);
    setSearchFailed(false);
  }

  function refreshDocuments() {
    discardSearch();
    setRefresh((value) => value + 1);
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
            discardSearch();
            setRemoveFailed(false);
          }}>
            {courses.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <form onSubmit={(event) => {
          event.preventDefault();
          if (!searchPageText || !search.trim()) return;
          discardSearch();
          setSubmitted({ course: courseId, query: search.trim() });
        }}>
          <label>
            {tx("Search mode")}
            <select value={searchPageText ? "pages" : "titles"} onChange={(event) => {
              setSearchPageText(event.currentTarget.value === "pages");
              discardSearch();
            }}>
              <option value="titles">{tx("Document titles")}</option>
              <option value="pages">{tx("Page contents")}</option>
            </select>
          </label>
          <label>
            {searchPageText ? tx("Search page text") : tx("Search document titles")}
            <input type="search" maxLength={200} value={search} onChange={(event) => {
              setSearch(event.currentTarget.value);
              discardSearch();
            }} />
          </label>
          {searchPageText && <button className="secondary" disabled={!search.trim()}>{tx("Search pages")}</button>}
        </form>
        <PdfImport key={courseId} courseId={courseId} documents={documents} saved={({ document_id, revision_id }) => {
          setSelection({ document: document_id, revision: revision_id });
          setSearch("");
          refreshDocuments();
        }} />
        <PdfFolderImport key={courseId + "/folder"} courseId={courseId} refresh={refreshDocuments} />
        <ModuleTextIndex key={courseId + "/index"} documents={documents} refresh={refreshDocuments} />
        {failedRequest === courseId + "/" + refresh ? (
          <div className="library-catalog-error">
            <p role="alert">{tx("Module documents could not be loaded.")}</p>
            <button type="button" className="text-button" onClick={() => setRefresh((value) => value + 1)}>{tx("Retry")}</button>
          </div>
        ) : catalog?.course !== courseId ? (
          <p role="status">{tx("Loading module documents…")}</p>
        ) : searchPageText && submitted ? (
          <section aria-label={tx("Page search results")}>
            {searchFailed ? <p role="alert">{tx("Page text search failed. Try again.")}</p> :
              !searchResult ? <p role="status">{tx("Searching page text…")}</p> : (
                <>
                  {searchResult.partial && <p className="small">{tx("Results may be incomplete. Open PDFs to index their text or refine your query.")}</p>}
                  {searchResult.hits.length ? (
                    <ul className="library-list">
                      {searchResult.hits.map((hit, position) => (
                        <li key={position}>
                          <button type="button" onClick={() => {
                            setSelection({
                              visit: ++searchVisit.current,
                              document: hit.document_id,
                              revision: hit.revision_id ?? "",
                              originalPage: hit.page,
                            });
                            setRemoveFailed(false);
                          }}>
                            <strong>{hit.name}</strong>
                            <span>{hit.page === null ? tx("Saved excerpt") : tx("Original page {0}", hit.page)}</span>
                            <span className="small">{hit.quote}</span>
                            {hit.ocr && <span className="small">{tx("OCR text · check against the original")}</span>}
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : <p>{tx("No indexed pages match your search.")}</p>}
                </>
              )}
          </section>
        ) : (searchPageText ? documents : matches).length ? (
          <ul className="library-list">
            {(searchPageText ? documents : matches).map((document) => (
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
      {catalog?.course === courseId && selection?.originalPage !== undefined &&
        (!selected || (selected.kind === "pdf" && !revision)) && (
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
          {selected.kind === "pdf" && revision && <CheckPdfOriginal key={selected.id+"/"+revision.id} revisionId={revision.id} />}
          {revision ? (
            <PdfReader key={revision.id + "/" + String(selection?.originalPage) + "/" + String(selection?.visit)}
              source={{ revision, page: selection?.originalPage ?? undefined }} />
          ) : selected.available && selected.kind === "material" ? (
            <MaterialReader
              key={selected.id + "/" + String(selection?.originalPage) + "/" + String(selection?.savedIndex) + "/" + String(selection?.visit)}
              materialId={selected.id}
              initialPage={selection?.originalPage}
              initialIndex={selection?.savedIndex ?? undefined}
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
