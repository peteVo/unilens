import { z } from "zod";
import {
  localOllamaOrigin,
  requireLocalOllama,
} from "../../packages/core/local-ollama";

export type CompletionRequest = {
  messages: readonly { role: "system" | "user"; content: string }[];
  format: Record<string, unknown>;
};

export type GroundedProvider = {
  complete(request: CompletionRequest, callerSignal?: AbortSignal): Promise<string>;
};

const maxCompletionResponseBytes = 128 * 1024;
const ollamaCompletion = z.object({
  done: z.literal(true),
  done_reason: z.string().optional(),
  message: z.object({ content: z.string().max(20_000) }),
});

export async function readBoundedJson(
  response: Response,
  maxBytes: number,
  signal: AbortSignal,
): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw new SyntaxError("Local AI response was empty");
  const decoder = new TextDecoder();
  const cancel = () => { void reader.cancel().catch(() => undefined); };
  signal.addEventListener("abort", cancel, { once: true });

  let bytes = 0;
  let body = "";
  try {
    signal.throwIfAborted();
    for (;;) {
      const { value, done } = await reader.read();
      signal.throwIfAborted();
      if (done) return JSON.parse(body + decoder.decode());
      bytes += value.byteLength;
      if (bytes > maxBytes) throw new Error("Local AI response exceeds the size limit");
      body += decoder.decode(value, { stream: true });
    }
  } finally {
    signal.removeEventListener("abort", cancel);
    cancel();
    reader.releaseLock();
  }
}

export function createLocalOllamaProvider(model: string): GroundedProvider {
  return {
    async complete({ messages, format }, callerSignal) {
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
          stream: false,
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
      const body = await readBoundedJson(response, maxCompletionResponseBytes, signal);
      signal.throwIfAborted();
      const result = ollamaCompletion.parse(body);
      if (result.done_reason === "length") throw new Error("Incomplete answer");
      return result.message.content;
    },
  };
}
