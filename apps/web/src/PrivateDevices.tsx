import { useEffect, useState, type FormEvent } from "react";
import { useLocale, useText } from "./text";

type Device = {
  id: string;
  device_name: string;
  expires_at: string;
  scope: "read_only" | "sync_readonly_alerts";
  revoked_at: string | null;
  active: boolean;
};
type DevicesApi = <T>(path: string, method?: string, body?: unknown) => Promise<T>;

export function PrivateDevices({ api }: { api: DevicesApi }) {
  const tx = useText();
  const locale = useLocale();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [devices, setDevices] = useState<Device[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  // A raw pairing token exists only while this panel is showing it. Never persist it in the browser.
  const [issued, setIssued] = useState<{ deviceId: string; token: string } | null>(null);

  useEffect(() => {
    let current = true;
    void Promise.all([
      api<{ enabled: boolean }>("/devices/profile"),
      api<{ devices: Device[] }>("/devices"),
    ]).then(([profile, list]) => {
      if (!current) return;
      setEnabled(profile.enabled === true);
      setDevices(list.devices);
    }).catch(() => { if (current) setLoadError(true); });
    return () => { current = false; };
  }, [api, retry]);

  async function run(work: () => Promise<void>) {
    setPending(true);
    setError("");
    setNotice("");
    try { await work(); }
    catch { setError("The device request failed. Check your connection and try again."); }
    finally { setPending(false); }
  }

  function pair(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!enabled || pending || issued) return;
    const form = event.currentTarget;
    const input = new FormData(form);
    void run(async () => {
      const result = await api<{ device: Device; token: string }>("/devices/pair", "POST", {
        device_name: input.get("device"),
        scope: input.get("scope"),
        ttl_days: Number(input.get("days")),
      });
      setDevices((old) => [result.device, ...old]);
      setIssued({ deviceId: result.device.id, token: result.token });
      form.reset();
    });
  }

  return (
    <section aria-labelledby="private-devices-heading">
      <h2 id="private-devices-heading">{tx("Paired devices")}</h2>
      <p>{tx("Paired devices have read-only workspace access. Adding a device does not turn on private networking.")}</p>
      {loadError ? (
        <p role="alert">{tx("Could not load paired devices.")}{" "}
          <button type="button" className="secondary" onClick={() => {
            setLoadError(false);
            setRetry((old) => old + 1);
          }}>{tx("Retry")}</button>
        </p>
      ) : enabled === null ? <p role="status">{tx("Loading view…")}</p>
        : !enabled ? <p>{tx("Private device sync is off in this workspace. You can still revoke previously paired devices.")}</p>
        : !issued && (
          <form method="post" className="form-grid" onSubmit={pair}>
            <fieldset disabled={pending}>
              <legend>{tx("Pair another device")}</legend>
              <label>{tx("Device name")}<input name="device" required maxLength={80} /></label>
              <label>{tx("Device permissions")}
                <select name="scope" defaultValue="read_only">
                  <option value="read_only">{tx("Read-only workspace")}</option>
                  <option value="sync_readonly_alerts">{tx("Read-only workspace and deadline alerts")}</option>
                </select>
              </label>
              <label>{tx("Expires after (days)")}
                <input name="days" type="number" min={1} max={90} step={1} defaultValue={30} required />
              </label>
              <button type="submit">{tx("Create pairing token")}</button>
            </fieldset>
          </form>
        )}
      {issued && (
        <div className="card">
          <h3>{tx("Your pairing token")}</h3>
          <p>{tx("Save it only on the device you are pairing. It will not be shown again after you dismiss it or leave this page.")}</p>
          <label>{tx("Pairing token")}<input readOnly value={issued.token} autoComplete="off" spellCheck={false} /></label>
          <button type="button" className="secondary" onClick={async () => {
            try {
              await navigator.clipboard.writeText(issued.token);
              setNotice("Pairing token copied.");
            } catch { setError("Could not copy the token. Select and copy it manually."); }
          }}>{tx("Copy pairing token")}</button>
          <button type="button" className="secondary" onClick={() => {
            setIssued(null);
            setNotice("");
            setError("");
          }}>{tx("Dismiss pairing token")}</button>
        </div>
      )}
      {notice && <p role="status">{tx(notice)}</p>}
      {error && <p role="alert">{tx(error)}</p>}
      {devices.length > 0 && <ul>
        {devices.map((device) => (
          <li key={device.id}>
            <strong>{device.device_name}</strong>{" · "}
            {tx(device.revoked_at ? "Device revoked" : device.active ? "Device active" : "Device expired")}
            {" · "}
            {tx("Expires {0}", new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(device.expires_at)))}
            {device.active && <button type="button" className="text-button danger" disabled={pending} onClick={() => {
              if (!window.confirm(tx("Revoke access for this device?"))) return;
              void run(async () => {
                const result = await api<Device>(`/devices/${encodeURIComponent(device.id)}/revoke`, "POST");
                setDevices((old) => old.map((entry) => entry.id === result.id ? result : entry));
                setIssued((old) => old?.deviceId === result.id ? null : old);
              });
            }}>{tx("Revoke device")}</button>}
          </li>
        ))}
      </ul>}
    </section>
  );
}
