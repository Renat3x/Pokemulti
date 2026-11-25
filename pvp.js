// Tela PvP: montar o time do tabuleiro (até 5 pokémon nas 30 casas da sua metade) com a caixa de uma conta, pôr um time adversário na
// outra metade (escolhido aqui, os 5 do meta ou colado de uma luta do tracker), simular uma luta inteira de outros jogadores e ver o meta.
// As regras são as do jogo: o tabuleiro, o alcance e a ordem do Auto-posicionar copiados de shared/pvp-tabuleiro.mjs (abaixo); o poder na luta
// e o alcance de cada pokémon calculados dentro da conta (window.__pimPvp e __pimPvpCatalogo, webview-preload.js); o meta do tracker do jogo
// (window.api.pvpMeta, guardado 12 h no computador); a tabela de tipos da Wiki (wiki-regras.js). SÓ CONSULTA: o time é salvo no jogo pelo
// jogador, e a luta de verdade roda no servidor do jogo, por isso o teste final é o Treinamento. A simulação mostra posição e alcance, não a luta.
(() => {
  'use strict';
  const M = window.Mercado;
  const W = window.PokeWiki;
  if (!M || !W || !document.getElementById('view-pvp')) return;
  const $ = (s) => document.querySelector(s);
  const fmt = (n) => Math.round(Number(n) || 0).toLocaleString('pt-BR');
  const fmt2 = (n) => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const mi = (n) => (n >= 1e6 ? `${(n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi` : n >= 1e4 ? `${(n / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : fmt(n));
  const pct = (x, casas = 1) => `${(x * 100).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas })}%`;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const lista = (n) => (n.length > 1 ? `${n.slice(0, -1).join(', ')} e ${n.at(-1)}` : n[0] || '');
  const sprite = (id, shiny) => (window.pimSprite ? window.pimSprite(id, shiny) : `assets/sprites/${id}.png`);
  const ler = (k, padrao) => { try { return JSON.parse(localStorage.getItem(k) || 'null') ?? padrao; } catch (_) { return padrao; } };
  const gravar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) { /* sem espaço: fica na memória */ } };

  const COR = { normal: '#8a8a6e', fire: '#e8622a', water: '#3d8ee8', electric: '#a5820d', grass: '#3f8a3f', ice: '#3f939b', fighting: '#b03a30', poison: '#8e3f9e', ground: '#97762e', flying: '#6f7fd0', psychic: '#d0467a', bug: '#71800f', rock: '#857526', ghost: '#65508f', dragon: '#5a3fe0', dark: '#5a4a40', steel: '#66778a', fairy: '#b85d92' };
  const NOME_TIPO = { normal: 'Normal', fire: 'Fogo', water: 'Água', electric: 'Elétrico', grass: 'Planta', ice: 'Gelo', fighting: 'Lutador', poison: 'Veneno', ground: 'Terra', flying: 'Voador', psychic: 'Psíquico', bug: 'Inseto', rock: 'Pedra', ghost: 'Fantasma', dragon: 'Dragão', dark: 'Sombrio', steel: 'Aço', fairy: 'Fada' };
  const tipoHTML = (x) => (NOME_TIPO[x] ? `<span class="pv-tp" style="background:${COR[x]}">${NOME_TIPO[x]}</span>` : '');
  const tiposHTML = (t) => (t || []).map(tipoHTML).join('');
  const alcHTML = (a) => (!a ? '' : a === 1
    ? '<span class="pv-alc" role="img" aria-label="Corpo a corpo" title="Corpo a corpo: ataca a casa vizinha"><i class="ic ic-sword" aria-hidden="true"></i></span>'
    : `<span class="pv-alc" role="img" aria-label="Ataca até ${a} casas" title="Ataca até ${a} casas, em qualquer direção"><i class="ic ic-target" aria-hidden="true"></i>${a}</span>`);
  const descAlc = (a) => (a === 1 ? 'luta encostado' : `ataca até ${a} casas`);

  // ---------- o tabuleiro do jogo (shared/pvp-tabuleiro.mjs): fileiras de 6, 8, 8, 4 e 4 casas; o lado de cima é o mesmo girado ----------
  const TIME_MAX = 5;
  const FILEIRAS = [{ cy: 13, de: 12, ate: 17 }, { cy: 14, de: 11, ate: 18 }, { cy: 15, de: 11, ate: 18 }, { cy: 16, de: 13, ate: 16 }, { cy: 17, de: 13, ate: 16 }];
  const CASAS = [];
  FILEIRAS.forEach((f, fileira) => { for (let cx = f.de; cx <= f.ate; cx++) CASAS.push({ casa: CASAS.length, fileira, cx, cy: f.cy }); });
  const DELE = CASAS.map((c) => ({ casa: c.casa, cx: 29 - c.cx, cy: 25 - c.cy, fileira: c.fileira }));
  const F0 = [2, 3, 1, 4, 0, 5], F1 = [9, 10, 8, 11, 7, 12, 6, 13], F2M = [17, 18, 16, 19], F2L = [15, 20], F2P = [14, 21], F3 = [23, 24, 22, 25], F4 = [27, 28, 26, 29];
  const F2 = [...F2M, ...F2L, ...F2P];
  const PRIORIDADE = { 1: [...F0, ...F1, ...F2, ...F3, ...F4], 2: [...F1, ...F2, ...F0, ...F3, ...F4], 3: [...F2M, ...F3, ...F2L, ...F4, ...F2P, ...F1, ...F0], 4: [...F3, ...F2, ...F4, ...F1, ...F0] };
  const dist = (a, b) => Math.max(Math.abs(a.cx - b.cx), Math.abs(a.cy - b.cy));
  const alcValido = (a) => Math.min(4, Math.max(1, Number(a) || 1));
  const espelho = (i) => { const a = CASAS[i]; const f = FILEIRAS[a.fileira]; return CASAS.find((c) => c.cy === a.cy && c.cx === f.de + f.ate - a.cx).casa; };

  // "Como o jogo" é o Auto-posicionar. As outras são ideias para testar no Treinamento, várias tiradas do posicionamento do TFT; cada
  // pokémon vai para a primeira casa livre da lista do alcance dele e, quando a lista acaba, segue a ordem do jogo.
  const FORMACOES = [
    { id: 'jogo', nome: 'Como o jogo', desc: 'O Auto-posicionar do jogo: corpo a corpo na frente, quem atira mais longe mais atrás.', listas: PRIORIDADE },
    { id: 'muralha', nome: 'Muralha', desc: 'Os de perto colados no meio da 1ª fileira e os atiradores juntos logo atrás: uma parede só, um protegendo o outro.', listas: { 1: [2, 3, 1, 4, 0, 5], 2: [9, 10, 8, 11], 3: [17, 18, 16, 19], 4: [17, 18, 23, 24] } },
    { id: 'recuada', nome: 'Recuada', desc: 'Todos uma fileira mais atrás: o adversário de perto anda primeiro e chega sozinho no alcance dos seus atiradores.', listas: { 1: [9, 10, 8, 11, 7, 12], 2: [17, 18, 16, 19], 3: [23, 24, 22, 25], 4: [27, 28, 26, 29] } },
    { id: 'flancos', nome: 'Flancos', desc: 'Os de perto nas pontas e os atiradores no miolo do fundo: quem entra pelo meio cai no fogo cruzado.', listas: { 1: [0, 5, 6, 13, 1, 4], 2: [8, 11, 9, 10], 3: [23, 24, 17, 18], 4: [27, 28, 23, 24] } },
    { id: 'canto', nome: 'Canto', desc: 'Do TFT: o time todo empilhado num canto. Só parte do adversário chega de cara e os atiradores ficam atrás da parede. Espelhar leva para o outro canto.', listas: { 1: [1, 0, 7, 6, 2, 8], 2: [7, 6, 8, 15, 14], 3: [15, 14, 16, 22], 4: [22, 26, 14, 23] } },
    { id: 'espalhada', nome: 'Espalhada', desc: 'Do TFT: ninguém encostado em ninguém. Golpe que acerta em volta pega um só, e quem chega por uma ponta não alcança o time inteiro.', espalhar: true },
    { id: 'escolta', nome: 'Escolta', desc: 'Do TFT: o atirador de mais poder no meio do fundo, os de perto logo na frente dele e os outros atiradores dos lados, de guarda-costas.', escolta: [23, 24], listas: { 1: [17, 18, 16, 19, 9, 10], 2: [16, 19, 22, 25], 3: [22, 25, 16, 19], 4: [27, 28, 22, 25] } },
    { id: 'isca', nome: 'Isca', desc: 'Do TFT: o de alcance mais curto sozinho na ponta esquerda puxa o adversário para lá, e o resto do time bate do lado direito.', isca: [0, 6, 1], listas: { 1: [4, 5, 3, 11, 12], 2: [12, 13, 11, 20], 3: [20, 21, 19, 25], 4: [25, 29, 24, 28] } },
  ];
  const FORM = Object.fromEntries(FORMACOES.map((f) => [f.id, f]));

  // as casas de um time: quem pediu casa fica nela; os outros, na ordem do time, na primeira livre da formação (a mesma conta do
  // casasDaEquipe do jogo quando a formação é "Como o jogo")
  function montarCasas(ordem, alcDe, pedidas, fid, poderDe) {
    const f = FORM[fid] || FORM.jogo;
    const usadas = new Set();
    const casas = {};
    for (const u of ordem) { const c = pedidas && pedidas[u]; if (Number.isInteger(c) && c >= 0 && c < 30 && !usadas.has(c)) { usadas.add(c); casas[u] = c; } }
    const por = (u, preferidas) => { const c = [...preferidas, ...PRIORIDADE[alcDe(u)]].find((x) => !usadas.has(x)); usadas.add(c); casas[u] = c; };
    const livres = ordem.filter((u) => casas[u] == null);
    if (f.escolta && livres.length) {
      const longe = livres.filter((u) => alcDe(u) > 1);
      const carry = (longe.length ? longe : livres).slice().sort((a, b) => (poderDe(b) - poderDe(a)) || (alcDe(b) - alcDe(a)))[0];
      por(carry, f.escolta);
    }
    if (f.isca && livres.length) por(livres.slice().sort((a, b) => alcDe(a) - alcDe(b))[0], f.isca);
    for (const u of livres) {
      if (casas[u] != null) continue;
      const a = alcDe(u);
      if (f.espalhar) {
        const longe = PRIORIDADE[a].find((x) => !usadas.has(x) && Object.values(casas).every((c) => dist(CASAS[c], CASAS[x]) >= 2));
        por(u, longe != null ? [longe] : []);
      } else por(u, (f.listas && f.listas[a]) || []);
    }
    return casas;
  }

  // ---------- estado ----------
  const SIM = 9; // a "conta" da simulação: as peças vêm de uma luta colada ou escolhidas na mão, não de uma caixa
  const S = {
    aba: 'montar', conta: -1, caixas: new Map(),
    meta: null, metaErro: '', metaCarregando: false, faixa: 'todas', temporada: '', metaAlc: 0, metaOrdem: { col: 'partidas', dir: -1 },
    filtroAlc: 0, busca: '', formacao: 'jogo', escolhido: null, escolhidoAdv: null, ordem: [], casas: {}, aviso: '',
    adv: normAdv(ler('pim-pvp-adv', null)),
    sim: normSim(ler('pim-pvp-sim', null)),
  };
  function normAdv(a) {
    const pecas = (a && Array.isArray(a.pecas) ? a.pecas : []).filter((p) => p && p.k && p.id).slice(0, TIME_MAX)
      .map((p) => ({ k: String(p.k), id: Number(p.id), nome: String(p.nome || ''), tipos: Array.isArray(p.tipos) ? p.tipos : [], alc: Number(p.alc) || 0, nivel: Number(p.nivel) || 0, shiny: !!p.shiny }));
    const casas = {};
    for (const p of pecas) { const c = Number(a.casas && a.casas[p.k]); if (Number.isInteger(c) && c >= 0 && c < 30) casas[p.k] = c; }
    return { nome: String((a && a.nome) || ''), pecas, casas, formacao: a && typeof a.formacao === 'string' ? a.formacao : 'jogo' };
  }
  function normSim(s) {
    const pecas = (s && Array.isArray(s.pecas) ? s.pecas : []).filter((p) => p && p.uid < 0 && p.id).slice(0, 30)
      .map((p) => ({ uid: Number(p.uid), id: Number(p.id), nome: String(p.nome || ''), apelido: '', nivel: Number(p.nivel) || 0, shiny: !!p.shiny, poder: 0, alc: alcValido(p.alc), tipos: Array.isArray(p.tipos) ? p.tipos : [] }));
    return { nome: String((s && s.nome) || ''), pecas };
  }
  const salvarAdv = () => gravar('pim-pvp-adv', S.adv);
  const salvarSim = () => gravar('pim-pvp-sim', S.sim);
  const nomeDe = (c) => (c === SIM ? 'Simulação' : M.nomeConta(c));

  // ---------- catálogo de espécies (nome, tipos, alcance): o do jogo quando alguma conta já o leu; antes disso, a PokeAPI embutida ----------
  const ESP = ler('pim-pvp-especies', {}) || {};
  function guardarEspecies(lst) {
    for (const [id, nome, tipos, alc, onde] of lst || []) ESP[id] = [nome, tipos, alc, onde];
    gravar('pim-pvp-especies', ESP);
    montarCat();
  }
  let catalogo = ler('pim-pvp-catalogo', null);
  const CAT = new Map();     // id -> { id, nome, tipos, alc }
  const POR_NOME = new Map(); // nome normalizado -> id
  const chave = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const alcDosStats = (b) => { const f = b[3] - Math.max(b[1], b[0]); return f <= 0 ? 1 : f < 25 ? 2 : f < 50 ? 3 : 4; };
  const bonito = (n) => String(n).split('-').map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join(' ');
  function montarCat() {
    CAT.clear(); POR_NOME.clear();
    const por = (id, nome, tipos, alc) => {
      id = Number(id); if (!id) return;
      const a = CAT.get(id) || { id, nome: '', tipos: [], alc: 0 };
      if (nome) a.nome = String(nome);
      if (Array.isArray(tipos) && tipos.length) a.tipos = tipos.map((t) => String(t).toLowerCase());
      if (Number(alc) > 0) a.alc = alcValido(alc);
      CAT.set(id, a);
    };
    for (const r of window.POKE_DATA || []) por(r[0], bonito(r[1]), r[3], alcDosStats(r[2]));
    for (const m of META()) por(m.id, m.nome, m.tipos, 0);
    for (const [id, e] of Object.entries(ESP)) por(id, e[0], e[1], e[2]);
    for (const [id, nome, tipos, alc] of (catalogo && Array.isArray(catalogo.lista) ? catalogo.lista : [])) por(id, nome, tipos, alc);
    for (const e of CAT.values()) { const k = chave(e.nome); if (k && !POR_NOME.has(k)) POR_NOME.set(k, e.id); }
    const dl = $('#pv-especies');
    if (dl) dl.innerHTML = [...new Set([...CAT.values()].map((e) => e.nome).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')).map((n) => `<option value="${esc(n)}"></option>`).join('');
  }
  const especie = (id) => CAT.get(Number(id)) || null;
  const alcDaEspecie = (id) => (especie(id) ? especie(id).alc : 0);
  // o nome mais longo do começo do texto que é uma espécie ("Mega Charizard X usou…" acha Mega Charizard X)
  function acharNome(txt) {
    const pal = String(txt || '').replace(/[✨*]/g, ' ').replace(/\s+/g, ' ').trim().split(' ');
    for (let n = Math.min(pal.length, 5); n >= 1; n--) { const id = POR_NOME.get(chave(pal.slice(0, n).join(' '))); if (id) return especie(id); }
    return null;
  }
  async function lerCatalogo() {
    if (catalogo && Array.isArray(catalogo.lista) && Date.now() - catalogo.em < 3 * 864e5) return;
    for (let c = 0; c < 4; c++) {
      const r = M.refConta(c);
      if (!r || !r.wv) continue;
      try {
        const t = await Promise.race([r.wv.executeJavaScript('window.__pimPvpCatalogo ? window.__pimPvpCatalogo() : ""'), new Promise((ok) => setTimeout(() => ok(''), 8000))]);
        const l = t ? JSON.parse(t) : null;
        if (Array.isArray(l) && l.length > 100) { catalogo = { em: Date.now(), lista: l }; gravar('pim-pvp-catalogo', catalogo); montarCat(); return; }
      } catch (_) { /* esta conta ainda não carregou a /hunt: tenta a próxima */ }
    }
  }

  // o time montado de cada conta (e o da simulação) fica guardado no computador
  const TIMES = ler('pim-pvp-times', {}) || {};
  function salvarTime() {
    if (S.conta < 0) return;
    TIMES[S.conta] = { ordem: S.ordem, casas: S.casas, formacao: S.formacao };
    gravar('pim-pvp-times', TIMES);
  }
  function carregarTime() {
    const t = TIMES[S.conta] || {};
    S.ordem = Array.isArray(t.ordem) ? t.ordem.map(Number).filter(Boolean).slice(0, TIME_MAX) : [];
    S.casas = {};
    for (const u of S.ordem) { const c = Number(t.casas && t.casas[u]); if (Number.isInteger(c) && c >= 0 && c < 30) S.casas[u] = c; }
    S.formacao = typeof t.formacao === 'string' ? t.formacao : 'jogo';
    S.escolhido = null;
  }

  const caixa = () => { const c = S.caixas.get(S.conta); return c && !c.erro ? c : null; };
  const pk = (u) => { const c = caixa(); return c ? c.porUid.get(u) : null; };
  const META = () => (S.meta && S.meta.linhas ? S.meta.linhas : []);
  const alcU = (u) => alcValido((pk(u) || {}).alc);
  const poderU = (u) => (pk(u) || {}).poder || 0;
  const peca = (k) => S.adv.pecas.find((p) => p.k === k) || null;
  const alcK = (k) => alcValido((peca(k) || {}).alc);
  function caixaSim() {
    const lista = S.sim.pecas;
    return { em: Date.now(), nivel: 0, nivelMin: 0, lista, porUid: new Map(lista.map((p) => [p.uid, p])), jogo: null, sim: true };
  }

  // ---------- leitura ----------
  async function carregarMeta(forcar) {
    if (!window.api || !window.api.pvpMeta) { S.metaErro = 'Esta versão do app não tem o leitor do meta.'; return; }
    S.metaCarregando = true; desenharMetaEstado();
    let d = null;
    try { d = await window.api.pvpMeta(S.temporada, S.faixa, forcar === true); } catch (e) { d = { erro: String((e && e.message) || e) }; }
    S.metaCarregando = false;
    if (d && Array.isArray(d.linhas)) {
      S.meta = {
        ...d,
        linhas: d.linhas.map(([id, nome, tipos, partidas, wr, dano, rec, sob, abates]) => ({ id, nome, tipos, partidas, wr, dano, rec, sob, abates })),
      };
      S.temporada = d.temporada;
      S.metaErro = d.antigo ? `Sem conexão com o tracker: mostrando a cópia de ${new Date(d.em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}.` : '';
      montarCat();
    } else S.metaErro = `Não deu para baixar o meta do tracker agora (${(d && d.erro) || 'sem resposta'}).`;
  }

  async function lerCaixa(c, forcar) {
    if (c === SIM) { S.caixas.set(SIM, caixaSim()); return; }
    const ref = M.refConta(c);
    if (!ref || !M.jogando(c)) { if (!S.caixas.has(c) || S.caixas.get(c).erro) S.caixas.set(c, { erro: 'Esta conta não está jogando agora.' }); return; }
    const atual = S.caixas.get(c);
    if (!forcar && atual && !atual.erro && Date.now() - atual.em < 2 * 60 * 1000) return;
    try {
      const ids = META().map((m) => m.id);
      const txt = await ref.wv.executeJavaScript(`window.__pimPvp ? window.__pimPvp(${JSON.stringify(ids)}) : ""`);
      const d = txt ? JSON.parse(txt) : null;
      if (!d) { S.caixas.set(c, { erro: 'Esta conta ainda não tem o leitor do PvP: recarregue a conta.' }); return; }
      if (!d.ok) { S.caixas.set(c, { erro: d.motivo || 'Não deu para ler a caixa agora.' }); return; }
      guardarEspecies(d.especies);
      const lst = d.caixa.map(([uid, id, nome, apelido, nivel, shiny, poder, alc, tipos]) => ({ uid, id, nome, apelido, nivel, shiny, poder, alc: alcValido(alc), tipos }));
      S.caixas.set(c, { em: Date.now(), nivel: d.nivel, nivelMin: d.nivelMin, lista: lst, porUid: new Map(lst.map((p) => [p.uid, p])), jogo: d.jogo });
    } catch (_) { S.caixas.set(c, { erro: 'Não deu para ler a caixa desta conta agora.' }); }
  }

  // ---------- montar: o seu lado ----------
  const posicionar = () => { S.casas = montarCasas(S.ordem, alcU, {}, S.formacao, poderU); };
  const donoDa = (casa) => { const k = Object.keys(S.casas).find((u) => S.casas[u] === casa); return k == null ? null : Number(k); };

  function porNaCasa(u, casa) {
    if (!pk(u)) return;
    const dono = donoDa(casa);
    if (!S.ordem.includes(u)) {
      if (dono != null) { S.ordem[S.ordem.indexOf(dono)] = u; delete S.casas[dono]; } else if (S.ordem.length >= TIME_MAX) { avisar('O time já tem 5. Solte em cima de um deles para trocar, ou tire alguém pelo ×.'); return; } else S.ordem.push(u);
    } else if (dono != null && dono !== u) S.casas[dono] = S.casas[u];
    S.casas[u] = casa; S.escolhido = u; S.escolhidoAdv = null; S.formacao = '';
    salvarTime(); desenharMontar();
  }
  function porNoTime(u) {
    if (!pk(u) || S.ordem.includes(u)) return;
    if (S.ordem.length >= TIME_MAX) { avisar('O time já tem 5. Tire alguém pelo × em Seu time, ou arraste por cima de um deles para trocar.'); return; }
    S.ordem.push(u);
    S.casas = montarCasas(S.ordem, alcU, S.casas, S.formacao || 'jogo', poderU);
    S.escolhido = u; S.escolhidoAdv = null; salvarTime(); desenharMontar();
  }
  function tirar(u) { S.ordem = S.ordem.filter((x) => x !== u); delete S.casas[u]; if (S.escolhido === u) S.escolhido = null; salvarTime(); desenharMontar(); }
  function avisar(t) { S.aviso = t; desenharEstado(); clearTimeout(avisar.timer); avisar.timer = setTimeout(() => { S.aviso = ''; desenharEstado(); }, 6000); }

  // ---------- montar: o adversário (só espécies: não há caixa do outro lado) ----------
  let seqAdv = Date.now() % 1e6;
  const novaPecaAdv = (e, extra) => ({ k: `a${(seqAdv++).toString(36)}`, id: e.id, nome: e.nome, tipos: e.tipos, alc: e.alc, nivel: 0, shiny: false, ...extra });
  const posicionarAdv = (manter) => { S.adv.casas = montarCasas(S.adv.pecas.map((p) => p.k), alcK, manter ? S.adv.casas : {}, S.adv.formacao || 'jogo', alcK); };
  function porNoAdv(e, extra) {
    if (!e) return false;
    if (S.adv.pecas.length >= TIME_MAX) { avisar('O time adversário já tem 5. Tire alguém pelo × para pôr outro.'); return false; }
    S.adv.pecas.push(novaPecaAdv(e, extra));
    posicionarAdv(true); salvarAdv();
    return true;
  }
  function trocarAdv(nome, pecas) {
    S.adv = { nome: nome || '', pecas: pecas.slice(0, TIME_MAX), casas: {}, formacao: 'jogo' };
    S.escolhidoAdv = null; posicionarAdv(false); salvarAdv();
  }
  function moverAdv(k, casa) {
    if (!peca(k)) return;
    const dono = Object.keys(S.adv.casas).find((x) => S.adv.casas[x] === casa);
    if (dono && dono !== k) S.adv.casas[dono] = S.adv.casas[k];
    S.adv.casas[k] = casa; S.adv.formacao = ''; S.escolhidoAdv = k; S.escolhido = null;
    salvarAdv(); desenharMontar();
  }

  // ---------- colar uma luta do tracker ----------
  // O tracker escreve "Fulano entra no tabuleiro com ✨Mega Charizard Y, ✨Mega Gyarados, …" no combate turno a turno, e no resumo de cada
  // time põe o nome do jogador no cabeçalho da tabela ("APZE DANO RECEBIDO ABATES") e cada pokémon numa linha com "Nv 790 · de pé" embaixo.
  // As casas da luta não aparecem no texto: os times entram pelo Auto-posicionar do jogo.
  const RX_ENTRA = /(\S+)\s+(?:entra no tabuleiro com|enters the board with|entra al tablero con)\s+(.+?)(?=\s+\d{1,2}:\d{2}\s|\s+\S+\s+(?:entra no tabuleiro|enters the board|entra al tablero)|$)/gi;
  const nomeLimpo = (s) => ({ nome: String(s).replace(/[✨*]/g, ' ').replace(/\s+/g, ' ').trim(), shiny: /✨/.test(s) });
  function lerLuta(txt) {
    const bruto = String(txt || '').replace(/\r/g, '');
    const brutos = [];
    let m;
    RX_ENTRA.lastIndex = 0;
    const plano = bruto.replace(/\s+/g, ' ');
    while ((m = RX_ENTRA.exec(plano)) && brutos.length < 2) brutos.push({ nome: m[1], pecas: m[2].split(',').map(nomeLimpo).filter((x) => x.nome) });
    // o resumo: dá o nível de cada um e serve sozinho quando o turno a turno não foi copiado
    const resumo = [];
    let atual = null;
    const linhas = bruto.split('\n').map((l) => l.replace(/\t/g, ' ').trim()).filter(Boolean);
    for (let i = 0; i < linhas.length; i++) {
      const l = linhas[i];
      const cab = l.match(/^(.+?)\s+(?:DANO|DAMAGE|DAÑO)\s+(?:RECEBIDO|TAKEN|RECIBIDO)\b/i);
      if (cab) { atual = { nome: cab[1], cab: true, pecas: [] }; resumo.push(atual); continue; }
      const nv = linhas[i + 1] && linhas[i + 1].match(/^(?:Nv|Lv|Nivel|Nível|Level)\.?\s*([\d.,]+)/i);
      if (nv && !/^(?:Nv|Lv|Nivel|Nível|Level)\b/i.test(l)) {
        if (!atual || atual.pecas.length >= TIME_MAX) { atual = { nome: '', pecas: [] }; resumo.push(atual); }
        atual.pecas.push({ ...nomeLimpo(l), nivel: Number(nv[1].replace(/[.,]/g, '')) || 0 });
      }
    }
    // Ctrl+A na página do jogador traz "Apze / Nível 6.115" do perfil, que parece um pokémon com nível: havendo cabeçalho de time, só ele vale
    const comCab = resumo.filter((t) => t.cab && t.pecas.length);
    const doResumo = comCab.length ? comCab : resumo.filter((t) => t.pecas.some((p) => acharNome(p.nome)));
    let times = brutos.length ? brutos : doResumo.slice(0, 2);
    // nada no formato do tracker: uma lista de nomes separados por vírgula ou linha
    if (!times.length) times = [{ nome: '', pecas: bruto.split(/[,;\n]/).map(nomeLimpo).filter((x) => x.nome && acharNome(x.nome)).slice(0, TIME_MAX) }];
    const niveis = new Map();
    // com mais de uma luta aberta na página, vale o nível da primeira
    for (const t of doResumo) for (const p of t.pecas) { const e = acharNome(p.nome); if (e && p.nivel) for (const k of [`${chave(t.nome)}|${e.id}`, `*|${e.id}`]) if (!niveis.has(k)) niveis.set(k, p.nivel); }
    return times.map((t, i) => {
      const pecas = t.pecas.slice(0, TIME_MAX).map((p) => {
        const e = acharNome(p.nome);
        return e ? { e, shiny: p.shiny, nivel: p.nivel || niveis.get(`${chave(t.nome)}|${e.id}`) || niveis.get(`*|${e.id}`) || 0, nome: e.nome } : { e: null, nome: p.nome };
      });
      return { nome: t.nome || (times.length > 1 ? `Time ${i + 1}` : ''), pecas };
    }).filter((t) => t.pecas.some((p) => p.e));
  }

  function abrirColar() {
    const antes = document.activeElement;
    const d = document.createElement('dialog');
    d.className = 'pim-dialogo pv-colar';
    d.setAttribute('aria-labelledby', 'pv-colar-tit');
    d.innerHTML = `<h3 id="pv-colar-tit">Colar uma luta do tracker</h3>
      <p>No tracker do jogo, abra uma partida (a setinha ▼ de uma das últimas lutas de um jogador), selecione o resumo dos dois times ou o começo do combate turno a turno e copie. Ctrl+A na página também serve. Uma lista de nomes separados por vírgula funciona igual.</p>
      <textarea class="pv-campo pv-colar-txt" rows="6" placeholder="Cole aqui com Ctrl+V" aria-label="Texto da luta"></textarea>
      <div class="pv-colar-res" aria-live="polite"></div>
      <p class="pv-colar-nota">O texto do tracker não diz em que casa cada um estava: os dois times entram como o Auto-posicionar do jogo, e você arrasta para ajustar.</p>
      <div class="pim-dialogo-acoes"><button type="button" class="btn" data-x="cancelar">Cancelar</button><button type="button" class="btn" data-x="adv" disabled>Só o adversário</button><button type="button" class="btn pr" data-x="sim" disabled>Simular a luta</button></div>`;
    const txt = d.querySelector('textarea');
    const res = d.querySelector('.pv-colar-res');
    const bAdv = d.querySelector('[data-x="adv"]');
    const bSim = d.querySelector('[data-x="sim"]');
    let times = [];
    let baixo = 0;
    const nomeT = (t, i) => t.nome || (times.length > 1 ? `Time ${i + 1}` : 'o time colado');
    const desenhar = () => {
      const cima = times.length > 1 ? 1 - baixo : 0;
      const naoAchou = times.flatMap((t) => t.pecas.filter((p) => !p.e).map((p) => p.nome));
      res.innerHTML = !txt.value.trim() ? '' : !times.length ? '<p class="pv-colar-aviso">Nenhum pokémon reconhecido neste texto. Copie a parte com os nomes dos pokémon de cada time.</p>'
        : times.map((t, i) => `<div class="pv-colar-time"><div class="pv-colar-cab"><b>${esc(nomeT(t, i))}</b><span>${times.length > 1 ? (i === baixo ? 'embaixo, no lugar do seu time' : 'em cima, adversário') : ''}</span></div>
            <div class="pv-colar-pecas">${t.pecas.filter((p) => p.e).map((p) => `<span class="pv-colar-pk" title="${esc(p.nome)}${p.nivel ? ` · Nv ${fmt(p.nivel)}` : ''}"><img src="${sprite(p.e.id, p.shiny)}" alt="" />${esc(p.nome)}</span>`).join('')}</div></div>`).join('')
          + (times.length > 1 ? `<div class="pv-colar-lado"><span>Embaixo fica</span><div class="seg" role="group" aria-label="Time de baixo">${times.map((t, i) => `<button type="button" data-baixo="${i}" class="${i === baixo ? 'on' : ''}" aria-pressed="${i === baixo}">${esc(nomeT(t, i))}</button>`).join('')}</div></div>` : '')
          + (naoAchou.length ? `<p class="pv-colar-aviso">Não reconheci: ${esc(naoAchou.join(', '))}.${catalogo ? '' : ' Abra o jogo numa conta uma vez para o app aprender os nomes das Megas e formas do jogo.'}</p>` : '');
      bAdv.disabled = bSim.disabled = !times.length;
      bAdv.textContent = times.length ? `Só ${nomeT(times[cima], cima)} como adversário` : 'Só o adversário';
      bSim.textContent = times.length > 1 ? 'Simular a luta inteira' : 'Simular com este time embaixo';
    };
    let timer = 0;
    txt.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { times = lerLuta(txt.value); baixo = 0; desenhar(); }, 150); });
    res.addEventListener('click', (e) => { const b = e.target.closest('[data-baixo]'); if (b) { baixo = Number(b.dataset.baixo); desenhar(); } });
    const pecasAdv = (t) => t.pecas.filter((p) => p.e).map((p) => novaPecaAdv(p.e, { nivel: p.nivel, shiny: p.shiny }));
    d.querySelector('.pim-dialogo-acoes').addEventListener('click', (e) => {
      const b = e.target.closest('[data-x]'); if (!b) return;
      if (b.dataset.x === 'adv' && times.length) {
        const i = times.length > 1 ? 1 - baixo : 0;
        trocarAdv(nomeT(times[i], i), pecasAdv(times[i]));
        if (S.conta < 0 && !S.sim.pecas.length) avisar('Adversário no tabuleiro. Para ver o seu lado, entre numa conta ou simule a luta inteira.');
        d.close(); abrirAba('montar'); desenharMontar(); return;
      }
      if (b.dataset.x === 'sim' && times.length) {
        const t = times[baixo];
        S.sim = { nome: nomeT(t, baixo), pecas: t.pecas.filter((p) => p.e).map((p, i) => ({ uid: -(i + 1), id: p.e.id, nome: p.e.nome, apelido: '', nivel: p.nivel || 0, shiny: !!p.shiny, poder: 0, alc: alcValido(p.e.alc), tipos: p.e.tipos })) };
        salvarSim();
        TIMES[SIM] = { ordem: S.sim.pecas.slice(0, TIME_MAX).map((p) => p.uid), casas: {}, formacao: 'jogo' };
        if (times.length > 1) trocarAdv(nomeT(times[1 - baixo], 1 - baixo), pecasAdv(times[1 - baixo]));
        d.close(); abrirAba('montar'); trocarConta(SIM); return;
      }
      d.close();
    });
    d.addEventListener('close', () => { d.remove(); if (antes && antes.isConnected) antes.focus(); });
    document.body.appendChild(d);
    d.showModal();
    txt.focus();
  }

  // ---------- análise ----------
  function analisar() {
    const time = S.ordem.map(pk).filter(Boolean);
    const perto = time.filter((p) => p.alc === 1).length;
    const fq = W.TIPOS.map((t) => ({ t, fracos: time.map((p) => ({ p, x: W.efetividade(t, p.tipos) })).filter((f) => f.x >= 2) }))
      .filter((x) => x.fracos.length >= 2).sort((a, b) => b.fracos.length - a.fracos.length || b.fracos.filter((f) => f.x >= 4).length - a.fracos.filter((f) => f.x >= 4).length);
    const vistos = new Set();
    const ameacas = [];
    for (const m of META().slice(0, 20)) {
      if (vistos.has(m.nome)) continue;
      let melhor = null;
      for (const t of m.tipos) { const n = time.filter((p) => W.efetividade(t, p.tipos) >= 2); if (!melhor || n.length > melhor.n.length) melhor = { t, n }; }
      if (melhor && melhor.n.length >= 2) { vistos.add(m.nome); ameacas.push({ m, ...melhor }); }
    }
    ameacas.sort((a, b) => b.n.length - a.n.length || b.m.partidas - a.m.partidas);
    return { time, perto, longe: time.length - perto, fq: fq.map((x) => ({ t: x.t, fracos: x.fracos.map((f) => f.p), x4: x.fracos.filter((f) => f.x >= 4).map((f) => f.p) })), ameacas };
  }
  function sugerir(A, candidatos, maxPoder) {
    const fracosA = A.fq.map((x) => x.t);
    const topo = META().slice(0, 8);
    return candidatos.map((c) => {
      const porque = [], contra = [];
      let s = 0;
      if (A.time.length && A.perto < 2 && c.alc === 1) { s += 3; porque.push(`Falta quem segure a frente: o time tem ${A.perto} de perto`); }
      if (A.time.length && A.longe < 2 && c.alc > 1) { s += 3; porque.push(`Falta quem bata de longe: o time tem ${A.longe} atirador${A.longe === 1 ? '' : 'es'}`); }
      if (c.alc === 4 && !A.time.some((p) => p.alc === 4)) { s += 1; porque.push('Ataca até 4 casas: bate do fundo, longe da pancada'); }
      const cobre = fracosA.filter((t) => W.efetividade(t, c.tipos) <= 0.5);
      if (cobre.length) {
        s += 2 * cobre.length;
        const nomes = cobre.map((t) => NOME_TIPO[t]);
        porque.push(nomes.length > 1 ? `Resiste a ${lista(nomes)}, que pegam vários do time` : `Resiste a ${nomes[0]}, que pega ${A.fq.find((x) => x.t === cobre[0]).fracos.length} do time`);
      }
      const piora = fracosA.filter((t) => W.efetividade(t, c.tipos) >= 2);
      if (piora.length) { s -= 2 * piora.length; contra.push(`Também é fraco a ${lista(piora.map((t) => NOME_TIPO[t]))}`); }
      const fortes = [...new Set(topo.filter((m) => c.tipos.some((t) => W.efetividade(t, m.tipos) >= 2)).map((m) => m.nome))];
      if (fortes.length) { s += fortes.length * 0.7; porque.push(`Acerta com ×2 ${lista(fortes.slice(0, 3))}`); }
      if (maxPoder > 0 && c.poder) s += (c.poder / maxPoder) * 2;
      return { c, s, porque, contra };
    }).filter((x) => x.porque.length).sort((a, b) => b.s - a.s);
  }
  function ondeTexto(id, nivelTreinador) {
    const e = ESP[id];
    const o = e && e[3];
    if (o) {
      const [hunt, nivel, regiao, de] = o;
      const fechada = nivelTreinador && nivel > nivelTreinador ? ' · ainda fechada para esta conta' : '';
      return { texto: `${de ? `Evolui de ${de}: ` : ''}hunt ${hunt} (Nv ${fmt(nivel)}${regiao ? `, ${regiao}` : ''})${fechada}`, busca: de || hunt };
    }
    if (!e) return { texto: 'Onde caçar aparece depois de "Ler de novo"', busca: '' };
    if (/^(mega|primal) /i.test(e[0] || '')) return { texto: 'Mega Evolução: precisa da Mega Stone da espécie', busca: '' };
    return { texto: 'Não aparece nas hunts que o jogo mandou: pode vir de ovo, evento ou Outland', busca: '' };
  }

  // ---------- desenho: Montar time ----------
  function desenharContas() {
    const alvo = $('#pv-contas');
    const contas = [0, 1, 2, 3].filter((i) => M.refConta(i) && (M.jogando(i) || (S.caixas.has(i) && !S.caixas.get(i).erro)));
    contas.push(SIM);
    alvo.hidden = contas.length < 2;
    alvo.innerHTML = contas.map((i) => `<button type="button" data-conta="${i}" class="${i === S.conta ? 'on' : ''}" aria-pressed="${i === S.conta}"${i === SIM ? ' title="As peças de uma luta colada do tracker ou escolhidas na mão"' : ''}>${esc(nomeDe(i))}</button>`).join('');
  }
  function desenharEstado() {
    const e = $('#pv-estado');
    const c = S.caixas.get(S.conta);
    e.classList.toggle('aviso', !!S.aviso || !!(c && c.erro));
    if (S.aviso) e.textContent = S.aviso;
    else if (S.lendo) e.textContent = `Lendo a caixa de ${nomeDe(S.conta)}…`;
    else if (c && c.erro) e.textContent = c.erro;
    else if (S.conta === SIM) e.textContent = `Simulação${S.sim.nome ? ` · time de ${S.sim.nome}` : ''}`;
    else if (c) e.textContent = `${nomeDe(S.conta)} · lido às ${new Date(c.em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
    else e.textContent = '';
    $('#pv-ler').hidden = S.conta < 0 || S.conta === SIM;
  }

  const MAX_CAIXA = 300;
  function desenharCaixa() {
    const c = caixa();
    const sim = !!(c && c.sim);
    const q = S.busca.trim().toLowerCase();
    $('#pv-caixa-tit').textContent = sim ? 'Peças da simulação' : 'Sua caixa';
    $('#pv-sim-add').hidden = !sim;
    $('#pv-caixa-sub').textContent = !c ? '' : sim ? `${S.sim.pecas.length ? `${fmt(S.sim.pecas.length)} da luta colada ou escolhidos aqui. ` : ''}Não são da sua caixa: o poder não aparece.`
      : `${fmt(c.lista.length)} pokémon, por poder na luta${c.nivel && c.nivel < c.nivelMin ? `. O PvP do jogo abre no nível ${fmt(c.nivelMin)} de treinador: esta conta está no ${fmt(c.nivel)}` : ''}`;
    const filtrados = c ? c.lista.filter((p) => (!S.filtroAlc || p.alc === S.filtroAlc)
      && (!q || p.nome.toLowerCase().includes(q) || (p.apelido && p.apelido.toLowerCase().includes(q)) || p.tipos.some((t) => (NOME_TIPO[t] || '').toLowerCase().includes(q)))) : [];
    const linhas = filtrados.slice(0, MAX_CAIXA).map((p) => {
      const no = S.ordem.includes(p.uid);
      const info = sim ? (p.nivel ? `Nv ${fmt(p.nivel)}` : 'Escolhido na mão') : `Nv ${fmt(p.nivel)} · Poder ${fmt(p.poder)}${p.apelido ? ` · “${esc(p.apelido)}”` : ''}`;
      return `<div class="pv-pk${no ? ' no-time' : ''}${S.escolhido === p.uid && !no ? ' sel' : ''}${sim ? ' com-x' : ''}" data-uid="${p.uid}" draggable="${!no}" tabindex="0" role="button" aria-pressed="${S.escolhido === p.uid}"
        title="${no ? 'Já está no time' : 'Arraste para uma casa, ou clique aqui e depois na casa. Enter ou duplo clique põe no time.'}">
        <img class="pv-spr" src="${sprite(p.id, p.shiny)}" alt="" loading="lazy" />
        <div style="min-width:0"><div class="pv-pk-nome">${esc(p.nome)}${p.shiny && !sim ? ' <span class="pv-tag">shiny</span>' : ''}</div>
          <div class="pv-pk-info">${info}</div>
          <div class="pv-tipos">${tiposHTML(p.tipos)}${no ? '<span class="pv-tag">no time</span>' : ''}</div></div>
        ${alcHTML(p.alc)}${sim ? `<button type="button" class="pv-tira" data-sim-tira="${p.uid}" title="Tirar da simulação" aria-label="Tirar ${esc(p.nome)} da simulação"><i class="ic ic-x" aria-hidden="true"></i></button>` : ''}</div>`;
    });
    if (c && !filtrados.length) linhas.push(`<p class="pv-mais">${sim ? (c.lista.length ? 'Nenhum pokémon neste filtro.' : 'Nenhuma peça ainda: escolha um pokémon no campo acima ou cole uma luta do tracker.') : c.lista.length ? 'Nenhum pokémon neste filtro.' : 'Esta conta não tem pokémon.'}</p>`);
    if (filtrados.length > MAX_CAIXA) linhas.push(`<p class="pv-mais">e mais ${fmt(filtrados.length - MAX_CAIXA)}: use a busca ou o filtro de alcance.</p>`);
    $('#pv-lista').innerHTML = linhas.join('');
  }

  // quem foi clicado no tabuleiro (do seu lado ou do adversário) e de onde ele ataca
  function selecionado() {
    if (S.escolhido != null && S.casas[S.escolhido] != null && pk(S.escolhido)) { const p = pk(S.escolhido); return { lado: 'meu', p, pos: CASAS[S.casas[S.escolhido]], alc: p.alc }; }
    if (S.escolhidoAdv && S.adv.casas[S.escolhidoAdv] != null && peca(S.escolhidoAdv)) { const p = peca(S.escolhidoAdv); return { lado: 'dele', p, pos: DELE[S.adv.casas[p.k]], alc: alcValido(p.alc) }; }
    return null;
  }
  const meusNoTab = () => S.ordem.filter((u) => pk(u) && S.casas[u] != null).map((u) => ({ p: pk(u), pos: CASAS[S.casas[u]] }));
  const delesNoTab = () => S.adv.pecas.filter((p) => S.adv.casas[p.k] != null).map((p) => ({ p, pos: DELE[S.adv.casas[p.k]] }));

  function desenharTabuleiro() {
    const minhas = new Map(meusNoTab().map((x) => [x.pos.casa, x.p]));
    const deles = new Map(delesNoTab().map((x) => [x.pos.casa, x.p]));
    const f = selecionado();
    const noAlc = (c) => f && dist(f.pos, c) <= f.alc;
    const partes = [];
    for (const c of DELE) {
      const p = deles.get(c.casa);
      const eu = f && f.lado === 'dele' && p === f.p;
      const cls = `pv-casa dele${eu ? ' sel' : ''}${noAlc(c) && !eu ? ' alcance' : ''}${p && f && f.lado === 'meu' && noAlc(c) ? ' na-mira' : ''}`;
      const foco = p || S.escolhidoAdv ? ' tabindex="0" role="button"' : '';
      const rot = p ? `${p.nome}, do adversário, ${c.fileira + 1}ª fileira dele: clique para ver o alcance` : `Casa ${c.casa + 1} do adversário${S.escolhidoAdv ? ': clique para pôr o escolhido dele aqui' : ''}`;
      partes.push(`<div class="${cls}" style="grid-column:${c.cx - 10};grid-row:${c.cy - 7}" data-casa-adv="${c.casa}"${foco} aria-label="${esc(rot)}"${p ? ` title="${esc(`${p.nome} (adversário): clique para ver o alcance; arraste para outra casa dele`)}" data-adv="${p.k}" draggable="true"` : ''}>${p ? `<img src="${sprite(p.id, p.shiny)}" alt="" />${alcHTML(p.alc)}` : ''}</div>`);
    }
    partes.push('<div class="pv-meio">meio da arena</div>');
    for (const c of CASAS) {
      const p = minhas.get(c.casa);
      const eu = f && f.lado === 'meu' && p === f.p;
      const cls = `pv-casa minha${eu ? ' sel' : ''}${noAlc(c) && !eu ? ' alcance' : ''}${p && f && f.lado === 'dele' && noAlc(c) ? ' na-mira' : ''}`;
      const rot = p ? `${p.nome}, ${c.fileira + 1}ª fileira: clique para ver o alcance` : `Casa ${c.casa + 1}, ${c.fileira + 1}ª fileira${S.escolhido != null ? ': clique para pôr aqui' : ''}`;
      partes.push(`<div class="${cls}" style="grid-column:${c.cx - 10};grid-row:${c.cy - 6}" data-casa="${c.casa}" tabindex="0" role="button" aria-label="${esc(rot)}" title="${esc(p ? `${p.nome}: clique para ver o alcance; arraste para outra casa` : `Casa ${c.casa + 1} (${c.fileira + 1}ª fileira)`)}"${p ? ` data-uid="${p.uid}" draggable="true"` : ''}>${p ? `<img src="${sprite(p.id, p.shiny)}" alt="" />${alcHTML(p.alc)}` : ''}</div>`);
    }
    partes.push(`<span class="pv-lado" style="top:60px">${S.adv.pecas.length && S.adv.nome ? esc(S.adv.nome) : 'adversário'}</span><span class="pv-lado" style="top:calc(50% + 70px)">${S.conta === SIM && S.sim.nome ? esc(S.sim.nome) : 'seu lado'}</span>`);
    $('#pv-tab').innerHTML = partes.join('');
    desenharDica(f);
    const c = caixa();
    const jogo = c && c.jogo && c.jogo.time && c.jogo.time.filter((u) => c.porUid.has(u));
    $('#pv-do-jogo').hidden = !(jogo && jogo.length);
    $('#pv-espelhar').disabled = !S.ordem.length;
  }

  function desenharDica(f) {
    const dica = $('#pv-dica');
    const meus = meusNoTab(), deles = delesNoTab();
    if (f) {
      const outros = f.lado === 'meu' ? deles : meus;
      const alvos = outros.filter((x) => dist(f.pos, x.pos) <= f.alc).map((x) => x.p.nome);
      let txt = `<b>${esc(f.p.nome)}</b>${f.lado === 'dele' ? ' (adversário)' : ''} ${descAlc(f.alc)} e está na ${f.pos.fileira + 1}ª fileira${f.lado === 'dele' ? ' dele' : ''}. `;
      if (outros.length) txt += alvos.length ? `Do lugar de início já alcança <b>${esc(lista(alvos))}</b>.` : `Do lugar de início ainda não alcança ninguém ${f.lado === 'meu' ? 'do adversário' : 'do seu lado'}: precisa andar até eles.`;
      else if (f.lado === 'meu') {
        const chega = DELE.filter((c) => dist(f.pos, c) <= f.alc).map((c) => c.fileira);
        txt += chega.length ? `Daqui já alcança até a <b>${Math.max(...chega) + 1}ª fileira do adversário</b>.` : 'Daqui ainda não alcança o lado do adversário: precisa andar ou esperar ele chegar.';
      }
      dica.innerHTML = txt;
    } else if (S.escolhido != null && pk(S.escolhido)) dica.innerHTML = `<b>${esc(pk(S.escolhido).nome)}</b> escolhido: clique numa casa da sua metade para pôr ele lá.`;
    else if (meus.length && deles.length) {
      const meusAlc = meus.filter((m) => deles.some((x) => dist(m.pos, x.pos) <= alcValido(m.p.alc))).length;
      const delesAlc = deles.filter((x) => meus.some((m) => dist(x.pos, m.pos) <= alcValido(x.p.alc))).length;
      dica.innerHTML = `No começo, antes de andar: <b>${meusAlc} de ${meus.length}</b> do seu lado já alcançam alguém, e <b>${delesAlc} de ${deles.length}</b> do adversário já alcançam você. Clique numa peça para ver quem ela pega.`;
    } else dica.textContent = S.ordem.length ? 'Clique num pokémon do tabuleiro para ver até onde ele alcança.' : 'Arraste um pokémon da caixa para uma casa da sua metade, ou clique nele e depois na casa. Até 5.';
  }

  function desenharAdv() {
    const a = S.adv;
    $('#pv-adv-nome').textContent = a.pecas.length && a.nome ? `· ${a.nome}` : '';
    $('#pv-adv-limpar').hidden = !a.pecas.length;
    const sel = $('#pv-adv-form');
    sel.hidden = !a.pecas.length;
    sel.innerHTML = (a.formacao ? '' : '<option value="" selected>Arrastada à mão</option>') + FORMACOES.map((f) => `<option value="${f.id}"${f.id === a.formacao ? ' selected' : ''}>${esc(f.nome)}</option>`).join('');
    $('#pv-adv-meta').disabled = !META().length;
    const chips = a.pecas.map((p) => `<span class="pv-adv-chip${S.escolhidoAdv === p.k ? ' sel' : ''}"><img src="${sprite(p.id, p.shiny)}" alt="" />${esc(p.nome)}${alcHTML(p.alc)}<button type="button" class="pv-tira" data-adv-tira="${p.k}" title="Tirar do time adversário" aria-label="Tirar ${esc(p.nome)} do time adversário"><i class="ic ic-x" aria-hidden="true"></i></button></span>`);
    const caixaChips = $('#pv-adv-pecas');
    caixaChips.querySelectorAll('.pv-adv-chip, .pv-adv-vazio').forEach((x) => x.remove());
    caixaChips.insertAdjacentHTML('afterbegin', chips.join('') || '<span class="pv-adv-vazio">Nenhum adversário: escolha os pokémon aqui, use os 5 do meta ou cole uma luta.</span>');
    $('#pv-adv-busca').hidden = a.pecas.length >= TIME_MAX;
  }

  // miniatura de cada formação com o time de agora (ou um time de exemplo: 2 de perto e 3 atiradores)
  const EXEMPLO = { x1: 1, x2: 1, x3: 2, x4: 3, x5: 4 };
  function desenharFormacoes() {
    const ordem = S.ordem.filter((u) => pk(u));
    const usa = ordem.length ? { ordem, alc: alcU, poder: poderU } : { ordem: Object.keys(EXEMPLO), alc: (k) => EXEMPLO[k], poder: (k) => EXEMPLO[k] };
    $('#pv-form').innerHTML = FORMACOES.map((f) => {
      const casas = montarCasas(usa.ordem, usa.alc, {}, f.id, usa.poder);
      const ocup = new Map(Object.entries(casas).map(([u, c]) => [c, usa.alc(isNaN(u) ? u : Number(u))]));
      const cel = CASAS.map((c) => { const a = ocup.get(c.casa); return `<i style="grid-column:${c.cx - 10};grid-row:${c.fileira + 1}"${a ? ` class="${a === 1 ? 'perto' : 'longe'}"` : ''}></i>`; }).join('');
      const on = f.id === S.formacao;
      return `<button type="button" class="pv-fcard${on ? ' on' : ''}" data-f="${f.id}" aria-pressed="${on}" title="${esc(f.desc)}"><span class="pv-fmini" aria-hidden="true">${cel}</span><span>${esc(f.nome)}</span></button>`;
    }).join('');
    const atual = FORM[S.formacao];
    $('#pv-form-desc').innerHTML = atual ? `<b>${esc(atual.nome)}:</b> ${esc(atual.desc)}` : 'Posição feita à mão. Escolha uma formação para reorganizar o time, ou Espelhar para virar de lado.';
  }

  function desenharTime(A) {
    const c = caixa();
    const sim = !!(c && c.sim);
    $('#pv-time-tit').textContent = sim ? `Time de baixo${S.sim.nome ? `: ${S.sim.nome}` : ''}` : 'Seu time';
    const linhas = A.time.map((p) => `<div class="pv-membro"><img class="pv-spr" src="${sprite(p.id, p.shiny)}" alt="" />
      <div style="min-width:0"><div class="nome">${esc(p.nome)}</div><div class="poder">${sim ? (p.nivel ? `Nv ${fmt(p.nivel)}` : 'Simulação') : `Poder ${fmt(p.poder)}`} · ${CASAS[S.casas[p.uid]] ? `${CASAS[S.casas[p.uid]].fileira + 1}ª fileira` : 'sem casa'}</div></div>
      ${alcHTML(p.alc)}<button type="button" class="pv-tira" data-tira="${p.uid}" title="Tirar do time" aria-label="Tirar ${esc(p.nome)} do time"><i class="ic ic-x" aria-hidden="true"></i></button></div>`);
    const livres = TIME_MAX - A.time.length;
    if (livres) linhas.push(`<div class="pv-membro vaga">${livres === TIME_MAX ? 'Nenhum pokémon ainda: arraste da caixa para o tabuleiro' : `${livres} vaga${livres > 1 ? 's' : ''} livre${livres > 1 ? 's' : ''}`}</div>`);
    $('#pv-time').innerHTML = linhas.join('');
    const poder = A.time.reduce((s, p) => s + (p.poder || 0), 0);
    const barra = A.time.map((p) => `<i class="${p.alc === 1 ? 'perto' : 'longe'}"></i>`).join('') + '<i></i>'.repeat(livres);
    // fraquezas repetidas: cada tipo de golpe que tira o dobro (ou o quádruplo) de vida de 2 ou mais do time
    const fq = A.fq.length
      ? `<div class="pv-fq"><div class="pv-fq-tit">Fraquezas repetidas</div>
          <p class="pv-fq-sub">Tipos de golpe que tiram o dobro de vida de 2 ou mais do time. Quanto mais gente na linha, mais um adversário desse tipo machuca.</p>
          ${A.fq.slice(0, 4).map((x) => `<div class="pv-fq-linha">${tipoHTML(x.t)}<span><b>pega ${x.fracos.length}</b>: ${esc(lista(x.fracos.map((p) => `${p.nome}${x.x4.includes(p) ? ' (×4)' : ''}`)))}</span></div>`).join('')}
          <p class="pv-fq-sub">Para cobrir, ponha quem resiste a esses tipos (leva só metade): as sugestões abaixo já procuram isso.</p></div>`
      : (A.time.length >= 2 ? '<div><span class="chip ok">Sem fraqueza repetida: nenhum tipo pega 2 ou mais do time com dano dobrado</span></div>' : '');
    $('#pv-resumo').innerHTML = `<div class="pv-num">${sim ? `<b>${A.time.length}/5</b><span>no tabuleiro · simulação, sem poder</span>` : `<b>${fmt(poder)}</b><span>poder na luta · ${A.time.length}/5 no tabuleiro</span>`}</div>
      <div><div class="pv-barra" aria-hidden="true">${barra}</div><div class="pv-legenda" style="margin-top:6px"><span><i class="perto"></i>${A.perto} de perto (seguram a frente)</span><span><i class="longe"></i>${A.longe} de longe</span></div></div>
      ${fq}`;
  }

  // contra o adversário do tabuleiro: pelos tipos de cada um (o golpe forte de cada pokémon é do tipo dele)
  function desenharContra(A) {
    const adv = S.adv.pecas;
    $('#pv-contra-card').hidden = !adv.length;
    if (!adv.length) return;
    const linhas = adv.map((e) => {
      const leva = A.time.filter((p) => e.tipos.some((t) => W.efetividade(t, p.tipos) >= 2)).map((p) => p.nome);
      const da = A.time.filter((p) => p.tipos.some((t) => W.efetividade(t, e.tipos) >= 2)).map((p) => p.nome);
      return { e, leva, da };
    });
    const pegos = linhas.filter((x) => x.da.length).length;
    const perigo = linhas.filter((x) => x.leva.length >= 2).length;
    $('#pv-contra-sub').textContent = A.time.length
      ? `Seu time acerta ${pegos} de ${adv.length} com ×2; ${perigo ? `${perigo} deles acerta${perigo > 1 ? 'm' : ''} 2 ou mais dos seus com ×2` : 'nenhum deles acerta 2 ou mais dos seus com ×2'}.`
      : 'Ponha pokémon do seu lado para comparar.';
    $('#pv-contra').innerHTML = linhas.map(({ e, leva, da }) => `<div class="pv-sug-item"><img class="pv-spr" src="${sprite(e.id, e.shiny)}" alt="" /><div style="min-width:0"><div class="pv-sug-cab"><b>${esc(e.nome)}</b>${alcHTML(e.alc)}${tiposHTML(e.tipos)}</div>
      <ul class="pv-porque">${A.time.length ? `<li${da.length ? '' : ' class="contra"'}>${da.length ? `Você acerta ele com ×2: ${esc(lista(da))}` : 'Ninguém do seu time acerta ele com ×2'}</li>${leva.length ? `<li class="contra">Ele acerta com ×2: ${esc(lista(leva))}</li>` : ''}` : ''}</ul>
      ${e.nivel ? `<div class="pv-sug-rodape"><small>Nv ${fmt(e.nivel)} na luta colada</small></div>` : ''}</div></div>`).join('');
  }

  function desenharSugestoes(A) {
    const c = caixa();
    const sim = !!(c && c.sim);
    const noTime = new Set(A.time.map((p) => p.id));
    const metaPor = new Map(META().map((m) => [m.id, m]));
    const vazioTime = 'Aparece quando o time tiver pokémon.';
    // para completar: da caixa, um por espécie (o de mais poder), fora as espécies que já estão no time
    let sug = [];
    if (c && A.time.length < TIME_MAX) {
      const porEspecie = new Map();
      for (const p of c.lista) if (!S.ordem.includes(p.uid) && !noTime.has(p.id) && !porEspecie.has(p.id)) porEspecie.set(p.id, p);
      sug = sugerir(A, [...porEspecie.values()], c.lista[0] ? c.lista[0].poder : 0).slice(0, 3);
    }
    $('#pv-sug').innerHTML = A.time.length >= TIME_MAX ? '<p class="pv-vazio-txt">Time completo. Para trocar, tire alguém pelo × em Seu time, ou arraste outro por cima dele.</p>'
      : sug.length ? sug.map(({ c: p, porque, contra }) => {
        const m = metaPor.get(p.id);
        return `<div class="pv-sug-item"><img class="pv-spr" src="${sprite(p.id, p.shiny)}" alt="" /><div style="min-width:0"><div class="pv-sug-cab"><b>${esc(p.nome)}</b>${alcHTML(p.alc)}${tiposHTML(p.tipos)}</div>
          <ul class="pv-porque">${porque.slice(0, 3).map((t) => `<li>${esc(t)}</li>`).join('')}${contra.map((t) => `<li class="contra">${esc(t)}</li>`).join('')}</ul>
          <div class="pv-sug-rodape"><small>${m ? `Meta: ${pct(m.wr)} de vitórias · ${mi(m.dano)} de dano por entrada` : sim ? 'Fora do top 200 do meta' : `Poder ${fmt(p.poder)} · fora do top 200 do meta`}</small><button type="button" class="btn pv-mini" data-por="${p.uid}">Pôr no time</button></div></div></div>`;
      }).join('') : `<p class="pv-vazio-txt">${A.time.length ? (sim ? 'As peças da simulação não cobrem o que falta. Escolha mais pokémon na coluna da esquerda.' : 'A caixa não tem quem cubra o que falta neste time.') : 'Comece pondo um pokémon no tabuleiro: as sugestões saem do que falta no time.'}</p>`;

    $('#pv-ameacas').innerHTML = !META().length ? `<p class="pv-vazio-txt">${S.metaErro || 'Carregando o meta da semana…'}</p>`
      : A.ameacas.length ? A.ameacas.slice(0, 3).map(({ m, t, n }) => `<div class="pv-sug-item"><img class="pv-spr" src="${sprite(m.id)}" alt="" /><div style="min-width:0"><div class="pv-sug-cab"><b>${esc(m.nome)}</b>${alcHTML(alcDaEspecie(m.id))}${tiposHTML(m.tipos)}</div>
        <ul class="pv-porque"><li class="contra">Acerta ${n.length} do seu time com ${NOME_TIPO[t]} ×2 (${esc(n.map((p) => p.nome).join(', '))})</li></ul>
        <div class="pv-sug-rodape"><small>${mi(m.partidas)} de partidas na semana · ${pct(m.wr)} de vitórias</small><button type="button" class="btn pv-mini" data-adv-add="${m.id}" title="Põe no time adversário do tabuleiro">Contra ele</button></div></div></div>`).join('')
        : `<p class="pv-vazio-txt">${A.time.length ? 'Nenhum dos 20 mais usados acerta 2 ou mais do seu time com ×2.' : vazioTime}</p>`;

    let caca = [];
    if (c && !sim && A.time.length && META().length) {
      const tenho = new Set(c.lista.map((p) => p.id));
      const cands = [];
      const vistos = new Set();
      for (const m of META().slice(0, 60)) {
        if (tenho.has(m.id) || vistos.has(m.id) || !alcDaEspecie(m.id)) continue;
        vistos.add(m.id);
        cands.push({ id: m.id, nome: m.nome, tipos: m.tipos, alc: alcDaEspecie(m.id), poder: 0 });
      }
      caca = sugerir(A, cands, 0).slice(0, 2);
    }
    $('#pv-cacar').innerHTML = caca.length ? caca.map(({ c: e, porque }) => {
      const o = ondeTexto(e.id, c.nivel);
      return `<div class="pv-sug-item"><img class="pv-spr" src="${sprite(e.id)}" alt="" /><div style="min-width:0"><div class="pv-sug-cab"><b>${esc(e.nome)}</b>${alcHTML(e.alc)}${tiposHTML(e.tipos)}</div>
        <ul class="pv-porque">${porque.slice(0, 2).map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
        <div class="pv-sug-rodape"><small>${esc(o.texto)}</small>${o.busca ? `<button type="button" class="btn pv-mini" data-hunt="${esc(o.busca)}" title="Abre Guia > Hunts e chefes com a busca pronta">Ver hunts</button>` : ''}</div></div></div>`;
    }).join('') : `<p class="pv-vazio-txt">${sim ? 'Na simulação não há caixa para comparar: o que caçar sai do time de uma conta sua.' : !A.time.length ? vazioTime : !META().length ? 'Precisa do meta da semana.' : 'Do top 60 do meta, a sua caixa já tem o que este time precisa.'}</p>`;
  }

  function desenharMontar() {
    const c = S.caixas.get(S.conta);
    const semConta = S.conta !== SIM && (S.conta < 0 || (!S.lendo && (!c || (c.erro && !M.jogando(S.conta)))));
    $('#pv-montar').hidden = !!semConta;
    $('#pv-sem-conta').hidden = !semConta;
    desenharContas(); desenharEstado();
    if (semConta) {
      const alvo = $('#pv-sem-conta');
      M.semConta(alvo, 'A caixa de pokémon vem de uma conta logada. Entre no jogo em pelo menos uma conta e volte aqui. O meta da semana e a simulação de uma luta do tracker funcionam sem conta.', 448);
      const acoes = alvo.querySelector('.vazio-acoes') || alvo;
      acoes.insertAdjacentHTML('beforeend', '<button type="button" class="btn" data-colar><i class="ic ic-clipboard-text" aria-hidden="true"></i>Colar luta do tracker</button><button type="button" class="btn" data-sim-vazia>Simular na mão</button>');
      return;
    }
    const A = analisar();
    desenharCaixa(); desenharTabuleiro(); desenharAdv(); desenharFormacoes(); desenharTime(A); desenharContra(A); desenharSugestoes(A);
  }

  // ---------- desenho: Meta da semana ----------
  const dataCurta = (iso) => { const [, m, d] = String(iso).split('-'); return `${d}/${m}`; };
  function desenharMetaEstado() {
    const e = $('#pv-meta-estado');
    e.classList.toggle('aviso', !!S.metaErro);
    e.textContent = S.metaCarregando ? 'Baixando o meta do tracker do jogo…' : S.metaErro
      || (S.meta ? `Semana de ${dataCurta(S.meta.temporada)} · ${fmt(S.meta.total)} espécies jogadas · ${mi(S.meta.amostra)} de entradas · baixado às ${new Date(S.meta.em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} · clique no título de uma coluna para ordenar` : '');
  }
  function papelDe(m) {
    if (m.dano < 3000 && m.rec < 5000) return 'Pouco impacto';
    if (m.dano >= m.rec * 1.2) return 'Dano';
    if (m.rec >= m.dano * 1.2 && m.rec >= 9000) return 'Tanque';
    return 'Equilíbrio';
  }
  function desenharMeta() {
    desenharMetaEstado();
    document.querySelectorAll('#pv-faixa button').forEach((b) => { const on = b.dataset.f === S.faixa; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    const sel = $('#pv-temporada');
    const temps = (S.meta && S.meta.temporadas) || [];
    sel.innerHTML = temps.map((t) => `<option value="${esc(t.temporada)}"${t.temporada === S.temporada ? ' selected' : ''}>Semana de ${dataCurta(t.temporada)} · ${t.amostra ? `${mi(t.amostra)} de entradas` : 'começando'}</option>`).join('');
    sel.hidden = !temps.length;
    const { col, dir } = S.metaOrdem;
    document.querySelectorAll('#pv-meta-cab th[data-ord]').forEach((th) => {
      const on = th.dataset.ord === col;
      th.setAttribute('aria-sort', on ? (dir < 0 ? 'descending' : 'ascending') : 'none');
      th.classList.toggle('on', on); th.classList.toggle('sobe', on && dir > 0);
    });
    const linhas = META();
    const max = linhas.length ? Math.max(...linhas.map((m) => m.partidas)) : 1;
    const vis = linhas.map((m, i) => ({ m, i, alc: alcDaEspecie(m.id) })).filter((x) => !S.metaAlc || x.alc === S.metaAlc)
      .sort((a, b) => dir * ((a.m[col] || 0) - (b.m[col] || 0)) || a.i - b.i);
    $('#pv-meta-linhas').innerHTML = vis.length ? vis.map(({ m, i, alc }) => {
      const wr = m.wr >= 0.52 ? 'pv-bom' : m.wr <= 0.48 ? 'pv-ruim' : '';
      return `<tr><td class="pos">${i + 1}</td>
        <td><div class="pv-quem"><img class="pv-spr" src="${sprite(m.id)}" alt="" loading="lazy" /><div><b>${esc(m.nome)}</b><div class="pv-tipos">${tiposHTML(m.tipos)}</div></div></div></td>
        <td>${alc ? alcHTML(alc) : '<span class="lv-muted" title="Entre numa conta para o app ler o alcance desta espécie">?</span>'}</td><td><span class="chip">${papelDe(m)}</span></td>
        <td class="n"><div class="pv-uso"><i style="--p:${((m.partidas / max) * 100).toFixed(1)}%"></i>${mi(m.partidas)}</div></td>
        <td class="n ${wr}">${pct(m.wr)}</td><td class="n">${fmt(m.dano)}</td><td class="n">${fmt(m.rec)}</td><td class="n">${fmt2(m.abates)}</td><td class="n">${pct(m.sob, 0)}</td>
        <td class="pv-acao"><button type="button" class="pv-tira" data-adv-add="${m.id}" title="Pôr no time adversário do tabuleiro (Montar time)" aria-label="Pôr ${esc(m.nome)} no time adversário"><i class="ic ic-plus" aria-hidden="true"></i></button></td></tr>`;
    }).join('') : `<tr class="vazio"><td colspan="11">${S.metaCarregando ? 'Baixando…' : linhas.length ? 'Nenhuma espécie com este alcance no top 200.' : (S.metaErro || 'Sem dados.')}</td></tr>`;
  }

  // ---------- abrir, trocar de conta e de aba ----------
  async function trocarConta(c) {
    S.conta = c;
    if (c === SIM) S.caixas.set(SIM, caixaSim());
    carregarTime();
    S.lendo = c >= 0 && c !== SIM;
    desenharMontar();
    if (c < 0) return;
    await lerCaixa(c, false);
    S.lendo = false;
    // sai do time quem não está mais na caixa (vendido, sacrificado, tirado da simulação)
    const cx = caixa();
    if (cx) { const antes = S.ordem.length; S.ordem = S.ordem.filter((u) => cx.porUid.has(u)); if (S.ordem.length !== antes) { for (const u of Object.keys(S.casas)) if (!S.ordem.includes(Number(u))) delete S.casas[u]; salvarTime(); } }
    if (cx && S.ordem.some((u) => S.casas[u] == null)) { S.casas = montarCasas(S.ordem, alcU, S.casas, S.formacao || 'jogo', poderU); salvarTime(); }
    desenharMontar();
  }
  let abrindo = null;
  window.pvpAbriu = () => (abrindo = abrindo || (async () => {
    try {
      if (!S.meta) { await carregarMeta(false); desenharMeta(); }
      let c = S.conta === SIM ? SIM : S.conta >= 0 && M.refConta(S.conta) && M.jogando(S.conta) ? S.conta : M.contaAtiva();
      // nenhuma conta jogando e uma simulação guardada: volta para ela
      if (c !== SIM && !(c >= 0 && M.jogando(c)) && S.sim.pecas.length) c = SIM;
      await trocarConta(c);
      lerCatalogo().then(() => { if (S.aba === 'meta') desenharMeta(); else desenharMontar(); });
    } finally { abrindo = null; }
  })());

  function abrirAba(nome) {
    S.aba = nome;
    document.querySelectorAll('#pv-abas button').forEach((b) => { const on = b.dataset.aba === nome; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
    document.querySelectorAll('#view-pvp .pv-aba').forEach((s) => { s.hidden = s.dataset.aba !== nome; });
    if (nome === 'meta') desenharMeta();
  }

  function verHunts(busca) {
    if (typeof window.livesSetView !== 'function') return;
    window.livesSetView('guia');
    const aba = document.querySelector('#mc-abas button[data-aba="hunts"]');
    if (aba) aba.click();
    const campo = $('#mc-h-busca');
    if (campo) { campo.value = busca; campo.dispatchEvent(new Event('input', { bubbles: true })); campo.focus(); }
  }

  // um nome digitado ou escolhido na lista de espécies
  function especieDoCampo(campo, reclamar) {
    const v = campo.value.trim();
    if (!v) return null;
    const e = POR_NOME.get(chave(v)) ? especie(POR_NOME.get(chave(v))) : null;
    if (!e) { if (reclamar) avisar(`Não achei "${v}" na lista de espécies.`); return null; }
    campo.value = '';
    return e;
  }
  function addSim(e) {
    const uid = Math.min(0, ...S.sim.pecas.map((p) => p.uid)) - 1;
    S.sim.pecas.push({ uid, id: e.id, nome: e.nome, apelido: '', nivel: 0, shiny: false, poder: 0, alc: alcValido(e.alc), tipos: e.tipos });
    salvarSim(); S.caixas.set(SIM, caixaSim());
    if (S.ordem.length < TIME_MAX) porNoTime(uid); else desenharMontar();
  }
  function abrirSimVazia() {
    S.caixas.set(SIM, caixaSim());
    trocarConta(SIM).then(() => { const f = $('#pv-sim-add'); if (f) f.focus(); });
  }

  // ---------- eventos ----------
  function iniciar() {
    montarCat();
    $('#pv-abas').addEventListener('click', (e) => { const b = e.target.closest('button[data-aba]'); if (b) abrirAba(b.dataset.aba); });
    $('#pv-abas').addEventListener('keydown', (e) => {
      const abas = [...document.querySelectorAll('#pv-abas button')];
      const k = abas.indexOf(document.activeElement);
      const ir = { ArrowRight: k + 1, ArrowLeft: k - 1, Home: 0, End: abas.length - 1 }[e.key];
      if (k < 0 || ir === undefined) return;
      e.preventDefault();
      const alvo = abas[(ir + abas.length) % abas.length];
      alvo.focus(); abrirAba(alvo.dataset.aba);
    });
    $('#pv-contas').addEventListener('click', (e) => { const b = e.target.closest('button[data-conta]'); if (b && Number(b.dataset.conta) !== S.conta) trocarConta(Number(b.dataset.conta)); });
    $('#pv-ler').addEventListener('click', async () => {
      S.lendo = true; desenharEstado();
      if (!S.meta || S.metaErro) { await carregarMeta(false); if (S.aba === 'meta') desenharMeta(); }
      await lerCaixa(S.conta, true);
      S.lendo = false; desenharMontar();
    });
    $('#pv-form').addEventListener('click', (e) => { const b = e.target.closest('button[data-f]'); if (!b) return; S.formacao = b.dataset.f; posicionar(); salvarTime(); desenharMontar(); });
    $('#pv-espelhar').addEventListener('click', () => { for (const u of S.ordem) if (S.casas[u] != null) S.casas[u] = espelho(S.casas[u]); S.formacao = ''; salvarTime(); desenharMontar(); });
    $('#pv-f-alc').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-a]'); if (!b) return;
      S.filtroAlc = Number(b.dataset.a);
      $('#pv-f-alc').querySelectorAll('button').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
      desenharCaixa();
    });
    $('#pv-busca').addEventListener('input', (e) => { S.busca = e.target.value; desenharCaixa(); });
    $('#pv-limpar').addEventListener('click', () => { S.ordem = []; S.casas = {}; S.escolhido = null; S.formacao = 'jogo'; salvarTime(); desenharMontar(); });
    $('#pv-do-jogo').addEventListener('click', () => {
      const c = caixa(); if (!c || !c.jogo) return;
      S.ordem = c.jogo.time.filter((u) => c.porUid.has(u)).slice(0, TIME_MAX);
      const pedidas = {};
      for (const u of S.ordem) { const x = Number(c.jogo.casas && c.jogo.casas[u]); if (Number.isInteger(x)) pedidas[u] = x; }
      S.formacao = '';
      S.casas = montarCasas(S.ordem, alcU, pedidas, 'jogo', poderU);
      S.escolhido = null; salvarTime(); desenharMontar();
    });

    // adversário e simulação
    const campoEspecie = (campo, fazer) => {
      const ir = (reclamar) => { const e = especieDoCampo(campo, reclamar); if (e) fazer(e); };
      // escolher na lista vem como "insertReplacementText"; digitado, só entra com Enter
      campo.addEventListener('input', (e) => { if (!e.inputType || e.inputType === 'insertReplacementText') ir(false); });
      campo.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ir(true); } });
    };
    campoEspecie($('#pv-adv-busca'), (e) => { if (porNoAdv(e)) { desenharMontar(); $('#pv-adv-busca').focus(); } });
    campoEspecie($('#pv-sim-add'), addSim);
    $('#pv-adv-form').addEventListener('change', (e) => { S.adv.formacao = e.target.value; posicionarAdv(false); salvarAdv(); desenharMontar(); });
    $('#pv-adv-limpar').addEventListener('click', () => { trocarAdv('', []); desenharMontar(); });
    $('#pv-adv-meta').addEventListener('click', () => {
      const ids = [];
      for (const m of [...META()].sort((a, b) => b.partidas - a.partidas)) { if (!ids.includes(m.id) && especie(m.id)) ids.push(m.id); if (ids.length >= TIME_MAX) break; }
      const faixa = $(`#pv-faixa button[data-f="${S.faixa}"]`);
      trocarAdv(`5 mais usados${faixa && S.faixa !== 'todas' ? ` (${faixa.textContent})` : ''}`, ids.map((id) => novaPecaAdv(especie(id))));
      desenharMontar();
    });

    const lista = $('#pv-lista');
    const escolher = (u) => { S.escolhido = S.escolhido === u ? null : u; S.escolhidoAdv = null; desenharMontar(); };
    const escolherAdv = (k) => { S.escolhidoAdv = S.escolhidoAdv === k ? null : k; S.escolhido = null; desenharMontar(); };
    lista.addEventListener('click', (e) => { if (e.target.closest('[data-sim-tira]')) return; const r = e.target.closest('.pv-pk'); if (r && !r.classList.contains('no-time')) escolher(Number(r.dataset.uid)); });
    lista.addEventListener('dblclick', (e) => { const r = e.target.closest('.pv-pk'); if (r && !r.classList.contains('no-time')) porNoTime(Number(r.dataset.uid)); });
    lista.addEventListener('keydown', (e) => {
      const r = e.target.closest('.pv-pk'); if (!r || r.classList.contains('no-time') || e.target.closest('button')) return;
      if (e.key === 'Enter') { e.preventDefault(); porNoTime(Number(r.dataset.uid)); } else if (e.key === ' ') { e.preventDefault(); escolher(Number(r.dataset.uid)); }
    });
    const tab = $('#pv-tab');
    const clicarCasa = (c) => {
      if (c.classList.contains('dele')) {
        if (c.dataset.adv) escolherAdv(c.dataset.adv);
        else if (S.escolhidoAdv) moverAdv(S.escolhidoAdv, Number(c.dataset.casaAdv));
        return;
      }
      if (c.dataset.uid) { escolher(Number(c.dataset.uid)); return; }
      if (S.escolhido != null) porNaCasa(S.escolhido, Number(c.dataset.casa));
    };
    const focoDe = (c) => (c.classList.contains('dele') ? `#pv-tab [data-casa-adv="${c.dataset.casaAdv}"]` : `#pv-tab [data-casa="${c.dataset.casa}"]`);
    tab.addEventListener('click', (e) => { const c = e.target.closest('.pv-casa'); if (c) clicarCasa(c); });
    tab.addEventListener('keydown', (e) => { const c = e.target.closest('.pv-casa'); if (c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); const sel = focoDe(c); clicarCasa(c); const de = $(sel); if (de) de.focus(); } });
    // arrastar: da caixa para a casa, ou de uma casa para outra do mesmo lado (troca de lugar se estiver ocupada)
    let arrastando = null;
    let arrastandoAdv = null;
    const tela = $('#view-pvp');
    // espécie ainda sem sprite (recém-lançada): some o ícone quebrado, o nome continua
    tela.addEventListener('error', (e) => { if (e.target instanceof HTMLImageElement) e.target.style.visibility = 'hidden'; }, true);
    tela.addEventListener('dragstart', (e) => {
      const a = e.target.closest('[data-adv][draggable="true"]');
      if (a) { arrastandoAdv = a.dataset.adv; arrastando = null; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', arrastandoAdv); return; }
      const it = e.target.closest('[data-uid][draggable="true"]'); if (!it) return;
      arrastando = Number(it.dataset.uid); arrastandoAdv = null; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(arrastando));
    });
    const alvoDrop = (e) => e.target.closest(arrastandoAdv ? '.pv-casa.dele' : arrastando != null ? '.pv-casa.minha' : '.nada');
    tab.addEventListener('dragover', (e) => {
      const c = alvoDrop(e); if (!c) return;
      e.preventDefault();
      tab.querySelectorAll('.alvo-drop').forEach((x) => { if (x !== c) x.classList.remove('alvo-drop'); });
      c.classList.add('alvo-drop');
    });
    tab.addEventListener('dragleave', (e) => { const c = e.target.closest('.pv-casa'); if (c && !c.contains(e.relatedTarget)) c.classList.remove('alvo-drop'); });
    tab.addEventListener('drop', (e) => {
      const c = alvoDrop(e); if (!c) return;
      e.preventDefault();
      if (arrastandoAdv) { const k = arrastandoAdv; arrastandoAdv = null; moverAdv(k, Number(c.dataset.casaAdv)); return; }
      const u = arrastando; arrastando = null; porNaCasa(u, Number(c.dataset.casa));
    });
    tela.addEventListener('dragend', () => { arrastando = null; arrastandoAdv = null; tab.querySelectorAll('.alvo-drop').forEach((x) => x.classList.remove('alvo-drop')); });
    tela.addEventListener('click', (e) => {
      const t = e.target.closest('[data-tira]'); if (t) { tirar(Number(t.dataset.tira)); return; }
      const st = e.target.closest('[data-sim-tira]');
      if (st) { const u = Number(st.dataset.simTira); S.sim.pecas = S.sim.pecas.filter((p) => p.uid !== u); salvarSim(); S.caixas.set(SIM, caixaSim()); tirar(u); return; }
      const at = e.target.closest('[data-adv-tira]');
      if (at) { const k = at.dataset.advTira; S.adv.pecas = S.adv.pecas.filter((p) => p.k !== k); delete S.adv.casas[k]; if (S.escolhidoAdv === k) S.escolhidoAdv = null; if (!S.adv.pecas.length) S.adv.nome = ''; salvarAdv(); desenharMontar(); return; }
      const aa = e.target.closest('[data-adv-add]');
      if (aa) { const es = especie(aa.dataset.advAdd); if (es && porNoAdv(es)) { avisar(`${es.nome} entrou no time adversário (${S.adv.pecas.length}/5). Veja em Montar time.`); desenharMontar(); } return; }
      if (e.target.closest('[data-colar]')) { abrirColar(); return; }
      if (e.target.closest('[data-sim-vazia]')) { abrirSimVazia(); return; }
      const p = e.target.closest('[data-por]'); if (p) { porNoTime(Number(p.dataset.por)); return; }
      const h = e.target.closest('[data-hunt]'); if (h) verHunts(h.dataset.hunt);
    });

    // Meta da semana
    $('#pv-faixa').addEventListener('click', async (e) => {
      const b = e.target.closest('button[data-f]'); if (!b || b.dataset.f === S.faixa) return;
      S.faixa = b.dataset.f; desenharMeta();
      await carregarMeta(false); desenharMeta(); if (caixa()) desenharMontar();
    });
    $('#pv-temporada').addEventListener('change', async (e) => { S.temporada = e.target.value; await carregarMeta(false); desenharMeta(); if (caixa()) desenharMontar(); });
    $('#pv-m-alc').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-a]'); if (!b) return;
      S.metaAlc = Number(b.dataset.a);
      $('#pv-m-alc').querySelectorAll('button').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
      desenharMeta();
    });
    // ordenar pela coluna: o primeiro clique põe o maior em cima, o segundo inverte
    $('#pv-meta-cab').addEventListener('click', (e) => {
      const th = e.target.closest('th[data-ord]'); if (!th) return;
      const col = th.dataset.ord;
      S.metaOrdem = S.metaOrdem.col === col ? { col, dir: -S.metaOrdem.dir } : { col, dir: -1 };
      desenharMeta();
    });
    desenharMontar();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
