import { useState } from "react";
import {
  knowledgeGraphRelation,
  knowledgeGraphSuggestResponse,
  type KnowledgeGraphConfidence,
  type KnowledgeGraphKind,
  type KnowledgeGraphSuggestion,
} from "../../../packages/core/knowledge-graph";
import { readBoundedText } from "../../../packages/core/ndjson";
import type { LibraryCitation } from "./Library";
import { useLocale, useText } from "./text";

async function fetchGraphJson<T>(
  path: string,
  schema: { parse: (v: unknown) => T },
  init: RequestInit,
  signal: AbortSignal,
) {
  const response = await fetch("/api/graph" + path, {
    ...init,
    signal,
    cache: "no-store",
    credentials: "same-origin",
    redirect: "error",
  });
  if (!response.ok) {
    void response.body?.cancel().catch(() => undefined);
    throw new Error(String(response.status));
  }
  let body = "";
  await readBoundedText(response, 4 * 1024 * 1024, signal, (chunk) => { body += chunk; });
  signal.throwIfAborted();
  return schema.parse(JSON.parse(body));
}

export function GraphSuggestions({
  courseId,
  allModules,
  moduleName,
  openCitation,
  onChanged,
}: {
  courseId: string;
  allModules: boolean;
  moduleName: (id: string) => string;
  openCitation: (courseId: string, citation: LibraryCitation) => void;
  onChanged: () => void;
}) {
  const tx = useText();
  const locale = useLocale();
  const language = locale.startsWith("de") ? "de" : locale.startsWith("vi") ? "vi" : "en";
  const [loading, setLoading] = useState(false);
  const [busyIndex, setBusyIndex] = useState<number | null>(null);
  const [suggestions, setSuggestions] = useState<KnowledgeGraphSuggestion[]>([]);
  const [summary, setSummary] = useState("");
  const [error, setError] = useState("");

  async function propose(useAi: boolean) {
    if (loading) return;
    setLoading(true);
    setError("");
    setSummary("");
    try {
      const res = await fetchGraphJson(
        "/suggestions",
        knowledgeGraphSuggestResponse,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            course_id: courseId,
            include_cross_module: allModules,
            use_ai: useAi,
            language,
            max_suggestions: 12,
          }),
        },
        AbortSignal.timeout(useAi ? 95_000 : 15_000),
      );
      setSuggestions(res.suggestions);
      setSummary(
        res.suggestions.length
          ? tx("Proposed {0} source-linked suggestions ({1} already saved).", res.suggestions.length, res.skipped_existing)
          : tx("No new source-linked suggestions found for the current scope."),
      );
    } catch (err) {
      const status = err instanceof Error ? err.message : "";
      setError(
        status === "503"
          ? tx("Local AI is not ready. Start Ollama with cloud features disabled and install the configured model.")
          : tx("Could not generate concept suggestions."),
      );
    } finally {
      setLoading(false);
    }
  }

  function updateItem(index: number, patch: Partial<Pick<KnowledgeGraphSuggestion, "kind" | "confidence">>) {
    setSuggestions((prev) => prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item)));
  }

  function rejectItem(index: number) {
    setSuggestions((prev) => prev.filter((_, idx) => idx !== index));
  }

  async function acceptOrMerge(index: number, item: KnowledgeGraphSuggestion) {
    if (busyIndex !== null) return;
    setBusyIndex(index);
    setError("");
    try {
      if (item.existing_relation_id && item.existing_version) {
        await fetchGraphJson(
          `/relations/${encodeURIComponent(item.existing_relation_id)}`,
          knowledgeGraphRelation,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              expected_version: item.existing_version,
              kind: item.kind,
              confidence: item.confidence,
            }),
          },
          AbortSignal.timeout(15_000),
        );
      } else {
        await fetchGraphJson(
          "/relations",
          knowledgeGraphRelation,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              course_id: item.course_id,
              target_course_id: item.target_course_id,
              from_topic: item.from_topic,
              to_topic: item.to_topic,
              kind: item.kind,
              confidence: item.confidence,
              source_card_id: item.source_card_id,
            }),
          },
          AbortSignal.timeout(15_000),
        );
      }
      setSuggestions((prev) => prev.filter((_, idx) => idx !== index));
      onChanged();
    } catch {
      setError(tx("Could not save concept suggestion. Reload the graph and retry."));
    } finally {
      setBusyIndex(null);
    }
  }

  return (
    <section className="study-panel" aria-labelledby="graph-suggestions-heading">
      <h2 id="graph-suggestions-heading">{tx("Automatic concept suggestions")}</h2>
      <p className="small muted">
        {allModules
          ? tx("Proposals may include cross-module links because Include all modules is enabled. Nothing is saved until you accept or merge.")
          : tx("Proposals stay within the selected module. Enable Include all modules above to opt into cross-module links. Nothing is saved until you accept or merge.")}
      </p>
      <div className="field-row">
        <button type="button" className="secondary" disabled={loading} onClick={() => void propose(false)}>
          {loading ? tx("Analyzing cards…") : tx("Suggest links locally")}
        </button>
        <button type="button" className="text-button" disabled={loading} onClick={() => void propose(true)}>
          {tx("Propose with local AI")}
        </button>
      </div>
      {summary && <p role="status" className="small">{summary}</p>}
      {error && <p role="alert" className="warning-text">{error}</p>}
      {suggestions.length > 0 && (
        <ul className="graph-suggestion-list">
          {suggestions.map((item, idx) => (
            <li key={`${item.course_id}-${item.target_course_id}-${item.from_topic}-${item.to_topic}-${idx}`} className="exam-draft-card">
              <p>
                <strong>{item.from_topic}</strong>
                {" → "}
                <strong>{item.to_topic}</strong>
                {item.target_course_id !== item.course_id && (
                  <span className="small muted">
                    {" · "}{moduleName(item.course_id)}{" → "}{moduleName(item.target_course_id)}
                  </span>
                )}
              </p>
              <p className="small">{item.reason}</p>
              <q className="small muted">{item.source.quote}</q>
              <div className="field-row">
                <label>
                  {tx("Relation type")}
                  <select
                    value={item.kind}
                    disabled={busyIndex !== null}
                    onChange={(e) => updateItem(idx, { kind: e.currentTarget.value as KnowledgeGraphKind })}
                  >
                    <option value="prerequisite">{tx("Prerequisite")}</option>
                    <option value="related">{tx("Related")}</option>
                  </select>
                </label>
                <label>
                  {tx("Confidence")}
                  <select
                    value={item.confidence}
                    disabled={busyIndex !== null}
                    onChange={(e) => updateItem(idx, { confidence: e.currentTarget.value as KnowledgeGraphConfidence })}
                  >
                    <option value="high">{tx("High")}</option>
                    <option value="medium">{tx("Medium")}</option>
                    <option value="low">{tx("Low")}</option>
                  </select>
                </label>
              </div>
              <div className="field-row">
                <button
                  type="button"
                  className="secondary"
                  disabled={busyIndex !== null}
                  onClick={() => void acceptOrMerge(idx, item)}
                >
                  {item.existing_relation_id ? tx("Merge into existing relation") : tx("Accept relation")}
                </button>
                <button
                  type="button"
                  className="text-button"
                  disabled={busyIndex !== null}
                  onClick={() => rejectItem(idx)}
                >
                  {tx("Reject")}
                </button>
                <button
                  type="button"
                  className="text-button"
                  onClick={() =>
                    openCitation(item.course_id, {
                      documentId: item.source.document_id,
                      revisionId: item.source.revision_id,
                      page: item.source.page,
                      savedIndex: item.source.saved_index,
                    })
                  }
                >
                  {tx("Open cited source")}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
