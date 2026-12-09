import path from "node:path";
import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import { verifyLegacyOriginal } from "../apps/api/library-legacy-integrity";
import { libraryMaxPdfBytes,libraryPartBytes } from "../packages/core/library";
import { openD1Database } from "../apps/desktop/d1-adapter.mjs";

test("one maximum-size SQLite original is verified only from a complete ordered snapshot, never partial or mixed storage",async()=>{
  const db=openD1Database(":memory:",{migrationsDir:path.resolve("migrations")});
  try{
    const blob=Buffer.alloc(libraryMaxPdfBytes,17);blob.write("%PDF-1.7");
    const parts=Math.ceil(blob.length/libraryPartBytes), last=parts-1;
    const bytes=(i:number)=>blob.subarray(i*libraryPartBytes,Math.min((i+1)*libraryPartBytes,blob.length));
    const sha=createHash("sha256").update(blob).digest("hex");
    await db.batch([
      db.prepare("INSERT INTO users(id,email,password_hash,salt,created_at) VALUES('u','legacy@example.test','unused','unused','2031-01-01')"),
      db.prepare("INSERT INTO courses(id,user_id,name,code,color) VALUES('c','u','Legacy','','sage')"),
      db.prepare("INSERT INTO library_documents(id,user_id,course_id,name,created_at) VALUES('doc','u','c','Legacy PDF','2031-01-01')"),
      db.prepare("INSERT INTO library_revisions(id,document_id,user_id,course_id,name,sha256,byte_length,page_count,created_at,state) VALUES('revision','doc','u','c','Legacy PDF',?,?,1,'2031-01-01','ready')").bind(sha,blob.length),
      ...Array.from({length:parts},(_,n)=>{const i=last-n;return db.prepare("INSERT INTO library_parts(revision_id,part_index,content) VALUES('revision',?,?)").bind(i,bytes(i));}),
    ]);
    const verify=(size=blob.length,signal=new AbortController().signal)=>verifyLegacyOriginal(db as unknown as D1Database,"u","revision",sha,size,signal);
    const total=()=>db.prepare("SELECT total_changes() AS n").first("n"), baseline=await total();
    expect(await verify()).toBe("verified");expect(await verify(blob.length+1)).toBe("uncertain");
    const aborted=new AbortController();aborted.abort();expect(await verify(blob.length,aborted.signal)).toBe("uncertain");
    expect(await verifyLegacyOriginal(db as unknown as D1Database,"other","revision",sha,blob.length,new AbortController().signal)).toBe("uncertain");
    expect(await total()).toBe(baseline);
    const changed=Buffer.from(bytes(last));changed[changed.length-1]^=1;
    await db.prepare("UPDATE library_parts SET content=? WHERE revision_id='revision' AND part_index=?").bind(changed,last).run();
    expect(await verify()).toBe("changed"); // last byte differs even with the exact expected length
    await db.prepare("UPDATE library_parts SET content=? WHERE revision_id='revision' AND part_index=?").bind(bytes(last).subarray(1),last).run();
    expect(await verify()).toBe("changed");
    await db.prepare("DELETE FROM library_parts WHERE revision_id='revision' AND part_index=1").run();
    const partial=await total();expect(await verify()).toBe("uncertain");expect(await total()).toBe(partial);
    // Tiny metadata plus unrelated extra indices must never cause their large contents to be read as a tiny PDF.
    await db.prepare("UPDATE library_revisions SET byte_length=1 WHERE id='revision'").run();
    expect(await verify(1)).toBe("uncertain");
  }finally{db.close();}
});
