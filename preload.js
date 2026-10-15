const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  clearAccount: (id) => ipcRenderer.invoke('clear-account', id),
  getSettings: () => ipcRenderer.invoke('get-settings'),
  setSettings: (s) => ipcRenderer.invoke('set-settings', s),
  getMemory: () => ipcRenderer.invoke('get-memory'),
  buffAviso: (titulo, texto) => ipcRenderer.invoke('buff-aviso', titulo, texto)
});
