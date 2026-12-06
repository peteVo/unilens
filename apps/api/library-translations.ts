import { Hono, type Context } from "hono";
import { z } from "zod";
import { annotationPage } from "../../packages/core/annotations";
import { libraryTextPageChars } from "../../packages/core/library-text";
import { libraryVisualPngBytes } from "../../packages/core/library-visual";
import {
  libraryTranslationJobLimit,
  libraryTranslationOutputChars,
  type LibraryPageTranslation,
  type LibraryPageOcr,
  type LibraryTranslationRequest,
} from "../../packages/core/library-translation";
import { OllamaCloudStatusError } from "../../packages/core/local-ollama";
import { normalizeSearch } from "../../packages/core/search";
import type { GroundedProvider } from "./grounded-provider";
import { isBoundedPng } from "./library-png";
import {
  translateLibraryPage,
  type GlossaryEntry,
  type TranslationMemoryEntry,
} from "./page-translator";
import { LocalOcrUnavailable, recognizeTranslationPage } from "./translation-ocr-provider";
import { hash } from "./security";

type Environment = {
  Bindings: { DB: D1Database; LOCAL_AI_MODEL?: string; TRANSLATION_PROVIDER?: GroundedProvider };
  Variables: { user: string };
};
type PageRow = {
  page_count: number;
  source_text: string | null;
  index_partial: number | null;
  ocr_text: string | null;
  ocr_partial: number | null;
  ocr_lease: number | null;
  status: "running" | "ready" | "failed" | null;
  source_hash: string | null;
  source_ocr: number | null;
  lease_until: number | null;
  text: string | null;
  partial: number | null;
  preserved: number | null;
  uncertain: number | null;
};
type PageSnapshot =
  | { code: 400 | 404; error: string }
  | {
      code: 200;
      text: string;
      digest: string;
      sourceCheck: string;
      ocr: boolean;
      running: boolean;
      translation: LibraryPageTranslation;
    };

const idInput = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/);
const language = z.enum(["en", "de", "vi"]);
const requestInput = z.object({
  page: annotationPage,
  source_language: language,
  target_language: language,
}).refine(({ source_language, target_language }) => source_language !== target_language);
const queryInput = z.object({
  page: z.string().regex(/^[1-9]\d{0,2}$/).transform(Number),
  source_language: language,
  target_language: language,
}).pipe(requestInput);
const translationOutput = z.object({
  text: z.string().min(1).max(libraryTranslationOutputChars).refine((value) => !!value.trim()),
  partial: z.boolean(),
  preserved: z.boolean(),
  uncertain: z.boolean(),
});
const ocrInput = z.object({
  page: annotationPage,
  png_base64: z.string().min(1).max(4 * Math.ceil(libraryVisualPngBytes / 3)),
});
const leaseMs = 125_000;
const ocrPageQuota = 200;

const selectableText = "json_extract(p.value,'$.text')";
const indexed = `length(trim(${selectableText}))>0`;
const pageSource = `FROM library_revisions r
  LEFT JOIN library_revision_text t ON t.revision_id=r.id
  LEFT JOIN json_each(t.pages) p ON json_extract(p.value,'$.page')=?3
  LEFT JOIN library_page_ocr o ON o.revision_id=r.id AND o.user_id=r.user_id AND o.page=?3`;
const samePageSource = `
  SELECT 1 ${pageSource}
  WHERE r.id=?1 AND r.user_id=?2 AND r.state='ready' AND ?3<=r.page_count
    AND CASE WHEN ${indexed} THEN 'indexed:'||${selectableText} ELSE 'ocr-v1:'||o.text END=?6
`;
const emptyOwnedPage = `
  SELECT 1 ${pageSource}
  WHERE r.id=?1 AND r.user_id=?2 AND r.state='ready' AND ?3<=r.page_count
    AND NOT COALESCE(${indexed},0)
`;
const jobKey = "revision_id=?1 AND user_id=?2 AND page=?3 AND source_language=?4 AND target_language=?5";

function jobParameters(revision: string, user: string, input: LibraryTranslationRequest) {
  return [revision, user, input.page, input.source_language, input.target_language] as const;
}

function usableText(text: string | null) {
  return typeof text === "string" && text.length <= libraryTextPageChars && text.trim() ? text : "";
}

