import { totalmem } from "node:os";
import { createHash } from "node:crypto";
import { statfs } from "node:fs/promises";
import { z } from "zod";
import { readBoundedJson } from "../api/grounded-provider";
import { localOllamaOrigin, requireLocalOllama } from "../../packages/core/local-ollama";
import { readBoundedNdjson, readBoundedText } from "../../packages/core/ndjson";

// Digests cover the registry manifests, including the identified model and license layers.
const catalog = [
  { name: "qwen2.5:1.5b", bytes: 986061892, license: "Apache-2.0", minimumRamGiB: 4,
    digest: "65ec06548149b04c096a120e4a6da9d4017ea809c91734ea5631e89f96ddc57b" },
  { name: "qwen3:4b-instruct", bytes: 2497293803, license: "Apache-2.0", minimumRamGiB: 8,
    digest: "0edcdef34593eac1aa2be9c7d06c432dcf81945adca5eca2f27662c18f168ba0" },
] as const;

const inventory = z.object({ models: z.array(z.object({
  name: z.string().max(250),
  size: z.number().safe().nonnegative().optional(),
  digest: z.string().max(64).optional(),
})).max(500) });

export type DesktopRuntimeState = "ready" | "cloud-enabled" | "stopped" | "not-installed";

export type DesktopModelTestResult =
  | { ok: true; model: string; latencyMs: number; sample: string }
  | { ok: false; reason: "unverified" | "runtime-unavailable" | "inference-failed" };

export type DesktopModel = {
  name: string;
  bytes: number;
  license: string;
  minimumRamGiB: number;
  enoughMemory: boolean;
  enoughDisk: boolean;
  recommended: boolean;
  state: "verified" | "missing" | "unverified";
};

export type DesktopModelStatus = {
  localRuntimeReady: boolean;
  runtimeState: DesktopRuntimeState;
  memoryGiB: number;
  freeDiskGiB: number | null;
  recommendedModel: string | null;
  models: DesktopModel[];
};

export type DesktopModelTransferErrorCode =
  | "disk-space"
  | "runtime-unavailable"
  | "manifest-mismatch"
  | "download-failed"
  | "verification-failed";

export type DesktopModelTransfer = {
  name: string;
  status: "working" | "complete" | "cancelled" | "failed";
  completed: number;
  bytes: number;
  errorCode?: DesktopModelTransferErrorCode;
};

export async function inspectDesktopModels(
  memory = totalmem(),
  options?: {
    storageDirectory?: string;
    runtimeState?: DesktopRuntimeState;
    freeBytes?: (dir: string) => Promise<number>;
  },
): Promise<DesktopModelStatus> {
  const memoryGiB = Math.round(memory / 1024 ** 3 * 10) / 10;
  let freeBytesValue: number | null = null;
  if (options?.storageDirectory) {
    try {
      freeBytesValue = await (options.freeBytes ?? availableBytes)(options.storageDirectory);
    } catch {
      freeBytesValue = null;
    }
  }
  const freeDiskGiB = freeBytesValue === null ? null : Math.round((freeBytesValue / 1024 ** 3) * 10) / 10;
  let localRuntimeReady = false;
  let installed: z.infer<typeof inventory>["models"] = [];
  try {
    await requireLocalOllama();
    const signal = AbortSignal.timeout(3000);
    const response = await fetch(localOllamaOrigin + "/api/tags", { redirect: "manual", signal });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error("Local model inventory is unavailable");
    }
    installed = inventory.parse(await readBoundedJson(response, 128 * 1024, signal)).models;
    localRuntimeReady = true;
  } catch {
    // The local workspace remains usable when Ollama is unavailable or cloud mode is enabled.
  }
  const runtimeState: DesktopRuntimeState = localRuntimeReady ? "ready" : (options?.runtimeState ?? "stopped");
  const eligible = catalog.filter((preset) => memory >= preset.minimumRamGiB * 1024 ** 3);
  const recommendedModel = eligible.length
    ? [...eligible].sort((a, b) => b.minimumRamGiB - a.minimumRamGiB)[0].name
    : null;
  return {
    localRuntimeReady,
    runtimeState,
    memoryGiB,
    freeDiskGiB,
    recommendedModel,
    models: catalog.map(({ digest, ...preset }) => {
      const matches = installed.filter((model) => model.name === preset.name);
      const [model] = matches;
      const verified = matches.length === 1 && model.digest === digest && model.size === preset.bytes;
      return {
        ...preset,
        enoughMemory: memory >= preset.minimumRamGiB * 1024 ** 3,
        enoughDisk: freeBytesValue === null ? true : freeBytesValue >= preset.bytes + 1024 ** 3,
        recommended: preset.name === recommendedModel,
        state: verified ? "verified" : matches.length ? "unverified" : "missing",
      };
    }),
  };
}

