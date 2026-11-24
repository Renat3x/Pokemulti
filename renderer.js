const GAME_URL = 'https://pokeidle.io/app';
const STORAGE_KEY = 'pokeidle-multi-state-v1';

const grid = document.getElementById('grid');
const segButtons = [...document.querySelectorAll('.seg button[data-n]')];

function defaultState() {
  return {
    layout: 2, // quantidade de contas abertas (1 a 4)
    cells: [0, 1, 2, 3].map((i) => ({
      name: `Conta ${i + 1}`,
      muted: i > 0, // só a primeira com som
      zoom: 1
    }))
  };
}

function loadState() {
  try {
    const s = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (s && Array.isArray(s.cells) && s.cells.length === 4) {
      s.layout = Math.min(4, Math.max(1, Math.round(Number(s.layout)) || 2));
      return s;
    }
  } catch (_) {}
  return defaultState();
}

const state = loadState();
const save = () => localStorage.setItem(STORAGE_KEY, JSON.stringify(state));

// Calculadora de pokémon (painel lateral)
const calcPanel = document.getElementById('calc');
const calcFrame = document.getElementById('calc-frame');
const btnCalc = document.getElementById('btn-calc');
function setCalcOpen(open) {
  calcPanel.hidden = !open;
  btnCalc.classList.toggle('on', open);
  btnCalc.setAttribute('aria-pressed', String(open));
  state.calcOpen = open;
  save();
}
// O painel da calculadora mora na tela Jogo, e o botão fica na barra do Jogo
btnCalc.addEventListener('click', () => setCalcOpen(calcPanel.hidden));
setCalcOpen(!!state.calcOpen);

// Roda dentro da página do jogo: devolve o texto da ficha de pokémon aberta (a janela #ficha do jogo). Sem ela, o do menor bloco
// que tem "IV somado" e os stats ("Stats-base" na ficha de um pokémon seu, só "Stats atuais" na de um anúncio do Mercado). Só texto.
const EXTRACT_SHEET = `(() => {
  const ficha = document.querySelector('#ficha');
  if (ficha && !ficha.classList.contains('hidden')) {
    const t = ficha.innerText || '';
    if (/iv somado/i.test(t)) return t.slice(0, 40000);
  }
  const stats = /stats-base|stats atuais/i;
  let best = '';
  for (const el of document.querySelectorAll('div,section,article,aside,main')) {
    const raw = el.textContent || '';
    if (raw.length > 40000 || !stats.test(raw) || !/iv somado/i.test(raw)) continue;
    const t = el.innerText || '';
    if (stats.test(t) && /iv somado/i.test(t) && (!best || t.length < best.length)) best = t;
  }
  return best;
})()`;

// Elementos de cada quadrante: { el, view, wv, focusBtn }
const cells = [];

// Botão da barra de cada conta: ícone (ver icons.css), com o texto no título e no leitor de tela. Com "rotulo", o
// texto curto também aparece ao lado do ícone quando a barra tem largura (styles.css, @container barra)
function btn(icone, title, onClick, extraClass = '', rotulo = '') {
  const b = document.createElement('button');
  b.type = 'button';
  b.title = title;
  b.setAttribute('aria-label', title);
  if (extraClass) b.className = extraClass;
  setIcone(b, icone);
  if (rotulo) {
    const s = document.createElement('span');
    s.className = 'rot';
    s.setAttribute('aria-hidden', 'true');
    s.textContent = rotulo;
    b.append(s);
    b.classList.add('com-rot');
  }
  b.addEventListener('click', onClick);
  return b;
}
function setIcone(el, icone) {
  const i = document.createElement('i');
  i.className = `ic ic-${icone}`;
  i.setAttribute('aria-hidden', 'true');
  el.replaceChildren(i);
}
// Item de menu: ícone + texto
function itemMenu(icone, texto, onClick, extraClass = '') {
  const b = document.createElement('button');
  b.type = 'button';
  if (extraClass) b.className = extraClass;
  const i = document.createElement('i');
  i.className = `ic ic-${icone}`;
  i.setAttribute('aria-hidden', 'true');
  b.append(i, document.createTextNode(texto));
  b.addEventListener('click', onClick);
  return b;
}

