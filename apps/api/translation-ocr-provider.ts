import { z } from "zod";
import { libraryTranslationSourceChars } from "../../packages/core/library-translation";
import { localOllamaOrigin, requireLocalOllama } from "../../packages/core/local-ollama";
import { readBoundedJson } from "./grounded-provider";

const transcription = z.object({
  done: z.literal(true),
  done_reason: z.string().optional(),
  response: z.string(),
});

export class LocalOcrUnavailable extends Error {
  constructor() {
    super("Start Ollama with cloud features disabled and install glm-ocr:latest.");
  }
}

export async function recognizeTranslationPage(png: string, caller: AbortSignal) {
  const signal = AbortSignal.any([caller, AbortSignal.timeout(90_000)]);
  // Match the folder reader's OCR model and bounded retry for looping handwriting.
  for (const repeat_penalty of [1.1, 1.2]) {
    signal.throwIfAborted();
    await requireLocalOllama(signal);
    const response = await fetch(localOllamaOrigin + "/api/generate", {
      method: "POST",
      redirect: "manual",
      signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "glm-ocr:latest",
        prompt: "Text Recognition:",
        images: [png],
        stream: false,
        keep_alive: 0,
        options: { temperature: 0, num_ctx: 8192, num_predict: 6000, repeat_penalty },
      }),
    });
    if (!response.ok) {
      void response.body?.cancel().catch(() => undefined);
      throw new LocalOcrUnavailable();
    }
    const result = transcription.parse(await readBoundedJson(response, 128 * 1024, signal));
    if (result.done_reason === "length") continue;
    const text = result.response.trim();
    if (!text) break;
    return {
      text: text.slice(0, libraryTranslationSourceChars).replace(/[\uD800-\uDBFF]$/, ""),
      partial: text.length > libraryTranslationSourceChars,
    };
  }
  throw new Error("Local OCR did not return a readable page.");
}
