const { app, BrowserWindow, ipcMain, session, shell, powerSaveBlocker, Tray, Menu, Notification, webContents, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { createLiveStatusService } = require('./live-status');
const { createVersaoService } = require('./versao');
const { createMemoriaReal } = require('./memoria-real');

// Dados locais (logins, preferências) numa pasta fixa, independente do nome do app:
// o executável e o "npm start" usam os mesmos dados e renomear o app não apaga nada.
app.setPath('userData', path.join(app.getPath('appData'), 'pokeidle-multi'));

// Uma instância só. Abrir o app de novo traz a janela que já existe para a frente, e esta segunda cópia sai NA HORA,
// antes de criar janela, abertura ou ícone na bandeja (senão sobravam ícones duplicados/fantasmas na bandeja).
// "--sair" só pede para a cópia aberta fechar direito (tirando o ícone da bandeja); sem cópia aberta, não abre nada.
if (!app.requestSingleInstanceLock() || process.argv.includes('--sair')) app.exit(0);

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

// Aba Lives (Twitch e Kick): todos os blocos e janelas de login usam a mesma sessão, então o login
// de cada site vale para tudo. É separada das contas do jogo.
// Até 4 contas de lives, cada uma com a própria sessão (login separado da Twitch e da Kick).
// A primeira mantém o nome antigo, então quem já tinha entrado não perde o login.
const LIVES_PARTITIONS = ['persist:lives', 'persist:lives-b', 'persist:lives-c', 'persist:lives-d'];
const LIVE_HOSTS = ['twitch.tv', 'kick.com', 'google.com'];   // google.com: "Entrar com o Google"

function isLiveUrl(rawUrl) {
  try {
    const { protocol, hostname } = new URL(rawUrl);
    if (protocol !== 'https:') return false;
    if (ALLOWED_EXACT_HOSTS.includes(hostname)) return true;
    return LIVE_HOSTS.some((h) => hostname === h || hostname.endsWith('.' + h));
  } catch (_) {
    return false;
  }
}

// Caminhos da Twitch/Kick que não são canais
const RESERVED_PATHS = new Set([
  'directory', 'videos', 'settings', 'login', 'signup', 'p', 'downloads', 'jobs', 'subscriptions',
  'inventory', 'wallet', 'drops', 'search', 'friends', 'messages', 'payments', 'prime', 'turbo',
  'store', 'popout', 'embed', 'moderator', 'categories', 'browse', 'following', 'dashboard',
  'terms-of-service', 'privacy-policy', 'community-guidelines', 'about', 'help', 'privacy', 'terms',
]);

/** Se a URL for de um canal da Kick/Twitch, devolve o link limpo (ex.: https://twitch.tv/rodil). */
function channelURL(raw) {
  let u;
  try { u = new URL(raw); } catch (_) { return null; }
  const host = u.hostname.toLowerCase();
  const twitch = host === 'twitch.tv' || host.endsWith('.twitch.tv');
  const kick = host === 'kick.com' || host.endsWith('.kick.com');
  if (u.protocol !== 'https:' || !(twitch || kick) || /^(player|dashboard|id)\./.test(host)) return null;
  const parts = u.pathname.split('/').filter(Boolean);
  if (parts.length !== 1) return null;
  const name = parts[0].toLowerCase();
  if (!/^[a-z0-9_-]{2,40}$/.test(name) || RESERVED_PATHS.has(name)) return null;
  return `https://${twitch ? 'twitch.tv' : 'kick.com'}/${name}`;
}

function addLive(link) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('add-live', link);
}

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

// O Google recusa login em apps embutidos ("Esse navegador ou app pode não ser seguro"). Um Chrome de verdade envia a
// marca "Google Chrome" nos client hints (cabeçalho Sec-CH-UA e navigator.userAgentData); o navegador embutido do
// Electron só traz "Chromium". Acrescenta a marca nos dois lugares (o segundo é o ua-preload.js).
const CHROME_FULL = process.versions.chrome;
const CHROME_MAJOR = CHROME_FULL.split('.')[0];
const BRANDS_HEADER = `"Chromium";v="${CHROME_MAJOR}", "Google Chrome";v="${CHROME_MAJOR}", "Not?A_Brand";v="99"`;
const BRANDS_FULL_HEADER = `"Chromium";v="${CHROME_FULL}", "Google Chrome";v="${CHROME_FULL}", "Not?A_Brand";v="99.0.0.0"`;
// Só nos endereços do login do Google. No jogo, na verificação da Cloudflare (o "Confirme que é humano" do login) e nas lives o navegador
// se apresenta como ele é: a Cloudflare compara a marca dos cabeçalhos com a da página e a do quadro dela, e marca diferente trava a
// verificação em "Verificando…".
const HOSTS_DO_GOOGLE = /(^|\.)(google\.com|youtube\.com|gstatic\.com|googleapis\.com|googleusercontent\.com)$/;
function applyChromeHints(ses) {
  ses.webRequest.onBeforeSendHeaders({ urls: ['https://*/*'] }, (details, callback) => {
    let host = '';
    try { host = new URL(details.url).hostname; } catch (_) { /* sem host */ }
    if (!HOSTS_DO_GOOGLE.test(host)) { callback({ requestHeaders: details.requestHeaders }); return; }
    const headers = details.requestHeaders;
    for (const name of Object.keys(headers)) {
      const low = name.toLowerCase();
      if (low === 'sec-ch-ua-full-version-list') headers[name] = BRANDS_FULL_HEADER;
      else if (low === 'sec-ch-ua' || low === 'sec-ch-ua-mobile' || low === 'sec-ch-ua-platform') delete headers[name];
    }
    // o Electron nem sempre manda estes cabeçalhos; um Chrome de verdade manda sempre
    headers['Sec-CH-UA'] = BRANDS_HEADER;
    headers['Sec-CH-UA-Mobile'] = '?0';
    headers['Sec-CH-UA-Platform'] = '"Windows"';
    callback({ requestHeaders: headers });
  });
  ses.registerPreloadScript({ type: 'frame', id: 'pim-ua', filePath: path.join(__dirname, 'ua-preload.js') });
}

// Lives rodando por muito tempo: vídeo e chat atrás de outra aba/janela não são pausados nem desacelerados
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-background-media-suspend');   // vídeo de live escondido não é suspenso (o tempo assistido continua contando)
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion,IntensiveWakeUpThrottling,BackgroundVideoTrackOptimization');
// memória nova do JavaScript menor (1 MB): cada página guarda bem menos lixo; custa coletas mais frequentes, mas curtas. Ideia do Hubzy.
app.commandLine.appendSwitch('js-flags', '--max-semi-space-size=1');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
// Outro programa do Windows lendo a janela ligava a acessibilidade do Chromium: cada conta passava a mandar MB/s de texto ao processo principal. Custo: leitor de tela não lê o app.
app.commandLine.appendSwitch('disable-renderer-accessibility');
// As páginas do mesmo site numa sessão dividem um processo: as lives de uma conta não carregam o site inteiro uma vez por live.
// Cada conta (do jogo e das lives) é uma sessão, e sessões nunca dividem processo: uma conta do jogo não fica junto de outra nem das lives.
app.commandLine.appendSwitch('process-per-site');

let blockerId = null;
let mainWindow = null;
let mainContentsId = null;

