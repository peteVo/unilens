import { useEffect, useState, type FormEvent } from "react";
import { useText } from "./text";

export type DesktopCloudStatus = { available: boolean; stored: boolean; connected: boolean; model: string };

export function DesktopCloud() {
  const tx = useText();
  const bridge = window.uniLensDesktop;
  const [status, setStatus] = useState<DesktopCloudStatus>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (!bridge) return;
    let active = true;
    void bridge.cloudStatus().then((result) => { if (active) setStatus(result); })
      .catch(() => { if (active) setNotice("Cloud credential status is unavailable."); });
    return () => { active = false; };
  }, [bridge]);
  if (!bridge) return null;

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const key = String(new FormData(form).get("api-key") ?? "").trim();
    form.reset();
    setBusy(true);
    try {
      const saved = await bridge.saveCloudKey(key);
      setNotice(saved ? "OpenAI API key stored securely." : "The OpenAI API key could not be stored.");
      setStatus(await bridge.cloudStatus());
    } catch {
      setNotice("The OpenAI API key could not be stored.");
    } finally {
      setBusy(false);
    }
  };
  const clear = async () => {
    setBusy(true);
    try {
      const removed = await bridge.clearCloudKey();
      setNotice(removed ? "OpenAI API key removed from this app." : "The stored OpenAI API key could not be removed.");
      setStatus(await bridge.cloudStatus());
    } catch {
      setNotice("The stored OpenAI API key could not be removed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="desktop-cloud-title">
      <h2 id="desktop-cloud-title">{tx("OpenAI course answers")}</h2>
      <p className="muted">{tx("Optional. UniLens asks you to review the exact excerpts before sending a question to OpenAI. Usage can incur API charges.")}</p>
      {status && <p>{status.connected
        ? tx("Connected model: {0}", status.model)
        : status.stored ? tx("The stored key is unavailable.") : tx("No OpenAI API key is configured.")}</p>}
      {status?.available === false && <p>{tx("A supported operating-system keyring is required to store a cloud key.")}</p>}
      {status?.available && (
        <form onSubmit={(event) => void save(event)}>
          <label>
            {tx("OpenAI API key")}
            <input name="api-key" type="password" autoComplete="new-password" maxLength={303} required disabled={busy} />
          </label>
          <button type="submit" className="secondary" disabled={busy}>{tx("Save OpenAI API key")}</button>
        </form>
      )}
      {status?.stored && <button type="button" className="secondary" disabled={busy} onClick={() => void clear()}>{tx("Remove stored OpenAI API key")}</button>}
      {notice && <p role="status">{tx(notice)}</p>}
    </section>
  );
}
