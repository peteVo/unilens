import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { inventoryBackendBundle } from "../scripts/inventory-backend-bundle";

it("counts only positive esbuild contributions to an exact staged bundle, not installed or tree-shaken packages", async () => {
  const root=await mkdtemp(path.join(os.tmpdir(),"unilens-bundle-")), desk=path.join(root,"apps/desktop"), mods=path.join(root,"node_modules");
  try {
    await mkdir(desk,{recursive:true});
    const config = {scripts:{"bundle:api":"esbuild backend.ts --bundle --platform=node --format=esm --outfile=build/api.mjs --log-level=warning"},
      build:{files:["build/api.mjs"]}};
    const conf=path.join(desk,"package.json");
    await writeFile(conf,JSON.stringify(config));
    async function pkg(name:string,version:string,text:string,license:string) {
      const folder=path.join(mods,name);
      await mkdir(folder,{recursive:true});
      await writeFile(path.join(folder,"package.json"),JSON.stringify({name,version,license,type:"module",main:"./main.js",sideEffects:false}));
      await writeFile(path.join(folder,"main.js"),text);
    }
    await pkg("@demo/used","1.2.3","export const fixture = 'observed';","MIT");
    await pkg("tree-shaken","2.3.4","export const ignored = 'not bundled';","ISC");
    await pkg("not-imported","3.4.5","throw new Error('must not run');","ISC");
    await pkg("redacted-license","4.5.6","export const val = 42;","file:/private/fixture-notice");
    const entry=path.join(desk,"backend.ts");
    await writeFile(entry,"import {fixture} from '@demo/used'; import {ignored} from 'tree-shaken'; import {val} from 'redacted-license'; import {basename} from 'node:path'; export const summary = [fixture, val, basename('hello')];");
    // Use the workspace's own installed esbuild; never execute any generated JS.
    const {buildSync}=createRequire(path.resolve("apps/desktop/package.json"))("esbuild");
    buildSync({absWorkingDir:desk,entryPoints:["backend.ts"],bundle:true,platform:"node",format:"esm",outfile:"build/api.mjs",logLevel:"silent"});
    const staged=path.join(desk,"build/api.mjs"), bytes=await readFile(staged);
    const report=await inventoryBackendBundle(staged,root);
    expect(report.bytes).toBe(bytes.length); expect(report.sha256).toBe(createHash("sha256").update(bytes).digest("hex"));
    expect(report.packages).toEqual([
      {name:"@demo/used",version:"1.2.3",declaredLicense:"MIT",inputs:1,attributedBytes:expect.any(Number)},
      {name:"redacted-license",version:"4.5.6",declaredLicense:"not reported",inputs:1,attributedBytes:expect.any(Number)},
    ]);
    expect(report.packages.every(pkg=>pkg.attributedBytes>0)).toBe(true);
    expect(report.externalNodeBuiltins).toEqual(["node:path"]); expect(report.local.inputs).toBe(1);
    const serialized=JSON.stringify(report);
    for (const excluded of [root,"fixture-notice","tree-shaken","not-imported"]) expect(serialized).not.toContain(excluded);
    expect(await inventoryBackendBundle(staged,root)).toEqual(report);

    const changed=Buffer.from(bytes);changed[changed.length-1]^=1;await writeFile(staged,changed);
    await expect(inventoryBackendBundle(staged,root)).rejects.toThrow("Unverifiable");
    await writeFile(staged,bytes);
    await writeFile(conf, JSON.stringify({...config,scripts:{"bundle:api":"a different recipe"}}));
    await expect(inventoryBackendBundle(staged,root)).rejects.toThrow("Unverifiable");
    await writeFile(conf,JSON.stringify(config));
    const manifest=path.join(mods,"@demo/used/package.json");
    const before=JSON.parse(await readFile(manifest,"utf8"));
    await writeFile(manifest,JSON.stringify({...before,name:"not-the-resolved-package"}));
    await expect(inventoryBackendBundle(staged,root)).rejects.toThrow("Unverifiable");
  } finally { await rm(root,{recursive:true,force:true}); }
});