async function readPage(c: Context<Environment>, revision: string, input: LibraryTranslationRequest): Promise<PageSnapshot> {
  const row = await c.env.DB.prepare(
    `SELECT r.page_count,${selectableText} AS source_text,t.partial AS index_partial,
            o.text AS ocr_text,o.partial AS ocr_partial,o.lease_until AS ocr_lease,
            j.status,j.source_hash,j.source_ocr,j.lease_until,j.text,j.partial,j.preserved,j.uncertain
     ${pageSource}
     LEFT JOIN library_page_translations j ON j.revision_id=r.id AND j.user_id=r.user_id
       AND j.page=?3 AND j.source_language=?4 AND j.target_language=?5
     WHERE r.id=?1 AND r.user_id=?2 AND r.state='ready'`,
  ).bind(...jobParameters(revision, c.get("user"), input)).first<PageRow>();
  if (!row) return { code: 404, error: "PDF revision not found." };
  if (input.page > row.page_count) return { code: 400, error: "The selected page is outside this PDF revision." };
  const selectable = usableText(row.source_text);
  const text = selectable || usableText(row.ocr_text);
  const ocr = !!text && !selectable;
  const sourceCheck = (ocr ? "ocr-v1:" : "indexed:") + text;
  const digest = text ? await hash(ocr ? sourceCheck : text) : "";
  const now = Date.now();
  const running = row.status === "running" && (row.lease_until ?? 0) > now;
  const partial = ocr ? !!row.ocr_partial : !!row.index_partial;
  let translation: LibraryPageTranslation;
  if (!digest) translation = { ...input, status: (row.ocr_lease ?? 0) > now ? "running" : "unavailable" };
  else if (!row.status) translation = { ...input, status: "untranslated" };
  else if (row.source_hash !== digest || !!row.source_ocr !== ocr) translation = { ...input, status: "stale" };
  else if (row.status === "ready" && row.text) {
    translation = {
      ...input, status: "ready", text: row.text, partial: !!row.partial || partial,
      preserved: !!row.preserved, uncertain: ocr || !!row.uncertain,
      ...(ocr ? { ocr: true } : {}),
    };
  } else translation = { ...input, status: running ? "running" : "failed" };
  return { code: 200, text, digest, sourceCheck, ocr, running, translation };
}

const languagePair = z.object({
  source_language: language,
  target_language: language,
}).refine(({ source_language, target_language }) => source_language !== target_language);
const batchInput = z.object({
  source_language: language,
  target_language: language,
  pages: z.array(annotationPage).min(1).max(20).optional(),
  max_pages: z.number().int().min(1).max(8).default(4),
}).refine(({ source_language, target_language }) => source_language !== target_language);
const glossaryUpsertInput = z.object({
  source_language: language,
  target_language: language,
  source_term: z.string().trim().min(1).max(120),
  target_term: z.string().trim().min(1).max(200),
}).refine(({ source_language, target_language }) => source_language !== target_language);
const glossaryLimit = 200;
const memoryLoadLimit = 2000;

async function findRevisionCourse(db: D1Database, user: string, revision: string) {
  return db.prepare(
    "SELECT id,course_id,page_count FROM library_revisions WHERE id=? AND user_id=? AND state='ready'",
  ).bind(revision, user).first<{ id: string; course_id: string; page_count: number }>();
}

async function loadCourseTranslationContext(
  db: D1Database,
  user: string,
  courseId: string,
  sourceLanguage: string,
  targetLanguage: string,
) {
  const [glossaryRows, memoryRows] = await Promise.all([
    db.prepare(
      `SELECT source_term,target_term FROM translation_glossary
       WHERE user_id=? AND course_id=? AND source_language=? AND target_language=?
       ORDER BY updated_at DESC,id LIMIT ?`,
    ).bind(user, courseId, sourceLanguage, targetLanguage, glossaryLimit).all<GlossaryEntry>(),
    db.prepare(
      `SELECT source_text,target_text,uncertain FROM translation_memory
       WHERE user_id=? AND course_id=? AND source_language=? AND target_language=?
       ORDER BY updated_at DESC LIMIT ?`,
    ).bind(user, courseId, sourceLanguage, targetLanguage, memoryLoadLimit)
      .all<{ source_text: string; target_text: string; uncertain: number }>(),
  ]);
  const memory = new Map<string, TranslationMemoryEntry>();
  for (const row of memoryRows.results) {
    memory.set(row.source_text, { target_text: row.target_text, uncertain: row.uncertain === 1 });
  }
  return { glossary: glossaryRows.results, memory };
}

