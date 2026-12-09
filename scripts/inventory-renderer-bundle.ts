// In the same trusted checkout and dependency layout used for the build:
// node --import tsx scripts/inventory-renderer-bundle.ts <staged-renderer-directory>
// Never runs the renderer, starts Vite's server, or edits the stage or production configuration.
import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { lstat, open, readdir, realpath } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build, rollupVersion, version as viteVersion, type Plugin } from "vite";

const root = fileURLToPath(new URL("../",import.meta.url));
const hash = (b:Uint8Array|string) => createHash("sha256").update(b).digest("hex");
const namePattern = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/;
const versionPattern = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const safeAsset = /^assets\/[A-Za-z0-9][A-Za-z0-9._-]{0,150}$/;
function check(ok:unknown): asserts ok { if (!ok) throw Error("Unverifiable renderer inventory."); }
function relative(base:string, file:string) {
  const r=path.relative(base,file);
  return r && r!==".." && !r.startsWith(".."+path.sep) && !path.isAbsolute(r) ? r : null;
}
async function bytes(file:string, limit:number) {
  const b=await lstat(file); check(b.isFile() && b.size>0 && b.size<=limit);
  const h=await open(file,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0));
  try {
    const s=await h.stat(); check(s.isFile() && s.dev===b.dev && s.ino===b.ino && s.size===b.size);
    const buf=Buffer.alloc(s.size);
    for (let at=0;at<buf.length;) { const n=(await h.read(buf,at,buf.length-at,at)).bytesRead;check(n>0);at+=n; }
    const end=await h.stat();check(end.size===s.size && end.mtimeMs===s.mtimeMs && end.ctimeMs===s.ctimeMs);
    return buf;
  } finally { await h.close(); }
}

export async function inventoryRenderer(stage:string, checkout=root) {
  const base=await realpath(checkout), modules=await realpath(path.join(base,"node_modules"));
  const desktop=JSON.parse((await bytes(path.join(base,"apps/desktop/package.json"),128*1024)).toString());
  check(Array.isArray(desktop.build?.extraResources) && desktop.build.extraResources.some((r:{from?:unknown;to?:unknown})=>
    r?.from==="../../dist" && r.to==="app"));
  check((await lstat(stage)).isDirectory() && (await lstat(path.join(stage,"assets"))).isDirectory());
  const observed=new Map<string,string[]>();
  const observer:Plugin = {name:"unilens-inventory-observer", enforce:"post", generateBundle(_,bundle) {
    for (const f of Object.values(bundle)) if (f.type==="chunk") {
      const entries=Object.entries(f.modules);
      check(observed.size<128 && !observed.has(f.fileName) && entries.length<=8192);
      observed.set(f.fileName,entries.filter(([,v])=>v.renderedLength>0).map(([k])=>k).sort());
    }
  }};
  const result=await build({root:path.join(base,"apps/web"),configFile:path.join(base,"vite.config.ts"),
    configLoader:"runner",mode:"production",envFile:false,logLevel:"silent",build:{write:false,watch:null},plugins:[observer]});
  check(!Array.isArray(result) && "output" in result && result.output.length<=256 && observed.size>0);
  const emitted=result.output.map(f=>f.fileName);
  check(emitted.includes("index.html") && new Set(emitted).size===emitted.length && emitted.every(n=>n==="index.html" || safeAsset.test(n)));
  const onDisk=await readdir(path.join(stage,"assets"));
  check(onDisk.length===emitted.length-1 && onDisk.every(n=>emitted.includes("assets/"+n)));

  const packageByDirectory=new Map<string,string>();
  const chunks:{file:string;sha256:string;bytes:number;packages:{nameVersion:string;modules:number}[];
    localJsModules:number;generatedModules:number;nonJsModules:number}[]=[];
  let total=0, entryHtmlSha256="";
  for (const f of result.output) {
    const expected=Buffer.from(f.type==="chunk" ? f.code : f.source);
    total+=expected.length;check(expected.length<=16*1024*1024 && total<=48*1024*1024);
    check(expected.equals(await bytes(path.join(stage,f.fileName),expected.length)));
    if (f.fileName==="index.html") entryHtmlSha256=hash(expected);
    if (f.type!=="chunk") continue; // byte-checked only; no attribution for CSS or emitted PDF worker
    check([...f.imports,...f.dynamicImports].every(name=>emitted.includes(name)));
    // Vite can finalize preload references after generateBundle. Bind the same module map
    // to the FINAL output code/filename; never compare a pre-finalization digest to the stage.
    const ids=observed.get(f.fileName), finalIds=Object.entries(f.modules).filter(([,v])=>v.renderedLength>0).map(([k])=>k).sort();
    check(safeAsset.test(f.fileName) && /\.m?js$/.test(f.fileName) && ids && ids.length===finalIds.length && ids.every((id,i)=>id===finalIds[i]));
    const contributors=new Map<string,number>();
    let localJsModules=0, generatedModules=0, nonJsModules=0;
    for (const id of ids) {
      // Virtual commonjs shims, preload helpers and ?url references aren't the source module or the worker itself.
      if (id.startsWith("\0") || id.endsWith("?url")) {generatedModules++;continue;}
      check(path.isAbsolute(id) && !id.includes("?") && !id.includes("\0"));
      const actual=await realpath(id), dep=relative(modules,actual);
      check(dep || ["apps","packages","scripts"].some(dir=>relative(path.join(base,dir),actual)));
      if (!/\.[cm]?[jt]sx?$/.test(actual)) {nonJsModules++;continue;}
      if (!dep) {localJsModules++;continue;}
      const parts=dep.split(path.sep), start=parts.lastIndexOf("node_modules")+1, end=start+(parts[start]?.startsWith("@")?2:1);
      const name=parts.slice(start,end).join("/");check(name.length<=214 && namePattern.test(name) && parts.length>end);
      const dir=path.join(modules,...parts.slice(0,end));let tag=packageByDirectory.get(dir);
      if (!tag) {
        const p=JSON.parse((await bytes(path.join(dir,"package.json"),512*1024)).toString());
        check(p.name===name && typeof p.version==="string" && p.version.length<=128 && versionPattern.test(p.version));
        tag=name+"@"+p.version;packageByDirectory.set(dir,tag);
      }
      contributors.set(tag,(contributors.get(tag)??0)+1);
    }
    chunks.push({file:f.fileName,sha256:hash(expected),bytes:expected.length,
      packages:[...contributors.keys()].sort().map(nameVersion=>({nameVersion,modules:contributors.get(nameVersion)!})),
      localJsModules,generatedModules,nonJsModules});
  }
  check(chunks.length===observed.size && entryHtmlSha256);
  chunks.sort((a,b)=>a.file<b.file?-1:a.file>b.file?1:0);
  return {scope:"Staged Vite renderer JS chunks only; all emitted assets and index.html byte-matched.",viteVersion,rollupVersion,entryHtmlSha256,
    matchedEmittedFiles:emitted.length,packages:[...new Set(chunks.flatMap(c=>c.packages.map(p=>p.nameVersion)))].sort(),chunks,
    limitations:"Positive Rollup rendered JS/TS modules per chunk, not post-minification package byte counts. No attribution for generated shims, URL stubs, PDF worker, CSS, non-JS or copied public assets. Not release provenance or a release SBOM."};
}
if (process.argv[1] && import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href) {
  try { check(process.argv.length===3);console.log(JSON.stringify(await inventoryRenderer(process.argv[2]),null,2)); }
  catch { console.error("Could not match the staged renderer to the trusted local Vite build and component metadata.");process.exitCode=1; }
}
