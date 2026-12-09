import { afterEach, expect, it, vi } from "vitest";
import { archiveConfirmedSelection } from "../apps/web/src/rollover-action";

afterEach(()=>vi.unstubAllGlobals());
it("never submits invalid or oversized plans, and never applies an unconfirmed response or retries the write",async()=>{
  const send=vi.fn(), apply=vi.fn();vi.stubGlobal("fetch",send);
  for (const ids of [[],["a","a"],[""],["x".repeat(101)],Array.from({length:21},(_,i)=>String(i))])
    expect(await archiveConfirmedSelection(ids,apply)).toBe("stale");
  expect(send).not.toHaveBeenCalled();
  const mark={id:"a",archived_at:"2030-01-01T00:00:00.000Z"};
  for(const [i,courses] of [[mark],[mark,mark],[mark,{...mark,id:"other"}],[mark,{id:"b",archived_at:null}]].entries()) {
    send.mockResolvedValueOnce(Response.json({courses}));
    expect(await archiveConfirmedSelection(["a","b"],apply)).toBe("unknown");
    expect(send).toHaveBeenCalledTimes(i+1);
  }
  send.mockRejectedValueOnce(new Error("response lost"));
  expect(await archiveConfirmedSelection(["a","b"],apply)).toBe("unknown");
  expect(send).toHaveBeenCalledTimes(5);expect(apply).not.toHaveBeenCalled();
});