async function saveTranslationMemory(
  db: D1Database,
  user: string,
  courseId: string,
  sourceLanguage: string,
  targetLanguage: string,
  entries: { source_text: string; target_text: string; uncertain: boolean }[],
) {
  if (!entries.length) return;
  const now = new Date().toISOString();
  const writes: D1PreparedStatement[] = [];
  for (const entry of entries.slice(0, 96)) {
    if (!entry.source_text.trim() || entry.source_text.length > 1200 ||
        !entry.target_text.trim() || entry.target_text.length > 4000) continue;
    const unitHash = await hash(entry.source_text);
    writes.push(
      db.prepare(
        `INSERT INTO translation_memory
          (user_id,course_id,source_language,target_language,unit_hash,source_text,target_text,uncertain,updated_at)
         VALUES (?,?,?,?,?,?,?,?,?)
         ON CONFLICT(user_id,course_id,source_language,target_language,unit_hash)
         DO UPDATE SET target_text=excluded.target_text,uncertain=excluded.uncertain,updated_at=excluded.updated_at`,
      ).bind(
        user, courseId, sourceLanguage, targetLanguage, unitHash,
        entry.source_text, entry.target_text, Number(entry.uncertain), now,
      ),
    );
  }
  for (let offset = 0; offset < writes.length; offset += 40) {
    await db.batch(writes.slice(offset, offset + 40));
  }
  if (writes.length) {
    await db.prepare(
      `DELETE FROM translation_memory
       WHERE user_id=?1 AND course_id=?2 AND source_language=?3 AND target_language=?4
         AND unit_hash NOT IN (
           SELECT unit_hash FROM translation_memory
           WHERE user_id=?1 AND course_id=?2 AND source_language=?3 AND target_language=?4
           ORDER BY updated_at DESC,unit_hash LIMIT ?5
         )`,
    ).bind(user, courseId, sourceLanguage, targetLanguage, memoryLoadLimit).run();
  }
}

async function invalidateMemoryForTerm(
  db: D1Database,
  user: string,
  courseId: string,
  sourceLanguage: string,
  targetLanguage: string,
  normalizedTerm: string,
) {
  const rows = await db.prepare(
    `SELECT unit_hash,source_text FROM translation_memory
     WHERE user_id=? AND course_id=? AND source_language=? AND target_language=?`,
  ).bind(user, courseId, sourceLanguage, targetLanguage)
    .all<{ unit_hash: string; source_text: string }>();
  const staleHashes = rows.results
    .filter((row) => normalizeSearch(row.source_text).includes(normalizedTerm))
    .map((row) => row.unit_hash);
  for (let offset = 0; offset < staleHashes.length; offset += 40) {
    await db.batch(
      staleHashes.slice(offset, offset + 40).map((unitHash) =>
        db.prepare(
          `DELETE FROM translation_memory
           WHERE user_id=? AND course_id=? AND source_language=? AND target_language=? AND unit_hash=?`,
        ).bind(user, courseId, sourceLanguage, targetLanguage, unitHash),
      ),
    );
  }
}

export const libraryTranslations = new Hono<Environment>();

libraryTranslations.get("/:revision/translation", async (c) => {
  const revision = idInput.parse(c.req.param("revision"));
  const input = queryInput.parse(c.req.query());
  const source = await readPage(c, revision, input);
  return source.code === 200
    ? c.json<LibraryPageTranslation>(source.translation)
    : c.json({ error: source.error }, source.code);
});

