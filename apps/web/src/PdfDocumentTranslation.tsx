import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { z } from "zod";
import type { LibraryRevision } from "../../../packages/core/library";
import type { LibraryTranslationLanguage } from "../../../packages/core/library-translation";
import { LibraryHttpError, libraryJson } from "./libraryClient";
import { useText } from "./text";

const statusResponse = z.object({
  revision_id: z.string(),
  page_count: z.number().int().min(1),
  counts: z.object({
    ready: z.number().int().min(0),
    untranslated: z.number().int().min(0),
    unavailable: z.number().int().min(0),
    stale: z.number().int().min(0),
    running: z.number().int().min(0),
    failed: z.number().int().min(0),
  }),
  glossary_entries: z.number().int().min(0),
  memory_entries: z.number().int().min(0),
});
type DocumentTranslationStatus = z.infer<typeof statusResponse>;

const batchResponse = z.object({
  completed: z.number().int().min(0),
  skipped_ready: z.number().int().min(0),
  skipped_unavailable: z.number().int().min(0),
  failed: z.number().int().min(0),
  remaining: z.number().int().min(0),
  memory_hits: z.number().int().min(0),
  cancelled: z.boolean(),
});

const glossaryEntry = z.object({
  id: z.string(),
  source_term: z.string(),
  target_term: z.string(),
});
type GlossaryEntry = z.infer<typeof glossaryEntry>;

const glossaryListResponse = z.object({ entries: z.array(glossaryEntry) });