export async function verifyDesktopModel(name: unknown) {
  if (!catalog.some((model) => model.name === name)) return false;
  const status = await inspectDesktopModels();
  return status.localRuntimeReady && status.models.some((model) =>
    model.name === name && model.state === "verified" && model.enoughMemory);
}

const layerSchema = z.object({ digest: z.string().regex(/^sha256:[0-9a-f]{64}$/), size: z.number().safe().nonnegative() });
const manifestSchema = z.object({ config: layerSchema, layers: z.array(layerSchema).max(64) });
const progressSchema = z.object({
  status: z.string().max(120).optional(),
  digest: z.string().regex(/^sha256:[0-9a-f]{64}$/).optional(),
  total: z.number().safe().nonnegative().optional(),
  completed: z.number().safe().nonnegative().optional(),
  error: z.string().max(2048).optional(),
});

async function reviewedLayers(model: (typeof catalog)[number], signal: AbortSignal) {
  const [name, tag] = model.name.split(":");
  const bounded = AbortSignal.any([signal, AbortSignal.timeout(6000)]);
  const registry = "https://registry.ollama.ai/v2/library/";
  const response = await fetch(`${registry}${name}/manifests/${tag}`, { redirect: "manual", signal: bounded });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error("The reviewed registry manifest is unavailable");
  }
  let text = "";
  await readBoundedText(response, 32 * 1024, bounded, (chunk) => { text += chunk; });
  if (createHash("sha256").update(text).digest("hex") !== model.digest)
    throw new Error("The registry manifest differs from the reviewed model");
  const { config, layers } = manifestSchema.parse(JSON.parse(text));
  if ([config, ...layers].reduce((sum, { size }) => sum + size, 0) !== model.bytes)
    throw new Error("The reviewed model size does not match");
  return new Map([config, ...layers].map(({ digest, size }) => [digest, size]));
}

async function availableBytes(directory: string) {
  const { bavail, bsize } = await statfs(directory);
  return bavail * bsize;
}