// Modo Economia do jogo: a cena sai do ar (nada de mapa, sprite nem animação) e a caça continua no servidor; gasta bem menos CPU e memória por conta.
// A preferência do jogo é a chave "cfg-economia" do localStorage dele; o botão do próprio jogo (#hunt-eco liga, #eco-sair desliga) faz a troca ao vivo,
// e quando ele não está à vista (ex.: no Centro Pokémon) a conta é recarregada já com a chave gravada. Não muda nada na conta do jogador.
const economiaScript = (liga) => `(() => {
  let antes = null;
  try { antes = localStorage.getItem('cfg-economia'); localStorage.setItem('cfg-economia', '${liga ? '1' : '0'}'); } catch (_) { return 'erro'; }
  const atalho = ${liga ? "document.querySelector('#hunt-eco') || document.querySelector('#arena-eco')" : "document.querySelector('#eco-sair')"};
  if (atalho && atalho.offsetParent !== null) { atalho.click(); return 'clicou'; }
  return (antes === '1') === ${liga ? 'true' : 'false'} ? 'igual' : 'mudou';
})()`;
async function aplicarEconomia(i, aoCarregar) {
  const c = state.cells[i], ref = cells[i];
  if (!ref || !ref.wv) return;
  try {
    const r = await ref.wv.executeJavaScript(economiaScript(!!c.economia));
    if (r === 'mudou') ref.wv.reload();   // o jogo lê a preferência antes do primeiro quadro; só recarrega se a chave mudou (nunca em laço)
  } catch (_) { /* conta ainda carregando */ }
  if (aoCarregar) return;
}
function alternarEconomia(i) {
  state.cells[i].economia = !state.cells[i].economia;
  if (cells[i]) cells[i].ecoFeito = true;
  save();
  aplicarEconomia(i, false);
  window.dispatchEvent(new CustomEvent('economia-mudou', { detail: { i } }));
}
window.alternarEconomia = alternarEconomia;
// a Economia mudou dentro do próprio jogo (a bateria, o "Ligar a cena" ou as Configurações dele): o app passa a mostrar e guardar o que o jogo já faz
window.sincronizarEconomia = (i, liga) => {
  const c = state.cells[i];
  if (!c || !!c.economia === liga) return;
  c.economia = liga;
  if (cells[i]) cells[i].ecoFeito = true;
  save();
  window.dispatchEvent(new CustomEvent('economia-mudou', { detail: { i } }));
};
window.economiaDe = (i) => !!(state.cells[i] && state.cells[i].economia);

// Modo ULTRA Economia do jogo: o jogo inteiro sai da tela, fica só uma caixa de números e a caça continua. A escolha é a chave "cfg-ultra" do
// localStorage dele; com a conta dentro do jogo o interruptor das Configurações dele faz a troca ao vivo (e o "Voltar ao jogo" da caixa desfaz),
// e antes de entrar basta gravar a chave. Não muda nada na conta do jogador.
const ultraScript = (liga) => `(() => {
  const ligado = () => document.documentElement.classList.contains('modo-ultra');
  if (!${liga}) { const sair = document.querySelector('#ultra-sair'); if (sair) sair.click(); localStorage.setItem('cfg-ultra', '0'); return !ligado(); }
  if (ligado()) return true;
  const app = document.querySelector('#app');
  if (!app || app.classList.contains('hidden') || localStorage.getItem('cfg-ultra') === '1') { localStorage.setItem('cfg-ultra', '1'); return true; }
  const abrir = document.querySelector('#btn-config');
  if (abrir) abrir.click();
  const chave = document.querySelector('#cfg-ultra');
  if (chave) chave.click();
  return ligado();
})()`;
async function aplicarUltra(i) {
  const ref = cells[i];
  if (!ref || !ref.wv) return;
  try { await ref.wv.executeJavaScript(ultraScript(!!state.cells[i].ultra)); } catch (_) { /* conta ainda carregando */ }
}
window.definirUltra = (i, liga) => {
  state.cells[i].ultra = !!liga;
  if (cells[i]) cells[i].ultraFeito = true;
  save();
  aplicarUltra(i);
  window.dispatchEvent(new CustomEvent('economia-mudou', { detail: { i } }));
};
// o ULTRA mudou dentro do próprio jogo (o "Voltar ao jogo" da caixa ou as Configurações dele): o app passa a mostrar e guardar o que o jogo já faz
window.sincronizarUltra = (i, liga) => {
  const c = state.cells[i];
  if (!c || !!c.ultra === liga) return;
  c.ultra = liga;
  if (cells[i]) cells[i].ultraFeito = true;
  save();
  window.dispatchEvent(new CustomEvent('economia-mudou', { detail: { i } }));
};
window.ultraDe = (i) => !!(state.cells[i] && state.cells[i].ultra);

