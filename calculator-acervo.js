/* Acervo de fichas (histórico) + calibração da nota. Tudo local (localStorage); nada sai do computador.

   O histórico é o acervo único: cada registro guarda o nascimento do pokémon (espécie, stats-base já com o
   refino, 6 IVs, qualidade, potência, shiny, lendário), o veredito, a nota estimada e, quando existe, a nota
   OFICIAL (separada da estimada). A calibração usa todos os registros com nota oficial (menos Lendários/Míticos).

   Modelo da nota: nota = 10 × (f(score) − f(pior)) ÷ (f(melhor) − f(pior)), com f(x) = x^g (g=0 → log) e o shiny
   pesando "sm" no score. Duas classes de modelo competem:
     A (atual): parâmetros g e sm.
     B (novo):  A + pesos do HP e do SPD no score.
   A classe só muda se a outra errar menos numa validação "deixa um de fora" (leave-one-out). */

const ACV_KEY = 'pk_hist3', ACV_OK = 'pk_hist3_ok', MODELO_KEY = 'pk_modelo', ACV_MAX = 500;
// diferença mínima de erro (em pontos de nota) para trocar de classe: evita ficar alternando por ruído
const ACV_MARGEM = 0.002;
const ACV_LEGADO = ['pk_hist2', 'pk_calib2', 'pk_calib', 'pk_list'];

/* ---------- registros ---------- */
const acvNum = (v, a, b) => { const n = Number(v); return Number.isFinite(n) && n >= a && n <= b ? n : null; };
const acvTxt = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001f<>]/g, '').slice(0, max);

// identificador de nascimento: o mesmo pokémon (mesmos stats-base com refino, IVs, qualidade, potência, shiny) = mesma chave
function acvChave(r) {
  return 'h:' + [KEYS.map((k) => r.baseEf[k]).join(','), KEYS.map((k) => r.iv[k]).join(','), r.q.toFixed(3), r.pot, r.shiny ? 1 : 0, r.legend ? 1 : 0].join('|');
}

// valida e monta um registro limpo (usado ao salvar, migrar e importar). Devolve null se estiver inválido.
function acvNormalizar(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw.p && typeof raw.p === 'object' ? raw.p : {};
  const ivSrc = raw.iv || p.iv, baseEfSrc = raw.baseEf, baseSrc = p.base, refSrc = p.refine || {};
  if (!ivSrc || (!baseEfSrc && !baseSrc)) return null;
  const iv = {}, baseEf = {}, base = {}, refine = {};
  for (const k of KEYS) {
    const v = acvNum(ivSrc[k], 1, 32); if (v == null) return null; iv[k] = Math.round(v);
    const rf = k === 'spd' ? 0 : (acvNum(refSrc[k], 0, 1000) ?? 0);
    const b = baseSrc ? acvNum(baseSrc[k], 0, 2000) : null;
    const be = baseEfSrc ? acvNum(baseEfSrc[k], 1, 2000) : (b != null ? b + rf : null);
    if (be == null) return null;
    baseEf[k] = be; refine[k] = Math.round(rf); base[k] = b != null && b + rf === be ? b : be - rf;
    if (base[k] < 0) { base[k] = be; refine[k] = 0; }
  }
  const q = acvNum(raw.q ?? p.q, 0.8, 1.8), pot = acvNum(raw.pot ?? p.pot, 1, 5);
  if (q == null || pot == null) return null;
  const legend = !!(raw.legend ?? p.legend), shiny = !!(raw.shiny ?? p.shiny);
  const oficial = raw.notaOficial == null ? null : acvNum(raw.notaOficial, 0, 10);
  const est = raw.notaEstimada == null ? null : acvNum(raw.notaEstimada, 0, 10);
  const esp = raw.especie && typeof raw.especie === 'object' ? raw.especie : {};
  const t = acvNum(raw.t, 1e11, 4e12) ?? Date.now();
  const r = {
    v: 3, chave: '', ident: acvTxt(raw.ident, 20).replace(/\D/g, ''), t, t0: acvNum(raw.t0, 1e11, 4e12) ?? t,
    conta: acvTxt(raw.conta, 40), origem: ['ficha', 'experimento', 'migrada', 'embutida'].includes(raw.origem) ? raw.origem : 'ficha',
    especie: { id: acvNum(esp.id, 1, 20000), name: acvTxt(esp.name, 60), types: Array.isArray(esp.types) ? esp.types.slice(0, 2).map((x) => acvTxt(x, 20)) : [] },
    baseEf, iv, q: Math.round(q * 1000) / 1000, pot: Math.round(pot), shiny, legend,
    notaOficial: legend ? null : oficial, notaEstimada: legend ? null : est,
    veredito: ['green', 'yellow', 'red'].includes(raw.veredito ?? raw.v) ? (raw.veredito ?? raw.v) : '',
    final: raw.final !== false, role: ['auto', 'fisico', 'elemental', 'defesa'].includes(raw.role) ? raw.role : 'auto',
    p: { base, refine, iv, level: Math.round(acvNum(p.level, 1, 100000) ?? 100), q: Math.round(q * 1000) / 1000, pot: Math.round(pot), shiny, legend },
  };
  r.chave = acvChave(r);
  return r;
}

