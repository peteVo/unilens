import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Course } from "../../../packages/core/index";
import {
  knowledgeGraphCreate,
  knowledgeGraphEdit,
  knowledgeGraphNodeKey,
  knowledgeGraphNodes,
  knowledgeGraphRelation,
  knowledgeGraphWorkspace,
  type KnowledgeGraphConfidence,
  type KnowledgeGraphKind,
  type KnowledgeGraphRelation,
} from "../../../packages/core/knowledge-graph";
import { readBoundedText } from "../../../packages/core/ndjson";
import { normalizeSearch } from "../../../packages/core/search";
import type { StudyCard } from "../../../packages/core/study";
import { GraphSuggestions } from "./GraphSuggestions";
import type { LibraryCitation } from "./Library";
import { fetchStudy } from "./StudyClient";
import { studyWorkspace } from "../../../packages/core/study";
import { useText } from "./text";

type Props = {
  courses: Course[];
  openCitation: (courseId: string, citation: LibraryCitation) => void;
};

class GraphRequestError extends Error {
  constructor(readonly status: number) {
    super("Graph request failed");
  }
}

async function graphRequest<T>(
  path: string,
  schema: { parse: (value: unknown) => T },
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
    throw new GraphRequestError(response.status);
  }
  let body = "";
  await readBoundedText(response, 4 * 1024 * 1024, signal, (value) => { body += value; });
  signal.throwIfAborted();
  return schema.parse(JSON.parse(body));
}

function sortRelations(relations: KnowledgeGraphRelation[]) {
  return [...relations].sort((left, right) =>
    left.course_id.localeCompare(right.course_id) ||
    left.from_topic.localeCompare(right.from_topic) ||
    left.to_topic.localeCompare(right.to_topic) ||
    left.id.localeCompare(right.id));
}

const graphNodeLimit = 20;

export function Graph({ courses, openCitation }: Props) {
  const tx = useText();
  const [courseId, setCourseId] = useState(courses[0]?.id ?? "");
  const [allModules, setAllModules] = useState(false);
  const [kindFilter, setKindFilter] = useState<"all" | KnowledgeGraphKind>("all");
  const [confidenceFilter, setConfidenceFilter] = useState<"all" | KnowledgeGraphConfidence>("all");
  useEffect(() => {
    if (!courses.some(({ id }) => id === courseId)) setCourseId(courses[0]?.id ?? "");
  }, [courses, courseId]);

  const moduleName = (id: string) => courses.find((course) => course.id === id)?.name ?? tx("Unknown module");

  if (!courses.length) return <p>{tx("Add a module before linking concepts.")}</p>;

  return (
    <div className="graph-layout">
      <div className="graph-controls">
        <label className="study-module">
          {tx("Concept module")}
          <select value={courseId} onChange={(event) => setCourseId(event.currentTarget.value)}>
            {courses.map((course) => <option key={course.id} value={course.id}>{course.name}</option>)}
          </select>
        </label>
        <label className="graph-check">
          <input type="checkbox" checked={allModules} onChange={(event) => setAllModules(event.currentTarget.checked)} />
          {tx("Include all modules")}
        </label>
        <label>
          {tx("Relation type")}
          <select value={kindFilter} onChange={(event) => setKindFilter(event.currentTarget.value as typeof kindFilter)}>
            <option value="all">{tx("All types")}</option>
            <option value="prerequisite">{tx("Prerequisite")}</option>
            <option value="related">{tx("Related")}</option>
          </select>
        </label>
        <label>
          {tx("Confidence")}
          <select value={confidenceFilter}
            onChange={(event) => setConfidenceFilter(event.currentTarget.value as typeof confidenceFilter)}>
            <option value="all">{tx("All confidence levels")}</option>
            <option value="high">{tx("High")}</option>
            <option value="medium">{tx("Medium")}</option>
            <option value="low">{tx("Low")}</option>
          </select>
        </label>
      </div>
      <p className="small muted">
        {allModules
          ? tx("Showing relations within and between your modules.")
          : tx("Showing relations from {0}.", moduleName(courseId))}
      </p>

      <GraphRelations key={JSON.stringify([courseId, allModules])} courseId={courseId} allModules={allModules}
        kindFilter={kindFilter} confidenceFilter={confidenceFilter} moduleName={moduleName}
        courses={courses} openCitation={openCitation} />
    </div>
  );
}

