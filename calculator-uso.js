/* PvE × PvP na calculadora: diz se o pokémon é bom para caçar (hunt e boss) e para lutar contra jogadores (PvP Ranqueado, ginásio,
   campeonatos e Showdown), pelas regras da Wiki. Tudo local; usa calculator.js e wiki-regras.js.

   Como mede (as duas lutas usam a mesma fórmula de dano: (2×nível/5 + 2) × poder × ataque/defesa ÷ 50 + 2):
   - PvP: a nota é a régua do stat principal (calculator-regua.js): ATK, Sp.ATK ou o maior entre HP, DEF e Sp.DEF, no nascimento e na última
     evolução (com Mega). Lendário fica fora das faixas, no nível máximo. O percentil abaixo ficou como detalhe: a Wiki mede a força de um pokémon no pódio dos ginásios como dano por segundo × HP efetivo, porque o duelo é de desgaste.
     Aqui: ataque do lado que ele usa × HP de combate × defesa média (DEF e Sp.DEF) × ritmo dos golpes (recarga pelo Speed e IV de SPD).
     Acima do Nv 150 o nível é comprimido (0,45 no ginásio, PvP e campeonatos; o Showdown corta em 150), então o nascimento pesa mais.
   - PvE: na hunt o selvagem tem HP ×5 e bate ×1,8; o que rende XP e Coins por hora é derrubar rápido. Aqui: ataque^0,9 × resistência^0,1
     × ritmo dos golpes. O nível conta inteiro.
   No PvE (e no detalhe do PvP) o número é comparado com os pokémon em forma final (sem lendários) como a captura os entrega, com qualidade, IV e potência
   sorteados pelas chances da Wiki, no mesmo nível: "mais forte que X% deles". Espécie e nascimento entram juntos, como entram na luta. Z-Move, TM AoE e itens não entram. */