export function createDesktopModelTransfers(storageDirectory: string, {
  freeBytes = availableBytes, memory = totalmem,
} = {}) {
  let state: DesktopModelTransfer | null = null;
  let active: Promise<void> | undefined;
  let controller: AbortController | undefined;
  let removing = false;

  return {
    status: () => state,
    start(name: unknown) {
      const model = catalog.find((preset) => preset.name === name);
      if (!model || active || removing || memory() < model.minimumRamGiB * 1024 ** 3) return false;
      const manual = new AbortController();
      controller = manual;
      const signal = AbortSignal.any([manual.signal, AbortSignal.timeout(90 * 60_000)]);
      const job: DesktopModelTransfer = { name: model.name, status: "working", completed: 0, bytes: model.bytes };
      state = job;
      active = (async () => {
        let errorCode: DesktopModelTransferErrorCode = "download-failed";
        try {
          try {
            await requireLocalOllama(signal);
          } catch {
            errorCode = "runtime-unavailable";
            throw new Error("Local Ollama is unavailable");
          }
          if (await freeBytes(storageDirectory) < model.bytes + 1024 ** 3) {
            errorCode = "disk-space";
            throw new Error("Insufficient space on the workspace volume");
          }
          let layers: Map<string, number>;
          try {
            layers = await reviewedLayers(model, signal);
          } catch {
            errorCode = "manifest-mismatch";
            throw new Error("Manifest verification failed");
          }
          const response = await fetch(localOllamaOrigin + "/api/pull", {
            method: "POST", redirect: "manual", signal,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ model: model.name, stream: true }),
          });
          if (!response.ok) {
            await response.body?.cancel();
            throw new Error("The local download request failed");
          }
          let complete = false;
          const transferred = new Map<string, number>();
          await readBoundedNdjson(response, 16 * 1024 ** 2, signal, (value) => {
            const progress = progressSchema.parse(value);
            if (progress.error) throw new Error("Ollama reported a model download failure");
            if (progress.status === "success") complete = true;
            if (!progress.digest) return;
            const size = layers.get(progress.digest);
            if (size === undefined || (progress.total ?? size) > size || (progress.completed ?? 0) > size)
              throw new Error("Ollama returned an unexpected model layer");
            transferred.set(progress.digest, Math.max(transferred.get(progress.digest) ?? 0, progress.completed ?? 0));
            job.completed = [...transferred.values()].reduce((sum, bytes) => sum + bytes, 0);
          });
          if (!complete || !(await verifyDesktopModel(model.name))) {
            errorCode = "verification-failed";
            throw new Error("The downloaded model could not be verified");
          }
          signal.throwIfAborted();
          job.completed = job.bytes;
          delete job.errorCode;
          job.status = "complete";
        } catch {
          if (manual.signal.aborted) {
            delete job.errorCode;
            job.status = "cancelled";
          } else {
            job.errorCode = errorCode;
            job.status = "failed";
          }
        } finally {
          active = undefined;
          controller = undefined;
        }
      })();
      return true;
    },
    cancel() {
      controller?.abort();
    },
    async remove(name: unknown) {
      if (active || removing || !catalog.some((model) => model.name === name)) return false;
      removing = true;
      try {
        const status = await inspectDesktopModels();
        if (!status.models.some((model) => model.name === name && model.state === "verified")) return false;
        const response = await fetch(localOllamaOrigin + "/api/delete", {
          method: "DELETE", redirect: "manual", signal: AbortSignal.timeout(6000),
          headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model: name }),
        });
        await response.body?.cancel();
        return response.ok;
      } catch {
        return false;
      } finally {
        removing = false;
      }
    },
    async stop() {
      controller?.abort();
      await active;
    },
  };
}

const chatReplySchema = z.object({ message: z.object({ content: z.string() }) });

export async function testDesktopModel(name: unknown): Promise<DesktopModelTestResult> {
  if (typeof name !== "string" || !catalog.some((model) => model.name === name)) {
    return { ok: false, reason: "unverified" };
  }
  if (!(await verifyDesktopModel(name))) {
    return { ok: false, reason: "unverified" };
  }
  const started = performance.now();
  const signal = AbortSignal.timeout(15_000);
  try {
    const response = await fetch(localOllamaOrigin + "/api/chat", {
      method: "POST",
      redirect: "manual",
      signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: name,
        stream: false,
        messages: [{ role: "user", content: "Reply with OK." }],
        options: { temperature: 0, num_predict: 16 },
      }),
    });
    if (!response.ok) {
      await response.body?.cancel();
      return { ok: false, reason: "inference-failed" };
    }
    const parsed = chatReplySchema.parse(await readBoundedJson(response, 64 * 1024, signal));
    const sample = parsed.message.content.replace(/[\u0000-\u001F\u007F]/g, " ").trim().slice(0, 80);
    if (!sample) return { ok: false, reason: "inference-failed" };
    return {
      ok: true,
      model: name,
      latencyMs: Math.max(1, Math.round(performance.now() - started)),
      sample,
    };
  } catch {
    return { ok: false, reason: "inference-failed" };
  }
}
