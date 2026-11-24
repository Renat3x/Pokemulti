const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  clearAccount: (id) => ipcRenderer.invoke('clear-account', id),
  getSettings: () => ipcRenderer.invoke('get-settings'),
  setSettings: (s) => ipcRenderer.invoke('set-settings', s),
  getMemory: () => ipcRenderer.invoke('get-memory'),
  optimizeMemory: () => ipcRenderer.invoke('optimize-memory'),
  getCacheSize: () => ipcRenderer.invoke('get-cache-size'),
  buffAviso: (titulo, texto) => ipcRenderer.invoke('buff-aviso', titulo, texto),
  // Guia > Shiny WishList: a lista pública do pokeidleguide.io (a mesma da /hunt)
  wishlist: (forcar) => ipcRenderer.invoke('app-wishlist', forcar === true),
  // tela PvP: o meta da semana do tracker do jogo (guardado 12 h)
  pvpMeta: (temporada, faixa, forcar) => ipcRenderer.invoke('pvp-meta', String(temporada || ''), String(faixa || ''), forcar === true),
  // aba Lives
  liveStatus: (platform, channels) => ipcRenderer.invoke('live-status', platform, channels),
  liveStatusDiag: () => ipcRenderer.invoke('live-status-diag'),
  abrirNoNavegador: (url) => ipcRenderer.send('abrir-navegador', String(url)),
  openLiveLogin: (platform, account) => ipcRenderer.send('open-live-login', String(platform), Number(account)),
  clearLivesLogin: (account) => ipcRenderer.invoke('lives-clear-login', Number(account)),
  livesLoginStatus: () => ipcRenderer.invoke('lives-login-status'),
  setLivesSaver: (on) => ipcRenderer.send('lives-saver', on === true),
  onLivesLoginChanged: (cb) => ipcRenderer.on('lives-login-changed', () => cb()),
  onAddLive: (cb) => ipcRenderer.on('add-live', (_e, link) => cb(String(link)))
});
