import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import type { LibraryDocument } from "../../../packages/core/library";
import { studyCard, type StudyCard } from "../../../packages/core/study";
import { ankiMaxImportBytes } from "../../../packages/core/study-anki";
import {
  studyGenerateResponse,
  type StudyDraftItem,
  type StudyDraftKind,
  type StudyGenerateResponse,
} from "../../../packages/core/study-studio";
import type { LibraryCitation } from "./Library";
import { libraryJson } from "./libraryClient";
import { fetchStudy, StudyRequestError } from "./StudyClient";
import { useLocale, useText } from "./text";

const draftKindOptions: readonly { id: StudyDraftKind; label: string }[] = [
  { id: "flashcard", label: "Flashcard" },
  { id: "quiz", label: "Quiz question" },
  { id: "summary", label: "Summary" },
  { id: "glossary", label: "Glossary" },
];

const ankiImportResponse = z.object({
  dry_run: z.boolean(),
  preview: z.array(z.object({
    content: z.object({ kind: z.literal("flashcard"), topic: z.string(), prompt: z.string(), answer: z.string() }),
  })).optional(),
  cards: z.array(studyCard).optional(),
  imported: z.number().int().min(0),
  skipped_duplicates: z.number().int().min(0),
  skipped_limit: z.number().int().min(0),
  invalid_rows: z.number().int().min(0),
});
type AnkiImportResult = z.infer<typeof ankiImportResponse>;

type SelectableSource = {
  key: string;
  label: string;
  request: { kind: "revision"; document_id: string; revision_id: string } | { kind: "material"; document_id: string };
};

