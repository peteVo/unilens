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
  testModel: (name) => ipcRenderer.invoke("desktop:model-test", name),
  selectModel: (name) => ipcRenderer.invoke("desktop:model-select", name),
  modelTransfer: () => ipcRenderer.invoke("desktop:model-transfer"),
  downloadModel: (name) => ipcRenderer.invoke("desktop:model-download", name),
  cancelModelDownload: () => ipcRenderer.invoke("desktop:model-cancel"),
  removeModel: (name) => ipcRenderer.invoke("desktop:model-remove", name),
  cloudStatus: () => ipcRenderer.invoke("desktop:cloud-status"),
  saveCloudKey: (key) => ipcRenderer.invoke("desktop:cloud-save", key),
  clearCloudKey: () => ipcRenderer.invoke("desktop:cloud-clear"),
  startLocalRuntime: () => ipcRenderer.invoke("desktop:runtime-start"),
  openOllamaSetup: () => ipcRenderer.invoke("desktop:runtime-setup"),
  diagnostics: () => ipcRenderer.invoke("desktop:diagnostics"),
}));
