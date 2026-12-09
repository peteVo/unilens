// Explicit hosted unsigned-candidate packaging only. This records a build label,
// not a signature or the final digest. Never change an installed package.
import { execFileSync } from "node:child_process";
import { lstat, readFile, realpath, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { checkEmbeddedBuildIdentity, makeEmbeddedBuildIdentity } from "./check-embedded-build-identity";

export function packageBuildContext(env: NodeJS.ProcessEnv, checkedOut: string, value: unknown) {
  if (env.GITHUB_ACTIONS !== "true" || env.RUNNER_ENVIRONMENT !== "github-hosted" ||
      env.GITHUB_EVENT_NAME !== "workflow_dispatch" || env.GITHUB_WORKFLOW !== "Desktop candidates" ||
      checkedOut !== env.GITHUB_SHA || !/^[1-9][0-9]{0,3}$/.test(env.GITHUB_RUN_ATTEMPT ?? "") ||
      !value || typeof value !== "object" || !("name" in value) || value.name !== "@unilens/desktop" ||
      !("version" in value)) throw Error("Unsigned candidate build context is not verified");
  return makeEmbeddedBuildIdentity({repository:env.GITHUB_REPOSITORY, version:value.version, commit:checkedOut,
    runId:env.GITHUB_RUN_ID, attempt:Number(env.GITHUB_RUN_ATTEMPT)});
}
async function main([operation, consent, archive, ...extra]: string[]) {
  if (consent !== "--unsigned-hosted-candidate" || extra.length ||
      !["stage","check-asar"].includes(operation) || Boolean(archive) !== (operation === "check-asar"))
    throw Error("Invalid unsigned build operation");
  const root = path.resolve("apps/desktop/package.json");
  const stat = await lstat(root);
  if (!stat.isFile() || stat.size > 64 * 1024) throw Error("No desktop build manifest");
  const value = JSON.parse(await readFile(root,"utf8"));
  const git = (args:string[]) => execFileSync("git",args,{encoding:"utf8",timeout:5000,maxBuffer:64*1024}).trim();
  const expected = packageBuildContext(process.env,git(["rev-parse","HEAD"]),value);
  if (operation === "stage") {
    if (git(["diff","--name-only","HEAD","--","apps/desktop/package.json"]) || Object.hasOwn(value,"unilensBuild"))
      throw Error("No clean staging manifest");
    await writeFile(root,JSON.stringify({...value,unilensBuild:expected},null,2)+"\n");
  } else {
    const file = path.resolve(archive);
    const check = await lstat(file);
    if (path.basename(file) !== "app.asar" || !check.isFile() || check.size < 1 || check.size > 128*1024*1024 ||
        path.relative(file,await realpath(file)) !== "") throw Error("No exact app archive");
    // Use the already installed, pinned Electron Builder dependency to read just the manifest.
    const desktop = createRequire(root), builder = createRequire(desktop.resolve("electron-builder/package.json"));
    const { extractFile } = builder("@electron/asar") as {extractFile(p:string,n:string): Buffer};
    const verdict = checkEmbeddedBuildIdentity(extractFile(file,"package.json"),expected);
    if (verdict.status !== "matched") throw Error("Embedded package identity mismatch");
    console.log(JSON.stringify({status:"matched",commit:expected.commit, runId:expected.runId,attempt:expected.attempt, publisherSigned:false}));
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { await main(process.argv.slice(2)); }
  catch { console.error("Unsigned candidate build identity check failed."); process.exitCode=1; }
}
