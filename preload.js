const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  clearAccount: (id) => ipcRenderer.invoke('clear-account', id),
  getSettings: () => ipcRenderer.invoke('get-settings'),
  setSettings: (s) => ipcRenderer.invoke('set-settings', s),
  getMemory: (naTela) => ipcRenderer.invoke('get-memory', naTela === true),
  optimizeMemory: () => ipcRenderer.invoke('optimize-memory'),
  getCacheSize: () => ipcRenderer.invoke('get-cache-size'),
  buffAviso: (titulo, texto) => ipcRenderer.invoke('buff-aviso', titulo, texto),
  // Guia > Shiny WishList: a lista pública do pokeidleguide.io (a mesma da /hunt)
  wishlist: (forcar) => ipcRenderer.invoke('app-wishlist', forcar === true),
  // tela PvP: o meta da semana do tracker do jogo (guardado 12 h)
  pvpMeta: (temporada, faixa, forcar) => ipcRenderer.invoke('pvp-meta', String(temporada || ''), String(faixa || ''), forcar === true),
  pvpTracker: (tipo, valor) => ipcRenderer.invoke('pvp-tracker', String(tipo || ''), String(valor || '')),
  // Mercado > Preços: o dólar do dia (Banco Central), para mostrar as Gemas em reais
  dolar: () => ipcRenderer.invoke('dolar-hoje'),
  // versão do app e aviso de versão nova (Ajustes)
  versao: (verificar) => ipcRenderer.invoke('versao', verificar === true),
  baixarVersao: () => ipcRenderer.send('versao-baixar'),
  onVersaoMudou: (cb) => ipcRenderer.on('versao-mudou', () => cb()),
  // tela cheia (F11): o botão de sair
  sairTelaCheia: () => ipcRenderer.send('sair-tela-cheia'),
  onTelaCheia: (cb) => ipcRenderer.on('tela-cheia', (_e, sim) => cb(sim === true)),
  // a janela foi para a bandeja, foi minimizada ou voltou
  onJanelaVisivel: (cb) => ipcRenderer.on('janela-visivel', (_e, sim) => cb(sim === true)),
  // aba Lives
  liveStatus: (platform, channels) => ipcRenderer.invoke('live-status', platform, channels),
  liveStatusDiag: () => ipcRenderer.invoke('live-status-diag'),
  abrirNoNavegador: (url) => ipcRenderer.send('abrir-navegador', String(url)),
  // Vote & Ganhe: a página de voto do IdleHub numa janela com a sessão da conta, e o aviso de quando ela fecha
  abrirVoto: (conta, url) => ipcRenderer.send('abrir-voto', Number(conta), String(url)),
  onVotoFechou: (cb) => ipcRenderer.on('voto-janela-fechou', (_e, conta) => cb(Number(conta))),
  openLiveLogin: (platform, account) => ipcRenderer.send('open-live-login', String(platform), Number(account)),
  clearLivesLogin: (account) => ipcRenderer.invoke('lives-clear-login', Number(account)),
  livesLoginStatus: () => ipcRenderer.invoke('lives-login-status'),
  setLivesSaver: (on) => ipcRenderer.send('lives-saver', on === true),
  livesAbrirCanal: (site, canal, conta) => ipcRenderer.invoke('lives-abrir-canal', site, canal, conta),
  onLivesLoginChanged: (cb) => ipcRenderer.on('lives-login-changed', () => cb()),
  onAddLive: (cb) => ipcRenderer.on('add-live', (_e, link) => cb(String(link)))
});
