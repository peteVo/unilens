import { useCallback, useEffect, useRef, useState } from "react";
import { recordedBuild, type EmbeddedBuildIdentity } from "../../../packages/core/build-identity";
import type { Preferences } from "../../../packages/core/index";
import type { DesktopModelStatus, DesktopModelTestResult, DesktopModelTransfer, DesktopRuntimeState } from "../../desktop/local-models";
import type { DesktopCloudStatus } from "./DesktopCloud";
import { useLocale, useText } from "./text";

type Language = Preferences["language"];
export type DesktopProfile = { firstRun: boolean; language: Language; storageGiB: number; localModel: string | null };
export type DesktopDiagnosticsInfo = {
  appVersion: string;
  buildIdentity?: EmbeddedBuildIdentity | null;
  platform: string;
  packaged: boolean;
  sandboxEnabled: boolean;
  trayAvailable: boolean;
  keyringAvailable: boolean;
  storageGiB: number;
  managedBytes: number;
  databaseBytes: number;
  freeDiskGiB: number | null;
  memoryGiB: number;
  ollamaState: DesktopRuntimeState;
};
type ImportResult = "busy" | "cancelled" | "failed" | "occupied" | "ready";

declare global {
  interface Window {
    uniLensDesktop?: {
      version: number;
      profile(): Promise<DesktopProfile>;
      setLanguage(language: Language): Promise<boolean>;
      setStorageLimit(size: number): Promise<boolean>;
      backUp(): Promise<boolean>;
      importBackup(): Promise<ImportResult>;
      restartAfterImport(): Promise<boolean>;
      modelStatus(): Promise<DesktopModelStatus>;
      testModel(name: string): Promise<DesktopModelTestResult>;
      selectModel(name: string | null): Promise<boolean>;
      modelTransfer(): Promise<DesktopModelTransfer | null>;
      downloadModel(name: string): Promise<boolean>;
      cancelModelDownload(): Promise<void>;
      removeModel(name: string): Promise<boolean>;
      cloudStatus(): Promise<DesktopCloudStatus>;
      saveCloudKey(key: string): Promise<boolean>;
      clearCloudKey(): Promise<boolean>;
      startLocalRuntime(): Promise<"started" | "already-running" | "not-installed" | "failed">;
      openOllamaSetup(): Promise<void>;
      diagnostics(): Promise<DesktopDiagnosticsInfo | null>;
    };
  }
}

export function DesktopSetup({ profile, onCreate, onProfile }: {
  profile: DesktopProfile;
  onCreate: () => void;
  onProfile: (profile: DesktopProfile) => void;
}) {
  const tx = useText();
  const [pending, setPending] = useState<"language" | "import" | "restart">();
  const busy = Boolean(pending);
  const [imported, setImported] = useState(false);
  const [notice, setNotice] = useState("");
  const chooser = useRef<HTMLButtonElement>(null);
  const focusRestart = useRef(false);
  const importInFlight = useRef(false);
  const bridge = window.uniLensDesktop;
  if (!bridge) return null;

  const importBackup = async () => {
    if (busy || imported || importInFlight.current) return;
    importInFlight.current = true;
    setPending("import");
    setNotice("");
    try {
      const result = await bridge.importBackup();
      switch (result) {
        case "ready":
          focusRestart.current = document.activeElement === chooser.current;
          setImported(true);
          break;
        case "cancelled": break;
        case "occupied": setNotice("Backup import requires an unused desktop workspace."); break;
        case "busy": setNotice("Another backup import is in progress. Try again when it finishes."); break;
        default: setNotice("This backup could not be verified and opened.");
      }
    } catch {
      setNotice("This backup could not be verified and opened.");
    } finally {
      importInFlight.current = false;
      setPending(undefined);
    }
  };
  return (
    <section className="study-panel" aria-labelledby="desktop-setup-title">
      <h2 id="desktop-setup-title">{tx("Set up UniLens")}</h2>
      {imported ? (
        <>
          <p role="status">{tx("Backup verified. Restart UniLens to open your imported workspace.")}</p>
          <button type="button" className="primary" ref={button => {
            if (button && focusRestart.current) { focusRestart.current = false; button.focus(); }
          }} aria-disabled={busy} onClick={async () => {
            if (busy) return;
            setPending("restart"); setNotice("");
            try {
              if (await bridge.restartAfterImport() !== true) setNotice("UniLens could not restart. Close and reopen the app.");
            } catch { setNotice("UniLens could not restart. Close and reopen the app."); }
            finally { setPending(undefined); }
          }}>{tx("Restart UniLens")}</button>
        </>
      ) : (
        <>
          <label>
            {tx("Language")}
            <select value={profile.language} disabled={busy} onChange={(event) => {
              const language = event.currentTarget.value as Language;
              setPending("language");
              void bridge.setLanguage(language).then((saved) => {
                if (saved) onProfile({ ...profile, language });
              }).catch(() => setNotice("The desktop language setting could not be saved."))
                .finally(() => setPending(undefined));
            }}>
              <option value="en">English</option>
              <option value="de">Deutsch</option>
              <option value="vi">Tiếng Việt</option>
            </select>
          </label>
          <p>{tx("Create a local account to work offline. You can set up AI later.")}</p>
          <div id="backup-choice-help" className="small muted">
            <p>{tx("Choose the folder containing manifest.json, not the daily or manual folder above it. UniLens shows a summary before you confirm the import.")}</p>
            <p>{tx("Backups include all local accounts and their records.")} {tx("Import copies a verified full backup into this app and keeps the original backup.")}</p>
          </div>
          <div className="form-actions">
            <button type="button" className="primary" disabled={busy} onClick={onCreate}>{tx("Create local account")}</button>
            <button type="button" className="secondary" ref={chooser} aria-describedby="backup-choice-help" aria-disabled={busy} onClick={() => void importBackup()}>{tx("Choose backup folder")}</button>
          </div>
          {pending === "import" && <p role="status">{tx("Checking your backup selection…")}</p>}
        </>
      )}
      {notice && <p role="alert" className="warning-text">{tx(notice)}</p>}
    </section>
  );
}

