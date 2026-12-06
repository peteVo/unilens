const { contextBridge } = require("electron");

// The packaged renderer uses native desktop notifications and local runtime status.
contextBridge.exposeInMainWorld("uniLensDesktop", Object.freeze({ version: 1 }));
