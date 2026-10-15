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
  state.calcOpen = open;
  save();
}
btnCalc.addEventListener('click', () => setCalcOpen(calcPanel.hidden));
setCalcOpen(!!state.calcOpen);

// Roda dentro da página do jogo: devolve o texto do menor bloco que contém a
// ficha do pokémon (tem "Stats-base" e "IV somado"). Só texto, nunca HTML.
const EXTRACT_SHEET = `(() => {
  let best = '';
  for (const el of document.querySelectorAll('div,section,article,aside,main')) {
    const raw = el.textContent || '';
    if (raw.length > 40000 || !/stats-base/i.test(raw) || !/iv somado/i.test(raw)) continue;
    const t = el.innerText || '';
    if (/stats-base/i.test(t) && /iv somado/i.test(t) && (!best || t.length < best.length)) best = t;
  }
  return best;
})()`;

// Elementos de cada quadrante: { el, view, wv, focusBtn }
const cells = [];

function btn(label, title, onClick, extraClass = '') {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.title = title;
  if (extraClass) b.className = extraClass;
  b.addEventListener('click', onClick);
  return b;
}

function ensureWebview(i) {
  const ref = cells[i];
  if (ref.wv) return;
  const c = state.cells[i];
  const wv = document.createElement('webview');
  // Cada conta tem partição própria e persistente: cookies/localStorage isolados
  wv.setAttribute('partition', `persist:conta${i}`);
  wv.setAttribute('webpreferences', 'backgroundThrottling=no');
  wv.setAttribute('src', GAME_URL);
  wv.addEventListener('dom-ready', () => {
    wv.setZoomFactor(c.zoom);
    wv.setAudioMuted(c.muted);
    temaWebview(wv);
  });
  ref.view.appendChild(wv);
  ref.wv = wv;
}

function removeWebview(i) {
  const ref = cells[i];
  if (!ref.wv) return;
  ref.wv.remove(); // fecha a conta (ela para de jogar até ser reaberta)
  ref.wv = null;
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
  name.addEventListener('change', () => { c.name = name.value; save(); });

  const view = document.createElement('div');
  view.className = 'view';

  const ref = { el, view, wv: null, focusBtn: null };
  cells[i] = ref;

  const mute = btn(c.muted ? '🔇' : '🔊', 'Silenciar/ativar som', () => {
    c.muted = !c.muted;
    if (ref.wv) ref.wv.setAudioMuted(c.muted);
    mute.textContent = c.muted ? '🔇' : '🔊';
    save();
  });
  const zoomOut = btn('−', 'Diminuir zoom', () => {
    c.zoom = Math.max(0.3, +(c.zoom - 0.1).toFixed(2));
    if (ref.wv) ref.wv.setZoomFactor(c.zoom);
    save();
  });
  const zoomIn = btn('+', 'Aumentar zoom', () => {
    c.zoom = Math.min(2, +(c.zoom + 0.1).toFixed(2));
    if (ref.wv) ref.wv.setZoomFactor(c.zoom);
    save();
  });
  const home = btn('🏠', 'Voltar para a tela inicial do jogo (use se o login do Google não der certo)', () => {
    if (ref.wv) ref.wv.loadURL(GAME_URL);
  });
  const reload = btn('⟳', 'Recarregar', () => { if (ref.wv) ref.wv.reload(); });
  const focus = btn('⤢', 'Ampliar/restaurar esta tela', () => setFocus(grid.dataset.focus === String(i) ? -1 : i));
  ref.focusBtn = focus;
  const calc = btn('', 'Avaliar o pokémon com a ficha aberta nesta conta (abra a ficha no jogo primeiro)', async () => {
    if (!ref.wv) return;
    let text = '';
    try { text = await ref.wv.executeJavaScript(EXTRACT_SHEET); } catch (_) {}
    if (typeof text !== 'string' || !text.trim()) {
      alert('Não achei uma ficha aberta nesta conta. Abra a ficha do pokémon no jogo e tente de novo.');
      return;
    }
    setCalcOpen(true);
    calcFrame.contentWindow.postMessage({ type: 'pokeidle-sheet', text, account: c.name }, '*');
  });
  const calcIco = document.createElement('img');
  calcIco.src = 'assets/icon-calc.png'; calcIco.alt = ''; calcIco.className = 'ico';
  calc.append(calcIco);
  const logout = btn('Sair', 'Apagar login desta conta (cookies e dados)', async () => {
    if (!confirm(`Apagar o login salvo de "${c.name}"?`)) return;
    await window.api.clearAccount(i);
    if (ref.wv) ref.wv.loadURL(GAME_URL);
  }, 'danger');

  bar.append(name, calc, mute, zoomOut, zoomIn, home, reload, focus, logout);
  el.append(bar, view);
  grid.appendChild(el);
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
}

