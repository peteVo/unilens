import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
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
const change = z.object({
  seq: z.int().positive(), id, title: z.string().min(1).max(500),
  kind: z.string().min(1).max(80), created_at: z.iso.datetime({ offset: true }),
});
const changePage = z.object({
  kind: z.literal("changes"), records: z.array(change).max(100),
  after: z.string().regex(/^(0|[1-9]\d{0,15})$/), has_more: z.boolean(),
});
type Page = Snapshot | z.infer<typeof changePage>;
type Kind = Page["kind"];
const labels = { courses: "Courses", items: "Dated items", changes: "Changes" } as const;

function validChanges(raw: unknown, after: string) {
  const page = changePage.parse(raw);
  let seq = Number(after);
  const ids = new Set<string>();
  for (const row of page.records) {
    if (row.seq <= seq || ids.has(row.id)) throw new Error("Invalid change order");
    seq = row.seq; ids.add(row.id);
  }
  // Missing sequence numbers are legitimate after deletion; time is never the cursor.
  if (page.after !== String(seq) || (page.has_more && page.records.length !== 100))
    throw new Error("Invalid change cursor");
  return page;
}

function changeLabel(kind: string) {
  switch (kind) {
    case "added": case "created": return "Item added";
    case "deadline_earlier": return "Deadline moved earlier";
    case "deadline_later": return "Deadline moved later";
    default: return "Item updated";
  }
}

// SQLite's default BINARY collation orders UTF-8 bytes, not localized display names.
const encoder = new TextEncoder();
function follows(next: string, previous: string) {
  const a = encoder.encode(next), b = encoder.encode(previous);
  for (let i = 0; i < Math.min(a.length, b.length); i++)
    if (a[i] !== b[i]) return a[i] > b[i];
  return a.length > b.length;
}
function validPage(raw: unknown, kind: Snapshot["kind"], after: string | null) {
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
  const firstView = useRef<HTMLButtonElement>(null);
  const listHeading = useRef<HTMLHeadingElement>(null);
  const pendingFocus = useRef<"token" | "views" | null>(null);
  const token = useRef("");
  const changeStart = useRef("0"); // Reopen the last viewed page when switching tabs.
  const request = useRef<AbortController | null>(null);
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<Kind>("courses");
  const [page, setPage] = useState<Page | null>(null);
  const [message, setMessage] = useState("");

  useLayoutEffect(() => {
    if (pendingFocus.current === "views") firstView.current?.focus();
    if (pendingFocus.current === "token") input.current?.focus();
    pendingFocus.current = null;
  }, [connected, message]);

  function forget(notice = "", restoreFocus = true) {
    request.current?.abort();
    request.current = null;
    token.current = ""; changeStart.current = "0";
    pendingFocus.current = restoreFocus ? "token" : null;
    if (input.current) {
      input.current.value = "";
      if (restoreFocus) input.current.focus(); // Also handles repeated invalid submissions.
    }
    setPage(null); setBusy(false); setConnected(false); setKind("courses"); setMessage(notice);
  }
  useEffect(() => {
    const hide = () => forget("", false);
    const restore = (e: PageTransitionEvent) => { if (e.persisted) forget("", false); };
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", restore);
    return () => {
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", restore);
      request.current?.abort(); request.current = null; token.current = "";
    };
  }, []);

  async function load(next: Kind, after: string | null = null) {
    if (busy || !safeOrigin || !token.current) return;
    request.current?.abort();
    const operation = new AbortController();
    request.current = operation;
    setKind(next); setPage(null); setMessage(""); setBusy(true);
    const deadline = window.setTimeout(() => operation.abort(), 15_000);
    try {
      const start = after ?? "0";
      const query = next === "changes" ? new URLSearchParams({ after: start }) : new URLSearchParams({ kind: next });
      if (next !== "changes" && after !== null) query.set("after", after);
      const path = next === "changes" ? "/api/device-sync/changes?" : "/api/device-sync/snapshot?";
      const response = await fetch(path + query, {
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
      if (request.current !== operation) return;
      const raw: unknown = JSON.parse(text);
      const result = next === "changes" ? validChanges(raw, start) : validPage(raw, next, after);
      if (result.kind === "changes") changeStart.current = start;
      else if (result.next_after?.includes(token.current)) throw new Error("Invalid cursor");
      setPage(result); setBusy(false);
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
    pendingFocus.current = "views";
    token.current = value;
    setConnected(true);
    void load("courses");
  }

  function nextPage(after: string) {
    // The paging button disappears while loading. Move focus before that happens,
    // not when the read finishes: the user may have moved elsewhere by then.
    listHeading.current?.focus();
    void load(kind, after);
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
          aria-describedby={message ? "phone-notice" : undefined}
          maxLength={128} required autoCapitalize="none" spellCheck={false} /></label>
        <p>{tx("The token and records stay in this tab’s memory. Leaving or reloading clears them.")}</p>
        <button type="submit">{tx("Read workspace")}</button>
      </form> : <>
        <div className="phone-controls" role="group" aria-label={tx("Workspace views")}>
          <button type="button" className="secondary" ref={firstView} aria-pressed={kind === "courses"} aria-disabled={busy}
            onClick={() => void load("courses")}>{tx("Courses")}</button>
          <button type="button" className="secondary" aria-pressed={kind === "items"} aria-disabled={busy}
            onClick={() => void load("items")}>{tx("Dated items")}</button>
          <button type="button" className="secondary" aria-pressed={kind === "changes"} aria-disabled={busy}
            onClick={() => void load("changes", changeStart.current)}>{tx("Changes")}</button>
          <button type="button" className="secondary" aria-disabled={busy} onClick={() => void load(kind)}>
            {tx("Refresh from first page")}</button>
          <button type="button" aria-describedby="phone-disconnect-help" onClick={() => forget()}>{tx("Disconnect")}</button>
        </div>
        <p id="phone-disconnect-help">{tx("Disconnect clears this tab only. To invalidate the token, revoke the device in UniLens Settings under Paired devices.")}</p>
        <section aria-busy={busy} aria-labelledby="phone-list-heading">
          <h2 id="phone-list-heading" tabIndex={-1} ref={listHeading}>{tx(labels[kind])}</h2>
          {kind === "changes" && <p>{tx("Oldest first. Check for newer changes from the last page.")}</p>}
          {busy && <p role="status">{tx("Loading view…")}</p>}
          {page && (page.records.length === 0 ? <p>{tx("No records on this page.")}</p> : <ul>
            {page.kind === "courses" ? page.records.map(r =>
              <li key={r.id}><strong>{r.name}</strong>{r.code && <small>{r.code}</small>}</li>)
              : page.kind === "changes" ? page.records.map(r => <li key={r.seq}><strong>{r.title}</strong>
                <small>{tx(changeLabel(r.kind))} · {dates.format(new Date(r.created_at))}</small></li>)
              : page.records.map(r => <li key={r.id}><strong>{r.title}</strong>
                <small>{r.all_day ? r.starts_at.slice(0, 10) + " · " + tx("All day") : dates.format(new Date(r.starts_at))}</small>
              </li>)}
          </ul>)}
          {page?.kind === "changes" ? <button type="button" onClick={() => nextPage(page.after)}>
            {tx(page.has_more ? "Next page" : "Check for newer changes")}</button>
            : page?.next_after && <button type="button" onClick={() => page.next_after && nextPage(page.next_after)}>
              {tx("Next page")}</button>}
        </section>
      </>}
      {message && <p role="alert" id="phone-notice">{tx(message)}</p>}
    </main>
  );
}
