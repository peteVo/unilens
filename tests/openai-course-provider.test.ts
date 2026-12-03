import { afterEach, expect, test, vi } from "vitest";
import { createOpenAIProvider } from "../apps/api/openai-course-provider";
import type { CompletionRequest } from "../apps/api/grounded-provider";

const request: CompletionRequest = {
  messages: [{ role: "user", content: "Synthetic approved excerpts" }],
  format: { type: "object" },
};
const provider = createOpenAIProvider("fixture-model", "fixture-key");
const url = "https://api.openai.com/v1/responses";
const completion = {
  status: "completed",
  output: [
    { type: "reasoning", summary: [] },
    {
      status: "completed", role: "assistant", type: "message",
      content: [{ type: "output_text", text: "{\"supported\":false}" }],
    },
  ],
};

afterEach(() => vi.unstubAllGlobals());

test("sends a bounded structured text completion to the fixed provider", async () => {
  const fetcher = vi.fn<typeof fetch>(async () => Response.json(completion));
  vi.stubGlobal("fetch", fetcher);
  expect(await provider.complete(request)).toBe("{\"supported\":false}");
  expect(fetcher).toHaveBeenCalledOnce();
  const [target, init] = fetcher.mock.calls[0];
  expect(target).toBe(url);
  expect(init).toMatchObject({
    method: "POST", redirect: "manual",
    signal: expect.any(AbortSignal),
    headers: { "Content-Type": "application/json", Authorization: "Bearer fixture-key" },
  });
  expect(JSON.parse(String(init?.body))).toEqual({
    model: "fixture-model", store: false, stream: false, max_output_tokens: 700, tools: [],
    input: request.messages,
    text: { format: { type: "json_schema", name: "unilens_course_answer", strict: true, schema: request.format } },
  });
});

test("halts a redirected request with one call and rejects images and prior cancellation", async () => {
  const fetcher = vi.fn<typeof fetch>(async () =>
    new Response(null, { status: 302, headers: { Location: "https://example.test/no-redirect" } }));
  vi.stubGlobal("fetch", fetcher);
  const cancel = new AbortController();
  cancel.abort();
  await expect(provider.complete(request, cancel.signal)).rejects.toMatchObject({ name: "AbortError" });
  await expect(provider.complete({
    ...request, messages: [{ role: "user", content: "Fixture", images: ["AA=="] }],
  })).rejects.toThrow("text only");
  expect(fetcher).not.toHaveBeenCalled();

  await expect(provider.complete(request)).rejects.toThrow("External AI unavailable");
  expect(fetcher.mock.calls.map(([target]) => target)).toEqual([url]);
});

test.each([
  { status: "incomplete", output: [] },
  { ...completion, output: [{ type: "function_call" }] },
  { ...completion, output: [{
    status: "completed", role: "assistant", type: "message",
    content: [{ type: "refusal", refusal: "Fixture refusal" }],
  }] },
])("rejects incomplete or non-answer provider output", async (body) => {
  vi.stubGlobal("fetch", vi.fn<typeof fetch>(async () => Response.json(body)));
  await expect(provider.complete(request)).rejects.toThrow();
});

test("cancels an oversized provider body before parsing", async () => {
  const cancel = vi.fn();
  const response = new Response(new ReadableStream({
    start: (stream) => stream.enqueue(new Uint8Array(128 * 1024 + 1)),
    cancel,
  }));
  vi.stubGlobal("fetch", vi.fn<typeof fetch>(async () => response));
  await expect(provider.complete(request)).rejects.toThrow("size limit");
  expect(cancel).toHaveBeenCalledOnce();
});
