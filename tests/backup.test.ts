import { test, expect } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { createBackup, findDatabase, verifyBackup } from "../scripts/backup";
import { crypt } from "../apps/api/security";

test("online backups restore data and feed credentials, reject corruption and retain seven verified copies", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "gobbler-backup-")),
    file = path.join(root, "live.sqlite"),
    copies = path.join(root, "backups");
  const secrets = {
    SESSION_SECRET: "test-session-secret-".repeat(3),
    FEED_SECRET: "test-feed-secret-".repeat(3),
  };
  const feedCipher = await crypt(
    "https://moodle.rwth-aachen.de/calendar/export_execute.php?token=synthetic",
    secrets.FEED_SECRET,
  );
  const db = new DatabaseSync(file);
  try {
    db.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL");
    const migrations = fs.readdirSync("migrations").filter((n) => n.endsWith(".sql")).sort();
    db.exec("BEGIN IMMEDIATE");
    try {
      for (const migration of migrations.filter((name) => name < "0011_"))
        db.exec(fs.readFileSync("migrations/" + migration, "utf8"));
      db.prepare(
        "INSERT INTO users (id,email,password_hash,salt,created_at,recovery_hash) VALUES ('u','backup@test.invalid','password-hash','salt','2026-10-15','recovery-hash')",
      ).run();
      db.prepare(
        "INSERT INTO sources (id,user_id,name,kind,feed_cipher) VALUES ('s','u','Calendar','feed',?)",
      ).run(feedCipher);
      db.prepare(
        "INSERT INTO items (id,user_id,title,kind,starts_at,status,verification) VALUES ('i','u','Saved task','assignment','2026-10-22T10:00:00.000Z','done','confirmed')",
      ).run();
      db.prepare(
        "INSERT INTO actions (id,user_id,title,created_at) VALUES ('a','u','Setup MFA','2026-10-16T00:00:00.000Z')",
      ).run();
      db.prepare(
        "INSERT INTO courses (id,user_id,name,code,color) VALUES ('c','u','Networks','','sage')",
      ).run();
      db.prepare(
        "INSERT INTO materials (id,user_id,course_id,name,pages,content_hash,created_at) VALUES ('m','u','c','Notes',?,'hash','2026-10-17')",
      ).run(JSON.stringify([{ page: 3, text: "TCP uses acknowledgements." }]));
      db.prepare(
        "INSERT INTO preferences (user_id,reminder_hours,deadline_changes) VALUES ('u',48,0)",
      ).run();
      db.exec("COMMIT");
    } catch (error) {
      if (db.isTransaction) db.exec("ROLLBACK");
      throw error;
    }
    expect(findDatabase(root)).toBe(file);
    const legacy = path.join(root, "legacy-backups");
    const previous = await createBackup(file, legacy, secrets, new Date("2026-09-30"));
    expect(previous.counts).not.toHaveProperty("library_revisions");
    const legacyCopy = path.join(legacy, fs.readdirSync(legacy)[0]);
    for (const migration of migrations.filter((name) => name >= "0011_" && name < "0012_"))
      db.exec(fs.readFileSync("migrations/" + migration, "utf8"));
    expect(await verifyBackup(legacyCopy)).toEqual(previous);
    const redirected = path.join(root, "redirected");
    const linked = path.join(root, "linked");
    fs.mkdirSync(redirected);
    fs.symlinkSync(redirected, linked, "junction");
    await expect(createBackup(file, linked, secrets)).rejects.toThrow(/backup directory/i);
    expect(fs.readdirSync(redirected)).toEqual([]);
    const linkedCopy = path.join(root, "linked-copy");
    fs.symlinkSync(legacyCopy, linkedCopy, "junction");
    await expect(verifyBackup(linkedCopy)).rejects.toThrow(/backup directory/i);
    const pdf = fs.readFileSync("tests/fixtures/exercise.pdf");
    const hash = createHash("sha256").update(pdf).digest("hex");
    db.prepare(
      "INSERT INTO library_documents (id,user_id,course_id,name,created_at) VALUES ('doc','u','c','Exercise','2026-10-17')",
    ).run();
    db.prepare(
      `INSERT INTO library_revisions
       (id,document_id,user_id,course_id,name,sha256,byte_length,page_count,created_at,state)
       VALUES ('revision','doc','u','c','Exercise',?, ?,1,'2026-10-17','ready')`,
    ).run(hash, pdf.length);
    db.prepare("INSERT INTO library_parts (revision_id,part_index,content) VALUES ('revision',0,?)")
      .run(pdf);
    const preNotes = path.join(root, "pre-notes-backups");
    const withoutNotes = await createBackup(file, preNotes, secrets, new Date("2026-09-30"));
    expect(withoutNotes.counts).not.toHaveProperty("library_annotations");
    for (const migration of migrations.filter((name) => name >= "0012_" && name < "0013_"))
      db.exec(fs.readFileSync("migrations/" + migration, "utf8"));
    expect(await verifyBackup(path.join(preNotes, fs.readdirSync(preNotes)[0])))
      .toEqual(withoutNotes);
    db.prepare(
      `INSERT INTO library_annotations(id,revision_id,page,note,quote,region,created_at,updated_at)
       VALUES ('annotation','revision',1,'Review this formula','Exercise source',?,'2026-10-17','2026-10-17')`,
    ).run(JSON.stringify({ left: 0.1, top: 0.2, width: 0.4, height: 0.3 }));
    const preIndex = path.join(root, "pre-index-backups");
    const withoutIndex = await createBackup(file, preIndex, secrets, new Date("2026-09-30"));
    expect(withoutIndex.counts).not.toHaveProperty("library_revision_text");
    for (const migration of migrations.filter((name) => name >= "0013_" && name < "0014_"))
      db.exec(fs.readFileSync("migrations/" + migration, "utf8"));
    expect(await verifyBackup(path.join(preIndex, fs.readdirSync(preIndex)[0])))
      .toEqual(withoutIndex);
    const indexedPages = JSON.stringify([{ page: 1, text: "Exercise source" }]);
    db.prepare(
      "INSERT INTO library_revision_text(revision_id,pages,partial) VALUES ('revision',?,0)",
    ).run(indexedPages);
    const preAttempts = path.join(root, "pre-external-attempt-backups");
    const withoutAttempts = await createBackup(file, preAttempts, secrets, new Date("2026-09-30"));
    expect(withoutAttempts.counts).not.toHaveProperty("assistant_external_attempts");
    for (const migration of migrations.filter((name) => name >= "0014_" && name < "0015_"))
      db.exec(fs.readFileSync("migrations/" + migration, "utf8"));
    expect(await verifyBackup(path.join(preAttempts, fs.readdirSync(preAttempts)[0])))
      .toEqual(withoutAttempts);
    const attempt = {
      ticket_id: "02f32420-fb48-4991-97a3-4f2c81150eda",
      user_id: "u",
      attempted_at: Date.UTC(2026, 9, 6, 10),
    };
    db.prepare("INSERT INTO assistant_external_attempts(ticket_id,user_id,attempted_at) VALUES (?,?,?)")
      .run(attempt.ticket_id, attempt.user_id, attempt.attempted_at);
    const preTranslations = path.join(root, "pre-translation-backups");
    const withoutTranslations = await createBackup(file, preTranslations, secrets, new Date("2026-09-30"));
    expect(withoutTranslations.counts).not.toHaveProperty("library_page_translations");
    for (const migration of migrations.filter((name) => name >= "0015_" && name < "0016_"))
      db.exec(fs.readFileSync("migrations/" + migration, "utf8"));
    expect(await verifyBackup(path.join(preTranslations, fs.readdirSync(preTranslations)[0])))
      .toEqual(withoutTranslations);
    const sourceHash = createHash("sha256").update("Exercise source").digest("hex");
    db.prepare(
      `INSERT INTO library_page_translations
       (revision_id,user_id,page,source_language,target_language,source_hash,status,text,preserved)
       VALUES ('revision','u',1,'en','de',?,'ready','Übungsquelle',1)`,
    ).run(sourceHash);
    const preOcr = path.join(root, "pre-ocr-backups");
    const withoutOcr = await createBackup(file, preOcr, secrets, new Date("2026-09-30"));
    expect(withoutOcr.counts).not.toHaveProperty("library_page_ocr");
    for (const migration of migrations.filter((name) => name >= "0016_" && name < "0017_"))
      db.exec(fs.readFileSync("migrations/" + migration, "utf8"));
    expect(await verifyBackup(path.join(preOcr, fs.readdirSync(preOcr)[0]))).toEqual(withoutOcr);
    db.prepare(`INSERT INTO library_page_ocr(revision_id,user_id,page,text,partial)
      VALUES ('revision','u',1,'Text aus einem Scan',1)`).run();
    const preStudy = path.join(root, "pre-study-backups");
    const withoutStudy = await createBackup(file, preStudy, secrets, new Date("2026-09-30"));
    expect(withoutStudy.counts).not.toHaveProperty("study_cards");
    expect(withoutStudy.counts).not.toHaveProperty("study_reviews");
    for (const migration of migrations.filter((name) => name >= "0017_" && name < "0018_"))
      db.exec(fs.readFileSync("migrations/" + migration, "utf8"));
    expect(await verifyBackup(path.join(preStudy, fs.readdirSync(preStudy)[0]))).toEqual(withoutStudy);
    const studySource = {
      document_id: "m", revision_id: null, name: "Notes", page: 3, saved_index: 1, quote: "TCP uses acknowledgements.",
    };
    const studyContent = { kind: "flashcard", topic: "Networks", prompt: "What confirms receipt?", answer: "Acknowledgements" };
    db.prepare(`INSERT INTO study_cards(id,user_id,course_id,source,content,due_day,created_at,updated_at)
      VALUES ('fixture-card','u','c',?,?,'2026-10-01','2026-10-01T10:00:00.000Z','2026-10-01T10:00:00.000Z')`)
      .run(JSON.stringify(studySource), JSON.stringify(studyContent));
    db.prepare(`INSERT INTO study_reviews(id,card_id,user_id,course_id,expected_version,outcome,reviewed_at,review_day,due_day,box,interval_days)
      VALUES ('fixture-review','fixture-card','u','c',1,'remembered','2026-10-01T10:30:00.000Z','2026-10-01','2026-10-02',1,1)`).run();
    const preExams = path.join(root, "pre-exams-backups");
    const withoutExams = await createBackup(file, preExams, secrets, new Date("2026-09-30"));
    expect(withoutExams.counts).not.toHaveProperty("past_exams");
    for (const migration of migrations.filter((name) => name >= "0018_" && name < "0019_"))
      db.exec(fs.readFileSync("migrations/" + migration, "utf8"));
    expect(await verifyBackup(path.join(preExams, fs.readdirSync(preExams)[0]))).toEqual(withoutExams);
    db.prepare(`INSERT INTO past_exams(id,user_id,course_id,document_id,revision_id,page,source_name,
      source_url,sha256,title,sitting_day,provenance_note,created_at,updated_at)
      VALUES ('fixture-exam','u','c','doc','revision',1,'Exercise','',?,'Mock sitting','2026-02-04',
        'Authorized local PDF fixture','2026-10-01T10:00:00.000Z','2026-10-01T10:00:00.000Z')`).run(hash);
    const preRelations = path.join(root, "pre-relations-backups");
    const withoutRelations = await createBackup(file, preRelations, secrets, new Date("2026-09-30"));
    expect(withoutRelations.counts).not.toHaveProperty("study_relations");
    for (const migration of migrations.filter((name) => name >= "0019_" && name < "0020_"))
      db.exec(fs.readFileSync("migrations/" + migration, "utf8"));
    expect(await verifyBackup(path.join(preRelations, fs.readdirSync(preRelations)[0]))).toEqual(withoutRelations);
    db.prepare(`INSERT INTO study_relations(id,user_id,course_id,from_topic,to_topic,kind,confidence,
      source_card_id,version,created_at,updated_at)
      VALUES ('fixture-relation','u','c','Graphs','Traversal','prerequisite','high','fixture-card',3,
        '2026-10-01T10:00:00.000Z','2026-10-02T10:00:00.000Z')`).run();
    const preProvenance = path.join(root, "pre-provenance-backups");
    const withoutProvenance = await createBackup(file, preProvenance, secrets, new Date("2026-09-30"));
    expect(withoutProvenance.counts.study_relations).toBe(1);
    for (const migration of migrations.filter((name) => name >= "0020_" && name < "0021_"))
      db.exec(fs.readFileSync("migrations/" + migration, "utf8"));
    expect(await verifyBackup(path.join(preProvenance, fs.readdirSync(preProvenance)[0]))).toEqual(withoutProvenance);
    const preLimits = path.join(root, "pre-limits-backups");
    const withoutLimits = await createBackup(file, preLimits, secrets, new Date("2026-09-30"));
    expect(withoutLimits.counts).not.toHaveProperty("workspace_limits");
    for (const migration of migrations.filter((name) => name >= "0021_" && name < "0022_"))
      db.exec(fs.readFileSync("migrations/" + migration, "utf8"));
    expect(await verifyBackup(path.join(preLimits, fs.readdirSync(preLimits)[0]))).toEqual(withoutLimits);
    const preEmbeddings = path.join(root, "pre-embeddings-backups");
    const withoutEmbeddings = await createBackup(file, preEmbeddings, secrets, new Date("2026-09-30"));
    expect(withoutEmbeddings.counts).not.toHaveProperty("retrieval_embeddings");
    for (const migration of migrations.filter((name) => name >= "0022_" && name < "0023_"))
      db.exec(fs.readFileSync("migrations/" + migration, "utf8"));
    expect(await verifyBackup(path.join(preEmbeddings, fs.readdirSync(preEmbeddings)[0]))).toEqual(withoutEmbeddings);
    const embeddingBlob = new Uint8Array(new Float32Array([0.5, -0.5, 0.5, 0.5]).buffer);
    db.prepare(
      `INSERT INTO retrieval_embeddings
        (user_id,course_id,source_kind,source_id,model,chunk_index,page,chunk_hash,chunk_text,ocr,dimensions,vector,updated_at)
       VALUES ('u','c','material','m','fixture-embed',0,3,?,'TCP uses acknowledgements.',0,4,?,'2026-10-17')`,
    ).run("a".repeat(64), embeddingBlob);
    const preTranslationMemory = path.join(root, "pre-translation-memory-backups");
    const withoutTm = await createBackup(file, preTranslationMemory, secrets, new Date("2026-09-30"));
    expect(withoutTm.counts).not.toHaveProperty("translation_glossary");
    expect(withoutTm.counts).not.toHaveProperty("translation_memory");
    for (const migration of migrations.filter((name) => name >= "0023_" && name < "0024_"))
      db.exec(fs.readFileSync("migrations/" + migration, "utf8"));
    expect(await verifyBackup(path.join(preTranslationMemory, fs.readdirSync(preTranslationMemory)[0]))).toEqual(withoutTm);
    db.prepare(
      `INSERT INTO translation_glossary(id,user_id,course_id,source_language,target_language,source_term,target_term,normalized_source,updated_at)
       VALUES ('g1','u','c','de','en','Eigenwert','eigenvalue','eigenwert','2026-10-17')`,
    ).run();
    db.prepare(
      `INSERT INTO translation_memory(user_id,course_id,source_language,target_language,unit_hash,source_text,target_text,uncertain,updated_at)
       VALUES ('u','c','de','en',?,'Methodenüberblick','Methods overview',0,'2026-10-17')`,
    ).run("b".repeat(64));
    const preTutor = path.join(root, "pre-tutor-backups");
    const withoutTutor = await createBackup(file, preTutor, secrets, new Date("2026-09-30"));
    expect(withoutTutor.counts).not.toHaveProperty("tutor_conversations");
    expect(withoutTutor.counts).not.toHaveProperty("tutor_messages");
    for (const migration of migrations.filter((name) => name >= "0024_" && name < "0025_"))
      db.exec(fs.readFileSync("migrations/" + migration, "utf8"));
    expect(await verifyBackup(path.join(preTutor, fs.readdirSync(preTutor)[0]))).toEqual(withoutTutor);
    db.prepare(
      `INSERT INTO tutor_conversations(id,user_id,course_id,title,language,created_at,updated_at)
       VALUES ('t1','u','c','TCP flow control','en','2026-10-17','2026-10-17')`,
    ).run();
    db.prepare(
      `INSERT INTO tutor_messages(id,conversation_id,user_id,role,mode,content,citations,supported,has_image,provider,created_at)
       VALUES ('tm1','t1','u','student','hint','How does TCP ACK work?','[]',1,0,'local','2026-10-17')`,
    ).run();
    const preConnectors = path.join(root, "pre-connectors-backups");
    const withoutConnectors = await createBackup(file, preConnectors, secrets, new Date("2026-09-30"));
    expect(withoutConnectors.counts).not.toHaveProperty("university_connectors");
    for (const migration of migrations.filter((name) => name >= "0025_" && name < "0026_"))
      db.exec(fs.readFileSync("migrations/" + migration, "utf8"));
    expect(await verifyBackup(path.join(preConnectors, fs.readdirSync(preConnectors)[0]))).toEqual(withoutConnectors);
    const connectorCipher = await crypt(
      JSON.stringify({ kind: "ics_calendar", endpoint_url: "https://uni.example.edu/cal.ics" }),
      secrets.FEED_SECRET,
    );
    db.prepare(
      `INSERT INTO university_connectors(id,user_id,institution_id,kind,label,endpoint_enc,scopes,consent_given_at,last_status,last_note,created_at,updated_at)
       VALUES ('uc1','u','generic-ics','ics_calendar','Department ICS',?,'[]','2026-10-17','never_checked','','2026-10-17','2026-10-17')`,
    ).run(connectorCipher);
    const preDevices = path.join(root, "pre-devices-backups");
    const withoutDevices = await createBackup(file, preDevices, secrets, new Date("2026-09-30"));
    expect(withoutDevices.counts).not.toHaveProperty("paired_devices");
    expect(withoutDevices.counts).not.toHaveProperty("device_sync_acks");
    for (const migration of migrations.filter((name) => name >= "0026_"))
      db.exec(fs.readFileSync("migrations/" + migration, "utf8"));
    expect(await verifyBackup(path.join(preDevices, fs.readdirSync(preDevices)[0]))).toEqual(withoutDevices);
    db.prepare(
      `INSERT INTO paired_devices(id,user_id,device_name,token_hash,scope,created_at,expires_at)
       VALUES ('dev1','u','Pixel Phone',?,'sync_readonly_alerts','2026-10-17','2026-11-17')`,
    ).run("e".repeat(64));
    db.prepare(
      `INSERT INTO device_sync_acks(device_id,user_id,dedupe_key,acked_at)
       VALUES ('dev1','u','due:item1:2026-10-20T10:00:00Z','2026-10-17')`,
    ).run();
    expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    for (let day = 1; day <= 8; day++)
      await createBackup(
        file,
        copies,
        secrets,
        new Date(Date.UTC(2026, 9, day)),
      );
    const names = fs.readdirSync(copies).sort();
    expect(names).toHaveLength(7);
    const latest = path.join(copies, names.at(-1)!);
    const contents = fs.readdirSync(latest).sort();
    const [first, second] = await Promise.all([
      verifyBackup(latest),
      verifyBackup(latest),
    ]);
    expect(first).toEqual(second);
    expect(fs.readdirSync(latest).sort()).toEqual(contents);
    expect(first.counts.items).toBe(1);
    expect((await verifyBackup(latest)).counts.actions).toBe(1);
    expect((await verifyBackup(latest)).counts.materials).toBe(1);
    expect(first.counts).toMatchObject({
      library_documents: 1,
      library_revisions: 1,
      library_parts: 1,
      library_annotations: 1,
      library_revision_text: 1,
      assistant_external_attempts: 1,
      library_page_translations: 1,
      library_page_ocr: 1,
      study_cards: 1,
      study_reviews: 1,
      past_exams: 1,
      study_relations: 1,
      workspace_limits: 1,
      retrieval_embeddings: 1,
      translation_glossary: 1,
      translation_memory: 1,
      tutor_conversations: 1,
      tutor_messages: 1,
      university_connectors: 1,
      paired_devices: 1,
      device_sync_acks: 1,
    });
    const restored = new DatabaseSync(path.join(latest, "workspace.sqlite"), {
      readOnly: true,
    });
    expect(restored.prepare("SELECT status FROM items").get()!.status).toBe(
      "done",
    );
    expect(
      restored.prepare("SELECT recovery_hash FROM users").get()!.recovery_hash,
    ).toBe("recovery-hash");
    expect(
      restored
        .prepare("SELECT reminder_hours,deadline_changes FROM preferences")
        .get(),
    ).toMatchObject({ reminder_hours: 48, deadline_changes: 0 });
    expect(
      restored.prepare("SELECT pages FROM materials").get()!.pages,
    ).toContain("acknowledgements");
    expect(restored.prepare("SELECT id,sha256 FROM library_revisions").get()).toEqual({
      id: "revision",
      sha256: hash,
    });
    expect(restored.prepare("SELECT content FROM library_parts").get()?.content)
      .toEqual(new Uint8Array(pdf));
    expect(restored.prepare(
      "SELECT revision_id,page,note FROM library_annotations",
    ).get()).toEqual({ revision_id: "revision", page: 1, note: "Review this formula" });
    expect(restored.prepare("SELECT pages FROM library_revision_text").get()?.pages)
      .toBe(indexedPages);
    expect(restored.prepare("SELECT * FROM assistant_external_attempts").get()).toEqual(attempt);
    expect(restored.prepare("SELECT * FROM library_page_translations").get()).toMatchObject({
      revision_id: "revision", user_id: "u", page: 1, source_language: "en", target_language: "de",
      source_hash: sourceHash, status: "ready", text: "Übungsquelle", preserved: 1, source_ocr: 0,
    });
    expect(restored.prepare("SELECT * FROM library_page_ocr").get()).toMatchObject({
      revision_id: "revision", user_id: "u", page: 1, text: "Text aus einem Scan", partial: 1,
    });
    expect(restored.prepare("SELECT * FROM study_cards").get()).toMatchObject({
      id: "fixture-card", user_id: "u", course_id: "c", box: 1, version: 2, content_version: 1, due_day: "2026-10-02",
      source: JSON.stringify(studySource), content: JSON.stringify(studyContent),
    });
    expect(restored.prepare("SELECT * FROM study_reviews").get()).toMatchObject({
      id: "fixture-review", card_id: "fixture-card", user_id: "u", course_id: "c", expected_version: 1,
      outcome: "remembered", review_day: "2026-10-01", due_day: "2026-10-02",
    });
    expect(restored.prepare("SELECT * FROM past_exams").get()).toMatchObject({
      id: "fixture-exam", user_id: "u", course_id: "c", document_id: "doc", revision_id: "revision",
      page: 1, sha256: hash, title: "Mock sitting", sitting_day: "2026-02-04", version: 1,
      provenance_note: "Authorized local PDF fixture",
    });
    expect(restored.prepare("SELECT * FROM study_relations").get()).toMatchObject({
      id: "fixture-relation", user_id: "u", course_id: "c", target_course_id: "c",
      from_topic: "Graphs", to_topic: "Traversal", kind: "prerequisite", confidence: "high",
      source_card_id: "fixture-card", source: JSON.stringify(studySource),
      source_prompt: studyContent.prompt, source_topic: studyContent.topic,
      version: 3, created_at: "2026-10-01T10:00:00.000Z", updated_at: "2026-10-02T10:00:00.000Z",
    });
    restored.close();
    const manifestFile = path.join(latest, "manifest.json");
    const manifest = fs.readFileSync(manifestFile, "utf8");
    const missingAttemptCount = JSON.parse(manifest);
    delete missingAttemptCount.counts.assistant_external_attempts;
    fs.writeFileSync(manifestFile, JSON.stringify(missingAttemptCount));
    await expect(verifyBackup(latest)).rejects.toThrow("Backup manifest is missing assistant_external_attempts");
    const missingReviewCount = JSON.parse(manifest);
    delete missingReviewCount.counts.study_reviews;
    fs.writeFileSync(manifestFile, JSON.stringify(missingReviewCount));
    await expect(verifyBackup(latest)).rejects.toThrow("Backup manifest is missing study_reviews");
    const missingExamCount = JSON.parse(manifest);
    delete missingExamCount.counts.past_exams;
    fs.writeFileSync(manifestFile, JSON.stringify(missingExamCount));
    await expect(verifyBackup(latest)).rejects.toThrow("Backup manifest is missing past_exams");
    fs.writeFileSync(manifestFile, manifest);
    await expect(
      createBackup(
        file,
        copies,
        { ...secrets, FEED_SECRET: "wrong-key-".repeat(5) },
        new Date(Date.UTC(2026, 9, 9)),
      ),
    ).rejects.toThrow();
    expect(fs.readdirSync(copies)).toHaveLength(7);
    fs.appendFileSync(path.join(latest, "workspace.sqlite"), "corruption");
    await expect(verifyBackup(latest)).rejects.toThrow();
    expect(db.prepare("SELECT COUNT(*) AS n FROM items").get()!.n).toBe(1);
  } finally {
    db.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}, 15_000);
