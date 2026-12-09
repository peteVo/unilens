import { expect, it } from "vitest";
import { eligibleHost, observeStartup } from "../scripts/measure-deb-startup-phases";

const confirm = ["--confirm-disposable-runner"];
const hosted = {platform:"linux",arch:"x64",uid:1001,actions:"true",runner:"github-hosted"};
it("only accepts the explicit disposable hosted Linux invocation, without an override executable or profile", () => {
  expect(eligibleHost(confirm,hosted)).toBe(true);
  for (const args of [[], [...confirm,"extra"], ["--help"]]) expect(eligibleHost(args,hosted)).toBe(false);
  for (const diff of [{platform:"win32"},{arch:"arm64"},{uid:0},{uid:undefined},{runner:"self-hosted"},{actions:"false"}])
    expect(eligibleHost(confirm,{...hosted,...diff})).toBe(false);
});
function fixture(step:(s:string)=>Promise<void>) {
  return { electronLaunch:()=>step("launch"), firstWindow:()=>step("window"), selectSetupEnglish:()=>step("setup"),
    todayHeadingVisible:()=>step("today"), demoWorkspaceVisible:()=>step("demo"), firstRunButtonEnabled:()=>step("enabled"), firstRunActionReady:()=>step("ready") };
}
it("separates consecutive awaited phases and the Today heading endpoint from actual first-run action readiness", async () => {
  let time = 1000, i = 0;
  const intervals = [100.4, 8.4, 31.3, 0.3, 4.6, 5.4, 29.2], called:string[] = [];
  const sample = await observeStartup(fixture(async name => {
    await Promise.resolve(); called.push(name); time += intervals[i++];
  }),() => time);
  expect(sample).toStrictEqual({
    schemaVersion:2, measurement:"synthetic-fresh-profile-installed-deb-startup", sampleCount:1,
    phasesMs:{electronLaunch:100,firstWindow:9,selectSetupEnglish:31,todayHeadingVisible:0,demoWorkspaceVisible:5,firstRunButtonEnabled:5,firstRunActionReady:30},
    throughTodayMs:140,totalMs:180,
  });
  expect(called).toEqual(["launch","window","setup","today","demo","enabled","ready"]);
});
it("produces no partial sample on failure or a nonmonotonic measurement", async () => {
  const calls:string[] = [];
  const driver = fixture(async name => { calls.push(name); if (name === "today") throw Error("fixture"); });
  await expect(observeStartup(driver,() => 1)).rejects.toThrow("fixture");
  expect(calls).toEqual(["launch","window","setup","today"]);
  let tick = 2;
  await expect(observeStartup(driver,() => --tick)).rejects.toThrow("Invalid monotonic clock");
});
