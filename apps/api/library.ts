import { Hono } from "hono";
import { z } from "zod";
import { itemInput } from "../../packages/core/index";
import type { DocumentPage } from "../../packages/core/deadlines";
import {
  libraryMaxPdfBytes,
  libraryMaxPdfPages,
  libraryPartBytes,
  type LibraryDocument,
  type LibraryFileStore,
  type LibraryMaterialPage,
  type LibraryRevision,
  type LibraryUpload,
} from "../../packages/core/library";
import { availableMaterial } from "../../packages/core/materials";
import { verifyLegacyOriginal } from "./library-legacy-integrity";
import { libraryAnnotations } from "./library-annotations";
import { libraryContext } from "./library-context";
import { libraryText } from "./library-text";
import { libraryTranslations } from "./library-translations";
import { libraryVisual } from "./library-visual";

type Environment = {
  Bindings: {
    DB: D1Database;
    LIBRARY_FILES?: LibraryFileStore;
    LOCAL_AI_MODEL?: string;
    LOCAL_AI_VISION_MODEL?: string;
  };
  Variables: { user: string; workspaceSession?: true };
};
type DocumentSource = Omit<LibraryDocument, "kind" | "available" | "revisions">;
type PartContent = Uint8Array | number[];
type DocumentRevisionRow = DocumentSource &
  Pick<LibraryRevision, "sha256" | "byte_length" | "page_count"> & {
    revision_id: string;
    revision_created_at: string;
    revision_name: string;
    revision_source_url: string;
    text_indexed: number;
    text_partial: number | null;
  };

const resourceId = z.string().min(1).max(100);
const partIndex = z
  .string()
  .regex(/^(0|[1-9]\d?)$/)
  .transform(Number)
  .pipe(z.number().max(Math.ceil(libraryMaxPdfBytes / libraryPartBytes) - 1));
const materialIndex = z
  .string()
  .regex(/^[1-9]\d{0,2}$/)
  .transform(Number)
  .pipe(z.number().max(libraryMaxPdfPages));
const originalPage = z.union([
  z.literal("text").transform(() => null),
  z.string().regex(/^[1-9]\d{0,3}$/).transform(Number).pipe(z.number().max(2000)),
]);
const uploadInput = z.object({
  course_id: resourceId,
  document_id: resourceId.optional(),
  name: z.string().trim().min(1).max(250),
  source_url: itemInput.shape.source_url.refine((value) => value.length <= 4000),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  byte_length: z.number().int().min(1).max(libraryMaxPdfBytes),
  page_count: z.number().int().min(1).max(libraryMaxPdfPages),
});

export const library = new Hono<Environment>();
library.route("/revisions", libraryAnnotations);
library.route("/revisions", libraryContext);
library.route("/revisions", libraryTranslations);
library.route("/", libraryText);
library.route("/", libraryVisual);

function partSize(total: number, part: number) {
  return Math.max(0, Math.min(libraryPartBytes, total - part * libraryPartBytes));
}

function uploadStatus(revision: LibraryUpload): LibraryUpload {
  const { document_id, revision_id, state } = revision;
  return { document_id, revision_id, state };
}

function findRevision(db: D1Database, user: string, revision: string) {
  return db.prepare(
    "SELECT id AS revision_id,document_id,state,byte_length,sha256 FROM library_revisions WHERE user_id=? AND id=?",
  ).bind(user, revision).first<LibraryUpload & Pick<LibraryRevision, "byte_length" | "sha256">>();
}

function deleteEmptyDocuments(db: D1Database, user: string) {
  return db.prepare(
    "DELETE FROM library_documents WHERE user_id=? AND NOT EXISTS (SELECT 1 FROM library_revisions WHERE document_id=library_documents.id)",
  ).bind(user);
}

function ownedCourse(db: D1Database, user: string, course: string) {
  return db.prepare("SELECT id FROM courses WHERE id=? AND user_id=?")
    .bind(course, user).first();
}

async function readPart(
  db: D1Database,
  user: string,
  revision: string,
  index: number,
  readyOnly = false,
  files?: LibraryFileStore,
) {
  const row = await db.prepare(
    `SELECT p.content FROM library_parts p JOIN library_revisions r ON r.id=p.revision_id
     WHERE r.user_id=? AND r.id=? AND p.part_index=? AND (?=0 OR r.state='ready')`,
  ).bind(user, revision, index, Number(readyOnly)).first<{ content: PartContent }>();
  if (row || !files) return row;
  const meta = await db.prepare(
    "SELECT sha256,byte_length FROM library_revisions WHERE user_id=? AND id=? AND state='ready'",
  ).bind(user, revision).first<Pick<LibraryRevision, "sha256" | "byte_length">>();
  if (!meta) return null;
  const length = partSize(meta.byte_length, index);
  if (!length) return null;
  const content = await files.readRange(meta.sha256, index * libraryPartBytes, length, meta.byte_length);
  return content ? { content } : null;
}

