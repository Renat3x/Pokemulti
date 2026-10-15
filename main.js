const { app, BrowserWindow, ipcMain, session, shell, powerSaveBlocker, Tray, Menu, Notification, webContents } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

// Dados locais (logins, preferências) numa pasta fixa, independente do nome do app:
// o executável e o "npm start" usam os mesmos dados e renomear o app não apaga nada.
app.setPath('userData', path.join(app.getPath('appData'), 'pokeidle-multi'));

// ---------------------------------------------------------------------------
// Configuração de segurança
// ---------------------------------------------------------------------------

// Domínios (e subdomínios) que podem ser abertos dentro do app.
//  - pokeidle.io: o jogo
//  - google.com: tela de login "Entrar com o Google" (accounts.google.com etc.)
// Qualquer outro link é aberto no navegador padrão do Windows.
const ALLOWED_HOSTS = ['pokeidle.io', 'google.com'];

// Hosts exatos adicionais usados na cadeia de login do Google
// (o Google passa por accounts.youtube.com para gravar cookies de sessão).
const ALLOWED_EXACT_HOSTS = ['accounts.youtube.com'];

// Permissões que o jogo pode pedir (tudo o mais é negado: câmera, microfone,
// localização, notificações etc.)
const ALLOWED_PERMISSIONS = ['fullscreen', 'clipboard-sanitized-write'];

const ACCOUNT_IDS = [0, 1, 2, 3];
const partitionName = (id) => `persist:conta${id}`;

function isAllowedUrl(rawUrl) {
  try {
    const { protocol, hostname } = new URL(rawUrl);
    if (protocol !== 'https:') return false;
    if (ALLOWED_EXACT_HOSTS.includes(hostname)) return true;
    return ALLOWED_HOSTS.some((h) => hostname === h || hostname.endsWith('.' + h));
  } catch (_) {
    return false;
  }
}

function openExternalSafe(rawUrl) {
  try {
    if (new URL(rawUrl).protocol === 'https:') shell.openExternal(rawUrl);
  } catch (_) {}
}

// Remove "Electron/x" e o nome do app do User-Agent para parecer um Chrome normal
// (necessário também para o Google aceitar o login)
app.userAgentFallback = app.userAgentFallback
  .replace(/\sElectron\/\S+/, '')
  .replace(/\spokeidle-multi\/\S+/, '');

let blockerId = null;
let mainWindow = null;
let mainContentsId = null;

// ---------------------------------------------------------------------------
// Configurações do app (bandeja e início com o Windows). Ficam em settings.json, na pasta
// de dados do usuário; nada disso sai do computador.
// ---------------------------------------------------------------------------
const SETTINGS_FILE = path.join(app.getPath('userData'), 'settings.json');
const SETTINGS_PADRAO = { trayOnClose: false, autoStart: false, startHidden: false, tema: 'moderno' };
const TEMAS_OK = ['moderno', 'pixel'];
let settings = { ...SETTINGS_PADRAO };
try {
  const lido = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
  for (const k of Object.keys(SETTINGS_PADRAO)) if (typeof lido[k] === 'boolean') settings[k] = lido[k];
  if (TEMAS_OK.includes(lido.tema)) settings.tema = lido.tema;
} catch (_) {}
function saveSettings() {
  try { fs.mkdirSync(path.dirname(SETTINGS_FILE), { recursive: true }); fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2)); } catch (_) {}
}

// Abrir pelo Windows com a janela escondida (só na bandeja)
const LAUNCHED_HIDDEN = process.argv.includes('--hidden');
let quitting = false;
let tray = null;

function showMainWindow() {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}
function ensureTray() {
  if (tray) return;
  tray = new Tray(path.join(__dirname, 'build', 'icon.ico'));
  tray.setToolTip('Pokemon Idle IO - Multi (as contas continuam jogando)');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Abrir', click: showMainWindow },
    { type: 'separator' },
    { label: 'Sair (para de jogar)', click: () => { quitting = true; app.quit(); } }
  ]));
  tray.on('click', showMainWindow);
}
function removeTray() { if (tray) { tray.destroy(); tray = null; } }

// "Iniciar com o Windows": só no executável gerado (o app instalado/portátil), nunca no "npm start"
function applyAutoStart() {
  if (!app.isPackaged) return false;
  try {
    app.setLoginItemSettings({
      openAtLogin: settings.autoStart,
      path: process.env.PORTABLE_EXECUTABLE_FILE || process.execPath,
      args: settings.autoStart && settings.startHidden && settings.trayOnClose ? ['--hidden'] : []
    });
    return true;
  } catch (_) { return false; }
}

// Uma instância só: abrir de novo traz a janela de volta
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();
app.on('second-instance', showMainWindow);
app.on('before-quit', () => { quitting = true; });

// ---------------------------------------------------------------------------
// Tela de abertura (Pokemon Idle IO - Multi): aparece enquanto a janela principal carrega.
// A principal só é mostrada quando está pronta E a abertura rodou por um tempo mínimo.
// ---------------------------------------------------------------------------
const SPLASH_MIN_MS = 2800;
let splash = null;
let splashDone = true;
let mainReady = false;

