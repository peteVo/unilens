import { useEffect, useRef, useState } from "react";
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
  const [testing, setTesting] = useState(false);
  const [notice, setNotice] = useState("");
  const [testOutput, setTestOutput] = useState<{ latencyMs: number; sample: string } | null>(null);
  const transferStatus = transfer?.status;
  const readVersion = useRef(0);
  useEffect(() => {
    if (!bridge) return;
    const version = ++readVersion.current;
    void bridge.modelStatus().then((current) => {
      if (version === readVersion.current) setInventory(current);
    }).catch(() => {
      if (version === readVersion.current) setNotice("Local model status is unavailable.");
    });
    return () => { readVersion.current++; };
  }, [bridge]);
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
    if (busy || testing) return;
    const version = ++readVersion.current;
    setBusy(true);
    setNotice("");
    // Setup/download actions derived from the last inventory aren't valid while rechecking it.
    setInventory(undefined);
    try {
      const current = await bridge.modelStatus();
      if (version === readVersion.current) setInventory(current);
    } catch {
      if (version === readVersion.current) setNotice("Local model status is unavailable.");
    } finally {
      if (version === readVersion.current) setBusy(false);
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
  const testSelectedModel = async () => {
    if (!profile.localModel) return;
    setTesting(true);
    setTestOutput(null);
    setNotice("Testing local AI…");
    try {
      const result = await bridge.testModel(profile.localModel);
      if (result.ok) {
        setNotice("");
        setTestOutput({ latencyMs: result.latencyMs, sample: result.sample });
      } else {
        setNotice("Local AI test failed. Verify Ollama is running with cloud disabled.");
      }
    } catch {
      setNotice("Local AI test failed. Verify Ollama is running with cloud disabled.");
    } finally {
      setTesting(false);
    }
  };
  const transferring = transferStatus === "working";
  const runtimeState = inventory?.runtimeState;
  const runtimeMessage = runtimeState === "not-installed"
    ? "Ollama is not installed. It is optional; your offline workspace works without it."
    : runtimeState === "cloud-enabled"
      ? "An Ollama service is running with cloud features enabled or unavailable. Stop it and start the local cloud-disabled runtime."
      : runtimeState === "stopped"
        ? "Ollama is installed locally and stopped. Start it with cloud features disabled."
        : "Start local Ollama with cloud features disabled, then check again.";
  const transferFailureMessage = transfer?.errorCode === "disk-space"
    ? "Download failed due to insufficient disk space on the workspace volume."
    : transfer?.errorCode === "manifest-mismatch"
      ? "The model manifest did not match the reviewed checksum."
      : transfer?.errorCode === "runtime-unavailable"
        ? "Local Ollama with cloud features disabled is not responding."
        : "The model download could not be verified. Check Ollama and available disk space.";

  return (
    <section aria-labelledby="desktop-models-title">
      <h2 id="desktop-models-title">{tx("Local AI")}</h2>
      <p className="muted">{profile.localModel
        ? tx("Selected local model: {0}", profile.localModel)
        : tx("Local AI is off. Your workspace works offline without it.")}</p>
      <div className="form-actions">
        <button type="button" className="secondary" aria-disabled={busy || testing} onClick={() => void checkModels()}>{tx("Check installed models")}</button>
        {profile.localModel && (
          <>
            <button type="button" className="secondary" disabled={busy || testing} onClick={() => void testSelectedModel()}>{tx("Test local AI")}</button>
            <button type="button" className="secondary" disabled={busy || testing} onClick={() => void select(null)}>{tx("Turn off local AI")}</button>
          </>
        )}
        {inventory?.localRuntimeReady === false && <>
          {runtimeState !== "not-installed" && (
            <button type="button" className="secondary" disabled={busy} onClick={() => void startRuntime()}>{tx("Start installed Ollama")}</button>
          )}
          {runtimeState !== "stopped" && (
            <button type="button" className="secondary" disabled={busy} onClick={() => {
              void bridge.openOllamaSetup().catch(() => setNotice("The Ollama setup page could not be opened."));
            }}>{tx("Open official Ollama setup")}</button>
          )}
        </>}
      </div>
      {inventory && (inventory.localRuntimeReady ? (
        <>
          <p>{tx("Installed memory: {0} GiB", formatter.format(inventory.memoryGiB))}</p>
          {inventory.freeDiskGiB !== null && <p className="small muted">{tx("Available disk space: {0} GiB", formatter.format(inventory.freeDiskGiB))}</p>}
          <p className="small muted">{tx("Downloads contact the Ollama registry and use the space shown for each model.")}</p>
          <ul>
            {inventory.models.map((model) => {
              const state = model.state === "verified" ? "Verified" : model.state === "unverified" ? "Unverified model" : "Model not installed";
              const isCancelled = transfer?.name === model.name && transfer.status === "cancelled";
              const isFailed = transfer?.name === model.name && transfer.status === "failed";
              return <li key={model.name}>
                <strong>{model.name}</strong>{model.recommended && <> · <span className="small">{tx("Recommended for this computer")}</span></>}
                <p className="small muted">{tx("{0} GB · {1} · requires {2} GiB RAM", formatter.format(model.bytes / 1e9), model.license, model.minimumRamGiB)}</p>
                <p className="small">
                  {tx(state)}
                  {!model.enoughMemory && <> · {tx("This computer has too little RAM for this model.")}</>}
                  {model.state === "missing" && !model.enoughDisk && <> · {tx("Not enough free disk space on the workspace volume.")}</>}
                </p>
                <div className="form-actions">
                  {model.state === "verified" && model.enoughMemory && profile.localModel !== model.name && (
                    <button type="button" className="secondary" disabled={busy || transferring} onClick={() => void select(model.name)}>{tx("Use {0}", model.name)}</button>
                  )}
                  {model.state === "missing" && model.enoughMemory && model.enoughDisk && (
                    <button type="button" className="secondary" disabled={busy || transferring} onClick={() => void download(model.name)}>
                      {isCancelled ? tx("Resume {0}", model.name) : isFailed ? tx("Retry {0}", model.name) : tx("Download {0}", model.name)}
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
      ) : <p role="status">{tx(runtimeMessage)}</p>)}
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
      {transferStatus === "failed" && <p role="status">{tx(transferFailureMessage)}</p>}
      {testOutput && <p role="status">{tx("Local AI verified in {0} ms: {1}", testOutput.latencyMs, testOutput.sample)}</p>}
      {notice && <p role="status">{tx(notice)}</p>}
    </section>
  );
}
