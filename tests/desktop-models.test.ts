import { afterEach, expect, test, vi } from "vitest";
import { inspectDesktopModels, verifyDesktopModel } from "../apps/desktop/local-models";

const tag = {
  name: "qwen2.5:1.5b", size: 986061892,
  digest: "65ec06548149b04c096a120e4a6da9d4017ea809c91734ea5631e89f96ddc57b",
};
const origin = "http://127.0.0.1:11434";
afterEach(() => vi.unstubAllGlobals());

test("lists only reviewed local models, verifies the full manifest and shows the CPU-only memory floor", async () => {
  const fixture = vi.fn(async (url: string, init?: RequestInit) => {
    expect(init?.redirect).toBe("manual");
    if (url === origin + "/api/status") return Response.json({ cloud: { disabled: true } });
    expect(url).toBe(origin + "/api/tags");
    return Response.json({ models: [tag, { ...tag, name: "qwen3:4b-instruct" }, { ...tag, name: "unknown" }] });
  });
  vi.stubGlobal("fetch", fixture);
  const status = await inspectDesktopModels(6 * 1024 ** 3);
  expect(status).toMatchObject({ localRuntimeReady: true, memoryGiB: 6, models: [
    { name: "qwen2.5:1.5b", state: "verified", enoughMemory: true },
    { name: "qwen3:4b-instruct", state: "unverified", enoughMemory: false },
  ] });
  expect(fixture).toHaveBeenCalledTimes(2);
});

test("stays offline for unknown models and declines an Ollama daemon with cloud enabled", async () => {
  const fixture = vi.fn(async (_url: string) => Response.json({ cloud: { disabled: false } }));
  vi.stubGlobal("fetch", fixture);
  expect(await verifyDesktopModel("unknown/cloud")).toBe(false);
  expect(fixture).not.toHaveBeenCalled();
  expect(await verifyDesktopModel(tag.name)).toBe(false);
  expect(fixture).toHaveBeenCalledTimes(1);
  expect(fixture.mock.calls[0][0]).toBe(origin + "/api/status");
});