libraryTranslations.post("/:revision/translation", async (c) => {
  const revision = idInput.parse(c.req.param("revision"));
  const input = requestInput.parse(await c.req.json());
  const source = await readPage(c, revision, input);
  if (source.code !== 200) return c.json({ error: source.error }, source.code);
  if (!source.text || source.translation.status === "ready")
    return c.json<LibraryPageTranslation>(source.translation);
  const running: LibraryPageTranslation = { ...input, status: "running" };
  if (source.running) return c.json<LibraryPageTranslation>(running);
  const model = c.env.LOCAL_AI_MODEL?.trim();
  if (!model && !c.env.TRANSLATION_PROVIDER) return c.json({ error: "The local AI is unavailable." }, 503);
  const signal = c.req.raw.signal;
  if (signal.aborted) return c.json({ error: "Request cancelled." }, 408);

  const db = c.env.DB;
  const user = c.get("user");
  const revisionMeta = await findRevisionCourse(db, user, revision);
  if (!revisionMeta) return c.json({ error: "PDF revision not found." }, 404);
  const context = await loadCourseTranslationContext(
    db, user, revisionMeta.course_id, input.source_language, input.target_language,
  );
  const params = jobParameters(revision, user, input);
  const now = Date.now();
  const token = crypto.randomUUID();
  const claim = await db.prepare(
    `INSERT INTO library_page_translations(
       revision_id,user_id,page,source_language,target_language,source_hash,status,attempt_token,lease_until,source_ocr
     )
     SELECT ?1,?2,?3,?4,?5,?7,'running',?8,?9,?12
     WHERE EXISTS (${samePageSource})
       AND NOT EXISTS (SELECT 1 FROM library_page_translations WHERE user_id=?2 AND lease_until>?10)
       AND NOT EXISTS (SELECT 1 FROM library_page_ocr WHERE user_id=?2 AND lease_until>?10)
       AND (EXISTS (SELECT 1 FROM library_page_translations WHERE ${jobKey})
            OR (SELECT COUNT(*) FROM library_page_translations WHERE user_id=?2)<?11)
     ON CONFLICT(revision_id,page,source_language,target_language) DO UPDATE SET
       source_hash=excluded.source_hash,source_ocr=excluded.source_ocr,status='running',attempt_token=excluded.attempt_token,
       lease_until=excluded.lease_until,text='',partial=0,preserved=0,uncertain=0
     WHERE library_page_translations.status<>'ready'
       OR library_page_translations.source_hash<>excluded.source_hash
       OR library_page_translations.source_ocr<>excluded.source_ocr`,
  ).bind(...params, source.sourceCheck, source.digest, token, now + leaseMs, now,
    libraryTranslationJobLimit, Number(source.ocr)).run();
  if (!claim.meta.changes) {
    const latest = await readPage(c, revision, input);
    if (latest.code !== 200) return c.json({ error: latest.error }, latest.code);
    if (latest.running) return c.json<LibraryPageTranslation>(running);
    if (latest.translation.status === "ready" || latest.digest !== source.digest || latest.ocr !== source.ocr)
      return c.json<LibraryPageTranslation>(latest.translation);
    return c.json({ error: "Another translation is running or this account has reached its translation limit." }, 409);
  }

  const release = () => db.prepare(
    `UPDATE library_page_translations SET status='failed',attempt_token=NULL,lease_until=NULL
     WHERE ${jobKey} AND status='running' AND attempt_token=?6`,
  ).bind(...params, token).run();
  let cloudFailure: OllamaCloudStatusError | undefined;
  let published = false;
  let learnedUnits: { source_text: string; target_text: string; uncertain: boolean }[] = [];
  try {
    signal.throwIfAborted();
    const translated = translationOutput.parse(await translateLibraryPage(
      model || "custom", source.text, input.source_language, input.target_language, signal,
      {
        glossary: context.glossary,
        memory: context.memory,
        provider: c.env.TRANSLATION_PROVIDER,
        onTranslatedUnits: (entries) => { learnedUnits = entries; },
      },
    ));
    signal.throwIfAborted();
    const saved = await db.prepare(
      `UPDATE library_page_translations SET status='ready',attempt_token=NULL,lease_until=NULL,
         text=?9,partial=?10,preserved=?11,uncertain=?12
       WHERE ${jobKey} AND status='running' AND attempt_token=?7 AND lease_until>?8
         AND EXISTS (${samePageSource})`,
    ).bind(...params, source.sourceCheck, token, Date.now(), translated.text,
      Number(translated.partial), Number(translated.preserved), Number(translated.uncertain)).run();
    published = !!saved.meta.changes;
    if (published && learnedUnits.length) {
      await saveTranslationMemory(
        db, user, revisionMeta.course_id, input.source_language, input.target_language, learnedUnits,
      );
    }
  } catch (error) {
    if (error instanceof OllamaCloudStatusError) cloudFailure = error;
  }
  if (!published) {
    const failed = await release();
    if (failed.meta.changes && cloudFailure) return c.json({ error: cloudFailure.message }, 503);
  }
  const latest = await readPage(c, revision, input);
  return latest.code === 200
    ? c.json<LibraryPageTranslation>(latest.translation)
    : c.json({ error: latest.error }, latest.code);
});

