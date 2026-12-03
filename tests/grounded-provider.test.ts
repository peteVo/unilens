import { afterEach, expect, test, vi } from "vitest";
import { answerCourse } from "../apps/api/assistant";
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
const encode = (text: string) => new TextEncoder().encode(text);

function record(content: string, done = false, doneReason?: string) {
  return JSON.stringify({ done, message: { content }, done_reason: doneReason });
}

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

test("reports only throttled counts while decoding split streamed NDJSON", async () => {
  const first = encode(record("tím") + "\r\n");
  const split = first.indexOf(0xc3) + 1;
  const middle = ["a".repeat(100), "b".repeat(160)];
  const chunks = [
    first.subarray(0, split),
    first.subarray(split),
    encode(middle.map((part) => record(part)).join("\n") + "\n\n"),
    encode(record("done", true, "stop")),
  ];
  let pulls = 0;
  const progressPulls: number[] = [];
  const onProgress = vi.fn((_characters: number) => { progressPulls.push(pulls); });
  const fetcher = mockOllama(new Response(new ReadableStream<Uint8Array>({
    pull(controller) {
      const chunk = chunks[pulls++];
      if (chunk) controller.enqueue(chunk);
      else controller.close();
    },
  }, { highWaterMark: 0 })));

  await expect(provider.complete({ ...request, onProgress })).resolves.toBe(
    "tím" + middle.join("") + "done",
  );
  expect(onProgress.mock.calls).toEqual([[3], [263], [267]]);
  expect(progressPulls[0]).toBe(2);
  expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body))).toMatchObject({ stream: true });
});

test.each(["buffered", "streamed"] as const)("%s completion cancels the body on the 128 KiB byte cap", async (mode) => {
  const chunk = encode("é".repeat(32 * 1024));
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

  const completionRequest = mode === "streamed" ? { ...request, onProgress: vi.fn() } : request;
  await expect(provider.complete(completionRequest)).rejects.toThrow("Response exceeds the size limit");
  expect(pulls).toBe(3);
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(body.locked).toBe(false);
});

test.each([
  ["buffered", "caller"],
  ["buffered", "deadline"],
  ["streamed", "caller"],
  ["streamed", "deadline"],
] as const)("cancels a stalled %s response on %s abort", async (mode, source) => {
  const caller = new AbortController();
  const deadline = new AbortController();
  const timeout = AbortSignal.timeout;
  vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) =>
    ms === 90_000 ? deadline.signal : timeout(ms),
  );
  const cancel = vi.fn();
  const onProgress = mode === "streamed" ? vi.fn() : undefined;
  let sent = false;
  let beginReading!: () => void;
  const reading = new Promise<void>((resolve) => { beginReading = resolve; });
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (onProgress && !sent) {
        sent = true;
        controller.enqueue(encode(record("first") + "\n"));
      } else {
        beginReading();
      }
    },
    cancel,
  }, { highWaterMark: 0 });
  const fetcher = mockOllama(new Response(body));
  const completion = provider.complete({ ...request, onProgress }, caller.signal);
  await reading;
  if (onProgress) expect(onProgress.mock.calls).toEqual([[5]]);

  const reason = new DOMException("Fixture cancellation", source === "caller" ? "AbortError" : "TimeoutError");
  (source === "caller" ? caller : deadline).abort(reason);
  await expect(completion).rejects.toBe(reason);
  expect(fetcher.mock.calls[1][1]?.signal?.reason).toBe(reason);
  expect(cancel).toHaveBeenCalledTimes(1);
});

test.each([
  ["malformed JSON", "{no JSON}\n"],
  ["invalid chunk shape", '{"done":true}\n'],
  ["truncated JSON", record("first") + '\n{"done":tr'],
  ["missing done", record("first") + "\n"],
  ["truncated generation", record("first", true, "length") + "\n"],
  ["duplicate done", record("", true) + "\n" + record("", true) + "\n"],
  ["data following done", record("", true) + "\n" + record("extra") + "\n"],
])("rejects streamed %s", async (_issue, body) => {
  mockOllama(new Response(body));
  await expect(provider.complete({ ...request, onProgress: vi.fn() })).rejects.toThrow();
});

test("rejects an incomplete UTF-8 code point after an otherwise complete stream", async () => {
  const valid = encode(record("done", true) + "\n");
  mockOllama(new Response(new Uint8Array([...valid, 0xc3])));
  await expect(provider.complete({ ...request, onProgress: vi.fn() })).rejects.toThrow();
});

test("cancels the stream if the accumulated message exceeds 20,000 characters", async () => {
  const chunks = [encode(record("a".repeat(20_000)) + "\n"), encode(record("b") + "\n")];
  const cancel = vi.fn();
  let pulls = 0;
  mockOllama(new Response(new ReadableStream<Uint8Array>({
    pull(controller) {
      const chunk = chunks[pulls++];
      if (chunk) controller.enqueue(chunk);
      else controller.close();
    },
    cancel,
  }, { highWaterMark: 0 })));
  const onProgress = vi.fn();

  await expect(provider.complete({ ...request, onProgress })).rejects.toThrow("character limit");
  expect(onProgress.mock.calls).toEqual([[20_000]]);
  expect(cancel).toHaveBeenCalledTimes(1);
});

test("the course answer still rejects invalid citations after streaming counts", async () => {
  const content = JSON.stringify({
    answer: "The indicator is turquoise [9].",
    supported: true,
    citations: [{ id: "1" }],
  });
  mockOllama(new Response(record(content, true)));
  const onProgress = vi.fn();

  await expect(answerCourse("fixture-model", "What color is it?", "en", [{
    id: "1", material_id: "fixture", name: "Synthetic evidence",
    source_url: "", page: 1, text: "The indicator is turquoise.",
  }], undefined, onProgress)).rejects.toThrow("Invalid references");
  expect(onProgress.mock.calls).toEqual([[content.length]]);
});