// ---------------------------------------------------------------------------
// Configurações do app (bandeja e início com o Windows). Ficam em settings.json, na pasta
// de dados do usuário; nada disso sai do computador.
// ---------------------------------------------------------------------------
const SETTINGS_FILE = path.join(app.getPath('userData'), 'settings.json');
const SETTINGS_PADRAO = { trayOnClose: false, autoStart: false, startHidden: false, menosAnimacoes: true, limpezaHoras: 6, navegador: 'edge', quadrosMapa: 15, spritesMs: 660, avisarVersao: true, recargaMin: 0 };
// quantas vezes por segundo o mapa da caça é desenhado (60 = sem limite) e de quanto em quanto tempo os sprites trocam de quadro
// (220 = o do jogo). A caça roda no servidor: só a pintura fica mais lenta. Ideia e valores de fábrica do PokeIdle Deck (MIT).
const QUADROS_OK = [60, 30, 20, 15, 10];
const SPRITES_OK = [220, 440, 660, 1000, 1500];
const NAVEGADORES = ['edge', 'chrome', 'padrao'];   // onde abrem os links de fora do app (canal da live, Guia)
const LIMPEZA_OK = [0, 3, 6, 12];   // horas entre as limpezas automáticas do cache (0 = não limpar sozinho)
const RECARGA_OK = [0, 30, 60, 120, 240, 480, 720, 1440];   // minutos entre as recargas das contas fora da tela (0 = nunca)
let settings = { ...SETTINGS_PADRAO };
try {
  const lido = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
  for (const k of Object.keys(SETTINGS_PADRAO)) if (typeof lido[k] === 'boolean') settings[k] = lido[k];
  if (NAVEGADORES.includes(lido.navegador)) settings.navegador = lido.navegador;
  if (QUADROS_OK.includes(lido.quadrosMapa)) settings.quadrosMapa = lido.quadrosMapa;
  if (SPRITES_OK.includes(lido.spritesMs)) settings.spritesMs = lido.spritesMs;
  if (RECARGA_OK.includes(lido.recargaMin)) settings.recargaMin = lido.recargaMin;
  if (LIMPEZA_OK.includes(lido.limpezaHoras)) settings.limpezaHoras = lido.limpezaHoras;
  else if (lido.autoClean === false) settings.limpezaHoras = 0;   // versão anterior: "limpar automaticamente" desligado
} catch (_) {}
function saveSettings() {
  try { fs.mkdirSync(path.dirname(SETTINGS_FILE), { recursive: true }); fs.writeFileSync(SETTINGS_FILE + '.tmp', JSON.stringify(settings, null, 2)); fs.renameSync(SETTINGS_FILE + '.tmp', SETTINGS_FILE); } catch (_) {}   // grava ao lado e troca: queda de luz no meio não corta o arquivo
}

// Abrir pelo Windows com a janela escondida (só na bandeja)
const LAUNCHED_HIDDEN = process.argv.includes('--hidden');
let quitting = false;
let tray = null;

// (antes de a janela estar pronta, não mostra: abriria uma janela vazia por baixo da abertura)
function showMainWindow() {
  if (!mainWindow || !mainReady || !splashDone) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}
function ensureTray() {
  if (tray) return;
  tray = new Tray(path.join(__dirname, 'build', 'icon.ico'));
  tray.setToolTip('Pokemulti (as contas continuam jogando)');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Abrir o Pokemulti', click: showMainWindow },
    { type: 'separator' },
    { label: 'Sair do Pokemulti (as contas param de jogar)', click: () => { quitting = true; app.quit(); } }
  ]));
  tray.on('click', showMainWindow);
  tray.on('balloon-click', showMainWindow);   // clicar no aviso "continua aberto" também abre
}
function removeTray() { if (tray) { tray.destroy(); tray = null; } }

// Na primeira vez em cada execução que a janela vai para a bandeja, avisa que o app continua aberto
// (sem isso parece que ele fechou, e as contas seguem jogando sem a pessoa saber)
let avisouBandeja = false;
function avisarBandeja() {
  if (avisouBandeja || !tray) return;
  avisouBandeja = true;
  tray.displayBalloon({
    title: 'O Pokemulti continua aberto',
    content: 'As contas seguem jogando. Para sair de verdade: botão direito neste ícone, Sair.',
    iconType: 'info',
    noSound: true,
    respectQuietTime: true
  });
}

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

// (a trava da instância única fica no topo do arquivo)
app.on('second-instance', (_e, argv) => {
  if (argv.includes('--sair')) { quitting = true; app.quit(); } else showMainWindow();
});
// Ao sair, o ícone da bandeja é removido junto (o Windows deixa o ícone "fantasma" quando o app fecha sem destruí-lo)
app.on('before-quit', () => { quitting = true; });
app.on('will-quit', removeTray);

// ---------------------------------------------------------------------------
// Tela de abertura (Pokemulti): aparece enquanto a janela principal carrega.
// A principal só é mostrada quando está pronta E a abertura rodou por um tempo mínimo.
// ---------------------------------------------------------------------------
const SPLASH_MIN_MS = 2800;
// a abertura fica por cima de tudo e fora da barra de tarefas: se a janela principal travar antes de ficar pronta,
// depois deste tempo ela aparece assim mesmo (dá para fechar o app) em vez de a abertura ficar presa na tela
const SPLASH_MAX_MS = 20000;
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
    width: 732,
    height: 432,
    frame: false,
    transparent: true,
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    show: false,
    title: 'Pokemulti',
    icon: path.join(__dirname, 'build', 'icon.ico'),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  splash.webContents.on('will-navigate', (e) => e.preventDefault());
  splash.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  splash.once('ready-to-show', () => splash && splash.show());
  splash.on('closed', () => { splash = null; });
  splash.loadFile('splash.html');
  setTimeout(() => { splashDone = true; maybeShowMain(); }, SPLASH_MIN_MS);
  setTimeout(() => {
    if (mainReady) return;
    if (!mainWindow) { if (splash) splash.close(); return; }
    mainReady = true;
    maybeShowMain();
  }, SPLASH_MAX_MS);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1600,
    height: 950,
    // menor que isso, a barra lateral corta o Ajustes e as telas não cabem mais
    minWidth: 520,
    minHeight: 500,
    backgroundColor: '#0e0f11',
    autoHideMenuBar: true,
    // sem a barra de título do Windows: minimizar, maximizar e fechar ficam sobre a faixa das contas (mesma cor e altura, --faixa-h)
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#0e0f11', symbolColor: '#a1a1a8', height: 56 },
    show: false,
    title: 'Pokemulti',
    icon: path.join(__dirname, 'build', 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      webviewTag: true,
      disableHtmlFullscreenWindowResize: true,   // o pedido de um webview também passa por aqui
      backgroundThrottling: false,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  mainContentsId = mainWindow.webContents.id;

  // Antes de criar cada webview: força opções seguras e valida origem/partição
  mainWindow.webContents.on('will-attach-webview', (event, webPreferences, params) => {
    // Só os preloads do próprio app (o do jogo injeta a extensão /hunt; o das lives mexe no player/chat);
    // qualquer outro é descartado
    delete webPreferences.preloadURL;
    const lives = LIVES_PARTITIONS.includes(params.partition);
    webPreferences.preload = path.join(__dirname, lives ? 'lives-preload.js' : 'webview-preload.js');
    webPreferences.nodeIntegration = false;
    webPreferences.nodeIntegrationInSubFrames = false;
    webPreferences.contextIsolation = true;
    webPreferences.webSecurity = true;
    webPreferences.allowRunningInsecureContent = false;
    webPreferences.sandbox = true;
    // a tela cheia de um vídeo ou do jogo fica dentro do bloco dele, sem levar a janela junto
    webPreferences.disableHtmlFullscreenWindowResize = true;

    const partitionOk = lives || ACCOUNT_IDS.some((id) => params.partition === partitionName(id));
    if (!(lives ? isLiveUrl(params.src) : isAllowedUrl(params.src)) || !partitionOk) {
      event.preventDefault();
    }
  });

  // Tela cheia (F11): um botão na barra lateral e o Esc (na interface ou dentro de uma conta) saem dela
  const telaCheia = (sim) => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('tela-cheia', sim); };
  mainWindow.on('enter-full-screen', () => telaCheia(true));
  mainWindow.on('leave-full-screen', () => telaCheia(false));
  const escSai = (_e, tecla) => {
    if (tecla.type === 'keyDown' && tecla.key === 'Escape' && mainWindow && mainWindow.isFullScreen()) mainWindow.setFullScreen(false);
  };
  mainWindow.webContents.on('before-input-event', escSai);
  mainWindow.webContents.on('did-attach-webview', (_e, wc) => wc.on('before-input-event', escSai));

  // Minimizada ou na bandeja: com o freio de segundo plano desligado, a página se diz sempre visível, então quem avisa é a janela
  const avisarVisivel = () => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('janela-visivel', mainWindow.isVisible() && !mainWindow.isMinimized()); };
  for (const ev of ['show', 'hide', 'minimize', 'restore']) mainWindow.on(ev, avisarVisivel);
  mainWindow.webContents.on('did-finish-load', avisarVisivel);

  // A janela principal (a interface do app) nunca navega para outro lugar
  mainWindow.webContents.on('will-navigate', (event) => event.preventDefault());

  // com a opcao ligada, fechar a janela so esconde o app (as contas continuam jogando)
  mainWindow.on('close', (e) => {
    if (!quitting && settings.trayOnClose) { e.preventDefault(); ensureTray(); mainWindow.hide(); avisarBandeja(); }
  });
  // desligar/sair da sessão do Windows não passa por before-quit: sem isto o "fechar para a bandeja" bloquearia o desligamento
  mainWindow.on('session-end', () => { quitting = true; });
  // (se a abertura já mostrou a janela por tempo esgotado, não mostra de novo: ela pode ter ido para a bandeja)
  mainWindow.once('ready-to-show', () => { if (mainReady) return; mainReady = true; maybeShowMain(); });
  mainWindow.on('closed', () => { mainWindow = null; });

  mainWindow.loadFile('index.html');
}