libraryTranslations.post("/:revision/translation-ocr", async (c) => {
  const revision = idInput.parse(c.req.param("revision"));
  const { page, png_base64 } = ocrInput.parse(await c.req.json());
  const owner = c.get("user");
  const db = c.env.DB;
  const params = [revision, owner, page] as const;
  function readSource() {
    return db.prepare(
      `SELECT r.page_count,${selectableText} AS source_text,o.text AS ocr_text,o.lease_until AS ocr_lease
       ${pageSource}
       WHERE r.id=?1 AND r.user_id=?2 AND r.state='ready'`,
    ).bind(...params).first<Pick<PageRow, "page_count" | "source_text" | "ocr_text" | "ocr_lease">>();
  }
  const source = await readSource();
  if (!source) return c.json({ error: "PDF revision not found." }, 404);
  if (page > source.page_count) return c.json({ error: "The selected page is outside this PDF revision." }, 400);
  if (usableText(source.source_text)) return c.json<LibraryPageOcr>({ page, status: "unavailable" });
  if (usableText(source.ocr_text)) return c.json<LibraryPageOcr>({ page, status: "ready" });
  const now = Date.now();
  if ((source.ocr_lease ?? 0) > now) return c.json<LibraryPageOcr>({ page, status: "running" });
  if (!isBoundedPng(png_base64)) return c.json({ error: "The image must be a valid PNG within the size limits." }, 400);
  const signal = c.req.raw.signal;
  if (signal.aborted) return c.json({ error: "Request cancelled." }, 408);

  const token = crypto.randomUUID();
  const key = "revision_id=?1 AND user_id=?2 AND page=?3";
  const claim = await db.prepare(
    `INSERT INTO library_page_ocr(revision_id,user_id,page,attempt_token,lease_until)
     SELECT ?1,?2,?3,?4,?5 WHERE EXISTS (${emptyOwnedPage})
       AND NOT EXISTS (SELECT 1 FROM library_page_ocr WHERE user_id=?2 AND lease_until>?6)
       AND NOT EXISTS (SELECT 1 FROM library_page_translations WHERE user_id=?2 AND lease_until>?6)
       AND (SELECT COUNT(*) FROM library_page_ocr WHERE lease_until>?6)<2
       AND (EXISTS (SELECT 1 FROM library_page_ocr WHERE ${key})
            OR (SELECT COUNT(*) FROM library_page_ocr WHERE user_id=?2)<?7)
     ON CONFLICT(revision_id,page) DO UPDATE SET attempt_token=excluded.attempt_token,lease_until=excluded.lease_until
     WHERE library_page_ocr.lease_until<=?6`,
  ).bind(...params, token, now + leaseMs, now, ocrPageQuota).run();
  if (!claim.meta.changes) {
    const latest = await readSource();
    if (!latest) return c.json({ error: "PDF revision not found." }, 404);
    if (usableText(latest.source_text)) return c.json<LibraryPageOcr>({ page, status: "unavailable" });
    if (usableText(latest.ocr_text)) return c.json<LibraryPageOcr>({ page, status: "ready" });
    if ((latest.ocr_lease ?? 0) > Date.now()) return c.json<LibraryPageOcr>({ page, status: "running" });
    return c.json({ error: "The OCR job could not start. Another job may be active or the OCR storage limit may have been reached." }, 409);
  }

  try {
    const recognized = await recognizeTranslationPage(png_base64, signal);
    signal.throwIfAborted();
    const saved = await db.prepare(
      `UPDATE library_page_ocr SET text=?6,partial=?7,attempt_token=NULL,lease_until=NULL
       WHERE ${key} AND attempt_token=?4 AND lease_until>?5 AND EXISTS (${emptyOwnedPage})`,
    ).bind(...params, token, Date.now(), recognized.text, Number(recognized.partial)).run();
    if (saved.meta.changes) return c.json<LibraryPageOcr>({ page, status: "ready" });
  } catch (error) {
    if (error instanceof OllamaCloudStatusError || error instanceof LocalOcrUnavailable)
      return c.json({ error: error.message }, 503);
  } finally {
    await db.prepare(`DELETE FROM library_page_ocr WHERE ${key} AND attempt_token=?4`).bind(...params, token).run();
  }
  const latest = await readSource();
  if (!latest) return c.json({ error: "PDF revision not found." }, 404);
  return c.json<LibraryPageOcr>({ page, status: usableText(latest.source_text) ? "unavailable"
    : usableText(latest.ocr_text) ? "ready" : (latest.ocr_lease ?? 0) > Date.now() ? "running" : "failed" });
});