function maybeShowMain() {
  if (!mainReady || !splashDone || !mainWindow) return;
  if (LAUNCHED_HIDDEN && settings.trayOnClose && !mainWindow.__shownOnce) { mainWindow.__shownOnce = true; if (splash) { splash.close(); splash = null; } return; }
  mainWindow.show();
  if (splash) { splash.close(); splash = null; }
}

function showSplash() {
  splashDone = false;
  splash = new BrowserWindow({
    width: 460,
    height: 480,
    frame: false,
    transparent: true,
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    show: false,
    title: 'Pokemon Idle IO - Multi',
    icon: path.join(__dirname, 'build', 'icon.ico'),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  splash.webContents.on('will-navigate', (e) => e.preventDefault());
  splash.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  splash.once('ready-to-show', () => splash && splash.show());
  splash.on('closed', () => { splash = null; });
  splash.loadFile('splash.html');
  setTimeout(() => { splashDone = true; maybeShowMain(); }, SPLASH_MIN_MS);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1600,
    height: 950,
    backgroundColor: '#03040a',
    autoHideMenuBar: true,
    show: false,
    title: 'Pokemon Idle IO - Multi',
    icon: path.join(__dirname, 'build', 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      webviewTag: true,
      backgroundThrottling: false,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  mainContentsId = mainWindow.webContents.id;

  // Antes de criar cada webview: força opções seguras e valida origem/partição
  mainWindow.webContents.on('will-attach-webview', (event, webPreferences, params) => {
    // Só o preload do próprio app (injeta a extensão /hunt); qualquer outro é descartado
    delete webPreferences.preloadURL;
    webPreferences.preload = path.join(__dirname, 'webview-preload.js');
    webPreferences.nodeIntegration = false;
    webPreferences.nodeIntegrationInSubFrames = false;
    webPreferences.contextIsolation = true;
    webPreferences.webSecurity = true;
    webPreferences.allowRunningInsecureContent = false;

    const partitionOk = ACCOUNT_IDS.some((id) => params.partition === partitionName(id));
    if (!isAllowedUrl(params.src) || !partitionOk) {
      event.preventDefault();
    }
  });

  // A janela principal (a interface do app) nunca navega para outro lugar
  mainWindow.webContents.on('will-navigate', (event) => event.preventDefault());

  // com a opcao ligada, fechar a janela so esconde o app (as contas continuam jogando)
  mainWindow.on('close', (e) => {
    if (!quitting && settings.trayOnClose) { e.preventDefault(); ensureTray(); mainWindow.hide(); }
  });
  mainWindow.once('ready-to-show', () => { mainReady = true; maybeShowMain(); });
  mainWindow.on('closed', () => { mainWindow = null; });

  mainWindow.loadFile('index.html');
}

// Regras para todo conteúdo web criado pelo app
app.on('web-contents-created', (_e, contents) => {
  // Novas janelas (popups):
  //  - domínios permitidos (ex.: login do Google) abrem numa janelinha dentro do
  //    app, que compartilha a sessão/partição da conta que a abriu
  //  - qualquer outro link vai para o navegador padrão (somente https)
  contents.setWindowOpenHandler(({ url }) => {
    if (isAllowedUrl(url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520,
          height: 700,
          autoHideMenuBar: true,
          title: 'Login',
          webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: true,
            webSecurity: true
          }
        }
      };
    }
    openExternalSafe(url);
    return { action: 'deny' };
  });

  // Quadrantes e popups só navegam dentro dos domínios permitidos
  // (inclui redirecionamentos). A janela principal tem regra própria acima.
  const type = contents.getType();
  if (type === 'webview' || type === 'window') {
    const guard = (event, url) => {
      if (contents.id === mainContentsId) return;
      if (!isAllowedUrl(url)) {
        event.preventDefault();
        openExternalSafe(url);
      }
    };
    contents.on('will-navigate', guard);
    contents.on('will-redirect', guard);
  }
});

// Extensão "/hunt for PokeIdle" (pasta hunt/): lida uma vez e entregue ao preload
// dos quadrantes, que a injeta na página do jogo. Só responde a pokeidle.io.
const HUNT_ORDER = ['hook.js', 'game.js', 'engine.js', 'geo.js'];
let huntSources = null;
function loadHuntSources() {
  if (huntSources) return huntSources;
  const dir = path.join(__dirname, 'hunt');
  const read = (...p) => fs.readFileSync(path.join(dir, ...p), 'utf8');
  try {
    // src/ = extensão original; float.js (janela solta) entra antes do ui.js
    const js = [...HUNT_ORDER.map((f) => read('src', f)), read('float.js'), read('src', 'ui.js')].join('\n;\n');
    // ui.css é o original; theme.css (tema + janela solta) vem depois e sobrepõe
    const css = read('src', 'ui.css') + '\n' + read('theme.css');
    huntSources = { js, css };
  } catch (_) {
    huntSources = { js: '', css: '' };
  }
  return huntSources;
}
ipcMain.on('hunt-sources', (event) => {
  let host = '';
  try { host = new URL(event.senderFrame.url).hostname; } catch (_) {}
  event.returnValue = host === 'pokeidle.io' ? { ...loadHuntSources(), tema: settings.tema } : { js: '', css: '' };
});

// Configurações (só a interface do próprio app pode ler/alterar)
ipcMain.handle('get-settings', (event) => {
  if (!mainWindow || event.sender !== mainWindow.webContents) return null;
  return { ...settings, packaged: app.isPackaged };
});
ipcMain.handle('set-settings', (event, novo) => {
  if (!mainWindow || event.sender !== mainWindow.webContents || !novo || typeof novo !== 'object') return null;
  for (const k of Object.keys(SETTINGS_PADRAO)) if (typeof novo[k] === 'boolean') settings[k] = novo[k];
  if (TEMAS_OK.includes(novo.tema)) settings.tema = novo.tema;
  saveSettings();
  if (settings.trayOnClose) ensureTray(); else removeTray();
  applyAutoStart();
  return { ...settings, packaged: app.isPackaged };
});

// Apaga cookies/storage de uma conta (equivale a "sair e esquecer login")
ipcMain.handle('clear-account', async (event, id) => {
  // Só aceita chamadas vindas da interface do próprio app
  if (!mainWindow || event.sender !== mainWindow.webContents) return false;
  // Só aceita ids válidos (0 a 3)
  if (!Number.isInteger(id) || !ACCOUNT_IDS.includes(id)) return false;

  const ses = session.fromPartition(partitionName(id));
  await ses.clearStorageData();
  await ses.clearCache();
  return true;
});

// Uso de memória do app (aba "Status"): só lê as métricas dos processos do próprio app e a RAM do
// sistema. Nada é gravado nem enviado. Valores em bytes.
ipcMain.handle('get-memory', (event) => {
  if (!mainWindow || event.sender !== mainWindow.webContents) return null;
  const porPid = new Map();
  for (const m of app.getAppMetrics()) porPid.set(m.pid, (m.memory && m.memory.workingSetSize ? m.memory.workingSetSize : 0) * 1024);
  const soma = (pids) => [...new Set(pids)].reduce((t, pid) => t + (porPid.get(pid) || 0), 0);
  const todos = webContents.getAllWebContents();
  const contas = ACCOUNT_IDS.map((id) => {
    const ses = session.fromPartition(partitionName(id));
    const pids = todos.filter((w) => !w.isDestroyed() && w.getType() === 'webview' && w.session === ses).map((w) => w.getOSProcessId());
    return { id, aberta: pids.length > 0, bytes: soma(pids) };
  });
  const interfaceBytes = soma([mainWindow.webContents.getOSProcessId()]);
  const total = [...porPid.values()].reduce((t, b) => t + b, 0);
  const usadoContas = contas.reduce((t, c) => t + c.bytes, 0);
  return {
    total, contas, interface: interfaceBytes,
    outros: Math.max(0, total - usadoContas - interfaceBytes),
    processos: porPid.size,
    sistema: { total: os.totalmem(), livre: os.freemem() }
  };
});

// Aviso local de queda de buff (notificação do Windows). Só aceita texto curto vindo da interface.
ipcMain.handle('buff-aviso', (event, titulo, texto) => {
  if (!mainWindow || event.sender !== mainWindow.webContents) return false;
  if (typeof titulo !== 'string' || typeof texto !== 'string') return false;
  try {
    if (Notification.isSupported()) new Notification({ title: titulo.slice(0, 80), body: texto.slice(0, 240), icon: path.join(__dirname, 'build', 'icon.ico') }).show();
    if (!mainWindow.isFocused()) mainWindow.flashFrame(true);
  } catch (_) {}
  return true;
});

app.whenReady().then(() => {
  // Privacidade: a interface do app (janela principal, abertura e calculadora) nunca acessa a
  // internet. Só as contas do jogo (webviews, partições persist:conta0..3) saem para a rede.
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (_d, cb) => cb({ cancel: true }));
  // Nega permissões sensíveis em todas as contas
  ACCOUNT_IDS.forEach((id) => {
    const ses = session.fromPartition(partitionName(id));
    ses.setPermissionRequestHandler((_wc, permission, callback) => {
      callback(ALLOWED_PERMISSIONS.includes(permission));
    });
    ses.setPermissionCheckHandler((_wc, permission) =>
      ALLOWED_PERMISSIONS.includes(permission)
    );
  });

  // Impede o sistema de suspender o app (jogo idle precisa continuar rodando)
  blockerId = powerSaveBlocker.start('prevent-app-suspension');
  if (settings.trayOnClose) ensureTray();
  if (!(LAUNCHED_HIDDEN && settings.trayOnClose)) showSplash();
  createWindow();
});

app.on('window-all-closed', () => {
  if (blockerId !== null) powerSaveBlocker.stop(blockerId);
  app.quit();
});