/* ---------- armazenamento ---------- */
let _acv = null;
function acvLer() {
  if (_acv) return _acv;
  try { const l = JSON.parse(localStorage.getItem(ACV_KEY) || '[]'); _acv = Array.isArray(l) ? l : []; } catch (e) { _acv = []; }
  return _acv;
}
function acvAparar(l) {
  while (l.length > ACV_MAX) { const i = l.findIndex((r) => r.notaOficial == null); l.splice(i >= 0 ? i : 0, 1); }
  return l;
}
function acvGravar(lista, reavaliar) {
  _acv = acvAparar(lista);
  try { localStorage.setItem(ACV_KEY, JSON.stringify(_acv)); } catch (e) { /* sem armazenamento */ }
  if (reavaliar !== false) reavaliarModelo();
  document.dispatchEvent(new Event('acervo-mudou'));
}
// insere ou atualiza: o mesmo pokémon (mesmo nº de identidade do jogo, ou mesma chave de nascimento) vira um registro só
function acvUpsert(lista, r) {
  const i = lista.findIndex((x) => (r.ident && x.ident && x.ident === r.ident) || x.chave === r.chave);
  if (i < 0) { lista.push(r); return 'novo'; }
  const x = lista[i], mesma = x.chave === r.chave, n = { ...x, ...r };
  if (r.notaOficial == null) n.notaOficial = mesma ? x.notaOficial : null;   // a base mudou (refino) → a nota oficial antiga não vale mais
  if (!r.ident && x.ident) n.ident = x.ident;
  if (!r.especie.name && x.especie.name) n.especie = x.especie;
  if (!r.conta && x.conta) n.conta = x.conta;
  n.origem = (r.origem === 'ficha' || r.origem === 'experimento') ? r.origem : x.origem;
  n.t0 = x.t0 || x.t;
  lista[i] = n;
  return 'atualizado';
}
function acvRegistrar(r) { const l = acvLer().slice(); const tipo = acvUpsert(l, r); acvGravar(l); return tipo; }

