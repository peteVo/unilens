import { runInNewContext } from "node:vm";
import { expect, it } from "vitest";
import { creationBounds, readOwnBirth, reportOwnedMain, unavailable } from "../scripts/linux-main-lifetime";

it("bounds a launch largely before or after child creation, without equating either with Electron initialization", () => {
  const first = "1000.00 1234.00\n", last = "1004.01 1238.00\n", elapsed = 4_000_400_000n;
  expect(creationBounds(first,last,elapsed,100010n,100n)).toStrictEqual({
    schemaVersion:1, measurement:"installed-deb-owned-main-creation-bounds",sampleCount:1,available:true,observedLaunchMs:4000,
    beforeMainPidCreationMs:{min:80,max:110},afterMainPidCreationMs:{min:3890,max:3920},
  });
  expect(creationBounds(first,last,elapsed,100398n,100n)).toMatchObject({
    available:true,beforeMainPidCreationMs:{min:3960,max:3990},afterMainPidCreationMs:{min:10,max:40},
  });
});
it("returns unavailable for missing ownership, unrelated ticks, wide clock uncertainty and invalid data", () => {
  const first = "1000.00 1234.00\n", last = "1004.01 1238.00\n", elapsed = 4_000_400_000n;
  for (const args of [
    [first,last,elapsed,99990n,100n], [first,last,elapsed,100405n,100n], [first,last,elapsed,100010n,0n],
    [first,"1006.00 0.00\n",elapsed,100010n,100n], [first,first,elapsed,100010n,100n],
    [last,first,elapsed,100010n,100n], ["unavailable",last,elapsed,100010n,100n],
  ] as const) expect(creationBounds(...args as Parameters<typeof creationBounds>)).toStrictEqual(unavailable());
  // Must not query the OS for mismatched process identities or invalid clocks.
  expect(reportOwnedMain(first,last,elapsed,42,{pid:24,ticks:"100010"})).toStrictEqual(unavailable());
  expect(reportOwnedMain(first,last,elapsed,42,null)).toStrictEqual(unavailable());
});


it("reads its own birth tick as a serializable Electron callback using only synthetic process data", () => {
  const fakePid = 42, fields = ["S",...Array(18).fill("0"),"12345","0"];
  let line = fakePid+" (synthetic (main) app) "+fields.join(" ")+"\n", closed = 0;
  const fakeFs = {
    openSync(path:string,mode:string) { expect([path,mode]).toEqual(["/proc/self/stat","r"]); return 9; },
    readSync(fd:number,b:Buffer) {expect(fd).toBe(9);return b.write(line);},
    closeSync(fd:number) {expect(fd).toBe(9);closed++;},
  };
  const testOnly = () => runInNewContext("("+readOwnBirth.toString()+")()",{
    Buffer, process:{pid:fakePid,getBuiltinModule:(name:string) => {expect(name).toBe("node:fs");return fakeFs;}},
  });
  expect(testOnly()).toEqual({pid:42,ticks:"12345"});
  line = "wrong identity\n"; expect(testOnly()).toBeNull(); expect(closed).toBe(2);
});