libraryTranslations.get("/:revision/translations/status", async (c) => {
  const revision = idInput.parse(c.req.param("revision"));
  const pair = languagePair.parse(c.req.query());
  const user = c.get("user");
  const db = c.env.DB;
  const meta = await findRevisionCourse(db, user, revision);
  if (!meta) return c.json({ error: "PDF revision not found." }, 404);
  const pages: LibraryPageTranslation[] = [];
  const counts = { ready: 0, untranslated: 0, unavailable: 0, stale: 0, running: 0, failed: 0 };
  for (let page = 1; page <= meta.page_count; page++) {
    const snap = await readPage(c, revision, { page, ...pair });
    if (snap.code !== 200) continue;
    pages.push(snap.translation);
    counts[snap.translation.status]++;
  }
  const [glossaryCount, memoryCount] = await Promise.all([
    db.prepare(
      "SELECT COUNT(*) AS n FROM translation_glossary WHERE user_id=? AND course_id=? AND source_language=? AND target_language=?",
    ).bind(user, meta.course_id, pair.source_language, pair.target_language).first<{ n: number }>(),
    db.prepare(
      "SELECT COUNT(*) AS n FROM translation_memory WHERE user_id=? AND course_id=? AND source_language=? AND target_language=?",
    ).bind(user, meta.course_id, pair.source_language, pair.target_language).first<{ n: number }>(),
  ]);
  return c.json({
    revision_id: revision,
    page_count: meta.page_count,
    ...pair,
    counts,
    glossary_entries: Number(glossaryCount?.n ?? 0),
    memory_entries: Number(memoryCount?.n ?? 0),
    pages,
  });
});

