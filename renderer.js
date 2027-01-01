const GAME_URL = 'https://pokeidle.io/app';
// layout novo (faixa das contas e rodapé): declarado no topo porque as contas são montadas antes do resto do arquivo
const views = document.getElementById('views');
// estado da conta pela forma (não só pela cor): ● jogando · ◐ voltando sozinha · ▲ precisa de você · ○ fora do jogo
// a forma do estado (além da cor, para quem não distingue cores): desenhada no CSS por data-forma
const FORMA_ESTADO = { ativa: 'cheio', espera: 'vazio', recarregando: 'meio', caiu: 'meio', fila: 'meio', semrede: 'meio', redecheia: 'meio', travada: 'alerta', parada: 'alerta', tomada: 'alerta', recusada: 'alerta', banida: 'alerta', excluida: 'alerta', login: 'vazio' };
const ALERTA_CONTA = {
  recarregando: ['volta', null], caiu: ['volta', null], fila: ['volta', null], semrede: ['volta', null], redecheia: ['volta', null],
  travada: ['voce', 'Recarregar agora'], parada: ['voce', 'Recarregar'],
  tomada: ['voce', null], recusada: ['voce', null], banida: ['voce', null], excluida: ['voce', null],
};
const fmtCurto = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });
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
  delete state.cells[i].autoUltra;   // marca de versões até a 1.2.64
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
    // a página respondeu, mas um arquivo do jogo pode não chegar nunca: ela fica em 0% sem erro nenhum. Sem o dom-ready no prazo, abre de novo
    // (45 s, 1 min e meio, 3 min... até 5 min). O jogo ainda não começou, então não há luta a perder.
    clearTimeout(ref.presaTimer);
    ref.presaTimer = setTimeout(() => {
      if (ref.wv !== wv) return;
      ref.presas = (ref.presas || 0) + 1;
      novoQuadro(i);
      marcarEstadoConta(i, 'recarregando');
    }, Math.min(300, 45 * 2 ** (ref.presas || 0)) * 1000);
  });
  wv.addEventListener('dom-ready', () => { if (ref.wv === wv) { clearTimeout(ref.presaTimer); ref.presas = 0; } });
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

