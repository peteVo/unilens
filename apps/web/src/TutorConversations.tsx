import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { libraryVisualPngBytes } from "../../../packages/core/library-visual";
import type {
  TutorConversationSummary,
  TutorLanguage,
  TutorMessageRecord,
  TutorMode,
} from "../../../packages/core/tutor";
import type { LibraryCitation } from "./Library";
import { useText } from "./text";

const modeLabels: Record<TutorMode, string> = {
  explain: "Adaptive explanation",
  hint: "First hint",
  next_hint: "Next hint",
  worked: "Worked steps",
  feedback: "Feedback on my attempt",
};

function readPngBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const comma = result.indexOf(",");
      if (comma < 0) reject(new Error("Invalid PNG file"));
      else resolve(result.slice(comma + 1));
    };
    reader.onerror = () => reject(new Error("Could not read PNG file"));
    reader.readAsDataURL(file);
  });
}

export function TutorConversations({
  courseId,
  language,
  request,
  openCitation,
}: {
  courseId: string;
  language: TutorLanguage;
  request: <T>(path: string, method?: string, body?: unknown) => Promise<T>;
  openCitation: (citation: LibraryCitation) => void;
}) {
  const tx = useText();
  const [conversations, setConversations] = useState<TutorConversationSummary[]>([]);
  const [activeId, setActiveId] = useState<string>("");
  const [messages, setMessages] = useState<TutorMessageRecord[]>([]);
  const [title, setTitle] = useState("");
  const [mode, setMode] = useState<TutorMode>("hint");
  const [prompt, setPrompt] = useState("");
  const [attempt, setAttempt] = useState("");
  const [pngBase64, setPngBase64] = useState<string | undefined>(undefined);
  const [pngName, setPngName] = useState("");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const loadList = useCallback(async (signal?: { cancelled: boolean }) => {
    setLoading(true);
    setError(null);
    try {
      const data = await request<{ conversations?: TutorConversationSummary[] }>(
        `/tutor/conversations?course_id=${encodeURIComponent(courseId)}`,
      );
      if (signal?.cancelled) return;
      const list = Array.isArray(data?.conversations) ? data.conversations : [];
      setConversations(list);
      setActiveId((current) =>
        current && list.some((c) => c.id === current)
          ? current
          : (list[0]?.id ?? ""),
      );
    } catch {
      if (!signal?.cancelled) setError("Could not load tutor conversations.");
    } finally {
      if (!signal?.cancelled) setLoading(false);
    }
  }, [courseId, request]);

  const loadDetail = useCallback(async (id: string, signal?: { cancelled: boolean }) => {
    if (!id) {
      setMessages([]);
      return;
    }
    try {
      const data = await request<{ conversation?: TutorConversationSummary; messages?: TutorMessageRecord[] }>(
        `/tutor/conversations/${encodeURIComponent(id)}`,
      );
      if (signal?.cancelled) return;
      setMessages(Array.isArray(data?.messages) ? data.messages : []);
    } catch {
      if (!signal?.cancelled) setError("Could not load conversation messages.");
    }
  }, [request]);

  useEffect(() => {
    const signal = { cancelled: false };
    void loadList(signal);
    return () => { signal.cancelled = true; };
  }, [loadList]);

  useEffect(() => {
    const signal = { cancelled: false };
    void loadDetail(activeId, signal);
    return () => { signal.cancelled = true; };
  }, [activeId, loadDetail]);

  async function createConversation(event: FormEvent) {
    event.preventDefault();
    if (sending) return;
    setSending(true);
    setError(null);
    setNotice(null);
    try {
      const created = await request<TutorConversationSummary>("/tutor/conversations", "POST", {
        course_id: courseId,
        language,
        ...(title.trim() ? { title: title.trim() } : {}),
      });
      setTitle("");
      setConversations((prev) => [created, ...prev]);
      setActiveId(created.id);
      setMessages([]);
    } catch {
      setError("Could not start a new tutor conversation.");
    } finally {
      setSending(false);
    }
  }

  async function deleteConversation(id: string) {
    if (!id || sending) return;
    setSending(true);
    setError(null);
    setNotice(null);
    try {
      await request<{ ok: true }>(`/tutor/conversations/${encodeURIComponent(id)}`, "DELETE");
      const next = conversations.filter((c) => c.id !== id);
      setConversations(next);
      setActiveId(next[0]?.id ?? "");
      setMessages([]);
      setNotice("Tutor conversation deleted.");
    } catch {
      setError("Could not delete tutor conversation.");
    } finally {
      setSending(false);
    }
  }

  async function exportConversation(id: string, format: "json" | "markdown") {
    if (!id) return;
    setError(null);
    try {
      const response = await fetch(
        `/api/tutor/conversations/${encodeURIComponent(id)}/export?format=${format}`,
        { credentials: "same-origin" },
      );
      if (!response.ok) throw new Error("Export failed");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `unilens-tutor.${format === "markdown" ? "md" : "json"}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError("Could not export tutor conversation.");
    }
  }

  async function selectPng(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    setError(null);
    if (!file) {
      setPngBase64(undefined);
      setPngName("");
      return;
    }
    if (file.type !== "image/png" || file.size > libraryVisualPngBytes) {
      setError("Choose a PNG image under 1.5 MB.");
      setPngBase64(undefined);
      setPngName("");
      event.currentTarget.value = "";
      return;
    }
    try {
      setPngBase64(await readPngBase64(file));
      setPngName(file.name);
    } catch {
      setError("Could not read the selected PNG image.");
      setPngBase64(undefined);
      setPngName("");
    }
  }

  async function sendTurn(event: FormEvent) {
    event.preventDefault();
    if (!activeId || !prompt.trim() || sending) return;
    if (mode === "feedback" && !attempt.trim() && !pngBase64) {
      setError("Add your written attempt or attach a handwritten PNG for feedback.");
      return;
    }
    setSending(true);
    setError(null);
    setNotice(null);
    try {
      const result = await request<{
        student: TutorMessageRecord;
        tutor: TutorMessageRecord;
        updated_at: string;
      }>(`/tutor/conversations/${encodeURIComponent(activeId)}/turns`, "POST", {
        message: prompt.trim(),
        mode,
        language,
        ...(mode === "feedback" && attempt.trim() ? { attempt: attempt.trim() } : {}),
        ...(pngBase64 ? { png_base64: pngBase64 } : {}),
      });
      setMessages((prev) => [...prev, result.student, result.tutor]);
      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeId
            ? { ...c, updated_at: result.updated_at, message_count: (c.message_count ?? 0) + 2 }
            : c,
        ),
      );
      setPrompt("");
      setAttempt("");
      setPngBase64(undefined);
      setPngName("");
      if (fileInput.current) fileInput.current.value = "";
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "Could not get a tutor response.");
    } finally {
      setSending(false);
    }
  }

  const activeConversation = conversations.find((c) => c.id === activeId) ?? null;

  return (
    <div className="tutor-conversations">
      <p className="small muted">
        {tx("Study guidance grounded in saved module materials. Not official grading or coursework submission.")}
      </p>

      <form className="tutor-new-form" onSubmit={(e) => void createConversation(e)}>
        <label>
          {tx("New tutor session title (optional)")}
          <input
            type="text"
            maxLength={120}
            value={title}
            disabled={sending}
            onChange={(e) => setTitle(e.currentTarget.value)}
          />
        </label>
        <button type="submit" className="secondary" disabled={sending}>
          {tx("Start tutor session")}
        </button>
      </form>

      {loading && conversations.length === 0 && (
        <p role="status">{tx("Loading tutor sessions…")}</p>
      )}

      {conversations.length > 0 && (
        <div className="tutor-session-bar">
          <label>
            {tx("Tutor session")}
            <select
              value={activeId}
              disabled={sending}
              onChange={(e) => setActiveId(e.currentTarget.value)}
            >
              {conversations.map((conv) => (
                <option key={conv.id} value={conv.id}>
                  {tx("{0} ({1} messages)", conv.title, conv.message_count ?? 0)}
                </option>
              ))}
            </select>
          </label>
          {activeConversation && (
            <div className="row-actions">
              <button
                type="button"
                className="text-button"
                onClick={() => void exportConversation(activeConversation.id, "markdown")}
              >
                {tx("Export Markdown")}
              </button>
              <button
                type="button"
                className="text-button"
                onClick={() => void exportConversation(activeConversation.id, "json")}
              >
                {tx("Export JSON")}
              </button>
              <button
                type="button"
                className="text-button"
                disabled={sending}
                onClick={() => void deleteConversation(activeConversation.id)}
              >
                {tx("Delete session")}
              </button>
            </div>
          )}
        </div>
      )}

      {notice && <p role="status">{tx(notice)}</p>}
      {error && <p role="alert">{tx(error)}</p>}

      {activeConversation && (
        <>
          <div className="tutor-history" aria-live="polite">
            {messages.length === 0 ? (
              <p className="muted">{tx("Ask a question or request a progressive hint from this module's materials.")}</p>
            ) : (
              messages.map((msg) => (
                <article key={msg.id} className={`tutor-turn tutor-turn-${msg.role}`}>
                  <header className="small muted">
                    <strong>{tx(msg.role === "student" ? "You" : "Tutor")}</strong>
                    {" · "}
                    <span>{tx(modeLabels[msg.mode])}</span>
                    {msg.has_image && " · " + tx("Handwritten PNG attached (not stored)")}
                    {msg.provider === "external" && " · " + tx("Consented cloud")}
                  </header>
                  {msg.role === "tutor" && !msg.supported ? (
                    <p className="muted">
                      {tx("Not enough evidence in this module's saved materials to support a grounded response.")}
                    </p>
                  ) : (
                    <p className="tutor-turn-text">{msg.content}</p>
                  )}
                  {msg.citations.length > 0 && (
                    <ul className="tutor-citations">
                      {msg.citations.map((cite, idx) => (
                        <li key={`${cite.document_id}-${cite.page}-${idx}`}>
                          <button
                            type="button"
                            className="text-button"
                            onClick={() =>
                              openCitation({
                                documentId: cite.document_id,
                                revisionId: cite.revision_id,
                                page: cite.page,
                                savedIndex: cite.saved_index,
                              })
                            }
                          >
                            {tx("{0}, p. {1}", cite.name, cite.page)}
                          </button>
                          {cite.ocr && <span className="small muted"> · {tx("OCR")}</span>}
                          <blockquote className="small muted">{cite.quote}</blockquote>
                        </li>
                      ))}
                    </ul>
                  )}
                </article>
              ))
            )}
          </div>

          <form className="tutor-turn-form" onSubmit={(e) => void sendTurn(e)}>
            <label>
              {tx("Tutor mode")}
              <select
                value={mode}
                disabled={sending}
                onChange={(e) => setMode(e.currentTarget.value as TutorMode)}
              >
                {(Object.keys(modeLabels) as TutorMode[]).map((key) => (
                  <option key={key} value={key}>{tx(modeLabels[key])}</option>
                ))}
              </select>
            </label>
            <label>
              {tx("Question or topic")}
              <textarea
                rows={3}
                maxLength={2000}
                required
                disabled={sending}
                value={prompt}
                onChange={(e) => setPrompt(e.currentTarget.value)}
              />
            </label>
            {mode === "feedback" && (
              <label>
                {tx("Your written attempt")}
                <textarea
                  rows={3}
                  maxLength={2000}
                  disabled={sending}
                  value={attempt}
                  onChange={(e) => setAttempt(e.currentTarget.value)}
                />
              </label>
            )}
            <label>
              {tx("Optional handwritten work PNG (local vision model only, not stored)")}
              <input
                ref={fileInput}
                type="file"
                accept="image/png"
                disabled={sending}
                onChange={(e) => void selectPng(e)}
              />
            </label>
            {pngName && <p className="small muted">{tx("Attached PNG: {0}", pngName)}</p>}
            <button type="submit" className="secondary" disabled={sending || !prompt.trim()}>
              {sending ? tx("Thinking…") : tx("Send to tutor")}
            </button>
          </form>
        </>
      )}
    </div>
  );
}
