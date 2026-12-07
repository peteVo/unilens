import { readFile } from "node:fs/promises";
import { afterEach, expect, test, vi } from "vitest";
import { createDesktopModelTransfers, inspectDesktopModels, testDesktopModel, verifyDesktopModel } from "../apps/desktop/local-models";

const tag = {
  name: "qwen2.5:1.5b", size: 986061892,
  digest: "65ec06548149b04c096a120e4a6da9d4017ea809c91734ea5631e89f96ddc57b",
};
const origin = "http://127.0.0.1:11434";
const registry = "https://registry.ollama.ai/v2/library/qwen2.5/manifests/1.5b";
const weights = "sha256:183715c435899236895da3869489cc30ac241476b4971a20285b1a462818a5b4";
const manifest = () => readFile("tests/fixtures/ollama-qwen2.5-1.5b-manifest.json", "utf8");
const transfers = () => createDesktopModelTransfers("synthetic-profile", { freeBytes: async () => 10 ** 10 });
afterEach(() => vi.unstubAllGlobals());

test("lists only reviewed local models, verifies the full manifest and shows the CPU-only memory floor", async () => {
  const fixture = vi.fn(async (url: string, init?: RequestInit) => {
    expect(init?.redirect).toBe("manual");
    if (url === origin + "/api/status") return Response.json({ cloud: { disabled: true } });
    expect(url).toBe(origin + "/api/tags");
    return Response.json({ models: [tag, { ...tag, name: "qwen3:4b-instruct" }, { ...tag, name: "unknown" }] });
  });
  vi.stubGlobal("fetch", fixture);
  const status = await inspectDesktopModels(6 * 1024 ** 3, {
    storageDirectory: "synthetic-profile",
    freeBytes: async () => 10 * 1024 ** 3,
  });
  expect(status).toMatchObject({
    localRuntimeReady: true,
    runtimeState: "ready",
    memoryGiB: 6,
    freeDiskGiB: 10,
    recommendedModel: "qwen2.5:1.5b",
    models: [
      { name: "qwen2.5:1.5b", state: "verified", enoughMemory: true, enoughDisk: true, recommended: true },
      { name: "qwen3:4b-instruct", state: "unverified", enoughMemory: false, enoughDisk: true, recommended: false },
    ],
  });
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

test("verifies a streamed download before enabling it and removes a reviewed local model on request", async () => {
  const contents = await manifest();
  let installed = false;
  const fixture = vi.fn(async (url: string, init?: RequestInit) => {
    expect(init?.redirect).toBe("manual");
    if (url === origin + "/api/status") return Response.json({ cloud: { disabled: true } });
    if (url === registry) return new Response(contents);
    if (url === origin + "/api/tags") return Response.json({ models: installed ? [tag] : [] });
    if (url === origin + "/api/pull") {
      expect(init?.method).toBe("POST");
      expect(JSON.parse(String(init?.body))).toEqual({ model: tag.name, stream: true });
      installed = true;
      return new Response(JSON.stringify({ digest: weights, completed: 1, total: 986048512 }) + '\n{"status":"success"}\n');
    }
    expect(url).toBe(origin + "/api/delete");
    expect(init?.method).toBe("DELETE");
    installed = false;
    return new Response(null, { status: 204 });
  });
  vi.stubGlobal("fetch", fixture);
  const job = transfers();
  try {
    expect(job.start("invalid")).toBe(false);
    expect(fixture).not.toHaveBeenCalled();
    expect(job.start(tag.name)).toBe(true);
    expect(job.start(tag.name)).toBe(false);
    await expect.poll(() => job.status()).toMatchObject({ status: "complete", completed: tag.size });
    expect(await job.remove(tag.name)).toBe(true);
    expect(installed).toBe(false);
  } finally {
    await job.stop();
  }
});

test("stops a cancelled transfer and rejects a changed manifest before a retry sends a pull", async () => {
  const contents = await manifest();
  let cancelFixture = true;
  let pullCalls = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (url === origin + "/api/status") return Response.json({ cloud: { disabled: true } });
    if (url === registry) return new Response(cancelFixture ? contents : "{}");
    expect(url).toBe(origin + "/api/pull");
    pullCalls++;
    return new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
    });
  }));
  const job = transfers();
  try {
    expect(job.start(tag.name)).toBe(true);
    await expect.poll(() => pullCalls).toBe(1);
    job.cancel();
    await expect.poll(() => job.status()?.status).toBe("cancelled");
    cancelFixture = false;
    expect(job.start(tag.name)).toBe(true);
    await expect.poll(() => job.status()?.status).toBe("failed");
    expect(job.status()?.errorCode).toBe("manifest-mismatch");
    expect(pullCalls).toBe(1);
  } finally {
    await job.stop();
  }
});

test("recommends the largest model fitting RAM, reports disk-space errors, and verifies live local AI replies", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 503 })));
  const highMem = await inspectDesktopModels(16 * 1024 ** 3, {
    storageDirectory: "synthetic-profile",
    runtimeState: "not-installed",
    freeBytes: async () => 1.5 * 1024 ** 3,
  });
  expect(highMem.runtimeState).toBe("not-installed");
  expect(highMem.recommendedModel).toBe("qwen3:4b-instruct");
  expect(highMem.models.every((m) => !m.enoughDisk)).toBe(true);
  const lowMem = await inspectDesktopModels(2 * 1024 ** 3, { runtimeState: "stopped" });
  expect(lowMem.runtimeState).toBe("stopped");
  expect(lowMem.recommendedModel).toBeNull();

  // Disk-space transfer failure code.
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    expect(url).toBe(origin + "/api/status");
    return Response.json({ cloud: { disabled: true } });
  }));
  const smallDisk = createDesktopModelTransfers("synthetic-profile", { freeBytes: async () => 500 * 1024 ** 2 });
  try {
    expect(smallDisk.start(tag.name)).toBe(true);
    await expect.poll(() => smallDisk.status()?.status).toBe("failed");
    expect(smallDisk.status()?.errorCode).toBe("disk-space");
  } finally {
    await smallDisk.stop();
  }

  // testDesktopModel rejects unverified/unknown and succeeds on verified cloud-disabled chat.
  expect(await testDesktopModel("unknown/model")).toEqual({ ok: false, reason: "unverified" });
  let chatReply = "OK";
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    expect(init?.redirect).toBe("manual");
    if (url === origin + "/api/status") return Response.json({ cloud: { disabled: true } });
    if (url === origin + "/api/tags") return Response.json({ models: [tag] });
    expect(url).toBe(origin + "/api/chat");
    return Response.json({ message: { content: chatReply } });
  }));
  const okResult = await testDesktopModel(tag.name);
  expect(okResult).toMatchObject({ ok: true, model: tag.name, sample: "OK" });
  chatReply = "   ";
  expect(await testDesktopModel(tag.name)).toEqual({ ok: false, reason: "inference-failed" });
});