// Vote & Ganhe no IdleHub.io (o jogo informa; ver app-extras.js): o botão da barra da conta fica dourado com "Votar" quando o voto está
// liberado e mostra quanto falta para o próximo enquanto espera. Some sem login no jogo ou com o Vote & Ganhe desligado no servidor.
const tempoVoto = (ms) => {
  const min = Math.max(1, Math.ceil(ms / 60000));
  return min >= 60 ? `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}` : `${min} min`;
};
window.mostrarVoto = (i, v) => {
  const ref = cells[i];
  if (!ref || !ref.votoBtn) return;
  const b = ref.votoBtn;
  b.hidden = !v || !v.url;
  ref.votoUrl = v && v.url ? v.url : '';
  if (b.hidden) return;
  const falta = v.livreEm - Date.now();
  const livre = falta <= 0;
  b.classList.toggle('espera', !livre);
  b.querySelector('.rot').textContent = livre ? 'Votar' : tempoVoto(falta);
  const proximo = v.faltam > 1 ? `faltam ${v.faltam} votos para o próximo diamante` : v.faltam === 1 ? 'falta 1 voto para o próximo diamante' : '';
  const total = `${v.votos.toLocaleString('pt-BR')} voto${v.votos === 1 ? '' : 's'} no total`;
  b.title = `${livre ? 'Voto no IdleHub.io liberado' : `Próximo voto no IdleHub.io em ${tempoVoto(falta)}${falta > 3540000 ? ' min' : ''}`}. ${total}${proximo ? `; ${proximo}` : ''}. `
    + 'Clique para abrir a página de voto com o nick da conta, numa janela desta conta (na primeira vez, entre no IdleHub com o Google ou o Discord)';
  b.setAttribute('aria-label', b.title);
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
  ref.carregadaEm = Date.now();
  // página nova (recarregar, tela inicial, sair): a sessão anterior acabou até o jogo avisar de novo
  vigiarConta(i, wv);
  wv.addEventListener('dom-ready', () => {
    aplicarZoom(i);
    pausarForaDaTela();
    wv.setAudioMuted(c.muted);
    // só na primeira carga desta conta aberta: se você desligar a economia dentro do jogo, os próximos carregamentos não a religam à força
    if (c.economia && !ref.ecoFeito) { ref.ecoFeito = true; aplicarEconomia(i, true); }
    // versão até a 1.2.64: a conta que o ULTRA automático deixou no ULTRA volta ao normal uma vez, sem clicar em nada
    if (c.autoUltra && !c.ultra) {
      wv.executeJavaScript("localStorage.setItem('cfg-ultra', '0')").then(() => { delete c.autoUltra; save(); wv.reload(); }).catch(() => { /* sem página do jogo: tenta na próxima carga */ });
    }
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
  recarregando: ['Recarregando', 'A página do jogo caiu ou parou no carregamento e está abrindo de novo sozinha'],
  travada: ['Travada', 'A página do jogo parou de responder. Se não voltar em 1 min e meio, ela recarrega sozinha'],
  semrede: ['Sem conexão', 'Não deu para abrir o jogo (sem internet ou site fora do ar). O app tenta de novo sozinho'],
  parada: ['Parada', 'A página do jogo caiu várias vezes em 10 min, então o app parou de recarregar. Use Recarregar no menu da conta'],
  ativa: ['Jogando', 'Conectada ao jogo'],
  caiu: ['Reconectando', 'A conexão com o jogo caiu; ele tenta voltar sozinho'],
  fila: ['Esperando o servidor', 'O servidor do jogo respondeu, mas ainda não deixou a conta entrar. Deixe a conta aberta: ela entra sozinha, e recarregar só recomeça a espera'],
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
  pintarAlerta(i, estado || 'espera');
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
function etiqueta(texto, tipo) { const t = document.createElement('span'); t.className = `gb-tag ${tipo}`; t.textContent = texto; return t; }
window.addEventListener('economia-mudou', () => desenharChips());
window.addEventListener('lives-bonus', () => desenharChips());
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
    ponto.dataset.forma = FORMA_ESTADO[est] || 'vazio';
    const nome = document.createElement('b');
    nome.textContent = state.cells[i].name;
    const est2 = document.createElement('small');
    est2.textContent = ref.estado.textContent;
    b.append(ponto, nome, est2);
    // etiquetas da conta: voto liberado (ação, laranja) e Modo Economia
    const vb = ref.votoBtn;
    if (vb && !vb.hidden && !vb.classList.contains('espera') && vb.textContent.trim() === 'Votar') b.append(etiqueta('Votar', 'acao'));
    if (window.economiaDe && window.economiaDe(i)) b.append(etiqueta('ECO', ''));
    // bônus das lives (o que o jogo informa): horas que ainda valem, ou aviso de live oficial no ar sem bônus pego
    const lb = window.livesBonusDe ? window.livesBonusDe(i) : null;
    if (lb) {
      const ativos = [...lb.tw.ativos, ...lb.kk.ativos];
      if (ativos.length) {
        const min = Math.round(Math.max(...ativos.map((x) => x.resta)) / 60000);
        b.append(etiqueta(`Live ${min >= 60 ? `${Math.floor(min / 60)} h` : `${min} min`}`, ''));
      } else if (lb.tw.noAr || lb.kk.noAr) b.append(etiqueta('Live no ar', 'acao'));
    }
    b.addEventListener('click', () => {
      // de outra tela: vai para o Jogo e mostra esta conta
      if (views.dataset.view !== 'pokeidle') { document.querySelector('.rail-btn[data-view="pokeidle"]').click(); if (state.layout > 1) setFocus(i); return; }
      setFocus(foco === String(i) ? -1 : i);
    });
    chips.push(b);
  }
  // só troca quando algo visível mudou: trocar à toa tira o botão no meio do clique (o clique se perde e a faixa pisca)
  const assinatura = chips.map((c) => c.outerHTML).join('');
  if (gbContas.dataset.assinatura !== assinatura) { gbContas.dataset.assinatura = assinatura; gbContas.replaceChildren(...chips); }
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

  // Vote & Ganhe: abre a página de voto que o próprio jogo monta (com o nick da conta) numa janela com a sessão desta conta
  const votar = btn('star', 'Vote & Ganhe no IdleHub.io', () => {
    if (ref.votoUrl && window.api.abrirVoto) window.api.abrirVoto(i, ref.votoUrl);
  }, 'voto', 'Votar');
  votar.hidden = true;
  ref.votoBtn = votar;

  bar.append(name, estado, votar, eco, calc, mute, focus, mais, menu);
  const rodape = document.createElement('div');
  rodape.className = 'cell-rod';
  rodape.title = 'Ritmo medido desta conta na sessão (Guia > Farm)';
  ref.rodape = rodape;
  pintarRodape(i);
  // faixa de alerta da conta (layout novo): aparece entre o jogo e o rodapé quando a sessão precisa de atenção
  const alerta = document.createElement('div');
  alerta.className = 'cell-alerta';
  alerta.hidden = true;
  alerta.setAttribute('role', 'status');
  ref.alerta = alerta;
  ref.recarregar = () => { if (ref.wv && ref.wv.__morta) { ref.quedas = []; novoQuadro(i); } else if (ref.wv) ref.wv.reload(); };
  pintarAlerta(i, ref.estado.dataset.estado);
  el.append(bar, view, alerta, rodape);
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

// ---------- Contas fora da tela (ideias do Hubzy; opções em Ajustes > Contas e jogo) ----------
// Recarga periódica: a conta fora da tela recarrega a cada N minutos (solta a memória que a página junta em horas), nunca numa luta protegida.
window.pimDesempenho = { recargaMin: 0 };   // preenchido por ajustes.js
let janelaVisivel = true;   // avisado pelo main.js
function naTela(i) {
  if (!janelaVisivel || views.dataset.view !== 'pokeidle') return false;
  return !grid.dataset.focus || grid.dataset.focus === String(i);
}
// Só a conta que está na tela desenha: as outras (uma ampliada, outra tela aberta, o app minimizado ou na bandeja) caem para 1 quadro por segundo e seguem
// jogando. Só muda o ritmo do desenho (limitarRitmo, no webview-preload): nada é clicado, gravado nem recarregado no jogo.
function pausarForaDaTela() {
  for (let i = 0; i < state.layout; i++) {
    const wv = cells[i] && cells[i].wv;
    if (!wv) continue;
    try { wv.executeJavaScript(`window.__pimFora = ${!naTela(i)}; 1`).catch(() => { /* carregando: o dom-ready manda de novo */ }); } catch (_) { /* ainda sem página */ }
  }
}
if (window.api && window.api.onJanelaVisivel) window.api.onJanelaVisivel((sim) => { janelaVisivel = sim; pausarForaDaTela(); });
new MutationObserver(pausarForaDaTela).observe(views, { attributes: true, attributeFilter: ['data-view'] });
new MutationObserver(pausarForaDaTela).observe(grid, { attributes: true, attributeFilter: ['data-focus'] });

let vigiandoFora = false;
async function vigiarForaDaTela() {
  if (vigiandoFora) return;
  vigiandoFora = true;
  try {
    const d = window.pimDesempenho;
    for (let i = 0; i < state.layout; i++) {
      const ref = cells[i], wv = ref && ref.wv, agora = Date.now();
      if (!wv || naTela(i)) continue;
      if (d.recargaMin && agora - ref.carregadaEm >= d.recargaMin * 60000 && !(await lutaDe(i)) && ref.wv === wv) {
        ref.carregadaEm = agora;
        wv.reload();
      }
    }
  } finally { vigiandoFora = false; }
}
setInterval(vigiarForaDaTela, 15000);

// Atalhos (com o foco na janela do app, fora do jogo): Ctrl+1 a Ctrl+4 ampliam/restauram aquela conta; Ctrl+0 mostra todas
document.addEventListener('keydown', (e) => {
  if (!e.ctrlKey || e.altKey || e.shiftKey || e.metaKey || !/^[0-4]$/.test(e.key)) return;
  const n = Number(e.key);
  if (n > state.layout) return;
  e.preventDefault();
  if (typeof window.livesSetView === 'function' && document.getElementById('views').dataset.view !== 'pokeidle') window.livesSetView('pokeidle');
  setFocus(n === 0 || grid.dataset.focus === String(n - 1) ? -1 : n - 1);
});
// escolha de tema de versões antigas (o app tem uma aparência só desde 25/10/2026)
if (state.tema) { delete state.tema; save(); }
/* ---------- tela cheia: o botão de sair só aparece nela ---------- */
if (window.api && window.api.onTelaCheia) {
  const sair = document.getElementById('sair-tela-cheia');
  window.api.onTelaCheia((sim) => { sair.hidden = !sim; });
  sair.addEventListener('click', () => window.api.sairTelaCheia());
}

// rodapé de cada conta: XP/h, Coins/h e abates/h medidos na sessão (Guia > Farm); atualiza a cada 30 s
function pintarRodape(i) {
  const ref = cells[i];
  if (!ref || !ref.rodape) return;
  const t = window.Mercado && window.Mercado.farmTaxas ? window.Mercado.farmTaxas(i) : null;
  const ok = t && t.tempo >= 60000;
  const v = (n) => (ok ? fmtCurto.format(n || 0) : '—');
  const bloco = (rot, val) => { const s = document.createElement('span'); const sm = document.createElement('small'); sm.textContent = rot; const b = document.createElement('b'); b.textContent = val; s.append(sm, b); return s; };
  ref.rodape.replaceChildren(bloco('XP/h', v(t && t.xpP)), bloco('Coins/h', v(t && t.ouro)), bloco('Abates/h', v(t && t.abates)));
}
setInterval(() => cells.forEach((_, i) => pintarRodape(i)), 30000);
{ const mv = window.mostrarVoto; if (mv) window.mostrarVoto = (i, v) => { mv(i, v); desenharChips(); }; }

// faixa de alerta dentro da conta: ◐ o app resolve sozinho · ▲ precisa de você (com o que fazer)
function pintarAlerta(i, estado) {
  const ref = cells[i];
  if (!ref || !ref.alerta) return;
  const a = ALERTA_CONTA[estado];
  ref.el.dataset.alerta = a ? a[0] : '';
  if (!a) { ref.alerta.hidden = true; ref.alerta.replaceChildren(); return; }
  const [texto, dica] = ESTADOS_CONTA[estado];
  const forma = document.createElement('span'); forma.className = 'ca-forma'; forma.dataset.forma = FORMA_ESTADO[estado] || 'alerta'; forma.setAttribute('aria-hidden', 'true');
  const corpo = document.createElement('span'); corpo.className = 'ca-texto';
  const b = document.createElement('b'); b.textContent = estado === 'fila' ? texto : a[0] === 'volta' ? `${texto}: o app resolve sozinho` : `${texto}: precisa de você`;
  const sm = document.createElement('small'); sm.textContent = dica;
  corpo.append(b, sm);
  ref.alerta.replaceChildren(forma, corpo);
  if (a[1]) {
    const bt = document.createElement('button'); bt.type = 'button'; bt.className = 'btn'; bt.textContent = a[1];
    bt.addEventListener('click', () => ref.recarregar());
    ref.alerta.appendChild(bt);
  }
  ref.alerta.hidden = false;
}