ipcMain.on('sair-tela-cheia', (e) => { if (fromMain(e) && mainWindow) mainWindow.setFullScreen(false); });

// Menos animações: a página vê o "reduzir movimento" do sistema ligado, e o próprio site desliga as animações que rodam sem parar (o jogo tem
// centenas). Vale para o jogo (opção em Ajustes) e sempre para as lives, onde ninguém fica olhando. Não muda nada na conta. Ideia do PokeIdle Deck.
function aplicarMovimento(contents) {
  if (contents.isDestroyed() || contents.getType() !== 'webview') return;
  const lives = LIVES_PARTITIONS.some((part) => contents.session === session.fromPartition(part));
  const reduzir = lives || settings.menosAnimacoes;
  try {
    if (!contents.debugger.isAttached()) { contents.debugger.attach('1.3'); contents.__movimento = undefined; }
    if (contents.__movimento === reduzir) return;
    contents.__movimento = reduzir;
    contents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: reduzir ? [{ name: 'prefers-reduced-motion', value: 'reduce' }] : [] }).catch(() => {});
  } catch (_) { /* página fechando: a próxima carga aplica de novo */ }
}

// Regras para todo conteúdo web criado pelo app
app.on('web-contents-created', (_e, contents) => {
  const isWebview = contents.getType() === 'webview';
  if (isWebview) {
    contents.on('did-start-loading', () => aplicarMovimento(contents));
    // com o depurador ligado, recarregar uma página que morreu derruba o app inteiro: ele sai junto, e a próxima carga liga de novo
    contents.on('render-process-gone', () => { try { contents.debugger.detach(); } catch (_) { /* já desligado */ } });
  }
  const inLives = () => LIVES_PARTITIONS.some((part) => contents.session === session.fromPartition(part));

  // Novas janelas (popups):
  //  - link de canal da Kick/Twitch clicado no jogo vira bloco na aba Lives (a página do jogo não sai do lugar)
  //  - domínios permitidos (ex.: login do Google) abrem numa janelinha dentro do
  //    app, que compartilha a sessão/partição da conta que a abriu; nas lives, qualquer https
  //    (os logins da Twitch/Kick passam por outros provedores)
  //  - qualquer outro link vai para o navegador padrão (somente https)
  const naJanelaVoto = () => conteudoVoto.has(contents.id);
  contents.setWindowOpenHandler(({ url }) => {
    if (isWebview && !inLives()) {
      const link = channelURL(url);
      if (link) { addLive(link); return { action: 'deny' }; }
      // "Votar no IdleHub.io" do painel do jogo: abre na janela de voto desta conta
      if (linkIdlehub(url)) {
        const id = ACCOUNT_IDS.find((n) => contents.session === session.fromPartition(partitionName(n)));
        if (id !== undefined) { abrirVoto(id, url); return { action: 'deny' }; }
      }
    }
    if (inLives() || naJanelaVoto() ? /^https:\/\//.test(url) : isAllowedUrl(url)) {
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
      const lives = inLives();
      // janelas de login das lives e a janela de voto (com os pop-ups dela) seguem o fluxo do provedor (Google, Twitch, Kick, Discord...), só por https
      if ((lives || naJanelaVoto()) && type === 'window') { if (!/^https:\/\//.test(url)) event.preventDefault(); return; }
      if (lives ? isLiveUrl(url) : isAllowedUrl(url)) return;
      event.preventDefault();
      const link = !lives && isWebview ? channelURL(url) : null;
      if (link) addLive(link); else openExternalSafe(url);
    };
    contents.on('will-navigate', guard);
    contents.on('will-redirect', guard);
  }

  // No boss, na Arena Mística e no Safari o jogo pede confirmação antes de sair da página (Wiki: "o navegador pergunta antes de
  // fechar ou recarregar a aba"). Sem resposta, o Electron cancelaria calado o Recarregar, a Tela inicial, o Sair e a troca do
  // Modo Economia; aqui a pergunta aparece como num navegador. Saindo do app, não pergunta (o jogo guarda a luta para a volta).
  if (isWebview && !inLives()) {
    contents.on('will-prevent-unload', (event) => {
      if (quitting) { event.preventDefault(); return; }
      const id = ACCOUNT_IDS.find((n) => contents.session === session.fromPartition(partitionName(n)));
      const opcoes = {
        type: 'question',
        buttons: ['Sair da página mesmo assim', 'Ficar na luta'],
        defaultId: 1,
        cancelId: 1,
        noLink: true,
        title: 'Pokemulti',
        message: `${id === undefined ? 'A conta' : `A Conta ${id + 1}`} está numa luta (boss, Arena Mística ou Safari)`,
        detail: 'A Arena Mística guarda a luta por até 10 minutos, e o Safari só até o tempo acabar (o relógio não para). Recarregar ou sair da página agora?',
      };
      const escolha = mainWindow && mainWindow.isVisible() ? dialog.showMessageBoxSync(mainWindow, opcoes) : dialog.showMessageBoxSync(opcoes);
      if (escolha === 0) event.preventDefault();
    });
  }
});

// Extensão "/hunt for PokeIdle" (pasta hunt/): lida uma vez e entregue ao preload
// dos quadrantes, que a injeta na página do jogo. Só responde a pokeidle.io.
// A ordem é a do manifest da extensão (1.0.31), com os acréscimos do app no meio:
// boot.js → módulos do jogo (jogo-vivo.js importa do jogo; o jogo-bundle.js embutido só roda se isso falhar) → o resto.
const HUNT_ORDER = ['hook.js', 'game.js', 'ritmo.js', 'engine.js', 'medidas.js', 'geo.js'];
let huntSources = null;
function loadHuntSources() {
  if (huntSources) return huntSources;
  const dir = path.join(__dirname, 'hunt');
  const read = (...p) => fs.readFileSync(path.join(dir, ...p), 'utf8');
  try {
    // src/ = extensão original; float.js (janela solta) entra antes do ui.js. O pacote embutido vira uma função
    // guardada, chamada pelo jogo-vivo.js só quando os módulos ao vivo não vêm.
    // sem o pacote embutido (ele pode ficar fora do repositório) a /hunt segue com os módulos ao vivo; só perde a reserva
    let embutido = '';
    try { embutido = `(globalThis.__pokeidleHunt ??= {}).__jogoEmbutido = function () {\n${read('src', 'jogo-bundle.js')}\n};`; } catch (_) { /* sem reserva */ }
    const js = [read('src', 'boot.js'), embutido, read('jogo-vivo.js'), ...HUNT_ORDER.map((f) => read('src', f)),
      read('float.js'), read('src', 'ui.js'), read('src', 'presente-arte.js'), read('src', 'presente.js'), read('src', 'prey.js')].join('\n;\n');
    // ui.css é o original; theme.css (visual do app + janela solta) vem depois e sobrepõe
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
  event.returnValue = host === 'pokeidle.io' ? { ...loadHuntSources(), ritmo: { fps: settings.quadrosMapa, spriteMs: settings.spritesMs, menosAnim: settings.menosAnimacoes } } : { js: '', css: '' };
});

// Shiny WishList da /hunt (botão no painel "Onde caçar?"): na extensão, quem busca a lista é o wishlist-ponte.js, fora da
// regra de conexões da página do jogo. Aqui o pedido vem pelo preload da conta e a busca sai daqui: só os dois endereços
// fixos da extensão, sem cookie e sem nada da conta, e só quando alguém abre a lista. Guarda 5 min (as 4 contas usam a mesma).
const WISHLIST_URLS = ['https://pokeidleguide.io/api/wishlist', 'https://pokeidle-gg.pages.dev/api/wishlist'];
let wishlistCache = null;
ipcMain.handle('hunt-wishlist', async (event) => {
  let host = '';
  try { host = new URL(event.senderFrame.url).hostname; } catch (_) {}
  if (host !== 'pokeidle.io') return { erro: 'origem recusada' };
  return buscarWishlist(false);
});
// a mesma lista para a aba Guia > Shiny WishList do app (o botão Atualizar dela ignora a cópia de 5 min)
ipcMain.handle('app-wishlist', async (event, forcar) => (fromMain(event) ? buscarWishlist(forcar === true) : { erro: 'origem recusada' }));
async function buscarWishlist(forcar) {
  if (!forcar && wishlistCache && Date.now() - wishlistCache.em < 5 * 60 * 1000) return { dados: wishlistCache.dados, em: wishlistCache.em };
  let erro = 'sem resposta';
  for (const url of WISHLIST_URLS) {
    try {
      const r = await fetch(url, { credentials: 'omit', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const texto = await r.text();
      if (texto.length > 2 * 1024 * 1024) throw new Error('resposta grande demais');
      const dados = JSON.parse(texto);
      if (!dados || typeof dados !== 'object') throw new Error('formato inesperado');
      wishlistCache = { em: Date.now(), dados };
      return { dados, em: wishlistCache.em };
    } catch (e) { erro = String((e && e.message) || e); }
  }
  return { erro };
}

// Mercado > Preços: o dólar do dia para mostrar as Gemas em reais. Série pública 1 do Banco Central (dólar comercial, venda), sem cookie e
// sem nenhum dado das contas; só quando a aba abre com "Mostrar em reais" ligado, no máximo uma vez a cada 12 h (quem guarda é a tela).
const DOLAR_URL = 'https://api.bcb.gov.br/dados/serie/bcdata.sgs.1/dados/ultimos/1?formato=json';
ipcMain.handle('dolar-hoje', async (event) => {
  if (!fromMain(event)) return { erro: 'origem recusada' };
  try {
    const r = await fetch(DOLAR_URL, { credentials: 'omit', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const texto = await r.text();
    if (texto.length > 10000) throw new Error('resposta grande demais');
    const linha = JSON.parse(texto)[0];
    const valor = Number(linha && linha.valor);
    if (!(valor > 0.5 && valor < 100)) throw new Error('formato inesperado');
    return { valor, data: String(linha.data || '').slice(0, 10) };
  } catch (e) { return { erro: String((e && e.message) || e) }; }
});

// Medidas coletivas da /hunt (desde a 1.0.28 da extensão): o papel do medidas-ponte.js. Lê as medianas e envia o registro anônimo de
// uma sessão (hunt, mapa, onda, abates/h e condições; sem nick nem conta) ao servidor fixo da extensão, sem cookie. Mesmos campos e limite.
const MEDIDAS_BASE = 'https://api.hunt-medidas.workers.dev';
const MEDIDAS_CAMPOS = ['v', 'jogo', 'ext', 'slug', 'mapa', 'onda', 'extras', 'kph', 'minutos', 'umGolpe', 'bike', 'aoe'];
const MEDIDAS_EXT = '1.0.31'; // a versão da extensão em hunt/src (o servidor usa para separar as medidas por versão)
ipcMain.handle('hunt-medidas', async (event, pedido) => {
  let host = '';
  try { host = new URL(event.senderFrame.url).hostname; } catch (_) {}
  if (host !== 'pokeidle.io') return { erro: 'origem recusada' };
  const registro = pedido && pedido.enviar;
  try {
    if (!registro) {
      const r = await fetch(`${MEDIDAS_BASE}/v1/medianas`, { credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(10000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const texto = await r.text();
      if (texto.length > 2 * 1024 * 1024) throw new Error('resposta grande demais');
      return { dados: JSON.parse(texto), coleta: true };
    }
    if (typeof registro !== 'object') return { ok: false, motivo: 'indisponivel' };
    const completo = { ...registro, ext: MEDIDAS_EXT };
    const corpo = JSON.stringify(Object.fromEntries(MEDIDAS_CAMPOS.filter((k) => k in completo).map((k) => [k, completo[k]])));
    if (corpo.length > 1500) return { ok: false, motivo: 'grande' };
    const r = await fetch(`${MEDIDAS_BASE}/v1/sessao`, { method: 'POST', credentials: 'omit', redirect: 'error', headers: { 'content-type': 'text/plain' }, body: corpo, signal: AbortSignal.timeout(10000) });
    return { ok: r.ok, status: r.status };
  } catch (e) {
    return registro ? { ok: false, motivo: String((e && e.message) || e) } : { erro: String((e && e.message) || e), coleta: true };
  }
});

// Tela PvP: o meta da semana do tracker público do próprio jogo (pokeidle.io/tracker), as 400 espécies mais usadas de uma temporada e faixa de
// rank (as 200 primeiras em `linhas`, as outras em `mais`, para o Em alta e as Promessas). Só leitura, sem cookie e sem nada da conta, e só quando a tela PvP pede. Cada consulta fica guardada 12 h em pvp-meta.json, para não
// pesar no servidor do jogo: são quatro páginas de 100 (uns 140 KB) por temporada e faixa.
const PVP_META_API = 'https://pokeidle.io/tracker/api/meta';
const PVP_FAIXAS = ['todas', 'bronze', 'prata', 'ouro', 'platina', 'diamante', 'mestre'];
const PVP_META_VALIDADE = 12 * 60 * 60 * 1000;
const PVP_AMOSTRA_MIN = 5e6;   // a temporada que acabou de começar tem poucas partidas: até lá, vale a anterior
let pvpMetaCache = null;
const pvpMetaArquivo = () => path.join(app.getPath('userData'), 'pvp-meta.json');
function pvpMetaGuardado() {
  if (pvpMetaCache) return pvpMetaCache;
  try { pvpMetaCache = JSON.parse(fs.readFileSync(pvpMetaArquivo(), 'utf8')); } catch (_) { pvpMetaCache = {}; }
  if (!pvpMetaCache || typeof pvpMetaCache !== 'object') pvpMetaCache = {};
  return pvpMetaCache;
}
async function pvpMetaPagina(temporada, faixa, pagina, limite) {
  const q = new URLSearchParams({ ordem: 'uso', limite: String(limite), pagina: String(pagina) });
  if (temporada) q.set('temporada', temporada);
  if (faixa !== 'todas') q.set('faixa', faixa);
  const r = await fetch(`${PVP_META_API}?${q}`, { credentials: 'omit', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const texto = await r.text();
  if (texto.length > 2 * 1024 * 1024) throw new Error('resposta grande demais');
  const j = JSON.parse(texto);
  if (!j || !Array.isArray(j.linhas)) throw new Error('formato inesperado');
  return j;
}
async function buscarMetaPvp(temporada, faixa, forcar) {
  const tp = /^\d{4}-\d{2}-\d{2}$/.test(temporada) ? temporada : '';
  const fx = PVP_FAIXAS.includes(faixa) ? faixa : 'todas';
  const guardado = pvpMetaGuardado();
  const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  try {
    let alvo = tp;
    let temporadas = null;
    if (!alvo) {
      // sem temporada pedida: a mais recente que já tem partidas suficientes
      const lista = (await pvpMetaPagina('', fx, 0, 1)).temporadas;
      temporadas = Array.isArray(lista) ? lista : [];
      alvo = String((temporadas.find((t) => n(t && t.amostra) >= PVP_AMOSTRA_MIN) || temporadas[0] || {}).temporada || '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(alvo)) throw new Error('sem temporada');
    }
    const chave = `${alvo}|${fx}`;
    const g = guardado[chave];
    if (!forcar && g && Array.isArray(g.mais) && Date.now() - g.em < PVP_META_VALIDADE) return g;
    const pags = [];
    for (let p = 0; p < 4; p++) { const x = await pvpMetaPagina(alvo, fx, p, 100); pags.push(x); if (x.linhas.length < 100) break; }
    const a = pags[0];
    const todas = pags.flatMap((x) => x.linhas).slice(0, 400).map((l) => [
      n(l.id), String(l.nome || '').slice(0, 60), (Array.isArray(l.tipos) ? l.tipos : []).slice(0, 2).map((t) => String(t).toLowerCase().slice(0, 12)),
      n(l.partidas), n(l.winrate), n(l.danoPorEntrada), n(l.recebidoPorEntrada), n(l.sobrevivencia), n(l.abatesPorEntrada),
    ]).filter((l) => l[0] > 0);
    const dados = {
      em: Date.now(), temporada: alvo, faixa: fx, amostra: n(a.amostra), total: n(a.total), linhas: todas.slice(0, 200), mais: todas.slice(200),
      temporadas: (temporadas || a.temporadas || []).slice(0, 20).map((t) => ({ temporada: String((t && t.temporada) || ''), amostra: n(t && t.amostra) })).filter((t) => /^\d{4}-\d{2}-\d{2}$/.test(t.temporada)),
    };
    guardado[chave] = dados;
    // fica só o que foi usado por último (até 20 consultas: 7 faixas, com a semana anterior)
    for (const k of Object.keys(guardado).sort((x, y) => guardado[y].em - guardado[x].em).slice(20)) delete guardado[k];
    try { fs.writeFileSync(pvpMetaArquivo(), JSON.stringify(guardado)); } catch (_) { /* fica só na memória */ }
    return dados;
  } catch (e) {
    // sem rede: a última cópia guardada desta temporada e faixa, avisando que é antiga
    const velho = Object.values(guardado).filter((d) => d && d.faixa === fx && (!tp || d.temporada === tp)).sort((x, y) => y.em - x.em)[0];
    return velho ? { ...velho, antigo: true, erro: String((e && e.message) || e) } : { erro: String((e && e.message) || e) };
  }
}
ipcMain.handle('pvp-meta', (event, temporada, faixa, forcar) => (fromMain(event) ? buscarMetaPvp(String(temporada || ''), String(faixa || ''), forcar === true) : { erro: 'origem recusada' }));

// Buscar jogador (tela PvP): o ranking da temporada até o 2.000º, a busca por nick e as últimas lutas de um treinador, no tracker do jogo. Mesmas regras do
// meta: só leitura, sem cookie, só quando a tela pede. Cada resposta fica na memória (5 min; ranking e lutas, 3 h) e só os campos usados passam para a tela.
const PVP_TRACKER_API = 'https://pokeidle.io/tracker/api/';
const pvpTrackerCache = new Map();
async function buscarTrackerPvp(tipo, valor) {
  const q = valor.trim().slice(0, 30);
  // partida: "nick|data", como o tracker mandou na lista de lutas do jogador
  const luta = tipo === 'partida' ? valor.match(/^([^|]{1,30})\|([\w:.+-]{10,40})$/) : null;
  const pagina = Math.min(19, Math.max(0, Math.floor(Number(valor)) || 0));   // ranking: até o 2.000º, de 100 em 100
  const url = tipo === 'ranking' ? `ladder?pagina=${pagina}&limite=100`
    : tipo === 'busca' && q.length >= 2 ? `busca?q=${encodeURIComponent(q)}`
      : tipo === 'jogador' && q ? `jogador?nick=${encodeURIComponent(q)}`
        : tipo === 'partida' && luta ? `partida?nick=${encodeURIComponent(luta[1])}&em=${encodeURIComponent(luta[2])}` : '';
  if (!url) return { erro: 'pedido inválido' };
  const g = pvpTrackerCache.get(url);
  // o ranking e uma luta que já acabou valem mais tempo que a ficha do jogador
  if (g && Date.now() - g.em < (tipo === 'ranking' || tipo === 'partida' ? 3 * 3600 : 5 * 60) * 1000) return g.d;
  const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const s = (v, max = 30) => String(v ?? '').slice(0, max);
  const pks = (l) => (Array.isArray(l) ? l : []).slice(0, 5).map((p) => [n(p && p.id), s(p && p.nome, 60), n(p && p.nivel), p && p.shiny ? 1 : 0]).filter((p) => p[0] > 0);
  try {
    const r = await fetch(PVP_TRACKER_API + url, { credentials: 'omit', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15000) });
    if (r.status === 404) return { erro: 'sem jogador' };
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const texto = await r.text();
    if (texto.length > 2 * 1024 * 1024) throw new Error('resposta grande demais');
    const j = JSON.parse(texto) || {};
    const linhas = Array.isArray(j.linhas) ? j.linhas.slice(0, 100) : [];
    let d;
    if (tipo === 'ranking') d = { linhas: linhas.map((l) => ({ posicao: n(l.posicao), nick: s(l.nick), pontos: n(l.pontos), winrate: n(l.winrate), rotulo: s(l.rotulo, 20) })).filter((l) => l.nick) };
    else if (tipo === 'busca') d = { linhas: linhas.slice(0, 20).map((l) => ({ nick: s(l.nick), pontos: n(l.pontos) })).filter((l) => l.nick) };
    else if (tipo === 'partida') {
      // de cada um: a vida no tabuleiro e, se usou, o tipo do Z-Move (ou do TM do inicial)
      const golpes = Array.isArray(j.golpes) ? j.golpes : [], nomes = Array.isArray(j.tabelaGolpes) ? j.tabelaGolpes : [];
      const time = (lado, t) => (Array.isArray(t && t.pks) ? t.pks : []).slice(0, 5).map((p, i) => {
        const g = golpes.find((x) => Array.isArray(x) && x[1] === lado && x[2] === i && nomes[x[4]] && /^(Z-|TM )/.test(String(nomes[x[4]].nome)));
        const m = g && nomes[g[4]];
        return { id: n(p && p.id), nome: s(p && p.nome, 60), nivel: n(p && p.nivel), shiny: !!(p && p.shiny), hp: n(p && p.hp), z: m ? { tipo: s(m.tipo, 12).toLowerCase(), inicial: /^TM/.test(String(m.nome)) } : null };
      });
      // cada golpe: [ms, lado, quem, alvo, nome, tipo, dano, vida que sobrou, efetividade em %], para a linha do tempo das Últimas lutas
      d = { eu: time(0, j.eu), ele: time(1, j.ele), ms: n(j.duracaoMs), golpes: golpes.filter((g) => Array.isArray(g) && nomes[g[4]]).slice(0, 3000).map((g) => [n(g[0]), n(g[1]), n(g[2]), n(g[3]), s(nomes[g[4]].nome, 40), s(nomes[g[4]].tipo, 12).toLowerCase(), n(g[5]), n(g[6]), n(g[7])]) };
    } else {
      const rk = j.rank || {};
      d = {
        nick: s(j.jogador && j.jogador.nick) || q,
        rank: { posicao: n(rk.posicao), pontos: n(rk.pontos), winrate: n(rk.winrate), partidas: n(rk.partidas), rotulo: s(rk.rotulo, 20) },
        partidas: (Array.isArray(j.partidas) ? j.partidas : []).slice(0, 30).map((p) => ({
          em: s(p && p.em), venci: !!(p && p.venci), op: s(p && p.oponente && p.oponente.nick), opPontos: n(p && p.oponente && p.oponente.pontos),
          eu: pks(p && p.eu && p.eu.pks), ele: pks(p && p.ele && p.ele.pks),
        })).filter((p) => p.eu.length || p.ele.length),
      };
    }
    pvpTrackerCache.set(url, { em: Date.now(), d });
    if (pvpTrackerCache.size > 120) pvpTrackerCache.delete(pvpTrackerCache.keys().next().value);
    return d;
  } catch (e) { return { erro: String((e && e.message) || e) }; }
}
ipcMain.handle('pvp-tracker', (event, tipo, valor) => (fromMain(event) ? buscarTrackerPvp(String(tipo || ''), String(valor || '')) : { erro: 'origem recusada' }));

// Configurações (só a interface do próprio app pode ler/alterar)
ipcMain.handle('get-settings', (event) => {
  if (!fromMain(event)) return null;
  return { ...settings, packaged: app.isPackaged, ultimaLimpeza, temChrome: !!caminhoChrome() };
});
ipcMain.handle('set-settings', (event, novo) => {
  if (!fromMain(event) || !novo || typeof novo !== 'object') return null;
  for (const k of Object.keys(SETTINGS_PADRAO)) if (typeof novo[k] === 'boolean') settings[k] = novo[k];
  if (NAVEGADORES.includes(novo.navegador)) settings.navegador = novo.navegador;
  if (LIMPEZA_OK.includes(novo.limpezaHoras)) { settings.limpezaHoras = novo.limpezaHoras; agendarLimpeza(); }
  if (QUADROS_OK.includes(novo.quadrosMapa)) settings.quadrosMapa = novo.quadrosMapa;
  if (SPRITES_OK.includes(novo.spritesMs)) settings.spritesMs = novo.spritesMs;
  if (RECARGA_OK.includes(novo.recargaMin)) settings.recargaMin = novo.recargaMin;
  saveSettings();
  aplicarRitmo();
  if (settings.trayOnClose) ensureTray(); else removeTray();
  applyAutoStart();
  webContents.getAllWebContents().forEach(aplicarMovimento);
  return { ...settings, packaged: app.isPackaged, ultimaLimpeza, temChrome: !!caminhoChrome() };
});

// Quadros do mapa, sprites e animações sem fim: as contas abertas pegam o valor novo na hora (o limitador fica no webview-preload)
function aplicarRitmo() {
  const js = `window.__pimFps = ${settings.quadrosMapa}; window.__pimSpriteMs = ${settings.spritesMs}; window.__pimPararAnim && window.__pimPararAnim(${settings.menosAnimacoes}); 1`;
  const contas = ACCOUNT_IDS.map((id) => session.fromPartition(partitionName(id)));
  for (const w of webContents.getAllWebContents()) {
    if (w.isDestroyed() || w.getType() !== 'webview' || !contas.includes(w.session)) continue;
    w.executeJavaScript(js).catch(() => { /* conta carregando: a próxima carga já vem com o valor novo */ });
  }
}

// Apaga cookies/storage de uma conta (equivale a "sair e esquecer login")
ipcMain.handle('clear-account', async (event, id) => {
  // Só aceita chamadas vindas da interface do próprio app
  if (!fromMain(event)) return false;
  // Só aceita ids válidos (0 a 3)
  if (!Number.isInteger(id) || !ACCOUNT_IDS.includes(id)) return false;

  const ses = session.fromPartition(partitionName(id));
  await ses.clearStorageData();
  await ses.clearCache();
  return true;
});

// Uso de memória do app (aba "Status"): só lê as métricas dos processos do próprio app e a RAM do
// sistema. Nada é gravado nem enviado. Valores em bytes.
// Cada processo entra com a memória só dele; o que os processos dividem entra uma vez (ver memoria-real.js).
const memoriaReal = createMemoriaReal();
app.on('will-quit', () => memoriaReal.encerrar());
ipcMain.handle('get-memory', async (event, naTela) => {
  if (!fromMain(event)) return null;
  let porPid = new Map();
  const cpuPid = new Map();
  // CPU: % de um núcleo desde a leitura anterior; dividida pelos núcleos, fica como no Gerenciador de Tarefas
  const nucleos = Math.max(1, os.cpus().length);
  for (const m of app.getAppMetrics()) {
    porPid.set(m.pid, (m.memory && m.memory.workingSetSize ? m.memory.workingSetSize : 0) * 1024);
    cpuPid.set(m.pid, (m.cpu && m.cpu.percentCPUUsage ? m.cpu.percentCPUUsage : 0) / nucleos);
  }
  const real = await memoriaReal.ler(porPid, naTela === true);
  if (!mainWindow || mainWindow.isDestroyed()) return null;   // fechou enquanto media
  if (real) porPid = real.porPid;
  const dividida = real ? real.dividida : 0;
  const soma = (pids) => [...new Set(pids)].reduce((t, pid) => t + (porPid.get(pid) || 0), 0);
  const cpu = (pids) => [...new Set(pids)].reduce((t, pid) => t + (cpuPid.get(pid) || 0), 0);
  const todos = webContents.getAllWebContents();
  // a página e os quadros dela: um iframe de outro site (chat, player, verificação da tela de entrada) roda em processo próprio
  const pidsDaPagina = (w) => {
    try { return [w.getOSProcessId(), ...w.mainFrame.framesInSubtree.map((f) => f.osProcessId)]; } catch (_) { return [w.getOSProcessId()]; }
  };
  const paginasDaSessao = (part) => {
    const ses = session.fromPartition(part);
    return todos.filter((w) => !w.isDestroyed() && w.getType() === 'webview' && w.session === ses);
  };
  const pidsDaSessao = (part) => paginasDaSessao(part).flatMap(pidsDaPagina);
  const contas = ACCOUNT_IDS.map((id) => {
    const pids = pidsDaSessao(partitionName(id));
    return { id, aberta: pids.length > 0, bytes: soma(pids), cpu: cpu(pids) };
  });
  // lives: as páginas da Twitch/Kick de cada conta das lives
  const lives = LIVES_PARTITIONS.map((part, id) => {
    const pids = pidsDaSessao(part);
    return { id, aberta: pids.length > 0, paginas: paginasDaSessao(part).length, bytes: soma(pids), cpu: cpu(pids) };
  });
  const interfaceBytes = soma([mainWindow.webContents.getOSProcessId()]);
  const interfaceCpu = cpu([mainWindow.webContents.getOSProcessId()]);
  const cpuTotal = [...cpuPid.values()].reduce((t, c) => t + c, 0);
  const total = [...porPid.values()].reduce((t, b) => t + b, 0) + dividida;
  const usadoContas = contas.reduce((t, c) => t + c.bytes, 0);
  const usadoLives = lives.reduce((t, c) => t + c.bytes, 0);
  return {
    total, contas, lives, interface: interfaceBytes, dividida, separada: !!real,
    outros: Math.max(0, total - dividida - usadoContas - usadoLives - interfaceBytes),
    cpu: { total: cpuTotal, interface: interfaceCpu,
      outros: Math.max(0, cpuTotal - interfaceCpu - [...contas, ...lives].reduce((t, c) => t + c.cpu, 0)) },
    processos: porPid.size,
    sistema: { total: os.totalmem(), livre: os.freemem() }
  };
});

// ---------------------------------------------------------------------------
// Aba Lives: status online/offline dos canais, login da Twitch/Kick e abrir no Edge.
// ---------------------------------------------------------------------------
const livesSession = (index = 0) => session.fromPartition(LIVES_PARTITIONS[index] || LIVES_PARTITIONS[0]);
const accountIndex = (n) => (Number.isInteger(n) && n >= 0 && n < LIVES_PARTITIONS.length ? n : null);
// Consultas só de leitura aos sites (API pública da Kick e GraphQL da Twitch), na sessão da primeira conta das lives
const liveStatus = createLiveStatusService((url, options) => livesSession(0).fetch(url, options));
const fromMain = (e) => !!mainWindow && e.sender === mainWindow.webContents && e.senderFrame === mainWindow.webContents.mainFrame;

ipcMain.handle('live-status', (e, platform, channels) => (fromMain(e) ? liveStatus.check(platform, channels) : {}));
ipcMain.handle('live-status-diag', (e) => (fromMain(e) ? liveStatus.diag() : null));

// Só abre no Edge endereços destes sites, e só com caracteres seguros
const SAFE_EDGE_URL = /^https:\/\/([a-z0-9-]+\.)*(kick\.com|twitch\.tv|pokeidle\.io)(\/[A-Za-z0-9_\-/]*)?$/;
// as páginas do pokeidleguide.io que o Guia indica (Shiny WishList e as outras seções do site, todas por âncora)
const SAFE_GUIA_URL = /^https:\/\/pokeidleguide\.io\/(#[a-z-]+)?$/;
/** O chrome.exe instalado (para todos os usuários ou só para este), ou null. */
function caminhoChrome() {
  for (const base of [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA]) {
    if (!base) continue;
    const exe = path.join(base, 'Google', 'Chrome', 'Application', 'chrome.exe');
    try { if (fs.existsSync(exe)) return exe; } catch (_) { /* sem acesso: tenta o próximo */ }
  }
  return null;
}
/** Abre um link no navegador escolhido (Ajustes da tela Lives): Edge, Chrome ou o padrão do Windows. Sem o escolhido, vai no padrão. */
function abrirNoNavegador(url) {
  const padrao = () => shell.openExternal(url).catch(() => {});
  if (settings.navegador === 'chrome') {
    const exe = caminhoChrome();
    if (exe) {
      try { require('child_process').spawn(exe, [url], { detached: true, stdio: 'ignore' }).unref(); return; } catch (_) { /* cai no padrão */ }
    }
    padrao();
    return;
  }
  // O Windows registra o protocolo microsoft-edge: para abrir direto no Edge (com a sessão própria dele)
  if (settings.navegador === 'edge') { shell.openExternal(`microsoft-edge:${url}`).catch(padrao); return; }
  padrao();
}
ipcMain.on('abrir-navegador', (e, url) => {
  if (!fromMain(e) || typeof url !== 'string' || !(SAFE_EDGE_URL.test(url) || SAFE_GUIA_URL.test(url))) return;
  abrirNoNavegador(url);
});

// Vote & Ganhe no IdleHub.io: a página de voto que o próprio jogo monta (com o nick da conta) abre numa janela do app com a sessão daquela
// conta. O login do IdleHub (Google ou Discord) fica salvo nela, e o botão Votar de dentro do jogo abre na mesma janela.
/** O link de voto do IdleHub.io (https, idlehub.io ou subdomínio), ou null. */
function linkIdlehub(raw) {
  try {
    const u = new URL(String(raw));
    return u.protocol === 'https:' && /(^|\.)idlehub\.io$/.test(u.hostname) && u.href.length <= 500 ? u.href : null;
  } catch (_) { return null; }
}
const janelasVoto = new Map();   // conta -> BrowserWindow
const conteudoVoto = new Set();  // webContents da janela de voto e dos pop-ups dela (login do Google/Discord)
function abrirVoto(id, url) {
  const link = linkIdlehub(url);
  if (!link || !ACCOUNT_IDS.includes(id)) return;
  const aberta = janelasVoto.get(id);
  if (aberta && !aberta.isDestroyed()) { aberta.loadURL(link); if (aberta.isMinimized()) aberta.restore(); aberta.focus(); return; }
  const w = new BrowserWindow({
    width: 560, height: 820, autoHideMenuBar: true, title: `Votar no IdleHub.io — Conta ${id + 1}`,
    webPreferences: { partition: partitionName(id), contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true },
  });
  conteudoVoto.add(w.webContents.id);
  const wcId = w.webContents.id;
  w.webContents.on('did-create-window', (filha) => { const fid = filha.webContents.id; conteudoVoto.add(fid); filha.on('closed', () => conteudoVoto.delete(fid)); });
  janelasVoto.set(id, w);
  // fechou a janela: a interface pede ao jogo daquela conta o estado do voto (o botão começa a contar até o próximo)
  w.on('closed', () => {
    conteudoVoto.delete(wcId);
    if (janelasVoto.get(id) === w) janelasVoto.delete(id);
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('voto-janela-fechou', id);
  });
  w.loadURL(link);
}
ipcMain.on('abrir-voto', (e, id, url) => { if (fromMain(e)) abrirVoto(Number(id), url); });

// Aviso de versão nova (ver versao.js; desligado enquanto o repositório de releases não é informado lá). O endereço que abre
// é montado aqui, nunca o que veio na resposta.
const versao = createVersaoService({ atual: require('./package.json').version });
async function verificarVersao() {
  const v = await versao.verificar();
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('versao-mudou');
  return v;
}
ipcMain.handle('versao', (e, verificar) => (fromMain(e) ? (verificar === true ? verificarVersao() : versao.estado()) : null));
ipcMain.on('versao-baixar', (e) => { const url = fromMain(e) && versao.pagina(); if (url) abrirNoNavegador(url); });
function agendarVersao() {
  const ver = () => { if (settings.avisarVersao) verificarVersao(); };
  setTimeout(ver, 30 * 1000);   // depois de as contas carregarem
  setInterval(ver, 12 * 60 * 60 * 1000);
}

// Login numa janela própria (o Google recusa login dentro de webview): pop-ups do OAuth viram janelas-filhas
// na mesma sessão das lives, então o login vale para todos os blocos.
const LIVE_LOGIN_URLS = { twitch: 'https://www.twitch.tv/login', kick: 'https://kick.com/' };
ipcMain.on('open-live-login', (e, platform, account) => {
  const url = LIVE_LOGIN_URLS[platform];
  const idx = accountIndex(account);
  if (!fromMain(e) || !url || idx === null) return;
  const w = new BrowserWindow({
    width: 540, height: 760, autoHideMenuBar: true,
    title: `${platform === 'twitch' ? 'Entrar na Twitch' : 'Entrar na Kick'} — conta ${idx + 1} das lives`,
    webPreferences: { partition: LIVES_PARTITIONS[idx], contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  // ao fechar a janela de login, a interface confere de novo quem está logado
  w.on('closed', () => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('lives-login-changed'); });
  w.loadURL(url);
});

// Botão Seguir do bloco: o canal numa janela com aquela conta, e quem clica em Seguir é a pessoa. Na Twitch a janela fecha sozinha
// quando a página passa a mostrar que a conta segue. Devolve true se viu isso acontecer.
const LIVE_CANAL_URLS = { twitch: 'https://www.twitch.tv/', kick: 'https://kick.com/' };
ipcMain.handle('lives-abrir-canal', (e, site, canal, conta) => {
  const base = Object.hasOwn(LIVE_CANAL_URLS, site) ? LIVE_CANAL_URLS[site] : null, idx = accountIndex(conta);
  if (!fromMain(e) || !base || idx === null || typeof canal !== 'string' || !/^[A-Za-z0-9_-]{1,60}$/.test(canal)) return false;
  return new Promise((pronto) => {
    const w = new BrowserWindow({
      width: 1100, height: 760, autoHideMenuBar: true, title: `Seguir ${canal} — conta ${idx + 1} das lives`,
      webPreferences: { partition: LIVES_PARTITIONS[idx], contextIsolation: true, sandbox: true, nodeIntegration: false },
    });
    w.webContents.setAudioMuted(true);
    w.on('page-title-updated', (ev) => ev.preventDefault());
    let segue = false;
    const olhar = site === 'twitch' ? setInterval(async () => {
      try { segue = await w.webContents.executeJavaScript(`!!document.querySelector('[data-a-target="unfollow-button"]')`) === true; } catch (_) { /* página trocando */ }
      if (segue && !w.isDestroyed()) { clearInterval(olhar); setTimeout(() => { if (!w.isDestroyed()) w.close(); }, 1200); }
    }, 1500) : null;
    w.on('closed', () => { clearInterval(olhar); pronto(segue); });
    w.loadURL(base + canal).catch(() => {});
  });
});

// Quem está logado em cada conta das lives. Só lê a existência dos cookies de login (a Twitch guarda o nome de
// usuário num cookie próprio); os valores dos tokens nunca saem do processo principal.
ipcMain.handle('lives-login-status', async (e) => {
  if (!fromMain(e)) return null;
  const out = [];
  for (let idx = 0; idx < LIVES_PARTITIONS.length; idx++) {
    const ses = livesSession(idx);
    let twitch = null; let kick = false;
    try {
      const auth = await ses.cookies.get({ url: 'https://www.twitch.tv', name: 'auth-token' });
      const twilight = await ses.cookies.get({ url: 'https://www.twitch.tv', name: 'twilight-user' });
      if (auth.length || twilight.length) {
        let name = '';
        const login = await ses.cookies.get({ url: 'https://www.twitch.tv', name: 'login' });
        if (login[0]) name = decodeURIComponent(login[0].value);
        if (!name && twilight[0]) { try { name = String(JSON.parse(decodeURIComponent(twilight[0].value)).login || ''); } catch (_) { /* formato diferente */ } }
        twitch = /^[A-Za-z0-9_]{2,25}$/.test(name) ? name : 'conectada';
      }
      kick = (await ses.cookies.get({ url: 'https://kick.com', name: 'session_token' })).length > 0;
    } catch (_) { /* sessão ainda não criada */ }
    out.push({ twitch, kick });
  }
  return out;
});

// Opções de economia das lives (ligadas pela interface): bloquear imagens e rastreadores nas páginas da Twitch/Kick
// Propaganda e rastreadores que as páginas das lives abrem (vários em iframes com processo próprio). O vídeo, a Twitch, a Kick e a checagem do
// Cloudflare passam normal. Lista adaptada do AdBlock.cs do PokeIdle Deck (MIT, © 2026 Artur Bruno — ver PokeIdleDeck-LICENSE.txt).
const LIVE_BLOQUEADOS = new Set([
  'googlesyndication.com', 'doubleclick.net', 'googleadservices.com', 'adtrafficquality.google', 'imasdk.googleapis.com', 'openx.net', 'openxcdn.net',
  'criteo.com', 'criteo.net', 'dnacdn.net', 'creativecdn.com', 'id5-sync.com', 'amazon-adsystem.com',
  'googletagmanager.com', 'google-analytics.com', 'tiktok.com', 'tiktokw.us', 'facebook.net', 'facebook.com', 'analytics.yahoo.com', 'quora.com',
  'litix.io', 'datazoom.io', 'datadoghq-browser-agent.com', 'cloudflareinsights.com', 'scorecardresearch.com',
  'onetrust.com', 'stripe.com', 'stripe.network',
]);
/** O domínio ou algum domínio acima dele está na lista (a.b.criteo.com, b.criteo.com, criteo.com...). */
function liveBloqueado(host) {
  for (let h = host; h; h = h.slice(h.indexOf('.') + 1 || h.length)) if (LIVE_BLOQUEADOS.has(h)) return true;
  return false;
}
const livesSaver = { bloquearExtras: false };
ipcMain.on('lives-saver', (e, on) => { if (fromMain(e)) livesSaver.bloquearExtras = on === true; });

// Apaga o login da Twitch/Kick de uma conta das lives (cookies e dados da sessão dela)
ipcMain.handle('lives-clear-login', async (e, account) => {
  const idx = accountIndex(account);
  if (!fromMain(e) || idx === null) return false;
  try { await livesSession(idx).clearStorageData(); return true; } catch (_) { return false; }
});

// ---------------------------------------------------------------------------
// Otimização de memória: limpa os caches (rede, código compilado, shaders) de todas as sessões. NÃO apaga
// logins, cookies, Cache Storage nem dados salvos pelos sites (localStorage/IndexedDB), então ninguém é deslogado
// e as páginas abertas não perdem arquivos que estão usando.
// ---------------------------------------------------------------------------
const CACHE_SESSIONS = () => [session.defaultSession, ...ACCOUNT_IDS.map((id) => session.fromPartition(partitionName(id))), ...LIVES_PARTITIONS.map((p) => session.fromPartition(p))];
let limpando = null;
let ultimaLimpeza = null;   // { em, cache } da última limpeza (manual ou automática); só na memória
// cada chamada é isolada: uma que falhe (até com erro síncrono) não impede as outras
const tentar = async (fn) => { try { await fn(); } catch (_) { /* ignora */ } };
async function limparCaches() {
  if (limpando) return limpando;   // um clique em cima do outro (ou o automático) espera a limpeza em andamento
  limpando = (async () => {
    // as sessões são independentes: limpa todas ao mesmo tempo
    const tamanhos = await Promise.all(CACHE_SESSIONS().map(async (ses) => {
      let tam = 0;
      await tentar(async () => { tam = await ses.getCacheSize(); });
      await Promise.all([
        () => ses.clearCache(),
        () => ses.clearCodeCaches({}),
        () => ses.clearStorageData({ storages: ['shadercache'] }),
        () => ses.clearHostResolverCache()
      ].map(tentar));
      return tam;
    }));
    const cache = tamanhos.reduce((t, n) => t + n, 0);
    ultimaLimpeza = { em: Date.now(), cache };
    return { cache, ultimaLimpeza };
  })().finally(() => { limpando = null; });
  return limpando;
}
ipcMain.handle('optimize-memory', (e) => (fromMain(e) ? limparCaches() : null));
// Tamanho do cache acumulado (tela Ajustes): soma o cache de rede de todas as sessões
ipcMain.handle('get-cache-size', async (e) => {
  if (!fromMain(e)) return null;
  const tamanhos = await Promise.all(CACHE_SESSIONS().map((ses) => ses.getCacheSize().catch(() => 0)));
  return tamanhos.reduce((t, n) => t + n, 0);
});
// Limpeza automática a cada 3, 6 ou 12 horas, conforme a escolha em Ajustes (0 = desligada)
let limpezaTimer = null;
function agendarLimpeza() {
  clearInterval(limpezaTimer); limpezaTimer = null;
  if (settings.limpezaHoras > 0) limpezaTimer = setInterval(() => { limparCaches().catch(() => {}); }, settings.limpezaHoras * 60 * 60 * 1000);
}
agendarLimpeza();

// Aviso local de queda de buff (notificação do Windows). Só aceita texto curto vindo da interface.
// Clicar no aviso abre a janela (útil com ela escondida na bandeja). O aviso fica guardado até fechar:
// sem uma referência, o coletor de lixo pode descartá-lo e o clique se perde.
const avisosAbertos = new Set();
ipcMain.handle('buff-aviso', (event, titulo, texto) => {
  if (!fromMain(event)) return false;
  if (typeof titulo !== 'string' || typeof texto !== 'string') return false;
  try {
    if (Notification.isSupported()) {
      const n = new Notification({ title: titulo.slice(0, 80), body: texto.slice(0, 240), icon: path.join(__dirname, 'build', 'icon.ico') });
      avisosAbertos.add(n);
      // no Windows o "close" nem sempre chega: guarda só os 20 mais recentes
      if (avisosAbertos.size > 20) avisosAbertos.delete(avisosAbertos.values().next().value);
      n.on('click', () => { avisosAbertos.delete(n); showMainWindow(); });
      n.on('close', () => avisosAbertos.delete(n));
      n.show();
    }
    if (!mainWindow.isFocused()) mainWindow.flashFrame(true);
  } catch (_) {}
  return true;
});

app.whenReady().then(() => {
  // Privacidade: a interface do app (janela principal, abertura e calculadora) nunca acessa a
  // internet. Só as contas do jogo (webviews, partições persist:conta0..3) saem para a rede.
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (_d, cb) => cb({ cancel: true }));
  // Nega permissões sensíveis em todas as contas e na sessão das lives
  [...ACCOUNT_IDS.map(partitionName), ...LIVES_PARTITIONS].forEach((part) => {
    const ses = session.fromPartition(part);
    ses.setPermissionRequestHandler((_wc, permission, callback) => {
      callback(ALLOWED_PERMISSIONS.includes(permission));
    });
    ses.setPermissionCheckHandler((_wc, permission) =>
      ALLOWED_PERMISSIONS.includes(permission)
    );
    applyChromeHints(ses);
  });
  // Uma página de live pode abrir dezenas de iframes de anúncios e rastreadores, cada um com seu processo. Bloqueia só o que está na
  // lista, dentro das webviews de lives; player, chat e login passam intactos (as janelas de login não são webviews).
  const LIVE_PAGE_HOSTS = ['www.twitch.tv', 'twitch.tv', 'kick.com', 'www.kick.com', 'player.kick.com'];
  LIVES_PARTITIONS.forEach((part) => session.fromPartition(part).webRequest.onBeforeRequest((details, callback) => {
    let cancel = false;
    const tipo = details.resourceType;
    try {
      // primeiro o teste barato (só a requisição); só se for candidata confere a página de origem.
      // Economia opcional: sem imagens (avatares, emotes, selos)
      if ((livesSaver.bloquearExtras && tipo === 'image') || liveBloqueado(new URL(details.url).hostname)) {
        const page = details.webContents;
        cancel = !!page && !page.isDestroyed() && page.getType() === 'webview' && LIVE_PAGE_HOSTS.includes(new URL(page.getURL()).hostname);
      }
    } catch (_) { /* página em navegação/fechada: preserva a requisição */ }
    callback({ cancel });
  }));

  // Impede o sistema de suspender o app (jogo idle precisa continuar rodando)
  blockerId = powerSaveBlocker.start('prevent-app-suspension');
  if (settings.trayOnClose) ensureTray();
  applyAutoStart();   // mantém o "Iniciar com o Windows" apontando para este .exe (cada versão tem um nome novo)
  if (!(LAUNCHED_HIDDEN && settings.trayOnClose)) showSplash();
  createWindow();
  if (versao.estado().ligado) agendarVersao();
});

app.on('window-all-closed', () => {
  if (blockerId !== null) powerSaveBlocker.stop(blockerId);
  app.quit();
});