export function StudyStudio({
  courseId,
  activeCards,
  onCardSaved,
  openCitation,
}: {
  courseId: string;
  activeCards: StudyCard[];
  onCardSaved: (card: StudyCard) => void;
  openCitation: (citation: LibraryCitation) => void;
}) {
  const tx = useText();
  const locale = useLocale();
  const language = locale.startsWith("de") ? "de" : locale.startsWith("vi") ? "vi" : "en";
  const [sources, setSources] = useState<SelectableSource[]>([]);
  const [selectedSources, setSelectedSources] = useState<string[]>([]);
  const [selectedKinds, setSelectedKinds] = useState<StudyDraftKind[]>(["flashcard", "quiz"]);
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [result, setResult] = useState<StudyGenerateResponse | null>(null);
  const [savingDraft, setSavingDraft] = useState<number | null>(null);
  const [ankiBusy, setAnkiBusy] = useState(false);
  const [ankiError, setAnkiError] = useState<string | null>(null);
  const [ankiTsv, setAnkiTsv] = useState<string | null>(null);
  const [ankiPreview, setAnkiPreview] = useState<AnkiImportResult | null>(null);
  const [ankiSaved, setAnkiSaved] = useState<AnkiImportResult | null>(null);
  const genController = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void libraryJson<{ documents: LibraryDocument[] }>(`?course_id=${encodeURIComponent(courseId)}`, {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]),
    }).then(({ documents }) => {
      const list = Array.isArray(documents) ? documents : [];
      const eligible: SelectableSource[] = [];
      for (const doc of list) {
        if (!doc.available) continue;
        if (doc.kind === "pdf") {
          const indexed = doc.revisions.find((rev) => rev.text_indexed);
          if (indexed) {
            eligible.push({
              key: `rev:${indexed.id}`,
              label: doc.name,
              request: { kind: "revision", document_id: doc.id, revision_id: indexed.id },
            });
          }
        } else {
          eligible.push({
            key: `mat:${doc.id}`,
            label: doc.name,
            request: { kind: "material", document_id: doc.id },
          });
        }
      }
      setSources(eligible);
      setSelectedSources(eligible.slice(0, 3).map((item) => item.key));
    }).catch(() => {
      if (!controller.signal.aborted) setSources([]);
    });
    return () => {
      controller.abort();
      genController.current?.abort();
    };
  }, [courseId]);

  function toggleSource(key: string) {
    setSelectedSources((current) =>
      current.includes(key) ? current.filter((item) => item !== key) : [...current, key].slice(0, 8),
    );
  }

  function toggleKind(kind: StudyDraftKind) {
    setSelectedKinds((current) =>
      current.includes(kind) ? current.filter((item) => item !== kind) : [...current, kind],
    );
  }

  async function generateDrafts() {
    if (generating || !selectedSources.length || !selectedKinds.length) return;
    const picked = sources.filter((item) => selectedSources.includes(item.key)).map((item) => item.request);
    const controller = new AbortController();
    genController.current = controller;
    setGenerating(true);
    setGenError(null);
    setResult(null);
    try {
      const response = await fetchStudy("/generate", studyGenerateResponse, {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(95_000)]),
        method: "POST",
        body: {
          course_id: courseId,
          sources: picked,
          kinds: selectedKinds,
          language,
          max_items: 6,
        },
      });
      setResult(response);
    } catch (error) {
      if (!controller.signal.aborted) {
        if (error instanceof StudyRequestError && error.status === 503) {
          setGenError(tx("Configure a local AI model in Settings before generating study drafts."));
        } else {
          setGenError(tx("Study drafts could not be generated right now. Check local AI and indexed sources."));
        }
      }
    } finally {
      if (genController.current === controller) {
        genController.current = null;
        setGenerating(false);
      }
    }
  }

  async function saveDraftCard(draft: StudyDraftItem, index: number) {
    if (savingDraft !== null || (draft.content.kind !== "flashcard" && draft.content.kind !== "quiz")) return;
    setSavingDraft(index);
    setGenError(null);
    try {
      const saved = await fetchStudy("/cards", studyCard, {
        signal: AbortSignal.timeout(20_000),
        method: "POST",
        body: { course_id: courseId, source: draft.source, content: draft.content },
      });
      onCardSaved(saved);
      setResult((prev) => prev ? { ...prev, drafts: prev.drafts.filter((_, i) => i !== index) } : prev);
    } catch {
      setGenError(tx("The study card could not be saved. Check its source and try again."));
    } finally {
      setSavingDraft(null);
    }
  }

  async function exportAnki() {
    setAnkiError(null);
    try {
      const response = await fetch(`/api/study/anki/export?course_id=${encodeURIComponent(courseId)}`, {
        cache: "no-store",
        credentials: "same-origin",
        redirect: "error",
      });
      if (!response.ok) throw new Error("Export failed");
      const blob = new Blob([await response.text()], { type: "text/tab-separated-values;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "unilens-study.txt";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setAnkiError(tx("Anki export could not be prepared right now."));
    }
  }

  async function previewAnkiFile(file: File | undefined) {
    if (!file) return;
    setAnkiError(null);
    setAnkiPreview(null);
    setAnkiSaved(null);
    const anchor = activeCards[0]?.source;
    if (!anchor) {
      setAnkiError(tx("Save at least one cited study card in this module before importing Anki notes."));
      return;
    }
    if (file.size > ankiMaxImportBytes) {
      setAnkiError(tx("Choose an Anki text file up to 512 KB."));
      return;
    }
    setAnkiBusy(true);
    try {
      const tsv = await file.text();
      setAnkiTsv(tsv);
      const preview = await fetchStudy("/anki/import", ankiImportResponse, {
        signal: AbortSignal.timeout(20_000),
        method: "POST",
        body: { course_id: courseId, tsv, default_source: anchor, dry_run: true },
      });
      setAnkiPreview(preview);
    } catch {
      setAnkiTsv(null);
      setAnkiError(tx("The Anki file could not be read. Export plain-text TSV notes from Anki and retry."));
    } finally {
      setAnkiBusy(false);
    }
  }

  async function confirmAnkiImport() {
    const anchor = activeCards[0]?.source;
    if (!ankiTsv || !anchor || ankiBusy) return;
    setAnkiBusy(true);
    setAnkiError(null);
    try {
      const saved = await fetchStudy("/anki/import", ankiImportResponse, {
        signal: AbortSignal.timeout(30_000),
        method: "POST",
        body: { course_id: courseId, tsv: ankiTsv, default_source: anchor, dry_run: false },
      });
      for (const card of saved.cards ?? []) onCardSaved(card);
      setAnkiSaved(saved);
      setAnkiPreview(null);
      setAnkiTsv(null);
    } catch {
      setAnkiError(tx("Anki cards could not be imported right now."));
    } finally {
      setAnkiBusy(false);
    }
  }

  return (
    <section className="study-panel" aria-labelledby="study-studio-heading">
      <h2 id="study-studio-heading">{tx("Study Studio")}</h2>
      <p className="muted small">{tx("Generate cited study drafts from indexed module sources. Drafts are never saved until you approve them.")}</p>

      {sources.length > 0 ? (
        <div className="study-form">
          <fieldset className="study-choice-list">
            <legend>{tx("Selected module sources")}</legend>
            {sources.map((item) => (
              <label key={item.key}>
                <input type="checkbox" checked={selectedSources.includes(item.key)} onChange={() => toggleSource(item.key)} disabled={generating} />
                <span>{item.label}</span>
              </label>
            ))}
          </fieldset>
          <fieldset className="study-choice-list">
            <legend>{tx("Draft formats")}</legend>
            {draftKindOptions.map((option) => (
              <label key={option.id}>
                <input type="checkbox" checked={selectedKinds.includes(option.id)} onChange={() => toggleKind(option.id)} disabled={generating} />
                <span>{tx(option.label)}</span>
              </label>
            ))}
          </fieldset>
          <div className="field-row study-buttons">
            <button type="button" className="primary" disabled={generating || !selectedSources.length || !selectedKinds.length} onClick={() => void generateDrafts()}>
              {tx(generating ? "Generating study drafts…" : "Generate study drafts")}
            </button>
            {generating && (
              <button type="button" className="secondary" onClick={() => genController.current?.abort()}>
                {tx("Cancel")}
              </button>
            )}
          </div>
        </div>
      ) : (
        <p className="muted small">{tx("Index a PDF or save course material in Library to generate study drafts.")}</p>
      )}

      {genError && <p role="alert" className="warning-text">{genError}</p>}

      {result && (
        <div>
          <p role="status" className="muted small">
            {tx("Drafts ready ({0}). Duplicates skipped ({1}). Ungrounded dropped ({2}).", result.drafts.length, result.skipped_duplicates, result.dropped_ungrounded)}
          </p>
          {result.drafts.length > 0 && (
            <ul className="study-card-list">
              {result.drafts.map((draft, index) => (
                <li key={`${draft.content.kind}-${index}`}>
                  <p className="muted small">{draft.content.topic} · {tx(draftKindOptions.find((k) => k.id === draft.content.kind)?.label ?? "Flashcard")}</p>
                  {draft.content.kind === "flashcard" && <>
                    <h3 className="library-transcript">{draft.content.prompt}</h3>
                    <p className="library-transcript">{draft.content.answer}</p>
                  </>}
                  {draft.content.kind === "quiz" && <>
                    <h3 className="library-transcript">{draft.content.prompt}</h3>
                    <p className="small">{tx("Correct choice · {0}", draft.content.choices[draft.content.correct_choice])}</p>
                  </>}
                  {draft.content.kind === "summary" && <>
                    <h3 className="library-transcript">{draft.content.title}</h3>
                    <p className="library-transcript">{draft.content.summary}</p>
                  </>}
                  {draft.content.kind === "glossary" && <>
                    <h3 className="library-transcript">{draft.content.term}</h3>
                    <p className="library-transcript">{draft.content.definition}</p>
                  </>}
                  <p className="small muted">{draft.source.name}{draft.source.page === null ? tx(" · Pasted text") : tx(" · Page {0}", draft.source.page)}</p>
                  <div className="field-row study-buttons">
                    {(draft.content.kind === "flashcard" || draft.content.kind === "quiz") && (
                      <button type="button" className="primary" disabled={savingDraft !== null} onClick={() => void saveDraftCard(draft, index)}>
                        {tx("Save study card")}
                      </button>
                    )}
                    <button type="button" className="text-button" onClick={() => openCitation({
                      documentId: draft.source.document_id, revisionId: draft.source.revision_id,
                      page: draft.source.page, savedIndex: draft.source.saved_index,
                    })}>
                      {tx(draft.source.page === null ? "Read cited excerpt" : "Read cited page")}
                    </button>
                    <button type="button" className="text-button" onClick={() => setResult((prev) => prev ? { ...prev, drafts: prev.drafts.filter((_, i) => i !== index) } : prev)}>
                      {tx("Dismiss")}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="study-form">
        <div className="field-row study-buttons">
          <button type="button" className="secondary" disabled={activeCards.length === 0} onClick={() => void exportAnki()}>
            {tx("Export Anki TSV")}
          </button>
        </div>
        <label>
          {tx("Import Anki TSV")}
          <input type="file" accept=".txt,.tsv,text/tab-separated-values,text/plain" disabled={ankiBusy}
            onChange={(event) => { void previewAnkiFile(event.target.files?.[0]); event.target.value = ""; }} />
        </label>
      </div>
      {ankiError && <p role="alert" className="warning-text">{ankiError}</p>}
      {ankiPreview && (
        <div role="status">
          <p>{tx("Anki preview: {0} new cards, {1} duplicates skipped, {2} over limit.", ankiPreview.preview?.length ?? 0, ankiPreview.skipped_duplicates, ankiPreview.skipped_limit)}</p>
          <div className="field-row study-buttons">
            <button type="button" className="primary" disabled={ankiBusy || !(ankiPreview.preview?.length)} onClick={() => void confirmAnkiImport()}>
              {tx("Confirm Anki import")}
            </button>
            <button type="button" className="text-button" onClick={() => { setAnkiPreview(null); setAnkiTsv(null); }}>
              {tx("Cancel")}
            </button>
          </div>
        </div>
      )}
      {ankiSaved && (
        <p role="status">{tx("Imported {0} Anki cards. Duplicates skipped ({1}).", ankiSaved.imported, ankiSaved.skipped_duplicates)}</p>
      )}
    </section>
  );
}
