import { z } from "zod";
import { readBoundedJson, type GroundedProvider } from "./grounded-provider";

const endpoint = "https://api.openai.com/v1/responses";
const maxResponseBytes = 128 * 1024;
const maxContentLength = 20_000;
const output = z.object({
  status: z.literal("completed"),
  output: z.array(z.looseObject({ type: z.enum(["reasoning", "message"]) })).max(24),
});
const assistantMessage = z.object({
  role: z.literal("assistant"),
  status: z.literal("completed"),
  content: z.array(z.object({
    type: z.literal("output_text"),
    text: z.string().min(1).max(maxContentLength),
  })).min(1).max(8),
});

export function createOpenAIProvider(model: string, apiKey: string): GroundedProvider {
  return {
    async complete({ messages, format }, callerSignal) {
      if (messages.some(({ images }) => images?.length))
        throw new Error("External course answers accept text only");
      const deadline = AbortSignal.timeout(30_000);
      const signal = callerSignal ? AbortSignal.any([callerSignal, deadline]) : deadline;
      signal.throwIfAborted();

      const response = await fetch(endpoint, {
        method: "POST",
        redirect: "manual",
        signal,
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + apiKey,
        },
        body: JSON.stringify({
          model,
          store: false,
          stream: false,
          max_output_tokens: 700,
          tools: [],
          input: messages.map(({ role, content }) => ({ role, content })),
          text: { format: { type: "json_schema", name: "unilens_course_answer", strict: true, schema: format } },
        }),
      });
      if (!response.ok) {
        void response.body?.cancel().catch(() => undefined);
        throw new Error("External AI unavailable");
      }
      const result = output.parse(await readBoundedJson(response, maxResponseBytes, signal));
      const messagesOnly = result.output.filter(({ type }) => type === "message");
      if (messagesOnly.length !== 1) throw new Error("Invalid external answer");
      const message = assistantMessage.parse(messagesOnly[0]);
      const text = message.content.map(({ text }) => text).join("");
      if (text.length > maxContentLength) throw new Error("External answer exceeds the character limit");
      return text;
    },
  };
}