/* ---------- migração (uma vez): histórico antigo + calibração antiga + fichas embutidas ---------- */
// fichas reais usadas na calibração inicial (base já com refino): [espécie, nível, base, IVs, q, potência, shiny, nota oficial, nº de identidade]
const ACV_EMBUTIDAS = [
  ['blastoise', 383, [79, 83, 100, 85, 105, 78], [27, 31, 28, 23, 16, 23], 1.435, 2, 0, 3.268, '17003487'],
  ['tyranitar-mega', 679, [100, 165, 150, 96, 120, 71], [20, 32, 28, 30, 24, 6], 1.523, 3, 1, 7.683, ''],
  ['venusaur-mega', 2801, [83, 102, 125, 126, 123, 80], [32, 8, 26, 28, 30, 29], 1.480, 1, 1, 7.226, '4654532'],
  ['charizard', 80, [78, 84, 78, 109, 85, 100], [9, 26, 7, 27, 30, 31], 1.023, 1, 0, 1.978, ''],
  ['blastoise-mega', 4086, [81, 105, 122, 137, 117, 78], [22, 31, 17, 25, 22, 5], 1.542, 3, 1, 7.428, '133413'],
  ['lucario-mega', 3114, [72, 147, 90, 142, 72, 112], [6, 22, 13, 28, 30, 30], 1.437, 1, 1, 6.933, '2796587'],
  ['tyranitar-mega', 4202, [101, 167, 151, 96, 121, 71], [18, 31, 27, 26, 14, 7], 1.007, 1, 1, 5.921, '1363940'],
];
function acvEmbutidas() {
  return ACV_EMBUTIDAS.map(([nome, lvl, b, iv, q, pot, sh, nota, ident], i) => {
    const row = POKE_BY_NAME.get(nome);
    return acvNormalizar({
      origem: 'embutida', t: 1760000000000 + i, ident, especie: { id: row ? row[0] : null, name: nome, types: row ? row[3] : [] },
      baseEf: Object.fromEntries(KEYS.map((k, j) => [k, b[j]])), iv: Object.fromEntries(KEYS.map((k, j) => [k, iv[j]])),
      q, pot, shiny: !!sh, legend: false, notaOficial: nota, p: { level: lvl },
    });
  }).filter(Boolean);
}
function acvMigrar() {
  if (localStorage.getItem(ACV_OK)) return;
  const resumo = { historico: 0, calibracao: 0, embutidas: 0, unificadas: 0, quando: Date.now() };
  const lista = acvLer().slice();
  const mescla = (r, campo) => { if (!r) return; resumo[campo]++; if (acvUpsert(lista, r) === 'atualizado') resumo.unificadas++; };
  // 1) histórico antigo (pk_hist2)
  try {
    for (const e of JSON.parse(localStorage.getItem('pk_hist2') || '[]')) {
      mescla(acvNormalizar({
        origem: 'migrada', t: e.t, conta: e.conta, especie: { id: e.id, name: e.name, types: e.types }, p: e.p, final: e.final, role: e.role,
        veredito: e.v, notaOficial: e.oficial ? e.nota : null, notaEstimada: e.oficial ? null : e.nota,
      }), 'historico');
    }
  } catch (e) { /* sem histórico antigo */ }
  // 2) calibração antiga (pk_calib2): pontos {b, iv, q, pm, s, n}; cada um vira um registro com nota oficial
  try {
    for (const c of JSON.parse(localStorage.getItem('pk_calib2') || '[]')) {
      const pot = Math.max(1, POT.findIndex((x) => Math.abs(x - c.pm) < 1e-6) + 1);
      mescla(acvNormalizar({ origem: 'migrada', baseEf: c.b, iv: c.iv, q: c.q, pot, shiny: !!c.s, notaOficial: c.n, especie: { name: '' } }), 'calibracao');
    }
  } catch (e) { /* sem calibração antiga */ }
  // 3) as fichas reais que já vinham embutidas no modelo
  for (const r of acvEmbutidas()) mescla(r, 'embutidas');
  acvGravar(lista, false);
  try { localStorage.setItem(ACV_OK, JSON.stringify(resumo)); } catch (e) { /* sem armazenamento */ }
}
function acvResumoMigracao() { try { return JSON.parse(localStorage.getItem(ACV_OK) || 'null'); } catch (e) { return null; } }

