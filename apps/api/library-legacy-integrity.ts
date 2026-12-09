import { libraryMaxPdfBytes, libraryPartBytes, type ManagedIntegrity } from "../../packages/core/library";

const maxParts = Math.ceil(libraryMaxPdfBytes / libraryPartBytes);

// An observation of one ready, owner-selected revision. Read all parts from a single SQLite
// statement snapshot; never combine a DB prefix with a file or a later DB snapshot.
export async function verifyLegacyOriginal(db:D1Database, owner:string, revision:string, sha256:string, size:number,
  signal:AbortSignal):Promise<ManagedIntegrity> {
  if(signal.aborted || !Number.isSafeInteger(size) || size<1 || size>libraryMaxPdfBytes ||
    !/^[0-9a-f]{64}$/.test(sha256))return "uncertain";
  const expected=Math.ceil(size/libraryPartBytes);
  const {results}=await db.prepare(
    `SELECT p.part_index AS idx,length(p.content) AS bytes,
       CASE WHEN p.part_index>=0 AND p.part_index<? AND typeof(p.content)='blob'
           AND length(p.content)=MIN(?,?-p.part_index*?) THEN p.content END AS content
     FROM library_revisions r JOIN library_parts p ON p.revision_id=r.id
     WHERE r.id=? AND r.user_id=? AND r.state='ready' AND r.sha256=? AND r.byte_length=?
     ORDER BY p.part_index LIMIT ?`,
  ).bind(expected,libraryPartBytes,size,libraryPartBytes,revision,owner,sha256,size,maxParts+1)
    .all<{idx:number;bytes:number;content:Uint8Array|null}>();
  if(signal.aborted || results.length!==expected || results.some((part,i)=>part.idx!==i)){
    // Missing or extra parts cannot prove which full original the ordinary reader can open:
    // its per-part fallback may read a native copy, which this legacy check does not inspect.
    return "uncertain";
  }
  const joined=new Uint8Array(size);
  for(let i=0;i<expected;i++){
    const part=results[i], offset=i*libraryPartBytes, needed=Math.min(libraryPartBytes,size-offset);
    if(part.bytes!==needed)return "changed";
    if(!(part.content instanceof Uint8Array) || part.content.byteLength!==needed)return "uncertain";
    joined.set(part.content,offset);
  }
  signal.throwIfAborted();
  const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",joined));
  if(signal.aborted)return "uncertain";
  const actual=Array.from(digest,b=>b.toString(16).padStart(2,"0")).join("");
  return actual===sha256?"verified":"changed";
}