export function DesktopStorage({ profile, onProfile }: {
  profile: DesktopProfile;
  onProfile: (profile: DesktopProfile) => void;
}) {
  const tx = useText();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const bridge = window.uniLensDesktop;
  if (!bridge) return null;
  return (
    <section aria-labelledby="desktop-storage-title">
      <h2 id="desktop-storage-title">{tx("Desktop storage")}</h2>
      <label>
        {tx("Workspace storage limit")}
        <select value={profile.storageGiB} disabled={busy} onChange={(event) => {
          const storageGiB = Number(event.currentTarget.value);
          setBusy(true);
          void bridge.setStorageLimit(storageGiB).then((saved) => {
            if (saved) onProfile({ ...profile, storageGiB });
            setStatus(saved ? "Workspace storage limit saved." : "The workspace exceeds this storage limit.");
          }).catch(() => setStatus("The workspace storage limit could not be saved."))
            .finally(() => setBusy(false));
        }}>
          {[1, 2, 4, 8].map((size) => <option key={size} value={size}>{tx("{0} GiB", size)}</option>)}
        </select>
      </label>
      <p className="muted small">{tx("Backups include all local accounts and their records.")}</p>
      <p className="muted small">{tx("UniLens keeps up to seven daily backups and seven manual backups separately. Existing backup folders are left in place.")}</p>
      <p className="muted small">{tx("Backups use disk space outside your workspace limit. Keep enough free space for another full backup.")}</p>
      <button type="button" className="secondary" disabled={busy} onClick={() => {
        setBusy(true);
        setStatus("Verifying the local backup…");
        void bridge.backUp().then((ok) => setStatus(ok ? "Local backup verified." : "The local backup could not be verified."))
          .catch(() => setStatus("The local backup could not be verified.")).finally(() => setBusy(false));
      }}>{tx("Back up now")}</button>
      {status && <p role="status">{tx(status)}</p>}
    </section>
  );
}

export function DesktopDiagnostics() {
  const tx = useText();
  const formatter = new Intl.NumberFormat(useLocale(), { maximumFractionDigits: 1 });
  const bridge = window.uniLensDesktop;
  const [info, setInfo] = useState<DesktopDiagnosticsInfo | null>();
  // undefined = reading, null = unavailable. Never display a previous sandbox/keyring reading as current.
  const current = useRef<symbol | null>(null);
  const refresh = useCallback(async () => {
    if (!bridge || current.current !== null) return;
    const read = Symbol();
    current.current = read;
    setInfo(undefined);
    try {
      const result = await bridge.diagnostics();
      if (current.current === read) setInfo(result);
    } catch {
      if (current.current === read) setInfo(null);
    } finally {
      if (current.current === read) current.current = null;
    }
  }, [bridge]);
  useEffect(() => {
    void refresh();
    return () => { current.current = null; };
  }, [refresh]);
  if (!bridge) return null;
  const build = info?.packaged ? recordedBuild(info.buildIdentity, info.appVersion) : null;
  const usedMB = info ? formatter.format((info.managedBytes + info.databaseBytes) / (1024 * 1024)) : null;
  const ollamaLabel = info?.ollamaState === "ready"
    ? "Local AI runtime ready (cloud disabled)"
    : info?.ollamaState === "stopped"
      ? "Ollama installed and stopped"
      : info?.ollamaState === "cloud-enabled"
        ? "Ollama running with cloud enabled — blocked for privacy"
        : "Ollama not installed (optional)";
  return (
    <section aria-labelledby="desktop-diagnostics-title">
      <h2 id="desktop-diagnostics-title">{tx("Desktop diagnostics")}</h2>
      {info && (
        <ul className="small muted">
          <li>{tx("Version {0} · {1}", info.appVersion, info.platform)} · {info.sandboxEnabled ? tx("Sandbox active") : <span className="warning-text">{tx("Sandbox disabled. Reinstall a verified UniLens package.")}</span>}</li>
          <li style={{overflowWrap:"anywhere"}}>{build
            ? tx("Recorded build: commit {0}, run {1}, attempt {2}. This does not verify the publisher.",build.commit,build.runId,build.attempt)
            : tx("Build metadata: not recorded.")}</li>
          {usedMB !== null && <li>{tx("{0} MB used of {1} GiB limit", usedMB, info.storageGiB)}</li>}
          {info.freeDiskGiB !== null && <li>{tx("{0} GiB free on workspace volume", formatter.format(info.freeDiskGiB))}</li>}
          <li>{info.keyringAvailable ? tx("OS keyring available") : tx("OS keyring unavailable. Unlock GNOME Keyring or KWallet to store optional cloud keys.")}</li>
          <li>{info.trayAvailable ? tx("System tray available") : tx("System tray unavailable in this desktop session. Use the main window.")}</li>
          <li>{tx(ollamaLabel)}</li>
        </ul>
      )}
      <button type="button" className="secondary" aria-disabled={info === undefined} onClick={() => void refresh()}>{tx("Refresh diagnostics")}</button>
      <p role="status" className={info === null ? "warning-text" : "small muted"}>{tx(info === null
        ? "Diagnostics unavailable." : info === undefined ? "Checking diagnostics…" : "Diagnostics ready.")}</p>
    </section>
  );
}
