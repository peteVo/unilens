import { useEffect, useState } from "react";
import type { DesktopModelStatus, DesktopModelTransfer } from "../../desktop/local-models";
import type { DesktopProfile } from "./DesktopSetup";
import { useLocale, useText } from "./text";

export function DesktopModels({ profile, onProfile }: {
  profile: DesktopProfile;
  onProfile: (profile: DesktopProfile) => void;
}) {
  const tx = useText();
  const formatter = new Intl.NumberFormat(useLocale(), { maximumFractionDigits: 2 });
  const bridge = window.uniLensDesktop;
  const [inventory, setInventory] = useState<DesktopModelStatus>();
  const [transfer, setTransfer] = useState<DesktopModelTransfer | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const transferStatus = transfer?.status;
  useEffect(() => {
    if (!bridge) return;
    let active = true;
    const poll = async () => {
      try {
        const latest = await bridge.modelTransfer();
        if (latest?.status === "complete" && transferStatus !== "complete") {
          const current = await bridge.modelStatus();
          if (!active) return;
          setInventory(current);
        }
        if (active) setTransfer(latest);
      } catch {
        if (active) setNotice("Local model status is unavailable.");
      }
    };
    void poll();
    const timer = transferStatus === "working" ? window.setInterval(poll, 750) : undefined;
    return () => { active = false; window.clearInterval(timer); };
  }, [bridge, transferStatus]);
  if (!bridge) return null;

  const checkModels = async () => {
    setBusy(true);
    setNotice("");
    try {
      setInventory(await bridge.modelStatus());
    } catch {
      setNotice("Local model status is unavailable.");
    } finally {
      setBusy(false);
    }
  };
  const startRuntime = async () => {
    setBusy(true);
    setNotice("");
    try {
      const result = await bridge.startLocalRuntime();
      setInventory(await bridge.modelStatus());
      if (result === "not-installed") setNotice("Ollama was not found in a supported installation folder.");
      if (result === "already-running") setNotice("A local service is already listening on the Ollama port.");
      if (result === "failed") setNotice("Local Ollama could not start.");
    } catch {
      setNotice("Local Ollama could not start.");
    } finally {
      setBusy(false);
    }
  };
  const select = async (name: string | null) => {
    setBusy(true);
    setNotice("");
    try {
      if (await bridge.selectModel(name)) {
        onProfile({ ...profile, localModel: name });
        setNotice(name ? "Local AI enabled." : "Local AI disabled.");
      } else setNotice("The model could not be verified and enabled.");
    } catch {
      setNotice("The model setting could not be saved.");
    } finally {
      setBusy(false);
    }
  };
  const download = async (name: string) => {
    setBusy(true);
    setNotice("");
    try {
      if (await bridge.downloadModel(name)) {
        const latest = await bridge.modelTransfer();
        setTransfer(latest);
        if (latest?.status === "complete") setInventory(await bridge.modelStatus());
      } else setNotice("The model download could not start.");
    } catch {
      setNotice("The model download could not start.");
    } finally {
      setBusy(false);
    }
  };
  const remove = async (name: string) => {
    if (!window.confirm(tx("Remove {0} from Ollama? Other apps using it may be affected.", name))) return;
    setBusy(true);
    setNotice("");
    try {
      if (await bridge.removeModel(name)) {
        setInventory(await bridge.modelStatus());
        setNotice("Local model removed.");
      } else setNotice("The local model could not be removed.");
    } catch {
      setNotice("The local model could not be removed.");
    } finally {
      setBusy(false);
    }
  };
  const transferring = transferStatus === "working";

  return (
    <section aria-labelledby="desktop-models-title">
      <h2 id="desktop-models-title">{tx("Local AI")}</h2>
      <p className="muted">{profile.localModel
        ? tx("Selected local model: {0}", profile.localModel)
        : tx("Local AI is off. Your workspace works offline without it.")}</p>
      <div className="form-actions">
        <button type="button" className="secondary" disabled={busy} onClick={() => void checkModels()}>{tx("Check installed models")}</button>
        {profile.localModel && <button type="button" className="secondary" disabled={busy} onClick={() => void select(null)}>{tx("Turn off local AI")}</button>}
        {inventory?.localRuntimeReady === false && <>
          <button type="button" className="secondary" disabled={busy} onClick={() => void startRuntime()}>{tx("Start installed Ollama")}</button>
          <button type="button" className="secondary" disabled={busy} onClick={() => {
            void bridge.openOllamaSetup().catch(() => setNotice("The Ollama setup page could not be opened."));
          }}>{tx("Open official Ollama setup")}</button>
        </>}
      </div>
      {inventory && (inventory.localRuntimeReady ? (
        <>
          <p>{tx("Installed memory: {0} GiB", formatter.format(inventory.memoryGiB))}</p>
          <p className="small muted">{tx("Downloads contact the Ollama registry and use the space shown for each model.")}</p>
          <ul>
            {inventory.models.map((model) => {
              const state = model.state === "verified" ? "Verified" : model.state === "unverified" ? "Unverified model" : "Model not installed";
              return <li key={model.name}>
                <strong>{model.name}</strong>
                <p className="small muted">{tx("{0} GB · {1} · requires {2} GiB RAM", formatter.format(model.bytes / 1e9), model.license, model.minimumRamGiB)}</p>
                <p className="small">{tx(state)}{!model.enoughMemory && <> · {tx("This computer has too little RAM for this model.")}</>}</p>
                <div className="form-actions">
                  {model.state === "verified" && model.enoughMemory && profile.localModel !== model.name && (
                    <button type="button" className="secondary" disabled={busy || transferring} onClick={() => void select(model.name)}>{tx("Use {0}", model.name)}</button>
                  )}
                  {model.state === "missing" && model.enoughMemory && (
                    <button type="button" className="secondary" disabled={busy || transferring} onClick={() => void download(model.name)}>
                      {transfer?.name === model.name && transfer.status === "cancelled" ? tx("Resume {0}", model.name) : tx("Download {0}", model.name)}
                    </button>
                  )}
                  {model.state === "verified" && profile.localModel !== model.name && (
                    <button type="button" className="secondary" disabled={busy || transferring} onClick={() => void remove(model.name)}>{tx("Remove {0}", model.name)}</button>
                  )}
                </div>
              </li>;
            })}
          </ul>
        </>
      ) : <p role="status">{tx("Start local Ollama with cloud features disabled, then check again.")}</p>)}
      {transfer && transferring && (
        <div>
          <label>
            {tx("Downloading {0}", transfer.name)}
            <progress value={transfer.completed} max={transfer.bytes} />
          </label>
          <button type="button" className="secondary" onClick={() => {
            void bridge.cancelModelDownload().catch(() => setNotice("Local model status is unavailable."));
          }}>{tx("Cancel model download")}</button>
        </div>
      )}
      {transferStatus === "complete" && <p role="status">{tx("Model download verified.")}</p>}
      {transferStatus === "cancelled" && <p role="status">{tx("Model download cancelled. You can resume it later.")}</p>}
      {transferStatus === "failed" && <p role="status">{tx("The model download could not be verified. Check Ollama and available disk space.")}</p>}
      {notice && <p role="status">{tx(notice)}</p>}
    </section>
  );
}