export function PdfDocumentTranslation({
  revision,
  source_language,
  target_language,
  onBatchComplete,
}: {
  revision: LibraryRevision;
  source_language: LibraryTranslationLanguage;
  target_language: LibraryTranslationLanguage;
  onBatchComplete?: () => void;
}) {
  const tx = useText();
  const [open, setOpen] = useState(false);
  const [docStatus, setDocStatus] = useState<DocumentTranslationStatus | null>(null);
  const [glossary, setGlossary] = useState<GlossaryEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sourceTerm, setSourceTerm] = useState("");
  const [targetTerm, setTargetTerm] = useState("");
  const [savingTerm, setSavingTerm] = useState(false);
  const batchController = useRef<AbortController | null>(null);

  const query = new URLSearchParams({ source_language, target_language }).toString();
  const base = "/revisions/" + encodeURIComponent(revision.id) + "/translations";

  const refresh = useCallback(async (signal?: AbortSignal, preserveError = false) => {
    setLoading(true);
    if (!preserveError) setError(null);
    try {
      const reqSignal = signal
        ? AbortSignal.any([signal, AbortSignal.timeout(15_000)])
        : AbortSignal.timeout(15_000);
      const [rawStatus, rawGlossary] = await Promise.all([
        libraryJson<unknown>(`${base}/status?${query}`, { signal: reqSignal }),
        libraryJson<unknown>(`${base}/glossary?${query}`, { signal: reqSignal }),
      ]);
      setDocStatus(statusResponse.parse(rawStatus));
      setGlossary(glossaryListResponse.parse(rawGlossary).entries);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      if (!preserveError) setError("Could not load document translation status.");
    } finally {
      setLoading(false);
    }
  }, [base, query]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void refresh(controller.signal);
    return () => {
      controller.abort();
      batchController.current?.abort();
      batchController.current = null;
    };
  }, [open, refresh]);

  async function runBatch() {
    if (running) return;
    const controller = new AbortController();
    batchController.current = controller;
    setRunning(true);
    setError(null);
    setNotice(null);
    let totalCompleted = 0;
    let totalFailed = 0;
    let totalMemoryHits = 0;
    try {
      while (!controller.signal.aborted) {
        const raw = await libraryJson<unknown>(`${base}/batch`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ source_language, target_language, max_pages: 4 }),
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(180_000)]),
        });
        const step = batchResponse.parse(raw);
        totalCompleted += step.completed;
        totalFailed += step.failed;
        totalMemoryHits += step.memory_hits;
        await refresh(controller.signal);
        if (step.completed > 0) onBatchComplete?.();
        if (step.cancelled || step.remaining === 0 || (step.completed === 0 && step.failed === 0)) break;
      }
      if (controller.signal.aborted) {
        setNotice(tx("Batch translation stopped. Completed pages remain saved."));
      } else if (totalCompleted > 0 || totalFailed > 0) {
        setNotice(
          totalMemoryHits > 0
            ? tx("Translated {0} pages ({1} failed, {2} reused from translation memory).", totalCompleted, totalFailed, totalMemoryHits)
            : tx("Translated {0} pages ({1} failed).", totalCompleted, totalFailed),
        );
      } else {
        setNotice(tx("No remaining pages with selectable text needed translation."));
      }
    } catch (err) {
      if (controller.signal.aborted) {
        setNotice(tx("Batch translation stopped. Completed pages remain saved."));
      } else {
        const code = err instanceof LibraryHttpError ? err.status : 0;
        setError(
          code === 503
            ? tx("Local AI is not ready. Start Ollama with cloud features disabled and install the configured model.")
            : code === 409
              ? tx("Another translation is running or this account has reached its translation limit.")
              : tx("Document batch translation could not finish."),
        );
      }
      await refresh(undefined, true).catch(() => {});
    } finally {
      if (batchController.current === controller) batchController.current = null;
      setRunning(false);
    }
  }

  function stopBatch() {
    batchController.current?.abort();
  }

  async function saveGlossaryTerm(event: FormEvent) {
    event.preventDefault();
    const src = sourceTerm.trim();
    const dst = targetTerm.trim();
    if (!src || !dst || savingTerm) return;
    setSavingTerm(true);
    setError(null);
    setNotice(null);
    try {
      await libraryJson<unknown>(`${base}/glossary`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source_language,
          target_language,
          source_term: src,
          target_term: dst,
        }),
        signal: AbortSignal.timeout(15_000),
      });
      setSourceTerm("");
      setTargetTerm("");
      await refresh();
      setNotice(tx("Saved module glossary term."));
    } catch (err) {
      const code = err instanceof LibraryHttpError ? err.status : 0;
      setError(
        code === 409
          ? tx("The module glossary limit has been reached.")
          : tx("Could not save glossary term."),
      );
    } finally {
      setSavingTerm(false);
    }
  }

  async function removeGlossaryTerm(id: string) {
    if (savingTerm) return;
    setSavingTerm(true);
    setError(null);
    setNotice(null);
    try {
      await libraryJson<unknown>(`${base}/glossary/${encodeURIComponent(id)}`, {
        method: "DELETE",
        signal: AbortSignal.timeout(15_000),
      });
      await refresh();
    } catch {
      setError(tx("Could not remove glossary term."));
    } finally {
      setSavingTerm(false);
    }
  }

  const pendingPages = docStatus
    ? docStatus.counts.untranslated + docStatus.counts.stale + docStatus.counts.failed
    : 0;

  return (
    <details
      className="library-document-translation"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>{tx("Whole document & glossary")}</summary>
      <div className="library-document-translation-body">
        {loading && !docStatus && <p role="status">{tx("Checking document translation progress…")}</p>}
        {docStatus && (
          <div className="library-translation-batch">
            <p role="status">
              {tx(
                "{0} of {1} pages translated",
                docStatus.counts.ready,
                docStatus.page_count,
              )}
              {docStatus.counts.unavailable > 0
                ? " · " + tx("{0} scanned/unindexed", docStatus.counts.unavailable)
                : ""}
              {docStatus.counts.failed > 0
                ? " · " + tx("{0} failed", docStatus.counts.failed)
                : ""}
            </p>
            {docStatus.memory_entries > 0 && (
              <p className="muted">
                {tx("Translation memory entries: {0}", docStatus.memory_entries)}
              </p>
            )}
            <div className="row-actions">
              {!running ? (
                <button
                  type="button"
                  className="secondary"
                  disabled={pendingPages === 0}
                  onClick={() => void runBatch()}
                >
                  {docStatus.counts.ready > 0 && pendingPages > 0
                    ? tx("Resume document translation")
                    : tx("Translate remaining pages")}
                </button>
              ) : (
                <button type="button" className="text-button" onClick={stopBatch}>
                  {tx("Stop batch translation")}
                </button>
              )}
              <button
                type="button"
                className="text-button"
                disabled={running || loading}
                onClick={() => void refresh()}
              >
                {tx("Refresh progress")}
              </button>
            </div>
          </div>
        )}
        {notice && <p role="status">{notice}</p>}
        {error && <p role="alert">{tx(error)}</p>}

        <div className="library-translation-glossary">
          <h4>{tx("Module glossary")}</h4>
          <form className="library-glossary-form" onSubmit={(e) => void saveGlossaryTerm(e)}>
            <label>
              {tx("Source term")}
              <input
                type="text"
                value={sourceTerm}
                maxLength={120}
                onChange={(e) => setSourceTerm(e.currentTarget.value)}
                required
              />
            </label>
            <label>
              {tx("Target term")}
              <input
                type="text"
                value={targetTerm}
                maxLength={120}
                onChange={(e) => setTargetTerm(e.currentTarget.value)}
                required
              />
            </label>
            <button
              type="submit"
              className="secondary"
              disabled={savingTerm || !sourceTerm.trim() || !targetTerm.trim()}
            >
              {tx("Save term")}
            </button>
          </form>
          {glossary.length === 0 ? (
            <p className="muted">{tx("No glossary terms saved for this module and language pair.")}</p>
          ) : (
            <ul className="library-glossary-list">
              {glossary.map((entry) => (
                <li key={entry.id}>
                  <span>
                    <strong lang={source_language}>{entry.source_term}</strong>
                    {" → "}
                    <span lang={target_language}>{entry.target_term}</span>
                  </span>
                  <button
                    type="button"
                    className="text-button"
                    disabled={savingTerm}
                    onClick={() => void removeGlossaryTerm(entry.id)}
                  >
                    {tx("Remove")}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </details>
  );
}
