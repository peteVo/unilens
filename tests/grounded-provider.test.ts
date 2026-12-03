import { afterEach, expect, test, vi } from "vitest";
import {
  createLocalOllamaProvider,
  type CompletionRequest,
} from "../apps/api/grounded-provider";

const origin = "http://127.0.0.1:11434";
const provider = createLocalOllamaProvider("fixture-model");
const request: CompletionRequest = {
  messages: [{ role: "user", content: "Synthetic evidence" }],
  format: { type: "object" },
};

function mockOllama(chat: Response) {
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async (url) => {
    if (url === origin + "/api/status") return Response.json({ cloud: { disabled: true } });
    if (url === origin + "/api/chat") return chat;
    throw new Error("Unexpected provider URL");
  });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test("sends a guarded local completion and decodes split UTF-8 and escaped message content", async () => {
  const content = "tím" + "\0".repeat(19_997);
  const bytes = new TextEncoder().encode(JSON.stringify({
    done: true,
    done_reason: "stop",
    message: { content },
  }));
  const split = bytes.indexOf(0xc3) + 1;
  const chat = new Response(new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes.subarray(0, split));
      controller.enqueue(bytes.subarray(split));
      controller.close();
    },
  }));
  const fetcher = mockOllama(chat);

  await expect(provider.complete(request)).resolves.toBe(content);
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
    origin + "/api/status",
    origin + "/api/chat",
  ]);
  expect(fetcher.mock.calls[0][1]).toEqual({
    redirect: "manual", signal: expect.any(AbortSignal),
  });
  const init = fetcher.mock.calls[1][1];
  expect(init).toMatchObject({
    method: "POST",
    redirect: "manual",
    signal: expect.any(AbortSignal),
    headers: { "Content-Type": "application/json" },
  });
  expect(JSON.parse(String(init?.body))).toEqual({
    ...request,
    model: "fixture-model",
    stream: false,
    keep_alive: "5m",
    options: { temperature: 0.1, num_ctx: 8192, num_predict: 900 },
  });
});

test("cancels the response as soon as streamed bytes exceed 128 KiB", async () => {
  const chunk = new TextEncoder().encode("é".repeat(32 * 1024));
  const cancel = vi.fn();
  let pulls = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (++pulls === 4) controller.close();
      else controller.enqueue(chunk);
    },
    cancel,
  }, { highWaterMark: 0 });
  mockOllama(new Response(body));

  await expect(provider.complete(request)).rejects.toThrow("Local AI response exceeds the size limit");
  expect(pulls).toBe(3);
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(body.locked).toBe(false);
});

test.each(["caller", "deadline"] as const)("cancels a stalled response on %s abort", async (source) => {
  const caller = new AbortController();
  const deadline = new AbortController();
  const timeout = AbortSignal.timeout;
  vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) =>
    ms === 90_000 ? deadline.signal : timeout(ms),
  );
  const cancel = vi.fn();
  let beginReading!: () => void;
  const reading = new Promise<void>((resolve) => { beginReading = resolve; });
  const body = new ReadableStream<Uint8Array>({
    pull() { beginReading(); },
    cancel,
  }, { highWaterMark: 0 });
  const fetcher = mockOllama(new Response(body));
  const completion = provider.complete(request, caller.signal);
  await reading;

  const reason = new DOMException("Fixture cancellation", source === "caller" ? "AbortError" : "TimeoutError");
  (source === "caller" ? caller : deadline).abort(reason);
  await expect(completion).rejects.toBe(reason);
  expect(fetcher.mock.calls[1][1]?.signal?.reason).toBe(reason);
  expect(cancel).toHaveBeenCalledTimes(1);
});