libraryTranslations.post("/:revision/translations/batch", async (c) => {
  const revision = idInput.parse(c.req.param("revision"));
  const input = batchInput.parse(await c.req.json());
  const user = c.get("user");
  const db = c.env.DB;
  const meta = await findRevisionCourse(db, user, revision);
  if (!meta) return c.json({ error: "PDF revision not found." }, 404);
  const model = c.env.LOCAL_AI_MODEL?.trim();
  if (!model && !c.env.TRANSLATION_PROVIDER)
    return c.json({ error: "The local AI is unavailable." }, 503);
  const signal = c.req.raw.signal;
  if (signal.aborted) return c.json({ error: "Request cancelled." }, 408);

  const targetPages = input.pages
    ? [...new Set(input.pages)].filter((p) => p <= meta.page_count).sort((a, b) => a - b)
    : Array.from({ length: meta.page_count }, (_, i) => i + 1);
  const context = await loadCourseTranslationContext(
    db, user, meta.course_id, input.source_language, input.target_language,
  );
  let completed = 0;
  let skipped_ready = 0;
  let skipped_unavailable = 0;
  let failed = 0;
  let blocked = 0;
  let memory_hits = 0;
  let remaining = 0;
  const pageResults: LibraryPageTranslation[] = [];

  for (let idx = 0; idx < targetPages.length; idx++) {
    const page = targetPages[idx];
    if (signal.aborted) {
      remaining += targetPages.length - idx;
      break;
    }
    const req: LibraryTranslationRequest = {
      page,
      source_language: input.source_language,
      target_language: input.target_language,
    };
    const snap = await readPage(c, revision, req);
    if (snap.code !== 200) continue;
    if (snap.translation.status === "ready") {
      skipped_ready++;
      pageResults.push(snap.translation);
      continue;
    }
    if (!snap.text) {
      skipped_unavailable++;
      pageResults.push(snap.translation);
      continue;
    }
    if (completed + failed >= input.max_pages) {
      remaining++;
      continue;
    }
    if (snap.running) {
      blocked++;
      remaining++;
      continue;
    }
    const params = jobParameters(revision, user, req);
    const now = Date.now();
    const token = crypto.randomUUID();
    const claim = await db.prepare(
      `INSERT INTO library_page_translations(
         revision_id,user_id,page,source_language,target_language,source_hash,status,attempt_token,lease_until,source_ocr
       )
       SELECT ?1,?2,?3,?4,?5,?7,'running',?8,?9,?12
       WHERE EXISTS (${samePageSource})
         AND NOT EXISTS (SELECT 1 FROM library_page_translations WHERE user_id=?2 AND lease_until>?10)
         AND NOT EXISTS (SELECT 1 FROM library_page_ocr WHERE user_id=?2 AND lease_until>?10)
         AND (EXISTS (SELECT 1 FROM library_page_translations WHERE ${jobKey})
              OR (SELECT COUNT(*) FROM library_page_translations WHERE user_id=?2)<?11)
       ON CONFLICT(revision_id,page,source_language,target_language) DO UPDATE SET
         source_hash=excluded.source_hash,source_ocr=excluded.source_ocr,status='running',attempt_token=excluded.attempt_token,
         lease_until=excluded.lease_until,text='',partial=0,preserved=0,uncertain=0
       WHERE library_page_translations.status<>'ready'
         OR library_page_translations.source_hash<>excluded.source_hash
         OR library_page_translations.source_ocr<>excluded.source_ocr`,
    ).bind(...params, snap.sourceCheck, snap.digest, token, now + leaseMs, now,
      libraryTranslationJobLimit, Number(snap.ocr)).run();
    if (!claim.meta.changes) {
      blocked++;
      remaining++;
      continue;
    }
    const release = () => db.prepare(
      `UPDATE library_page_translations SET status='failed',attempt_token=NULL,lease_until=NULL
       WHERE ${jobKey} AND status='running' AND attempt_token=?6`,
    ).bind(...params, token).run();
    let published = false;
    let learned: { source_text: string; target_text: string; uncertain: boolean }[] = [];
    try {
      signal.throwIfAborted();
      const rawResult = await translateLibraryPage(
        model || "custom", snap.text, req.source_language, req.target_language, signal,
        {
          glossary: context.glossary,
          memory: context.memory,
          provider: c.env.TRANSLATION_PROVIDER,
          onTranslatedUnits: (entries) => { learned = entries; },
        },
      );
      memory_hits += "memoryHits" in rawResult ? (rawResult.memoryHits ?? 0) : 0;
      const translated = translationOutput.parse(rawResult);
      signal.throwIfAborted();
      const saved = await db.prepare(
        `UPDATE library_page_translations SET status='ready',attempt_token=NULL,lease_until=NULL,
           text=?9,partial=?10,preserved=?11,uncertain=?12
         WHERE ${jobKey} AND status='running' AND attempt_token=?7 AND lease_until>?8
           AND EXISTS (${samePageSource})`,
      ).bind(...params, snap.sourceCheck, token, Date.now(), translated.text,
        Number(translated.partial), Number(translated.preserved), Number(translated.uncertain)).run();
      published = !!saved.meta.changes;
      if (published && learned.length) {
        await saveTranslationMemory(db, user, meta.course_id, req.source_language, req.target_language, learned);
        for (const entry of learned) {
          context.memory.set(entry.source_text, { target_text: entry.target_text, uncertain: entry.uncertain });
        }
      }
    } catch (error) {
      if (!published) await release();
      if (error instanceof OllamaCloudStatusError) return c.json({ error: error.message }, 503);
      if (error instanceof Error && error.name === "WorkspaceStorageFullError") throw error;
      if (signal.aborted) {
        remaining += targetPages.length - idx;
        break;
      }
    }
    if (!published) {
      await release();
      failed++;
    } else {
      completed++;
    }
    const latest = await readPage(c, revision, req);
    if (latest.code === 200) pageResults.push(latest.translation);
  }

  if (completed === 0 && failed === 0 && blocked > 0 && !signal.aborted) {
    return c.json({ error: "Another translation is running or this account has reached its translation limit." }, 409);
  }

  return c.json({
    revision_id: revision,
    source_language: input.source_language,
    target_language: input.target_language,
    completed,
    skipped_ready,
    skipped_unavailable,
    failed,
    remaining,
    memory_hits,
    cancelled: signal.aborted,
    pages: pageResults,
  });
});

