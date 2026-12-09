import { expect, it } from "vitest";
import { checkEmbeddedBuildIdentity as check, makeEmbeddedBuildIdentity as make } from "../scripts/check-embedded-build-identity";

const index = {repository:"peteVo/unilens", version:"0.2.0", commit:"a".repeat(40), runId:"123456789012345678",attempt:1};
const identity = make(index);
const bytes = (value:unknown) => new TextEncoder().encode(JSON.stringify(value));
const packaged = (patch:Record<string,unknown>={}) => bytes({name:"@unilens/desktop",version:"0.2.0",main:"main.mjs",...patch});

it("distinguishes absent metadata in current packages from an independently matched full source revision and build run", () => {
  expect(check(packaged(),index)).toStrictEqual({status:"absent"});
  expect(make({...index,displayLabel:"do not embed",path:"not for output"})).toStrictEqual({schemaVersion:1,...index});
  expect(check(packaged({unilensBuild:identity,description:"ignore"}),index)).toStrictEqual({status:"matched",identity});
  for (const patch of [{commit:"b".repeat(40)},{runId:"123456789012345679"},{attempt:2},{version:"0.2.1"}])
    expect(check(packaged({unilensBuild:{...identity,...patch}}),index)).toStrictEqual({status:"mismatch"});
  expect(check(packaged({version:"0.2.1",unilensBuild:identity}),index)).toStrictEqual({status:"mismatch"});
});

it("refuses malformed, partial or free-form identities instead of displaying untrusted labels", () => {
  for (const patch of [{schemaVersion:2},{repository:"alternate"},{commit:index.commit.slice(0,7)},
    {version:"v0.2.0"},{attempt:0},{runId:42},{runId:"01"},{display:"signed release"}])
    expect(check(packaged({unilensBuild:{...identity,...patch}}),index)).toStrictEqual({status:"invalid"});
  for (const raw of [new Uint8Array(),new Uint8Array(65537),new Uint8Array([0xff]),bytes("text"),packaged({name:"other"})])
    expect(check(raw,index)).toStrictEqual({status:"invalid"});
  expect(check(packaged({unilensBuild:identity}),{...index,commit:"master"})).toStrictEqual({status:"invalid"});
  expect(()=>make({...index,commit:"master"})).toThrow("Invalid candidate build context");
});