/* ---------- exportar / importar JSON ---------- */
function acvExportarObj() {
  return { app: 'pokeidle-multi', tipo: 'historico-fichas', versao: 3, exportadoEm: new Date().toISOString(), registros: acvLer() };
}
// devolve {novos, atualizados, ignorados}; nada é enviado para fora: só lê o texto do arquivo escolhido
function acvImportarTexto(texto) {
  if (typeof texto !== 'string' || texto.length > 8 * 1024 * 1024) throw new Error('arquivo grande demais (máx. 8 MB)');
  let obj; try { obj = JSON.parse(texto); } catch (e) { throw new Error('não é um JSON válido'); }
  const regs = Array.isArray(obj) ? obj : (obj && Array.isArray(obj.registros) ? obj.registros : null);
  if (!regs) throw new Error('formato não reconhecido (esperado o JSON exportado por este app)');
  const lista = acvLer().slice(), res = { novos: 0, atualizados: 0, ignorados: 0 };
  for (const raw of regs.slice(0, 5000)) {
    const r = acvNormalizar(raw);
    if (!r) { res.ignorados++; continue; }
    if (acvUpsert(lista, r) === 'novo') res.novos++; else res.atualizados++;
  }
  acvGravar(lista);
  return res;
}
function acvApagarTudo() {
  try { [ACV_KEY, MODELO_KEY, ...ACV_LEGADO].forEach((k) => localStorage.removeItem(k)); } catch (e) { /* sem armazenamento */ }
  _acv = []; _modeloCache = null;
  acvGravar([], false);
  reavaliarModelo();
}

/* ---------- o modelo da nota ---------- */
function prepPonto(r) {
  const a = [], w0 = [], bb = [];
  KEYS.forEach((k) => {
    const e = EXP[k];
    a.push((r.baseEf[k] + 2 * r.iv[k]) * Math.pow(r.q, e));      // soma do score no nascimento (antes do multiplicador)
    w0.push((r.baseEf[k] + 2) * Math.pow(0.8, e));               // pior nascimento possível (IV 1, q0,8, P1)
    bb.push((r.baseEf[k] + 64) * Math.pow(1.8, e) * 6);          // melhor (IV 32, q1,8, P5 × shiny)
  });
  return { a, w0, bb, pm: POT[r.pot - 1], s: r.shiny ? 1 : 0, n: r.notaOficial };
}
function notaPrep(P, th) {
  const wh = th.wh == null ? 1 : th.wh, ws = th.ws == null ? 1 : th.ws, a = P.a, w = P.w0, b = P.bb;
  const S = (wh * a[0] + a[1] + a[2] + a[3] + a[4] + ws * a[5]) * P.pm * (P.s ? th.sm : 1);
  const W = wh * w[0] + w[1] + w[2] + w[3] + w[4] + ws * w[5];
  const B = wh * b[0] + b[1] + b[2] + b[3] + b[4] + ws * b[5];
  let v;
  if (th.g === 0) v = (Math.log(S) - Math.log(W)) / (Math.log(B) - Math.log(W));
  else { const g = th.g; v = (Math.pow(S, g) - Math.pow(W, g)) / (Math.pow(B, g) - Math.pow(W, g)); }
  v *= 10;
  return v < 0 ? 0 : v > 10 ? 10 : v;
}
function acvGrade(classe, fino) {
  const gp = fino ? (classe === 'B' ? 0.02 : 0.01) : 0.04, sp = fino ? (classe === 'B' ? 0.1 : 0.05) : 0.2;
  const gs = [], sms = [];
  for (let g = -0.4; g <= 0.4001; g += gp) gs.push(Math.abs(g) < 1e-9 ? 0 : +g.toFixed(3));
  for (let s = 2.5; s <= 5.001; s += sp) sms.push(+s.toFixed(3));
  const whs = classe === 'B' ? [0.5, 0.75, 1, 1.25, 1.5] : [1], wss = classe === 'B' ? [0, 0.25, 0.5, 0.75, 1] : [1];
  const out = [];
  for (const wh of whs) for (const ws of wss) for (const g of gs) for (const sm of sms) out.push({ classe, g, sm, wh, ws });
  return out;
}
function acvAjustar(P, thetas) {
  let best = null, bestE = Infinity;
  for (const th of thetas) {
    let e = 0;
    for (const x of P) { const d = notaPrep(x, th) - x.n; e += d * d; }
    if (e < bestE) { bestE = e; best = th; }
  }
  return best;
}
// "deixa um de fora": para cada ficha, ajusta o modelo SEM ela e mede o erro nela. Usa SSE_total − erro_i² (sem refazer tudo).
function acvLoo(P, thetas) {
  const T = thetas.length, n = P.length, sse = new Float64Array(T);
  for (let t = 0; t < T; t++) { let e = 0; for (let i = 0; i < n; i++) { const d = notaPrep(P[i], thetas[t]) - P[i].n; e += d * d; } sse[t] = e; }
  const erros = [];
  for (let i = 0; i < n; i++) {
    let melhor = Infinity, eMelhor = 0;
    for (let t = 0; t < T; t++) { const d = notaPrep(P[i], thetas[t]) - P[i].n; const v = sse[t] - d * d; if (v < melhor) { melhor = v; eMelhor = d; } }
    erros.push(eMelhor);
  }
  const abs = erros.map(Math.abs);
  return { mae: abs.reduce((a, b) => a + b, 0) / n, max: Math.max(...abs), erros };
}

