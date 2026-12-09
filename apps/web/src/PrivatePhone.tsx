import { useEffect, useRef, useState, type FormEvent } from "react";
import { z } from "zod";
import { readBoundedText } from "../../../packages/core/ndjson";
import { LanguageContext, useLocale, useText } from "./text";

const id = z.string().min(1).max(256);
const cursor = id.nullable();
const course = z.object({ id, name: z.string().min(1).max(250), code: z.string().max(100) });
const item = z.object({
  id, title: z.string().min(1).max(500), starts_at: z.iso.datetime({ offset: true }),
  all_day: z.union([z.literal(0), z.literal(1)]),
});
const snapshot = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("courses"), records: z.array(course).max(100), next_after: cursor }),
  z.object({ kind: z.literal("items"), records: z.array(item).max(100), next_after: cursor }),
]);
type Snapshot = z.infer<typeof snapshot>;
type Kind = Snapshot["kind"];

// SQLite's default BINARY collation orders UTF-8 bytes, not localized display names.
const encoder = new TextEncoder();
function follows(next: string, previous: string) {
  const a = encoder.encode(next), b = encoder.encode(previous);
  for (let i = 0; i < Math.min(a.length, b.length); i++)
    if (a[i] !== b[i]) return a[i] > b[i];
  return a.length > b.length;
}
function validPage(raw: unknown, kind: Kind, after: string | null) {
  const page = snapshot.parse(raw);
  if (page.kind !== kind) throw new Error("Unexpected snapshot kind");
  let previous = after ?? "";
  for (const record of page.records) {
    if (!follows(record.id, previous)) throw new Error("Out-of-order snapshot");
    previous = record.id;
  }
  if (page.next_after !== null && page.next_after !== page.records.at(-1)?.id)
    throw new Error("Unexpected snapshot cursor");
  return page;
}

export function PrivatePhone() {
  const tag = navigator.language.split("-")[0];
  const language = tag === "de" || tag === "vi" ? tag : "en";
  useEffect(() => { document.documentElement.lang = language; }, [language]);
  return <LanguageContext.Provider value={language}><PhoneView /></LanguageContext.Provider>;
}

function PhoneView() {
  const tx = useText(), locale = useLocale();
  const safeOrigin = window.isSecureContext &&
    (location.protocol === "https:" || (location.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)));
  const input = useRef<HTMLInputElement>(null);
  const token = useRef("");
  const request = useRef<AbortController | null>(null);
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<Kind>("courses");
  const [page, setPage] = useState<Snapshot | null>(null);
  const [message, setMessage] = useState("");

  function forget(notice = "") {
    request.current?.abort();
    request.current = null;
    token.current = "";
    if (input.current) input.current.value = "";
    setPage(null); setBusy(false); setConnected(false); setKind("courses"); setMessage(notice);
  }
  useEffect(() => {
    const hide = () => forget();
    const restore = (e: PageTransitionEvent) => { if (e.persisted) forget(); };
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", restore);
    return () => {
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", restore);
      request.current?.abort(); request.current = null; token.current = "";
    };
  }, []);

  async function load(next: Kind, after: string | null = null) {
    if (!safeOrigin || !token.current) return;
    request.current?.abort();
    const operation = new AbortController();
    request.current = operation;
    setKind(next); setPage(null); setMessage(""); setBusy(true);
    const deadline = window.setTimeout(() => operation.abort(), 15_000);
    try {
      const query = new URLSearchParams({ kind: next });
      if (after !== null) query.set("after", after);
      const response = await fetch("/api/device-sync/snapshot?" + query, {
        method: "GET", headers: { Authorization: "Bearer " + token.current },
        mode: "same-origin", credentials: "omit", cache: "no-store",
        redirect: "error", referrerPolicy: "no-referrer", signal: operation.signal,
      });
      if (request.current !== operation) return;
      if (response.status === 401 || response.status === 403)
        return forget("Device access expired or was revoked. Enter a valid pairing token to reconnect.");
      if (response.status === 503)
        return forget("Private device sync is unavailable. This preview does not enable it.");
      if (!response.ok) throw new Error("Snapshot unavailable");
      let text = "";
      await readBoundedText(response, 512 * 1024, operation.signal, chunk => { text += chunk; });
      const result = validPage(JSON.parse(text), next, after);
      if (result.next_after?.includes(token.current)) throw new Error("Invalid cursor");
      if (request.current === operation) { setPage(result); setBusy(false); }
    } catch {
      if (request.current === operation)
        forget("This page could not be verified. Reconnect to try again.");
    } finally { window.clearTimeout(deadline); }
  }

  function connect(event: FormEvent) {
    event.preventDefault();
    if (!safeOrigin || !input.current) return;
    const value = input.current.value.trim();
    input.current.value = "";
    if (!/^uld_[0-9a-f]{64}$/.test(value))
      return forget("Enter the complete pairing token from Settings.");
    token.current = value;
    setConnected(true);
    void load("courses");
  }

  const dates = new Intl.DateTimeFormat(locale, {
    timeZone: "Europe/Berlin", year: "numeric", month: "short", day: "numeric",
    hour: "2-digit", minute: "2-digit", timeZoneName: "short",
  });
  return (
    <main className="phone-preview">
      <header><span>UniLens</span><h1>{tx("Read-only phone preview")}</h1>
        <p>{tx("This preview reads from this UniLens address only. It does not connect your phone to a computer or turn on networking.")}</p>
      </header>
      {!safeOrigin ? <p role="alert">{tx("Use HTTPS or this computer’s loopback address before entering a token.")}</p>
      : !connected ? <form onSubmit={connect} autoComplete="off">
        <label>{tx("Pairing token")}<input type="password" ref={input} autoComplete="off"
          maxLength={128} required autoCapitalize="none" spellCheck={false} /></label>
        <p>{tx("The token and records stay in this tab’s memory. Leaving or reloading clears them.")}</p>
        <button type="submit">{tx("Read workspace")}</button>
      </form> : <>
        <div className="phone-controls" role="group" aria-label={tx("Workspace views")}>
          <button type="button" className="secondary" aria-pressed={kind === "courses"} disabled={busy}
            onClick={() => void load("courses")}>{tx("Courses")}</button>
          <button type="button" className="secondary" aria-pressed={kind === "items"} disabled={busy}
            onClick={() => void load("items")}>{tx("Dated items")}</button>
          <button type="button" className="secondary" disabled={busy} onClick={() => void load(kind)}>
            {tx("Refresh from first page")}</button>
          <button type="button" onClick={() => forget()}>{tx("Disconnect")}</button>
        </div>
        <section aria-busy={busy} aria-labelledby="phone-list-heading">
          <h2 id="phone-list-heading">{tx(kind === "courses" ? "Courses" : "Dated items")}</h2>
          {busy && <p role="status">{tx("Loading view…")}</p>}
          {page && (page.records.length === 0 ? <p>{tx("No records on this page.")}</p> : <ul>
            {page.kind === "courses" ? page.records.map(r =>
              <li key={r.id}><strong>{r.name}</strong>{r.code && <small>{r.code}</small>}</li>)
              : page.records.map(r => <li key={r.id}><strong>{r.title}</strong>
                <small>{r.all_day ? r.starts_at.slice(0, 10) + " · " + tx("All day") : dates.format(new Date(r.starts_at))}</small>
              </li>)}
          </ul>)}
          {page?.next_after && <button type="button" onClick={() => void load(kind, page.next_after)}>
            {tx("Next page")}</button>}
        </section>
      </>}
      {message && <p role="alert">{tx(message)}</p>}
    </main>
  );
}
