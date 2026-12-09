// In-process only. This module neither establishes transport trust nor opens a listener.
import { z } from "zod";
import { deviceSyncRoutes } from "../api/cross-device";
import { readBoundedText } from "../../packages/core/ndjson";
import { classifyPrivateRead } from "./private-read-policy";

type Input = Omit<Parameters<typeof classifyPrivateRead>[0], "enabled">;
type Context = { enabled?: boolean; db: D1Database };
const bytesLimit = 512 * 1024;
const headers = {
  "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer", "Cross-Origin-Resource-Policy": "same-origin", "X-Content-Type-Options": "nosniff",
};
const deny = () => new Response('{"error":"Device read unavailable."}', { status: 403, headers });
// Same Hono routing table; suppress its default console logger on backend errors in this view only.
const localReads = deviceSyncRoutes.basePath("/").onError(() => deny());
const id = z.string().min(1).max(256);
const cursor = id.nullable();
const date = z.iso.datetime({ offset: true });
const courses = z.object({ kind: z.literal("courses"), next_after: cursor, records: z.array(
  z.object({ id, name: z.string().min(1).max(250), code: z.string().max(100) })).max(100) });
const items = z.object({ kind: z.literal("items"), next_after: cursor, records: z.array(
  z.object({ id, title: z.string().min(1).max(500), starts_at: date, all_day: z.union([z.literal(0), z.literal(1)]) })).max(100) });
const changes = z.object({ kind: z.literal("changes"), records: z.array(z.object({
  seq: z.int().positive(), id, title: z.string().min(1).max(500), kind: z.string().min(1).max(80), created_at: date,
})).max(100), after: z.string().regex(/^(?:0|[1-9]\d{0,15})$/), has_more: z.boolean() });

/** Accept only a trusted local opt-in from context; never derive host, TLS or authority from browser headers. */
export async function readPrivateWorkspace(input: Input, context: Context): Promise<Response> {
  try {
    const decision = classifyPrivateRead({ ...input, enabled: context.enabled });
    if (!decision.allowed) return deny();
    const op = decision.operation;
    const url = new URL(op.kind === "changes" ? "/changes" : "/snapshot", "https://paired-read.invalid");
    if (op.kind === "snapshot") url.searchParams.set("kind", op.collection);
    if (op.after !== null) url.searchParams.set("after", String(op.after));
    const signal = AbortSignal.timeout(15_000);
    const response = await decision.resolveDevice(token => localReads.fetch(
      new Request(url, { method: "GET", headers: { Authorization: "Bearer " + token }, credentials: "omit",
        mode: "same-origin", referrerPolicy: "no-referrer", cache: "no-store", redirect: "error", signal }),
      { DB: context.db, PRIVATE_SYNC_ENABLED: "1" },
    ));
    if (response.status !== 200) return deny();
    let raw = "";
    await readBoundedText(response, bytesLimit, signal, text => { raw += text; }, new TextDecoder("utf-8", { fatal: true }));
    const data: unknown = JSON.parse(raw);
    // Construct new responses. Zod object schemas drop unlisted DB columns and internal route metadata.
    let json: string;
    if (op.kind === "changes") {
      const result = changes.parse(data);
      let seq = op.after;
      for (const row of result.records) {
        if (row.seq <= seq) return deny();
        seq = row.seq;
      }
      if (result.after !== String(seq) || (result.has_more && result.records.length !== 100)) return deny();
      json = JSON.stringify(result);
    } else {
      const result = (op.collection === "courses" ? courses : items).parse(data);
      if (result.next_after !== null && result.next_after !== result.records.at(-1)?.id) return deny();
      json = JSON.stringify(result);
    }
    if (Buffer.byteLength(json) > bytesLimit || /uld_[0-9a-f]{64}/.test(json)) return deny();
    return new Response(json, { status: 200, headers });
  } catch { return deny(); }
}
