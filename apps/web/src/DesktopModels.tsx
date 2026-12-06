import { useState } from "react";
import type { DesktopModelStatus } from "../../desktop/local-models";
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
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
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

  return (
    <section aria-labelledby="desktop-models-title">
      <h2 id="desktop-models-title">{tx("Local AI")}</h2>
      <p className="muted">{profile.localModel
        ? tx("Selected local model: {0}", profile.localModel)
        : tx("Local AI is off. Your workspace works offline without it.")}</p>
      <div className="form-actions">
        <button type="button" className="secondary" disabled={busy} onClick={() => void checkModels()}>{tx("Check installed models")}</button>
        {profile.localModel && <button type="button" className="secondary" disabled={busy} onClick={() => void select(null)}>{tx("Turn off local AI")}</button>}
      </div>
      {inventory && (inventory.localRuntimeReady ? (
        <>
          <p>{tx("Installed memory: {0} GiB", formatter.format(inventory.memoryGiB))}</p>
          <ul>
            {inventory.models.map((model) => {
              const state = model.state === "verified" ? "Verified" : model.state === "unverified" ? "Unverified model" : "Model not installed";
              return <li key={model.name}>
                <strong>{model.name}</strong>
                <p className="small muted">{tx("{0} GB · {1} · requires {2} GiB RAM", formatter.format(model.bytes / 1e9), model.license, model.minimumRamGiB)}</p>
                <p className="small">{tx(state)}{!model.enoughMemory && <> · {tx("This computer has too little RAM for this model.")}</>}</p>
                {model.state === "verified" && model.enoughMemory && profile.localModel !== model.name && (
                  <button type="button" className="secondary" disabled={busy} onClick={() => void select(model.name)}>{tx("Use {0}", model.name)}</button>
                )}
              </li>;
            })}
          </ul>
        </>
      ) : <p role="status">{tx("Start local Ollama with cloud features disabled, then check again.")}</p>)}
      {notice && <p role="status">{tx(notice)}</p>}
    </section>
  );
}
