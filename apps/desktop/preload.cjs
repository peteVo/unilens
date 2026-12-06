const { contextBridge, ipcRenderer } = require("electron");

// The packaged renderer uses native desktop notifications and local runtime status.
contextBridge.exposeInMainWorld("uniLensDesktop", Object.freeze({
  version: 1,
  profile: () => ipcRenderer.invoke("desktop:profile"),
  setLanguage: (language) => ipcRenderer.invoke("desktop:language", language),
  setStorageLimit: (size) => ipcRenderer.invoke("desktop:storage-limit", size),
  backUp: () => ipcRenderer.invoke("desktop:backup"),
  importBackup: () => ipcRenderer.invoke("desktop:import"),
  restartAfterImport: () => ipcRenderer.invoke("desktop:restart-import"),
  modelStatus: () => ipcRenderer.invoke("desktop:model-status"),
  selectModel: (name) => ipcRenderer.invoke("desktop:model-select", name),
}));