// Abre de 1 a 4 contas (as de número maior ficam fechadas e param de jogar)
function applyLayout(n) {
  if (n < state.layout) {
    const fechar = [];
    for (let i = n; i < state.layout; i++) fechar.push(`"${state.cells[i].name}"`);
    if (!confirm(`Fechar ${fechar.join(', ')}? Elas vão parar de jogar até você reabrir. O login continua salvo.`)) return;
  }

  state.layout = n;
  save();
  grid.dataset.layout = String(n);
  grid.dataset.focus = '';
  state.focus = -1;
  updateGrid();

  cells.forEach((ref, i) => {
    ref.focusBtn.classList.remove('on');
    if (i < n) {
      ref.el.style.display = '';
      ensureWebview(i);
    } else {
      removeWebview(i);
      ref.el.style.display = 'none';
    }
  });

  segButtons.forEach((b) => b.classList.toggle('on', Number(b.dataset.n) === n));
}

[0, 1, 2, 3].forEach(buildCell);
segButtons.forEach((b) => b.addEventListener('click', () => {
  const n = Number(b.dataset.n);
  b.blur(); // fecha o menu "Contas" (ele abre pelo foco/hover)
  if (state.layout !== n) applyLayout(n);
}));
applyLayout(state.layout);

// restaura a conta ampliada da última vez (salva em state.focus)
function setFocus(i) {
  const ok = Number.isInteger(i) && i >= 0 && i < state.layout;
  grid.dataset.focus = ok ? String(i) : '';
  state.focus = ok ? i : -1;
  updateGrid();
  cells.forEach((r, idx) => r.focusBtn.classList.toggle('on', ok && idx === i));
  save();
}
if (Number.isInteger(state.focus) && state.focus >= 0) setFocus(state.focus);
/* ---------- tema: Moderno (atual) ou Pixel art ---------- */
const TEMAS = { moderno: 'Moderno', pixel: 'Pixel art' };
const btnTema = document.getElementById('btn-tema');
function temaWebview(wv) {
  try { wv.executeJavaScript(`document.documentElement.dataset.pihTema = ${JSON.stringify(state.tema || 'moderno')}`).catch(() => {}); } catch (_) { /* webview ainda carregando */ }
}
function aplicarTema(t, salvar) {
  if (!TEMAS[t]) t = 'moderno';
  state.tema = t;
  document.documentElement.dataset.tema = t;
  btnTema.textContent = 'Tema: ' + TEMAS[t];
  btnTema.classList.toggle('on', t === 'pixel');
  try { calcFrame.contentWindow.postMessage({ type: 'pokeidle-tema', tema: t }, '*'); } catch (_) { /* calculadora ainda carregando */ }
  cells.forEach((ref) => { if (ref.wv) temaWebview(ref.wv); });
  if (salvar) save();
  if (window.api && window.api.setSettings) window.api.setSettings({ tema: t }).catch(() => {});  // o /hunt dentro das contas lê daqui
}
btnTema.addEventListener('click', () => aplicarTema(state.tema === 'pixel' ? 'moderno' : 'pixel', true));
calcFrame.addEventListener('load', () => aplicarTema(state.tema, false));
aplicarTema(state.tema, false);