import { z } from "zod";
import { assistantStreamType } from "../../../packages/core/assistant-stream";
import { itemInput } from "../../../packages/core/index";
import type { CourseAnswer } from "../../../packages/core/materials";
import { readBoundedNdjson } from "../../../packages/core/ndjson";

const maxStreamBytes = 512 * 1024;
const invalidAnswer = "An answer could not be verified. Try asking again.";
const citation = z.object({
  id: z.string().min(1),
  material_id: z.string().min(1),
  name: z.string(),
  source_url: itemInput.shape.source_url,
  page: z.number().int().min(1).max(2000).nullable(),
  text: z.string(),
  quote: z.string().min(1),
  ocr: z.boolean().optional(),
});
const answer = z.object({
  answer: z.string().max(10_000),
  supported: z.boolean(),
  citations: z.array(citation).max(8),
}).refine(({ supported, answer, citations }) =>
  supported ? !!answer.trim() && citations.length > 0 : answer === "" && citations.length === 0,
);
const frame = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("progress"), characters: z.number().int().min(0).max(maxStreamBytes) }),
  z.object({ kind: z.literal("answer"), value: answer }),
  z.object({ kind: z.literal("error"), error: z.string().trim().min(1).max(1000) }),
]);
type Terminal = Exclude<z.infer<typeof frame>, { kind: "progress" }>;

export async function requestAssistantAnswer(
  input: { course_id: string; question: string; language: string },
  signal: AbortSignal,
  onProgress: () => void,
): Promise<CourseAnswer> {
  const response = await fetch("/api/assistant/ask", {
    method: "POST",
    cache: "no-store",
    credentials: "same-origin",
    redirect: "error",
    headers: {
      Accept: assistantStreamType,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(input),
    signal,
  });
  const mediaType = response.headers.get("Content-Type")?.split(";", 1)[0].trim().toLowerCase();
  if (!response.ok || mediaType !== assistantStreamType) {
    const value = await response.json() as CourseAnswer & { error?: string };
    if (!response.ok) throw new Error(value.error || "Request failed");
    return value;
  }

  const state: { terminal?: Terminal } = {};
  try {
    await readBoundedNdjson(response, maxStreamBytes, signal, (raw) => {
      if (state.terminal) throw new Error(invalidAnswer);
      const event = frame.parse(raw);
      if (event.kind === "progress") onProgress();
      else state.terminal = event;
    });
    signal.throwIfAborted();
  } catch {
    signal.throwIfAborted();
    throw new Error(invalidAnswer);
  }
  if (!state.terminal) throw new Error(invalidAnswer);
  if (state.terminal.kind === "error") throw new Error(state.terminal.error);
  return state.terminal.value;
}