export async function pruneUnreferencedManagedFiles(
  db: D1Database,
  files: LibraryFileStore | undefined,
  hashes: Iterable<string>,
) {
  if (!files) return;
  for (const sha256 of new Set(hashes)) {
    // Retain managed files referenced by either ready or in-flight uploading revisions.
    const referenced = await db.prepare(
      "SELECT 1 FROM library_revisions WHERE sha256=? LIMIT 1",
    ).bind(sha256).first();
    if (!referenced) await files.delete(sha256).catch(() => undefined);
  }
}

library.get("/", async (c) => {
  const user = c.get("user");
  const db = c.env.DB;
  const course = resourceId.parse(c.req.query("course_id"));
  if (!(await ownedCourse(db, user, course)))
    return c.json({ error: "Course not found" }, 404);
  const [pdfs, materials] = await Promise.all([
    db.prepare(
      `SELECT d.id,d.course_id,d.name,d.source_url,d.created_at,
              r.id AS revision_id,r.sha256,r.byte_length,r.page_count,r.created_at AS revision_created_at,
              r.name AS revision_name,r.source_url AS revision_source_url,
              t.revision_id IS NOT NULL AS text_indexed,t.partial AS text_partial
       FROM library_documents d
       JOIN library_revisions r ON r.document_id=d.id AND r.state='ready'
       LEFT JOIN library_revision_text t ON t.revision_id=r.id
       WHERE d.user_id=? AND d.course_id=?
       ORDER BY r.created_at DESC,r.id DESC`,
    ).bind(user, course).all<DocumentRevisionRow>(),
    db.prepare(
      `SELECT id,course_id,name,source_url,created_at,${availableMaterial} AS available,
         CASE WHEN managed=1 THEN (
           SELECT CASE WHEN COUNT(DISTINCT f.file_hash)=1 THEN MIN(f.file_hash) END
           FROM material_files f
           JOIN sources s ON s.id=f.source_id AND s.user_id=f.user_id AND s.kind='folder'
           WHERE f.user_id=materials.user_id AND f.state='available'
             AND (f.material_id=materials.id OR EXISTS (
               SELECT 1 FROM json_each(f.material_ids) WHERE value=materials.id
             ))
         ) END AS mapped_sha256
       FROM materials WHERE user_id=? AND course_id=?`,
    ).bind(user, course).all<Omit<DocumentSource, "mapped_sha256"> & {
      available: number;
      mapped_sha256: string | null;
    }>(),
  ]);
  const documents = new Map<string, LibraryDocument>();
  for (const pdf of pdfs.results) {
    let document = documents.get(pdf.id);
    if (!document) {
      document = {
        id: pdf.id,
        course_id: pdf.course_id,
        name: pdf.name,
        source_url: pdf.source_url,
        created_at: pdf.created_at,
        kind: "pdf",
        available: true,
        revisions: [],
      };
      documents.set(pdf.id, document);
    }
    document.revisions.push({
      id: pdf.revision_id,
      sha256: pdf.sha256,
      byte_length: pdf.byte_length,
      page_count: pdf.page_count,
      created_at: pdf.revision_created_at,
      name: pdf.revision_name,
      source_url: pdf.revision_source_url,
      text_indexed: Boolean(pdf.text_indexed),
      text_partial: Boolean(pdf.text_partial),
    });
  }
  const entries = [
    ...documents.values(),
    ...materials.results.map(({ mapped_sha256, ...entry }): LibraryDocument => ({
      ...entry,
      kind: "material",
      available: Boolean(entry.available),
      ...(/^[0-9a-f]{64}$/.test(mapped_sha256 ?? "") && { mapped_sha256: mapped_sha256! }),
      revisions: [],
    })),
  ].sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id));
  return c.json({ documents: entries });
});