// A página de uma conta morreu (falta de memória, por exemplo), travou ou não abriu: sem isto ela ficava parada sem ninguém ver, e a caça só roda com
// a página aberta. Volta sozinha; se cair de novo e de novo em 10 min, para e avisa, em vez de ficar recarregando sem fim.
const QUEDAS_MAX = 3;
const TRAVADA_MS = 90000;   // tempo sem responder antes de recarregar (travadas curtas se resolvem sozinhas)
// um quadro novo, não um reload: recarregar uma página morta derruba o app inteiro (Electron 33)
function novoQuadro(i) {
  removeWebview(i);
  ensureWebview(i);
}
function recarregarConta(i, wv) {
  const ref = cells[i];
  if (!ref || ref.wv !== wv) return;
  const agora = Date.now();
  ref.quedas = (ref.quedas || []).filter((t) => agora - t < 600000);
  ref.quedas.push(agora);
  if (ref.quedas.length > QUEDAS_MAX) {
    marcarEstadoConta(i, 'parada');
    if (window.api && window.api.buffAviso) window.api.buffAviso('Conta parada', `${state.cells[i].name}: a página do jogo caiu várias vezes seguidas. Use Recarregar no menu da conta.`).catch(() => {});
    return;
  }
  marcarEstadoConta(i, 'recarregando');
  setTimeout(() => {
    if (ref.wv !== wv) return;
    novoQuadro(i);
    marcarEstadoConta(i, 'recarregando');
  }, 2000);
}
function tentarDeNovo(i) {
  const ref = cells[i];
  ref.falhasCarga = (ref.falhasCarga || 0) + 1;
  ref.cargaTimer = setTimeout(() => {
    ref.cargaTimer = null;
    if (!ref.wv || !ref.semRede) return;
    novoQuadro(i);
    ref.semRede = true;
    marcarEstadoConta(i, 'semrede');
    tentarDeNovo(i);
  }, Math.min(300, 15 * 2 ** (ref.falhasCarga - 1)) * 1000);
}
function vigiarConta(i, wv) {
  const ref = cells[i];
  wv.addEventListener('render-process-gone', () => { wv.__morta = true; clearTimeout(ref.travadaTimer); recarregarConta(i, wv); });
  wv.addEventListener('unresponsive', () => {
    if (ref.wv !== wv) return;
    ref.estadoAntes = ref.estado.dataset.estado === 'espera' ? '' : ref.estado.dataset.estado;
    marcarEstadoConta(i, 'travada');
    clearTimeout(ref.travadaTimer);
    ref.travadaTimer = setTimeout(() => recarregarConta(i, wv), TRAVADA_MS);
  });
  wv.addEventListener('responsive', () => {
    clearTimeout(ref.travadaTimer);
    if (ref.wv === wv && ref.estado.dataset.estado === 'travada') marcarEstadoConta(i, ref.estadoAntes || '');
  });
  // o jogo não abriu (sem internet ou site fora do ar): tenta de novo em 15 s, 30 s, 1 min... até 5 min entre as tentativas (-3 é só uma navegação
  // cancelada). Cada tentativa é um quadro novo, porque uma carga sem rede pode ficar parada sem nunca responder; quem encerra é a carga que der certo.
  wv.addEventListener('did-fail-load', (e) => {
    if (!e.isMainFrame || e.errorCode === -3 || ref.wv !== wv) return;
    ref.semRede = true;
    marcarEstadoConta(i, 'semrede');
    if (!ref.cargaTimer) tentarDeNovo(i);
  });
  wv.addEventListener('did-navigate', () => {
    if (ref.wv !== wv) return;
    ref.semRede = false;
    ref.falhasCarga = 0;
    clearTimeout(ref.cargaTimer);
    ref.cargaTimer = null;
    marcarEstadoConta(i, '');
  });
}

// Zoom do jogo: o de cada conta, mas a conta ampliada nunca fica abaixo de 100% (o zoom pequeno é para caber 4 na tela); ao voltar, volta o dela.
function zoomEfetivo(i) {
  const z = state.cells[i].zoom;
  return grid.dataset.focus === String(i) && z < 1 ? 1 : z;
}
function aplicarZoom(i) {
  const ref = cells[i];
  if (!ref || !ref.wv) return;
  try { ref.wv.setZoomFactor(zoomEfetivo(i)); } catch (_) { /* conta ainda carregando: o dom-ready aplica */ }
}
window.zoomDe = (i) => state.cells[i].zoom;
// o mesmo zoom em todas as contas (Ajustes)
window.zoomTodas = (d) => {
  const novo = Math.min(2, Math.max(0.3, +(state.cells[0].zoom + d).toFixed(2)));
  state.cells.forEach((c, i) => { c.zoom = novo; aplicarZoom(i); if (cells[i] && cells[i].pintarZoom) cells[i].pintarZoom(); });
  save();
  return novo;
};

// Voto no TopIdle liberado (o jogo informa; ver app-extras.js): um botão na barra da conta, só enquanto dá para votar
window.mostrarVoto = (i, url, faltam) => {
  const ref = cells[i];
  if (!ref || !ref.votoBtn) return;
  ref.votoBtn.hidden = !url;
  ref.votoUrl = url || '';
  const quanto = faltam > 1 ? `faltam ${faltam} votos para o próximo diamante` : faltam === 1 ? 'falta 1 voto para o próximo diamante' : 'cada voto conta para o próximo diamante';
  ref.votoBtn.title = `Voto no TopIdle liberado (um por dia): ${quanto}. Abre a página de voto no navegador; o nick já vai preenchido e o login do Google é lá`;
  ref.votoBtn.setAttribute('aria-label', ref.votoBtn.title);
};