libraryTranslations.get("/:revision/translations/glossary", async (c) => {
  const revision = idInput.parse(c.req.param("revision"));
  const pair = languagePair.parse(c.req.query());
  const user = c.get("user");
  const db = c.env.DB;
  const meta = await findRevisionCourse(db, user, revision);
  if (!meta) return c.json({ error: "PDF revision not found." }, 404);
  const { results } = await db.prepare(
    `SELECT id,source_language,target_language,source_term,target_term,updated_at
     FROM translation_glossary
     WHERE user_id=? AND course_id=? AND source_language=? AND target_language=?
     ORDER BY source_term,id LIMIT ?`,
  ).bind(user, meta.course_id, pair.source_language, pair.target_language, glossaryLimit).all();
  return c.json({ entries: results });
});

libraryTranslations.put("/:revision/translations/glossary", async (c) => {
  const revision = idInput.parse(c.req.param("revision"));
  const input = glossaryUpsertInput.parse(await c.req.json());
  const user = c.get("user");
  const db = c.env.DB;
  const meta = await findRevisionCourse(db, user, revision);
  if (!meta) return c.json({ error: "PDF revision not found." }, 404);
  const normalized = normalizeSearch(input.source_term).trim().slice(0, 120);
  if (!normalized) return c.json({ error: "Glossary term is empty." }, 400);
  const existing = await db.prepare(
    `SELECT id FROM translation_glossary
     WHERE user_id=? AND course_id=? AND source_language=? AND target_language=? AND normalized_source=?`,
  ).bind(user, meta.course_id, input.source_language, input.target_language, normalized).first<{ id: string }>();
  if (!existing) {
    const count = await db.prepare(
      `SELECT COUNT(*) AS n FROM translation_glossary
       WHERE user_id=? AND course_id=? AND source_language=? AND target_language=?`,
    ).bind(user, meta.course_id, input.source_language, input.target_language).first<{ n: number }>();
    if (Number(count?.n ?? 0) >= glossaryLimit)
      return c.json({ error: "Glossary limit reached for this module." }, 409);
  }
  const id = existing?.id ?? crypto.randomUUID();
  const now = new Date().toISOString();
  const saved = await db.prepare(
    `INSERT INTO translation_glossary
      (id,user_id,course_id,source_language,target_language,source_term,target_term,normalized_source,updated_at)
     VALUES (?,?,?,?,?,?,?,?,?)
     ON CONFLICT(user_id,course_id,source_language,target_language,normalized_source)
     DO UPDATE SET source_term=excluded.source_term,target_term=excluded.target_term,updated_at=excluded.updated_at
     RETURNING id`,
  ).bind(
    id, user, meta.course_id, input.source_language, input.target_language,
    input.source_term, input.target_term, normalized, now,
  ).first<{ id: string }>();
  await invalidateMemoryForTerm(
    db, user, meta.course_id, input.source_language, input.target_language, normalized,
  );
  return c.json({
    id: saved?.id ?? id,
    source_language: input.source_language,
    target_language: input.target_language,
    source_term: input.source_term,
    target_term: input.target_term,
    updated_at: now,
  }, existing ? 200 : 201);
});

libraryTranslations.delete("/:revision/translations/glossary/:id", async (c) => {
  const revision = idInput.parse(c.req.param("revision"));
  const entryId = z.string().uuid().parse(c.req.param("id"));
  const user = c.get("user");
  const db = c.env.DB;
  const meta = await findRevisionCourse(db, user, revision);
  if (!meta) return c.json({ error: "PDF revision not found." }, 404);
  const removed = await db.prepare(
    `DELETE FROM translation_glossary WHERE id=? AND user_id=? AND course_id=?
     RETURNING source_language,target_language,normalized_source`,
  ).bind(entryId, user, meta.course_id)
    .first<{ source_language: string; target_language: string; normalized_source: string }>();
  if (!removed) return c.json({ error: "Glossary entry not found." }, 404);
  await invalidateMemoryForTerm(
    db, user, meta.course_id, removed.source_language, removed.target_language, removed.normalized_source,
  );
  return c.json({ ok: true });
});