library.get("/materials/:id/pages", async (c) => {
  const user = c.get("user");
  const db = c.env.DB;
  const id = resourceId.parse(c.req.param("id"));
  const original = c.req.query("original_page");
  type StoredPage = { position: number; page_count: number; page: string | null };
  let row: StoredPage | null;
  if (original === undefined) {
    const index = materialIndex.parse(c.req.query("index") ?? "1");
    row = await db.prepare(
      "SELECT ? AS position,json_array_length(pages) AS page_count,json_extract(pages,?) AS page FROM materials WHERE user_id=? AND id=?",
    ).bind(index, `$[${index - 1}]`, user, id).first<StoredPage>();
  } else {
    const page = originalPage.parse(original);
    row = await db.prepare(
      `SELECT p.key+1 AS position,json_array_length(m.pages) AS page_count,p.value AS page
       FROM materials m JOIN json_each(m.pages) p
       WHERE m.user_id=? AND m.id=? AND json_extract(p.value,'$.page') IS ?
       ORDER BY p.key LIMIT 1`,
    ).bind(user, id, page).first<StoredPage>();
  }
  if (!row?.page) return c.json({ error: "Material page not found" }, 404);
  const result: LibraryMaterialPage = {
    index: row.position,
    page_count: row.page_count,
    page: JSON.parse(row.page) as DocumentPage,
  };
  return c.json(result);
});

