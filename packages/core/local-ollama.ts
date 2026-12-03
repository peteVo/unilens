export const localOllamaOrigin = "http://127.0.0.1:11434";

export class OllamaCloudStatusError extends Error {
  constructor() {
    super("Start Ollama with cloud features disabled and try again.");
    this.name = "OllamaCloudStatusError";
  }
}

async function readStatus(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) throw new OllamaCloudStatusError();
  const decoder = new TextDecoder();
  let bytes = 0;
  let body = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return JSON.parse(body + decoder.decode()) as { cloud?: { disabled?: unknown } };
      bytes += value.byteLength;
      if (bytes > 4096) throw new OllamaCloudStatusError();
      body += decoder.decode(value, { stream: true });
    }
  } finally {
    void reader.cancel().catch(() => undefined);
  }
}

export async function requireLocalOllama(callerSignal?: AbortSignal) {
  const deadline = AbortSignal.timeout(3000);
  const signal = callerSignal ? AbortSignal.any([callerSignal, deadline]) : deadline;
  try {
    const response = await fetch(localOllamaOrigin + "/api/status", {
      redirect: "manual",
      signal,
    });
    if (response.ok && (await readStatus(response))?.cloud?.disabled === true) return;
    void response.body?.cancel().catch(() => undefined);
  } catch {
    callerSignal?.throwIfAborted();
  }
  throw new OllamaCloudStatusError();
}