// registros que alimentam o modelo: todos com nota oficial, exceto Lendários/Míticos. Com menos de 4, completa com as fichas embutidas.
function acvPontosModelo() {
  const usados = acvLer().filter((r) => r.notaOficial != null && !r.legend);
  if (usados.length >= 4) return { regs: usados, completou: false };
  const chaves = new Set(usados.map((r) => r.chave)), extra = acvEmbutidas().filter((r) => !chaves.has(r.chave));
  return { regs: [...usados, ...extra], completou: true };
}
let _modeloCache = null;
function lerModeloSalvo() { try { const m = JSON.parse(localStorage.getItem(MODELO_KEY) || 'null'); return m && m.theta && Number.isFinite(m.theta.g) ? m : null; } catch (e) { return null; } }

function reavaliarModelo() {
  const { regs, completou } = acvPontosModelo(), P = regs.map(prepPonto), n = P.length;
  const prev = lerModeloSalvo(), incumbente = prev && prev.theta.classe === 'B' ? 'B' : 'A';
  const info = { n, completou, incumbente, quando: Date.now(), validacao: false };
  let classe = incumbente;
  if (n >= 6) {
    const looA = acvLoo(P, acvGrade('A', false)), looB = acvLoo(P, acvGrade('B', false));
    info.validacao = true; info.looA = looA.mae; info.looB = looB.mae; info.maxA = looA.max; info.maxB = looB.max;
    const outro = incumbente === 'A' ? 'B' : 'A', looInc = incumbente === 'A' ? looA : looB, looOut = incumbente === 'A' ? looB : looA;
    if (looOut.mae < looInc.mae - ACV_MARGEM) classe = outro;      // só troca se a outra classe errar menos fora da amostra
    info.trocou = classe !== incumbente;
  } else classe = 'A';
  const theta = acvAjustar(P, acvGrade(classe, true));
  info.classe = classe;
  const salvo = { theta, info };
  try { localStorage.setItem(MODELO_KEY, JSON.stringify(salvo)); } catch (e) { /* sem armazenamento */ }
  _modeloCache = salvo;
  return salvo;
}
function modeloSalvo() { return _modeloCache || (_modeloCache = lerModeloSalvo() || reavaliarModelo()); }
// modelo ativo (usado por analisar / estNota)
function model() { return modeloSalvo().theta; }
function estNota(p, m) {
  const r = { baseEf: effBase(p), iv: p.iv, q: p.q, pot: p.pot, shiny: p.shiny };
  return notaPrep(prepPonto(r), m || model());
}

// erro do modelo ativo nos registros usados (estimada − oficial)
function acvEstatisticas() {
  const { regs, completou } = acvPontosModelo(), m = model();
  const itens = regs.map((r) => ({ r, est: notaPrep(prepPonto(r), m), of: r.notaOficial }));
  itens.forEach((x) => { x.err = x.est - x.of; });
  const abs = itens.map((x) => Math.abs(x.err));
  const pior = itens.reduce((a, x) => (!a || Math.abs(x.err) > Math.abs(a.err) ? x : a), null);
  return { n: itens.length, completou, mae: abs.length ? abs.reduce((a, b) => a + b, 0) / abs.length : 0, max: abs.length ? Math.max(...abs) : 0, pior };
}

acvMigrar();
modeloSalvo();
