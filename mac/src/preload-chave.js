'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('guia', {
  aoMudar: (fn) => ipcRenderer.on('guia', (_e, s) => fn(s)),
  fazer: (o) => ipcRenderer.send('guia-fazer', o),
});
