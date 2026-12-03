import { z } from "zod";
import {
  localOllamaOrigin,
  requireLocalOllama,
} from "../../packages/core/local-ollama";
import { readBoundedNdjson, readBoundedText } from "../../packages/core/ndjson";

export type CompletionRequest = {
  messages: readonly { role: "system" | "user"; content: string; images?: readonly string[] }[];
  format: Record<string, unknown>;
  onProgress?: (characters: number) => void;
};

export type GroundedProvider = {
  complete(request: CompletionRequest, callerSignal?: AbortSignal): Promise<string>;
};

const maxCompletionResponseBytes = 128 * 1024;
const maxCompletionCharacters = 20_000;
const ollamaChunk = z.object({
  done: z.boolean(),
  done_reason: z.string().optional(),
  message: z.object({ content: z.string().max(maxCompletionCharacters) }),
});
const ollamaCompletion = ollamaChunk.extend({ done: z.literal(true) });

export async function readBoundedJson(
  response: Response,
  maxBytes: number,
  signal: AbortSignal,
): Promise<unknown> {
  let body = "";
  await readBoundedText(response, maxBytes, signal, (text) => { body += text; });
  signal.throwIfAborted();
  return JSON.parse(body);
}

async function readOllamaStream(
  response: Response,
  signal: AbortSignal,
  onProgress: NonNullable<CompletionRequest["onProgress"]>,
) {
  let content = "";
  let done = false;
  let reported = 0;

  function report() {
    reported = content.length;
    onProgress(reported);
    signal.throwIfAborted();
  }

  await readBoundedNdjson(response, maxCompletionResponseBytes, signal, (value) => {
    if (done) throw new Error("Unexpected data after completion");
    const chunk = ollamaChunk.parse(value);
    if (chunk.done_reason === "length") throw new Error("Incomplete answer");
    content += chunk.message.content;
    if (content.length > maxCompletionCharacters)
      throw new Error("Local AI response exceeds the character limit");
    done = chunk.done;
    if (content.length > 0 && (reported === 0 || content.length - reported >= 256))
      report();
  });
  if (!done) throw new Error("Incomplete answer");
  if (reported < content.length) report();
  return content;
}

export function createLocalOllamaProvider(model: string): GroundedProvider {
  return {
    async complete({ messages, format, onProgress }, callerSignal) {
      callerSignal?.throwIfAborted();
      await requireLocalOllama(callerSignal);
      callerSignal?.throwIfAborted();
      const deadline = AbortSignal.timeout(90_000);
      const signal = callerSignal ? AbortSignal.any([callerSignal, deadline]) : deadline;
      const response = await fetch(localOllamaOrigin + "/api/chat", {
        method: "POST",
        redirect: "manual",
        signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          stream: !!onProgress,
          keep_alive: "5m",
          options: { temperature: 0.1, num_ctx: 8192, num_predict: 900 },
          messages,
          format,
        }),
      });
      if (!response.ok) {
        void response.body?.cancel().catch(() => undefined);
        throw new Error("Local AI unavailable");
      }
      if (onProgress) return readOllamaStream(response, signal, onProgress);
      const body = await readBoundedJson(response, maxCompletionResponseBytes, signal);
      signal.throwIfAborted();
      const result = ollamaCompletion.parse(body);
      if (result.done_reason === "length") throw new Error("Incomplete answer");
      return result.message.content;
    },
  };
}
