// PvP > a chance de vitória: roda o motor (pvp-luta.js) centenas de vezes, sozinho, sempre que o tabuleiro muda, e mostra a chance na barra, o
// que cada pokémon faz no painel da análise e, em Ver a luta, uma das lutas animada no próprio tabuleiro (pvp-arena.js).
// Seu lado: a ficha exata da conta (window.__pimPvpLuta, webview-preload.js: stats no nível de arena, golpes, Z-Move da TM, IV de Speed e
// passiva). Adversário: de quem veio do tracker, a vida e o Z-Move de uma luta real; do resto, só a espécie e o nível, e a força típica do
// Ranqueado, medida em lutas do tracker (o HP de combate é ~1,7× o da espécie com IV 28, ~3,6× no shiny). Só conta: nada aqui fala com o jogo.
(() => {
  'use strict';
  const PL = window.PvpLuta;
  const W = window.PokeWiki;
  const M = window.Mercado;
  if (!PL || !W || !M) return;
  PL.usarTabela((t, defs) => W.efetividade(t, defs));
  const tela = () => window.PvpTela;

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => Math.round(Number(n) || 0).toLocaleString('pt-BR');
  const mil = (n) => (n >= 1e6 ? `${(n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi` : n >= 1e4 ? `${(n / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : fmt(n));
  const pc = (x) => `${Math.round(x * 100)}%`;
  const seg = (ms) => `${(ms / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s`;
  const ler = (k, p) => { try { return JSON.parse(localStorage.getItem(k) || 'null') ?? p; } catch (_) { return p; } };
  const gravar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) { /* fica na memória */ } };

  const VEZES = [500, 1000, 5000];   // margem de até 4,4, 3,1 e 1,4 pontos
  // a força típica do Ranqueado (HP de combate ÷ (base + 2 × 28) × nível de arena / 100), mediana de 1.667 pokémon do tracker
  // (lutas de 22 e 23/12/2026; ferramentas/teste-luta/calibrar.mjs)
  const FORCA = { comum: 1.737, shiny: 3.58, lendario: 2 };
  const Q_OUTROS = 0.941;   // os outros stats pesam a qualidade com 0,8 em vez de 0,95
  const PAS_APP = { rocky_helmet: 'rocky', rain_dance: 'rain', intimidate: 'intim', iron_defense: 'iron', paralyze: 'para', leech_seed: 'leech', confusion: 'conf', rock_smash: 'smash', whirlwind: 'whirl', assurance: 'assur' };
  const textoPas = (id) => { const x = window.PVP_PASSIVAS && window.PVP_PASSIVAS.P[PAS_APP[id] || id]; return x ? x.efeito : ''; };
  const DOT_COR = { burn: '#ff9a4d', poison: '#c77dff', leech_seed: '#4ad991', rocky_helmet: '#c9b98a', assurance: '#b9a3ff', whirlwind: '#9fd3ff', charm: '#ff8fc8' };
  // a cor de cada passiva no efeito de ativação (o anel que se abre em volta de quem ativou e o arco até o alvo)
  const PAS_COR = { ...DOT_COR, rain_dance: '#5ab8ff', swarm: '#b5d94a', intimidate: '#ff6b6b', iron_defense: '#cfd8e3', freeze: '#9ff0ff',
    paralyze: '#ffe14d', dig: '#d9a066', confusion: '#ff7de9', fear: '#9b7bff', rock_smash: '#e0a86b', recover: '#7dffb0' };

  // ---------- montar a luta ----------
  function golpes(lst) { return (lst || []).map(([nome, tipo, cat, power, cd, learn]) => ({ nome, tipo, cat, power, cd, learn })); }
  // forca: a força fixa do modo nivelado (a média do seu time); sem ela, a típica do Ranqueado, com shiny e lendário
  // nivel: o de arena
  function statsEstimados(e, nivel, shiny, forca) {
    const b = e.bases;
    const f = forca || (shiny ? FORCA.shiny : FORCA.comum) * (e.lendario ? FORCA.lendario : 1);
    const hp = Math.max(1, Math.round(((b[0] + 56) * nivel) / 100 * f));
    const st = (k) => Math.max(1, Math.round(((b[k] + 56) / (b[0] + 56)) * hp * Q_OUTROS));
    return { hp, atk: st(1), def: st(2), spAtk: st(3), spDef: st(4), speed: st(5) };
  }
  function montarEntrada(d, fichas, nivelPadrao, nivelado) {
    const especies = new Map(fichas.especies.map((e) => [e.id, e]));
    // avisos por lado; o mesmo problema em vários pokémon vira uma linha só ("Charizard e Gengar: …")
    const avisos = [];
    const aviso = (lado, nome, txt) => { const a = avisos.find((x) => x.lado === lado && x.txt === txt); if (!a) avisos.push({ lado, nomes: [nome], txt }); else if (!a.nomes.includes(nome)) a.nomes.push(nome); };
    // só com o que o tracker mostra (vida, Z-Move, nível de arena) ou só com a espécie: o adversário e, no seu lado, o time de outro jogador
    let niveis = null, forca = 0, zChance;   // sem zChance, a proporção do Ranqueado (pvp-luta.js)
    const estimado = (p, k, lado) => {
      const e = especies.get(p.id);
      if (!e) { aviso(lado, p.nome, 'A conta não conhece a espécie. Não entra na luta.'); return null; }
      if (p.fora) aviso(lado, p.nome, 'Pokémon de fora sem os status montados (a conta não calculou): stats estimados pela força do Ranqueado.');
      // o tracker já mostra o nível de arena (nvPvp); o escolhido à mão é o de verdade
      const nivel = niveis ? niveis[k % niveis.length] : p.nivel && p.nvPvp ? p.nivel : PL.nivelDeArena(p.nivel || nivelPadrao);
      // a vida vista no tracker é 18 × o HP de combate: dela sai a força de verdade deste pokémon
      const real = !niveis && p.nvPvp && p.nivel && p.hp > 0;
      const forcaDele = real ? (p.hp / 18) / (((e.bases[0] + 56) * nivel) / 100) : forca;
      return { de: k, nome: e.nome, id: p.id, shiny: niveis ? false : p.shiny, tipos: e.tipos, nivel, nivelReal: PL.nivelReal(nivel), semNivel: !niveis && !p.nivel, nivelado: !!niveis, stats: statsEstimados(e, nivel, p.shiny, forcaDele), ...(real ? { vida: p.hp } : {}), golpes: golpes(e.golpes), z: real && p.z ? { ...p.z, fisico: e.bases[1] > e.bases[3] } : null, zChance, alc: e.alc, casa: p.casa, baseSpeed: e.bases[5], ivSpeed: 28, passiva: e.passiva, bst: e.bst };
    };
    const meus = [];
    d.meus.forEach((m, i) => {
      if (m.visita) { const u = estimado(m, i, 'meu'); if (u) meus.push({ ...u, incerto: true }); return; }
      const f = fichas.meus[i];
      if (!f || f.erro) { aviso('meu', m.nome, `${(f && f.erro) || 'A conta não mandou os dados.'} Não entra na luta.`); return; }
      let stats = f.stats;
      if (!stats) {
        const e = especies.get(f.id);
        if (!e) { aviso('meu', m.nome, 'A conta não mandou os dados. Não entra na luta.'); return; }
        stats = statsEstimados(e, PL.nivelDeArena(f.nivel), f.shiny);
        aviso('meu', m.nome, 'A conta não mandou os IVs: stats estimados pela espécie e pelo nível.');
      }
      meus.push({ de: i, nome: f.nome, id: f.id, shiny: f.shiny, tipos: f.tipos, nivel: PL.nivelDeArena(f.nivel), nivelReal: f.nivel, stats, golpes: golpes(f.golpes), z: f.z, alc: f.alc, casa: m.casa, baseSpeed: f.baseSpeed, ivSpeed: f.ivSpeed, passiva: f.passiva, bst: f.bst });
    });
    // nivelado: cada adversário com o nível de um dos seus (na ordem do time), a força média do seu time (HP de combate ÷ o da espécie
    // com IV 28) e o Z-Move na mesma proporção que o seu time tem
    if (nivelado && meus.length) {
      niveis = meus.map((u) => u.nivel);
      const fs = meus.map((u) => { const e = especies.get(u.id); return e ? u.stats.hp / (((e.bases[0] + 56) * u.nivel) / 100) : 0; }).filter((x) => x > 0);
      forca = fs.length ? fs.reduce((s, x) => s + x, 0) / fs.length : FORCA.comum;
      zChance = meus.filter((u) => u.z).length / meus.length;
    }
    const deles = [];
    const fichasFora = new Map((fichas.deles || []).filter((f) => f && !f.erro && f.stats).map((f) => [f.uid, f]));
    d.adv.forEach((p, k) => {
      // pokémon de fora: a ficha exata (stats pelas contas do jogo, Z-Move e IV de Speed escolhidos), também no modo nivelado
      const ff = p.fora ? fichasFora.get(p.fora) : null;
      if (ff) { deles.push({ de: k, nome: ff.nome, id: ff.id, shiny: ff.shiny, tipos: ff.tipos, nivel: PL.nivelDeArena(ff.nivel), nivelReal: ff.nivel, semNivel: false, nivelado: false, fora: true, stats: ff.stats, golpes: golpes(ff.golpes), z: ff.z, alc: ff.alc, casa: p.casa, baseSpeed: ff.baseSpeed, ivSpeed: ff.ivSpeed, passiva: ff.passiva, bst: ff.bst }); return; }
      // do pódio do Ginásio: a ficha que o jogo mostra. exato: com os IVs, nada nela é sorteado; sem eles, os stats saem do poder e variam
      const fp = p.ficha;
      if (fp && fp.stats) { deles.push({ de: k, nome: fp.nome, id: fp.id, shiny: fp.shiny, tipos: fp.tipos, nivel: PL.nivelDeArena(fp.nivel), nivelReal: fp.nivel, semNivel: false, nivelado: false, ...(fp.est ? { vida: fp.stats.hp * 18 } : { exato: true }), stats: fp.stats, golpes: golpes(fp.golpes), z: fp.z, zChance: 0, alc: fp.alc, casa: p.casa, baseSpeed: fp.baseSpeed, ivSpeed: fp.ivSpeed, passiva: fp.passiva, bst: fp.bst }); return; }
      const u = estimado(p, k, 'adv');
      if (u) deles.push(u);
    });
    return { entrada: [meus, deles], avisos, forca };
  }
  // o nível de verdade médio do seu lado (o do time de outro jogador vem comprimido, do tracker)
  const nivelMedio = (d) => Math.round(d.meus.reduce((s, m) => s + (m.nvPvp ? PL.nivelReal(m.nivel) : m.nivel || 0), 0) / d.meus.length) || 300;
  // ---------- rodar as lutas em segundo plano ----------
  // Divide as lutas em pedaços entre os pvp-worker.js (até 4, e nunca mais que metade dos núcleos) e junta. O resultado não depende da divisão.
  const PEDACO = 50;
  const NUCLEOS = Math.max(1, Math.min(4, Math.floor((navigator.hardwareConcurrency || 2) / 2)));
  const TAB = PL.tabelaPura(W.efetividade, W.TIPOS || []);
  // devolve { fim: promessa do resultado (null se cancelada), cancelar }
  function rodarLutas(entrada, { vezes, seed, passivas }, aoAndar) {
    const fila = [];
    for (let de = 0; de < vezes; de += PEDACO) fila.push({ vezes: Math.min(PEDACO, vezes - de), de, seed, passivas, variar: true });
    const partes = [];
    const trabalhadores = [];
    let parou = false, feitas = 0, resolver, rejeitar;
    const fim = new Promise((ok, erro) => { resolver = ok; rejeitar = erro; });
    const fechar = () => { parou = true; trabalhadores.forEach((w) => w.terminate()); };
    const guardar = (p) => { partes.push(p); feitas += p.vezes; if (aoAndar) aoAndar(feitas, vezes); if (feitas >= vezes) { fechar(); resolver(PL.juntar(partes)); } };
    // sem worker (não deveria acontecer): roda aqui, em pedaços pequenos, para a tela continuar respondendo
    const aqui = () => { if (parou) return; const o = fila.shift(); if (!o) return; try { guardar(PL.estimar(entrada, o)); } catch (e) { fechar(); rejeitar(e); return; } setTimeout(aqui, 0); };
    let semWorker = false;
    const cair = (o) => { if (parou) return; if (o) fila.push(o); if (semWorker) return; semWorker = true; trabalhadores.forEach((w) => { if (w.atual && w.atual !== o) fila.push(w.atual); w.terminate(); }); aqui(); };
    try {
      for (let k = 0; k < Math.min(NUCLEOS, fila.length); k++) {
        const w = new Worker('pvp-worker.js');
        const mais = () => { w.atual = fila.shift() || null; if (w.atual) w.postMessage({ id: w.atual.de, tabela: TAB, entrada, opcoes: w.atual }); };
        w.onmessage = (e) => { if (parou || semWorker) return; if (e.data.erro) { fechar(); rejeitar(new Error(e.data.erro)); return; } w.atual = null; guardar(e.data.parte); if (!parou) mais(); };
        w.onerror = (e) => { e.preventDefault(); const o = w.atual; w.atual = null; cair(o); };
        trabalhadores.push(w);
        mais();
      }
    } catch (_) { cair(null); }
    return { fim, cancelar: () => { if (parou) return; fechar(); resolver(null); } };
  }

  // um grupo de workers para muitas contas pequenas (pvp-estrategia.js). avaliar(tarefas) devolve os resultados na ordem, ou null se fechado
  function criarGrupo(nucleos = NUCLEOS) {
    const livres = [], todos = [];
    let fechado = false, seq = 0, semWorker = false, fila = [];
    const terminar = (t, r) => { t.lote.res[t.i] = r; if (--t.lote.faltam === 0) t.lote.ok(t.lote.res); };
    const falhar = (t, e) => t.lote.erro(e);
    const aqui = () => { if (fechado) return; const t0 = performance.now(); while (fila.length && performance.now() - t0 < 12) { const t = fila.shift(); try { terminar(t, PL.estimar(t.entrada, t.opcoes)); } catch (e) { falhar(t, e); } } if (fila.length) setTimeout(aqui, 0); };
    const andar = () => {
      if (fechado) return;
      if (semWorker) { setTimeout(aqui, 0); return; }
      while (livres.length && fila.length) { const w = livres.pop(); w.atual = fila.shift(); w.postMessage({ id: ++seq, tabela: TAB, entrada: w.atual.entrada, opcoes: w.atual.opcoes }); }
    };
    const desistir = () => { if (semWorker || fechado) return; semWorker = true; for (const w of todos) { if (w.atual) fila.unshift(w.atual); w.atual = null; w.terminate(); } andar(); };
    try {
      for (let k = 0; k < nucleos; k++) {
        const w = new Worker('pvp-worker.js');
        w.onmessage = (e) => { const t = w.atual; w.atual = null; if (fechado || !t) return; if (e.data.erro) falhar(t, new Error(e.data.erro)); else terminar(t, e.data.parte); livres.push(w); andar(); };
        w.onerror = (e) => { e.preventDefault(); desistir(); };
        todos.push(w); livres.push(w);
      }
    } catch (_) { semWorker = true; }
    const abertos = new Set();
    return {
      avaliar: (tarefas) => (fechado ? Promise.resolve(null) : !tarefas.length ? Promise.resolve([]) : new Promise((ok, erro) => {
        const lote = { res: [], faltam: tarefas.length, ok: (r) => { abertos.delete(lote); ok(r); }, erro };
        abertos.add(lote);
        fila.push(...tarefas.map((t, i) => ({ ...t, i, lote })));
        andar();
      })),
      fechar: () => { if (fechado) return; fechado = true; fila = []; todos.forEach((w) => w.terminate()); abertos.forEach((l) => l.ok(null)); },
    };
  }

  // extras: { uids, especies } a mais que o time, para testar trocas
  async function lerFichas(d, extras = {}) {
    const ref = M.refConta(d.conta);
    const nome = M.nomeConta(d.conta);
    if (!ref || !ref.wv || !M.jogando(d.conta)) throw new Error(`${nome} não está jogando agora, e a simulação lê o seu time dentro do jogo. Entre no jogo nessa conta e simule de novo.`);
    const ids = [...new Set([...d.adv.map((p) => p.id), ...d.meus.map((m) => m.id), ...(extras.especies || [])])];
    const fora = tela() && tela().fora ? tela().fora() : [];
    const advFora = d.adv.filter((p) => p.fora).map((p) => p.fora);
    const cmd = `window.__pimPvpLuta ? window.__pimPvpLuta(${JSON.stringify([...d.meus.map((m) => m.uid), ...(extras.uids || [])])}, ${JSON.stringify(ids)}, ${JSON.stringify(fora)}, ${JSON.stringify(advFora)}) : ""`;
    const txt = await Promise.race([ref.wv.executeJavaScript(cmd), new Promise((ok) => setTimeout(() => ok('tempo'), 20000))]);
    if (txt === 'tempo') throw new Error(`${nome} demorou mais de 20 segundos para responder (o jogo pode estar carregando). Espere a hunt aparecer e simule de novo.`);
    if (!txt) throw new Error(`${nome} ainda não tem o leitor da simulação, que entra quando a conta carrega. Recarregue a conta (F5 dentro dela) e simule de novo.`);
    const f = JSON.parse(txt);
    if (!f.ok) throw new Error(`Não deu para ler o time em ${nome}${f.motivo ? `: ${f.motivo}` : ''}. Abra a conta no Jogo, espere a hunt carregar e simule de novo.`);
    return f;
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
    const leitura = certeza >= 0.9 ? `Resultado claro para ${quem}. Nas lutas reais, quando o motor fica tão certo assim, ele acerta 8 em cada 10.`
      : certeza >= 0.7 ? `Vantagem para ${quem}. Nas lutas reais, nessa faixa o motor acerta 7 em cada 10.`
        : 'Luta parelha: as casas, a sorte e os stats de verdade do adversário decidem.';
    const linhas = (lado) => entrada[lado].map((u, i) => {
      const x = r.unidades[lado][i];
      const p = u.passiva && st.pas ? PL.PASSIVAS[u.passiva] : null;
      const dano = x.dano + x.danoPas;
      const nv = `Nv ${fmt(u.nivel)} no PvP${u.semNivel ? ' (escolhido)' : u.nivelado ? ' (nivelado)' : ''}${u.shiny ? ' · shiny' : ''}`;
      return `<tr><th scope="row"><span class="pv-sim-pk"><img src="${T.sprite(u.id, u.shiny)}" alt="" /><span><b>${esc(u.nome)}${p ? ` <span class="pv-sim-pas" title="${esc(`${p.nome}: ${textoPas(u.passiva)}`)}">${p.ic}</span>` : ''}</b><small>${nv}</small></span></span></th>
        <td title="${x.danoPas >= 1 ? esc(`${fmt(x.dano)} de golpe + ${fmt(x.danoPas)} de passiva`) : ''}">${mil(dano)}</td><td>${mil(x.recebido)}</td>
        <td>${x.cura >= 1 ? mil(x.cura) : '–'}</td><td>${pc(x.caiu)}</td><td>${pc(r.primeiro[lado][i])}</td></tr>`;
    }).join('');
    const tabela = (lado, tit) => `<table class="pv-sim-tab"><caption>${tit}</caption><thead><tr><th scope="col">Pokémon</th><th scope="col" title="Dano médio por luta, de golpe e de passiva">Dano</th><th scope="col" title="Dano médio recebido por luta">Recebe</th><th scope="col" title="Vida média curada por luta (Recover e Leech Seed)">Cura</th><th scope="col" title="Em quantas das lutas ele cai">Cai</th><th scope="col" title="Em quantas das lutas ele é o primeiro a cair">1º a cair</th></tr></thead><tbody>${linhas(lado)}</tbody></table>`;
    const semNivel = entrada[1].filter((u) => u.semNivel).length;
    alvo.innerHTML = `
      <p class="pv-sim-leitura">${esc(leitura)} Cada luta durou em média ${seg(r.msMedio)}${r.empates ? `; ${r.empates} das ${r.vezes} empataram` : ''}.${entrada[1].some((u) => u.shiny && !u.fora && !u.vida) ? ' Shiny do adversário conta com ~2× os stats de um comum, como nas lutas do tracker.' : ''}</p>
      ${tabela(0, 'Seu lado')}${tabela(1, 'Adversário')}
      ${avisosHTML(avisos)}
      <details class="pv-sim-sup"><summary>O que a simulação supõe</summary><ul>
        <li><b>Seu lado:</b> ${st.visita ? `o time de ${esc(st.visita)}, com o que o tracker mostra: a vida e o Z-Move vistos na luta. O ataque e a defesa são estimados e variam a cada luta` : 'a ficha exata da conta: stats no nível que o PvP conta, golpes, Z-Move da TM, IV de Speed e passiva'}.</li>
        <li><b>Adversário:</b> ${st.gin ? `o time que o pódio do Ginásio mostra${entrada[1].some((u) => u.exato) ? ', com a ficha exata: stats, golpes, Z-Move da TM, IV de Speed e passiva' : ', com os stats estimados pelo poder que o jogo mostra; eles variam a cada luta'}.`
          : st.nivelado
          ? `nivelado com o seu time: cada um com o nível de um dos seus (na ordem do time), a mesma força média do seu time (${(st.forca || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}× a da espécie), sem shiny, e o Z-Move na mesma proporção que o seu time usa. Só muda a espécie, os golpes, os tipos e a passiva: serve para comparar times.`
          : `de quem veio de Buscar jogador, valem a vida e o Z-Move vistos na luta; o ataque e a defesa são estimados e variam a cada luta. Do resto, só a espécie e o nível são conhecidos, e os stats seguem a força típica do Ranqueado (medida em lutas do tracker de dezembro)${semNivel ? `, no nível ${fmt(st.nivel)} para quem não tem nível` : ''}; o Z-Move que não se viu entra em 4 de cada 10 lutas.`}</li>
        <li><b>Casas:</b> as do tabuleiro agora. Cada um ataca o inimigo mais perto, anda uma casa por vez até alcançar e usa o golpe de mais dano que estiver pronto.</li>
        <li><b>Ritmo:</b> o intervalo entre ataques (0,75 s ou 1 s) e a Investida (1,75 s ou 2 s) saem do IV de Speed. No seu lado, o IV da conta; no adversário, sorteado como aparece nas lutas do tracker.</li>
        <li><b>Passivas:</b> ${st.pas ? 'ligadas, pela lista e pelas regras de agora do jogo (lidas na conta) e da Wiki. Valem no Ranqueado, no Ginásio, no Treinamento e no Amistoso.' : 'desligadas. No jogo elas valem no Ranqueado, no Ginásio, no Treinamento e no Amistoso.'}</li>
        <li><b>Acerto:</b> com a ficha exata do seu lado, acertou o vencedor em 71 de cada 100 lutas reais do tracker (717 lutas de dezembro, com passivas).${st.gin ? ' Foram lutas do Ranqueado: o acerto no Ginásio, que usa o mesmo tabuleiro e as mesmas regras, não foi medido.' : ''} A margem ao lado da chance é só a do sorteio: ela não conta esse erro.</li>
        <li><b>Nível:</b> o PvP comprime o nível acima de 150 (6.450 conta como 815), e os dois lados lutam com esse número, o mesmo que o tracker mostra.</li>
      </ul><p class="pv-sim-rodape">${r.vezes} lutas em ${fmt(ms)} ms.</p></details>`;
  }

  // ---------- golpe a golpe ----------
  function frase(e, luta) {
    const nomeDe = (l, i) => (luta.unidades.find((u) => u.lado === l && u.i === i) || { nome: '?' }).nome;
    const a = nomeDe(e.l, e.i);
    const al = e.al != null ? nomeDe(e.al, e.ai) : '';
    const p = e.nome && PL.PASSIVAS[e.nome];
    switch (e.k) {
      case 'golpe': return `${a} usou ${tela().nomeGolpe(e.nome)} em ${al}: ${fmt(e.dano)}${e.ef >= 250 ? ' (super efetivo)' : e.ef > 0 && e.ef < 100 ? ' (pouco efetivo)' : e.ef === 0 ? ' (sem efeito)' : ''}`;
      case 'pas': return `${p ? `${p.ic} ${p.nome}` : e.nome} de ${a}${al && al !== a ? ` em ${al}` : ''}`;
      case 'dot': return `${p ? p.ic : ''} ${al} perdeu ${fmt(e.dano)} (${p ? p.nome : e.nome})`;
      case 'cura': return `${p ? p.ic : '💚'} ${al} recuperou ${fmt(e.cura)}`;
      case 'esquiva': return `🕳️ ${al} desviou de ${tela().nomeGolpe(e.nome)}`;
      case 'falha': return `🌩️ ${a} falhou (paralisado)`;
      case 'confuso': return `💫 ${a}, confuso, acertou ${al}`;
      case 'empurra': return `${a} foi empurrado`;
      case 'cai': return `${a} caiu`;
      default: return '';
    }
  }

  // ---------- a barra de chance ----------
  const $ = (q) => document.querySelector(q);
  const st = { pas: ler('pim-pvp-sim-pas', true), nivel: ler('pim-pvp-sim-nivel', 0), vezes: VEZES.includes(ler('pim-pvp-sim-vezes', 0)) ? ler('pim-pvp-sim-vezes', 0) : VEZES[0], simples: ler('pim-pvp-luta-simples', null), vel: [1, 2, 4].includes(ler('pim-pvp-luta-vel', 2)) ? ler('pim-pvp-luta-vel', 2) : 2,
    seed: 12345, chave: '', fichas: null, chaveFichas: '', conta: null, espera: 0, res: null, ent: null, d: null, luta: null, pedido: 0 };
  if (st.simples === null) st.simples = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const naTela = () => { const v = $('.views'); return (!v || v.dataset.view === 'pvp') && !$('#view-pvp .pv-aba[data-aba="montar"]').hidden; };
  const botaoVer = $('#pv-ver');

  function barra(estado, txt) {
    const b = $('#pv-chance');
    b.dataset.estado = estado;
    $('#pv-ch-txt').textContent = txt;
    botaoVer.disabled = estado !== 'pronto';
    if (estado === 'pronto' || (estado === 'conta' && st.res)) return;   // recontando: os números de antes ficam até os novos chegarem
    $('#pv-ch-eu').textContent = '–'; $('#pv-ch-ele').textContent = '–'; $('#pv-ch-eu-m').textContent = '';
    b.querySelectorAll('.pv-ch-barra i').forEach((i) => { i.style.width = '0'; });
  }
  function mostrarChance(r) {
    const [a, b] = r.chance, emp = r.empates / r.vezes, m = Math.max(1, Math.round(PL.margem(a, r.vezes) * 100));
    $('#pv-ch-eu').textContent = pc(a); $('#pv-ch-eu-m').textContent = `(±${m})`; $('#pv-ch-ele').textContent = pc(b);
    const [ia, ie, ib] = $('#pv-chance').querySelectorAll('.pv-ch-barra i');
    ia.style.width = `${a * 100}%`; ie.style.width = `${emp * 100}%`; ib.style.width = `${b * 100}%`;
    const certo = Math.max(a, b);
    barra('pronto', certo >= 0.9 ? `Resultado claro para ${a >= b ? 'você' : 'o adversário'}` : certo >= 0.7 ? `Vantagem para ${a >= b ? 'você' : 'o adversário'}` : 'Luta parelha');
  }

  // chamada a cada desenho da tela (pvp.js): só refaz a conta se algo que muda a luta mudou
  function mudou(forcar) {
    const T = tela();
    if (!T || !naTela()) return;
    const d = T.luta();
    const chave = JSON.stringify([d, st.pas, st.nivel, st.vezes, st.seed]);
    if (chave === st.chave && !forcar) return;
    st.chave = chave; st.d = d;
    clearTimeout(st.espera); st.pedido++;
    if (st.conta) { st.conta.cancelar(); st.conta = null; }
    if (st.luta) fecharLuta();
    if (window.PvpMelhorar) window.PvpMelhorar.esquecer();
    const falta = d.conta < 0 ? 'Escolha a conta' : !d.meus.length && !d.adv.length ? 'Monte o seu time e escolha um adversário para ver a chance' : !d.meus.length ? 'Ponha um pokémon do seu lado para ver a chance' : !d.adv.length ? 'Escolha um adversário para ver a chance' : '';
    if (falta) { st.res = null; barra('vazio', falta); painel(); return; }
    barra('conta', 'Calculando…');
    st.espera = setTimeout(rodar, 300);
  }
  async function rodar() {
    const d = st.d, meu = st.pedido;
    try {
      // a ficha só muda com o time ou com Ler de novo; mexer nas casas usa a mesma
      const quais = JSON.stringify([d.gin, d.conta, d.meus.map((m) => m.uid), d.adv.map((p) => [p.id, p.fora || 0]), tela().fora()]);
      if (!st.fichas || st.chaveFichas !== quais) { const f = await lerFichas(d); if (meu !== st.pedido) return; st.fichas = f; st.chaveFichas = quais; }
      const nivelMeu = nivelMedio(d);
      const m = montarEntrada(d, st.fichas, st.nivel || nivelMeu, d.balanco === 'nivelado');
      st.nivelUsado = st.nivel || nivelMeu; st.forca = m.forca; st.nivelado = d.balanco === 'nivelado';
      if (!m.entrada[0].length || !m.entrada[1].length) { st.res = null; barra('erro', `${m.entrada[0].length ? 'O adversário' : 'O seu lado'} ficou sem ninguém para lutar`); painel(m.avisos); return; }
      const t0 = performance.now(), conta = rodarLutas(m.entrada, { vezes: st.vezes, seed: st.seed, passivas: st.pas }, null);
      st.conta = conta;
      const r = await conta.fim;
      if (!r || st.conta !== conta) return;
      st.conta = null; st.res = r; st.ent = m.entrada; st.avisos = m.avisos; st.ms = performance.now() - t0;
      mostrarChance(r); painel();
      if (window.PvpMelhorar) window.PvpMelhorar.sugerir(d, st.fichas);
    } catch (e) {
      if (meu !== st.pedido) return;
      st.res = null; st.conta = null; st.fichas = null; st.chaveFichas = '';
      barra('erro', String(e.message || e)); painel();
    }
  }

  // ---------- o painel "Na simulação", na análise do time ----------
  function painel(avisos) {
    const alvo = $('#pv-sim-res');
    if (!st.res) { alvo.innerHTML = `<p class="pv-vazio-txt">${avisos ? '' : 'Aparece com os dois lados no tabuleiro.'}</p>${avisos ? avisosHTML(avisos) : ''}`; $('#pv-res-sim').textContent = ''; return; }
    desenharResultado(alvo, st.res, st.ent, st.avisos, { pas: st.pas, nivelado: st.nivelado, visita: st.d.visita, gin: st.d.gin, forca: st.forca, nivel: st.nivelUsado }, st.ms);
    const ex = window.PvpArena.arrumar(st.res.exemplo);
    alvo.insertAdjacentHTML('beforeend', `<details class="pv-sim-sup pv-sim-golpes"><summary>Uma das lutas, golpe a golpe</summary><ol></ol></details>`);
    alvo.lastElementChild.addEventListener('toggle', (e) => { const ol = e.target.querySelector('ol'); if (e.target.open && !ol.childElementCount) ol.innerHTML = ex.eventos.filter((x) => x.k !== 'empurra').map((x) => `<li class="${x.k === 'cai' ? 'cai' : ''}"><span>${seg(x.t)}</span>${esc(frase(x, ex))}</li>`).join(''); });
    $('#pv-res-sim').textContent = `${fmt(st.res.vezes)} lutas`;
    const op = $('#pv-sim-op');
    op.querySelector('[data-x="pas"]').checked = st.pas;
    op.querySelector('[data-x="nivel"]').value = st.nivelUsado;
    op.querySelector('.pv-sim-nivel').hidden = st.nivelado || !st.d.adv.some((p) => !p.nivel);
    op.querySelectorAll('[data-vezes]').forEach((b) => { const on = Number(b.dataset.vezes) === st.vezes; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  }

  // ---------- ver a luta, no lugar do tabuleiro ----------
  const VEL = [1, 2, 4];
  function fecharLuta() {
    const L = st.luta; if (!L) return;
    st.luta = null; L.arena.parar(); L.cx.remove();
    $('#pv-montar').classList.remove('lutando');
    document.querySelectorAll('.pv-cd-vida i').forEach((i) => { i.style.width = ''; });
    document.querySelectorAll('.pv-cd.caiu').forEach((c) => c.classList.remove('caiu'));
    botaoVer.focus();
  }
  function verLuta() {
    const r = st.res; if (!r || st.luta) return;
    const T = tela(), entrada = st.ent;
    const lutas = [0, 1, -1].filter((v) => r.exemplos[v]);
    let qual = lutas.find((v) => r.exemplos[v] === r.exemplo) ?? lutas[0];
    const cx = document.createElement('div');
    cx.className = 'pv-luta';
    const NOME = { 0: 'Vitória', 1: 'Derrota', '-1': 'Empate' };
    cx.innerHTML = `<canvas class="pv-arena" role="img" aria-label="A luta simulada: em cima o adversário, embaixo o seu lado"></canvas>
      <p class="pv-luta-fala" aria-live="off"></p>
      <div class="pv-luta-ctl">
        <button type="button" class="btn pv-mini" data-l="tocar">Pausar</button>
        <input type="range" class="pv-luta-tempo" min="0" step="1" value="0" aria-label="Momento da luta" />
        <div class="seg" role="group" aria-label="Velocidade">${VEL.map((v) => `<button type="button" data-vel="${v}" aria-pressed="${v === st.vel}" class="${v === st.vel ? 'on' : ''}">${v}×</button>`).join('')}</div>
        <button type="button" class="btn pv-mini" data-l="fim">Ir ao resultado</button>
      </div>
      <div class="pv-luta-ctl">
        ${lutas.length > 1 ? `<div class="seg" role="group" aria-label="Qual luta ver">${lutas.map((v) => `<button type="button" data-qual="${v}">${NOME[v]} <small>${pc(v < 0 ? r.empates / r.vezes : r.chance[v])}</small></button>`).join('')}</div>` : ''}
        <label class="pv-sim-chk"><input type="checkbox" data-l="simples"${st.simples ? ' checked' : ''} /> Animação simples</label>
        <button type="button" class="btn pv-mini" data-l="fechar">Voltar ao tabuleiro</button>
      </div>`;
    $('.pv-tab-col').appendChild(cx);
    $('#pv-montar').classList.add('lutando');
    const L = st.luta = { cx, arena: null };
    const fala = cx.querySelector('.pv-luta-fala'), tempo = cx.querySelector('.pv-luta-tempo'), bt = cx.querySelector('[data-l="tocar"]');
    // as barras de vida dos cards dos dois times acompanham a luta
    const cards = new Map();
    entrada.forEach((l, lado) => l.forEach((u, i) => { const c = document.querySelector(`.pv-cd[data-lado="${lado}"][data-n="${u.de}"]`); if (c) cards.set(`${lado}-${i}`, { c, b: c.querySelector('.pv-cd-vida i') }); }));
    function carregar(tocar) {
      if (L.arena) L.arena.parar();
      const luta = r.exemplos[qual];
      cx.querySelectorAll('[data-qual]').forEach((b) => { const on = Number(b.dataset.qual) === qual; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
      const falas = window.PvpArena.arrumar(luta).eventos.filter((e) => e.k !== 'empurra' && e.k !== 'dot');
      const fimMs = Math.round(luta.ms + (st.simples ? 0 : 1100));
      tempo.max = String(fimMs);
      // o botão segue o ponto da luta também quando a barra é arrastada com ela parada
      const rotular = (sim) => { const x = sim ? 'Pausar' : Number(tempo.value) >= fimMs ? 'Ver de novo' : Number(tempo.value) <= 0 ? 'Tocar' : 'Continuar'; if (bt.textContent !== x) bt.textContent = x; };
      L.arena = window.PvpArena.criar({
        tela: cx.querySelector('canvas'), luta, entrada, piso: PL.PISO, sprite: T.sprite, nomeGolpe: T.nomeGolpe, corPassiva: (id) => PAS_COR[id] || '#ffc24d', nomePassiva: (id) => (PL.PASSIVAS[id] || { nome: id }).nome,
        curto: mil, simples: st.simples, rotulo: qual === 0 ? 'Você venceu esta' : qual === 1 ? 'O adversário venceu esta' : 'Empate',
        aoTempo: (t, s) => {
          tempo.value = String(Math.round(t));
          rotular(!!L.arena && L.arena.tocando());
          let u = null; for (const e of falas) { if (e.t > t) break; u = e; }
          const txt = u ? `${seg(u.t)} · ${frase(u, luta)}` : 'A luta começa…';
          if (fala.textContent !== txt) fala.textContent = txt;
          for (const x of luta.unidades) { const k = `${x.lado}-${x.i}`, c = cards.get(k), e = s.get(k); if (c) { c.b.style.width = `${Math.max(0, (e.hp / x.vida) * 100)}%`; c.c.classList.toggle('caiu', e.caiu != null); } }
        },
        aoTocar: rotular,
      });
      L.arena.velocidade(st.vel);
      if (tocar) L.arena.tocar(true);
    }
    cx.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.vel) { st.vel = Number(b.dataset.vel); gravar('pim-pvp-luta-vel', st.vel); L.arena.velocidade(st.vel); cx.querySelectorAll('[data-vel]').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); }); return; }
      if (b.dataset.qual) { qual = Number(b.dataset.qual); carregar(true); return; }
      if (b.dataset.l === 'tocar') L.arena.tocar(!L.arena.tocando());
      if (b.dataset.l === 'fim') { L.arena.irPara(L.arena.ms); L.arena.tocar(false); }
      if (b.dataset.l === 'fechar') fecharLuta();
    });
    tempo.addEventListener('input', () => { L.arena.irPara(Number(tempo.value)); });
    cx.querySelector('[data-l="simples"]').addEventListener('change', (e) => { st.simples = e.target.checked; gravar('pim-pvp-luta-simples', st.simples); const t = Number(tempo.value), ia = L.arena.tocando(); carregar(false); L.arena.irPara(t); if (ia) L.arena.tocar(true); });
    cx.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); fecharLuta(); } });
    carregar(true);
    bt.focus({ preventScroll: true });
  }

  window.PvpSimular = { montarEntrada, nivelMedio, rodarLutas, criarGrupo, lerFichas, statsEstimados, golpes, FORCA, NUCLEOS, mudou, reler: () => { st.fichas = null; mudou(true); }, fecharLuta };
  if (botaoVer) {
    botaoVer.addEventListener('click', verLuta);
    const op = $('#pv-sim-op');
    op.addEventListener('change', (e) => {
      const x = e.target.dataset.x;
      if (x === 'pas') { st.pas = e.target.checked; gravar('pim-pvp-sim-pas', st.pas); mudou(); }
      if (x === 'nivel') { const n = Math.round(Number(e.target.value)); if (n >= 1 && n <= 20000) { st.nivel = n; gravar('pim-pvp-sim-nivel', n); mudou(); } else e.target.value = st.nivelUsado; }
    });
    op.addEventListener('click', (e) => { const b = e.target.closest('[data-vezes]'); if (b && Number(b.dataset.vezes) !== st.vezes) { st.vezes = Number(b.dataset.vezes); gravar('pim-pvp-sim-vezes', st.vezes); mudou(); } });
    $('#pv-ch-de-novo').addEventListener('click', () => { st.fichas = null; mudou(true); });
    // ao voltar para a tela PvP, confere se o tabuleiro ou a conta mudou enquanto ela estava fechada
    const v = $('.views');
    if (v && window.MutationObserver) new MutationObserver(() => { if (naTela()) mudou($('#pv-chance').dataset.estado === 'erro'); }).observe(v, { attributes: true, attributeFilter: ['data-view'] });
  }
})();