function ensureWebview(i) {
  const ref = cells[i];
  if (ref.wv) return;
  const c = state.cells[i];
  const wv = document.createElement('webview');
  // Cada conta tem partição própria e persistente: cookies/localStorage isolados
  wv.setAttribute('partition', `persist:conta${i}`);
  wv.setAttribute('webpreferences', 'backgroundThrottling=no');
  wv.setAttribute('src', GAME_URL);
  // página nova (recarregar, tela inicial, sair): a sessão anterior acabou até o jogo avisar de novo
  vigiarConta(i, wv);
  wv.addEventListener('dom-ready', () => {
    aplicarZoom(i);
    wv.setAudioMuted(c.muted);
    temaWebview(wv);
    // só na primeira carga desta conta aberta: se você desligar a economia dentro do jogo, os próximos carregamentos não a religam à força
    if (c.economia && !ref.ecoFeito) { ref.ecoFeito = true; aplicarEconomia(i, true); }
    if (c.ultra && !ref.ultraFeito) { ref.ultraFeito = true; aplicarUltra(i); }
  });
  // Canais oficiais da Twitch/Kick e bônus de stream que o próprio jogo informa (só mensagens de estado, nunca o chat): a tela
  // Lives importa os canais e mostra o bônus sozinha (lives.js)
  wv.addEventListener('ipc-message', (e) => {
    try {
      if (new URL(wv.getURL()).hostname !== 'pokeidle.io') return;
      if (e.channel === 'game-data' && typeof window.livesReceiveGame === 'function') window.livesReceiveGame(i, e.args[0]);
      // ofertas do mercado que o jogo mostrou (aba Mercado, só consulta)
      else if (e.channel === 'game-market' && typeof window.mercadoReceber === 'function') window.mercadoReceber(i, e.args[0]);
    } catch (_) { /* página navegando */ }
  });
  ref.view.appendChild(wv);
  ref.wv = wv;
}

function removeWebview(i) {
  const ref = cells[i];
  if (!ref.wv) return;
  clearTimeout(ref.travadaTimer);
  clearTimeout(ref.cargaTimer);
  ref.cargaTimer = null;
  ref.semRede = false;
  ref.wv.remove(); // fecha a conta (ela para de jogar até ser reaberta)
  ref.wv = null;
  marcarEstadoConta(i, '');
  ref.ecoFeito = false;
  ref.ultraFeito = false;
}

// Estado da sessão de cada conta, mostrado na barra dela: '' (carregando), login, ativa, caiu, tomada, recusada, e os da própria página (recarregando,
// travada, semrede, parada)
const ESTADOS_CONTA = {
  '': ['Aguardando', 'Carregando o jogo'],
  login: ['Na tela de entrada', 'Esta conta não entrou no jogo. Parada aqui ela gasta memória à toa: entre nela ou feche a conta'],
  recarregando: ['Recarregando', 'A página do jogo caiu e está abrindo de novo sozinha'],
  travada: ['Travada', 'A página do jogo parou de responder. Se não voltar em 1 min e meio, ela recarrega sozinha'],
  semrede: ['Sem conexão', 'Não deu para abrir o jogo (sem internet ou site fora do ar). O app tenta de novo sozinho'],
  parada: ['Parada', 'A página do jogo caiu várias vezes em 10 min, então o app parou de recarregar. Use Recarregar no menu da conta'],
  ativa: ['Jogando', 'Conectada ao jogo'],
  caiu: ['Reconectando', 'A conexão com o jogo caiu; ele tenta voltar sozinho'],
  tomada: ['Aberta em outro lugar', 'O jogo pausou esta sessão porque a conta foi aberta em outro aparelho ou aba. Para voltar a jogar aqui, use "Jogar aqui" no aviso do jogo, no quadro da conta'],
  recusada: ['Conexão recusada', 'O servidor do jogo recusou a conexão desta rede ou provedor e não tenta de novo sozinho. O motivo está no aviso do jogo, no quadro da conta'],
  // avisos do próprio jogo (ver ALERTAS_JOGO em webview-preload.js)
  redecheia: ['Rede no limite', 'Esta rede já tem 4 contas conectadas ao mesmo tempo, o limite do jogo (Termos, Multicontas). O jogo tenta de novo a cada 30 s sozinho; para entrar, desconecte uma conta aberta em outro aparelho desta rede'],
  banida: ['Conta banida', 'O jogo diz que esta conta está banida e não deixa entrar. O motivo está no aviso do jogo, no quadro da conta'],
  excluida: ['Conta excluída', 'O jogo diz que esta conta foi excluída. Se foi engano, fale com o suporte no Discord do jogo'],
  nick: ['Escolha o nick', 'O jogo pede o nick de treinador antes de jogar: escolha no quadro da conta'],
};
function marcarEstadoConta(i, estado) {
  const ref = cells[i];
  if (!ref || !ref.estado) return;
  const [texto, dica] = ESTADOS_CONTA[estado] || ESTADOS_CONTA[''];
  if (estado === 'ativa') {
    ref.desde = ref.desde || Date.now();
    ref.quedas = [];
    ref.falhasCarga = 0;
  } else if (estado === '') ref.desde = 0;
  ref.estado.dataset.estado = estado || 'espera';
  ref.estado.textContent = texto;
  ref.estado.title = `${dica}${ref.desde ? `. Rodando há ${tempoRodando(ref.desde)}` : ''}`;
  desenharChips();
}
window.marcarEstadoConta = marcarEstadoConta;
function tempoRodando(desde) {
  const min = Math.floor((Date.now() - desde) / 60000);
  return min >= 60 ? `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min` : `${min} min`;
}
window.tempoRodandoDe = (i) => (cells[i] && cells[i].desde ? tempoRodando(cells[i].desde) : '');
// o tempo na dica da conta anda sozinho
setInterval(() => cells.forEach((ref, i) => { if (ref.desde && ref.estado.dataset.estado === 'ativa') marcarEstadoConta(i, 'ativa'); }), 60000);

