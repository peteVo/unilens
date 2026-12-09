import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { build } from "vite";
import { expect, it } from "vitest";
import { inventoryRenderer } from "../scripts/inventory-renderer-bundle";

it("matches real staged Rollup chunks and counts only their rendered package modules; refuses a mixed, incomplete or changed renderer", async () => {
  // Win32 may spell the default temp directory using an 8.3 alias while
  // Rollup resolves source IDs. Use the same canonical root in both builds.
  const temp=await mkdtemp(path.join(await realpath(os.tmpdir()),"unilens-renderer-inventory-"));
  const web=path.join(temp,"apps/web"), desk=path.join(temp,"apps/desktop"), config=path.join(temp,"vite.config.ts");
  const stage=path.join(temp,"dist"), assets=path.join(stage,"assets");
  try {
    await mkdir(path.join(web,"public"),{recursive:true});await mkdir(desk,{recursive:true});
    await writeFile(path.join(desk,"package.json"),JSON.stringify({build:{extraResources:[{from:"../../dist",to:"app"}]}}));
    await writeFile(config,"export default {build:{outDir:'../../dist',emptyOutDir:true,assetsInlineLimit:0}};");
    await writeFile(path.join(web,"index.html"),'<div id="app"></div><script type="module" src="/entry.js"></script>');
    await writeFile(path.join(web,"entry.js"),"import {n} from '@demo/observed'; import {ignored} from 'unused-pkg'; import worker from 'worker-pkg/worker.mjs?url'; import './style.css'; document.title=worker+n; import('./lazy.js').then(x=>x.next());");
    await writeFile(path.join(web,"style.css"),"body {color: purple}");
    await writeFile(path.join(web,"lazy.js"),"export const next=()=>document.title+=' ready';");
    await writeFile(path.join(web,"public/sw.js"),"/* not a bundled module */");
    for (const name of ["@demo/observed","unused-pkg","worker-pkg"]) {
      const dir=path.join(temp,"node_modules",name);
      await mkdir(dir,{recursive:true});
      await writeFile(path.join(dir,"package.json"),JSON.stringify({name,version:"1.2.3",type:"module",main:"index.js",sideEffects:false}));
      await writeFile(path.join(dir,"index.js"),"export const n=1, ignored=2;");
      if (name==="worker-pkg") await writeFile(path.join(dir,"worker.mjs"),"self.onmessage=()=>{};");
    }
    // No HTML, worker or package code executes. Compare the existing Vite config with and without the observer.
    await build({root:web,configFile:config,configLoader:"runner",logLevel:"silent",envFile:false});
    const result=await inventoryRenderer(stage,temp);
    expect(result.packages).toEqual(["@demo/observed@1.2.3"]);
    expect(result.chunks.length).toBe(2);
    expect(result.chunks.flatMap(c=>c.packages)).toEqual([{nameVersion:"@demo/observed@1.2.3",modules:1}]);
    expect(result.matchedEmittedFiles).toBe(5); // index.html, CSS, two JS chunks, opaque worker asset
    expect(JSON.stringify(result)).not.toContain(temp);
    expect(result.chunks.reduce((n,c)=>n+c.generatedModules,0)).toBeGreaterThan(0);
    for (const chunk of result.chunks) {
      const b=await readFile(path.join(stage,chunk.file));
      expect(chunk.bytes).toBe(b.length);expect(chunk.sha256).toBe(createHash("sha256").update(b).digest("hex"));
    }
    await writeFile(path.join(stage,"sw.js"),"/* changed copied public file: outside scope */");
    expect(await inventoryRenderer(stage,temp)).toEqual(result);
    const file=path.join(stage,result.chunks[0].file), original=await readFile(file);
    const changed=Buffer.from(original);changed[0]^=1;await writeFile(file,changed);
    await expect(inventoryRenderer(stage,temp)).rejects.toThrow("Unverifiable");await writeFile(file,original);
    await rename(file,file+".mixed.js");await expect(inventoryRenderer(stage,temp)).rejects.toThrow("Unverifiable");await rename(file+".mixed.js",file);
    await writeFile(path.join(assets,"unexpected.js"),"unexpected");
    await expect(inventoryRenderer(stage,temp)).rejects.toThrow("Unverifiable");await rm(path.join(assets,"unexpected.js"));
    const worker=(await readdir(assets)).find(n=>n.endsWith(".mjs"))!;
    await writeFile(path.join(assets,worker),"wrong worker bytes"); // no content attribution, but mixed staging still fails
    await expect(inventoryRenderer(stage,temp)).rejects.toThrow("Unverifiable");
  } finally {await rm(temp,{recursive:true,force:true});}
});
