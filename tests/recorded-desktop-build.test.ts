import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { it, expect } from "vitest";
import { readPackagedBuild } from "../apps/desktop/recorded-build";
import { makeEmbeddedBuildIdentity } from "../scripts/check-embedded-build-identity";

it("only reports typed metadata matching its own packaged version; ignores dev packages, plain gitHead and sidecars", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(),"unilens-build-fixture-"));
  try {
    const version = "0.2.0", identity = makeEmbeddedBuildIdentity({repository:"peteVo/unilens",version,commit:"a".repeat(40),runId:"1234",attempt:1});
    const pkg = {name:"@unilens/desktop",version,gitHead:"b".repeat(40)};
    const source = path.join(root,"app.asar","package.json"); // synthetic unpacked layout, not a launched package
    await mkdir(path.dirname(source)); await writeFile(path.join(root,"package.json"),JSON.stringify({...pkg,unilensBuild:identity}));
    expect(readPackagedBuild(true,root,version)).toBeNull();
    await writeFile(source,JSON.stringify(pkg)); expect(readPackagedBuild(true,root,version)).toBeNull();
    await writeFile(source,JSON.stringify({...pkg,unilensBuild:identity}));
    expect(readPackagedBuild(true,root,version)).toStrictEqual(identity);
    expect(readPackagedBuild(false,root,version)).toBeNull();
    expect(readPackagedBuild(true,root,"0.2.1")).toBeNull();
    for (const content of [JSON.stringify({...pkg,unilensBuild:{...identity,publisher:"unknown"}}),
      JSON.stringify({...pkg,unilensBuild:{...identity,version:"0.2.1"}}),"not JSON"," ".repeat(65537)]) {
      await writeFile(source,content); expect(readPackagedBuild(true,root,version)).toBeNull();
    }
  } finally { await rm(root,{recursive:true,force:true}); }
});