// Faixa do topo do Jogo: um chip por conta aberta com o estado dela (clique amplia ou restaura a conta).
// Enquanto nenhuma conta está jogando, mostra como começar.
const gbContas = document.getElementById('gb-contas');
const gbDica = document.getElementById('gb-dica');
function desenharChips() {
  if (!gbContas || cells.length < 4) return;
  const foco = grid.dataset.focus;
  const chips = [];
  let jogando = 0;
  for (let i = 0; i < state.layout; i++) {
    const ref = cells[i];
    const est = ref.estado.dataset.estado;
    if (est === 'ativa') jogando++;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'gb-conta';
    b.dataset.estado = est;
    b.title = state.layout === 1 ? ref.estado.title : `${ref.estado.title}. Clique para ${foco === String(i) ? 'mostrar todas as contas' : 'ampliar esta conta'} (Ctrl+${i + 1})`;
    b.setAttribute('aria-pressed', String(foco === String(i)));
    const ponto = document.createElement('i');
    ponto.className = 'px-ponto';
    ponto.setAttribute('aria-hidden', 'true');
    const nome = document.createElement('b');
    nome.textContent = state.cells[i].name;
    const est2 = document.createElement('small');
    est2.textContent = ref.estado.textContent;
    b.append(ponto, nome, est2);
    b.addEventListener('click', () => setFocus(foco === String(i) ? -1 : i));
    chips.push(b);
  }
  gbContas.replaceChildren(...chips);
  if (gbDica) gbDica.hidden = jogando > 0;
  // "Contas abertas": o título de cada número diz quais contas abrem ou fecham
  for (const s of segButtons) {
    const n = Number(s.dataset.n);
    const nomes = (de, ate) => state.cells.slice(de, ate).map((c) => `"${c.name}"`).join(', ');
    s.title = n === state.layout ? `${n === 1 ? '1 conta aberta' : `${n} contas abertas`} agora`
      : n > state.layout ? `Abrir também ${nomes(state.layout, n)}`
        : `Fechar ${nomes(n, state.layout)} (para de jogar até você reabrir; o login continua salvo)`;
  }
}

