// Linux hosted diagnostic only. Never enumerate a process tree. Linux /proc/uptime's
// first field is boot time to centiseconds; stat field 22 is PID creation in USER_HZ
// ticks since boot (NOT entry into Electron code, exec time, or a CPU profile).
import { openSync, readSync, closeSync } from "node:fs";
import { execFileSync } from "node:child_process";

const base = {schemaVersion:1, measurement:"installed-deb-owned-main-creation-bounds"} as const;
export const unavailable = () => ({...base, available:false, sampleCount:0} as const);
function limited(file:string) {
  const fd = openSync(file,"r");
  try {
    const data = Buffer.alloc(4097);
    const n = readSync(fd,data,0,data.length,null);
    if (n < 1 || n === data.length || data[n-1] !== 10) throw Error("Unavailable");
    return data.toString("utf8",0,n);
  } finally { closeSync(fd); }
}
function uptimeMs(line:string) {
  const m = /^(\d{1,10})\.(\d{2})\s+\d{1,14}\.\d{2}\n$/.exec(line);
  if (!m) throw Error("Unavailable");
  return BigInt(m[1])*1000n + BigInt(m[2])*10n;
}
// Serialized by Playwright into the already verified Electron main process. Read only
// /proc/self/stat there, never a numeric PID path that could race exit/PID reuse.
// Return no other /proc fields. This function must stay self-contained.
export function readOwnBirth() {
  const fs = process.getBuiltinModule("node:fs") as typeof import("node:fs");
  const fd = fs.openSync("/proc/self/stat","r");
  try {
    const data = Buffer.alloc(4097), n = fs.readSync(fd,data,0,data.length,null);
    if (n < 1 || n === data.length || data[n-1] !== 10) return null;
    const line = data.toString("utf8",0,n), end = line.lastIndexOf(") ");
    if (!line.startsWith(process.pid+" (") || end < 2) return null;
    // comm may itself contain spaces or ')' characters. Field 3 is the first after it.
    const ticks = line.slice(end+2).trimEnd().split(" ")[19];
    return /^\d{1,16}$/.test(ticks ?? "") ? {pid:process.pid,ticks} : null;
  } finally { fs.closeSync(fd); }
}

export function creationBounds(pre:string, post:string, launchNs:bigint, ticks:bigint, hz:bigint) {
  try {
    const left = uptimeMs(pre), right = uptimeMs(post);
    if (launchNs < 0n || launchNs > 60_000_000_000n || ticks < 0n || hz < 1n || hz > 10_000n) return unavailable();
    const floorMs = Number(launchNs/1_000_000n), ceilMs = Number((launchNs+999_999n)/1_000_000n);
    const bornLo = ticks*1000n/hz, bornHi = ((ticks+1n)*1000n + hz-1n)/hz;
    // The pre-read is before the await, the post-read after it. Their locations within
    // one centisecond, and the creation tick, are not known more precisely than this.
    const span = right+10n-left;
    if (right < left || span < BigInt(floorMs) || span > BigInt(ceilMs+100) ||
        bornHi < left || bornLo > right+10n) return unavailable();
    const preMax = Math.min(ceilMs,Number(bornHi-left));
    const postMax = Math.min(ceilMs,Number(right+10n-bornLo));
    if (preMax+postMax < floorMs) return unavailable();
    // Work in elapsed time, not wall-clock epoch. Delays around the two reads only
    // widen the bounds; a large clock discrepancy yields no attribution.
    return {...base, available:true, sampleCount:1, observedLaunchMs:Math.round(Number(launchNs)/1e6),
      beforeMainPidCreationMs:{min:Math.max(0,floorMs-postMax),max:preMax},
      afterMainPidCreationMs:{min:Math.max(0,floorMs-preMax),max:postMax}} as const;
  } catch { return unavailable(); }
}

export function readBootClock() {
  try { return limited("/proc/uptime"); } catch { return undefined; }
}
export function reportOwnedMain(pre:string|undefined, post:string|undefined, launchNs:bigint,
  child:number|undefined, main:{pid:number;ticks:string}|null) {
  if (!pre || !post || !child || !Number.isSafeInteger(child) || child <= 0 || child!==main?.pid || !/^\d{1,16}$/.test(main.ticks)) return unavailable();
  try {
    const ticks = BigInt(main.ticks);
    const clock = execFileSync("/usr/bin/getconf",["CLK_TCK"],{encoding:"utf8",env:{LC_ALL:"C"},timeout:1000,maxBuffer:64});
    if (!/^[1-9]\d{0,4}\n$/.test(clock)) return unavailable();
    return creationBounds(pre,post,launchNs,ticks,BigInt(clock.trim()));
  } catch { return unavailable(); }
}
