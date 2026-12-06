import { totalmem } from "node:os";
import { z } from "zod";
import { readBoundedJson } from "../api/grounded-provider";
import { localOllamaOrigin, requireLocalOllama } from "../../packages/core/local-ollama";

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

export type DesktopModel = {
  name: string;
  bytes: number;
  license: string;
  minimumRamGiB: number;
  enoughMemory: boolean;
  state: "verified" | "missing" | "unverified";
};

export type DesktopModelStatus = {
  localRuntimeReady: boolean;
  memoryGiB: number;
  models: DesktopModel[];
};

export async function inspectDesktopModels(memory = totalmem()): Promise<DesktopModelStatus> {
  const memoryGiB = Math.round(memory / 1024 ** 3 * 10) / 10;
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
  return {
    localRuntimeReady,
    memoryGiB,
    models: catalog.map(({ digest, ...preset }) => {
      const matches = installed.filter((model) => model.name === preset.name);
      const [model] = matches;
      const verified = matches.length === 1 && model.digest === digest && model.size === preset.bytes;
      return { ...preset, enoughMemory: memory >= preset.minimumRamGiB * 1024 ** 3,
        state: verified ? "verified" : matches.length ? "unverified" : "missing" };
    }),
  };
}

export async function verifyDesktopModel(name: unknown) {
  if (!catalog.some((model) => model.name === name)) return false;
  const status = await inspectDesktopModels();
  return status.localRuntimeReady && status.models.some((model) =>
    model.name === name && model.state === "verified" && model.enoughMemory);
}