function buildCell(i) {
  const c = state.cells[i];
  const el = document.createElement('div');
  el.className = 'cell';

  const bar = document.createElement('div');
  bar.className = 'bar';

  const name = document.createElement('input');
  name.className = 'name';
  name.value = c.name;
  name.title = 'Clique para renomear';
  name.maxLength = 24;
  name.setAttribute('aria-label', `Nome da conta ${i + 1} (editável)`);
  // nome vazio volta ao padrão (ele aparece nos chips, nos diálogos, no Mercado e nos avisos do Windows)
  name.addEventListener('change', () => { c.name = name.value.trim() || `Conta ${i + 1}`; name.value = c.name; save(); desenharChips(); menu.setAttribute('aria-label', `Mais ações de ${c.name}`); });
  // Enter confirma e Esc desfaz a edição
  name.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') name.value = c.name;
    if (e.key === 'Enter' || e.key === 'Escape') name.blur();
  });

  // estado da sessão do jogo nesta conta (vem das mensagens do próprio jogo; ver app-extras.js)
  const estado = document.createElement('span');
  estado.className = 'estado';
  estado.setAttribute('role', 'status');

  const view = document.createElement('div');
  view.className = 'view';

  const ref = { el, view, wv: null, focusBtn: null, estado };
  cells[i] = ref;
  marcarEstadoConta(i, '');

  // Som: o jogo só toca no shiny, na captura, no drop raro do boss e na mensagem privada (cada um se desliga nas Configurações dele)
  const mute = btn(c.muted ? 'volume-off' : 'volume', 'Silenciar esta conta', () => {
    c.muted = !c.muted;
    if (ref.wv) ref.wv.setAudioMuted(c.muted);
    pintarSom();
    save();
  });
  const pintarSom = () => {
    setIcone(mute, c.muted ? 'volume-off' : 'volume');
    mute.setAttribute('aria-pressed', String(!!c.muted));
    mute.title = c.muted ? 'Som desligado nesta conta. Clique para ouvir os sons do jogo (shiny, captura, drop raro do boss, mensagem privada)' : 'Silenciar esta conta';
  };
  pintarSom();
  const focus = btn('arrows-maximize', `Ampliar esta conta (Ctrl+${i + 1})`, () => setFocus(grid.dataset.focus === String(i) ? -1 : i));
  ref.focusBtn = focus;
  const calc = btn('calculator', 'Avaliar na calculadora o pokémon da ficha aberta nesta conta (sem ficha aberta, o pokémon em campo)', async () => {
    if (!ref.wv) return;
    // 1º: os números direto dos dados que o jogo já mandou à conta (ficha de um pokémon seu, ou o pokémon em campo)
    let dados = null;
    try { dados = JSON.parse(await ref.wv.executeJavaScript('window.__pimFichaPokemon ? window.__pimFichaPokemon() : ""') || 'null'); } catch (_) { dados = null; }
    if (dados && dados.ok) {
      setCalcOpen(true);
      calcFrame.contentWindow.postMessage({ type: 'pokeidle-pk', pk: dados, account: c.name }, '*');
      return;
    }
    // 2º: ficha de pokémon de outro jogador (Mercado, perfil): o texto da ficha na tela
    let text = '';
    try { text = await ref.wv.executeJavaScript(EXTRACT_SHEET); } catch (_) {}
    if (typeof text === 'string' && text.trim()) {
      setCalcOpen(true);
      calcFrame.contentWindow.postMessage({ type: 'pokeidle-sheet', text, account: c.name, especieJogo: (dados && dados.especieJogo) || null }, '*');
      return;
    }
    const carregando = dados && dados.motivo === 'carregando';
    window.pimAvisar({
      titulo: carregando ? 'A conta ainda está carregando' : 'Nenhum pokémon para avaliar',
      texto: carregando ? 'Espere a conta entrar no jogo e clique de novo.' : 'Coloque um pokémon em campo ou abra a ficha de um pokémon no jogo e clique de novo neste botão.',
    });
  }, '', 'Avaliar');

  // O que se usa pouco fica no menu "⋯" da conta: tela inicial, recarregar, zoom do jogo e sair
  const menu = document.createElement('div');
  menu.className = 'cellmenu';
  menu.hidden = true;
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', `Mais ações de ${c.name}`);
  const fechar = (devolverFoco) => { menu.hidden = true; if (devolverFoco) mais.focus(); };
  const pct = () => `${Math.round(c.zoom * 100)}%`;
  const zoomar = (d) => {
    c.zoom = Math.min(2, Math.max(0.3, +(c.zoom + d).toFixed(2)));
    aplicarZoom(i);
    save();
    ref.pintarZoom();
  };
  ref.pintarZoom = () => {
    zoomMais.lastChild.textContent = `Aumentar zoom do jogo (agora ${pct()})`;
    zoomMenos.lastChild.textContent = `Diminuir zoom do jogo (agora ${pct()})`;
  };
  const zoomMais = itemMenu('zoom-in', `Aumentar zoom do jogo (agora ${pct()})`, () => zoomar(0.1));
  const zoomMenos = itemMenu('zoom-out', `Diminuir zoom do jogo (agora ${pct()})`, () => zoomar(-0.1));
  const ultra = itemMenu('bolt', '', () => { fechar(); window.definirUltra(i, !c.ultra); });
  const pintarUltra = () => { ultra.lastChild.textContent = c.ultra ? 'Desligar o Modo ULTRA Economia' : 'Ligar o Modo ULTRA Economia'; };
  pintarUltra();
  window.addEventListener('economia-mudou', pintarUltra);
  menu.append(
    itemMenu('home', 'Tela inicial do jogo', () => { fechar(); if (ref.wv && ref.wv.__morta) novoQuadro(i); else if (ref.wv) ref.wv.loadURL(GAME_URL); }),
    itemMenu('refresh', 'Recarregar', () => { fechar(); if (ref.wv && ref.wv.__morta) { ref.quedas = []; novoQuadro(i); } else if (ref.wv) ref.wv.reload(); }),
    zoomMais,
    zoomMenos,
    ultra,
    itemMenu('shopping-cart', 'Recompra automática', () => { fechar(); if (window.abrirRecompra) window.abrirRecompra(i); }),
    itemMenu('target', 'Automação da caça', () => { fechar(); if (window.abrirAutomacao) window.abrirAutomacao(i); }),
    document.createElement('hr'),
    itemMenu('logout', 'Sair desta conta (apaga o login)', async () => {
      fechar();
      const luta = LUTAS[await lutaDe(i)];
      const ok = await window.pimConfirmar({ titulo: `Sair de "${c.name}"?`, texto: `O login salvo desta conta é apagado e ela volta para a tela de entrada do jogo. As opções do jogo, que ficam neste computador (Modo Economia, sons, cookies, números da Sessão), voltam ao padrão; a Economia do app é aplicada de novo.${luta ? ` Ela está ${luta}.` : ''}`, ok: 'Sair e apagar o login', perigo: true });
      if (!ok || !ref.wv) return;
      // sai da página antes de apagar: numa luta o jogo pede confirmação, e quem escolhe ficar continua logado
      try { await ref.wv.loadURL('about:blank'); } catch (_) { return; }
      await window.api.clearAccount(i);
      ref.ecoFeito = false;   // a chave do Modo Economia do jogo foi apagada junto: a próxima carga aplica a escolha do app
      if (ref.wv) ref.wv.loadURL(GAME_URL);
    }, 'danger'),
  );
  menu.querySelectorAll('button').forEach((b) => b.setAttribute('role', 'menuitem'));
  // teclado no menu: setas andam pelos itens, Esc fecha e devolve o foco ao botão "⋯"
  menu.addEventListener('keydown', (e) => {
    const itens = [...menu.querySelectorAll('button')];
    const k = itens.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.stopPropagation(); fechar(true); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); itens[(k + 1) % itens.length].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); itens[(k - 1 + itens.length) % itens.length].focus(); }
  });
  const mais = btn('dots', 'Mais ações desta conta', (e) => {
    e.stopPropagation();
    const abrir = menu.hidden;
    document.querySelectorAll('.cellmenu').forEach((m) => { m.hidden = true; });
    menu.hidden = !abrir;
    mais.setAttribute('aria-expanded', String(abrir));
    if (abrir && e.detail === 0) menu.querySelector('button').focus();   // aberto pelo teclado: o foco entra no menu
  });
  mais.setAttribute('aria-haspopup', 'menu');
  mais.setAttribute('aria-expanded', 'false');
  menu.addEventListener('click', (e) => e.stopPropagation());

  // Modo Economia direto na barra: a cena do jogo sai do ar e a caça continua no servidor
  const eco = btn('bolt', 'Modo Economia', () => alternarEconomia(i), 'eco', 'Economia');
  const pintarEco = () => {
    eco.classList.toggle('on', !!c.economia);
    eco.setAttribute('aria-pressed', String(!!c.economia));
    eco.title = c.economia ? 'Modo Economia ligado: a cena do jogo está fora do ar e a caça continua igual. Clique para ligar a cena de novo'
      : 'Modo Economia: a cena do jogo sai do ar e a caça continua igual, gastando bem menos CPU e memória';
  };
  pintarEco();
  window.addEventListener('economia-mudou', pintarEco);

  // voto no TopIdle liberado: abre a página de voto que o próprio jogo monta (com o nick da conta) no navegador escolhido
  const votar = btn('star', 'Voto no TopIdle liberado: vote e a conta ganha diamantes. Abre a página de voto no navegador (o login do Google é lá)', () => {
    if (ref.votoUrl && window.api.abrirNoNavegador) window.api.abrirNoNavegador(ref.votoUrl);
  }, 'voto', 'Votar');
  votar.hidden = true;
  ref.votoBtn = votar;

  bar.append(name, estado, votar, eco, calc, mute, focus, mais, menu);
  el.append(bar, view);
  grid.appendChild(el);
}

