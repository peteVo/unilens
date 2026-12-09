import { useEffect, useState, type FormEvent } from "react";
import { useText } from "./text";

type Connector = {
  id: string;
  kind: string;
  label: string;
  last_sync_at: string | null;
  last_status: string;
  coverage: { stale: boolean; revoked: boolean };
};
type CalendarApi = <T>(path: string, method?: string, body?: unknown) => Promise<T>;

export function UniversityCalendars({ api, refreshWorkspace }: {
  api: CalendarApi;
  refreshWorkspace: () => Promise<void>;
}) {
  const tx = useText();
  const [loadKey, reload] = useState(0);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [rows, setRows] = useState<Connector[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    void Promise.all([
      api<{ sync_available: boolean }>("/connectors/institutions"),
      api<{ connectors: Connector[] }>("/connectors"),
    ]).then(([policy, list]) => {
      if (!current) return;
      setAvailable(policy.sync_available === true);
      setRows(list.connectors.filter((row) => row.kind === "ics_calendar"));
    }).catch(() => { if (current) setLoadFailed(true); });
    return () => { current = false; };
  }, [api, loadKey]);

  function update(row: Connector) {
    setRows((previous) => previous.some((item) => item.id === row.id)
      ? previous.map((item) => item.id === row.id ? row : item)
      : [row, ...previous]);
  }

  async function run(work: () => Promise<void>) {
    setPending(true);
    setError("");
    setNotice("");
    try { await work(); }
    catch { setError("The calendar request failed. Check your connection or settings and try again."); }
    finally { setPending(false); }
  }

  async function refreshImportedItems() {
    try { await refreshWorkspace(); }
    catch { setError("The request succeeded, but the workspace could not refresh. Reload to see the latest records."); }
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!available || pending) return;
    const form = event.currentTarget;
    const input = new FormData(form);
    if (input.get("consent") !== "on") return;
    void run(async () => {
      const row = await api<Connector>("/connectors", "POST", {
        kind: "ics_calendar",
        institution_id: input.get("institution"),
        endpoint_url: input.get("url"),
        label: input.get("label"),
        consent: true,
      });
      form.reset();
      update(row);
      setNotice("Calendar saved. Choose Sync calendar to import events.");
    });
  }

  async function sync(row: Connector) {
    await run(async () => {
      try {
        const result = await api<{ connector: Connector; summary: {
          events_applied: number;
          events_skipped: number;
        } }>(`/connectors/${encodeURIComponent(row.id)}/sync`, "POST");
        update(result.connector);
        setNotice(result.summary.events_skipped > 0
          ? "Calendar synced. Events already managed by another source were skipped."
          : "Calendar synced. Only published events were checked.");
        await refreshImportedItems();
      } catch {
        // Refresh only sanitized connector metadata, never the entered URL.
        try {
          const list = await api<{ connectors: Connector[] }>("/connectors");
          setRows(list.connectors.filter((item) => item.kind === "ics_calendar"));
        } catch { /* The previous coverage state remains visible. */ }
        throw new Error("Sync failed");
      }
    });
  }

  return (
    <section aria-labelledby="university-calendar-heading" className="card">
      <h2 id="university-calendar-heading">{tx("University calendar connections")}</h2>
      <p>{tx("Read-only access covers published events, not submissions, grades, or course files.")}</p>
      {loadFailed ? (
        <p role="alert">
          {tx("Could not load calendar connections.")}{" "}
          <button type="button" className="secondary" onClick={() => {
            setLoadFailed(false);
            reload((key) => key + 1);
          }}>{tx("Retry")}</button>
        </p>
      ) : available === null ? (
        <p role="status">{tx("Loading view…")}</p>
      ) : available ? (
        <form method="post" className="form-grid" onSubmit={create}>
          <fieldset disabled={pending}>
            <legend>{tx("Add a university calendar")}</legend>
            <label>{tx("Institution")}
              <select name="institution">
                <option value="generic-ics">{tx("Other university")}</option>
                <option value="rwth-aachen">RWTH Aachen University</option>
              </select>
            </label>
            <label>{tx("Calendar name")}<input name="label" required maxLength={120} /></label>
            <label>{tx("Private HTTPS calendar URL")}
              <input name="url" type="password" inputMode="url" required maxLength={2000}
                autoComplete="off" spellCheck={false} aria-describedby="university-calendar-url-help" />
            </label>
            <p id="university-calendar-url-help">{tx("The URL is stored encrypted and will not be shown again.")}</p>
            <label><input name="consent" type="checkbox" required />
              {tx("Allow UniLens to read and import this calendar.")}
            </label>
            <button type="submit">{tx("Save calendar connection")}</button>
          </fieldset>
        </form>
      ) : <p>{tx("University calendar sync is disabled in this workspace. You can still import a calendar file.")}</p>}
      {notice && <p role="status">{tx(notice)}</p>}
      {error && <p role="alert">{tx(error)}</p>}
      {rows.map((row) => (
        <article className="source-detail" key={row.id} aria-label={row.label}>
          <div>
            <h3>{row.label}</h3>
            <p>{tx(row.coverage.revoked ? "Calendar connection revoked"
              : row.last_status === "error" ? "Calendar check failed. Earlier imports are retained."
              : !row.last_sync_at ? "Never synced"
              : row.coverage.stale ? "Calendar information may be outdated."
              : "Calendar synced. Only published events were checked.")}</p>
          </div>
          {!row.coverage.revoked ? (
            <>
              <button type="button" className="secondary" disabled={!available || pending}
                onClick={() => void sync(row)}>{tx("Sync calendar")}</button>
              <button type="button" className="text-button danger" disabled={pending} onClick={() => {
                if (!window.confirm(tx("Disconnect this source? Stored academic entries will be retained."))) return;
                void run(async () => {
                  update(await api<Connector>(`/connectors/${encodeURIComponent(row.id)}/revoke`, "POST"));
                  setNotice("Calendar connection revoked");
                  await refreshImportedItems();
                });
              }}>{tx("Disconnect")}</button>
            </>
          ) : <button type="button" className="text-button" disabled={pending} onClick={() => {
            void run(async () => {
              await api(`/connectors/${encodeURIComponent(row.id)}`, "DELETE");
              setRows((previous) => previous.filter((item) => item.id !== row.id));
            });
          }}>{tx("Remove revoked connection")}</button>}
        </article>
      ))}
    </section>
  );
}
