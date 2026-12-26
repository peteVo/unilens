import { useEffect, useRef, useState, type FormEvent } from "react";
import { useText } from "./text";

type Connector = {
  id: string;
  kind: string;
  label: string;
  scopes?: string[];
  last_sync_at: string | null;
  last_status: string;
  sync_gaps?: boolean;
  coverage: { stale: boolean; revoked: boolean };
};
const supported = (row: Connector) => row.kind === "ics_calendar" || row.kind === "moodle_api";
type CalendarApi = <T>(path: string, method?: string, body?: unknown) => Promise<T>;

export function UniversityCalendars({ api, refreshWorkspace }: {
  api: CalendarApi;
  refreshWorkspace: () => Promise<void>;
}) {
  const tx = useText();
  const heading = useRef<HTMLHeadingElement>(null);
  const [loadKey, reload] = useState(0);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [kind, setKind] = useState<"ics_calendar" | "moodle_api">("ics_calendar");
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
      setRows(list.connectors.filter(supported));
    }).catch(() => { if (current) setLoadFailed(true); });
    return () => { current = false; };
  }, [api, loadKey]);

  function update(row: Connector) {
    setRows((previous) => previous.some((item) => item.id === row.id)
      ? previous.map((item) => item.id === row.id ? row : item)
      : [row, ...previous]);
  }

  async function run(work: () => Promise<void>, moodle = false) {
    setPending(true);
    setError("");
    setNotice("");
    try { await work(); }
    catch { setError(moodle
      ? "The Moodle request failed. Check the connection and permissions and try again."
      : "The calendar request failed. Check your connection or settings and try again."); }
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
      const scopes = ["core_webservice_get_site_info", "core_enrol_get_users_courses"];
      if (input.get("moodle-calendar") === "on") scopes.push("core_calendar_get_calendar_events");
      if (input.get("moodle-assignments") === "on") scopes.push("mod_assign_get_assignments");
      const row = await api<Connector>("/connectors", "POST", {
        kind,
        institution_id: input.get("institution"),
        endpoint_url: input.get("url"),
        label: input.get("label"),
        consent: true,
        ...(kind === "moodle_api" ? { api_token: input.get("token"), scopes } : {}),
      });
      form.reset();
      update(row);
      setNotice(kind === "moodle_api" ? "Moodle connection saved. Choose Sync Moodle to import coursework."
        : "Calendar saved. Choose Sync calendar to import events.");
    }, kind === "moodle_api");
  }

  async function sync(row: Connector) {
    await run(async () => {
      try {
        const result = await api<{ connector: Connector; summary: {
          events_skipped?: number;
          failed_scopes?: number;
          assignment_warnings?: number;
          calendar_warnings?: number;
        } }>(`/connectors/${encodeURIComponent(row.id)}/sync`, "POST");
        update(result.connector);
        if (row.kind === "moodle_api") {
          if (result.connector.last_status === "error") {
            setError("Moodle sync failed. Earlier imports are retained.");
            return;
          }
          setNotice(result.summary.failed_scopes || result.summary.assignment_warnings || result.summary.calendar_warnings
            ? "Moodle sync completed with gaps. Some selected information could not be checked."
            : "Moodle synced. Check your workspace for courses, events, and deadlines from the permissions you selected.");
        } else {
          setNotice(result.summary.events_skipped
            ? "Calendar synced. Events already managed by another source were skipped."
            : "Calendar synced. Only published events were checked.");
        }
        await refreshImportedItems();
      } catch {
        // Refresh only sanitized connector metadata, never the entered URL.
        try {
          const list = await api<{ connectors: Connector[] }>("/connectors");
          setRows(list.connectors.filter(supported));
        } catch { /* The previous coverage state remains visible. */ }
        throw new Error("Sync failed");
      }
    }, row.kind === "moodle_api");
  }

  return (
    <section aria-labelledby="university-calendar-heading" className="card">
      <h2 id="university-calendar-heading" ref={heading} tabIndex={-1}>{tx("University connections")}</h2>
      <p>{tx("University connections are read-only and do not access submissions, grades, or course files.")}</p>
      {loadFailed ? (
        <p role="alert">
          {tx("Could not load university connections.")}{" "}
          <button type="button" className="secondary" onClick={() => {
            setLoadFailed(false);
            reload((key) => key + 1);
          }}>{tx("Retry")}</button>
        </p>
      ) : available === null ? (
        <p role="status">{tx("Loading view…")}</p>
      ) : available ? (
        <>
          <label>{tx("Connection type")}
            <select value={kind} disabled={pending} onChange={(event) => {
              setNotice("");
              setError("");
              setKind(event.target.value === "moodle_api" ? "moodle_api" : "ics_calendar");
            }}>
              <option value="ics_calendar">{tx("Calendar feed")}</option>
              <option value="moodle_api">Moodle</option>
            </select>
          </label>
          <form method="post" key={kind} className="form-grid" onSubmit={create}>
            <fieldset disabled={pending}>
              <legend>{tx(kind === "moodle_api" ? "Add a Moodle connection" : "Add a university calendar")}</legend>
              <label>{tx("Institution")}
                <select name="institution">
                  <option value={kind === "moodle_api" ? "generic-moodle-api" : "generic-ics"}>{tx("Other university")}</option>
                  <option value="rwth-aachen">RWTH Aachen University</option>
                </select>
              </label>
              <label>{tx(kind === "moodle_api" ? "Connection name" : "Calendar name")}
                <input name="label" required maxLength={120} />
              </label>
              {kind === "moodle_api" ? (
                <>
                  <label>{tx("Moodle Web Services HTTPS URL")}
                    <input name="url" type="url" required maxLength={2000}
                      autoComplete="off" spellCheck={false} aria-describedby="moodle-url-help" />
                  </label>
                  <p id="moodle-url-help">{tx("Use the approved URL ending in /webservice/rest/server.php, without a token in the URL.")}</p>
                  <label>{tx("Personal read-only Moodle token")}
                    <input name="token" type="password" autoComplete="off" required minLength={8} maxLength={512} />
                  </label>
                  <p>{tx("UniLens encrypts the token and will not display it again.")}</p>
                  <label><input name="moodle-calendar" type="checkbox" />{tx("Include course calendar events")}</label>
                  <label><input name="moodle-assignments" type="checkbox" />{tx("Include assignment deadlines")}</label>
                  <label><input name="consent" type="checkbox" required />
                    {tx("Allow UniLens to read my Moodle account identity, enrolled courses, and the optional information I selected.")}
                  </label>
                </>
              ) : (
                <>
                  <label>{tx("Private HTTPS calendar URL")}
                    <input name="url" type="password" inputMode="url" required maxLength={2000}
                      autoComplete="off" spellCheck={false} aria-describedby="university-calendar-url-help" />
                  </label>
                  <p id="university-calendar-url-help">{tx("The URL is stored encrypted and will not be shown again.")}</p>
                  <label><input name="consent" type="checkbox" required />
                    {tx("Allow UniLens to read and import this calendar.")}
                  </label>
                </>
              )}
              <button type="submit">{tx(kind === "moodle_api" ? "Save Moodle connection" : "Save calendar connection")}</button>
            </fieldset>
          </form>
        </>
      ) : <p>{tx("University sync is disabled in this workspace. You can still import a calendar file.")}</p>}
      {notice && <p role="status">{tx(notice)}</p>}
      {error && <p role="alert">{tx(error)}</p>}
      {rows.map((row) => (
        <article className="source-detail" key={row.id} aria-label={row.label}>
          <div>
            <h3 tabIndex={-1}>{row.label}</h3>
            {row.kind === "moodle_api" && !row.coverage.revoked && row.scopes && (
              <p>{tx("Selected Moodle permissions")} · {[
                row.scopes.includes("core_enrol_get_users_courses") && tx("Courses"),
                row.scopes.includes("core_calendar_get_calendar_events") && tx("Course calendar events"),
                row.scopes.includes("mod_assign_get_assignments") && tx("Assignment deadlines"),
              ].filter(Boolean).join(" · ")}</p>
            )}
            <p>{tx(row.coverage.revoked ? (row.kind === "moodle_api" ? "Moodle connection revoked" : "Calendar connection revoked")
              : row.last_status === "error" ? (row.kind === "moodle_api"
                ? "Moodle sync failed. Earlier imports are retained." : "Calendar check failed. Earlier imports are retained.")
              : row.sync_gaps ? "Moodle sync completed with gaps. Some selected information could not be checked."
              : !row.last_sync_at ? "Never synced"
              : row.kind === "moodle_api" ? (row.coverage.stale ? "Moodle information may be outdated." : "Moodle information was checked.")
              : row.coverage.stale ? "Calendar information may be outdated."
              : "Calendar synced. Only published events were checked.")}</p>
          </div>
          {!row.coverage.revoked ? (
            <>
              <button type="button" className="secondary" disabled={!available || pending}
                onClick={() => void sync(row)}>{tx(row.kind === "moodle_api" ? "Sync Moodle" : "Sync calendar")}</button>
              <button type="button" className="text-button danger" aria-disabled={pending} onClick={(event) => {
                if (pending) return;
                const trigger = event.currentTarget;
                if (!window.confirm(tx("Disconnect this source? Stored academic entries will be retained."))) return;
                void run(async () => {
                  const revoked = await api<Connector>(`/connectors/${encodeURIComponent(row.id)}/revoke`, "POST");
                  // Keep the keyboard in this row before its active control is replaced.
                  if (document.activeElement === trigger) trigger.closest("article")?.querySelector("h3")?.focus();
                  update(revoked);
                  setNotice(row.kind === "moodle_api" ? "Moodle connection revoked" : "Calendar connection revoked");
                  await refreshImportedItems();
                }, row.kind === "moodle_api");
              }}>{tx("Disconnect")}</button>
            </>
          ) : <button type="button" className="text-button" aria-disabled={pending} onClick={(event) => {
            if (pending) return;
            const trigger = event.currentTarget;
            void run(async () => {
              await api(`/connectors/${encodeURIComponent(row.id)}`, "DELETE");
              if (document.activeElement === trigger) heading.current?.focus();
              setRows((previous) => previous.filter((item) => item.id !== row.id));
            }, row.kind === "moodle_api");
          }}>{tx("Remove revoked connection")}</button>}
        </article>
      ))}
    </section>
  );
}
