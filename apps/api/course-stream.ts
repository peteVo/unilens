import type { Context } from "hono";
import { stream } from "hono/streaming";
import { assistantStreamType, type AssistantStreamEvent } from "../../packages/core/assistant-stream";
import { OllamaCloudStatusError } from "../../packages/core/local-ollama";
import type { CourseAnswer } from "../../packages/core/materials";

export function courseAnswerFailure(error: unknown) {
  if (error instanceof OllamaCloudStatusError) return { status: 503 as const, error: error.message };
  const unavailable = error instanceof TypeError ||
    (error instanceof Error && (error.message === "Local AI unavailable" || error.name === "TimeoutError"));
  return {
    status: 502 as const,
    error: unavailable
      ? "The local AI did not respond. Start Ollama and retry; the first answer can take a minute."
      : "The generated answer could not be verified against your material. No answer was shown. Try a narrower question with the topic or document name.",
  };
}

export function streamCourseAnswer(
  context: Context,
  generate: (signal: AbortSignal, progress: (characters: number) => void) => Promise<CourseAnswer>,
) {
  context.header("Content-Type", assistantStreamType + "; charset=utf-8");
  return stream(context, async (output) => {
    const client = new AbortController();
    output.onAbort(() => client.abort());
    const signal = AbortSignal.any([context.req.raw.signal, client.signal]);
    const send = (event: AssistantStreamEvent) => output.writeln(JSON.stringify(event));

    try {
      const value = await generate(signal, (characters) => {
        if (!signal.aborted) void send({ kind: "progress", characters });
      });
      if (!signal.aborted) await send({ kind: "answer", value });
    } catch (error) {
      if (!signal.aborted) await send({ kind: "error", error: courseAnswerFailure(error).error });
    }
  });
}
