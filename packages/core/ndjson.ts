export async function readBoundedText(
  response: Response,
  maxBytes: number,
  signal: AbortSignal,
  receive: (text: string) => void,
  decoder = new TextDecoder(),
) {
  const reader = response.body?.getReader();
  if (!reader) {
    signal.throwIfAborted();
    throw new SyntaxError("Response body was empty");
  }
  const cancel = () => { void reader.cancel().catch(() => undefined); };
  signal.addEventListener("abort", cancel, { once: true });

  let bytes = 0;
  try {
    signal.throwIfAborted();
    for (;;) {
      const { value, done } = await reader.read();
      signal.throwIfAborted();
      if (done) {
        receive(decoder.decode());
        return;
      }
      bytes += value.byteLength;
      if (bytes > maxBytes) throw new Error("Response exceeds the size limit");
      receive(decoder.decode(value, { stream: true }));
    }
  } finally {
    signal.removeEventListener("abort", cancel);
    cancel();
    reader.releaseLock();
  }
}

export async function readBoundedNdjson(
  response: Response,
  maxBytes: number,
  signal: AbortSignal,
  receive: (value: unknown) => void,
): Promise<void> {
  function readLine(line: string) {
    if (!line.trim()) return;
    signal.throwIfAborted();
    receive(JSON.parse(line));
  }

  let pending = "";
  await readBoundedText(response, maxBytes, signal, (text) => {
    let start = 0;
    for (let newline = text.indexOf("\n"); newline >= 0; newline = text.indexOf("\n", start)) {
      readLine(pending + text.slice(start, newline));
      pending = "";
      start = newline + 1;
    }
    pending += text.slice(start);
  }, new TextDecoder("utf-8", { fatal: true }));
  signal.throwIfAborted();
  readLine(pending);
  signal.throwIfAborted();
}
