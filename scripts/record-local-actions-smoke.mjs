// Fixed-scope CI evidence. Filter a bounded smoke log; never publish the raw log.
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, open, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import path from "node:path";
import assert from "node:assert/strict";

const observation = "unilens-local-file-actions-v1";
const flags = { calendarPreviewNoImport:true, explicitCalendarImport:true, selectedManagedPdfVerified:true };
const supported = {"linux-deb-x64":"unilens-desktop_0.2.0_amd64.deb","windows-nsis-x64":"UniLens-0.2.0-windows-x64-setup.exe"};

export function localActionsRecord(text, pin) {
  assert.ok(Buffer.byteLength(text) <= 64 * 1024);
  const marker = `"observation":"${observation}"`;
  const tagged = text.split(/\r?\n/).map(line=>line.trim()).filter(line=>line.includes(marker));
  assert.equal(tagged.length,1);
  assert.deepEqual(JSON.parse(tagged[0]), {observation,locale:"de",...flags});
  assert.ok(pin.repository==="peteVo/unilens" && /^[0-9a-f]{40}$/.test(pin.commit) &&
    /^[1-9][0-9]{0,17}$/.test(pin.runId) && pin.attempt==="1" &&
    Object.hasOwn(supported,pin.target) && /^[0-9a-f]{64}$/.test(pin.installerSha256));
  const {repository, commit, runId, attempt, target, installerSha256} = pin;
  return {observation,locale:"de",...flags,repository,commit,runId,attempt,target,installerSha256};
}

let phase = "arguments";
async function main([log, installer, target, out]) {
  assert.ok(process.argv.length===6 && Object.hasOwn(supported,target) && path.basename(installer)===supported[target]);
  phase="bounded input files";
  const logStat=await lstat(log), fileStat=await lstat(installer);
  assert.ok(logStat.isFile() && logStat.size>0 && logStat.size<=64*1024 &&
    fileStat.isFile() && fileStat.size>0 && fileStat.size<1024**3);
  const handle=await open(log,"r");
  let text;
  try {
    const data=Buffer.alloc(logStat.size+1);
    const result=await handle.read(data,0,data.length,0);
    assert.equal(result.bytesRead,logStat.size);
    text=data.subarray(0,result.bytesRead).toString("utf8");
  } finally {await handle.close();}
  phase="installer digest";
  const hash=createHash("sha256");
  for await (const chunk of createReadStream(installer)) hash.update(chunk);
  const env=process.env;
  phase="observation and pins";
  const report=localActionsRecord(text,{repository:env.GITHUB_REPOSITORY,commit:env.GITHUB_SHA,runId:env.GITHUB_RUN_ID,
    attempt:env.GITHUB_RUN_ATTEMPT,target,installerSha256:hash.digest("hex")});
  phase="writing bounded report";
  await writeFile(out,JSON.stringify(report)+"\n",{flag:"wx"});
}

if(process.argv[1] && import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href) {
  try {await main(process.argv.slice(2));}
  catch {console.error("Installed feature evidence rejected at " + phase + ".");process.exitCode=1;}
}
