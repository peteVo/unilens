// From the same trusted checkout/dependency layout used for the build:
// node --import tsx scripts/inventory-backend-bundle.ts <staging-directory>/api.mjs
// The selected file must be named api.mjs. Rebuilds to memory only; never runs the application.
import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { lstat, open, realpath } from "node:fs/promises";
import { createRequire, isBuiltin } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const project = fileURLToPath(new URL("../", import.meta.url));
const desktopRequire = createRequire(path.join(project,"apps/desktop/package.json"));
const recipe = "esbuild backend.ts --bundle --platform=node --format=esm --outfile=build/api.mjs --log-level=warning";
const namePattern = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/;
const versionPattern = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const licenses = new Set(["MIT","ISC","BSD-2-Clause","BSD-3-Clause","Apache-2.0","MPL-2.0"]);
function check(ok: unknown): asserts ok { if (!ok) throw Error("Unverifiable backend inventory."); }

async function bounded(file:string, max:number) {
  const before = await lstat(file);
  check(before.isFile() && before.size > 0 && before.size <= max);
  const f = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const s = await f.stat();
    check(s.isFile() && s.dev === before.dev && s.ino === before.ino && s.size === before.size);
    const buf = Buffer.alloc(s.size);
    for (let offset=0;offset<buf.length;) {
      const n = (await f.read(buf,offset,buf.length-offset,offset)).bytesRead; check(n>0); offset += n;
    }
    const after = await f.stat();
    check(after.mtimeMs===s.mtimeMs && after.ctimeMs===s.ctimeMs && after.size === s.size);
    return buf;
  } finally { await f.close(); }
}
function contained(base:string, file:string) {
  const rel = path.relative(base,file);
  return rel && !path.isAbsolute(rel) && rel !== ".." && !rel.startsWith(".."+path.sep) ? rel : null;
}

type Output = {entryPoint:string;bytes:number;inputs:Record<string,{bytesInOutput:number}>;imports:{path:string;external?:boolean}[]};
type Package = {name:string;version:string;license?:string};
export async function inventoryBackendBundle(file:string, root = project) {
  check(path.basename(file)==="api.mjs");
  const staged = await bounded(file, 16*1024*1024), checkout = await realpath(root);
  const desktop = path.join(checkout,"apps/desktop"), modules = await realpath(path.join(checkout,"node_modules"));
  const config = JSON.parse((await bounded(path.join(desktop,"package.json"),128*1024)).toString());
  check(config.scripts?.["bundle:api"] === recipe && config.build?.files?.includes("build/api.mjs"));
  const esbuild = desktopRequire("esbuild") as { version:string; build(options:object):Promise<{
    outputFiles:{contents:Uint8Array}[];metafile:{outputs:Record<string,Output>};
  }>};
  const built = await esbuild.build({absWorkingDir:desktop,entryPoints:["backend.ts"],bundle:true,
    platform:"node",format:"esm",outfile:"build/api.mjs",metafile:true,write:false,logLevel:"silent"});
  const outputs=Object.entries(built.metafile.outputs);
  check(outputs.length===1 && outputs[0][0].replaceAll("\\","/")==="build/api.mjs" && built.outputFiles.length===1);
  const out=outputs[0][1]; check(out.entryPoint==="backend.ts");
  check(out.bytes===staged.length && staged.equals(built.outputFiles[0].contents));
  const inputs = Object.entries(out.inputs); check(inputs.length>0 && inputs.length<=8192);
  const packages = new Map<string,{name:string;version:string;declaredLicense:string;inputs:number;attributedBytes:number}>();
  const manifests = new Map<string,Package>();
  let localInputs=0, localBytes=0;
  for (const [source,{bytesInOutput:bytes}] of inputs) {
    check(Number.isSafeInteger(bytes) && bytes>=0 && bytes<=staged.length);
    if (!bytes) continue; // resolution or tree-shaken presence is not a contribution to this output
    const real = await realpath(path.resolve(desktop,source)), rel = contained(modules,real);
    if (!rel) {
      check(["apps","packages","scripts"].some(dir=>contained(path.join(checkout,dir),real)));
      localInputs++; localBytes+=bytes; continue;
    }
    // Follow the deepest actual package boundary, including pnpm's nested node_modules.
    const parts = rel.split(path.sep), start=parts.lastIndexOf("node_modules")+1;
    const end=start+(parts[start]?.startsWith("@") ? 2 : 1), name=parts.slice(start,end).join("/");
    check(name.length<=214 && namePattern.test(name) && parts.length>end);
    const directory=path.join(modules,...parts.slice(0,end));
    let manifest=manifests.get(directory);
    if (!manifest) {
      manifest=JSON.parse((await bounded(path.join(directory,"package.json"),512*1024)).toString()) as Package;
      check(manifest.name===name && typeof manifest.version==="string" && manifest.version.length<=128 && versionPattern.test(manifest.version));
      manifests.set(directory,manifest);
    }
    const key=name+"@"+manifest.version;
    const declaredLicense=licenses.has(manifest.license ?? "") ? manifest.license! : "not reported";
    const row=packages.get(key) ?? {name,version:manifest.version,declaredLicense,inputs:0,attributedBytes:0};
    check(row.declaredLicense===declaredLicense);
    row.inputs++;row.attributedBytes+=bytes;packages.set(key,row);
  }
  // Refuse a changed external-dependency policy rather than omit an unknown runtime package.
  check(out.imports.every(i=>i.external===true && isBuiltin(i.path)));
  return {
    scope:"Desktop build/api.mjs only; staged bytes equal a local in-memory esbuild rebuild.",
    method:"Positive per-input output bytes from esbuild; names, versions and selected license declarations from contributing package roots.",
    esbuildVersion:esbuild.version, bytes:staged.length, sha256:createHash("sha256").update(staged).digest("hex"),
    local:{inputs:localInputs,attributedBytes:localBytes},
    packages:[...packages].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([,v])=>v),
    externalNodeBuiltins:[...new Set(out.imports.map(i=>i.path))].sort(),
    limitations:"Does not authenticate the checkout, manifest declarations, candidate or ASAR. Excludes renderer, PDF worker, native runtime, assets and unused inputs. Not a release SBOM.",
  };
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    check(process.argv.length===3);console.log(JSON.stringify(await inventoryBackendBundle(process.argv[2]),null,2));
  } catch { console.error("Could not match the staged api.mjs to the supported installed desktop build and component metadata."); process.exitCode=1; }
}
