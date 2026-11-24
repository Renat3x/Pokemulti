/* Extras da calculadora: evolução e Mega, comparar dois pokémon, "e se?" e histórico de fichas.
   Tudo local (localStorage + dados embutidos). Usa as funções de calculator.js. */
(function () {
  'use strict';

  /* ================= evolução e Mega ================= */
  const EVO = new Map((window.POKE_EVO || []).map((r) => [r[0], { from: r[1], megas: r[2], next: [] }]));
  EVO.forEach((v, id) => { if (v.from && EVO.has(v.from)) EVO.get(v.from).next.push(id); });
  const nomeForma = (id) => { const r = POKE_BY_ID.get(id); return r ? pretty(r[1]) : '#' + id; };

  function finaisDe(id) {
    const out = [];
    (function andar(i, n) {
      const nx = EVO.get(i)?.next || [];
      if (!nx.length) { if (n > 0) out.push({ id: i, steps: n }); } else nx.forEach((x) => andar(x, n + 1));
    })(id, 0);
    return out;
  }
  // Só 5 espécies têm duas megas no jogo, cada uma com a sua pedra (Wiki: Charizard, Raichu, Mewtwo, Garchomp e Lucario; a Pokedex
  // numera a mega como 3000 + dex). As outras formas extras dos dados (Absol Z, Meowstic fêmea, Magearna original, Tatsugiri) não existem lá.
  const DUAS_MEGAS = new Set([6, 26, 150, 445, 448]);
  const megasDe = (id) => { const m = EVO.get(id)?.megas || []; return DUAS_MEGAS.has(id) ? m : m.slice(0, 1); };
  // formas que o pokémon pode alcançar: finais (se ainda evolui) e Megas (da própria espécie, se final, ou das finais)
  function formasAlcancaveis(id) {
    const info = EVO.get(id);
    if (!info) return [];
    const out = [];
    const ehFinal = !info.next.length;
    const finais = finaisDe(id);
    if (!ehFinal) finais.forEach((f) => out.push({ id: f.id, steps: f.steps, tipo: 'Final' }));
    const bases = ehFinal ? [{ id, steps: 0 }] : finais;
    if (id >= 2001 && id < 10000) return out;   // variantes de Outland não megaevoluem
    bases.forEach((b) => megasDe(b.id).forEach((mid) => {
      if (POKE_BY_ID.has(mid)) out.push({ id: mid, steps: b.steps + 1, tipo: 'Mega' });
    }));
    return out;
  }
  // a mesma "força de nascimento" (IVs, qualidade, potência, shiny, refino) na outra forma.
  // A nota depois de evoluir nunca cai: piso = nota atual + 0,1 por evolução.
  function paramsDaForma(o, fid) {
    const r = POKE_BY_ID.get(fid);
    const base = {}; KEYS.forEach((k, i) => { base[k] = r[2][i]; });
    return { ...o.p, base };
  }
  function analisarForma(o, fid, steps) {
    const p2 = paramsDaForma(o, fid);
    const off = o.nota - o.estCur;
    const piso = Math.min(10, o.nota + 0.1 * steps);
    let est = estNota(p2, o.m) + off;
    const off2 = est < piso ? off + (piso - est) : off;
    return { p2, o2: analisar(p2, { final: true, role: 'auto', official: null, offset: off2 }) };
  }

  /* ---------- escada de captura e evolução (wiki: Captura e Evolução e pedras) ----------
     O capturado nasce no TETO da espécie: cadeia de 3 → 20 · 40 · 100; cadeia de 2 → 40 · 100; sem evolução → 100 (até o Nv 100 o nível
     da hunt vale, acima dele o teto manda). Evoluir para uma espécie de Hoenn em diante pede o teto do destino; Kanto/Johto, o nível clássico
     da espécie. Eevee evolui no Nv 80 (exceção); variantes de Outland (#2001+) não evoluem; 14 bebês nascem no teto da espécie. */
  const BEBES = new Set([172, 173, 174, 236, 238, 239, 240, 298, 360, 406, 433, 439, 446, 458]);
  const raizDe = (id) => { let i = id; while (EVO.get(i)?.from && EVO.has(EVO.get(i).from)) i = EVO.get(i).from; return i; };
  const profDe = (i) => 1 + Math.max(0, ...(EVO.get(i)?.next || []).map(profDe));
  const posDe = (id) => { let n = 1, i = id; while (EVO.get(i)?.from && EVO.has(EVO.get(i).from)) { n++; i = EVO.get(i).from; } return n; };
  const ESCADA = { 1: [100], 2: [40, 100], 3: [20, 40, 100] };
  const tetoDe = (id) => { const L = Math.min(3, profDe(raizDe(id))); const a = ESCADA[L]; return a[Math.min(a.length - 1, posDe(id) - 1 + Math.max(0, a.length - L))] ?? 100; };
  function escadaHtml(id) {
    if (id >= 2001 && id < 10000) return '<div class="note">Variante de Outland: não evolui (nasce pronta na hunt) e entra no nível da hunt, com teto de 100.</div>';
    if (id > 10000) return '';
    if (!EVO.has(id)) return '';
    const raiz = raizDe(id), L = Math.min(3, profDe(raiz));
    // estágios anteriores até a raiz + o atual + os próximos
    const antes = []; for (let i = id; EVO.get(i)?.from && EVO.has(EVO.get(i).from); i = EVO.get(i).from) antes.unshift(EVO.get(i).from);
    const prox = EVO.get(id)?.next || [];
    const cel = (i, atual) => `<div class="esc-e ${atual ? 'atual' : ''}"><small>${atual ? 'atual' : 'forma'}</small><b>${esc(nomeForma(i))}</b><small>nasce até Nv ${tetoDe(i)}</small></div>`;
    const evol = (d) => {
      if (id === 133) return 80;
      return d >= 252 ? tetoDe(d) : null;
    };
    const linhas = id === 133
      ? ['evolui no <b>Nv 80</b> para qualquer um dos 8 destinos (exceção do Eevee), com a pedra do destino']
      : prox.map((d) => {
        const n = evol(d);
        return `${esc(nomeForma(d))}: ${n ? `evolui no <b>Nv ${n}</b> (teto do destino)` : 'pede o <b>nível clássico</b> da espécie (Kanto/Johto, até o Nv 100) e 1 pedra'}`;
      });
    const bebe = BEBES.has(id) ? '<div class="note">Bebê: a hunt pode ser de nível bem mais alto, mas ele nasce no teto da espécie e é treinado até o nível da evolução.</div>' : '';
    // captura no corpo caído e a pedra que ele solta, pelo estágio na cadeia (Wiki, 25/10/2026)
    const PW = window.PokeWiki;
    let caca = '';
    if (PW) {
      const d = PW.degrauCaptura(id), pct = (x) => f(x * 100, 2) + '%';
      const pedras = PW.pedrasDosTipos(cur.types || []);
      caca = `<div class="note">Captura no corpo caído (${PW.NOME_DEGRAU[d]}): Ultra Ball ${pct(PW.chanceCaptura(d, 4))} · Beast Ball ${pct(PW.chanceCaptura(d, 8))}, uma tentativa por corpo; o Capture Boost dobra.${pedras.length ? ` Na hunt ele solta ${pedras.join(' e ')} com ${pct(PW.chancePedra(id))} cada.` : ''}</div>`;
    }
    return `<div class="esc">${antes.map((i) => cel(i, false)).join('')}${cel(id, true)}${prox.length ? prox.map((i) => cel(i, false)).join('') : ''}</div>
      <div class="note" style="margin-top:0">${L === 1 ? 'Não evolui' : `Cadeia de ${L}`}: ${ESCADA[L].join(' · ')} (no Safari, o dobro, até o Nv 200). ${prox.length ? 'Evolução: ' + linhas.join(' · ') + '. O nível é mantido ao evoluir; o Nv X é só o mínimo.' : 'Forma final.'}</div>${caca}${bebe}`;
  }

  function montarEvo(o) {
    const el = $('evo');
    if (o.p.legend) { el.innerHTML = '<div class="note">Lendário/Mítico não tem nota.</div>'; return; }
    const id = cur.id;
    if (!id) { el.innerHTML = '<div class="note">Escolha a espécie para ver as evoluções.</div>'; return; }
    if (id > 10000) { el.innerHTML = '<div class="note">Já é uma Mega Evolução — não evolui mais.</div>'; return; }
    // shiny evolui e megaevolui só com a pedra shiny (Wiki: Evolução shiny e Mega Evolução)
    const shinyNota = o.p.shiny && !(id >= 2001 && id < 10000)
      ? '<div class="note">Shiny: evolui com a <b>Shiny Stone</b> do tipo primário (10 fragmentos, que só caem na Outland), não com a pedra comum, e megaevolui só com a <b>Shiny Mega Stone</b>. Se a forma seguinte ainda não tem arte shiny no jogo, a evolução é recusada.</div>'
      : '';
    const topo = escadaHtml(id) + shinyNota;
    const formas = formasAlcancaveis(id);
    if (!formas.length) { el.innerHTML = topo + '<div class="note">Esta espécie não evolui e não tem Mega.</div>'; return; }
    const linhas = formas.map((f) => ({ ...f, o2: analisarForma(o, f.id, f.steps).o2 }))
      .sort((a, b) => b.o2.nota - a.o2.nota);
    const melhor = linhas[0].o2.nota;
    el.innerHTML = topo + `<div class="evo">
      <div class="evo-row head"><span>Forma</span><span>Evoluções</span><span>Nota ≈</span><span></span></div>
      <div class="evo-row atual"><span>${esc(cur.name ? pretty(cur.name) : 'Atual')} <i>(atual)</i></span><span>—</span><span>${f(o.nota, 2)}</span><span></span></div>
      ${linhas.map((l) => {
        const [bn, bc] = BANDS[bandIdx(l.o2.nota)];
        return `<div class="evo-row ${l.o2.nota === melhor ? 'best' : ''}">
          <span>${l.o2.nota === melhor ? '★ ' : ''}${esc(nomeForma(l.id))} <i>${l.tipo}</i></span>
          <span>+${l.steps}</span>
          <span style="color:${bc}"><b>${f(l.o2.nota, 2)}</b> <small>${bn}</small></span>
          <span><button class="btn2 mini-btn" type="button" data-evo="${l.id}" data-steps="${l.steps}">Comparar</button></span>
        </div>`;
      }).join('')}
    </div>
    <div class="note">Mesmos IVs, qualidade, potência, shiny e refino em cada forma. Piso: +0,1 de nota por evolução. ★ = melhor forma.</div>`;
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-evo]');
    if (!b || !ULTIMO) return;
    const fid = +b.dataset.evo, steps = +b.dataset.steps;
    const r = POKE_BY_ID.get(fid);
    const { o2 } = analisarForma(ULTIMO.o, fid, steps);
    CMP.A = { meta: metaAtual(), o: ULTIMO.o };
    CMP.B = { meta: { id: fid, name: r[1], types: r[3], conta: '' }, o: o2 };
    switchTab('compare');
  });

  /* ================= onde refinar =================
     Cada +1 de refino soma 1 ponto à base do stat: o ganho em stat é nível/100 × qualidade^exp × potência × shiny × lendário (HP usa 0,95;
     os outros 0,8). O custo é cúbico: o total para chegar a N é 500·N³, então o degrau N→N+1 custa 500·((N+1)³ − N³). O melhor stat é o
     que dá mais ponto por pedra; com um orçamento, vale sempre comprar o degrau de melhor custo-benefício (guloso). SPD não refina. */
  const REFINAVEIS = ['hp', 'atk', 'def', 'spatk', 'spdef'];
  const custoDegrau = (n) => 500 * (Math.pow(n + 1, 3) - Math.pow(n, 3));
  const refEstado = { orc: 1000000, modo: 'soma' };
  const ganhoDe = (p, k) => (p.level / 100) * Math.pow(p.q, EXP[k]) * POT[p.pot - 1] * (p.shiny ? 3 : 1) * (p.legend ? 4 : 1);
  function montarRefino(o) {
    const el = $('refino');
    el.innerHTML = `<div class="refbud">
        <div><label>Pedras de refino disponíveis</label><input id="refOrc" type="text" inputmode="numeric" value="${fi(refEstado.orc)}"></div>
        <div><label>Estratégia</label><select id="refModo">
          <option value="soma">Somar o máximo de stats</option>
          <option value="chave">Só o ataque-chave</option>
          <option value="chaveHp">Ataque-chave + HP</option></select></div>
      </div>
      <div id="refTab"></div><div id="refAloc"></div>
      <div class="note">Refino soma +1 na base do stat por degrau; o custo total para chegar a +N é 500 × N³ pedras (o degrau seguinte custa mais que o anterior). SPD não refina.</div>`;
    $('refModo').value = refEstado.modo;
    calcRefino();
  }
  function calcRefino() {
    if (!ULTIMO || !$('refTab')) return;
    const o = ULTIMO.o, p = o.p;
    const ataque = o.R.role === 'elemental' ? 'spatk' : 'atk';
    const linhas = REFINAVEIS.map((k) => {
      const n = p.refine[k], g = ganhoDe(p, k), c = custoDegrau(n);
      return { k, n, g, c, r: (g / c) * 1000 };
    });
    const melhor = Math.max(...linhas.map((l) => l.r));
    $('refTab').innerHTML = `<div class="refc">
      <div class="refc-row head"><span>Stat</span><span>Refino</span><span>+1 dá</span><span>Stat por 1.000 pedras</span></div>
      ${linhas.map((l) => `<div class="refc-row ${l.r === melhor ? 'best' : ''}"><span>${o.keyStats.includes(l.k) ? '<b class="k">★</b> ' : ''}${LABEL[l.k]}</span><span>+${l.n}</span><span>+${f(l.g, 2)} <small class="muted">(${fi(l.c)} pedras)</small></span><span><b>${f(l.r, 3)}</b></span></div>`).join('')}
    </div>`;
    // orçamento: guloso pelo melhor ponto-por-pedra entre os stats da estratégia
    const orc = Math.max(0, Math.floor(parseFloat(String($('refOrc').value).replace(/\./g, '').replace(',', '.')) || 0));
    refEstado.orc = orc; refEstado.modo = $('refModo').value;
    const cand = refEstado.modo === 'soma' ? REFINAVEIS : refEstado.modo === 'chave' ? [ataque] : [ataque, 'hp'];
    const n = {}; REFINAVEIS.forEach((k) => { n[k] = p.refine[k]; });
    const mais = {}; cand.forEach((k) => { mais[k] = 0; });
    let resta = orc, gasto = 0, ganho = 0;
    let truncado = true;
    for (let it = 0; it < 200000; it++) {
      let pick = null;
      for (const k of cand) {
        const c = custoDegrau(n[k]);
        if (c > resta) continue;
        const r = ganhoDe(p, k) / c;
        if (!pick || r > pick.r) pick = { k, c, r };
      }
      if (!pick) { truncado = false; break; }
      n[pick.k]++; mais[pick.k]++; resta -= pick.c; gasto += pick.c; ganho += ganhoDe(p, pick.k);
    }
    const partes = cand.filter((k) => mais[k] > 0).map((k) => `${LABEL[k]} +${mais[k]} (para +${n[k]})`);
    const novo = sum(calcStats({ ...p, refine: { ...p.refine, ...n } }));
    $('refAloc').innerHTML = partes.length
      ? `<div class="refaloc"><b>Com ${fi(orc)} pedras:</b> ${partes.join(' · ')}. Gasta ${fi(gasto)} (sobram ${fi(resta)}) e a soma dos stats vai de <b>${fi(o.total)}</b> para <b>${fi(novo)}</b> (+${fi(novo - o.total)}).${truncado ? ' Orçamento muito grande: o cálculo parou no limite de passos e o resultado é parcial.' : ''}</div>`
      : `<div class="refaloc">Com ${fi(orc)} pedras não dá para pagar o próximo degrau (${fi(Math.min(...cand.map((k) => custoDegrau(p.refine[k]))))} pedras).</div>`;
  }
  document.addEventListener('input', (e) => { if (e.target.id === 'refOrc') calcRefino(); });
  document.addEventListener('change', (e) => { if (e.target.id === 'refOrc' || e.target.id === 'refModo') calcRefino(); });

  /* ================= "e se?" ================= */
  function montarWhatIf(o) {
    const p = o.p, el = $('whatif');
    if (p.legend) { el.innerHTML = '<div class="note">Lendário/Mítico não tem nota para simular.</div>'; return; }
    el.innerHTML = `
      <div class="wi-grid">
        <label>Qualidade <b id="wq-v">${f(p.q, 3)}</b><input type="range" id="wq" min="0.8" max="1.8" step="0.001" value="${p.q}"></label>
        <label>Potência<select id="wp">${[1, 2, 3, 4, 5].map((n) => `<option value="${n}" ${n === p.pot ? 'selected' : ''}>P${n} (×${f(POT[n - 1], 2)})</option>`).join('')}</select></label>
        <label class="toggle"><input type="checkbox" id="ws" ${p.shiny ? 'checked' : ''}>${ic('sparkles')}Shiny (×3)</label>
      </div>
      <div class="wi-ivs">${KEYS.map((k) => `<label class="wi-iv"><span>${LABEL[k]}</span><input type="range" min="1" max="32" step="1" value="${p.iv[k]}" data-wk="${k}"><b>${p.iv[k]}</b></label>`).join('')}</div>
      <div id="wres"></div>
      <button class="btn2" id="wreset" type="button">${ic('rotate-clockwise')}Voltar aos valores da ficha</button>`;
    recalcWhatIf();
  }
  function recalcWhatIf() {
    if (!ULTIMO || !$('wq')) return;
    const { o, opt } = ULTIMO;
    const iv = {};
    document.querySelectorAll('[data-wk]').forEach((r) => { iv[r.dataset.wk] = +r.value; r.nextElementSibling.textContent = r.value; });
    const q = +$('wq').value;
    $('wq-v').textContent = f(q, 3);
    const p2 = { ...o.p, q, pot: +$('wp').value, shiny: $('ws').checked, iv };
    const o2 = analisar(p2, { final: o.final, role: opt.role, official: null, offset: o.nota - o.estCur });
    const d = o2.nota - o.nota;
    const [bn, bc] = BANDS[bandIdx(o2.nota)];
    const ST = { ok: 'OK', warn: 'ALERTA', bad: 'RUIM', info: 'INFO' };
    $('wres').innerHTML = `<div class="wi-res ${o2.v}">
      <div class="wi-nota" style="color:${bc}"><b>≈ ${f(o2.nota, 2)}</b> <small>${bn}</small>
        <em class="${d > 0.004 ? 'up' : d < -0.004 ? 'down' : ''}">${d > 0.004 ? '▲' : d < -0.004 ? '▼' : '='} ${f(Math.abs(d), 2)} vs. ficha (${f(o.nota, 2)})</em></div>
      <div class="wi-v">${o2.VT[o2.v][0]} <small>${o2.VT[o2.v][1]}</small></div>
      <div class="wi-chips">${o2.checks.filter((c) => c.t !== 'Starter?').map((c) => `<span class="wchip ${c.s}">${c.t.replace(/^[^\wÀ-ÿ]+\s*/, '')} · ${ST[c.s]}</span>`).join('')}</div>
    </div>`;
  }
  document.addEventListener('input', (e) => { if (e.target.closest('#whatif')) recalcWhatIf(); });
  document.addEventListener('change', (e) => { if (e.target.closest('#whatif')) recalcWhatIf(); });
  document.addEventListener('click', (e) => { if (e.target.id === 'wreset' && ULTIMO) montarWhatIf(ULTIMO.o); });

  /* ================= comparar dois pokémon ================= */
  const CMP = { A: null, B: null };
  const metaAtual = () => ({ id: cur.id, sprite: cur.sprite || cur.id, name: cur.name, types: cur.types || [], conta: window.__acct || '' });
  function guardar(slot) {
    if (!ULTIMO) return;
    CMP[slot] = { meta: metaAtual(), o: ULTIMO.o };
    const b = $('save' + slot);
    const t = b.textContent; b.textContent = '✔ Guardado como ' + slot;
    setTimeout(() => { b.textContent = t; }, 1400);
    desenharCmp();
  }
  $('saveA').addEventListener('click', () => guardar('A'));
  $('saveB').addEventListener('click', () => guardar('B'));

  function valores(S) {
    const o = S.o, p = o.p, st100 = calcStats({ ...p, level: 100 });
    return { o, p, st100 };
  }
  function desenharCmp() {
    const el = $('cmp');
    const A = CMP.A, B = CMP.B;
    if (!A && !B) {
      el.innerHTML = '<div class="empty"><img src="assets/sprites/132.png" alt=""><b>Nada para comparar ainda</b><span class="empty-txt">Avalie um pokémon e clique em “Guardar&nbsp;como&nbsp;A” ou “Guardar&nbsp;como&nbsp;B”. Também dá para guardar pelo Histórico ou pela lista de evoluções.</span></div>';
      return;
    }
    const cabeca = (S, slot) => !S ? `<th class="slot vazio">${slot}<br><small>vazio</small></th>` : `<th class="slot">
      <div class="slot-h">${(S.meta.sprite || S.meta.id) ? `<img src="${SPRITE(S.meta.sprite || S.meta.id, S.o.p.shiny)}" alt="">` : ''}
      <div><b>${slot}</b> · ${esc(S.meta.name ? pretty(S.meta.name) : 'Pokémon')}<br><small>Nv ${S.o.p.level} · P${S.o.p.pot}${S.o.p.shiny ? ' · shiny' : ''}${S.meta.conta ? ' · ' + esc(S.meta.conta) : ''}</small></div></div>
      <button class="btn2 mini-btn" type="button" data-clr="${slot}">limpar</button></th>`;
    const VA = A && valores(A), VB = B && valores(B);
    const linhas = [];
    const add = (rot, fa, fb, fmt, melhor) => linhas.push({ rot, a: fa, b: fb, fmt: fmt || String, melhor });
    const g = (V, fn) => (V ? fn(V) : null);
    add('Veredito', g(VA, (V) => V.o.VT[V.o.v][0]), g(VB, (V) => V.o.VT[V.o.v][0]), null, null);
    add('Nota ≈', g(VA, (V) => (V.p.legend ? null : V.o.nota)), g(VB, (V) => (V.p.legend ? null : V.o.nota)), (n) => (n == null ? 'inestimável' : f(n, 2)), 1);
    add('Qualidade', g(VA, (V) => V.p.q), g(VB, (V) => V.p.q), (n) => f(n, 3), 1);
    add('Potência', g(VA, (V) => V.p.pot), g(VB, (V) => V.p.pot), (n) => 'P' + n, 1);
    add('Shiny', g(VA, (V) => +V.p.shiny), g(VB, (V) => +V.p.shiny), (n) => (n ? 'sim' : 'não'), 1);
    add('IV soma', g(VA, (V) => V.o.ivSum), g(VB, (V) => V.o.ivSum), (n) => n + '/192', 1);
    KEYS.forEach((k) => add('IV ' + LABEL[k], g(VA, (V) => V.p.iv[k]), g(VB, (V) => V.p.iv[k]), String, 1));
    add('Soma dos stats no Nv 100', g(VA, (V) => sum(V.st100)), g(VB, (V) => sum(V.st100)), fi, 1);
    KEYS.forEach((k) => add(LABEL[k] + ' no Nv 100', g(VA, (V) => V.st100[k]), g(VB, (V) => V.st100[k]), fi, 1));
    const corpo = linhas.map((l) => {
      const num = typeof l.a === 'number' && typeof l.b === 'number' && l.melhor;
      const wa = num && l.a > l.b ? 'win' : '', wb = num && l.b > l.a ? 'win' : '';
      return `<tr><td class="rot">${l.rot}</td><td class="${wa}">${l.a == null && !VA ? '—' : l.fmt(l.a)}</td><td class="${wb}">${l.b == null && !VB ? '—' : l.fmt(l.b)}</td></tr>`;
    }).join('');
    let resumo = '';
    if (VA && VB && !VA.p.legend && !VB.p.legend) {
      const d = VA.o.nota - VB.o.nota;
      resumo = Math.abs(d) < 0.005
        ? '<div class="cmp-sum">Empate na nota.</div>'
        : `<div class="cmp-sum"><b>${d > 0 ? 'A' : 'B'}</b> é melhor: nota ${f(Math.max(VA.o.nota, VB.o.nota), 2)} contra ${f(Math.min(VA.o.nota, VB.o.nota), 2)} (diferença de ${f(Math.abs(d), 2)}).</div>`;
    }
    el.innerHTML = `${resumo}<div class="cmp-wrap"><table class="cmpt"><thead><tr><th></th>${cabeca(A, 'A')}${cabeca(B, 'B')}</tr></thead><tbody>${corpo}</tbody></table></div>
      <div class="note">Verde = melhor valor da linha. Stats comparados no nível 100 para ficar justo entre níveis diferentes.</div>`;
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-clr]');
    if (b) { CMP[b.dataset.clr] = null; desenharCmp(); }
  });

  /* ================= histórico de fichas (acervo) =================
     O histórico é o acervo da calibração: o modelo da nota é ajustado com todos os registros que têm nota oficial. */
  const EMO = { green: '<i class="dot green" title="Que achado"></i>', yellow: '<i class="dot yellow" title="Dá pro gasto"></i>', red: '<i class="dot red" title="Melhor trocar"></i>' };
  const dataBR = (t) => new Date(t).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  const sinal = (e) => (e >= 0 ? '+' : '−') + f(Math.abs(e), 2);
  const classeErro = (a) => (a < 0.1 ? 'ok' : a < 0.25 ? 'warn' : 'bad');
  const nomeEsp = (e) => (e.especie.name ? pretty(e.especie.name) : '—');
  let soOficial = false;

  window.addHistory = function (o, opt) {
    const r = acvNormalizar({
      origem: 'ficha', t: Date.now(), conta: window.__acct || '', ident: window.__ident || '',
      especie: { id: cur.id, sprite: cur.sprite || undefined, name: cur.name, types: cur.types || [] }, p: o.p, final: o.final, role: opt.role, veredito: o.v,
      notaOficial: o.notaOfficial ? o.nota : null, notaEstimada: o.p.legend ? null : o.estCur,
    });
    if (r) acvRegistrar(r);
  };

  /* ---------- resumo da calibração + validação "deixa um de fora" ---------- */
  function desenharCalib() {
    const el = $('calibResumo');
    const st = acvEstatisticas(), ms = modeloSalvo(), m = ms.theta, inf = ms.info, mig = acvResumoMigracao();
    const parametros = m.classe === 'B'
      ? `classe B: g = ${f(m.g, 2)}, shiny ×${f(m.sm, 2)}, peso do HP ${f(m.wh, 2)}, peso do SPD ${f(m.ws, 2)}`
      : `classe A: g = ${f(m.g, 2)}, shiny ×${f(m.sm, 2)}`;
    const linha = (nome, loo, max, emUso) => `<div class="loo-row ${emUso ? 'uso' : ''}"><span>${nome}${emUso ? ' <em>em uso</em>' : ''}</span><b>${f(loo, 3)}</b><small>pior ${f(max, 3)}</small></div>`;
    let valid;
    if (inf.validacao) {
      valid = `<div class="loo">
        <div class="loo-h">Validação “deixa um de fora” (${inf.n} fichas): cada ficha é prevista por um modelo ajustado sem ela</div>
        ${linha('Modelo atual — classe A (g + shiny)', inf.looA, inf.maxA, m.classe === 'A')}
        ${linha('Modelo novo — classe B (A + pesos de HP e SPD)', inf.looB, inf.maxB, m.classe === 'B')}
        <div class="loo-d">${inf.trocou ? `Trocou para a classe ${m.classe}: ela errou menos.` : `Manteve a classe ${m.classe}: o outro modelo não errou menos.`} O novo só entra se errar menos que o atual (por pelo menos 0,002).</div>
      </div>`;
    } else {
      valid = `<div class="loo"><div class="loo-d">A validação “deixa um de fora” precisa de pelo menos 6 fichas com nota oficial (hoje: ${inf.n}). Enquanto isso o modelo A segue em uso.</div></div>`;
    }
    el.innerHTML = `<div class="calib-grid">
        <div class="calib-k"><span>Fichas usadas</span><b>${st.n}</b></div>
        <div class="calib-k"><span>Erro médio</span><b>${f(st.mae, 3)}</b></div>
        <div class="calib-k"><span>Pior erro</span><b>${f(st.max, 3)}</b><small>${st.pior ? esc(nomeEsp(st.pior.r)) : '—'}</small></div>
      </div>
      <div class="note">Modelo ativo — ${parametros}. Erro = estimada − oficial, medido nas fichas usadas.${st.completou ? ' Com menos de 4 fichas oficiais o modelo também usa as 7 fichas embutidas.' : ''}</div>
      ${valid}
      ${mig ? `<div class="note">Migração: ${mig.historico} do histórico antigo, ${mig.calibracao} da calibração antiga e ${mig.embutidas} embutidas; ${mig.unificadas} duplicadas (mesmo pokémon) viraram um registro só.</div>` : ''}`;
  }

  function desenharHist() {
    const el = $('histList'), todos = acvLer(), m = model();
    const comOficial = todos.filter((e) => e.notaOficial != null).length;
    $('histCount').textContent = todos.length
      ? `${todos.length} ficha${todos.length > 1 ? 's' : ''} guardada${todos.length > 1 ? 's' : ''} neste computador · ${comOficial} com nota oficial`
      : 'Nenhuma ficha guardada ainda';
    desenharCalib();
    const lista = todos.map((e, i) => ({ e, i })).filter(({ e }) => !soOficial || e.notaOficial != null);
    if (!lista.length) { el.innerHTML = `<div class="note">${todos.length ? 'Nenhuma ficha com nota oficial.' : 'As fichas avaliadas (botão “Avaliar”, importação ou 🧮 da conta) aparecem aqui.'}</div>`; return; }
    el.innerHTML = `<div class="cmp-wrap"><table class="histt"><thead><tr><th>Data</th><th>Espécie</th><th>Nv</th><th>P</th><th>Q</th><th>IV</th><th>Estimada</th><th>Oficial</th><th>Erro</th><th></th><th>Ações</th></tr></thead><tbody>${
      lista.sort((a, b) => b.e.t - a.e.t).map(({ e, i }) => {
        const est = e.legend ? null : estNota(e.p, m);
        const err = est != null && e.notaOficial != null ? est - e.notaOficial : null;
        return `<tr>
        <td>${dataBR(e.t)}<br><small>${esc(e.origem)}${e.conta ? ' · ' + esc(e.conta) : ''}</small></td>
        <td>${esc(nomeEsp(e))}${e.shiny ? ' ' + ic('sparkles') : ''}${e.legend ? ' ' + ic('crown') : ''}</td>
        <td>${fi(e.p.level)}</td><td>P${e.pot}</td><td>${f(e.q, 3)}</td>
        <td>${KEYS.reduce((a, k) => a + e.iv[k], 0)}</td>
        <td>${est == null ? '—' : '≈ ' + f(est, 2)}</td>
        <td>${e.notaOficial == null ? '—' : f(e.notaOficial, 3)}</td>
        <td>${err == null ? '—' : `<span class="erro-val ${classeErro(Math.abs(err))}">${sinal(err)}</span>`}</td>
        <td>${EMO[e.veredito] || ''}</td>
        <td class="acoes"><div class="acoes-g"><button class="btn2 mini-btn" data-h="abrir" data-i="${i}" type="button">Abrir</button><button class="btn2 mini-btn" data-h="del" data-i="${i}" type="button" title="Apagar esta ficha" aria-label="Apagar esta ficha">✕</button><button class="btn2 mini-btn" data-h="A" data-i="${i}" type="button" title="Guardar como A para comparar">A</button><button class="btn2 mini-btn" data-h="B" data-i="${i}" type="button" title="Guardar como B para comparar">B</button></div></td>
      </tr>`;
      }).join('')}</tbody></table></div>`;
  }
  function entradaParaSnapshot(e) {
    const o = analisar(e.p, { final: e.final, role: e.role || 'auto', official: e.notaOficial });
    return { meta: { id: e.especie.id, sprite: e.especie.sprite, name: e.especie.name, types: e.especie.types || [], conta: e.conta || '' }, o };
  }
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-h]');
    if (!b) return;
    const l = acvLer().slice(), i = +b.dataset.i, e = l[i];
    if (!e) return;
    const acao = b.dataset.h;
    if (acao === 'del') { l.splice(i, 1); acvGravar(l); return; }
    if (acao === 'A' || acao === 'B') { CMP[acao] = entradaParaSnapshot(e); b.textContent = '✔'; setTimeout(() => { b.textContent = acao; }, 1000); return; }
    // abrir: carrega na aba Avaliar
    cur = { id: e.especie.id, sprite: e.especie.sprite, name: e.especie.name, types: e.especie.types || [], base: null };
    $('species').value = e.especie.name ? pretty(e.especie.name) : '';
    KEYS.forEach((k) => { $('b_' + k).value = e.p.base[k]; $('r_' + k).value = e.p.refine[k] || 0; $('iv_' + k).value = e.iv[k]; });
    $('level').value = e.p.level; setQual(e.q); $('pot').value = e.pot;
    $('shiny').checked = !!e.shiny; $('legend').checked = !!e.legend;
    $('stage').value = e.final ? 'final' : 'mid'; $('role').value = e.role || 'auto';
    refreshRefTotal(); updateSprite(); switchTab('eval');
    window.__ident = e.ident || '';
    window.__officialNota = e.notaOficial;
    window.__officialFor = JSON.stringify([e.p.level, e.q, e.pot, e.iv]);
    evaluate(false);
  });
  document.addEventListener('acervo-mudou', () => { desenharHist(); });
  $('histSoOficial').addEventListener('change', (ev) => { soOficial = ev.target.checked; desenharHist(); });
  $('calibReavaliar').addEventListener('click', () => { reavaliarModelo(); desenharHist(); });

  /* ---------- exportar CSV / JSON e importar JSON (tudo local) ---------- */
  const num = (n, d) => (n == null ? '' : Number(n).toFixed(d).replace('.', ','));
  function baixar(nome, texto, tipo) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([texto], { type: tipo }));
    a.download = nome;
    document.body.append(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }
  const hoje = () => new Date().toISOString().slice(0, 10);
  function exportarCsv() {
    const l = acvLer(), m = model();
    if (!l.length) { window.pimAvisar({ titulo: 'O histórico está vazio', texto: 'Avalie fichas na aba Avaliar: cada uma fica guardada aqui e pode ser exportada.' }); return; }
    const cab = ['Data', 'Conta', 'Origem', 'Espécie', 'Nível', 'Potência', 'Qualidade', 'Shiny', 'Lendário', 'IV soma', 'IV HP', 'IV ATK', 'IV DEF', 'IV SpATK', 'IV SpDEF', 'IV SPD', 'Refino total', 'Nota estimada (modelo atual)', 'Nota oficial', 'Erro', 'Veredito', 'Identificador'];
    const VER = { green: 'Nasceu bom', yellow: 'Usável com ressalva', red: 'Fraco' };
    // texto digitado pelo usuário (nome da conta) não pode virar fórmula ao abrir no Excel
    const texto = (s) => (/^[=+\-@\t\r]/.test(s) ? "'" + s : s);
    const linhas = l.map((e) => {
      const est = e.legend ? null : estNota(e.p, m);
      return [
        dataBR(e.t), texto(e.conta || ''), e.origem, nomeEsp(e) === '—' ? '' : nomeEsp(e), e.p.level, 'P' + e.pot, num(e.q, 3), e.shiny ? 'sim' : 'não', e.legend ? 'sim' : 'não',
        KEYS.reduce((a, k) => a + e.iv[k], 0), ...KEYS.map((k) => e.iv[k]), ['hp', 'atk', 'def', 'spatk', 'spdef'].reduce((a, k) => a + (e.p.refine[k] || 0), 0),
        num(est, 3), num(e.notaOficial, 3), est != null && e.notaOficial != null ? num(est - e.notaOficial, 3) : '', VER[e.veredito] || '', e.ident ? 'jogo:' + e.ident : e.chave,
      ];
    });
    // ponto e vírgula + BOM: abre direto no Excel em português
    const csv = '﻿' + [cab, ...linhas].map((r) => r.map((c) => '"' + String(c).replace(/"/g, '""') + '"').join(';')).join('\r\n');
    baixar('historico-fichas-' + hoje() + '.csv', csv, 'text/csv;charset=utf-8');
  }
  $('histCsv').addEventListener('click', exportarCsv);
  $('histJson').addEventListener('click', () => {
    if (!acvLer().length) { window.pimAvisar({ titulo: 'O histórico está vazio', texto: 'Avalie fichas na aba Avaliar: cada uma fica guardada aqui e pode ser exportada.' }); return; }
    baixar('historico-fichas-' + hoje() + '.json', JSON.stringify(acvExportarObj(), null, 1), 'application/json');
  });
  $('histJsonBtn').addEventListener('click', () => $('histJsonIn').click());
  $('histJsonIn').addEventListener('change', async (ev) => {
    const arq = ev.target.files && ev.target.files[0], msg = $('histMsg');
    ev.target.value = '';
    if (!arq) return;
    try {
      const r = acvImportarTexto(await arq.text());
      msg.className = 'note ok'; msg.textContent = `Importado de “${arq.name}”: ${r.novos} novo(s), ${r.atualizados} atualizado(s) (mesmo pokémon), ${r.ignorados} ignorado(s) por estarem inválidos.`;
    } catch (err) { msg.className = 'note err'; msg.textContent = 'Não consegui importar: ' + err.message + '.'; }
  });
  $('histClear').addEventListener('click', async () => {
    if (!acvLer().length) return;
    const ok = await window.pimConfirmar({ titulo: 'Apagar todo o histórico de fichas?', texto: 'As notas oficiais deixam de calibrar o modelo (as 7 fichas embutidas continuam como reserva). Exporte antes se quiser guardar.', ok: 'Apagar o histórico', perigo: true });
    if (!ok) return;
    acvGravar([]);
  });

  /* ---------- modo experimento: registrar um ponto da calculadora do jogo sem colar ficha ---------- */
  $('expOn').addEventListener('change', () => { $('expBox').hidden = !$('expOn').checked; if (!$('expBox').hidden) $('expNota').focus(); });
  function expSalvar() {
    const msg = $('expMsg'), p = readParams();
    const erro = (t) => { msg.className = 'note err'; msg.textContent = t; };
    if (!KEYS.every((k) => p.base[k] > 0)) return erro('Escolha a espécie primeiro (os stats-base precisam estar preenchidos).');
    if (p.legend) return erro('Lendário/Mítico não tem nota: não dá para registrar.');
    const nota = parseFloat(String($('expNota').value).replace(',', '.'));
    if (!(nota >= 0 && nota <= 10)) return erro('Digite a nota oficial que a calculadora do jogo mostrou (de 0 a 10, ex.: 3,268).');
    const antes = estNota(p);   // previsão do modelo ANTES de aprender este ponto
    const r = acvNormalizar({
      origem: 'experimento', t: Date.now(), especie: { id: cur.id, sprite: cur.sprite || undefined, name: cur.name, types: cur.types || [] }, p,
      notaOficial: nota, notaEstimada: antes, final: $('stage').value === 'final', role: $('role').value,
    });
    if (!r) return erro('Os valores não parecem válidos (IVs de 1 a 32, qualidade de 0,8 a 1,8).');
    const tipo = acvRegistrar(r), st = acvEstatisticas();
    msg.className = 'note ok';
    msg.textContent = `Salvo (${tipo === 'novo' ? 'registro novo' : 'atualizou o mesmo pokémon'}). Estimada antes de aprender ${f(antes, 3)} × oficial ${f(nota, 3)} (erro ${sinal(antes - nota)}). Fichas usadas: ${st.n} · erro médio ${f(st.mae, 3)}.`;
    $('expNota').value = '';
  }
  $('expSalvar').addEventListener('click', expSalvar);
  $('expNota').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); expSalvar(); } });

  /* ================= ligação com a calculadora ================= */
  window.extrasAfterRender = function (o) {
    montarEvo(o);
    montarRefino(o);
    montarWhatIf(o);
  };
  // desenha as abas ao abrir
  const trocarOriginal = window.switchTab;
  window.switchTab = function (nome) {
    trocarOriginal(nome);
    if (nome === 'history') desenharHist();
    if (nome === 'compare') desenharCmp();
  };
  desenharCmp();
  desenharHist();
})();