(function () {
  'use strict';
  const W = window.PokeWiki;
  if (!W) return;
  const box = document.getElementById('uso');
  if (!box) return;

  // nascimento médio da espécie (para dizer quanto o nascimento rende)
  const IV_MEDIO = 16.5, Q_MEDIA = 1.13;
  const potencialSpeed = (spd) => (spd <= 120 ? spd / 20 : Math.min(7, 6 + (spd - 120) / 40));
  const ritmo = (spdBase, ivSpd) => 1 / (1 - (potencialSpeed(spdBase) * ivSpd / 32) / 100);
  // índices a partir dos stats já calculados (qualquer nível: o percentil é no mesmo nível para todos)
  function indices(st, ladoAtk, spdBase, ivSpd) {
    const atk = ladoAtk === 'elemental' ? st.spatk : st.atk;
    const resist = Math.max(24, st.hp * 12) * ((st.def + st.spdef) / 2);
    const r = ritmo(spdBase, ivSpd);
    return { pvp: atk * resist * r, pve: atk ** 0.9 * resist ** 0.1 * r, atk, resist, r };
  }
  // stats de um nascimento da espécie no Nv 100 (médio por padrão)
  function statsMedios(base, iv = IV_MEDIO, q = Q_MEDIA) {
    const st = {};
    KEYS.forEach((k) => { st[k] = (base[k] + 2 * iv) * Math.pow(q, EXP[k]); });
    return st;
  }
  const ladoDe = (b) => (b.atk >= b.spatk ? 'fisico' : 'elemental');

  // O campo de comparação: os pokémon que a captura entrega em forma final, sem lendários nem Megas. Cada espécie entra com 16 nascimentos
  // sorteados pelas chances da Wiki (qualidade pelas faixas, IV de 1 a 32 em cada stat, potência P1–P5; o shiny, 1 em 24.000, fica de fora).
  // O sorteio tem semente fixa: o mesmo pokémon dá sempre o mesmo resultado. Calculado uma vez.
  const POT_CHANCE = [74.5, 20, 5, 0.5, 0.005];
  function sorteador(semente) {
    let a = semente >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const escolher = (rnd, pesos) => { let x = rnd() * pesos.reduce((s, v) => s + v, 0); for (let i = 0; i < pesos.length; i++) { x -= pesos[i]; if (x <= 0) return i; } return pesos.length - 1; };
  let CAMPO = null;
  function campo() {
    if (CAMPO) return CAMPO;
    const pvp = [], pve = [];
    const rnd = sorteador(20261025);
    for (const r of POKE_ROWS) {
      const id = r[0], nome = r[1];
      const c = W.cadeia(id);
      if (c.pos !== c.total || W.ehLendario(nome) || /-mega|-gmax|-totem|-primal/.test(nome)) continue;
      const base = {}; KEYS.forEach((k, i) => { base[k] = r[2][i]; });
      if (!KEYS.every((k) => base[k] > 0)) continue;
      for (let n = 0; n < 16; n++) {
        const [lo, hi] = QBANDS[escolher(rnd, QBANDS.map((b) => b[2]))];
        const iv = {}; KEYS.forEach((k) => { iv[k] = 1 + Math.floor(rnd() * 32); });
        const st = calcStats({ base, refine: { hp: 0, atk: 0, def: 0, spatk: 0, spdef: 0, spd: 0 }, iv, level: 100, q: lo + rnd() * (hi - lo), pot: 1 + escolher(rnd, POT_CHANCE), shiny: false, legend: false });
        const ix = indices(st, ladoDe(base), base.spd, iv.spd);
        pvp.push(ix.pvp); pve.push(ix.pve);
      }
    }
    pvp.sort((a, b) => a - b); pve.sort((a, b) => a - b);
    CAMPO = { pvp, pve };
    return CAMPO;
  }
  const percentil = (lista, v) => {
    let lo = 0, hi = lista.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (lista[m] < v) lo = m + 1; else hi = m; }
    return lista.length ? (lo / lista.length) * 100 : 0;
  };
  const { COR } = PvpRegua;
  const FAIXAS = [[97, 'Ótimo', COR.excelente], [85, 'Bom', COR.bom], [55, 'Serve', COR.razoavel], [0, 'Fraco', COR.fraco]];
  const faixa = (pct) => FAIXAS.find(([min]) => pct >= min);

  const NOME_TIPO = { normal: 'Normal', fire: 'Fogo', water: 'Água', grass: 'Planta', electric: 'Elétrico', ice: 'Gelo', fighting: 'Lutador', poison: 'Veneno',
    ground: 'Terra', flying: 'Voador', psychic: 'Psíquico', bug: 'Inseto', rock: 'Pedra', ghost: 'Fantasma', dragon: 'Dragão', dark: 'Sombrio', steel: 'Aço', fairy: 'Fada' };
  const nomesTipos = (l) => l.map((t) => NOME_TIPO[t] || t).join(', ');

  // percentis PvE/PvP de uma ficha (também usados no veredito de calculator.js)
  const nivelPve = (pct) => (pct >= 85 ? 2 : pct >= 55 ? 1 : 0);
  window.usoDe = function (p, R, papel, id) {
    const C = campo();
    const ix = indices(calcStats({ ...p, level: 100 }), R.lado, p.base.spd, p.iv.spd);
    const pve = Math.floor(percentil(C.pve, ix.pve)), regua = reguaPvp(p, R, papel, id);
    return { pve, nPve: nivelPve(pve), nPvp: regua.n, regua };
  };
  // O stat principal do nascimento em cada forma final que ele alcança. Vale a melhor delas, Megas incluídas.
  // Cada forma usa os próprios golpes para o papel, a não ser que o papel tenha sido escolhido à mão.
  function reguaPvp(p, R, papel, id) {
    const medir = (base, rid, nome) => {
      const q = { ...p, base, level: 100 }, st = calcStats(q);
      const r = rid === id ? R : roleOf(q, papel, rid);
      const k = PvpRegua.statDoPapel(r.role, st);
      return { nome, stat: k, valor: st[k], ...(p.legend ? PvpRegua.faixa(Infinity, p.shiny) : PvpRegua.faixa(st[k], p.shiny)) };
    };
    const daForma = (f) => { const r = POKE_BY_ID.get(f.id), b = {}; KEYS.forEach((k, i) => { b[k] = r[2][i]; }); return { ...medir(b, f.id, pretty(r[1])), mega: f.tipo === 'Mega' }; };
    const atual = { ...medir(p.base, id, POKE_BY_ID.has(id) ? pretty(POKE_BY_ID.get(id)[1]) : ''), atual: true };
    const formas = (window.formasAlcancaveis ? window.formasAlcancaveis(id) : []).filter((f) => POKE_BY_ID.has(f.id)).map(daForma);
    const maior = (l) => l.reduce((a, b) => (b.valor > a.valor ? b : a));
    const megas = formas.filter((f) => f.mega), finais = formas.filter((f) => !f.mega);
    if (!finais.length) finais.push(atual);
    const melhor = maior([...megas, ...finais]);
    return { ...melhor, semMega: melhor.mega ? maior(finais) : null };
  }
  function desenhar(o) {
    const p = o.p;
    const tipos = (cur.types || []).map((t) => String(t).toLowerCase());
    const lado = o.R.lado, G = o.U.regua;
    const C = campo();
    // o espécime no Nv 100 (comparação justa com o campo) e o nascimento médio da mesma espécie (quanto o nascimento rende)
    const ix = indices(calcStats({ ...p, level: 100 }), lado, p.base.spd, p.iv.spd);
    const baseEf = {}; KEYS.forEach((k) => { baseEf[k] = p.base[k] + p.refine[k]; });
    const med = indices(statsMedios(baseEf), lado, p.base.spd, IV_MEDIO);
    const pPvp = Math.floor(percentil(C.pvp, ix.pvp)), pPve = Math.floor(percentil(C.pve, ix.pve));
    const [, fPve, cPve] = faixa(pPve);

    // manchete: onde ele rende mais
    let titulo, sub;
    const bomPvp = G.n === 2, bomPve = pPve >= 85;
    if (bomPvp && bomPve) { titulo = 'Bom nos dois'; sub = 'Serve para lutar contra jogadores e para caçar.'; }
    else if (bomPvp) { titulo = 'Melhor no PvP'; sub = `${LABEL[G.stat]} de ${fi(G.valor)}: passa na régua do PvP; para caçar há opções melhores.`; }
    else if (bomPve) { titulo = 'Melhor no PvE'; sub = 'Bate forte: rende na hunt e no boss, mas o stat principal fica abaixo do bom para o PvP.'; }
    else if (G.n || pPve >= 55) { titulo = 'Uso limitado'; sub = G.n && pPve >= 55 ? 'Serve de reserva no PvP e na hunt.' : G.n ? 'Serve de reserva no PvP; para caçar há opções melhores.' : 'Serve para caçar enquanto não aparece coisa melhor; no PvP fica para trás.'; }
    else { titulo = 'Fraco nos dois'; sub = 'Nem a espécie nem o nascimento ajudam: bom para oferenda ou venda.'; }

    // ---------- PvP ----------
    const pvp = [];
    const ganho = (a, b) => `×${f(a / b, 2)}`;
    const linhaForma = (x) => `${x.nome ? esc(x.nome) : 'nesta forma'}, <b>${LABEL[x.stat]} ${fi(x.valor)}</b>`;
    pvp.push(p.legend ? `Lendário/Mítico fica fora das faixas: conta sempre como o nível máximo (${linhaForma(G)}).`
      : `Stat principal na última evolução: ${linhaForma(G)}${G.semMega ? `. Sem a Mega: ${linhaForma(G.semMega)} (${G.semMega.faixa})` : ''}.`);
    const lim = PvpRegua.faixas(p.shiny), prox = lim.filter(([m]) => m > G.valor).pop();
    if (!p.legend && prox) pvp.push(`Faltam ${fi(prox[0] - G.valor)} de ${LABEL[G.stat]} para "${prox[1]}" (${prox[0]}).${!p.shiny && p.pot < 5 && G.n === 0 ? ' Sem ser shiny, quase só P5 passa de 450; no PvP ele enfrenta P5 e shiny.' : ''}`);
    pvp.push(`Na conta de duelo (dano por segundo × HP efetivo), ${G.atual ? 'ele' : 'a forma atual'} é mais forte que ${f(pPvp, 0)}% dos pokémon em forma final que a captura entrega.`);
    pvp.push(`O nascimento rende ${ganho(ix.pvp, med.pvp)} o de um nascimento médio desta espécie.`);
    if (p.level > 150) {
      const arena = W.nivelArena(p.level, 0.45);
      pvp.push(`Nv ${fi(p.level)} luta como <b>Nv ${fi(arena)}</b> no PvP Ranqueado, ginásio e campeonatos, e como Nv 150 no Showdown: acima do 150, dobrar o nível rende só +37%, então qualidade, potência, IV e refino decidem.`);
    } else pvp.push('Até o Nv 150 o nível conta inteiro em todas as arenas.');
    if (tipos.length) {
      const fracos = [], resiste = [], imune = [];
      W.TIPOS.forEach((t) => { const e = W.efetividade(t, tipos); if (e === 0) imune.push(t); else if (e > 1) fracos.push(e >= 4 ? `${NOME_TIPO[t]} (×4)` : NOME_TIPO[t]); else if (e < 1) resiste.push(t); });
      pvp.push(`Defesa por tipo (sem a amplificação da hunt): fraco a ${fracos.length ? fracos.join(', ') : 'nada'}; resiste a ${resiste.length ? nomesTipos(resiste) : 'nada'}${imune.length ? `; imune a ${nomesTipos(imune)}` : ''}.`);
    }
    const desc = potencialSpeed(p.base.spd) * p.iv.spd / 32;
    pvp.push(`Recarga dos golpes −${f(desc, 2)}% (Speed base ${p.base.spd}, IV de SPD ${p.iv.spd}); a Investida sai a cada ${f(Math.max(0.4, 2 - 0.01 * p.iv.spd), 2)} s.`);
    // onde ele pode entrar
    const outland = W.ehOutland(cur.id);
    const proibAmador = [p.shiny && 'shiny', p.pot === 5 && 'P5', p.legend && 'lendário/mítico'].filter(Boolean);
    const proibShow = [...proibAmador, outland && 'variante de Outland'].filter(Boolean);
    const onde = [['PvP Ranqueado', true, ''], ['Campeonato Mundial', true, ''],
      ['Campeonato Amador', !proibAmador.length, proibAmador.join(', ')],
      ['Showdown', !proibShow.length, proibShow.length ? proibShow.join(', ') : 'nível até 150; não pode ter Z-Move nem TM AoE']];
    if (tipos.length) onde.push([`Ginásios de ${nomesTipos(tipos)}`, true, 'time só do tipo, sem espécie repetida']);
    const ondeHtml = onde.map(([n, ok, obs]) => `<span class="uso-tag ${ok ? 'sim' : 'nao'}">${ic(ok ? 'check' : 'x')}${n}${obs ? `<small>${ok ? obs : 'não entra: ' + obs}</small>` : ''}</span>`).join('');

    // ---------- PvE ----------
    const pve = [];
    pve.push(`Mais forte que <b>${f(pPve, 0)}%</b> dos pokémon em forma final que a captura entrega, no mesmo nível (derrubar rápido pesa mais que aguentar).`);
    pve.push(`O nascimento rende ${ganho(ix.pve, med.pve)} o de um nascimento médio desta espécie. Na hunt o nível conta inteiro: treinar sobe tudo.`);
    if (tipos.length) {
      const alvos = W.TIPOS.filter((d) => tipos.some((t) => W.efetividade(t, [d]) > 1));
      pve.push(`Golpes do próprio tipo (STAB ×1,5) acertam super efetivo em ${alvos.length ? nomesTipos(alvos) : 'nenhum tipo'}: na hunt e no boss isso vira ×2,5 (×5,5 no dobro). Escolha hunts desses tipos, e fuja das que resistem (×0,33).`);
    }
    pve.push(`Ataca pelo lado ${lado === 'elemental' ? 'especial (Sp.ATK)' : 'físico (ATK)'}; a Investida é sempre física (ATK). Z-Move e TM AoE (que mudam muito a hunt) não entram na conta.`);
    if (tipos.length) pve.push(`Liderar o ginásio de ${nomesTipos(tipos)} dá +25% de dano na hunt e no boss para os pokémon do tipo. Nos Dias Sazonais do tipo dele, bate ×2 na hunt.`);
    if (p.legend) pve.push('Lendário/Mítico: ×4 em tudo. Nenhuma hunt tem lendário, e a Arena Mística é a única fonte.');

    const legenda = (lista, un = '') => lista.map(([min, nome, ...r], i, l) => `<b style="color:${r.pop()}">${nome}</b> ${min ? `≥ ${min}` : `&lt; ${l[i - 1][0]}`}${un}`).join(' · ');
    const bloco = (titulo, icone, pct, numero, faixaTxt, cor, linhas, extra = '') => `<div class="uso-col" style="--uso:${cor}">
      <div class="uso-top">${ic(icone)}<b>${titulo}</b><span class="uso-nota">${faixaTxt}<small>${numero}</small></span></div>
      <div class="uso-barra"><i style="width:${Math.max(2, pct)}%"></i></div>
      <ul>${linhas.map((l) => `<li>${l}</li>`).join('')}</ul>${extra}</div>`;
    box.innerHTML = `<div class="uso-head"><b>${titulo}</b><span>${sub}</span></div>
      <div class="uso-grid">
        ${bloco('PvP · ranqueado, ginásio e torneios', 'sword', p.legend ? 100 : Math.min(100, G.valor / lim[0][0] * 100), `${LABEL[G.stat]} ${fi(G.valor)}`, G.faixa, G.cor, pvp, `<div class="uso-onde">${ondeHtml}</div>`)}
        ${bloco('PvE · hunt e boss', 'map', pPve, `${f(pPve, 0)}%`, fPve, cPve, pve)}
      </div>
      <div class="note"><b>PvP</b>, pelo stat principal (ATK se é físico, Sp.ATK se é especial, o maior entre HP, DEF e Sp.DEF se é de defesa), sem contar o nível. Não shiny: ${legenda(PvpRegua.faixas(false))}. Shiny: ${legenda(PvpRegua.faixas(true))}. Lendário: sempre Excelente.</div>
      <div class="note"><b>PvE</b>, comparado com os pokémon em forma final (sem lendários) como a captura os entrega: qualidade, IV e potência sorteados pelas chances da Wiki, todos no mesmo nível. ${legenda(FAIXAS, '%')}. É uma estimativa pelos stats: golpes, Z-Move, TM AoE, Mega e a ordem do time também decidem.</div>`;
  }

  const anterior = window.extrasAfterRender;
  window.extrasAfterRender = function (o) {
    if (typeof anterior === 'function') anterior(o);
    try { desenhar(o); } catch (e) { box.innerHTML = '<div class="note">Não consegui avaliar PvP × PvE desta ficha.</div>'; }
  };
})();
