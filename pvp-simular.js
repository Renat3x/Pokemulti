// PvP > Simular luta: roda o motor (pvp-luta.js) 200 vezes com o seu lado e o adversário nas casas de agora e mostra a chance de vitória,
// o que cada pokémon faz e uma das lutas golpe a golpe, no tabuleiro.
// Seu lado: a ficha exata da conta (window.__pimPvpLuta, webview-preload.js: stats no nível de arena, golpes, Z-Move da TM, IV de Speed e
// passiva). Adversário: só a espécie e o nível são conhecidos; os stats saem da força típica do Ranqueado, medida em 700 lutas do
// tracker (o HP de combate é ~2,7× o da espécie com IV 28, ~7,5× no shiny). Só conta: nada aqui fala com o jogo.
(() => {
  'use strict';
  const PL = window.PvpLuta;
  const W = window.PokeWiki;
  const M = window.Mercado;
  const botao = document.getElementById('pv-simular');
  if (!PL || !W || !M || !botao) return;
  PL.usarTabela((t, defs) => W.efetividade(t, defs));
  const tela = () => window.PvpTela;

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => Math.round(Number(n) || 0).toLocaleString('pt-BR');
  const mil = (n) => (n >= 1e6 ? `${(n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi` : n >= 1e4 ? `${(n / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : fmt(n));
  const pc = (x) => `${Math.round(x * 100)}%`;
  const seg = (ms) => `${(ms / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s`;
  const ler = (k, p) => { try { return JSON.parse(localStorage.getItem(k) || 'null') ?? p; } catch (_) { return p; } };
  const gravar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) { /* fica na memória */ } };

  const VEZES = 200;
  // a força típica do Ranqueado (HP de combate ÷ (base + 2 × 28) × nível de arena / 100), mediana de 7.000 pokémon do tracker
  const FORCA = { comum: 2.714, shiny: 7.547, lendario: 2 };
  const Q_OUTROS = 0.941;   // os outros stats pesam a qualidade com 0,8 em vez de 0,95
  const Z_ADV = 0.4;        // ~4 em 10 pokémon do Ranqueado usam Z-Move
  const PAS_APP = { rocky_helmet: 'rocky', rain_dance: 'rain', intimidate: 'intim', iron_defense: 'iron', paralyze: 'para', leech_seed: 'leech', confusion: 'conf', rock_smash: 'smash', whirlwind: 'whirl', assurance: 'assur' };
  const textoPas = (id) => { const x = window.PVP_PASSIVAS && window.PVP_PASSIVAS.P[PAS_APP[id] || id]; return x ? x.efeito : ''; };
  const DOT_COR = { burn: '#ff9a4d', poison: '#c77dff', leech_seed: '#4ad991', rocky_helmet: '#c9b98a', assurance: '#b9a3ff', whirlwind: '#9fd3ff', charm: '#ff8fc8' };
  // a cor de cada passiva no efeito de ativação (o anel que se abre em volta de quem ativou e o arco até o alvo)
  const PAS_COR = { ...DOT_COR, rain_dance: '#5ab8ff', swarm: '#b5d94a', intimidate: '#ff6b6b', iron_defense: '#cfd8e3', freeze: '#9ff0ff',
    paralyze: '#ffe14d', dig: '#d9a066', confusion: '#ff7de9', fear: '#9b7bff', rock_smash: '#e0a86b', recover: '#7dffb0' };
  const PAS_MS = 1000;   // quanto tempo o efeito de uma passiva fica na tela (o dos golpes é 650 ms)

  // ---------- montar a luta ----------
  function golpes(lst) { return (lst || []).map(([nome, tipo, cat, power, cd, learn]) => ({ nome, tipo, cat, power, cd, learn })); }
  // forca: a força fixa do modo nivelado (a média do seu time); sem ela, a típica do Ranqueado, com shiny e lendário
  function statsEstimados(e, nivel, shiny, forca) {
    const b = e.bases;
    const f = forca || (shiny ? FORCA.shiny : FORCA.comum) * (e.lendario ? FORCA.lendario : 1);
    const hp = Math.max(1, Math.round(((b[0] + 56) * PL.nivelDeArena(nivel)) / 100 * f));
    const st = (k) => Math.max(1, Math.round(((b[k] + 56) / (b[0] + 56)) * hp * Q_OUTROS));
    return { hp, atk: st(1), def: st(2), spAtk: st(3), spDef: st(4), speed: st(5) };
  }
  function montarEntrada(d, fichas, nivelPadrao, nivelado) {
    const especies = new Map(fichas.especies.map((e) => [e.id, e]));
    // avisos por lado; o mesmo problema em vários pokémon vira uma linha só ("Charizard e Gengar: …")
    const avisos = [];
    const aviso = (lado, nome, txt) => { const a = avisos.find((x) => x.lado === lado && x.txt === txt); if (!a) avisos.push({ lado, nomes: [nome], txt }); else if (!a.nomes.includes(nome)) a.nomes.push(nome); };
    const meus = [];
    d.meus.forEach((m, i) => {
      const f = fichas.meus[i];
      if (!f || f.erro) { aviso('meu', m.nome, `${(f && f.erro) || 'A conta não mandou os dados.'} Não entra na luta.`); return; }
      let stats = f.stats;
      if (!stats) {
        const e = especies.get(f.id);
        if (!e) { aviso('meu', m.nome, 'A conta não mandou os dados. Não entra na luta.'); return; }
        stats = statsEstimados(e, f.nivel, f.shiny);
        aviso('meu', m.nome, 'A conta não mandou os IVs: stats estimados pela espécie e pelo nível.');
      }
      meus.push({ nome: f.nome, id: f.id, shiny: f.shiny, tipos: f.tipos, nivel: f.nivel, stats, golpes: golpes(f.golpes), z: f.z, alc: f.alc, casa: m.casa, baseSpeed: f.baseSpeed, ivSpeed: f.ivSpeed, passiva: f.passiva, bst: f.bst });
    });
    // nivelado: cada adversário com o nível de um dos seus (na ordem do time), a força média do seu time (HP de combate ÷ o da espécie
    // com IV 28) e o Z-Move na mesma proporção que o seu time tem
    let niveis = null, forca = 0, zChance = Z_ADV;
    if (nivelado && meus.length) {
      niveis = meus.map((u) => u.nivel);
      const fs = meus.map((u) => { const e = especies.get(u.id); return e ? u.stats.hp / (((e.bases[0] + 56) * PL.nivelDeArena(u.nivel)) / 100) : 0; }).filter((x) => x > 0);
      forca = fs.length ? fs.reduce((s, x) => s + x, 0) / fs.length : FORCA.comum;
      zChance = meus.filter((u) => u.z).length / meus.length;
    }
    const deles = [];
    const fichasFora = new Map((fichas.deles || []).filter((f) => f && !f.erro && f.stats).map((f) => [f.uid, f]));
    d.adv.forEach((p, k) => {
      // pokémon de fora: a ficha exata (stats pelas contas do jogo, Z-Move e IV de Speed escolhidos), também no modo nivelado
      const ff = p.fora ? fichasFora.get(p.fora) : null;
      if (ff) { deles.push({ nome: ff.nome, id: ff.id, shiny: ff.shiny, tipos: ff.tipos, nivel: ff.nivel, semNivel: false, nivelado: false, fora: true, stats: ff.stats, golpes: golpes(ff.golpes), z: ff.z, alc: ff.alc, casa: p.casa, baseSpeed: ff.baseSpeed, ivSpeed: ff.ivSpeed, passiva: ff.passiva, bst: ff.bst }); return; }
      const e = especies.get(p.id);
      if (!e) { aviso('adv', p.nome, 'A conta não conhece a espécie. Não entra na luta.'); return; }
      if (p.fora) aviso('adv', p.nome, 'Pokémon de fora sem os status montados (a conta não calculou): stats estimados pela força do Ranqueado.');
      const nivel = niveis ? niveis[k % niveis.length] : p.nivel || nivelPadrao;
      deles.push({ nome: e.nome, id: p.id, shiny: niveis ? false : p.shiny, tipos: e.tipos, nivel, semNivel: !niveis && !p.nivel, nivelado: !!niveis, stats: statsEstimados(e, nivel, p.shiny, forca), golpes: golpes(e.golpes), z: null, zChance, alc: e.alc, casa: p.casa, baseSpeed: e.bases[5], ivSpeed: 28, passiva: e.passiva, bst: e.bst });
    });
    return { entrada: [meus, deles], avisos, forca };
  }
  // o que não se sabe do adversário, sorteado a cada luta como aparece nas lutas reais: o IV de Speed, que dá o ritmo (750 ms em 73%;
  // destes, Investida a cada 1,75 s em 60%), e o Z-Move (4 em 10, do 1º tipo dele). O seu lado usa o IV de Speed da conta.
  function variar(ent, k) {
    let s = ((k + 1) * 2654435761) >>> 0;
    const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    return ent.map((time, lado) => (lado === 0 ? time : time.map((u) => {
      if (u.fora) return u;
      const rapido = r() < 0.73;
      const z = r() < (u.zChance ?? Z_ADV) ? { tipo: u.tipos[0], fisico: u.stats.atk > u.stats.spAtk } : u.z;
      return { ...u, z, intervalo: rapido ? 750 : 1000, investidaMs: rapido && r() < 0.6 ? 1750 : 2000 };
    })));
  }

  async function lerFichas(d) {
    const ref = M.refConta(d.conta);
    const nome = M.nomeConta(d.conta);
    if (!ref || !ref.wv || !M.jogando(d.conta)) throw new Error(`${nome} não está jogando agora, e a simulação lê o seu time dentro do jogo. Entre no jogo nessa conta e simule de novo.`);
    const ids = [...new Set([...d.adv.map((p) => p.id), ...d.meus.map((m) => m.id)])];
    const fora = tela() && tela().fora ? tela().fora() : [];
    const advFora = d.adv.filter((p) => p.fora).map((p) => p.fora);
    const cmd = `window.__pimPvpLuta ? window.__pimPvpLuta(${JSON.stringify(d.meus.map((m) => m.uid))}, ${JSON.stringify(ids)}, ${JSON.stringify(fora)}, ${JSON.stringify(advFora)}) : ""`;
    const txt = await Promise.race([ref.wv.executeJavaScript(cmd), new Promise((ok) => setTimeout(() => ok('tempo'), 20000))]);
    if (txt === 'tempo') throw new Error(`${nome} demorou mais de 20 segundos para responder (o jogo pode estar carregando). Espere a hunt aparecer e simule de novo.`);
    if (!txt) throw new Error(`${nome} ainda não tem o leitor da simulação, que entra quando a conta carrega. Recarregue a conta (F5 dentro dela) e simule de novo.`);
    const f = JSON.parse(txt);
    if (!f.ok) throw new Error(`Não deu para ler o time em ${nome}${f.motivo ? `: ${f.motivo}` : ''}. Abra a conta no Jogo, espere a hunt carregar e simule de novo.`);
    return f;
  }

  // ---------- a janela ----------
  let aberta = null;
  function abrir() {
    if (aberta) return;
    const T = tela();
    if (!T) return;
    const antes = document.activeElement;
    const d = T.luta();
    const dlg = document.createElement('dialog');
    dlg.className = 'pim-dialogo pv-sim';
    dlg.setAttribute('aria-labelledby', 'pv-sim-tit');
    const semNivel = d.adv.some((p) => !p.nivel);
    const nivelMeu = d.meus.length ? Math.round(d.meus.reduce((s, m) => s + (m.nivel || 0), 0) / d.meus.length) : 300;
    const st = { pas: ler('pim-pvp-sim-pas', true), nivel: ler('pim-pvp-sim-nivel', 0) || nivelMeu, nivelado: d.balanco === 'nivelado', seed: 12345, res: null, fichas: null, ent: null, replay: null };
    dlg.innerHTML = `<div class="pv-sim-cab"><h3 id="pv-sim-tit">Simular luta</h3><span class="pv-sim-vs">Seu time × ${esc(d.nomeAdv || 'adversário')}</span>
        <button type="button" class="pv-sim-x" data-x="fechar" aria-label="Fechar a simulação"><i class="ic ic-x" aria-hidden="true"></i></button></div>
      <div class="pv-sim-ctl">
        <label class="pv-sim-chk"><input type="checkbox" data-x="pas"${st.pas ? ' checked' : ''} /> Com passivas <small>(Treinamento e Amistoso já; Ranqueado a partir de 29/11)</small></label>
        <span class="pv-sim-nv"><span id="pv-sim-forca-tit">Força do adversário</span><span class="seg pv-sim-forca" role="group" aria-labelledby="pv-sim-forca-tit"><button type="button" data-forca="jogo" aria-pressed="${!st.nivelado}" class="${st.nivelado ? '' : 'on'}" title="O adversário com a força típica do Ranqueado, no nível dele">Ranqueado</button><button type="button" data-forca="nivelado" aria-pressed="${st.nivelado}" class="${st.nivelado ? 'on' : ''}" title="Cada adversário com o nível de um dos seus e a mesma força do seu time: luta equilibrada">Nivelado</button></span></span>
        ${semNivel ? `<label class="pv-sim-nv pv-sim-nivel"${st.nivelado ? ' hidden' : ''}>Nível de quem veio sem nível <input class="pv-campo" type="number" min="1" max="2000" step="1" data-x="nivel" value="${st.nivel}" aria-describedby="pv-sim-nv-dica" /><small id="pv-sim-nv-dica">os 5 do meta e os escolhidos à mão; a luta colada já traz o nível</small></label>` : ''}
        <button type="button" class="btn" data-x="denovo"><i class="ic ic-refresh" aria-hidden="true"></i>Simular de novo</button>
      </div>
      <div class="pv-sim-corpo"><div class="pv-sim-res" aria-live="polite"><p class="pv-sim-carregando">Lendo o seu time em ${esc(d.conta >= 0 ? M.nomeConta(d.conta) : 'a conta')}…</p></div><div class="pv-sim-replay"></div></div>`;
    document.body.appendChild(dlg);
    aberta = dlg;
    const res = dlg.querySelector('.pv-sim-res');
    const rep = dlg.querySelector('.pv-sim-replay');
    dlg.addEventListener('close', () => { if (st.replay) st.replay.parar(); dlg.remove(); aberta = null; if (antes && antes.isConnected) antes.focus(); });
    dlg.addEventListener('click', (e) => {
      if (e.target === dlg) { dlg.close(); return; }
      const x = e.target.closest('[data-x]');
      if (!x) return;
      if (x.dataset.x === 'fechar') dlg.close();
      if (x.dataset.x === 'denovo') { st.seed += 104729; rodar(); }
    });
    dlg.querySelector('.pv-sim-forca').addEventListener('click', (e) => {
      const b = e.target.closest('[data-forca]');
      if (!b || (b.dataset.forca === 'nivelado') === st.nivelado) return;
      st.nivelado = b.dataset.forca === 'nivelado';
      dlg.querySelectorAll('[data-forca]').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
      const nv = dlg.querySelector('.pv-sim-nivel');
      if (nv) nv.hidden = st.nivelado;
      if (tela().balancear) tela().balancear(b.dataset.forca);
      rodar();
    });
    dlg.addEventListener('change', (e) => {
      const x = e.target.closest('[data-x]');
      if (!x) return;
      if (x.dataset.x === 'pas') { st.pas = x.checked; gravar('pim-pvp-sim-pas', st.pas); rodar(); }
      if (x.dataset.x === 'nivel') { const n = Math.round(Number(x.value)); if (n >= 1 && n <= 2000) { st.nivel = n; gravar('pim-pvp-sim-nivel', n); rodar(); } else x.value = st.nivel; }
    });
    dlg.showModal();
    dlg.querySelector('[data-x="fechar"]').focus();

    if (d.conta < 0) { res.innerHTML = '<p class="pv-sim-erro">Escolha a conta da caixa no alto da tela PvP. A simulação lê a ficha exata do seu time nela.</p>'; return; }
    if (!d.meus.length || !d.adv.length) {
      res.innerHTML = `<p class="pv-sim-erro">Ponha pelo menos um pokémon ${!d.meus.length ? 'do seu lado' : ''}${!d.meus.length && !d.adv.length ? ' e um ' : ''}${!d.adv.length ? 'do adversário' : ''} no tabuleiro. O adversário pode vir dos 5 do meta, de uma luta colada do tracker ou escolhido à mão.</p>`;
      return;
    }

    function rodar() {
      if (!st.fichas) return;
      if (st.replay) { st.replay.parar(); st.replay = null; }
      res.innerHTML = '<p class="pv-sim-carregando">Simulando 200 lutas…</p>';
      rep.innerHTML = '';
      setTimeout(() => {
        const { entrada, avisos, forca } = montarEntrada(d, st.fichas, st.nivel, st.nivelado);
        st.forca = forca;
        if (!entrada[0].length || !entrada[1].length) { res.innerHTML = `<p class="pv-sim-erro">${!entrada[0].length && !entrada[1].length ? 'Nenhum dos dois lados' : !entrada[0].length ? 'O seu lado ficou' : 'O adversário ficou'}${!entrada[0].length && !entrada[1].length ? ' tem quem lute' : ' sem ninguém para lutar'}. Veja por quê:</p>${avisosHTML(avisos)}`; return; }
        const t0 = performance.now();
        const r = PL.estimar(entrada, { vezes: VEZES, seed: st.seed, variar, passivas: st.pas });
        st.res = r; st.ent = entrada;
        desenharResultado(res, r, entrada, avisos, st, performance.now() - t0);
        st.replay = criarReplay(rep, r, entrada);
      }, 30);
    }

    // um erro da leitura mostra o que fazer: ir ao Jogo (fecha a simulação) ou ler o time de novo
    const lerTime = () => lerFichas(d).then((f) => { st.fichas = f; rodar(); }).catch((e) => {
      res.innerHTML = `<p class="pv-sim-erro">${esc(e.message || e)}</p><div class="pv-sim-erro-acoes"><button type="button" class="btn pr" data-x="jogo"><i class="ic ic-sword" aria-hidden="true"></i>Ir para o Jogo</button><button type="button" class="btn" data-x="ler">Tentar de novo</button></div>`;
    });
    res.addEventListener('click', (e) => {
      const x = e.target.closest('[data-x]'); if (!x) return;
      e.stopPropagation();
      if (x.dataset.x === 'jogo') { dlg.close(); if (window.livesSetView) window.livesSetView('pokeidle'); }
      if (x.dataset.x === 'ler') { res.innerHTML = `<p class="pv-sim-carregando">Lendo o seu time em ${esc(M.nomeConta(d.conta))}…</p>`; lerTime(); }
    });
    lerTime();

  }

  // os avisos da montagem, separados por lado, numa lista curta
  const nomesJuntos = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} e ${l[l.length - 1]}` : l[0]);
  function avisosHTML(avisos) {
    if (!avisos.length) return '';
    const lado = (k, tit) => { const l = avisos.filter((a) => a.lado === k); return l.length ? `<p class="pv-sim-aviso-lado">${tit}</p><ul>${l.map((a) => `<li><b>${esc(nomesJuntos(a.nomes))}:</b> ${esc(a.txt)}</li>`).join('')}</ul>` : ''; };
    return `<div class="pv-sim-aviso" role="note"><p class="pv-sim-aviso-tit"><i class="ic ic-alert-triangle" aria-hidden="true"></i>Avisos</p>${lado('meu', 'Seu lado')}${lado('adv', 'Adversário')}</div>`;
  }

  // ---------- resultado ----------
  function desenharResultado(alvo, r, entrada, avisos, st, ms) {
    const T = tela();
    const [ch0, ch1] = r.chance;
    const emp = r.empates / r.vezes;
    const lider = ch0 >= ch1 ? 0 : 1;
    const certeza = Math.max(ch0, ch1);
    const quem = lider === 0 ? 'você' : 'o adversário';
    const leitura = certeza >= 0.9 ? `Resultado claro para ${quem}. Nas lutas reais, quando o motor fica tão certo assim, ele acerta umas 85 em 100.`
      : certeza >= 0.7 ? `Vantagem para ${quem}, mas nessa faixa o motor costuma exagerar: nas lutas reais acertou umas 6 em 10.`
        : 'Luta parelha: as casas, a sorte e os stats de verdade do adversário decidem.';
    const linhas = (lado) => entrada[lado].map((u, i) => {
      const x = r.unidades[lado][i];
      const p = u.passiva && st.pas ? PL.PASSIVAS[u.passiva] : null;
      const dano = x.dano + x.danoPas;
      const nv = `Nv ${fmt(u.nivel)}${u.semNivel ? ' (escolhido)' : u.nivelado ? ' (nivelado)' : ''}${u.shiny ? ' · shiny' : ''}`;
      return `<tr><th scope="row"><span class="pv-sim-pk"><img src="${T.sprite(u.id, u.shiny)}" alt="" /><span><b>${esc(u.nome)}${p ? ` <span class="pv-sim-pas" title="${esc(`${p.nome}: ${textoPas(u.passiva)}`)}">${p.ic}</span>` : ''}</b><small>${nv}</small></span></span></th>
        <td title="${x.danoPas >= 1 ? esc(`${fmt(x.dano)} de golpe + ${fmt(x.danoPas)} de passiva`) : ''}">${mil(dano)}</td><td>${mil(x.recebido)}</td>
        <td>${x.cura >= 1 ? mil(x.cura) : '–'}</td><td>${pc(x.caiu)}</td><td>${pc(r.primeiro[lado][i])}</td></tr>`;
    }).join('');
    const tabela = (lado, tit) => `<table class="pv-sim-tab"><caption>${tit}</caption><thead><tr><th scope="col">Pokémon</th><th scope="col" title="Dano médio por luta, de golpe e de passiva">Dano</th><th scope="col" title="Dano médio recebido por luta">Recebe</th><th scope="col" title="Vida média curada por luta (Recover e Leech Seed)">Cura</th><th scope="col" title="Em quantas das lutas ele cai">Cai</th><th scope="col" title="Em quantas das lutas ele é o primeiro a cair">1º a cair</th></tr></thead><tbody>${linhas(lado)}</tbody></table>`;
    const semNivel = entrada[1].filter((u) => u.semNivel).length;
    alvo.innerHTML = `
      <div class="pv-sim-placar">
        <div class="pv-sim-num"><b>${pc(ch0)}</b><span>você ganha</span></div>
        <div class="pv-sim-barra-ch" role="img" aria-label="${esc(`Você ganha ${pc(ch0)}, empata ${pc(emp)}, perde ${pc(ch1)} das ${r.vezes} lutas`)}"><i class="eu" style="width:${ch0 * 100}%"></i><i class="emp" style="width:${emp * 100}%"></i><i class="ele" style="width:${ch1 * 100}%"></i></div>
        <div class="pv-sim-num ele"><b>${pc(ch1)}</b><span>adversário ganha</span></div>
      </div>
      <p class="pv-sim-leitura">${esc(leitura)} Em média, cada luta durou ${seg(r.msMedio)}${r.empates ? `; ${r.empates} das ${r.vezes} empataram` : ''}.${entrada[1].some((u) => u.shiny && !u.fora) ? ' Shiny do adversário conta com ~2,8× os stats de um comum, como nas lutas do tracker.' : ''}</p>
      ${tabela(0, 'Seu lado')}${tabela(1, 'Adversário')}
      ${avisosHTML(avisos)}
      <details class="pv-sim-sup"><summary>O que a simulação supõe</summary><ul>
        <li><b>Seu lado:</b> a ficha exata da conta: stats no nível que o PvP conta, golpes, Z-Move da TM, IV de Speed e passiva.</li>
        <li><b>Adversário:</b> ${st.nivelado
          ? `nivelado com o seu time: cada um com o nível de um dos seus (na ordem do time), a mesma força média do seu time (${(st.forca || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}× a da espécie), sem shiny, e o Z-Move na mesma proporção que o seu time usa. Só muda a espécie, os golpes, os tipos e a passiva: serve para comparar times.`
          : `só a espécie e o nível são conhecidos. Os stats seguem a força típica do Ranqueado (medida em 700 lutas do tracker)${semNivel ? `, no nível ${fmt(st.nivel)} para quem não tem nível` : ''}; o Z-Move entra em 4 de cada 10 lutas.`}</li>
        <li><b>Casas:</b> as do tabuleiro agora. Cada um ataca o inimigo mais perto, anda uma casa por vez até alcançar e usa o golpe de mais dano que estiver pronto.</li>
        <li><b>Ritmo:</b> o intervalo entre ataques (0,75 s ou 1 s) e a Investida (1,75 s ou 2 s) saem do IV de Speed. No seu lado, o IV da conta; no adversário, sorteado como aparece nas lutas do tracker.</li>
        <li><b>Passivas:</b> ${st.pas ? 'ligadas, pela lista e pelas regras de agora do jogo (lidas na conta) e da Wiki de 27/11. Ainda sem conferir em lutas reais: o tracker só mostra o Ranqueado, que ganha passivas em 29/11.' : 'desligadas, como no Ranqueado até 28/11 e no Mundial de 30/11.'}</li>
        <li><b>Acerto:</b> com a ficha exata do seu lado, acertou o vencedor em 72 de cada 100 lutas reais do tracker (sem passivas).</li>
      </ul><p class="pv-sim-rodape">${r.vezes} lutas em ${fmt(ms)} ms.</p></details>`;
  }

  // ---------- replay ----------
  const C = 40;                       // lado de uma casa, em px
  const X0 = 11, Y0 = 8;              // canto do tabuleiro (casas 11–18 × 8–17)
  const LARG = 8 * C, ALT = 10 * C;
  const px = (cx) => (cx - X0) * C + C / 2;
  const py = (cy) => (cy - Y0) * C + C / 2;
  const VEL = [0.25, 0.5, 1, 2];
  const velTxt = (v) => `${String(v).replace('.', ',')}×`;

  function criarReplay(alvo, r, entrada) {
    const T = tela();
    const lutas = [0, 1, -1].filter((v) => r.exemplos[v]).map((v) => ({ v, luta: r.exemplos[v] }));
    if (!lutas.length) return null;
    const rot = { 0: 'uma vitória sua', 1: 'uma derrota', '-1': 'um empate' };
    let atual = lutas.find((x) => x.luta === r.exemplo) || lutas[0];
    let t = 0, vel = 1, tocando = false, quadro = 0, ultimo = 0;
    alvo.innerHTML = `<div class="pv-sim-rep-cab"><b>Uma das lutas, golpe a golpe</b>${lutas.length > 1 ? `<div class="seg pv-sim-qual" role="group" aria-label="Qual luta ver">${lutas.map((x) => `<button type="button" data-luta="${x.v}" aria-pressed="${x === atual}" class="${x === atual ? 'on' : ''}">${x.v === 0 ? 'Vitória' : x.v === 1 ? 'Derrota' : 'Empate'}</button>`).join('')}</div>` : ''}</div>
      <div class="pv-sim-palco"><svg class="pv-sim-svg" viewBox="-4 -4 ${LARG + 8} ${ALT + 8}" role="img" aria-label="Tabuleiro da luta simulada: em cima o adversário, embaixo o seu lado"></svg><div class="pv-sim-fim" hidden></div></div>
      <div class="pv-sim-tl">
        <button type="button" class="btn pv-mini" data-r="tocar" aria-label="Tocar"><i class="ic ic-player-play" aria-hidden="true"></i><span>Tocar</span></button>
        <input type="range" class="pv-sim-tempo" min="0" max="1000" value="0" step="1" aria-label="Momento da luta" />
        <span class="pv-sim-hora" aria-hidden="true"></span>
        <div class="seg pv-sim-vel" role="group" aria-label="Velocidade">${VEL.map((v) => `<button type="button" data-vel="${v}" aria-pressed="${v === vel}" class="${v === vel ? 'on' : ''}">${velTxt(v)}</button>`).join('')}</div>
      </div>
      <ol class="pv-sim-log" tabindex="0" aria-label="Golpes e acontecimentos da luta, do primeiro ao de agora"></ol>`;
    const svg = alvo.querySelector('svg');
    const fim = alvo.querySelector('.pv-sim-fim');
    const barra = alvo.querySelector('.pv-sim-tempo');
    const hora = alvo.querySelector('.pv-sim-hora');
    const log = alvo.querySelector('.pv-sim-log');
    const bTocar = alvo.querySelector('[data-r="tocar"]');
    const NS = 'http://www.w3.org/2000/svg';
    const el = (n, a, pai) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); if (pai) pai.appendChild(e); return e; };

    // o chão: as 30 casas de cada lado
    const chao = el('g', { class: 'pv-sim-chao' }, svg);
    for (const k of PL.PISO) { const [cx, cy] = k.split(',').map(Number); el('rect', { x: (cx - X0) * C + 1, y: (cy - Y0) * C + 1, width: C - 2, height: C - 2, rx: 5, class: cy >= 13 ? 'meu' : 'dele' }, chao); }
    el('line', { x1: 0, x2: LARG, y1: 5 * C, y2: 5 * C, class: 'pv-sim-meio' }, svg);
    const camFx = el('g', {}, svg);
    const camUn = el('g', {}, svg);
    const camTxt = el('g', {}, svg);

    let U = [], ev = [], evLog = [], noLog = 0, passos = [], fimMs = 0, nomes = {};
    function carregar(x) {
      const luta = x.luta;
      ev = luta.eventos.slice().sort((a, b) => a.t - b.t);
      evLog = ev.filter((e) => e.k !== 'empurra');
      noLog = 0; log.innerHTML = '';
      passos = luta.passos.slice().sort((a, b) => a[0] - b[0]);
      fimMs = luta.ms;
      camUn.innerHTML = '';
      nomes = {};
      U = luta.unidades.map((u) => {
        const ent = entrada[u.lado][u.i];
        nomes[`${u.lado}-${u.i}`] = u.nome;
        const g = el('g', { class: `pv-sim-un ${u.lado ? 'dele' : 'meu'}` }, camUn);
        el('circle', { r: C / 2 - 3, class: 'anel' }, g);
        const img = el('image', { href: T.sprite(ent.id, ent.shiny), x: -16, y: -19, width: 32, height: 32 }, g);
        img.setAttribute('preserveAspectRatio', 'xMidYMid meet');
        el('rect', { x: -19, y: 15, width: 38, height: 6, rx: 3, class: 'vida-f' }, g);
        const barraVida = el('rect', { x: -19, y: 15, width: 38, height: 6, rx: 3, class: 'vida' }, g);
        const numVida = el('text', { x: 0, y: 31, class: 'vida-n' }, g);
        const tit = el('title', {}, g);
        return { ...u, g, barraVida, numVida, tit, max: u.vida, chave: `${u.lado}-${u.i}` };
      });
      t = 0; fim.hidden = true;
      barra.max = String(fimMs);
      desenhar();
    }

    function estado(tq) {
      const s = new Map(U.map((u) => [u.chave, { cx: u.cx, cy: u.cy, de: null, tm: -1e9, hp: u.max, vivo: true }]));
      for (const [tp, l, i, cx, cy] of passos) { if (tp > tq) break; const x = s.get(`${l}-${i}`); x.de = { cx: x.cx, cy: x.cy }; x.cx = cx; x.cy = cy; x.tm = tp; }
      for (const e of ev) {
        if (e.t > tq) break;
        if (e.hp != null && e.al != null) s.get(`${e.al}-${e.ai}`).hp = e.hp;
        if (e.k === 'cai') s.get(`${e.l}-${e.i}`).vivo = false;
      }
      return s;
    }
    const posDe = (x, tq) => {
      const k = x.de ? Math.min(1, (tq - x.tm) / 220) : 1;
      const cx = x.de ? x.de.cx + (x.cx - x.de.cx) * k : x.cx;
      const cy = x.de ? x.de.cy + (x.cy - x.de.cy) * k : x.cy;
      return { x: px(cx), y: py(cy) };
    };
    const nomeDe = (l, i) => nomes[`${l}-${i}`] || '?';
    function frase(e) {
      const a = nomeDe(e.l, e.i);
      const al = e.al != null ? nomeDe(e.al, e.ai) : '';
      const p = e.nome && PL.PASSIVAS[e.nome];
      switch (e.k) {
        case 'golpe': return `${a} usou ${e.nome} em ${al}: ${fmt(e.dano)}${e.ef >= 250 ? ' (super efetivo)' : e.ef > 0 && e.ef < 100 ? ' (pouco efetivo)' : e.ef === 0 ? ' (sem efeito)' : ''}`;
        case 'pas': return `${p ? `${p.ic} ${p.nome}` : e.nome} de ${a}${al && al !== a ? ` em ${al}` : ''}`;
        case 'dot': return `${p ? p.ic : ''} ${al} perdeu ${fmt(e.dano)} (${p ? p.nome : e.nome})`;
        case 'cura': return `${p ? p.ic : '💚'} ${al} recuperou ${fmt(e.cura)}`;
        case 'esquiva': return `🕳️ ${al} desviou de ${e.nome}`;
        case 'falha': return `🌩️ ${a} falhou (paralisado)`;
        case 'confuso': return `💫 ${a}, confuso, acertou ${al}`;
        case 'empurra': return `${a} foi empurrado`;
        case 'cai': return `${a} caiu`;
        default: return '';
      }
    }

    // passiva ativada: dois anéis na cor dela se abrem em volta de quem ativou, o nome sobe acima dele e, se o alvo for outro, um arco
    // tracejado leva uma bolinha até o alvo, que pisca com o ícone. k vai de 0 (agora) a 1 (some).
    function efeitoPassiva(e, a, d, k) {
      const p = PL.PASSIVAS[e.nome];
      const cor = PAS_COR[e.nome] || '#ffc24d';
      const op = Math.max(0, 1 - k);
      const ease = 1 - (1 - Math.min(1, k * 1.4)) ** 3;
      for (const atraso of [0, 0.25]) {
        const kk = Math.max(0, Math.min(1, (k - atraso) / 0.75));
        if (kk <= 0 || kk >= 1) continue;
        el('circle', { cx: a.x, cy: a.y, r: 17 + kk * 20, class: 'pv-sim-pas-anel', stroke: cor, opacity: String((1 - kk) * 0.9) }, camFx);
      }
      el('circle', { cx: a.x, cy: a.y, r: 18, class: 'pv-sim-pas-brilho', fill: cor, opacity: String(op * 0.28) }, camFx);
      const outro = d.x !== a.x || d.y !== a.y;
      if (outro) {
        const mx = (a.x + d.x) / 2, my = (a.y + d.y) / 2 - Math.max(18, Math.hypot(d.x - a.x, d.y - a.y) * 0.35);
        el('path', { d: `M${a.x} ${a.y} Q${mx} ${my} ${d.x} ${d.y}`, class: 'pv-sim-pas-arco', stroke: cor, opacity: String(op) }, camFx);
        const q = ease, bx = (1 - q) ** 2 * a.x + 2 * (1 - q) * q * mx + q * q * d.x, by = (1 - q) ** 2 * a.y + 2 * (1 - q) * q * my + q * q * d.y;
        if (k < 0.75) el('circle', { cx: bx, cy: by, r: 4, fill: cor, class: 'pv-sim-pas-bola' }, camFx);
        if (q >= 1) {
          const kd = Math.min(1, (k - 1 / 1.4) / (1 - 1 / 1.4));
          el('circle', { cx: d.x, cy: d.y, r: 17 + kd * 12, class: 'pv-sim-pas-anel', stroke: cor, opacity: String((1 - kd) * 0.9) }, camFx);
          const ic = el('text', { x: d.x, y: d.y - 20 - kd * 8, class: 'pv-sim-n ic', opacity: String(1 - kd) }, camTxt); ic.textContent = p ? p.ic : '✦';
        }
      }
      const nome = el('text', { x: a.x, y: a.y - 24 - ease * 10, class: 'pv-sim-pas-nome', fill: cor, opacity: String(Math.min(1, op * 1.6)) }, camTxt);
      nome.textContent = `${p ? `${p.ic} ` : ''}${p ? p.nome : e.nome}`;
    }

    function desenhar() {
      const s = estado(t);
      for (const u of U) {
        const x = s.get(u.chave);
        const p = posDe(x, t);
        u.g.setAttribute('transform', `translate(${p.x} ${p.y})`);
        u.g.classList.toggle('caiu', !x.vivo);
        const fr = Math.max(0, Math.min(1, x.hp / u.max));
        u.barraVida.setAttribute('width', String(38 * fr));
        u.barraVida.classList.toggle('media', fr < 0.5 && fr >= 0.25);
        u.barraVida.classList.toggle('baixa', fr < 0.25);
        const hp = Math.max(0, Math.round(x.hp));
        u.numVida.textContent = x.vivo ? mil(hp) : '';
        u.tit.textContent = `${u.nome}${u.lado ? ' (adversário)' : ''}: ${fmt(hp)} de ${fmt(Math.round(u.max))} de vida`;
        u.p = p;
      }
      // golpes e passivas dos últimos 0,6 s: a linha do golpe e os números subindo
      camFx.innerHTML = ''; camTxt.innerHTML = '';
      const pos = (l, i) => U.find((u) => u.lado === l && u.i === i).p;
      const recentes = [];
      for (let k = ev.length - 1; k >= 0; k--) { const e = ev[k]; if (e.t > t) continue; if (e.t < t - PAS_MS) break; if (e.k === 'pas' || e.t >= t - 650) recentes.push(e); }
      for (const e of recentes) {
        if (e.k === 'pas') { efeitoPassiva(e, pos(e.l, e.i), pos(e.al ?? e.l, e.ai ?? e.i), (t - e.t) / PAS_MS); continue; }
        const idade = (t - e.t) / 650;
        const op = String(Math.max(0, 1 - idade));
        const sobe = idade * 16;
        const texto = (alvoP, txt, cls, cor) => { const tx = el('text', { x: alvoP.x, y: alvoP.y - 22 - sobe, class: `pv-sim-n ${cls}`, opacity: op }, camTxt); if (cor) tx.setAttribute('fill', cor); tx.textContent = txt; };
        if (e.k === 'golpe') {
          const a = pos(e.l, e.i), d = pos(e.al, e.ai);
          el('line', { x1: a.x, y1: a.y, x2: d.x, y2: d.y, class: `pv-sim-raio${e.z ? ' z' : ''}${e.inv ? ' inv' : ''}`, stroke: (T.COR && T.COR[e.tipo]) || '#fff', opacity: op }, camFx);
          texto(d, `-${mil(e.dano)}`, `${e.z ? 'z' : ''}${e.ef >= 250 ? ' forte' : e.ef < 100 ? ' fraco' : ''}`);
        } else if (e.k === 'dot') texto(pos(e.al, e.ai), `-${mil(e.dano)}`, 'dot', DOT_COR[e.nome]);
        else if (e.k === 'cura') texto(pos(e.al, e.ai), `+${mil(e.cura)}`, 'cura');
        else if (e.k === 'esquiva') texto(pos(e.al, e.ai), 'Esquivou!', 'aviso');
        else if (e.k === 'falha') texto(pos(e.l, e.i), 'Falhou!', 'aviso');
        else if (e.k === 'confuso') texto(pos(e.l, e.i), 'Confuso!', 'aviso');
      }
      // o registro: tudo até agora, numa caixa de altura fixa com rolagem própria; só acrescenta o que é novo (voltar no tempo refaz) e
      // desce sozinho enquanto você estiver no fim da lista
      let ate = 0;
      while (ate < evLog.length && evLog[ate].t <= t) ate++;
      if (ate < noLog) { log.innerHTML = ''; noLog = 0; }
      if (ate > noLog || !noLog) {
        const noFim = log.scrollHeight - log.scrollTop - log.clientHeight < 24;
        if (!noLog) log.innerHTML = '';
        log.insertAdjacentHTML('beforeend', evLog.slice(noLog, ate).map((e) => `<li class="${e.l === 0 ? 'meu' : 'dele'}${e.k === 'cai' ? ' cai' : ''}"><span>${seg(e.t)}</span>${esc(frase(e))}</li>`).join(''));
        noLog = ate;
        if (!ate) log.innerHTML = '<li class="vazio">A luta começa…</li>';
        if (noFim || ate < 2) log.scrollTop = log.scrollHeight;
      }
      barra.value = String(Math.round(t));
      hora.textContent = `${seg(t)} de ${seg(fimMs)}`;
      if (t >= fimMs) {
        const v = atual.v;
        fim.hidden = false;
        fim.className = `pv-sim-fim ${v === 0 ? 'eu' : v === 1 ? 'ele' : ''}`;
        fim.textContent = v === 0 ? 'Você venceu esta' : v === 1 ? 'O adversário venceu esta' : 'Empate';
      } else fim.hidden = true;
    }

    function tocar(sim) {
      tocando = sim;
      bTocar.querySelector('span').textContent = sim ? 'Pausar' : 'Tocar';
      bTocar.querySelector('i').hidden = sim;
      bTocar.setAttribute('aria-label', sim ? 'Pausar' : 'Tocar');
      cancelAnimationFrame(quadro);
      if (!sim) return;
      if (t >= fimMs) t = 0;
      ultimo = performance.now();
      const passo = (agora) => {
        t = Math.min(fimMs, t + (agora - ultimo) * vel);
        ultimo = agora;
        desenhar();
        if (t >= fimMs) { tocar(false); return; }
        quadro = requestAnimationFrame(passo);
      };
      quadro = requestAnimationFrame(passo);
    }

    bTocar.addEventListener('click', () => tocar(!tocando));
    barra.addEventListener('input', () => { t = Number(barra.value); desenhar(); });
    alvo.addEventListener('click', (e) => {
      const b = e.target.closest('[data-vel]');
      if (b) { vel = Number(b.dataset.vel); alvo.querySelectorAll('[data-vel]').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); }); return; }
      const l = e.target.closest('[data-luta]');
      if (l) {
        atual = lutas.find((x) => String(x.v) === l.dataset.luta) || atual;
        alvo.querySelectorAll('[data-luta]').forEach((x) => { x.classList.toggle('on', x === l); x.setAttribute('aria-pressed', String(x === l)); });
        tocar(false); carregar(atual); tocar(true);
      }
    });
    carregar(atual);
    const quieto = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!quieto) tocar(true);
    return { parar: () => { tocando = false; cancelAnimationFrame(quadro); }, rot };
  }

  botao.addEventListener('click', abrir);
})();
