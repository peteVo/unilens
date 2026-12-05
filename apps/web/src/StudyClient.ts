import type { z } from "zod";
import { readBoundedText } from "../../../packages/core/ndjson";

export class StudyRequestError extends Error {
  constructor(readonly status: number) {
    super("Study request failed");
  }
}

export async function fetchStudy<T>(
  path: string,
  schema: z.ZodType<T>,
  options: { signal: AbortSignal; method?: "POST" | "PATCH"; body?: unknown },
) {
  const { signal, method, body } = options;
  const response = await fetch(`/api/study${path}`, {
    signal,
    method,
    cache: "no-store",
    credentials: "same-origin",
    redirect: "error",
    ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    void response.body?.cancel().catch(() => undefined);
    throw new StudyRequestError(response.status);
  }
  let json = "";
  await readBoundedText(response, path.startsWith("?") ? 8 * 1024 * 1024 : 192 * 1024, signal,
    (chunk) => { json += chunk; }, new TextDecoder("utf-8", { fatal: true }));
  signal.throwIfAborted();
  return schema.parse(JSON.parse(json));
}

export function formatStudyDay(day: string, locale: string) {
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" })
    .format(new Date(day + "T00:00:00Z"));
}