// botão "ampliar" de cada barra: aceso na conta ampliada, e o título diz o que o próximo clique faz
function marcarFoco() {
  const f = grid.dataset.focus;
  cells.forEach((r, idx) => {
    const on = f === String(idx);
    r.focusBtn.classList.toggle('on', on);
    r.focusBtn.setAttribute('aria-pressed', String(on));
    r.focusBtn.title = on ? `Mostrar todas as contas (Ctrl+${idx + 1} ou Ctrl+0)` : `Ampliar esta conta (Ctrl+${idx + 1})`;
  });
}

// Formato da grade para 1 a 4 contas: [colunas, linhas]
const SHAPES = { 1: [1, 1], 2: [2, 1], 3: [3, 1], 4: [2, 2] };

// Define colunas/linhas. No modo ampliar, só a coluna e a linha da conta em foco
// mantêm tamanho (as outras encolhem a zero, mas continuam carregadas).
function updateGrid() {
  const [cols, rows] = SHAPES[state.layout];
  const f = grid.dataset.focus ? Number(grid.dataset.focus) : -1;
  const fc = f >= 0 ? f % cols : -1;
  const fr = f >= 0 ? Math.floor(f / cols) : -1;
  const tracks = (count, keep) => Array.from({ length: count }, (_, k) => (f < 0 || k === keep ? '1fr' : '0')).join(' ');
  grid.style.gridTemplateColumns = tracks(cols, fc);
  grid.style.gridTemplateRows = tracks(rows, fr);
  grid.style.gap = f >= 0 ? '0' : '';
  // as contas recolhidas ficam com tamanho zero (continuam rodando); a classe corta qualquer ícone que sobraria para fora
  cells.forEach((r, idx) => r.el.classList.toggle('recolhida', f >= 0 && idx !== f));
}