function GraphRelations({ courseId, allModules, kindFilter, confidenceFilter, moduleName, courses, openCitation }: Props & {
  courseId: string;
  allModules: boolean;
  kindFilter: "all" | KnowledgeGraphKind;
  confidenceFilter: "all" | KnowledgeGraphConfidence;
  moduleName: (id: string) => string;
}) {
  const tx = useText();
  const lifetime = useRef<AbortController | null>(null);
  const [relations, setRelations] = useState<KnowledgeGraphRelation[] | null>(null);
  const [relationsFailed, setRelationsFailed] = useState(false);
  const [cards, setCards] = useState<StudyCard[] | null>(null);
  const [cardsFailed, setCardsFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [editing, setEditing] = useState<KnowledgeGraphRelation | null>(null);
  const [notice, setNotice] = useState("");
  const [failure, setFailure] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    return () => { controller.abort(); lifetime.current = null; };
  }, []);

  useEffect(() => {
    if (!courseId) {
      setRelations([]);
      return;
    }
    const request = new AbortController();
    setRelationsFailed(false);
    void graphRequest(allModules ? "/?all=1" : "/?course_id=" + encodeURIComponent(courseId),
      knowledgeGraphWorkspace, {}, AbortSignal.any([request.signal, AbortSignal.timeout(15_000)]))
      .then(({ relations: saved }) => {
        if (!request.signal.aborted) setRelations(sortRelations(saved));
      })
      .catch(() => {
        if (!request.signal.aborted) setRelationsFailed(true);
      });
    return () => request.abort();
  }, [courseId, allModules, reload]);

  useEffect(() => {
    if (!courseId) {
      setCards([]);
      return;
    }
    const request = new AbortController();
    setCardsFailed(false);
    void fetchStudy("?course_id=" + encodeURIComponent(courseId), studyWorkspace, {
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(20_000)]),
    }).then((workspace) => {
      if (!request.signal.aborted) setCards(workspace.cards.filter((card) => !card.archived));
    }).catch(() => {
      if (!request.signal.aborted) setCardsFailed(true);
    });
    return () => request.abort();
  }, [courseId, reload]);

  const filtered = (relations ?? []).filter((relation) =>
    (kindFilter === "all" || relation.kind === kindFilter) &&
    (confidenceFilter === "all" || relation.confidence === confidenceFilter));
  const nodes = knowledgeGraphNodes(filtered);
  const visibleNodes = nodes.slice(0, graphNodeLimit);
  const visibleKeys = new Set(visibleNodes.map(({ key }) => key));
  const visibleRelations = filtered.filter((relation) =>
    visibleKeys.has(knowledgeGraphNodeKey(relation.course_id, relation.from_topic)) &&
    visibleKeys.has(knowledgeGraphNodeKey(relation.target_course_id, relation.to_topic)));
  const topics = [...new Set([
    ...(cards ?? []).map((card) => card.content.topic),
    ...(relations ?? []).filter((relation) => relation.course_id === courseId)
      .flatMap((relation) => [relation.from_topic, relation.to_topic]),
  ])].sort((left, right) => left.localeCompare(right));

  function writeSignal() {
    return AbortSignal.any([lifetime.current!.signal, AbortSignal.timeout(15_000)]);
  }

  function openSource(relation: KnowledgeGraphRelation) {
    openCitation(relation.course_id, {
      documentId: relation.source.document_id,
      revisionId: relation.source.revision_id,
      page: relation.source.page,
      savedIndex: relation.source.saved_index,
    });
  }

  function failureText(error: unknown) {
    if (error instanceof GraphRequestError && error.status === 404)
      return tx("The module or relation is unavailable.");
    if (error instanceof GraphRequestError && error.status === 409)
      return tx("This relation already exists, its evidence is unavailable, or the limit was reached.");
    if (error instanceof GraphRequestError && error.status === 400)
      return tx("Choose two different topics.");
    return tx("The concept relation could not be saved. Try again.");
  }

  async function createRelation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!courseId) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const from = String(form.get("from_topic") ?? "").trim();
    const to = String(form.get("to_topic") ?? "").trim();
    const target = String(form.get("target_course_id") ?? courseId);
    if (target === courseId && normalizeSearch(from) === normalizeSearch(to)) {
      setFailure(tx("Choose two different topics."));
      return;
    }
    setFailure("");
    setNotice("");
    try {
      const input = knowledgeGraphCreate.parse({
        course_id: courseId,
        ...(target !== courseId ? { target_course_id: target } : {}),
        from_topic: from,
        to_topic: to,
        kind: form.get("kind"),
        confidence: form.get("confidence"),
        source_card_id: form.get("source_card_id"),
      });
      const saved = await graphRequest("/relations", knowledgeGraphRelation, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      }, writeSignal());
      setRelations((current) => sortRelations([...(current ?? []), saved]));
      setNotice(tx("Concept relation saved."));
      formElement.reset();
    } catch (error) {
      setFailure(failureText(error));
    }
  }

  async function saveRelation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    const form = new FormData(event.currentTarget);
    setFailure("");
    setNotice("");
    try {
      const input = knowledgeGraphEdit.parse({
        expected_version: editing.version,
        kind: form.get("kind"),
        confidence: form.get("confidence"),
      });
      const saved = await graphRequest(`/relations/${editing.id}`, knowledgeGraphRelation, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      }, writeSignal());
      setRelations((current) => sortRelations((current ?? []).map((item) => item.id === saved.id ? saved : item)));
      setEditing(null);
      setNotice(tx("Concept relation updated."));
    } catch (error) {
      if (error instanceof GraphRequestError && error.status === 409) {
        setFailure(tx("This relation changed. Reload the concept map before editing it."));
        setReload((value) => value + 1);
      } else setFailure(failureText(error));
    }
  }

  async function deleteRelation(relation: KnowledgeGraphRelation) {
    if (!confirm(tx("Delete this concept relation?"))) return;
    setFailure("");
    setNotice("");
    try {
      const response = await fetch(
        `/api/graph/relations/${relation.id}?version=${relation.version}`,
        { method: "DELETE", cache: "no-store", credentials: "same-origin", redirect: "error",
          signal: writeSignal() },
      );
      if (!response.ok) throw new GraphRequestError(response.status);
      setRelations((current) => (current ?? []).filter(({ id }) => id !== relation.id));
      setEditing(null);
      setNotice(tx("Concept relation deleted."));
    } catch (error) {
      if (error instanceof GraphRequestError && error.status === 409) {
        setFailure(tx("This relation changed. Reload the concept map before deleting it."));
        setReload((value) => value + 1);
      } else setFailure(failureText(error));
    }
  }

  return (
    <>
      {notice && <p role="status" className="exams-notice">{notice}</p>}
      {failure && <p role="alert" className="warning-text">{failure}</p>}
      {relationsFailed ? (
        <div>
          <p role="alert" className="warning-text">{tx("Concept relations could not be loaded.")}</p>
          <button type="button" className="secondary" onClick={() => setReload((value) => value + 1)}>{tx("Retry")}</button>
        </div>
      ) : relations === null ? <p role="status">{tx("Loading concept relations…")}</p> : (
        <>
          {filtered.length > 0 && (
            <RelationMap visible={visibleRelations} nodes={visibleNodes}
              moduleName={moduleName} allModules={allModules} />
          )}
          {nodes.length > graphNodeLimit && (
            <p className="small muted">
              {tx("Showing the first {0} of {1} topics in the map. Filters narrow the view; the relation list below includes every match.", graphNodeLimit, nodes.length)}
            </p>
          )}
          {!filtered.length ? (
            <p>{relations.length ? tx("No relations match these filters.") : tx("No concept relations yet. Link two topics below.")}</p>
          ) : (
            <RelationTable relations={filtered} allModules={allModules} moduleName={moduleName}
              onEdit={(relation) => { setEditing(relation); setFailure(""); setNotice(""); }}
              onDelete={(relation) => void deleteRelation(relation)}
              openSource={openSource} />
          )}
          {editing && (
            <form className="study-form graph-edit" onSubmit={(event) => void saveRelation(event)}>
              <h3>{tx("Edit relation")}</h3>
              <p>{editing.from_topic} → {editing.to_topic}</p>
              <div className="field-row">
                <label>{tx("Relation type")}
                  <select name="kind" defaultValue={editing.kind}>
                    <option value="prerequisite">{tx("Prerequisite")}</option>
                    <option value="related">{tx("Related")}</option>
                  </select>
                </label>
                <label>{tx("Confidence")}
                  <select name="confidence" defaultValue={editing.confidence}>
                    <option value="high">{tx("High")}</option>
                    <option value="medium">{tx("Medium")}</option>
                    <option value="low">{tx("Low")}</option>
                  </select>
                </label>
              </div>
              <div className="field-row">
                <button type="submit" className="primary">{tx("Save relation")}</button>
                <button type="button" className="text-button" onClick={() => setEditing(null)}>{tx("Cancel")}</button>
              </div>
            </form>
          )}
        </>
      )}

      <section className="study-panel" aria-labelledby="graph-add-heading">
        <h2 id="graph-add-heading">{tx("Add a relation")}</h2>
        {cardsFailed ? <p role="alert" className="warning-text">{tx("Study evidence cards could not be loaded.")}</p>
          : cards === null ? <p role="status">{tx("Loading study evidence…")}</p>
            : cards.length ? (
              <details className="library-upload graph-add" open={!relations?.length}>
                <summary>{tx("New concept relation")}</summary>
                <form onSubmit={(event) => void createRelation(event)}>
                  {allModules && <label>{tx("Target module")}
                    <select name="target_course_id" defaultValue={courseId}>
                      {courses.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                    </select>
                  </label>}
                  <datalist id="graph-topics">
                    {topics.map((topic) => <option key={topic} value={topic} />)}
                  </datalist>
                  <div className="field-row">
                    <label>{tx("From topic")}
                      <input name="from_topic" list="graph-topics" maxLength={80} required />
                    </label>
                    <label>{tx("To topic")}
                      <input name="to_topic" list="graph-topics" maxLength={80} required />
                    </label>
                  </div>
                  <div className="field-row">
                    <label>{tx("Relation type")}
                      <select name="kind" defaultValue="prerequisite">
                        <option value="prerequisite">{tx("Prerequisite")}</option>
                        <option value="related">{tx("Related")}</option>
                      </select>
                    </label>
                    <label>{tx("Confidence")}
                      <select name="confidence" defaultValue="medium">
                        <option value="high">{tx("High")}</option>
                        <option value="medium">{tx("Medium")}</option>
                        <option value="low">{tx("Low")}</option>
                      </select>
                    </label>
                  </div>
                  <label>{tx("Evidence card")}
                    <select name="source_card_id" required>
                      {cards.map((card) => (
                        <option key={card.id} value={card.id}>
                          {tx("{0}: {1}", card.content.topic, card.content.prompt.slice(0, 120))}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button type="submit" className="primary" disabled={!relations || relationsFailed}>{tx("Save relation")}</button>
                </form>
              </details>
            ) : (
              <p>{tx("Create a Study card with a cited source before linking concepts.")}</p>
            )}
      </section>

      <GraphSuggestions
        courseId={courseId}
        allModules={allModules}
        moduleName={moduleName}
        openCitation={openCitation}
        onChanged={() => setReload((value) => value + 1)}
      />
    </>
  );
}

function RelationMap({
  visible, nodes, moduleName, allModules,
}: {
  visible: KnowledgeGraphRelation[];
  nodes: ReturnType<typeof knowledgeGraphNodes>;
  moduleName: (id: string) => string;
  allModules: boolean;
}) {
  const tx = useText();
  const width = 720;
  const height = 420;
  const centerX = width / 2;
  const centerY = height / 2;
  const radius = nodes.length <= 2 ? 130 : Math.min(165, 50 + nodes.length * 10);
  const positions = new Map(nodes.map((node, index) => {
    const angle = (index / nodes.length) * Math.PI * 2 - Math.PI / 2;
    return [node.key, {
      x: nodes.length === 1 ? centerX : centerX + radius * Math.cos(angle),
      y: nodes.length === 1 ? centerY : centerY + radius * Math.sin(angle),
    }];
  }));
  const label = (text: string) => text.length > 30 ? text.slice(0, 29) + "…" : text;

  return (
    <div className="graph-map">
      <svg role="img" aria-labelledby="graph-map-title" viewBox={`0 0 ${width} ${height}`}>
        <title id="graph-map-title">
          {tx("Concept map with {0} topics and {1} relations.", nodes.length, visible.length)}
        </title>
        <defs>
          <marker id="graph-arrow" viewBox="0 0 10 10" refX="9" refY="5"
            markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" className="graph-arrow" />
          </marker>
        </defs>
        {visible.map((relation) => {
          const from = positions.get(knowledgeGraphNodeKey(relation.course_id, relation.from_topic));
          const to = positions.get(knowledgeGraphNodeKey(relation.target_course_id, relation.to_topic));
          if (!from || !to) return null;
          const dx = to.x - from.x;
          const dy = to.y - from.y;
          const length = Math.hypot(dx, dy) || 1;
          return (
            <line key={relation.id} className={`graph-edge ${relation.kind} ${relation.confidence}`}
              x1={from.x + dx / length * 11} y1={from.y + dy / length * 11}
              x2={to.x - dx / length * 12} y2={to.y - dy / length * 12}
              markerEnd={relation.kind === "prerequisite" ? "url(#graph-arrow)" : undefined} />
          );
        })}
        {nodes.map((node) => {
          const position = positions.get(node.key)!;
          const full = allModules ? `${moduleName(node.course_id)} · ${node.topic}` : node.topic;
          return (
            <g key={node.key} className="graph-node" transform={`translate(${position.x},${position.y})`}>
              <title>{full}</title>
              <circle r={8} />
              <text y={23} textAnchor="middle">{label(full)}</text>
            </g>
          );
        })}
      </svg>
      <p className="small muted">
        {tx("Prerequisite arrows point from the foundation topic to the topic that builds on it. Line weight shows confidence; low confidence is dashed.")}
      </p>
    </div>
  );
}

function RelationTable({
  relations, allModules, moduleName, onEdit, onDelete, openSource,
}: {
  relations: KnowledgeGraphRelation[];
  allModules: boolean;
  moduleName: (id: string) => string;
  onEdit: (relation: KnowledgeGraphRelation) => void;
  onDelete: (relation: KnowledgeGraphRelation) => void;
  openSource: (relation: KnowledgeGraphRelation) => void;
}) {
  const tx = useText();
  return (
    <section className="study-panel" aria-labelledby="graph-relations-heading">
      <h2 id="graph-relations-heading">{tx("Relations")}</h2>
      <div className="graph-table-wrap">
        <table className="graph-table" aria-label={tx("Concept relations")}>
          <thead>
            <tr>
              {allModules && <th scope="col">{tx("Module")}</th>}
              <th scope="col">{tx("Relation")}</th>
              <th scope="col">{tx("Confidence")}</th>
              <th scope="col">{tx("Evidence")}</th>
              <th scope="col">{tx("Actions")}</th>
            </tr>
          </thead>
          <tbody>
            {relations.map((relation) => (
              <tr key={relation.id}>
                {allModules && <td>{relation.target_course_id === relation.course_id ? moduleName(relation.course_id)
                  : moduleName(relation.course_id) + " → " + moduleName(relation.target_course_id)}</td>}
                <td>
                  <strong>{relation.from_topic}</strong>
                  {" "}
                  {tx(relation.kind === "prerequisite" ? "is a prerequisite for" : "relates to")}
                  {" "}
                  <strong>{relation.to_topic}</strong>
                </td>
                <td>{tx(relation.confidence === "high" ? "High" : relation.confidence === "medium" ? "Medium" : "Low")}</td>
                <td>
                  <p className="graph-source">{relation.source_prompt}</p>
                  <p className="small muted">
                    {relation.source.name}
                    {relation.source.page === null ? " · " + tx("Pasted text") : " · " + tx("Page {0}", relation.source.page)}
                  </p>
                  <q className="small">{relation.source.quote}</q>
                  <button type="button" className="text-button" onClick={() => openSource(relation)}>
                    {tx(relation.source.page === null ? "Read cited excerpt" : "Read cited page")}
                  </button>
                </td>
                <td>
                  <div className="graph-actions">
                    <button type="button" className="text-button"
                      aria-label={tx("Edit relation {0} to {1}", relation.from_topic, relation.to_topic)}
                      onClick={() => onEdit(relation)}>{tx("Edit")}</button>
                    <button type="button" className="text-button"
                      aria-label={tx("Delete relation {0} to {1}", relation.from_topic, relation.to_topic)}
                      onClick={() => onDelete(relation)}>{tx("Delete")}</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
