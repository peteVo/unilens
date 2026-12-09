// Test fixture. Bundled before launch so the child has no TS loader, helper processes or listener.
import { lstatSync, readFileSync, realpathSync, writeSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { Hono } from "hono";
import { libraryText } from "../../apps/api/library-text";
import { createD1Adapter } from "../../apps/desktop/d1-adapter.mjs";

export const pageEvidence = [{page:1,text:"Synthetic formula and diagram"}];
export function putProjection(db: D1Database) {
  // Auth is outside this fixture; target the actual owner-scoped projection handler.
  const router = new Hono<{Bindings:{DB:D1Database}; Variables:{user:string}}>();
  router.use("*", (c,next)=>{c.set("user","fixture-owner"); return next();});
  router.route("/library",libraryText);
  return router.request("http://fixture.invalid/library/revisions/fixture-revision/search-text",{
    method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({pages:pageEvidence,partial:false}),
  },{DB:db});
}

let failedStage = 83;
async function interruptible() {
  const [stage,nonce]=process.argv.slice(2), root=realpathSync(".");
  // No path argument, existing user profile, arbitrary SQL, or process selector.
  const parent=process.env.UNILENS_INDEX_TEST_TEMP;
  if (!parent || !path.isAbsolute(parent) || process.argv.length!==4 || !["in-statement","after-commit"].includes(stage) || !/^[a-f0-9]{32}$/.test(nonce) ||
      path.relative(path.dirname(root),realpathSync(parent))!=="" || !/^unilens-index-crash-[A-Za-z0-9_-]{6}$/.test(path.basename(root)))
    throw Error("Not a synthetic interruption fixture");
  failedStage = 84;
  for (const n of ["fixture-owner","fixture.sqlite"]) {
    const s=lstatSync(n);
    if(!s.isFile() || s.nlink!==1) throw Error("Fixture files required");
  }
  failedStage = 85;
  if(lstatSync("fixture-owner").size!==32 || readFileSync("fixture-owner","utf8")!==nonce) throw Error("Wrong fixture owner");
  // This never targets another process. If the parent disappears, the wait expires.
  const pause=()=>{writeSync(1,stage+"\n"); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,15_000); process.exit(81);};
  failedStage = 86;
  const db=new DatabaseSync("fixture.sqlite");
  try {
    db.exec("PRAGMA foreign_keys=ON; PRAGMA synchronous=NORMAL");
    failedStage = 87;
    if(db.prepare("PRAGMA journal_mode").get()?.journal_mode!=="wal" ||
       !db.prepare("SELECT 1 FROM library_revisions WHERE id='fixture-revision' AND user_id='fixture-owner' AND state='ready'").get())
      throw Error("Synthetic WAL fixture required");
    failedStage = 88;
    if(stage==="in-statement"){
      db.function("fixture_pause",pause);
      // The row has been inserted, but SQLite has not finished the statement/autocommit.
      db.exec("CREATE TEMP TRIGGER fixture_interrupt AFTER INSERT ON main.library_revision_text BEGIN SELECT fixture_pause(); END");
    }
    failedStage = 89;
    const response=await putProjection(createD1Adapter(db) as unknown as D1Database);
    if(response.status!==200 || stage!=="after-commit") throw Error("Expected projection checkpoint");
    // SQL is durable across process exit, but the caller has not received a success.
    pause();
  } finally {db.close();}
}

if(process.argv[1] && path.relative(fileURLToPath(import.meta.url),process.argv[1])==="") {
  interruptible().catch(()=>{process.exitCode=failedStage;});
}