// Abre de 1 a 4 contas (as de número maior ficam fechadas e param de jogar)
// Quem está numa luta que o jogo protege (Wiki: a Arena Mística espera 10 min; o tempo do Safari corre fora dela)
const LUTAS = {
  mistico: 'na Arena Mística: voltando em até 10 minutos ela continua do mesmo ponto; depois disso, a luta pelo lendário se perde',
  safari: 'no Safari: a luta fica parada, mas o tempo dele continua correndo',
  boss: 'na arena do boss, e o jogo pede confirmação antes de sair dela',
};
async function lutaDe(i) {
  const ref = cells[i];
  if (!ref || !ref.wv) return '';
  try { return (await ref.wv.executeJavaScript('window.__pimEmLuta ? window.__pimEmLuta() : ""')) || ''; } catch (_) { return ''; }
}

async function applyLayout(n) {
  if (n < state.layout) {
    const fechar = [], emLuta = [];
    for (let i = n; i < state.layout; i++) {
      fechar.push(`"${state.cells[i].name}"`);
      const luta = await lutaDe(i);
      if (LUTAS[luta]) emLuta.push(`"${state.cells[i].name}" está ${LUTAS[luta]}.`);
    }
    const texto = [fechar.length > 1 ? 'Elas param de jogar até você reabrir. O login continua salvo.' : 'Ela para de jogar até você reabrir. O login continua salvo.', ...emLuta].join(' ');
    const ok = await window.pimConfirmar({ titulo: `Fechar ${fechar.join(', ')}?`, texto, ok: fechar.length > 1 ? 'Fechar as contas' : 'Fechar a conta', perigo: emLuta.length > 0 });
    if (!ok) return;
  }

  state.layout = n;
  save();
  grid.dataset.layout = String(n);
  grid.dataset.focus = '';
  state.focus = -1;
  updateGrid();

  marcarFoco();
  cells.forEach((ref, i) => {
    ref.focusBtn.hidden = n === 1;
    if (i < n) {
      ref.el.style.display = '';
      ensureWebview(i);
    } else {
      removeWebview(i);
      ref.el.style.display = 'none';
    }
  });

  segButtons.forEach((b) => { const on = Number(b.dataset.n) === n; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  desenharChips();
}

[0, 1, 2, 3].forEach(buildCell);
segButtons.forEach((b) => b.addEventListener('click', () => {
  const n = Number(b.dataset.n);
  if (state.layout !== n) applyLayout(n);
}));
// clicar fora fecha o menu "⋯" das contas
document.addEventListener('click', () => {
  document.querySelectorAll('.cellmenu').forEach((m) => { m.hidden = true; });
  document.querySelectorAll('.bar [aria-haspopup]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
});
applyLayout(state.layout);

// restaura a conta ampliada da última vez (salva em state.focus)
function setFocus(i) {
  const ok = Number.isInteger(i) && i >= 0 && i < state.layout && state.layout > 1;   // com uma conta só, não há o que ampliar
  grid.dataset.focus = ok ? String(i) : '';
  state.focus = ok ? i : -1;
  updateGrid();
  marcarFoco();
  cells.forEach((_r, idx) => aplicarZoom(idx));
  save();
  desenharChips();
}
if (Number.isInteger(state.focus) && state.focus >= 0) setFocus(state.focus);

// Atalhos (com o foco na janela do app, fora do jogo): Ctrl+1 a Ctrl+4 ampliam/restauram aquela conta; Ctrl+0 mostra todas
document.addEventListener('keydown', (e) => {
  if (!e.ctrlKey || e.altKey || e.shiftKey || e.metaKey || !/^[0-4]$/.test(e.key)) return;
  const n = Number(e.key);
  if (n > state.layout) return;
  e.preventDefault();
  if (typeof window.livesSetView === 'function' && document.getElementById('views').dataset.view !== 'pokeidle') window.livesSetView('pokeidle');
  setFocus(n === 0 || grid.dataset.focus === String(n - 1) ? -1 : n - 1);
});
/* ---------- visual único ----------
   O app tem uma aparência só desde 25/10/2026 (Moderno e Pixel art saíram). Quem tinha escolhido Pixel art volta
   ao padrão, e o /hunt dentro das contas, que segue o tema do app, recebe "moderno". */
function temaWebview(wv) {
  try { wv.executeJavaScript("document.documentElement.dataset.pihTema = 'moderno'").catch(() => {}); } catch (_) { /* webview ainda carregando */ }
}
if (state.tema) {
  delete state.tema;
  save();
  if (window.api && window.api.setSettings) window.api.setSettings({ tema: 'moderno' }).catch(() => {});
}