library.post("/uploads", async (c) => {
  const input = uploadInput.parse(await c.req.json());
  const user = c.get("user");
  const db = c.env.DB;
  if (!(await ownedCourse(db, user, input.course_id)))
    return c.json({ error: "Course not found" }, 404);
  if (input.document_id && !(await db.prepare(
    `SELECT id FROM library_documents WHERE id=? AND user_id=? AND course_id=?
     AND EXISTS (SELECT 1 FROM library_revisions WHERE document_id=library_documents.id AND state='ready')`,
  ).bind(input.document_id, user, input.course_id).first()))
    return c.json({ error: "Document not found" }, 404);

  const now = new Date();
  const cutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const findDuplicate = () => db.prepare(
    `SELECT id AS revision_id,document_id,state,byte_length FROM library_revisions
     WHERE user_id=? AND course_id=? AND sha256=? AND (state='ready' OR created_at>=?)`,
  ).bind(user, input.course_id, input.sha256, cutoff)
    .first<LibraryUpload & Pick<LibraryRevision, "byte_length">>();
  function existingUpload(existing: LibraryUpload & Pick<LibraryRevision, "byte_length">) {
    if (input.document_id && input.document_id !== existing.document_id)
      return c.json({ error: "This PDF belongs to another document in this module." }, 409);
    if (existing.byte_length !== input.byte_length)
      return c.json({ error: "PDF length does not match the existing upload." }, 409);
    return c.json(uploadStatus(existing));
  }
  const existing = await findDuplicate();
  if (existing) return existingUpload(existing);

  const document = input.document_id ?? crypto.randomUUID();
  const revision = crypto.randomUUID();
  const createdAt = now.toISOString();
  const expiredHashes = c.env.LIBRARY_FILES
    ? (await db.prepare(
        "SELECT DISTINCT sha256 FROM library_revisions WHERE user_id=? AND state='uploading' AND created_at<?",
      ).bind(user, cutoff).all<{ sha256: string }>()).results.map((row) => row.sha256)
    : [];
  const changes = [
    db.prepare(
      "DELETE FROM library_revisions WHERE user_id=? AND state='uploading' AND created_at<?",
    ).bind(user, cutoff),
    deleteEmptyDocuments(db, user),
  ];
  if (!input.document_id)
    changes.push(db.prepare(
      "INSERT INTO library_documents (id,user_id,course_id,name,source_url,created_at) VALUES (?,?,?,?,?,?)",
    ).bind(document, user, input.course_id, input.name, input.source_url, createdAt));
  changes.push(db.prepare(
    `INSERT INTO library_revisions
      (id,document_id,user_id,course_id,name,source_url,sha256,byte_length,page_count,created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
  ).bind(revision, document, user, input.course_id, input.name, input.source_url,
    input.sha256, input.byte_length, input.page_count, createdAt));

  try {
    await db.batch(changes);
  } catch (error) {
    const duplicate = await findDuplicate();
    if (duplicate) return existingUpload(duplicate);
    if (error instanceof Error && error.message.includes("library_capacity"))
      return c.json({ error: "The PDF library or pending upload queue is full." }, 409);
    throw error;
  }
  if (expiredHashes.length) await pruneUnreferencedManagedFiles(db, c.env.LIBRARY_FILES, expiredHashes);
  return c.json<LibraryUpload>({ document_id: document, revision_id: revision, state: "uploading" }, 201);
});

library.put("/uploads/:revision/parts/:index", async (c) => {
  const db = c.env.DB;
  const user = c.get("user");
  const revision = resourceId.parse(c.req.param("revision"));
  const index = partIndex.parse(c.req.param("index"));
  const upload = await findRevision(db, user, revision);
  if (!upload) return c.json({ error: "Upload not found" }, 404);
  if (c.req.header("Content-Type")?.split(";", 1)[0].trim().toLowerCase() !== "application/octet-stream")
    return c.json({ error: "Upload this part as binary data." }, 415);
  const expected = partSize(upload.byte_length, index);
  if (!expected) return c.json({ error: "PDF part not found" }, 404);
  const bytes = new Uint8Array(await c.req.arrayBuffer());
  if (bytes.length !== expected)
    return c.json({ error: "PDF part length does not match the upload." }, 409);

  const inserted = await db.prepare(
    `INSERT INTO library_parts (revision_id,part_index,content)
     SELECT id,?,? FROM library_revisions WHERE user_id=? AND id=? AND state='uploading'
     ON CONFLICT(revision_id,part_index) DO NOTHING`,
  ).bind(index, bytes, user, revision).run();
  if (inserted.meta.changes) return c.json({ ok: true });

  const saved = await readPart(db, user, revision, index, false, c.env.LIBRARY_FILES);
  if (!saved) return c.json({ error: "Upload not found" }, 404);
  if (saved.content.length !== expected || !bytes.every((value, i) => value === saved.content[i]))
    return c.json({ error: "This PDF part already contains different bytes." }, 409);
  return c.json({ ok: true });
});

library.post("/uploads/:revision/finish", async (c) => {
  const user = c.get("user");
  const db = c.env.DB;
  const revision = resourceId.parse(c.req.param("revision"));
  const upload = await findRevision(db, user, revision);
  if (!upload) return c.json({ error: "Upload not found" }, 404);
  if (upload.state === "ready") return c.json(uploadStatus(upload));

  const bytes = new Uint8Array(upload.byte_length);
  for (let offset = 0; offset < bytes.length; offset += libraryPartBytes) {
    const part = await readPart(db, user, revision, offset / libraryPartBytes);
    if (!part || part.content.length !== Math.min(libraryPartBytes, bytes.length - offset))
      return c.json({ error: "Some PDF parts are missing or incomplete." }, 409);
    bytes.set(part.content, offset);
  }
  const header = new TextDecoder().decode(bytes.subarray(0, 1024));
  if (!/%PDF-\d\.\d/.test(header))
    return c.json({ error: "The upload does not contain a PDF header." }, 422);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const sha256 = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
  if (sha256 !== upload.sha256)
    return c.json({ error: "The PDF bytes do not match the upload fingerprint." }, 422);

  const files = c.env.LIBRARY_FILES;
  if (files) {
    await files.put(sha256, bytes);
    let updated: D1Result;
    try {
      [updated] = await db.batch([
        db.prepare(
          "UPDATE library_revisions SET state='ready' WHERE user_id=? AND id=? AND state='uploading'",
        ).bind(user, revision),
        db.prepare(
          `DELETE FROM library_parts WHERE revision_id=?
           AND EXISTS (SELECT 1 FROM library_revisions WHERE id=? AND user_id=? AND state='ready')`,
        ).bind(revision, revision, user),
      ]);
    } catch (error) {
      await pruneUnreferencedManagedFiles(db, files, [sha256]).catch(() => undefined);
      throw error;
    }
    if (!updated.meta.changes && !(await findRevision(db, user, revision))) {
      await pruneUnreferencedManagedFiles(db, files, [sha256]);
      return c.json({ error: "Upload not found" }, 404);
    }
    return c.json(uploadStatus({ ...upload, state: "ready" }));
  }

  const updated = await db.prepare(
    "UPDATE library_revisions SET state='ready' WHERE user_id=? AND id=? AND state='uploading'",
  ).bind(user, revision).run();
  if (!updated.meta.changes && !(await findRevision(db, user, revision)))
    return c.json({ error: "Upload not found" }, 404);
  return c.json(uploadStatus({ ...upload, state: "ready" }));
});

library.delete("/uploads/:revision", async (c) => {
  const user = c.get("user");
  const db = c.env.DB;
  const revision = resourceId.parse(c.req.param("revision"));
  const files = c.env.LIBRARY_FILES;
  const pending = files
    ? await db.prepare(
        "SELECT sha256 FROM library_revisions WHERE user_id=? AND id=? AND state='uploading'",
      ).bind(user, revision).first<{ sha256: string }>()
    : null;
  const [deleted] = await db.batch([
    db.prepare(
      "DELETE FROM library_revisions WHERE user_id=? AND id=? AND state='uploading'",
    ).bind(user, revision),
    deleteEmptyDocuments(db, user),
  ]);
  if (!deleted.meta.changes) return c.json({ error: "Pending upload not found" }, 404);
  if (pending) await pruneUnreferencedManagedFiles(db, files, [pending.sha256]);
  return c.json({ ok: true });
});

// The desktop server shares one DB binding. A check never queues or starts another whole-file
// hash (native or SQLite) while a check in this workspace is active.
const checkingOriginal = new WeakSet<D1Database>();

// An explicit local session action. Never derive a path, hash, or owner from the request.
library.post("/revisions/:revision/integrity", async (c) => {
  const files = c.env.LIBRARY_FILES, url = new URL(c.req.url);
  if (!c.get("workspaceSession") || url.hostname !== "127.0.0.1" || !files?.verifyOriginal)
    return c.json({ state: "unsupported" }, 404);
  const revision = c.req.param("revision");
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(revision) || url.search || (await c.req.text()) !== "")
    return c.json({ state: "unsupported" }, 400);
  const owner = c.get("user"), db = c.env.DB;
  const lookup = () => db.prepare(
    `SELECT r.sha256,r.byte_length,EXISTS(SELECT 1 FROM library_parts p WHERE p.revision_id=r.id) AS legacy
     FROM library_revisions r WHERE r.id=? AND r.user_id=? AND r.state='ready'`,
  ).bind(revision, owner).first<{sha256:string; byte_length:number; legacy:number}>();
  const deadline = performance.now() + 15_000;
  const signal = AbortSignal.any([c.req.raw.signal, AbortSignal.timeout(15_000)]);
  const expired = () => signal.aborted || performance.now() >= deadline;
  let claimed = false;
  try {
    const row = await lookup();
    if (!row) return c.json({ state: "unsupported" }, 404); // includes missing/foreign/pending/mapped IDs
    if (expired() || !/^[0-9a-f]{64}$/.test(row.sha256) || !Number.isSafeInteger(row.byte_length) ||
        row.byte_length < 1 || row.byte_length > libraryMaxPdfBytes) return c.json({ state: "uncertain" });
    if (checkingOriginal.has(db)) return c.json({ state: "uncertain" });
    checkingOriginal.add(db); claimed = true;
    const state = row.legacy
      ? await verifyLegacyOriginal(db, owner, revision, row.sha256, row.byte_length, signal)
      : await files.verifyOriginal(row.sha256, row.byte_length, signal);
    const current = await lookup();
    if (!current || current.legacy !== row.legacy || expired() || current.sha256 !== row.sha256 || current.byte_length !== row.byte_length ||
        !["verified","missing","unreadable","changed","uncertain"].includes(state)) return c.json({ state: "uncertain" });
    return c.json({ state });
  } catch {
    return c.json({ state: "uncertain" });
  } finally {
    if (claimed) checkingOriginal.delete(db);
  }
});

library.get("/revisions/:revision/parts/:index", async (c) => {
  const row = await readPart(
    c.env.DB,
    c.get("user"),
    resourceId.parse(c.req.param("revision")),
    partIndex.parse(c.req.param("index")),
    true,
    c.env.LIBRARY_FILES,
  );
  if (!row) return c.json({ error: "PDF part not found" }, 404);
  const bytes = new Uint8Array(row.content);
  return c.body(bytes, 200, {
    "Content-Type": "application/octet-stream",
    "Cache-Control": "no-store",
  });
});

library.delete("/documents/:id", async (c) => {
  const user = c.get("user");
  const documentId = resourceId.parse(c.req.param("id"));
  const files = c.env.LIBRARY_FILES;
  const candidateHashes = files
    ? (await c.env.DB.prepare(
        "SELECT DISTINCT sha256 FROM library_revisions WHERE user_id=? AND document_id=? AND state='ready'",
      ).bind(user, documentId).all<{ sha256: string }>()).results.map((r) => r.sha256)
    : [];
  const result = await c.env.DB.prepare(
    `DELETE FROM library_documents WHERE user_id=? AND id=?
     AND EXISTS (SELECT 1 FROM library_revisions WHERE document_id=library_documents.id AND state='ready')`,
  ).bind(user, documentId).run();
  if (!result.meta.changes) return c.json({ error: "Document not found" }, 404);
  await pruneUnreferencedManagedFiles(c.env.DB, files, candidateHashes);
  return c.json({ ok: true });
});
