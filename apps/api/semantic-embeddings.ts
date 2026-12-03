import { z } from "zod";
import { localOllamaOrigin, requireLocalOllama } from "../../packages/core/local-ollama";
import { readBoundedJson } from "./grounded-provider";

const embeddings = z.object({
  embeddings: z.array(z.array(z.number().finite()).min(1).max(4096)).min(1).max(17),
});

export async function embedLocally(model: string, input: string[], callerSignal: AbortSignal) {
  const signal = AbortSignal.any([callerSignal, AbortSignal.timeout(15_000)]);
  signal.throwIfAborted();
  await requireLocalOllama(signal);
  signal.throwIfAborted();
  const response = await fetch(localOllamaOrigin + "/api/embed", {
    method: "POST",
    redirect: "manual",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model, input, truncate: false, keep_alive: 0 }),
  });
  if (!response.ok) {
    void response.body?.cancel().catch(() => undefined);
    throw new Error("Local embeddings unavailable");
  }
  return embeddings.parse(await readBoundedJson(response, 2 * 1024 * 1024, signal)).embeddings;
}
