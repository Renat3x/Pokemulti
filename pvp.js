// Tela PvP: montar o time do tabuleiro (até 5 pokémon nas 30 casas da sua metade) com a caixa de uma conta, pôr um time adversário na
// outra metade (escolhido aqui, os 5 do meta ou colado de uma luta do tracker) e ver o meta.
// As regras são as do jogo: o tabuleiro, o alcance e a ordem do Auto-posicionar copiados de shared/pvp-tabuleiro.mjs (abaixo); o poder na luta
// e o alcance de cada pokémon calculados dentro da conta (window.__pimPvp e __pimPvpCatalogo, webview-preload.js); o meta do tracker do jogo
// (window.api.pvpMeta, guardado 12 h no computador); a tabela de tipos da Wiki (wiki-regras.js). SÓ CONSULTA: o time é salvo no jogo pelo
// jogador, e a luta de verdade roda no servidor do jogo, por isso o teste final é o Treinamento.
(() => {
  'use strict';
  const M = window.Mercado;
  const GIN = window.PvpGinasio;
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

  // as cores de cada tipo, escurecidas até o texto branco das etiquetas ter contraste de 4,5:1
  const COR = { normal: '#75755d', fire: '#c35223', water: '#3376c1', electric: '#90710b', grass: '#3c833c', ice: '#367e85', fighting: '#b03a30', poison: '#8e3f9e', ground: '#8f702c', flying: '#6270b7', psychic: '#c84375', bug: '#6e7c0f', rock: '#847426', ghost: '#65508f', dragon: '#5a3fe0', dark: '#5a4a40', steel: '#657689', fairy: '#ad5789' };
  const NOME_TIPO = { normal: 'Normal', fire: 'Fogo', water: 'Água', electric: 'Elétrico', grass: 'Planta', ice: 'Gelo', fighting: 'Lutador', poison: 'Veneno', ground: 'Terra', flying: 'Voador', psychic: 'Psíquico', bug: 'Inseto', rock: 'Pedra', ghost: 'Fantasma', dragon: 'Dragão', dark: 'Sombrio', steel: 'Aço', fairy: 'Fada' };
  const tipoHTML = (x) => (NOME_TIPO[x] ? `<span class="pv-tp" style="background:${COR[x]}">${NOME_TIPO[x]}</span>` : '');
  // "Z-Move FIRE" (do motor e do tracker) vira "Z-Move de Fogo"
  const nomeGolpe = (n) => String(n || '').replace(/^(Z-Move|TM) ([A-Z]+)$/, (x, q, t) => (NOME_TIPO[t.toLowerCase()] ? `${q} de ${NOME_TIPO[t.toLowerCase()]}` : x));
  const tiposHTML = (t) => (t || []).map(tipoHTML).join('');
  // passiva do PvP da espécie (data/pvp-passivas.js), pelo nome do catálogo do jogo
  const PAS = window.PVP_PASSIVAS;
  const passiva = (nome) => (PAS ? PAS.de(nome) : null);
  const pasHTML = (nome) => { const x = passiva(nome); return x ? `<span class="pv-pas" title="${esc(`Passiva do PvP: ${x.nome}. ${x.efeito}`)}">${esc(x.nome)}</span>` : ''; };
  // função no tabuleiro: o alcance decide atirador (2, 3 ou 4 casas); de perto, tanque é quem aguenta mais do que bate
  // (média de HP, DEF e SP.DEF dos stats-base contra o maior ataque). Sem stats-base embutidos, conta como dano de perto.
  const BASE = new Map((window.POKE_DATA || []).map((r) => [r[0], r[2]]));
  const FUNCOES = { tanque: 'Tanque', perto: 'Dano de perto', a2: 'Atirador de 2 casas', a3: 'Atirador de 3 casas', a4: 'Atirador de 4 casas' };
  function funcaoDe(p) {
    if (p.alc > 1) return `a${p.alc}`;
    const id = Number(p.id);
    // Mega (#3000 + dex) usa os stats-base da espécie de origem, uma aproximação
    const b = BASE.get(id >= 3000 && id < 4000 ? id % 1000 : id) || null;
    if (!b) return 'perto';
    return (b[0] + b[2] + b[4]) / 3 >= Math.max(b[1], b[3]) ? 'tanque' : 'perto';
  }
  // a etiqueta só aparece para quem luta encostado: o atirador já mostra o alcance no selo ao lado
  const funHTML = (p) => { const f = funcaoDe(p); return f === 'tanque' || f === 'perto' ? `<span class="pv-fun">${FUNCOES[f]}</span>` : ''; };
  // BST (soma dos stats-base) para as regras de passiva "BST até 500": mega (#3000+) sempre passa de 500; a de Outland segue a
  // espécie de origem (Wiki de 22/12/2026); espécie sem os stats embutidos fica sem conta (null)
  // quem tem mega também fica de fora (Wiki de 12/12): conta como acima de 500.
  // espécies que é ou têm mega: lidas do jogo junto com o catálogo (montarCat); até lá, a reserva copiada de
  // pokeidle.io/shared/megas.mjs (MEGAS + MEGAS_SEGUNDAS, campo base ?? dex) em 13/12/2026
  let TEM_MEGA = new Set([3, 6, 9, 15, 18, 26, 36, 65, 71, 80, 94, 115, 121, 127, 130, 142, 149, 150, 154, 160, 181, 208, 212, 214, 227,
    229, 248, 254, 257, 260, 282, 302, 303, 306, 308, 310, 319, 323, 334, 354, 358, 359, 362, 373, 376, 380, 381, 382, 383, 384, 398, 428,
    445, 448, 460, 475, 478, 485, 491, 500, 530, 531, 545, 560, 604, 609, 623, 652, 655, 658, 668, 670, 678, 687, 689, 691, 701, 719, 740,
    768, 780, 801, 807, 870, 952, 970, 978, 998, 9718]);
  const bstDe = (p) => {
    const id = Number(p.id);
    if ((id > 3000 && id < 4000) || [9006, 9026, 9150, 9359, 9445, 9448].includes(id) || TEM_MEGA.has(id >= 2001 && id < 3000 ? window.PIM_SPRITE_FORMAS[id] : id)) return 999; // mega, segunda mega (MEGAS_SEGUNDAS, #9000+dex) ou quem tem mega
    const b = BASE.get(id);
    return b ? b.reduce((s, x) => s + x, 0) : null;
  };
  const alcHTML = (a) => (!a ? '' : a === 1
    ? '<span class="pv-alc" role="img" aria-label="Corpo a corpo" title="Corpo a corpo: ataca a casa vizinha"><i class="ic ic-sword" aria-hidden="true"></i></span>'
    : `<span class="pv-alc" role="img" aria-label="Ataca até ${a} casas" title="Ataca até ${a} casas, em qualquer direção"><i class="ic ic-target" aria-hidden="true"></i>${a}</span>`);
  // espécie que o app ainda não leu no jogo: no tabuleiro conta como corpo a corpo, e o "?" avisa
  const ALC_INCERTO = 'Alcance desconhecido: conta como corpo a corpo até o app ler esta espécie no jogo (entre numa conta)';
  const incerto = (p) => !!p && (!!p.alcInc || !p.alc);
  const alcP = (p) => (incerto(p) ? `<span class="pv-alc incerto" role="img" aria-label="${ALC_INCERTO}" title="${ALC_INCERTO}">?</span>` : alcHTML(p.alc));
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

  // "Como o jogo" é o Auto-posicionar, o ponto de partida. As outras posições vêm das estratégias simuladas (pvp-melhorar.js).
  const FORMACOES = [
    { id: 'jogo', nome: 'Como o jogo', desc: 'O Auto-posicionar do jogo: corpo a corpo na frente, quem atira mais longe mais atrás.', listas: PRIORIDADE },
  ];
  const FORM = Object.fromEntries(FORMACOES.map((f) => [f.id, f]));
  // a formação guardada de um time; uma que saiu do app vira "à mão" (as casas continuam as mesmas)
  const formacaoDe = (f, padrao) => (typeof f !== 'string' ? padrao : FORM[f] ? f : '');

  // as casas de um time: quem pediu casa fica nela; os outros, na ordem do time, na primeira livre da formação (a mesma conta do
  // casasDaEquipe do jogo quando a formação é "Como o jogo")
  function montarCasas(ordem, alcDe, pedidas, fid) {
    const f = FORM[fid] || FORM.jogo;
    const usadas = new Set();
    const casas = {};
    for (const u of ordem) { const c = pedidas && pedidas[u]; if (Number.isInteger(c) && c >= 0 && c < 30 && !usadas.has(c)) { usadas.add(c); casas[u] = c; } }
    for (const u of ordem) {
      if (casas[u] != null) continue;
      const a = alcDe(u);
      const c = [...(f.listas[a] || []), ...PRIORIDADE[a]].find((x) => !usadas.has(x));
      usadas.add(c); casas[u] = c;
    }
    return casas;
  }

  // ---------- estado ----------
  const S = {
    aba: 'montar', conta: -1, caixas: new Map(),
    meta: null, metaErro: '', metaCarregando: false, faixa: 'todas', temporada: '', metaAlc: 0, metaVer: 'tier', metaTipo: '', metaQuem: '', metaBusca: '', metaAntes: null, metaOrdem: { col: 'partidas', dir: -1 },
    filtroAlc: 0, poderMin: 0, busca: '', formacao: 'jogo', escolhido: null, escolhidoAdv: null, ordem: [], casas: {}, aviso: '',
    adv: normAdv(ler('pim-pvp-adv', null)),
    visita: null,   // o time de outro jogador no seu lado, só para simular: { nome, pks: uid (negativo) -> pokémon, vistas }. Não é guardado
    gin: null,      // modo Ginásio: { conta, tipo, info, painel, rival, lendo, erro, adv (o adversário do Ranqueado, para voltar) }. Não é guardado
  };
  // nvPvp: o nível veio do tracker, que já mostra o nível comprimido do PvP (6.450 vira 815); sem a marca, é o nível de verdade.
  // Um time guardado antes da 1.2.29 não tem a marca: quem tinha nível (fora os de fora) vinha do tracker.
  function nvPvpDe(p) { return 'nvPvp' in p ? !!p.nvPvp : Number(p.nivel) > 0 && !(Number(p.fora) < 0); }
  // hp e z: a vida no tabuleiro e o Z-Move vistos numa luta do tracker (só de quem veio de lá)
  function daLuta(p) {
    const hp = Number(p.hp) || 0;
    if (!(hp > 0) || Number(p.fora) < 0) return {};
    return { hp, ...(p.z && W.TIPOS.includes(p.z.tipo) ? { z: { tipo: p.z.tipo, inicial: !!p.z.inicial } } : {}) };
  }
  function normAdv(a) {
    const pecas = (a && Array.isArray(a.pecas) ? a.pecas : []).filter((p) => p && p.k && p.id).slice(0, TIME_MAX)
      .map((p) => ({ k: String(p.k), id: Number(p.id), nome: String(p.nome || ''), tipos: Array.isArray(p.tipos) ? p.tipos : [], alc: Number(p.alc) || 0, nivel: Number(p.nivel) || 0, nvPvp: nvPvpDe(p), shiny: !!p.shiny, ...(Number(p.fora) < 0 ? { fora: Number(p.fora) } : {}), ...(p.ficha && p.ficha.stats ? { ficha: p.ficha, poder: Number(p.poder) || 0 } : {}), ...daLuta(p) }));
    const casas = {};
    for (const p of pecas) { const c = Number(a.casas && a.casas[p.k]); if (Number.isInteger(c) && c >= 0 && c < 30) casas[p.k] = c; }
    // vistas: as casas que uma luta sua mostrou deste time, para o selo e para voltar a elas
    const v = a && a.vistas && a.vistas.casas ? { em: Number(a.vistas.em) || 0, podio: a.vistas.podio === true, casas: {} } : null;
    if (v) for (const p of pecas) { const c = Number(a.vistas.casas[p.k]); if (Number.isInteger(c) && c >= 0 && c < 30) v.casas[p.k] = c; }
    // balanco: 'nivelado' = na simulação, o adversário entra com os níveis e a força do seu time; 'jogo' = força típica do Ranqueado
    return { nome: String((a && a.nome) || ''), pecas, casas, formacao: formacaoDe(a && a.formacao, 'jogo'), balanco: a && a.balanco === 'nivelado' ? 'nivelado' : 'jogo', ...(v ? { vistas: v } : {}) };
  }
  const salvarAdv = () => { if (!S.gin) gravar('pim-pvp-adv', S.adv); };   // o do Ginásio não entra no lugar do seu adversário do Ranqueado
  try { localStorage.removeItem('pim-pvp-sim'); } catch (_) { /* sobra da simulação, que saiu em 25/11/2026 */ }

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
    const lst = catalogo && Array.isArray(catalogo.lista) ? catalogo.lista : [];
    for (const [id, nome, tipos, alc] of lst) por(id, nome, tipos, alc);
    // a passiva de cada espécie pela lista do jogo (catálogo lido numa conta); sem ela, vale a lista da Wiki (data/pvp-passivas.js)
    if (PAS && PAS.usarJogo && lst.some((r) => typeof r[4] === 'string')) PAS.usarJogo(lst.filter((r) => typeof r[4] === 'string').map((r) => [r[1], r[4]]));
    const mg = lst.filter((r) => typeof r[5] === 'number');
    if (mg.length) TEM_MEGA = new Set(mg.filter((r) => r[5]).map((r) => Number(r[0])));
    acertarAlcances();
    for (const e of CAT.values()) { const k = chave(e.nome); if (k && !POR_NOME.has(k)) POR_NOME.set(k, e.id); }
    const dl = $('#pv-especies');
    if (dl) dl.innerHTML = [...new Set([...CAT.values()].map((e) => e.nome).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')).map((n) => `<option value="${esc(n)}"></option>`).join('');
  }
  // peças postas antes de o app conhecer o alcance da espécie: acertam quando o jogo informa
  function acertarAlcances() {
    let adv = false;
    for (const p of S.adv.pecas) { const e = CAT.get(p.id); if (!p.alc && e && e.alc) { p.alc = e.alc; adv = true; } }
    if (adv) salvarAdv();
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
    // relido a cada 12 h (a lista de passivas do jogo muda quando muda um moveset); o catálogo de antes, sem passiva ou sem mega, é relido já
    if (catalogo && Array.isArray(catalogo.lista) && catalogo.lista[0] && catalogo.lista[0].length >= 6 && Date.now() - catalogo.em < 12 * 36e5) return;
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

  // o time montado de cada conta fica guardado no computador
  const TIMES = ler('pim-pvp-times', {}) || {};
  delete TIMES[9];   // a simulação (saiu em 25/11/2026)
  // salvo: o time guardado que está no tabuleiro (sem dizer, continua o mesmo; null = nenhum)
  function salvarTime(salvo) {
    if (S.conta < 0 || S.visita || S.gin) return;
    const id = salvo !== undefined ? salvo : (TIMES[S.conta] || {}).salvo;
    TIMES[S.conta] = { ordem: S.ordem, casas: S.casas, formacao: S.formacao, ...(id ? { salvo: id } : {}) };
    gravar('pim-pvp-times', TIMES);
  }
  function carregarTime() {
    S.visita = null;
    const t = TIMES[S.conta] || {};
    S.ordem = Array.isArray(t.ordem) ? t.ordem.map(Number).filter(Boolean).slice(0, TIME_MAX) : [];
    S.casas = {};
    for (const u of S.ordem) { const c = Number(t.casas && t.casas[u]); if (Number.isInteger(c) && c >= 0 && c < 30) S.casas[u] = c; }
    S.formacao = formacaoDe(t.formacao, 'jogo');
    S.escolhido = null;
  }

  // times guardados com nome, por conta
  const SALVOS_MAX = 20;
  const SALVOS = ler('pim-pvp-salvos', {}) || {};
  const salvosDaConta = () => (Array.isArray(SALVOS[S.conta]) ? SALVOS[S.conta] : []);
  const salvoAtual = () => salvosDaConta().find((t) => t.id === (TIMES[S.conta] || {}).salvo) || null;
  const mesmoTime = (t) => !!t && t.ordem.length === S.ordem.length && t.ordem.every((u) => S.ordem.includes(u) && t.casas[u] === S.casas[u]);
  function desenharSalvos() {
    const l = salvosDaConta();
    const sel = $('#pv-salvo');
    const atual = salvoAtual();
    sel.hidden = !l.length;
    sel.parentElement.hidden = !!S.visita || !!S.gin;
    sel.innerHTML = `<option value=""${atual ? '' : ' selected'} disabled>Guardados (${l.length})</option>` + l.map((t) => `<option value="${esc(t.id)}"${atual === t ? ' selected' : ''}>${esc(t.nome)}${atual === t && !mesmoTime(t) ? ' (mudado)' : ''}</option>`).join('');
    $('#pv-guardar').disabled = !S.ordem.length;
    $('#pv-copiar').disabled = !S.ordem.length;
    $('#pv-esquecer').hidden = !atual;
  }
  function guardarTime(nome, sobre) {
    const t = { id: sobre ? sobre.id : `t${Date.now().toString(36)}`, nome, ordem: [...S.ordem], casas: { ...S.casas }, formacao: S.formacao };
    const l = salvosDaConta();
    SALVOS[S.conta] = sobre ? l.map((x) => (x.id === sobre.id ? t : x)) : [...l, t];
    gravar('pim-pvp-salvos', SALVOS);
    salvarTime(t.id); desenharMontar();
    avisar(`Time "${nome}" guardado.`);
  }
  function abrirSalvo(id) {
    const t = salvosDaConta().find((x) => x.id === id);
    if (!t) return;
    const conta = S.conta;
    const antes = { ordem: S.ordem, casas: S.casas, formacao: S.formacao, salvo: (TIMES[conta] || {}).salvo };
    const aplicar = (x, salvo) => {
      if (S.conta !== conta) return;
      S.ordem = (Array.isArray(x.ordem) ? x.ordem : []).map(Number).filter((u) => pk(u)).slice(0, TIME_MAX);
      const pedidas = {};
      for (const u of S.ordem) { const c = Number(x.casas && x.casas[u]); if (Number.isInteger(c)) pedidas[u] = c; }
      S.formacao = formacaoDe(x.formacao, '');
      S.casas = montarCasas(S.ordem, alcU, pedidas, S.formacao || 'jogo');
      S.escolhido = null; salvarTime(salvo); desenharMontar();
    };
    aplicar(t, t.id);
    const fora = t.ordem.length - S.ordem.length;
    const msg = `Time "${t.nome}" no tabuleiro.${fora > 0 ? ` ${fora} pokémon dele não ${fora > 1 ? 'estão' : 'está'} mais nesta conta.` : ''}`;
    if (antes.ordem.length && window.pimDesfazer) window.pimDesfazer(msg, () => aplicar(antes, antes.salvo));
    else if (fora > 0) avisar(msg);
  }
  function pedirNome() {
    const atual = salvoAtual();
    const antes = document.activeElement;
    const d = document.createElement('dialog');
    d.className = 'pim-dialogo pv-nome';
    d.setAttribute('aria-labelledby', 'pv-nome-tit');
    d.innerHTML = `<h3 id="pv-nome-tit">Guardar time</h3><p>Guarda os ${S.ordem.length} pokémon e as casas deles, só neste computador.</p>
      <form method="dialog"><input class="pv-campo" type="text" maxlength="30" aria-label="Nome do time" placeholder="Nome do time" />
      <div class="pim-dialogo-acoes"><button type="button" class="btn" data-x="nao">Cancelar</button>${atual ? '<button type="button" class="btn" data-x="sobre">Atualizar o guardado</button>' : ''}<button type="submit" class="btn pr">${atual ? 'Guardar como novo' : 'Guardar'}</button></div></form>`;
    const campo = d.querySelector('input');
    campo.value = atual ? atual.nome : '';
    const nome = () => campo.value.trim().replace(/\s+/g, ' ');
    const novo = () => {
      if (!nome()) { campo.focus(); return; }
      if (salvosDaConta().length >= SALVOS_MAX) { d.close(); avisar(`Cabem ${SALVOS_MAX} times por conta. Apague um para guardar outro.`); return; }
      if (salvosDaConta().some((t) => t.nome.toLowerCase() === nome().toLowerCase())) { campo.setCustomValidity('Já existe um time com este nome nesta conta.'); campo.reportValidity(); return; }
      d.close(); guardarTime(nome(), null);
    };
    campo.addEventListener('input', () => campo.setCustomValidity(''));
    d.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); novo(); });
    d.addEventListener('click', (e) => {
      const b = e.target.closest('[data-x]'); if (!b) return;
      d.close();
      if (b.dataset.x === 'sobre') guardarTime(nome() || atual.nome, atual);
    });
    d.addEventListener('close', () => { d.remove(); if (antes && antes.isConnected) antes.focus(); });
    document.body.appendChild(d);
    d.showModal();
    campo.focus(); campo.select();
  }
  // ---------- Pokémon de fora: a janela ----------
  // uidEdita: abre editando esse pokémon de fora. op.nome: espécie já escrita. op.adv: aberta pelo lado do adversário,
  // então "criar" já põe o novo pokémon no time adversário e fecha a janela.
  function abrirFora(uidEdita, op = {}) {
    const antes = document.activeElement;
    let edita = uidEdita != null ? foraDe(uidEdita) : null;
    const praAdv = !!op.adv;
    const d = document.createElement('dialog');
    d.className = 'pim-dialogo pv-fora';
    d.setAttribute('aria-labelledby', 'pv-fora-tit');
    const opTipos = Object.keys(NOME_TIPO).map((t) => `<option value="${t}">${esc(NOME_TIPO[t])}</option>`).join('');
    d.innerHTML = `<div class="pv-sim-cab"><h3 id="pv-fora-tit">Pokémon de fora</h3>
        <button type="button" class="pv-sim-x" data-x="fechar" aria-label="Fechar"><i class="ic ic-x" aria-hidden="true"></i></button></div>
      <p class="pv-fora-nota">Qualquer espécie, com os golpes e a passiva dela. Os stats e o poder saem das contas do jogo com o nível e os status daqui.</p>
      <p class="pv-fora-nota">Fica no fim da caixa de todas as contas, no grupo “Pokémon de fora”, e pode ir para o seu time ou para o adversário.</p>
      <form class="pv-fora-form" novalidate>
        <label class="pv-fora-esp">Espécie<input class="pv-campo" name="esp" list="pv-especies" autocomplete="off" placeholder="Ex.: Spiritomb" /></label>
        <div class="pv-fora-linha">
          <label><span>Nível <small>1 a 20000</small></span><input class="pv-campo" name="nivel" type="number" min="1" max="20000" step="1" /></label>
          <label>Potência<select class="pv-campo" name="potencia">${[1, 2, 3, 4, 5].map((n) => `<option value="${n}">${n}</option>`).join('')}</select></label>
          <label><span>Qualidade <small>0,8 a 1,8</small></span><input class="pv-campo" name="qualidade" type="number" min="0.8" max="1.8" step="0.01" /></label>
          <label class="pv-sim-chk"><input type="checkbox" name="shiny" /> Shiny</label>
        </div>
        <fieldset class="pv-fora-ivs"><legend>IVs <small>(1 a 32 em cada)</small></legend>
          ${STATS.map(([k, n]) => `<label>${n}<input class="pv-campo" name="iv-${k}" type="number" min="1" max="32" step="1" /></label>`).join('')}
          <span class="pv-fora-todos">Todos em <button type="button" class="btn" data-iv="1">1</button><button type="button" class="btn" data-iv="28">28</button><button type="button" class="btn" data-iv="32">32</button></span>
        </fieldset>
        <div class="pv-fora-linha">
          <label>Z-Move (TM)<select class="pv-campo" name="z"><option value="">Sem Z-Move</option>${opTipos}</select></label>
          <label>Categoria<select class="pv-campo" name="zcat"><option value="esp">Especial</option><option value="fis">Físico</option></select></label>
        </div>
        <p class="pv-fora-erro" role="alert" hidden></p>
        <div class="pim-dialogo-acoes"><button type="button" class="btn" data-x="novo" hidden>Cancelar edição</button><button type="submit" class="btn pr"></button></div>
      </form>
      <div class="pv-fora-lista" aria-label="Pokémon de fora guardados"></div>`;
    const F = d.querySelector('form');
    const campo = (n) => F.elements[n];
    const erro = d.querySelector('.pv-fora-erro');
    // erro de um campo: aparece logo abaixo dele, ligado por aria-describedby, e o campo fica marcado como inválido
    const limparErros = () => {
      erro.hidden = true;
      for (const s of F.querySelectorAll('.pv-fora-campo-erro')) s.remove();
      for (const c of F.querySelectorAll('[aria-invalid]')) { c.removeAttribute('aria-invalid'); c.removeAttribute('aria-describedby'); }
    };
    const errarCampo = (c, msg) => {
      const s = document.createElement('small');
      s.className = 'pv-fora-campo-erro'; s.id = `pv-fora-erro-${c.name}`; s.textContent = msg;
      c.setAttribute('aria-invalid', 'true'); c.setAttribute('aria-describedby', s.id);
      c.insertAdjacentElement('afterend', s);
    };
    // números fora da faixa são avisados no campo, em vez de cortados sem dizer nada
    const conferir = (c, a, b, nome, inteiro) => {
      const t = String(c.value).trim().replace(',', '.'); const n = Number(t);
      if (t === '' || !Number.isFinite(n)) return `${nome}: escreva um número de ${fmtFaixa(a)} a ${fmtFaixa(b)}.`;
      if (n < a || n > b) return `${nome} vai de ${fmtFaixa(a)} a ${fmtFaixa(b)}.`;
      if (inteiro && !Number.isInteger(n)) return `${nome}: use um número inteiro.`;
      return '';
    };
    const fmtFaixa = (n) => String(n).replace('.', ',');
    F.addEventListener('input', (ev) => { const c = ev.target; if (c.getAttribute && c.getAttribute('aria-invalid')) { c.removeAttribute('aria-invalid'); c.removeAttribute('aria-describedby'); const s = d.querySelector(`#pv-fora-erro-${c.name}`); if (s) s.remove(); } });
    const preencher = (f, nome) => {
      const e = f ? especie(f.id) : null;
      campo('esp').value = e ? e.nome : nome || '';
      // o título diz o que o formulário está fazendo: criando um novo ou mudando um que já está na caixa
      d.querySelector('#pv-fora-tit').textContent = f ? `Editando ${e ? e.nome : 'pokémon'} (de fora)` : praAdv ? 'Pokémon de fora no adversário' : 'Pokémon de fora';
      campo('nivel').value = f ? f.nivel : (caixaToda() && caixaToda().lista[0] ? caixaToda().lista[0].nivel : 300);
      campo('potencia').value = f ? f.potencia : 1;
      campo('qualidade').value = f ? f.qualidade : 1;
      campo('shiny').checked = !!(f && f.shiny);
      for (const [k] of STATS) campo(`iv-${k}`).value = f ? f.ivs[k] : 28;
      campo('z').value = f && f.z ? f.z.tipo : '';
      campo('zcat').value = f && f.z && f.z.fisico ? 'fis' : 'esp';
      campo('zcat').disabled = !campo('z').value;
      F.querySelector('[type=submit]').textContent = f ? 'Salvar mudanças' : praAdv ? 'Pôr no adversário' : 'Pôr na caixa';
      d.querySelector('[data-x=novo]').hidden = !f;
      limparErros();
    };
    const desenharLista = () => {
      const l = d.querySelector('.pv-fora-lista');
      l.innerHTML = !FORA.length ? '' : `<h4>Na caixa (${FORA.length})</h4>` + FORA.map((f) => {
        const e = especie(f.id) || { nome: `#${f.id}` };
        return `<div class="pv-fora-item${edita && edita.uid === f.uid ? ' sel' : ''}"><img class="pv-spr" src="${sprite(f.id, f.shiny)}" alt="" loading="lazy" />
          <span><b>${esc(e.nome)}</b>${f.shiny ? ' <span class="pv-tag">shiny</span>' : ''}<small>Nv ${fmt(f.nivel)} · IV ${Object.values(f.ivs).reduce((s, v) => s + v, 0)} · Qualidade ${String(f.qualidade).replace('.', ',')} · Potência ${f.potencia}${f.z ? ` · Z-Move ${esc(NOME_TIPO[f.z.tipo])}` : ''}</small></span>
          <span class="pv-fora-acoes">${S.ordem.includes(f.uid) ? '<button type="button" class="btn" disabled>No seu time</button>' : `<button type="button" class="btn" data-meu="${f.uid}" title="Põe este pokémon no seu time, com estes status">Pôr no meu time</button>`}<button type="button" class="btn" data-adv="${f.uid}" title="Põe este pokémon no time adversário, com estes status">Pôr no adversário</button><button type="button" class="btn" data-editar="${f.uid}">Editar</button><button type="button" class="btn pv-fora-apagar" data-apagar="${f.uid}" aria-label="Apagar ${esc(e.nome)}">Apagar</button></span></div>`;
      }).join('');
    };
    const guardar = () => { gravar(FORA_KEY, FORA); lerCaixa(S.conta, true).then(() => desenharMontar()); };
    F.addEventListener('submit', (ev) => {
      ev.preventDefault();
      limparErros();
      const v = campo('esp').value.trim();
      const e = POR_NOME.get(chave(v)) ? especie(POR_NOME.get(chave(v))) : null;
      const ruins = [];
      if (!e) ruins.push([campo('esp'), v ? `Não achei "${v}" na lista de espécies. Escolha um nome da lista.` : 'Escreva a espécie.']);
      const regras = [['nivel', 1, 20000, 'Nível', true], ['qualidade', 0.8, 1.8, 'Qualidade', false], ...STATS.map(([k, n]) => [`iv-${k}`, 1, 32, n, true])];
      for (const [nome, a, b, rot, inteiro] of regras) { const m = conferir(campo(nome), a, b, rot, inteiro); if (m) ruins.push([campo(nome), m]); }
      if (ruins.length) { for (const [c, m] of ruins) errarCampo(c, m); ruins[0][0].focus(); return; }
      if (!edita && FORA.length >= 40) { erro.textContent = 'Cabem 40 pokémon de fora. Apague um para pôr outro.'; erro.hidden = false; return; }
      const ivs = {};
      for (const [k] of STATS) ivs[k] = campo(`iv-${k}`).value;
      const f = foraLimpo({ uid: edita ? edita.uid : Math.min(-1, ...FORA.map((x) => x.uid - 1)), id: e.id, nivel: campo('nivel').value, shiny: campo('shiny').checked, ivs,
        qualidade: campo('qualidade').value, potencia: campo('potencia').value, z: campo('z').value ? { tipo: campo('z').value, fisico: campo('zcat').value === 'fis' } : null });
      if (edita) FORA = FORA.map((x) => (x.uid === f.uid ? f : x)); else FORA.push(f);
      // as cópias dele no time adversário acompanham a espécie, o nível e o shiny
      let mudouAdv = false;
      for (const p of S.adv.pecas) if (p.fora === f.uid) { Object.assign(p, { id: e.id, nome: e.nome, tipos: e.tipos, alc: e.alc, nivel: f.nivel, nvPvp: false, shiny: f.shiny }); delete p.hp; delete p.z; mudouAdv = true; }
      if (mudouAdv) salvarAdv();
      const novo = !edita;
      if (novo) { foraAberto = true; gravar(FORA_ABERTO_KEY, true); }
      // aberta pelo adversário: o novo já entra no time adversário e a janela fecha, para ver a peça no tabuleiro
      if (novo && praAdv) {
        const r = porNoAdv(e, { nivel: f.nivel, shiny: f.shiny, fora: f.uid });
        guardar(); d.close();
        if (r) desfazer(`${e.nome} (de fora) entrou no time adversário (${S.adv.pecas.length} de 5).`, () => tirarPecaAdv(r.k));
        return;
      }
      avisar(novo ? `${e.nome} entrou no grupo “Pokémon de fora”, no fim da caixa.` : `${e.nome} (de fora) atualizado.`);
      // depois de salvar, o formulário volta a ficar em branco: o próximo "Pôr na caixa" cria outro, não sobrescreve este
      edita = null; preencher(null); desenharLista(); guardar(); campo('esp').focus();
    });
    campo('z').addEventListener('change', () => { campo('zcat').disabled = !campo('z').value; });
    d.addEventListener('click', (ev) => {
      const b = ev.target.closest('button'); if (!b) return;
      if (b.dataset.x === 'fechar') d.close();
      else if (b.dataset.x === 'novo') { edita = null; preencher(null); desenharLista(); campo('esp').focus(); }
      else if (b.dataset.iv) { for (const [k] of STATS) campo(`iv-${k}`).value = b.dataset.iv; }
      else if (b.dataset.adv) {
        const f = foraDe(Number(b.dataset.adv)); const e = f && especie(f.id);
        if (!e) return;
        const r = porNoAdv(e, { nivel: f.nivel, shiny: f.shiny, fora: f.uid });
        if (r) {
          desenharMontar();
          desfazer(`${e.nome} (de fora) entrou no time adversário (${S.adv.pecas.length} de 5).`, () => tirarPecaAdv(r.k));
        }
      }
      else if (b.dataset.meu) {
        const u = Number(b.dataset.meu); const f = foraDe(u); const e = f && especie(f.id);
        if (!pk(u)) { avisar('Abra uma conta no Jogo e clique em Ler de novo: o time é montado com a caixa de uma conta.'); return; }
        const antesT = fotoMeu(); porNoTime(u);
        if (S.ordem.includes(u)) { desenharLista(); desfazer(`${e ? e.nome : 'O pokémon'} (de fora) entrou no seu time (${S.ordem.length} de 5).`, () => { voltarMeu(antesT); if (d.isConnected) desenharLista(); }); }
      }
      else if (b.dataset.editar) { edita = foraDe(Number(b.dataset.editar)); preencher(edita); desenharLista(); campo('nivel').focus(); }
      else if (b.dataset.apagar) {
        const u = Number(b.dataset.apagar);
        const antesFora = FORA.slice(); const time = fotoMeu(); const adv = fotoAdv();
        FORA = FORA.filter((x) => x.uid !== u);
        if (S.ordem.includes(u)) { S.ordem = S.ordem.filter((x) => x !== u); delete S.casas[u]; if (S.escolhido === u) S.escolhido = null; salvarTime(); }
        if (S.adv.pecas.some((p) => p.fora === u)) {
          for (const p of S.adv.pecas) if (p.fora === u) { delete S.adv.casas[p.k]; if (S.escolhidoAdv === p.k) S.escolhidoAdv = null; }
          S.adv.pecas = S.adv.pecas.filter((p) => p.fora !== u); salvarAdv();
        }
        if (edita && edita.uid === u) { edita = null; preencher(null); }
        desenharLista(); guardar();
        desfazer('Pokémon de fora apagado.', () => { FORA = antesFora; gravar(FORA_KEY, FORA); voltarAdv(adv); lerCaixa(S.conta, true).then(() => { voltarMeu(time); if (d.isConnected) desenharLista(); }); });
      }
    });
    d.addEventListener('close', () => { d.remove(); if (antes && antes.isConnected) antes.focus(); });
    document.body.appendChild(d);
    preencher(edita, op.nome); desenharLista();
    d.showModal();
    (edita ? campo('nivel') : campo('esp')).focus();
  }

  function esquecerSalvo() {
    const t = salvoAtual();
    if (!t) return;
    const conta = S.conta;
    const l = salvosDaConta();
    SALVOS[conta] = l.filter((x) => x !== t);
    gravar('pim-pvp-salvos', SALVOS);
    salvarTime(null); desenharMontar();
    if (window.pimDesfazer) window.pimDesfazer(`Time "${t.nome}" apagado.`, () => {
      const agora = Array.isArray(SALVOS[conta]) ? SALVOS[conta] : [];
      SALVOS[conta] = [...agora.slice(0, l.indexOf(t)), t, ...agora.slice(l.indexOf(t))];
      gravar('pim-pvp-salvos', SALVOS);
      if (S.conta === conta) { salvarTime(t.id); desenharMontar(); }
    });
  }

  // Pokémon de fora: qualquer espécie, montada à mão (nível, shiny, IVs, qualidade, potência e Z-Move), para testar no tabuleiro e na
  // simulação. Valem para todas as contas; os stats e o poder saem das contas do próprio jogo, na conta aberta (webview-preload.js).
  const FORA_KEY = 'pim-pvp-fora';
  const STATS = [['hp', 'HP'], ['atk', 'Ataque'], ['def', 'Defesa'], ['spAtk', 'At. Esp.'], ['spDef', 'Def. Esp.'], ['speed', 'Velocidade']];
  const limite = (v, a, b, p) => { const n = Number(v); return v !== '' && v != null && Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : p; };
  function foraLimpo(f) {
    if (!f || !(Number(f.uid) < 0) || !(Number(f.id) > 0)) return null;
    const ivs = {};
    for (const [k] of STATS) ivs[k] = Math.round(limite(f.ivs && f.ivs[k], 1, 32, 28));
    return { uid: Math.round(Number(f.uid)), id: Math.round(Number(f.id)), nivel: Math.round(limite(f.nivel, 1, 20000, 300)), shiny: f.shiny === true, ivs,
      qualidade: Math.round(limite(f.qualidade, 0.8, 1.8, 1) * 100) / 100, potencia: Math.round(limite(f.potencia, 1, 5, 1)),
      z: f.z && NOME_TIPO[f.z.tipo] ? { tipo: f.z.tipo, fisico: f.z.fisico === true } : null };
  }
  let FORA = (ler(FORA_KEY, []) || []).map(foraLimpo).filter(Boolean).slice(0, 40);
  const foraDe = (u) => FORA.find((f) => f.uid === u) || null;
  // o grupo "Pokémon de fora" no fim da caixa começa fechado (para não misturar com os da conta) e lembra se foi aberto
  const FORA_ABERTO_KEY = 'pim-pvp-fora-aberto';
  let foraAberto = ler(FORA_ABERTO_KEY, false) === true;
  const caixaToda = () => { const c = S.caixas.get(S.conta); return c && !c.erro ? c : null; };
  // no Ginásio, a caixa é só quem pode entrar: do tipo e sem defender outro ginásio
  let recorte = { c: null, gin: null, r: null };
  const caixa = () => {
    const c = caixaToda(), g = S.gin;
    if (!c || !g) return c;
    if (recorte.c !== c || recorte.info !== g.info || recorte.tipo !== g.tipo) {
      const doTipo = c.lista.filter((p) => p.tipos.includes(g.tipo)), lista = doTipo.filter((p) => !GIN.motivo(p, g.tipo, [], emGinasio()));
      recorte = { c, info: g.info, tipo: g.tipo, r: { ...c, lista, fora: [], jogo: null, noutro: doTipo.length - lista.length } };
    }
    return recorte.r;
  };
  const doTipoAqui = (m) => !S.gin || m.tipos.some((t) => String(t).toLowerCase() === S.gin.tipo);
  const emGinasio = () => (S.gin && S.gin.info ? S.gin.info.emGinasio : {});
  const pk = (u) => { if (S.visita) return S.visita.pks.get(u) || null; const c = caixa(); return c ? c.porUid.get(u) : null; };
  const META = () => (S.meta && S.meta.linhas ? S.meta.linhas : []);
  const alcU = (u) => alcValido((pk(u) || {}).alc);
  const peca = (k) => S.adv.pecas.find((p) => p.k === k) || null;
  const alcK = (k) => alcValido((peca(k) || {}).alc);

  // ---------- leitura ----------
  const linhaMeta = ([id, nome, tipos, partidas, wr, dano, rec, sob, abates]) => ({ id, nome, tipos, partidas, wr, dano, rec, sob, abates });
  let metaVez = 0;
  async function carregarMeta(forcar) {
    if (!window.api || !window.api.pvpMeta) { S.metaErro = 'Esta versão do app não tem o leitor do meta.'; return; }
    S.metaCarregando = true; desenharMetaEstado();
    const vez = ++metaVez;
    let d = null;
    try { d = await window.api.pvpMeta(S.temporada, S.faixa, forcar === true); } catch (e) { d = { erro: String((e && e.message) || e) }; }
    if (vez !== metaVez) return;   // trocou de faixa ou de semana enquanto baixava: vale o último pedido
    S.metaCarregando = false;
    if (d && Array.isArray(d.linhas)) {
      S.meta = { ...d, linhas: d.linhas.map(linhaMeta), mais: (d.mais || []).map(linhaMeta) };
      S.temporada = d.temporada;
      S.metaErro = d.antigo ? `Sem conexão com o tracker: mostrando a cópia de ${new Date(d.em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}.` : '';
      montarCat();
    } else S.metaErro = `Não deu para baixar o meta do tracker agora (${(d && d.erro) || 'sem resposta'}).`;
  }

  // a semana anterior à da tela, na mesma faixa: só para o Em alta, e só quando ele é aberto
  async function carregarMetaAntes() {
    const m = S.meta; if (!m) return;
    const temporada = window.PvpMeta.anterior(m.temporadas, m.temporada), chaveA = `${m.temporada}|${m.faixa}`;
    if (S.metaAntes && S.metaAntes.chave === chaveA && !S.metaAntes.erro) return;
    if (!temporada) { S.metaAntes = { chave: chaveA, erro: 'O tracker não tem a semana anterior a esta para comparar.' }; return; }
    S.metaAntes = { chave: chaveA, lendo: true };
    let d = null;
    try { d = await window.api.pvpMeta(temporada, m.faixa, false); } catch (e) { d = { erro: String((e && e.message) || e) }; }
    if (!S.metaAntes || S.metaAntes.chave !== chaveA) return;
    S.metaAntes = d && Array.isArray(d.linhas) && d.temporada === temporada
      ? { chave: chaveA, temporada, amostra: d.amostra, linhas: [...d.linhas, ...(d.mais || [])].map(linhaMeta) }
      : { chave: chaveA, erro: 'Não deu para baixar a semana anterior agora. Troque de aba e volte para tentar de novo.' };
  }

  async function lerCaixa(c, forcar) {
    const ref = M.refConta(c);
    if (!ref || !M.jogando(c)) { if (!S.caixas.has(c) || S.caixas.get(c).erro) S.caixas.set(c, { erro: 'Esta conta não está jogando agora.' }); return; }
    const atual = S.caixas.get(c);
    if (!forcar && atual && !atual.erro && Date.now() - atual.em < 2 * 60 * 1000) return;
    try {
      const ids = META().map((m) => m.id);
      const txt = await ref.wv.executeJavaScript(`window.__pimPvp ? window.__pimPvp(${JSON.stringify(ids)}, ${JSON.stringify(FORA)}) : ""`);
      const d = txt ? JSON.parse(txt) : null;
      if (!d) { S.caixas.set(c, { erro: 'Esta conta ainda não tem o leitor do PvP: recarregue a conta.' }); return; }
      if (!d.ok) { S.caixas.set(c, { erro: d.motivo || 'Não deu para ler a caixa agora.' }); return; }
      guardarEspecies(d.especies);
      const lst = d.caixa.map(([uid, id, nome, apelido, nivel, shiny, poder, alc, tipos]) => ({ uid, id, nome, apelido, nivel, shiny, poder, alc: alcValido(alc), tipos }));
      // os de fora ficam numa lista à parte (as trocas e sugestões da análise usam só a caixa de verdade), mas o tabuleiro acha os dois
      const fora = (Array.isArray(d.fora) ? d.fora : []).map(([uid, id, nome, , nivel, shiny, poder, alc, tipos]) => ({ uid, id, nome, apelido: '', nivel, shiny, poder, alc: alcValido(alc), tipos, fora: true }));
      S.caixas.set(c, { em: Date.now(), nivel: d.nivel, nivelMin: d.nivelMin, lista: lst, fora, porUid: new Map([...lst, ...fora].map((p) => [p.uid, p])), jogo: d.jogo });
    } catch (_) { S.caixas.set(c, { erro: 'Não deu para ler a caixa desta conta agora.' }); }
  }

  // ---------- montar: o seu lado ----------
  const posicionar = () => { S.casas = montarCasas(S.ordem, alcU, {}, S.formacao); };
  const donoDa = (casa) => { const k = Object.keys(S.casas).find((u) => S.casas[u] === casa); return k == null ? null : Number(k); };

  // com o time de outro jogador no seu lado, a sua caixa não entra
  const soVisita = (u) => { if (!S.visita || S.visita.pks.has(u)) return false; avisar(`O seu lado está com o time de ${S.visita.nome}. Clique em Voltar ao meu time para usar a sua caixa.`); return true; };
  // as regras do Ginásio, ditas na hora; sai: quem deixa o time na troca
  function foraDoGin(u, sai) {
    if (!S.gin) return false;
    const p = pk(u), m = GIN.motivo(p, S.gin.tipo, S.ordem.filter((x) => x !== sai).map(pk), emGinasio());
    if (!m) return false;
    avisar(m === 'especie' ? `O Ginásio aceita um por espécie, e já há um ${p.nome} no time.` : m === 'outro' ? `${p.nome} já defende o ginásio de ${NOME_TIPO[emGinasio()[u]] || 'outro tipo'}.` : m === 'tipo' ? `${p.nome} não é do tipo ${NOME_TIPO[S.gin.tipo]}.` : 'Só entram no Ginásio os pokémon da conta.');
    return true;
  }
  function porNaCasa(u, casa) {
    if (soVisita(u)) return;
    if (!pk(u)) return;
    const dono = donoDa(casa);
    if (!S.ordem.includes(u) && foraDoGin(u, dono)) return;
    if (!S.ordem.includes(u)) {
      if (dono != null) { S.ordem[S.ordem.indexOf(dono)] = u; delete S.casas[dono]; } else if (S.ordem.length >= TIME_MAX) { avisar('O time já tem 5. Solte em cima de um deles para trocar, ou tire alguém pelo ×.'); return; } else S.ordem.push(u);
    } else if (dono != null && dono !== u) S.casas[dono] = S.casas[u];
    S.casas[u] = casa; S.escolhido = u; S.escolhidoAdv = null; S.formacao = '';
    salvarTime(); desenharMontar();
  }
  function porNoTime(u) {
    if (soVisita(u)) return;
    if (!pk(u) || S.ordem.includes(u) || foraDoGin(u)) return;
    if (S.ordem.length >= TIME_MAX) { avisar('O time já tem 5. Tire alguém pelo × em Seu time, ou arraste por cima de um deles para trocar.'); return; }
    S.ordem.push(u);
    S.casas = montarCasas(S.ordem, alcU, S.casas, S.formacao || 'jogo');
    S.escolhido = u; S.escolhidoAdv = null; salvarTime(); desenharMontar();
  }
  // o time como estava, para o Desfazer de Tirar e Limpar
  const modo = () => (S.gin ? S.gin.tipo : '');   // um Desfazer do Ranqueado não vale no Ginásio, nem de um tipo no outro
  const fotoMeu = () => ({ modo: modo(), conta: S.conta, ordem: [...S.ordem], casas: { ...S.casas }, formacao: S.formacao, salvo: (TIMES[S.conta] || {}).salvo || null, visita: S.visita });
  function voltarMeu(f) {
    if (S.conta !== f.conta || f.modo !== modo()) return;
    S.visita = f.visita || null;
    S.ordem = f.ordem.filter((u) => pk(u)); S.casas = {};
    for (const u of S.ordem) if (f.casas[u] != null) S.casas[u] = f.casas[u];
    S.formacao = f.formacao; S.escolhido = null; salvarTime(f.salvo); desenharMontar();
  }
  const fotoAdv = () => ({ ...JSON.parse(JSON.stringify(S.adv)), modo: modo() });
  // desfaz um "pôr no adversário": tira só a peça que entrou
  function tirarPecaAdv(k) {
    S.adv.pecas = S.adv.pecas.filter((p) => p.k !== k); delete S.adv.casas[k];
    if (S.escolhidoAdv === k) S.escolhidoAdv = null;
    salvarAdv(); desenharMontar();
  }
  function voltarAdv(a) { if (a.modo !== modo()) return; S.adv = normAdv(a); S.escolhidoAdv = null; salvarAdv(); desenharMontar(); }
  const desfazer = (texto, fazer) => { if (window.pimDesfazer) window.pimDesfazer(texto, fazer); };
  function tirar(u) {
    const antes = fotoMeu(); const p = pk(u);
    S.ordem = S.ordem.filter((x) => x !== u); delete S.casas[u]; if (S.escolhido === u) S.escolhido = null; salvarTime(); desenharMontar();
    desfazer(`${p ? p.nome : 'O pokémon'} saiu do time.`, () => voltarMeu(antes));
  }
  function tirarAdv(k) {
    const antes = fotoAdv(); const p = peca(k);
    S.adv.pecas = S.adv.pecas.filter((x) => x.k !== k); delete S.adv.casas[k]; if (S.escolhidoAdv === k) S.escolhidoAdv = null; if (!S.adv.pecas.length) S.adv.nome = '';
    salvarAdv(); desenharMontar();
    desfazer(`${p ? p.nome : 'O pokémon'} saiu do time adversário.`, () => voltarAdv(antes));
  }
  // avisos curtos vão para o rodapé da janela (o mesmo do "Desfazer"): legíveis sobre qualquer fundo e sem empurrar o cabeçalho
  function avisar(t) { if (window.pimAviso) window.pimAviso(t); }

  // ---------- montar: o adversário (só espécies: não há caixa do outro lado) ----------
  let seqAdv = Date.now() % 1e6;
  const novaPecaAdv = (e, extra) => ({ k: `a${(seqAdv++).toString(36)}`, id: e.id, nome: e.nome, tipos: e.tipos, alc: e.alc, nivel: 0, nvPvp: false, shiny: false, ...extra });
  const posicionarAdv = (manter) => { S.adv.casas = montarCasas(S.adv.pecas.map((p) => p.k), alcK, manter ? S.adv.casas : {}, S.adv.formacao || 'jogo'); };
  function porNoAdv(e, extra) {
    if (!e) return false;
    if (S.adv.pecas.length >= TIME_MAX) { avisar('O time adversário já tem 5. Tire alguém pelo × para pôr outro.'); return false; }
    const repetido = S.adv.pecas.filter((p) => p.id === e.id).length;
    const nova = novaPecaAdv(e, extra);
    S.adv.pecas.push(nova);
    posicionarAdv(true); salvarAdv();
    return { k: nova.k, repetido };
  }
  function trocarAdv(nome, pecas, balanco) {
    S.adv = { nome: nome || '', pecas: pecas.slice(0, TIME_MAX), casas: {}, formacao: 'jogo', balanco: balanco === 'nivelado' ? 'nivelado' : 'jogo' };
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
        return e ? { e, shiny: p.shiny, nvPvp: true, nivel: p.nivel || niveis.get(`${chave(t.nome)}|${e.id}`) || niveis.get(`*|${e.id}`) || 0, nome: e.nome } : { e: null, nome: p.nome };
      });
      return { nome: t.nome || (times.length > 1 ? `Time ${i + 1}` : ''), pecas };
    }).filter((t) => t.pecas.some((p) => p.e));
  }

  function abrirColar() {
    const antes = document.activeElement;
    const d = document.createElement('dialog');
    d.className = 'pim-dialogo pv-colar';
    d.setAttribute('aria-labelledby', 'pv-colar-tit');
    d.innerHTML = `<h3 id="pv-colar-tit">Colar uma luta ou um time</h3>
      <p>No tracker do jogo, abra uma partida (a setinha ▼ de uma das últimas lutas de um jogador), selecione o resumo dos dois times ou o começo do combate turno a turno e copie. Ctrl+A na página também serve. Uma lista de nomes separados por vírgula funciona igual, e o texto do botão Copiar time do app também (esse já vem com as casas).</p>
      <textarea class="pv-campo pv-colar-txt" rows="6" placeholder="Cole aqui com Ctrl+V" aria-label="Texto da luta"></textarea>
      <div class="pv-colar-res" aria-live="polite"></div>
      <p class="pv-colar-nota">O texto do tracker não diz em que casa cada um estava: o time entra como o Auto-posicionar do jogo, e você arrasta para ajustar.</p>
      <div class="pim-dialogo-acoes"><button type="button" class="btn" data-x="cancelar">Cancelar</button><button type="button" class="btn" data-x="meu" disabled>Pôr no seu lado</button><button type="button" class="btn pr" data-x="adv" disabled>Pôr como adversário</button></div>`;
    const txt = d.querySelector('textarea');
    const res = d.querySelector('.pv-colar-res');
    const bAdv = d.querySelector('[data-x="adv"]');
    const bMeu = d.querySelector('[data-x="meu"]');
    let times = [];
    let cima = 0;   // qual dos times colados vira o adversário
    const nomeT = (t, i) => t.nome || (times.length > 1 ? `Time ${i + 1}` : 'o time colado');
    const desenhar = () => {
      const naoAchou = times.flatMap((t) => t.pecas.filter((p) => !p.e).map((p) => p.nome));
      res.innerHTML = !txt.value.trim() ? '' : !times.length ? '<p class="pv-colar-aviso">Nenhum pokémon reconhecido neste texto. Copie a parte com os nomes dos pokémon de cada time.</p>'
        : times.map((t, i) => `<div class="pv-colar-time"><div class="pv-colar-cab"><b>${esc(nomeT(t, i))}</b><span>${times.length > 1 && i === cima ? 'vira o adversário' : ''}</span></div>
            <div class="pv-colar-pecas">${t.pecas.filter((p) => p.e).map((p) => `<span class="pv-colar-pk" title="${esc(p.nome)}${p.nivel ? ` · Nv ${fmt(p.nivel)}` : ''}"><img src="${sprite(p.e.id, p.shiny)}" alt="" />${esc(p.nome)}</span>`).join('')}</div></div>`).join('')
          + (times.length > 1 ? `<div class="pv-colar-lado"><span>Qual é o adversário</span><div class="seg" role="group" aria-label="Qual time é o adversário">${times.map((t, i) => `<button type="button" data-cima="${i}" class="${i === cima ? 'on' : ''}" aria-pressed="${i === cima}">${esc(nomeT(t, i))}</button>`).join('')}</div></div>` : '')
          + (naoAchou.length ? `<p class="pv-colar-aviso">Não reconheci: ${esc(naoAchou.join(', '))}.${catalogo ? '' : ' Abra o jogo numa conta uma vez para o app aprender os nomes das Megas e formas do jogo.'}</p>` : '');
      bAdv.disabled = !times.length;
      bMeu.disabled = !times.length || !caixa();
      bMeu.title = caixa() ? 'Põe no seu lado os pokémon da caixa desta conta com a mesma espécie (o de nível mais perto)' : 'Abra a caixa de uma conta para usar';
      bAdv.textContent = times.length > 1 ? `Pôr ${nomeT(times[cima], cima)} como adversário` : 'Pôr como adversário';
    };
    let timer = 0;
    txt.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { times = lerCodigo(txt.value) || lerLuta(txt.value); cima = times.length > 1 ? 1 : 0; desenhar(); }, 150); });
    res.addEventListener('click', (e) => { const b = e.target.closest('[data-cima]'); if (b) { cima = Number(b.dataset.cima); desenhar(); } });
    d.querySelector('.pim-dialogo-acoes').addEventListener('click', (e) => {
      const b = e.target.closest('[data-x]'); if (!b) return;
      if (b.dataset.x === 'adv' && times.length) { d.close(); porTimeNoAdv(nomeT(times[cima], cima), times[cima].pecas); return; }
      if (b.dataset.x === 'meu' && times.length) { if (porNoMeuLado(times[cima].pecas, nomeT(times[cima], cima))) d.close(); return; }
      d.close();
    });
    d.addEventListener('close', () => { d.remove(); if (antes && antes.isConnected) antes.focus(); });
    document.body.appendChild(d);
    d.showModal();
    txt.focus();
  }

  // ---------- as casas de verdade de um jogador, quando uma luta sua já as mostrou (pvp-auto.js guarda) ----------
  const diaDe = (em) => new Date(em).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  const vistoDe = (nome) => (window.PvpAuto && nome ? window.PvpAuto.vistoDe(String(nome).replace(/ \([\d.]+º\)$/, '')) : null);
  // só valem para o mesmo time: mudou um pokémon, as casas podem ter mudado também
  function comCasasVistas(nome, pecas) {
    if (pecas.some((p) => Number.isInteger(p.casa))) return { pecas, em: 0 };
    const v = vistoDe(nome), ids = (l) => l.map((p) => (p.e ? p.e.id : p.id)).sort((a, b) => a - b).join();
    if (!v || ids(v.pks) !== ids(pecas)) return { pecas, em: 0 };
    const restam = [...v.pks];
    return { em: v.em, pecas: pecas.map((p) => { let i = restam.findIndex((x) => x.id === p.e.id && x.shiny === !!p.shiny); if (i < 0) i = restam.findIndex((x) => x.id === p.e.id); return { ...p, casa: restam.splice(i, 1)[0].casa }; }) };
  }
  const temVistas = () => { const v = S.adv.vistas; return !!v && S.adv.pecas.length > 0 && S.adv.pecas.every((p) => v.casas[p.k] != null); };
  const nasVistas = () => temVistas() && S.adv.pecas.every((p) => S.adv.casas[p.k] === S.adv.vistas.casas[p.k]);

  // ---------- o time de outro jogador no seu lado: só para simular, com o que o tracker mostra dele. O seu time continua guardado ----------
  let seqVisita = -2e6;
  function porVisita(nome, trazidas) {
    const { pecas, em } = comCasasVistas(nome, trazidas.filter((p) => p.e).slice(0, TIME_MAX));
    if (!pecas.length) { avisar('O app não conhece os pokémon desse time.'); return; }
    sairGin(true);
    const antes = fotoMeu(), pks = new Map(), pedidas = {};
    for (const p of pecas) {
      const uid = seqVisita--;
      pks.set(uid, { uid, id: p.e.id, nome: p.e.nome, apelido: '', tipos: p.e.tipos, alc: alcValido(p.e.alc), alcInc: !p.e.alc, nivel: p.nivel || 0, nvPvp: !!p.nvPvp, shiny: !!p.shiny, poder: 0, visita: true, ...daLuta(p) });
      if (Number.isInteger(p.casa)) pedidas[uid] = p.casa;
    }
    S.visita = { nome: nome || 'outro jogador', pks, vistas: em };
    S.ordem = [...pks.keys()]; S.formacao = em ? '' : 'jogo'; S.casas = montarCasas(S.ordem, alcU, pedidas, 'jogo'); S.escolhido = null;
    abrirCaixa(false); abrirAba('montar'); desenharMontar();
    desfazer(`Time de ${S.visita.nome} no seu lado, só para simular.`, () => voltarMeu(antes));
  }
  function voltarAoMeu() {
    carregarTime();
    const c = caixa();
    if (c) { S.ordem = S.ordem.filter((u) => c.porUid.has(u)); S.casas = montarCasas(S.ordem, alcU, S.casas, S.formacao || 'jogo'); }
  }
  function sairVisita() {
    if (!S.visita) return;
    voltarAoMeu();
    desenharMontar();
  }

  // ---------- Ginásio: o mesmo tabuleiro com o time de um tipo contra quem está no pódio. O time e o adversário do Ranqueado ficam guardados ----------
  const doTipoGin = (tipo) => ((S.gin && S.gin.info && S.gin.info.ginasios) || []).find((g) => g.tipo === tipo) || null;
  async function entrarGin() {
    if (S.gin || S.conta < 0) return;
    const g = S.gin = { conta: S.conta, tipo: '', info: null, painel: null, rival: '', lendo: true, erro: '', adv: S.adv };
    S.visita = null; S.ordem = []; S.casas = {}; S.escolhido = null; S.escolhidoAdv = null; S.formacao = 'jogo'; S.adv = normAdv(null);
    abrirCaixa(false); desenharMontar();
    await lerInfoGin(g, false);
    if (S.gin !== g || g.erro) return;
    const antes = ler('pim-pvp-gin-tipo', {})[g.conta], tem = (t) => !!doTipoGin(t);
    const primeiro = g.info.ginasios.find((x) => x.meuPoder > 0 && !x.souLider) || g.info.ginasios.find((x) => x.meuPoder > 0) || g.info.ginasios[0];
    await abrirGin(tem(antes) ? antes : primeiro ? primeiro.tipo : GIN.TIPOS[0], false);
  }
  async function lerInfoGin(g, forcar) {
    g.lendo = true; g.erro = '';
    const r = await GIN.info(M.refConta(g.conta), forcar);
    if (S.gin !== g) return;
    if (r.ok) g.info = r; else { g.erro = r.motivo; g.lendo = false; }
    desenharMontar();
  }
  // manter: relê o pódio sem mexer no time que está no tabuleiro
  async function abrirGin(tipo, forcar, manter) {
    const g = S.gin; if (!g) return;
    const vez = g.vez = (g.vez || 0) + 1;
    if (!manter) { g.tipo = tipo; g.painel = null; g.rival = ''; S.ordem = []; S.casas = {}; S.escolhido = null; S.adv = normAdv(null); S.escolhidoAdv = null; gravar('pim-pvp-gin-tipo', { ...ler('pim-pvp-gin-tipo', {}), [g.conta]: tipo }); }
    g.lendo = true; g.erro = ''; desenharMontar();
    const r = await GIN.painel(M.refConta(g.conta), tipo, forcar);
    if (S.gin !== g || g.vez !== vez) return;
    g.lendo = false;
    if (!r.ok) { g.erro = r.motivo; desenharMontar(); return; }
    const lid = (doTipoGin(tipo) || {}).lider;
    r.lider = lid ? lid.nick : '';
    g.painel = r;
    if (!manter) {
      const c = caixa(), salvo = r.meu && c ? r.meu.time.filter((u) => c.porUid.has(u)) : [];
      if (salvo.length) { S.ordem = salvo.slice(0, TIME_MAX); S.formacao = ''; S.casas = montarCasas(S.ordem, alcU, r.meu.casas, 'jogo'); } else if (c) porFortes(c);
    }
    const alvo = r.ranking.find((l) => l.nick === g.rival && !l.eu && l.pks.length) || r.ranking.find((l) => l.nick === r.lider && !l.eu && l.pks.length) || r.ranking.find((l) => !l.eu && l.pks.length);
    if (!manter || !S.adv.pecas.length) porRival(alvo ? alvo.nick : '');
    desenharMontar();
  }
  function porFortes(c) {
    S.ordem = GIN.maisFortes(c.lista, S.gin.tipo, emGinasio()).map((p) => p.uid);
    S.formacao = 'jogo'; S.escolhido = null; S.casas = montarCasas(S.ordem, alcU, {}, 'jogo');
  }
  function porRival(nick) {
    const g = S.gin, l = g.painel && g.painel.ranking.find((x) => x.nick === nick);
    g.rival = l ? nick : '';
    S.escolhidoAdv = null;
    if (!l) { S.adv = normAdv(null); return; }
    const podio = l.pks.every((p) => Number.isInteger(p.casa));
    const base = l.pks.map((p) => ({ ...p, e: { id: p.id, nome: p.nome, tipos: p.tipos, alc: alcValido(p.alc) }, ...(podio ? {} : { casa: null }) }));
    const { pecas, em } = podio ? { pecas: base, em: Date.now() } : comCasasVistas(`gin:${g.tipo}:${nick}`, base);
    const novas = pecas.map((p) => novaPecaAdv(p.e, { nivel: p.nivel, shiny: p.shiny, poder: p.poder, ficha: l.pks[pecas.indexOf(p)] }));
    S.adv = { nome: nick, pecas: novas, casas: {}, formacao: 'jogo', balanco: 'jogo' };
    pecas.forEach((p, i) => { if (Number.isInteger(p.casa)) S.adv.casas[novas[i].k] = p.casa; });
    if (em) { S.adv.formacao = ''; posicionarAdv(true); S.adv.vistas = { em, podio, casas: { ...S.adv.casas } }; } else posicionarAdv(false);
  }
  function sairGin(quieto) {
    const g = S.gin; if (!g) return;
    S.gin = null; S.adv = g.adv; S.escolhidoAdv = null;
    voltarAoMeu();
    if (!quieto) desenharMontar();
  }
  const poderMeu = () => S.ordem.map(pk).filter(Boolean).reduce((s, p) => s + (p.poder || 0), 0);
  async function relerGin() {
    const g = S.gin; if (!g) return;
    await lerInfoGin(g, true);
    if (S.gin !== g || g.erro) return;
    await abrirGin(g.tipo || GIN.TIPOS[0], true, !!g.painel);
  }
  async function salvarNoGinasio(nao) {
    const g = S.gin; if (!g) return;
    const nome = M.nomeConta(g.conta), tipo = g.tipo, tit = NOME_TIPO[tipo], meu = doTipoGin(tipo) || {};
    const time = S.ordem.filter((u) => pk(u) && S.casas[u] != null), casas = Object.fromEntries(time.map((u) => [u, S.casas[u]]));
    if (!g.info || !g.painel) { nao('O pódio deste ginásio ainda não foi lido.'); return; }
    if (!g.info.podeRegistrar) { nao(`Os ginásios abrem no nível ${fmt(g.info.nivelMin)} de treinador.`); return; }
    if (!time.length) { nao('Ponha pelo menos um pokémon do seu lado no tabuleiro.'); return; }
    const poder = poderMeu(), antes = g.painel.meu ? g.painel.meu.poder : 0;
    const texto = `${time.map((u) => pk(u).nome).join(', ')}. ${antes ? 'O time que está salvo nesse ginásio é trocado por este' : 'Este passa a ser o seu time nesse ginásio'}, com as casas do tabuleiro.${time.length < TIME_MAX ? ` São só ${time.length} de 5.` : ''}${antes && poder < antes ? ` Ele tem menos poder que o salvo (${fmt(poder)} contra ${fmt(antes)}), e o 2º e o 3º do pódio saem do poder.` : ''}${meu.souLider ? ' Você é o líder: é este time que vai defender o título.' : ''} O app não desafia o líder: isso é com você, no jogo.`;
    if (!(await window.pimConfirmar({ titulo: `Salvar este time no ginásio de ${tit} de "${nome}"?`, texto, ok: 'Salvar no ginásio' }))) return;
    const r = await GIN.aplicar(M.refConta(g.conta), { tipo, time, casas });
    if (!r.ok) { nao(`Motivo: ${r.motivo}.${r.codigo === 'aberto' ? ' Feche ele e tente de novo.' : ''}`); return; }
    window.pimAviso(`Time salvo no ginásio de ${tit}.`);
    if (S.gin !== g) return;
    await lerInfoGin(g, true);
    if (S.gin === g && g.tipo === tipo && !g.erro) await abrirGin(tipo, true, true);
  }
  function desenharGin() {
    const g = S.gin, on = !!g, faixa = $('#pv-gin');
    $('#pv-modo').querySelectorAll('[data-modo]').forEach((b) => { const x = (b.dataset.modo === 'gin') === on; b.classList.toggle('on', x); b.setAttribute('aria-pressed', String(x)); });
    faixa.hidden = !on;
    // o que é só do Ranqueado sai de cena
    for (const id of ['#pv-jogador', '#pv-adv-pronto', '#pv-historico', '#pv-fora-abre']) $(id).hidden = on;
    $('#pv-adv-pecas [data-colar]').hidden = on;
    $('#pv-aplicar').lastChild.textContent = on ? 'Salvar no ginásio' : 'Aplicar no jogo';
    $('#pv-aplicar').title = on ? 'Guarda no ginásio deste tipo o time e as casas do tabuleiro, como o Salvar time de lá. Não desafia o líder' : 'Guarda no PvP do jogo o time e as casas deste tabuleiro, como o Salvar equipe de lá';
    if (!on) return;
    const sel = $('#pv-gin-tipo'), lst = g.info ? g.info.ginasios : [];
    sel.disabled = !lst.length;
    sel.innerHTML = lst.map((x) => `<option value="${esc(x.tipo)}"${x.tipo === g.tipo ? ' selected' : ''}>${esc(NOME_TIPO[x.tipo] || x.tipo)}: ${x.souLider ? 'você lidera' : x.meuLugar ? `você é o ${x.meuLugar}º` : x.meuPoder ? 'com time' : x.lider ? 'sem time' : 'vago'}</option>`).join('') || '<option>Tipo…</option>';
    const riv = $('#pv-gin-rival'), rk = g.painel ? g.painel.ranking.filter((l) => !l.eu && l.pks.length) : [];
    riv.hidden = !rk.length;
    riv.innerHTML = rk.map((l) => `<option value="${esc(l.nick)}"${l.nick === g.rival ? ' selected' : ''}>${l.pos}º ${esc(l.nick)} · ${fmt(l.poder)}</option>`).join('');
    $('#pv-gin-fortes').disabled = !g.painel || !caixa();
    const txt = $('#pv-gin-txt');
    txt.classList.toggle('aviso', !!g.erro);
    $('#pv-gin-de-novo').hidden = !g.erro;
    if (g.erro) { txt.textContent = g.erro; return; }
    if (g.lendo || !g.painel) { txt.textContent = g.tipo ? 'Lendo o pódio…' : 'Lendo os ginásios…'; return; }
    const meu = doTipoGin(g.tipo) || {}, poder = poderMeu(), lider = g.painel.ranking.find((l) => l.nick === g.painel.lider && !l.eu) || g.painel.ranking.find((l) => !l.eu), pos = poder ? GIN.lugar(g.painel, poder, meu.souLider) : 0, b = GIN.bonus(pos), cd = GIN.espera(g.painel.cooldownMs);
    const partes = [];
    if (!g.info.podeRegistrar) partes.push(`Os ginásios abrem no nível ${fmt(g.info.nivelMin)} de treinador`);
    if (poder) partes.push(`Seu time: poder <b>${fmt(poder)}</b>${lider && !meu.souLider ? `, ${fmt(Math.round((poder / Math.max(1, lider.poder)) * 100))}% do líder` : ''}`);
    if (poder) partes.push(meu.souLider ? `você é o líder (<b>+${GIN.bonus(1)}%</b>)` : !g.painel.ranking.length ? 'ginásio vago: salvar um time já dá a liderança' : pos ? `salvo, ficaria em <b>${pos}º</b>${b ? ` (+${b}% de dano do tipo na hunt)` : ''}` : `salvo, ficaria fora dos ${g.painel.ranking.length} primeiros`);
    if (!meu.souLider && g.painel.ranking.length) partes.push(cd ? `desafio livre em ${cd}` : 'desafio ao líder livre, no jogo');
    txt.innerHTML = partes.join(' · ');
  }

  // ---------- um time de fora (colado, copiado ou do tracker) no tabuleiro ----------
  // pecas: [{ e: espécie do catálogo, nome, nivel, shiny, casa? }]; sem casa, entra pelo Auto-posicionar do jogo
  function porTimeNoAdv(nome, pecas) {
    sairGin(true);
    const antes = fotoAdv();
    const { pecas: ok, em } = comCasasVistas(nome, pecas.filter((p) => p.e).slice(0, TIME_MAX));
    trocarAdv(nome, ok.map((p) => novaPecaAdv(p.e, { nivel: p.nivel || 0, nvPvp: !!p.nvPvp, shiny: !!p.shiny, ...daLuta(p) })));
    const pedidas = {};
    S.adv.pecas.forEach((x, i) => { if (Number.isInteger(ok[i].casa)) pedidas[x.k] = ok[i].casa; });
    if (Object.keys(pedidas).length) { S.adv.casas = pedidas; S.adv.formacao = ''; posicionarAdv(true); if (em) S.adv.vistas = { em, casas: { ...S.adv.casas } }; salvarAdv(); }
    abrirAba('montar'); desenharMontar();
    if (antes.pecas.length) desfazer(`Time ${nome ? `de ${nome} ` : ''}no adversário.`, () => voltarAdv(antes));
  }
  // a caixa guarda a forma base: "Mega Charizard Y" do tracker acha o Charizard da caixa
  const base = (n) => chave(String(n || '').replace(/^mega\s+/i, '').replace(/\s+[xyz]$/i, ''));
  // a distância entre o nível de um da caixa e o do time trazido, na escala em que ele veio
  const longe = (m, p) => Math.abs((p.nvPvp && window.PvpLuta ? window.PvpLuta.nivelDeArena(m.nivel) : m.nivel) - (p.nivel || 0));
  function porNoMeuLado(pecas, nome) {
    sairGin(true);
    const c = caixa();
    if (!c) { avisar('Abra a caixa de uma conta para pôr um time no seu lado.'); return false; }
    const usados = []; const pedidas = {}; const faltam = [];
    for (const p of pecas.filter((x) => x.e).slice(0, TIME_MAX)) {
      const m = c.lista.filter((x) => !usados.includes(x.uid) && (x.id === p.e.id || base(x.nome) === base(p.e.nome)))
        .sort((a, b) => (a.shiny !== !!p.shiny) - (b.shiny !== !!p.shiny) || longe(a, p) - longe(b, p))[0];
      if (!m) { faltam.push(p.e.nome); continue; }
      usados.push(m.uid);
      if (Number.isInteger(p.casa)) pedidas[m.uid] = p.casa;
    }
    if (!usados.length) { avisar(`Nenhum desses pokémon está na caixa de ${M.nomeConta(S.conta)}.`); return false; }
    const antes = fotoMeu();
    S.visita = null; S.ordem = usados; S.formacao = ''; S.casas = montarCasas(S.ordem, alcU, pedidas, 'jogo'); S.escolhido = null;
    salvarTime(null); abrirAba('montar'); desenharMontar();
    desfazer(`Time ${nome ? `de ${nome} ` : ''}no seu lado.${faltam.length ? ` Não estão na caixa: ${lista(faltam)}.` : ''}`, () => voltarMeu(antes));
    return true;
  }

  // ---------- copiar e colar um time ----------
  // O texto tem uma linha legível e o código "PIM1." + JSON em base64url: { n: nome, p: [[espécie, nível, shiny 0/1, casa, nível do PvP 0/1]] }.
  const PREFIXO = 'PIM1.';
  const b64 = { de: (t) => btoa(String.fromCharCode(...new TextEncoder().encode(t))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
    para: (t) => new TextDecoder().decode(Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), (ch) => ch.charCodeAt(0))) };
  function textoDoTime(nome, pecas) {
    const legivel = pecas.map((p) => `${p.shiny ? '✨' : ''}${p.nome}${p.nivel ? ` Nv ${fmt(p.nivel)}` : ''}`).join(', ');
    const cod = b64.de(JSON.stringify({ n: nome || '', p: pecas.map((p) => [p.id, Math.round(p.nivel) || 0, p.shiny ? 1 : 0, Number.isInteger(p.casa) ? p.casa : -1, p.nvPvp ? 1 : 0]) }));
    return `Time PvP${nome ? ` "${nome}"` : ''}: ${legivel}\n${PREFIXO}${cod}`;
  }
  // O simulador da comunidade usa outro texto com o mesmo começo: "PIM1.<corpo>.<conferência>". No corpo, um pokémon por "~" e 12 campos por
  // "-": o 1º é a espécie, o 2º o nível de verdade, o 5º o shiny e o último a casa. A conferência são 4 letras do FNV-1a do corpo.
  // Daqui entram esses quatro; IVs, refino e passiva ficam de fora: do seu lado vale a ficha da sua conta.
  function lerCodigoSimulador(txt) {
    const m = String(txt || '').match(/PIM1\.([A-Za-z0-9_~-]{12,3000})\.([0-9a-z]{4})(?![0-9a-z])/);
    if (!m) return null;
    let h = 0x811c9dc5;
    for (const ch of m[1]) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0;
    if (h.toString(36).padStart(4, '0').slice(-4) !== m[2]) return null;
    const itens = m[1].split('~').map((x) => x.split('-'));
    if (itens.length > TIME_MAX || itens.some((f) => f.length !== 12 || !/^\d+$/.test(f[0]) || !/^\d+$/.test(f[1]))) return null;
    const pecas = itens.map((f) => {
      const id = Number(f[0]), e = especie(id), casa = f[11] === '' ? -1 : Number(f[11]);
      return { e, nome: e ? e.nome : `#${id}`, nivel: Math.min(20000, Number(f[1])), nvPvp: false, shiny: f[4] === '1', ...(Number.isInteger(casa) && casa >= 0 && casa < 30 ? { casa } : {}) };
    });
    return pecas.some((p) => p.e) ? [{ nome: '', pecas }] : null;
  }
  // devolve [time] no formato do lerLuta, ou null se o texto não tem um código válido
  function lerCodigo(txt) {
    const doSimulador = lerCodigoSimulador(txt);
    if (doSimulador) return doSimulador;
    const m = String(txt || '').match(/PIM1\.([A-Za-z0-9_-]{4,2000})/);
    if (!m) return null;
    let j;
    try { j = JSON.parse(b64.para(m[1])); } catch (_) { return null; }
    if (!j || !Array.isArray(j.p)) return null;
    const pecas = j.p.slice(0, TIME_MAX).filter((x) => Array.isArray(x) && Number.isSafeInteger(x[0]) && x[0] > 0).map(([id, nivel, shiny, casa, nvPvp]) => {
      const e = especie(id);
      return { e, nome: e ? e.nome : `#${id}`, nivel: Math.min(20000, Math.max(0, Math.round(Number(nivel) || 0))), nvPvp: nvPvp === 1, shiny: shiny === 1, ...(Number.isInteger(casa) && casa >= 0 && casa < 30 ? { casa } : {}) };
    });
    return pecas.some((p) => p.e) ? [{ nome: String(j.n || '').slice(0, 40), pecas }] : null;
  }
  async function copiarTime(nome, pecas) {
    if (!pecas.length) return;
    try { await navigator.clipboard.writeText(textoDoTime(nome, pecas)); avisar('Time copiado. Para usar, clique em Colar no PvP de outra conta (ou mande o texto para alguém que usa o app).'); }
    catch (_) { avisar('Não deu para copiar agora. Clique na janela do app e tente de novo.'); }
  }

  // ---------- buscar jogador no tracker ----------
  // Sem nada escrito: o ranking até o 2.000º, por posição e elo. Escrevendo: quem está nele e a busca por nick do tracker. Num jogador: os times que ele usou nas últimas lutas
  // e os times de quem ele enfrentou; cada um vai para o adversário ou, achando na caixa, para o seu lado. Casas não vêm no tracker.
  function abrirJogador(procurar = '') {
    const antes = document.activeElement;
    const api = window.api && window.api.pvpTracker;
    const d = document.createElement('dialog');
    d.className = 'pim-dialogo pv-jogador';
    d.setAttribute('aria-labelledby', 'pv-jog-tit');
    d.innerHTML = `<div class="pv-sim-cab"><h3 id="pv-jog-tit">Buscar jogador</h3>
        <button type="button" class="pv-sim-x" data-x="fechar" aria-label="Fechar"><i class="ic ic-x" aria-hidden="true"></i></button></div>
      <form class="pv-jog-form"><input class="pv-campo" type="search" maxlength="30" placeholder="Nick do treinador" aria-label="Nick do treinador" autocomplete="off" /><button type="submit" class="btn pr">Buscar</button></form>
      <div class="pv-jog-filtros"><label>Elo <select class="pv-campo" data-elo><option value="">Todos</option></select></label><label>A partir da posição <input class="pv-campo" type="number" min="1" max="2000" data-pos placeholder="1" /></label><span data-lidos role="status"></span></div>
      <div class="pv-jog-corpo" aria-live="polite"></div>
      <p class="pv-colar-nota">Do tracker do jogo: espécie, nível, shiny, vida e Z-Move usado de cada um, sem as casas. De quem já lutou com você neste app, com o mesmo time, entram as casas vistas na luta; os outros entram como o Auto-posicionar do jogo.</p>`;
    const campo = d.querySelector('input');
    const corpo = d.querySelector('.pv-jog-corpo');
    let pedido = 0;
    let atual = null;   // o jogador aberto: { nick, times: [{ nome, pecas }] }
    const pc = (x) => `${Math.round(x * 100)}%`;
    const msg = (t) => { corpo.innerHTML = `<p class="pv-jog-msg">${esc(t)}</p>`; };
    const pedir = async (tipo, valor) => { if (!api) return { erro: 'Esta versão do app não tem a busca de jogador: reinicie o app.' }; try { return await api(tipo, valor); } catch (e) { return { erro: String((e && e.message) || e) }; } };
    const nicks = (l, ranking) => (l.length ? `<div class="pv-jog-nicks">${l.map((x) => `<button type="button" class="pv-jog-nick" data-nick="${esc(x.nick)}">${ranking ? `<span>${fmt(x.posicao)}º</span>` : ''}<b>${esc(x.nick)}</b><small>${fmt(x.pontos)} pts</small></button>`).join('')}</div>` : '<p class="pv-jog-msg">Nenhum treinador com esse nick.</p>');
    async function mostrarLista() {
      const q = campo.value.trim();
      const meu = ++pedido;
      if (q && q.length < 2) { msg('Escreva pelo menos 2 letras.'); return; }
      filtros.hidden = !!q;
      if (!q) { noRanking = true; desenharRanking(); return; }
      noRanking = false;
      // quem está no ranking lido aparece na hora, com a posição; o resto vem da busca do tracker
      const l = q.toLowerCase();
      const noTop = ranking.filter((x) => x.nick.toLowerCase().includes(l)).slice(0, 60);
      if (noTop.length) corpo.innerHTML = `<h4 class="pv-jog-sub">No ranking</h4>${nicks(noTop, true)}`; else msg('Buscando…');
      const r = await pedir('busca', q);
      if (meu !== pedido) return;
      const resto = (r.linhas || []).filter((x) => !noTop.some((y) => y.nick === x.nick));
      if (r.erro && !noTop.length) { msg(`Não deu para ler o tracker agora (${r.erro}).`); return; }
      corpo.innerHTML = noTop.length || resto.length ? (noTop.length ? `<h4 class="pv-jog-sub">No ranking</h4>${nicks(noTop, true)}` : '') + (resto.length ? `<h4 class="pv-jog-sub">${noTop.length ? 'Outros treinadores' : 'Treinadores'}</h4>${nicks(resto, false)}` : '') : nicks([], false);
    }
    // o ranking até o 2.000º: 20 páginas do tracker, uma de cada vez; a lista já aparece com a primeira
    const filtros = d.querySelector('.pv-jog-filtros'), selElo = d.querySelector('[data-elo]'), campoPos = d.querySelector('[data-pos]'), lidos = d.querySelector('[data-lidos]');
    let ranking = [], noRanking = true, quantos = 100, erroRk = '', eloPedido = '';
    const nomeElo = (x) => (x ? x.charAt(0).toUpperCase() + x.slice(1) : '');
    function desenharRanking() {
      if (!noRanking) return;
      const pos = Math.max(1, Math.round(Number(campoPos.value)) || 1);
      const l = ranking.filter((x) => x.posicao >= pos && (!selElo.value || x.rotulo === selElo.value));
      if (!l.length) { msg(erroRk ? `Não deu para ler o tracker agora (${erroRk}).` : !fimRk ? 'Lendo o ranking…' : 'Ninguém do top 2.000 com esse filtro.'); return; }
      const rolou = corpo.scrollTop;
      corpo.innerHTML = nicks(l.slice(0, quantos), true) + (l.length > quantos ? `<button type="button" class="btn" data-mais>Mostrar mais (${fmt(l.length - quantos)})</button>` : '');
      corpo.scrollTop = rolou;
    }
    let fimRk = false;
    async function lerRanking() {
      for (let p = 0; p < 20 && d.isConnected; p++) {
        const t0 = Date.now();
        const r = await pedir('ranking', String(p));
        if (!d.isConnected) return;
        if (r.erro) { erroRk = r.erro; break; }
        const tem = new Set(ranking.map((x) => x.nick));
        ranking.push(...(r.linhas || []).filter((x) => !tem.has(x.nick)));
        const elos = [...new Set(ranking.map((x) => x.rotulo).filter(Boolean))];
        if (elos.length !== selElo.options.length - 1) { const v = selElo.value; selElo.innerHTML = '<option value="">Todos</option>' + elos.map((x) => `<option value="${esc(x)}">${esc(nomeElo(x))}</option>`).join(''); selElo.value = v; const a = eloPedido && elos.find((x) => x.toLowerCase().startsWith(eloPedido)); if (a) { selElo.value = a; eloPedido = ''; desenharRanking(); } }
        lidos.textContent = p < 19 ? `Lendo o ranking: ${fmt(ranking.length)} de 2.000` : `${fmt(ranking.length)} treinadores`;
        // só redesenha enquanto a parte à vista ainda não encheu: não mexe na lista debaixo do mouse
        if (noRanking && corpo.querySelectorAll('.pv-jog-nick').length < quantos) desenharRanking();
        if ((r.linhas || []).length < 100) break;
        if (Date.now() - t0 > 30) await new Promise((ok) => setTimeout(ok, 250));   // já guardada responde na hora e não precisa de espera
      }
      fimRk = true;
      if (eloPedido && !erroRk) { avisar(`Ninguém do top 2.000 está no ${nomeElo(eloPedido)}: a lista mostra todos.`); eloPedido = ''; }
      if (erroRk) lidos.textContent = ranking.length ? `Lidos ${fmt(ranking.length)} de 2.000: o tracker parou de responder` : '';
      if (noRanking) desenharRanking();
    }
    selElo.addEventListener('change', () => { quantos = 100; desenharRanking(); });
    campoPos.addEventListener('input', () => { quantos = 100; desenharRanking(); });
    const pecasDe = (l) => l.map(([id, nome, nivel, shiny]) => { const e = especie(id) || acharNome(nome); return { e, nome: e ? e.nome : nome, nivel, nvPvp: true, shiny: shiny === 1, tid: id }; });
    const timeHTML = (t, i, extra) => `<div class="pv-colar-time pv-jog-time"><div class="pv-colar-cab"><b>${esc(t.nome)}</b><span>${extra || ''}</span></div>
      <div class="pv-colar-pecas">${t.pecas.map((p) => (p.e ? `<span class="pv-colar-pk" title="${esc(p.nome)}${p.nivel ? ` · Nv ${fmt(p.nivel)}` : ''}"><img src="${sprite(p.e.id, p.shiny)}" alt="" />${esc(p.nome)}${p.nivel ? ` <small>${fmt(p.nivel)}</small>` : ''}</span>` : `<span class="pv-colar-pk" title="Espécie que o app não conhece">${esc(p.nome)}</span>`)).join('')}</div>
      <div class="pv-jog-acoes"><button type="button" class="btn pv-mini" data-meu="${i}"${caixa() ? '' : ' disabled title="Abra a caixa de uma conta para usar"'}${caixa() ? ' title="Monta no seu lado o mesmo time com os pokémon da sua caixa"' : ''}>Montar com a minha caixa</button><button type="button" class="btn pv-mini" data-vis="${i}" title="Põe no seu lado este time como ele é, só para simular. O seu time fica guardado">Jogar com este time</button><button type="button" class="btn pv-mini pr" data-adv="${i}">Pôr como adversário</button></div></div>`;
    async function mostrarJogador(nick) {
      const meu = ++pedido;
      noRanking = false; filtros.hidden = true;
      msg(`Lendo ${nick}…`);
      const r = await pedir('jogador', nick);
      if (meu !== pedido) return;
      if (r.erro === 'sem jogador' && nick === campo.value.trim() && nick.length > 1) { mostrarLista(); return; }   // nick pela metade: mostra quem combina
      // o time que uma luta sua mostrou, com as casas: vem primeiro, e serve mesmo com o tracker fora do ar
      const v = vistoDe(r.erro ? nick : r.nick);
      const visto = v && { nome: r.erro ? nick : r.nick, pecas: v.pks.map((p) => { const e = especie(p.id); return { e, nome: e ? e.nome : p.nome, nivel: p.nivel, nvPvp: true, shiny: p.shiny, hp: p.hp }; }), pronto: true };
      const vistoHTML = (i) => `<h4 class="pv-jog-sub">Na luta contra você</h4>${timeHTML(visto, i, `casas vistas em ${diaDe(v.em)}`)}`;
      if (r.erro && visto) { atual = { nick, times: [visto] }; corpo.innerHTML = `<div class="pv-jog-topo"><button type="button" class="btn pv-mini" data-voltar>← Lista</button><b>${esc(nick)}</b><span>${r.erro === 'sem jogador' ? 'O tracker não tem este treinador.' : 'O tracker não respondeu agora.'}</span></div>${vistoHTML(0)}`; return; }
      if (r.erro) { msg(r.erro === 'sem jogador' ? `O tracker não tem o treinador "${nick}".` : `Não deu para ler o tracker agora (${r.erro}).`); return; }
      // os times dele, sem repetir (a mesma espécie em qualquer ordem), do mais usado ao menos usado nas lutas lidas
      const dele = new Map();
      for (const p of r.partidas) {
        const k = p.eu.map((x) => x[0]).sort((a, b) => a - b).join(',');
        if (!k) continue;
        const t = dele.get(k) || { pecas: pecasDe(p.eu), n: 0, v: 0, em: p.em };
        t.n++; if (p.venci) t.v++;
        dele.set(k, t);
      }
      const usados = [...dele.values()].sort((a, b) => b.n - a.n);
      const lutas = r.partidas.filter((p) => p.ele.length).slice(0, 10);
      atual = { nick: r.nick, times: [...usados.map((t) => ({ nome: r.nick, pecas: t.pecas, em: t.em, lado: 'eu' })), ...lutas.map((p) => ({ nome: p.op || 'Oponente', pecas: pecasDe(p.ele), em: p.em, lado: 'ele' })), ...(visto ? [visto] : [])] };
      const rk = r.rank;
      const hora = (s) => { const t = new Date(s); return Number.isNaN(t.getTime()) ? '' : t.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); };
      corpo.innerHTML = `<div class="pv-jog-topo"><button type="button" class="btn pv-mini" data-voltar>← Lista</button><b>${esc(r.nick)}</b>
          <span>${rk.posicao ? `${fmt(rk.posicao)}º · ` : ''}${rk.rotulo ? `${esc(rk.rotulo.charAt(0).toUpperCase() + rk.rotulo.slice(1))} · ` : ''}${fmt(rk.pontos)} pts${rk.partidas ? ` · ${pc(rk.winrate)} de vitórias em ${fmt(rk.partidas)} lutas` : ''}</span></div>`
        + (visto ? vistoHTML(atual.times.length - 1) : '')
        + (usados.length ? `<h4 class="pv-jog-sub">Times de ${esc(r.nick)} <small>nas últimas ${fmt(r.partidas.length)} lutas</small></h4>${usados.map((t, i) => timeHTML(atual.times[i], i, `${t.n} ${t.n === 1 ? 'luta' : 'lutas'}, ${t.v} ${t.v === 1 ? 'vitória' : 'vitórias'}`)).join('')}` : '<p class="pv-jog-msg">Nenhuma luta recente no tracker.</p>')
        + (lutas.length ? `<h4 class="pv-jog-sub">Quem ${esc(r.nick)} enfrentou</h4>${lutas.map((p, i) => timeHTML(atual.times[usados.length + i], usados.length + i, `${p.venci ? 'perdeu' : 'venceu'} · ${hora(p.em)}`)).join('')}` : '');
    }
    // a vida de cada um e o Z-Move que usou, da luta de onde o time saiu; sem ela, o time entra com a força típica do Ranqueado
    async function comVida(t) {
      if (t.pronto) return t.pecas;
      const l = t.em ? await pedir('partida', `${atual.nick}|${t.em}`) : { erro: 'sem luta' };
      const lado = !l.erro && l[t.lado];
      if (!lado) { avisar('Não deu para ler a vida deste time no tracker. A simulação usa a força típica do Ranqueado.'); return t.pecas; }
      return t.pecas.map((p, i) => (p.e && lado[i] && lado[i].id === p.tid && lado[i].hp > 0 ? { ...p, nivel: lado[i].nivel || p.nivel, hp: lado[i].hp, z: lado[i].z } : p));
    }
    let timer = 0;
    campo.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(mostrarLista, 350); });
    d.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); clearTimeout(timer); const q = campo.value.trim(); if (q) mostrarJogador(q); else mostrarLista(); });
    d.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.x === 'fechar') { d.close(); return; }
      if (b.dataset.nick) { mostrarJogador(b.dataset.nick); return; }
      if (b.hasAttribute('data-voltar')) { mostrarLista(); return; }
      if (b.hasAttribute('data-mais')) { quantos += 200; desenharRanking(); return; }
      const t = atual && atual.times[Number(b.dataset.adv ?? b.dataset.vis ?? b.dataset.meu)];
      if (!t) return;
      if (b.dataset.adv != null || b.dataset.vis != null) { const por = b.dataset.vis != null ? porVisita : porTimeNoAdv; b.disabled = true; b.textContent = 'Lendo a vida de cada um…'; comVida(t).then((pecas) => { if (d.open) { d.close(); por(t.nome, pecas); } }); }
      else if (porNoMeuLado(t.pecas, t.nome)) d.close();
    });
    d.addEventListener('close', () => { pedido++; d.remove(); if (antes && antes.isConnected) antes.focus(); });
    document.body.appendChild(d);
    d.showModal();
    campo.focus();
    // vindo do alto da tela: um número é a posição, o nome de um elo filtra por ele, e o resto é nick
    const pos = procurar.match(/^#?(\d{1,4})\s*[ºo°]?$/), elo = procurar.toLowerCase();
    if (pos) campoPos.value = String(Math.min(2000, Math.max(1, Number(pos[1]))));
    else if (procurar && !/^(challenger|gr[aã]o[- ]?mestre|mestre|diamante|platina|ouro|prata|bronze)(\s+[ivx]+)?$/.test(elo)) campo.value = procurar;
    else if (procurar) eloPedido = elo.normalize('NFD').replace(/[\u0300-\u036f-]/g, '').replace('grao mestre', 'graomestre');
    mostrarLista();
    lerRanking();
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
      // porque/contra: a frase inteira (vai no "passar o mouse"); curto/curtoContra: a etiqueta de poucas palavras que aparece na linha
      const porque = [], contra = [], curto = [], curtoContra = [];
      const a = (frase, et) => { porque.push(frase); curto.push(et); };
      const x = (frase, et) => { contra.push(frase); curtoContra.push(et); };
      let s = 0;
      if (A.time.length && A.perto < 2 && c.alc === 1) { s += 3; a(`Falta quem segure a frente: o time tem ${A.perto} de perto`, 'Segura a frente'); }
      if (A.time.length && A.longe < 2 && c.alc > 1) { s += 3; a(`Falta quem bata de longe: o time tem ${A.longe} atirador${A.longe === 1 ? '' : 'es'}`, 'Bate de longe'); }
      if (c.alc === 4 && !A.time.some((p) => p.alc === 4)) { s += 1; a('Ataca até 4 casas: bate do fundo, longe da pancada', 'Alcance 4'); }
      const cobre = fracosA.filter((t) => W.efetividade(t, c.tipos) <= 0.5);
      if (cobre.length) {
        s += 2 * cobre.length;
        const nomes = cobre.map((t) => NOME_TIPO[t]);
        a(nomes.length > 1 ? `Resiste a ${lista(nomes)}, que pegam vários do time` : `Resiste a ${nomes[0]}, que pega ${A.fq.find((y) => y.t === cobre[0]).fracos.length} do time`, `Resiste a ${nomes.join(', ')}`);
      }
      const funC = funcaoDe(c);
      if (A.time.length && !A.time.some((p) => funcaoDe(p) === funC)) { s += 2; a(`Faz o papel de ${FUNCOES[funC]}, que o time não tem`, `Vira ${FUNCOES[funC]}`); }
      const pc = passiva(c.nome);
      if (pc) {
        const pasTime = A.time.map((p) => passiva(p.nome)).filter(Boolean);
        const dragoes = A.time.filter((p) => (p.tipos || []).includes('dragon')).length;
        const insetos = A.time.filter((p) => (p.tipos || []).includes('bug')).length;
        if (pc.id === 'intim' && dragoes) { s -= 2; x('Intimidate não valeria: o time já tem Dragão', 'Intimidate não vale'); }
        else if (pc.id === 'rain' && pasTime.some((y) => y.id === 'rain')) x('O time já tem Rain Dance (não soma)', 'Rain Dance repetida');
        else if (pc.id === 'swarm' && insetos) { s += 2.5; a(`Swarm com ${insetos + 1} Insetos: ${Math.min(50, 35 + 5 * insetos)}% de dano`, `Swarm ${Math.min(50, 35 + 5 * insetos)}%`); }
        else if (pc.id === 'recover' && !pasTime.some((y) => y.id === 'recover')) { s += 2; a('Recover: cura 20% do mais ferido quando alguém chega a 50% do HP (só BST até 500)', 'Recover'); }
        else if (!pasTime.some((y) => y.id === pc.id)) { s += 1.5; a(`Passiva ${pc.nome}: ${pc.efeito}`, pc.nome); }
      }
      const piora = fracosA.filter((t) => W.efetividade(t, c.tipos) >= 2);
      if (piora.length) { s -= 2 * piora.length; x(`Também é fraco a ${lista(piora.map((t) => NOME_TIPO[t]))}`, `Fraco a ${piora.map((t) => NOME_TIPO[t]).join(', ')}`); }
      const fortes = [...new Set(topo.filter((m) => c.tipos.some((t) => W.efetividade(t, m.tipos) >= 2)).map((m) => m.nome))];
      if (fortes.length) { s += fortes.length * 0.7; a(`Acerta com ×2 ${lista(fortes.slice(0, 4))}, dos 8 mais usados da semana`, `Acerta ${fortes.length} dos 8 mais usados com ×2`); }
      if (maxPoder > 0 && c.poder) s += (c.poder / maxPoder) * 2;
      return { c, s, porque, contra, curto, curtoContra };
    }).filter((y) => y.porque.length).sort((p, q) => q.s - p.s);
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
    alvo.hidden = contas.length < 2;
    alvo.innerHTML = contas.map((i) => `<button type="button" data-conta="${i}" class="${i === S.conta ? 'on' : ''}" aria-pressed="${i === S.conta}">${esc(M.nomeConta(i))}</button>`).join('');
  }
  function desenharEstado() {
    const e = $('#pv-estado');
    const c = S.caixas.get(S.conta);
    // de qual conta é a caixa, numa plaquinha de largura fixa: o nome da conta em destaque, o erro em laranja
    e.classList.toggle('aviso', !S.lendo && !!(c && c.erro));
    const nome = `<b>${esc(M.nomeConta(S.conta))}</b>`;
    const txt = S.conta < 0 ? '' : S.lendo ? `${nome} · lendo a caixa…` : c && c.erro ? `${nome} · ${esc(c.erro)}` : c ? `${nome} · lido às ${new Date(c.em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : '';
    e.innerHTML = txt;
    e.title = e.textContent;
    $('#pv-ler').hidden = S.conta < 0;
  }

  const MAX_CAIXA = 300;
  function desenharCaixa() {
    const c = caixa();
    const q = S.busca.trim().toLowerCase();
    const passa = (p) => (!S.filtroAlc || p.alc === S.filtroAlc) && (!S.funcao || funcaoDe(p) === S.funcao) && (!S.passiva || (S.passiva === 'com' ? !!passiva(p.nome) : S.passiva === 'sem' ? !passiva(p.nome) : (passiva(p.nome) || {}).id === S.passiva)) && p.poder >= S.poderMin
      && (!q || p.nome.toLowerCase().includes(q) || (p.apelido && p.apelido.toLowerCase().includes(q)) || p.tipos.some((t) => (NOME_TIPO[t] || '').toLowerCase().includes(q)));
    const filtrados = c ? c.lista.filter(passa) : [];
    const deFora = c && c.fora ? c.fora.filter(passa) : [];
    $('#pv-caixa-sub').textContent = !c ? ''
      : `${filtrados.length < c.lista.length ? `${fmt(filtrados.length)} de ` : ''}${fmt(c.lista.length)} pokémon, por poder na luta${S.gin ? `. Só os do tipo ${NOME_TIPO[S.gin.tipo] || ''}${c.noutro ? `; ${fmt(c.noutro)} já defende${c.noutro > 1 ? 'm' : ''} outro ginásio` : ''}` : ''}${c.nivel && c.nivel < c.nivelMin ? `. O PvP do jogo abre no nível ${fmt(c.nivelMin)} de treinador: esta conta está no ${fmt(c.nivel)}` : ''}`;
    const linhaPk = (p) => {
      const no = S.ordem.includes(p.uid);
      const f = p.fora ? foraDe(p.uid) : null;
      const info = `<span class="pv-poder">Poder ${fmt(p.poder)}</span><span>Nv ${fmt(p.nivel)}</span>${f ? `<span>IV ${Object.values(f.ivs).reduce((s, v) => s + v, 0)}</span>` : ''}${p.apelido ? `<span>“${esc(p.apelido)}”</span>` : ''}`;
      const dica = no ? 'Já está no time' : 'Clique para pôr no time (ou no lugar de quem está escolhido), ou arraste para uma casa.';
      return `<div class="pv-pk${p.fora ? ' fora' : ''}${no ? ' no-time' : ''}${S.escolhido === p.uid && !no ? ' sel' : ''}" data-uid="${p.uid}" draggable="${!no}" tabindex="0" role="button" aria-pressed="${S.escolhido === p.uid}"
        title="${p.fora ? `Pokémon de fora: não está na sua conta, é só para testar. ${dica}` : dica}">
        <img class="pv-spr" src="${sprite(p.id, p.shiny)}" alt="" loading="lazy" />
        <div style="min-width:0"><div class="pv-pk-nome">${esc(p.nome)}${p.shiny ? ' <span class="pv-tag">shiny</span>' : ''}</div>
          <div class="pv-pk-info">${info}</div>
          <div class="pv-tipos">${p.fora ? '<span class="pv-tag pv-tag-fora">de fora</span>' : ''}${funHTML(p)}${tiposHTML(p.tipos)}${pasHTML(p.nome)}${no ? '<span class="pv-tag">no time</span>' : ''}</div>
          ${f ? `<button type="button" class="pv-pk-edita" data-fora-edita="${p.uid}" aria-label="Editar ${esc(p.nome)} (de fora)" title="Muda o nível e os status"><i class="ic ic-adjustments" aria-hidden="true"></i>Editar status</button>` : ''}</div>
        ${alcP(p)}</div>`;
    };
    const linhas = filtrados.slice(0, MAX_CAIXA).map(linhaPk);
    if (c && !filtrados.length) linhas.push(`<p class="pv-mais">${c.lista.length ? 'Nenhum pokémon da conta neste filtro.' : S.gin ? 'Nenhum pokémon livre deste tipo na conta.' : 'Esta conta não tem pokémon.'}</p>`);
    if (filtrados.length > MAX_CAIXA) linhas.push(`<p class="pv-mais">e mais ${fmt(filtrados.length - MAX_CAIXA)}: use a busca ou o filtro de alcance.</p>`);
    // os pokémon de fora ficam num grupo recolhível no fim, separados dos da conta
    if (deFora.length) {
      const noTime = deFora.filter((p) => S.ordem.includes(p.uid)).length;
      linhas.push(`<details class="pv-fora-grupo"${foraAberto ? ' open' : ''}><summary><i class="ic ic-chevron-right" aria-hidden="true"></i><span class="pv-fora-grupo-tit">Pokémon de fora <span class="pv-fora-grupo-n">${fmt(deFora.length)}</span></span>
        <small>Só para testar, não estão na conta${noTime ? ` · ${noTime} no time` : ''}</small></summary>${deFora.map(linhaPk).join('')}</details>`);
    }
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

  // o confronto pelos tipos (o golpe forte de cada pokémon é do tipo dele): quem do seu time acerta cada adversário com ×2 (da), e quem ele acerta (leva)
  function confronto() {
    const time = S.ordem.map(pk).filter(Boolean);
    return S.adv.pecas.map((e) => ({
      e,
      leva: time.filter((p) => e.tipos.some((t) => W.efetividade(t, p.tipos) >= 2)),
      da: time.filter((p) => p.tipos.some((t) => W.efetividade(t, e.tipos) >= 2)),
    }));
  }
  const nomes = (l) => lista(l.map((p) => p.nome));

  function desenharTabuleiro() {
    const minhas = new Map(meusNoTab().map((x) => [x.pos.casa, x.p]));
    const deles = new Map(delesNoTab().map((x) => [x.pos.casa, x.p]));
    const f = selecionado();
    const noAlc = (c) => f && dist(f.pos, c) <= f.alc;
    // as bordas mostram o confronto: laranja no adversário que acerta 2 ou mais dos seus com ×2, verde em quem do seu lado acerta
    // algum adversário com ×2. A peça escolhida fica com a borda dourada, e o alcance dela pinta as casas de azul.
    const conf = minhas.size && deles.size ? confronto() : [];
    const perigo = new Map(conf.filter((x) => x.leva.length >= 2).map((x) => [x.e.k, x.leva]));
    const acerta = new Map();
    for (const x of conf) for (const p of x.da) acerta.set(p.uid, [...(acerta.get(p.uid) || []), x.e]);
    const partes = [];
    for (const c of DELE) {
      const p = deles.get(c.casa);
      const eu = f && f.lado === 'dele' && p === f.p;
      const pg = p && perigo.get(p.k);
      const cls = `pv-casa dele${eu ? ' sel' : ''}${noAlc(c) && !eu ? ' alcance' : ''}${p && f && f.lado === 'meu' && noAlc(c) ? ' na-mira' : ''}${pg ? ' perigo' : ''}`;
      const foco = p || S.escolhidoAdv ? ' tabindex="0" role="button"' : '';
      const conta = pg ? `. Acerta ${pg.length} dos seus com ×2: ${nomes(pg)}` : '';
      const rot = p ? `${p.nome}, do adversário, ${c.fileira + 1}ª fileira dele${conta}. Clique para ver o alcance` : `Casa ${c.casa + 1} do adversário${S.escolhidoAdv ? ': clique para pôr o escolhido dele aqui' : ''}`;
      partes.push(`<div class="${cls}" style="grid-column:${c.cx - 10};grid-row:${c.cy - 7}" data-casa-adv="${c.casa}"${foco} aria-label="${esc(rot)}"${p ? ` title="${esc(`${p.nome} (adversário)${conta}. Clique para ver o alcance; arraste para outra casa dele`)}" data-adv="${p.k}" draggable="true"` : ''}>${p ? `<img src="${sprite(p.id, p.shiny)}" alt="" />${alcP(p)}` : ''}</div>`);
    }
    partes.push('<div class="pv-meio">meio da arena</div>');
    for (const c of CASAS) {
      const p = minhas.get(c.casa);
      const eu = f && f.lado === 'meu' && p === f.p;
      const ac = p && acerta.get(p.uid);
      const cls = `pv-casa minha${eu ? ' sel' : ''}${noAlc(c) && !eu ? ' alcance' : ''}${p && f && f.lado === 'dele' && noAlc(c) ? ' na-mira' : ''}${ac ? ' vant' : ''}`;
      const conta = ac ? `. Acerta com ×2: ${nomes(ac)}` : '';
      const rot = p ? `${p.nome}, ${c.fileira + 1}ª fileira${conta}. Clique para ver o alcance` : `Casa ${c.casa + 1}, ${c.fileira + 1}ª fileira${S.escolhido != null ? ': clique para pôr aqui' : ''}`;
      partes.push(`<div class="${cls}" style="grid-column:${c.cx - 10};grid-row:${c.cy - 6}" data-casa="${c.casa}" tabindex="0" role="button" aria-label="${esc(rot)}" title="${esc(p ? `${p.nome}${conta}. Clique para ver o alcance; arraste para outra casa` : `Casa ${c.casa + 1} (${c.fileira + 1}ª fileira)`)}"${p ? ` data-uid="${p.uid}" draggable="true"` : ''}>${p ? `<img src="${sprite(p.id, p.shiny)}" alt="" />${alcP(p)}` : ''}</div>`);
    }
    $('#pv-leg-tab').hidden = !conf.length;
    partes.push(`<span class="pv-lado" style="top:60px">${S.adv.pecas.length && S.adv.nome ? esc(S.adv.nome) : 'adversário'}</span><span class="pv-lado" style="top:calc(50% + 70px)">seu lado</span>`);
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
      let txt = `<b>${esc(f.p.nome)}</b>${f.lado === 'dele' ? ' (adversário)' : ''} ${incerto(f.p) ? 'ainda não tem o alcance lido do jogo (conta como corpo a corpo)' : descAlc(f.alc)} e está na ${f.pos.fileira + 1}ª fileira${f.lado === 'dele' ? ' dele' : ''}. `;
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
    } else dica.textContent = S.ordem.length ? 'Clique num pokémon do tabuleiro para ver até onde ele alcança.' : 'Clique em Escolher da caixa para montar o seu time. Até 5.';
  }

  // um card de pokémon, dos dois times. n: a posição dele em PvpTela.luta(), para a barra de vida acompanhar a luta animada
  const cardHTML = ({ lado, n, id, shiny, nome, sel, dado, sub, tipos, alc, acoes }) => `<div class="pv-cd${sel ? ' sel' : ''}" data-lado="${lado}"${n == null ? '' : ` data-n="${n}"`}>
      <button type="button" class="pv-cd-abre" ${dado} draggable="true" aria-pressed="${!!sel}"><img src="${sprite(id, shiny)}" alt="" /><span class="pv-cd-txt"><b>${esc(nome)}${shiny ? ' <i class="pv-cd-sh" title="Shiny">★</i>' : ''}</b><small>${sub}</small><span class="pv-tipos">${tiposHTML(tipos)}${alc}</span></span></button>
      ${acoes}<span class="pv-cd-vida" aria-hidden="true"><i></i></span></div>`;
  function desenharMeus() {
    const n = new Map(meusNoTab().map((x, i) => [x.p.uid, i]));
    const cards = S.ordem.map(pk).filter(Boolean).map((p) => cardHTML({ lado: 0, n: n.get(p.uid), id: p.id, shiny: p.shiny, nome: p.nome, sel: S.escolhido === p.uid, dado: `data-uid="${p.uid}" title="${p.visita ? 'Mostra até onde ele alcança' : 'Abre a caixa para trocar por outro'}"`,
      sub: p.visita ? `${p.nivel ? `Nv ${fmt(p.nivel)}` : 'Sem nível'}${p.hp ? ' · vida real' : ''}` : `Nv ${fmt(p.nivel)} · poder ${fmt(p.poder)}`, tipos: p.tipos, alc: alcP(p),
      acoes: `<button type="button" class="pv-tira" data-tira="${p.uid}" title="Tirar do time" aria-label="Tirar ${esc(p.nome)} do time"><i class="ic ic-x" aria-hidden="true"></i></button>` }));
    if (!S.visita) for (let k = cards.length; k < TIME_MAX; k++) cards.push('<button type="button" class="pv-cd vaga" data-vaga><i class="ic ic-plus" aria-hidden="true"></i>Escolher da caixa</button>');
    $('#pv-meus').innerHTML = cards.join('');
    const v = S.visita, faixa = $('#pv-visita');
    faixa.hidden = !v;
    if (v) faixa.querySelector('span').innerHTML = `Time de <b>${esc(v.nome)}</b>, só para simular.${v.vistas ? ` Casas vistas na luta de ${diaDe(v.vistas)}.` : ''}`;
    $('#pv-aplicar').hidden = !!v;
    $('#pv-sec-caixa').closest('.pv-sec').hidden = !!v;
    // o que um clique na caixa faz agora
    const troca = S.escolhido != null && S.ordem.includes(S.escolhido) ? pk(S.escolhido) : null;
    $('#pv-caixa-modo').textContent = troca ? `Clique em quem entra no lugar de ${troca.nome}.` : S.ordem.length < TIME_MAX ? 'Clique para pôr no time, ou arraste para uma casa.' : 'Time completo: clique num dos seus para trocar.';
  }
  // a caixa abre do lado, por cima da coluna do seu time; o tabuleiro continua à vista
  function abrirCaixa(sim, foco) {
    const g = $('#pv-caixa-gav');
    if (g.hidden === !sim) return;
    g.hidden = !sim;
    if (sim && foco) $('#pv-busca').focus({ preventScroll: true });
    if (!sim && foco) { const c = $('#pv-meus .pv-cd.sel .pv-cd-abre') || $('#pv-meus button'); if (c) c.focus(); }
  }

  function desenharAdv() {
    const a = S.adv;
    $('#pv-adv-nome').textContent = a.pecas.length && a.nome ? `· ${a.nome}` : '';
    $('#pv-adv-limpar').hidden = !a.pecas.length;
    $('#pv-adv-copiar').hidden = !a.pecas.length;
    const sel = $('#pv-adv-form');
    sel.hidden = !a.pecas.length;
    const vistas = nasVistas(), selo = $('#pv-adv-selo');
    selo.hidden = !a.pecas.length;
    selo.classList.toggle('visto', vistas);
    selo.textContent = vistas && a.vistas.podio ? 'Casas do pódio' : vistas ? `Casas vistas na luta de ${diaDe(a.vistas.em)}` : a.formacao ? 'Casas prováveis' : 'Casas escolhidas por você';
    selo.title = vistas ? a.vistas.podio ? 'As casas que o jogo mostra deste time.' : 'Onde este jogador pôs cada um na última luta contra você. Ele pode ter mudado depois.' : a.formacao ? `O ${S.gin ? 'pódio' : 'tracker'} não mostra as casas: valem as do Auto-posicionar do jogo.` : '';
    sel.innerHTML = (temVistas() ? `<option value="vistas"${vistas ? ' selected' : ''}>Vistas na luta</option>` : '') + (a.formacao || vistas ? '' : '<option value="" selected>Arrastada à mão</option>') + FORMACOES.map((f) => `<option value="${f.id}"${f.id === a.formacao ? ' selected' : ''}>${esc(f.nome)}</option>`).join('');
    $('#pv-adv-pronto').querySelector('optgroup').disabled = !META().length;
    const forca = $('#pv-adv-forca');
    forca.hidden = !a.pecas.length || !!S.gin;
    forca.querySelectorAll('[data-forca]').forEach((b) => { const on = b.dataset.forca === (a.balanco || 'jogo'); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    const n = new Map(delesNoTab().map((x, i) => [x.p.k, i]));
    $('#pv-deles').innerHTML = a.pecas.map((p) => cardHTML({ lado: 1, n: n.get(p.k), id: p.id, shiny: p.shiny, nome: p.nome, sel: S.escolhidoAdv === p.k, dado: `data-adv="${p.k}"`,
      sub: `${p.nivel ? `Nv ${fmt(p.nivel)}` : 'Sem nível'}${p.hp ? ' · vida real' : ''}${p.poder ? ` · poder ${fmt(p.poder)}` : ''}${p.fora ? ' · de fora' : ''}`, tipos: p.tipos, alc: alcP(p),
      acoes: `${p.fora ? `<button type="button" class="pv-tira" data-adv-edita="${p.fora}" title="Muda o nível e os status" aria-label="Editar ${esc(p.nome)}"><i class="ic ic-adjustments" aria-hidden="true"></i></button>` : ''}<button type="button" class="pv-tira" data-adv-tira="${p.k}" title="Tirar do adversário" aria-label="Tirar ${esc(p.nome)} do adversário"><i class="ic ic-x" aria-hidden="true"></i></button>` })).join('')
      + (a.pecas.length ? '' : `<p class="pv-vazio-txt">${S.gin ? (S.gin.lendo ? 'Lendo o pódio…' : 'Ninguém para enfrentar neste ginásio.') : 'Procure um treinador lá em cima, use os 5 do meta ou escreva uma espécie.'}</p>`);
    $('#pv-adv-busca').hidden = a.pecas.length >= TIME_MAX;
    $('#pv-adv-status').hidden = a.pecas.length >= TIME_MAX;
  }

  // o ponto de partida; as outras posições vêm das estratégias, em Melhorar meu time
  function desenharFormacoes() {
    const on = S.formacao === 'jogo';
    $('#pv-form').innerHTML = `<button type="button" class="btn pv-mini${on ? ' on' : ''}" data-f="jogo" aria-pressed="${on}" title="${esc(FORM.jogo.desc)}"${S.ordem.length ? '' : ' disabled'}>Como o jogo</button>`;
  }

  // ---------- coluna da direita: 4 cards que recolhem (Seu time, Contra o adversário, Da sua caixa, Do meta) ----------
  // uma linha por pokémon: sprite, nome com as etiquetas, até 2 motivos curtos e a ação. Clicar no nome (ou Enter nele) abre os motivos
  // inteiros embaixo; as linhas abertas continuam abertas quando a coluna é redesenhada.
  const abertas = new Set();
  const idDe = (k) => `pv-d-${String(k).replace(/[^a-z0-9]/gi, '-')}`;
  const linha = ({ chave: k = '', img, nome, cab = '', tags = [], ruins = [], detalhe = [], sub = '', acao = '' }) => {
    const aberto = k && abertas.has(k);
    const titulo = k && detalhe.length
      ? `<button type="button" class="pv-linha-abre" data-abre="${esc(k)}" aria-expanded="${!!aberto}" aria-controls="${idDe(k)}"><b>${esc(nome)}</b><i class="ic ic-chevron-down" aria-hidden="true"></i><span class="pv-sr">: ver os motivos</span></button>`
      : `<b>${esc(nome)}</b>`;
    return `<div class="pv-linha">
      <img class="pv-spr-p" src="${img}" alt="" />
      <div class="pv-linha-txt"><div class="pv-linha-cab">${titulo}${cab}</div>
        ${tags.length || ruins.length ? `<div class="pv-tags">${tags.map((t) => `<span>${esc(t)}</span>`).join('')}${ruins.map((t) => `<span class="ruim">${esc(t)}</span>`).join('')}</div>` : ''}
        ${sub ? `<div class="pv-linha-sub">${sub}</div>` : ''}
        ${k && detalhe.length ? `<ul class="pv-porque" id="${idDe(k)}"${aberto ? '' : ' hidden'}>${detalhe.map(([t, ruim]) => `<li${ruim ? ' class="contra"' : ''}>${esc(t)}</li>`).join('')}</ul>` : ''}</div>${acao}</div>`;
  };
  function alternarLinha(b) {
    const k = b.dataset.abre;
    const alvo = document.getElementById(b.getAttribute('aria-controls'));
    if (!alvo) return;
    const abrir = alvo.hidden;
    alvo.hidden = !abrir;
    b.setAttribute('aria-expanded', String(abrir));
    if (abrir) abertas.add(k); else abertas.delete(k);
  }
  const vazio = (t) => `<p class="pv-vazio-txt">${esc(t)}</p>`;
  const resumo = (id, t) => { const e = $(id); if (e) e.textContent = t; };

  const REC_KEY = 'pim-pvp-recolhido';
  const recolhido = new Set(ler(REC_KEY, []));
  function aplicarRecolher() {
    const secs = [...document.querySelectorAll('#pv-lado .pv-sec')];
    for (const s of secs) {
      const fe = recolhido.has(s.dataset.sec);
      s.classList.toggle('fechado', fe);
      s.querySelector('.pv-sec-cab').setAttribute('aria-expanded', String(!fe));
      s.querySelector('.pv-sec-corpo').hidden = fe;
    }
    const vis = secs.filter((s) => !s.hidden);
    const todos = vis.length > 0 && vis.every((s) => recolhido.has(s.dataset.sec));
    const b = $('#pv-recolher-tudo');
    b.classList.toggle('abrir', todos);
    b.querySelector('span').textContent = todos ? 'Abrir tudo' : 'Recolher tudo';
  }
  function alternarSecao(sec) {
    if (recolhido.has(sec)) recolhido.delete(sec); else recolhido.add(sec);
    gravar(REC_KEY, [...recolhido]); aplicarRecolher();
  }
  function alternarTudo() {
    const vis = [...document.querySelectorAll('#pv-lado .pv-sec')].filter((s) => !s.hidden).map((s) => s.dataset.sec);
    if (vis.every((s) => recolhido.has(s))) recolhido.clear(); else vis.forEach((s) => recolhido.add(s));
    gravar(REC_KEY, [...recolhido]); aplicarRecolher();
  }
  // a legenda das colunas do meta começa fechada; abriu uma vez, fica aberta
  const LEG_KEY = 'pim-pvp-legenda';
  function aplicarLegenda() {
    const aberta = ler(LEG_KEY, false) === true;
    $('#pv-glossario').hidden = !aberta;
    const b = $('#pv-leg-tog');
    b.setAttribute('aria-expanded', String(aberta));
    b.classList.toggle('abrir', !aberta);
    b.querySelector('span').textContent = aberta ? 'Esconder a legenda' : 'Legenda das colunas';
  }
  // em janela estreita a análise vira uma gaveta à direita do tabuleiro, aberta pelo botão "Análise do time"
  try { localStorage.removeItem('pim-pvp-gaveta'); } catch (_) { /* a gaveta guardava o aberto entre sessões até 28/11/2026 */ }
  const gavetaAberta = () => $('#pv-montar').classList.contains('lado-aberto');
  function aplicarGaveta(aberta, foco) {
    $('#pv-montar').classList.toggle('lado-aberto', aberta);
    $('#pv-lado-tog').setAttribute('aria-expanded', String(aberta));
    if (aberta && foco) $('#pv-lado').focus({ preventScroll: true });
  }
  const modoGaveta = () => getComputedStyle($('#pv-lado-tog')).display !== 'none';

  function desenharTime(A) {
    const linhas = A.time.map((p) => {
      const casa = CASAS[S.casas[p.uid]];
      return `<div class="pv-membro"><img class="pv-spr-p" src="${sprite(p.id, p.shiny)}" alt="" />
      <div style="min-width:0"><div class="nome">${esc(p.nome)} ${pasHTML(p.nome)}</div><div class="poder">${p.visita ? `Nv ${fmt(p.nivel)}` : `Poder ${fmt(p.poder)}`}${casa ? ` · ${casa.fileira + 1}ª fileira` : ''}</div></div>
      ${alcP(p)}<button type="button" class="pv-tira" data-tira="${p.uid}" title="Tirar do time" aria-label="Tirar ${esc(p.nome)} do time"><i class="ic ic-x" aria-hidden="true"></i></button></div>`;
    });
    const livres = TIME_MAX - A.time.length;
    if (livres) linhas.push(`<div class="pv-membro vaga">${livres === TIME_MAX ? 'Arraste da caixa para o tabuleiro' : `${livres} vaga${livres > 1 ? 's' : ''}`}</div>`);
    $('#pv-time').innerHTML = linhas.join('');
    const poder = A.time.reduce((s, p) => s + (p.poder || 0), 0);
    const barra = A.time.map((p) => `<i class="${p.alc === 1 ? 'perto' : 'longe'}"></i>`).join('') + '<i></i>'.repeat(livres);
    // passivas do time e as regras de time da Wiki, como avisos curtos que abrem a regra inteira
    const pas = A.time.map((p) => ({ p, x: passiva(p.nome) })).filter((y) => y.x);
    const avisos = [];   // [texto curto, explicação]
    const insetos = A.time.filter((p) => (p.tipos || []).includes('bug')).length;
    if (pas.some((y) => y.x.id === 'swarm')) avisos.push([`Swarm: ${Math.min(50, 35 + 5 * Math.max(0, insetos - 1))}% de dano`, `${insetos} Inseto${insetos === 1 ? '' : 's'} no time: cada Inseto a mais soma 5%, até 50%.`]);
    if (pas.some((y) => y.x.id === 'intim')) {
      const dr = A.time.filter((p) => (p.tipos || []).includes('dragon')).length;
      avisos.push(dr > 1 ? [`Intimidate não vale: ${dr} Dragões`, 'Só vale com um Dragão no time (megas contam).'] : ['Intimidate vale: −10% de dano no time', 'É o único Dragão: o time inteiro toma 10% menos dano a luta toda, mesmo depois de ele cair.']);
    }
    if (pas.filter((y) => y.x.id === 'rain').length > 1) avisos.push(['Duas Rain Dance não somam', 'A segunda não acrescenta nada.']);
    if (pas.filter((y) => y.x.id === 'recover').length > 1) avisos.push(['Dois Recover: curam duas vezes', 'Cada um cura quando alguém chega a 50% do HP.']);
    const fora = A.time.filter((p) => { const b = bstDe(p); return b != null && b > 500; }).map((p) => p.nome);
    if (fora.length && pas.some((y) => y.x.id === 'rain')) avisos.push([`Rain Dance ignora ${lista(fora)}`, 'BST acima de 500, mega ou espécie que tem mega.']);
    if (fora.length && pas.some((y) => y.x.id === 'recover')) avisos.push([`Recover ignora ${lista(fora)}`, 'BST acima de 500, mega ou espécie que tem mega: não cura nem aciona.']);
    const aviso = ([t, d]) => {
      const k = `av:${t}`;
      const ab = abertas.has(k);
      return `<li><button type="button" class="pv-linha-abre" data-abre="${esc(k)}" aria-expanded="${ab}" aria-controls="${idDe(k)}">${esc(t)}<i class="ic ic-chevron-down" aria-hidden="true"></i></button><span class="pv-aviso-det" id="${idDe(k)}"${ab ? '' : ' hidden'}>${esc(d)}</span></li>`;
    };
    const pasBloco = pas.length ? `<div class="pv-blk"><h3>Passivas <small>(o poder não conta a passiva)</small></h3>
        <div class="pv-chips">${pas.map(({ p, x }) => `<span class="pv-pas" title="${esc(`${p.nome}: ${x.efeito}`)}">${esc(x.nome)}</span>`).join('')}</div>
        ${avisos.length ? `<ul class="pv-avisos">${avisos.map(aviso).join('')}</ul>` : ''}</div>` : '';
    const fq = A.fq.length
      ? `<div class="pv-blk"><h3>Fraquezas <small>(tipos que acertam 2 ou mais com ×2)</small></h3>
          <div class="pv-chips">${A.fq.slice(0, 4).map((x) => { const quem = lista(x.fracos.map((p) => `${p.nome}${x.x4.includes(p) ? ' (×4)' : ''}`)); return `<span class="pv-fq-chip" role="img" aria-label="${esc(`${NOME_TIPO[x.t]} acerta ${x.fracos.length} com ×2: ${quem}`)}" title="${esc(quem)}">${tipoHTML(x.t)}<b>${x.fracos.length}</b></span>`; }).join('')}</div></div>`
      : (A.time.length >= 2 ? '<div class="pv-blk"><h3>Fraquezas</h3><span class="pv-ok-txt">Nenhuma repetida</span></div>' : '');
    $('#pv-resumo').innerHTML = `<div class="pv-num">${S.visita ? `<b>${A.time.length} de 5</b><span>no time de ${esc(S.visita.nome)}</span>` : `<b>${fmt(poder)}</b><span>de poder somado · ${A.time.length} de 5 no time</span>`}</div>
      <div class="pv-barra-l"><div class="pv-barra" aria-hidden="true">${barra}</div><div class="pv-legenda"><span><i class="perto"></i>${A.perto} de perto</span><span><i class="longe"></i>${A.longe} de longe</span></div></div>
      ${pasBloco}${fq}`;
    resumo('#pv-res-time', A.time.length ? `${A.time.length}/5${S.visita ? '' : ` · ${fmt(poder)}`}` : 'vazio');
  }

  // contra o adversário do tabuleiro: as bordas do tabuleiro já mostram o confronto; aqui ficam só os que pedem atenção
  // (quem acerta 2 ou mais dos seus com ×2 e quem ninguém do seu time acerta com ×2)
  const acertamTxt = (n) => `${n} dos seus ${n === 1 ? 'acerta' : 'acertam'} ele com ×2`;
  function desenharContra(A) {
    const adv = S.adv.pecas;
    $('#pv-contra-card').hidden = !adv.length;
    if (!adv.length) { resumo('#pv-lado-res', ''); return; }
    const conf = confronto();
    const pegos = conf.filter((x) => x.da.length).length;
    const perigo = conf.filter((x) => x.leva.length >= 2).length;
    resumo('#pv-res-contra', !A.time.length ? '' : perigo ? `${perigo} perigoso${perigo > 1 ? 's' : ''}` : `acerta ${pegos} de ${adv.length}`);
    resumo('#pv-lado-res', A.time.length && perigo ? `${perigo} perigoso${perigo > 1 ? 's' : ''}` : '');
    const atencao = conf.filter((x) => x.leva.length >= 2 || !x.da.length).sort((a, b) => b.leva.length - a.leva.length);
    const resto = conf.length - atencao.length;
    $('#pv-contra').innerHTML = !A.time.length ? vazio('Ponha o seu time para comparar.')
      : (atencao.map(({ e, leva, da }) => linha({
        chave: `contra:${e.k}`, img: sprite(e.id, e.shiny), nome: e.nome, cab: alcP(e) + tiposHTML(e.tipos),
        tags: da.length ? [acertamTxt(da.length)] : [],
        ruins: [...(da.length ? [] : ['Ninguém acerta ele com ×2']), ...(leva.length ? [`Acerta ${leva.length} dos seus com ×2`] : [])],
        detalhe: [da.length ? [`Acertam ele com ×2: ${nomes(da)}`] : ['Ninguém do seu time acerta ele com ×2', true], ...(leva.length ? [[`Ele acerta com ×2: ${nomes(leva)}`, true]] : [])],
        sub: e.nivel ? `Nv ${fmt(e.nivel)}${e.nvPvp ? ' no PvP' : ''}${e.hp ? ` · ${fmt(e.hp)} de vida` : ''}` : '',
      })).join('') + (resto ? `<p class="pv-vazio-txt">${atencao.length ? `Os outros ${resto}` : `Os ${resto}`}: você acerta com ×2 e nenhum pega 2 dos seus. As bordas do tabuleiro mostram quem acerta quem.</p>` : ''));
  }

  // trocar: para cada membro, o melhor da caixa na mesma função (com mais poder), um com passiva nova e quem faria a função que falta
  const TROCAS_MAX = 3;
  function desenharTrocas(A) {
    const c = caixa();
    const alvo = $('#pv-trocas');
    if (!c || !A.time.length) { alvo.innerHTML = vazio('Aparece com o time montado.'); return 0; }
    const noTime = new Set(A.time.map((p) => p.id));
    const livres = c.lista.filter((p) => !S.ordem.includes(p.uid) && !noTime.has(p.id));   // já vem por poder, do maior
    const temFun = new Set(A.time.map(funcaoDe));
    const faltam = Object.keys(FUNCOES).filter((f) => !temFun.has(f));
    const pasTime = new Set(A.time.map((q) => (passiva(q.nome) || {}).id).filter(Boolean));
    const ops = [];
    const usados = new Set();
    for (const p of A.time) {
      const f = funcaoDe(p);
      const melhor = livres.find((x) => funcaoDe(x) === f && x.poder > p.poder);
      if (melhor) ops.push({ p, n: melhor, et: `+${fmt(melhor.poder - p.poder)} de poder`, frase: `Mesma função (${FUNCOES[f]}), com ${fmt(melhor.poder - p.poder)} a mais de poder` });
      const comPas = passiva(p.nome) ? null : livres.find((x) => funcaoDe(x) === f && passiva(x.nome) && !pasTime.has(passiva(x.nome).id) && x !== melhor);
      if (comPas) { const z = passiva(comPas.nome); ops.push({ p, n: comPas, et: `Passiva ${z.nome}`, frase: `Mesma função, com a passiva ${z.nome}: ${z.efeito}` }); }
    }
    // a função que falta entra no lugar do membro de menos poder
    const fraco = A.time.slice().sort((a, b) => (a.poder || 0) - (b.poder || 0))[0];
    for (const g of faltam) { const n = livres.find((x) => funcaoDe(x) === g); if (n) ops.push({ p: fraco, n, et: `Vira ${FUNCOES[g]}`, frase: `O time não tem ${FUNCOES[g]}` }); }
    const lst = ops.filter((o) => (usados.has(o.n.uid) ? false : usados.add(o.n.uid))).slice(0, TROCAS_MAX);
    alvo.innerHTML = (faltam.length ? `<div class="pv-tags pv-falta"><span class="ruim">Falta: ${esc(faltam.map((g) => FUNCOES[g]).join(', '))}</span></div>` : '')
      + (lst.length ? lst.map(({ p, n, et, frase }) => linha({
        chave: `troca:${n.uid}`, img: sprite(n.id, n.shiny), nome: n.nome, cab: funHTML(n) + alcHTML(n.alc), tags: [et],
        detalhe: [[`${frase}.`], [`Poder ${fmt(n.poder)}, contra ${fmt(p.poder)} de ${p.nome}.`]],
        sub: `no lugar de <b>${esc(p.nome)}</b>`,
        acao: `<button type="button" class="btn pv-mini" data-trocar="${n.uid}|${p.uid}" aria-label="Trocar ${esc(p.nome)} por ${esc(n.nome)}">Trocar</button>`,
      })).join('') : vazio('A caixa não tem troca melhor.'));
    return lst.length;
  }

  function desenharSugestoes(A, nTrocas) {
    const c = caixa();
    const noTime = new Set(A.time.map((p) => p.id));
    const metaPor = new Map(META().map((m) => [m.id, m]));
    // completar: da caixa, um por espécie (o de mais poder), fora as espécies que já estão no time
    let sug = [];
    const cheio = A.time.length >= TIME_MAX;
    if (c && !cheio) {
      const porEspecie = new Map();
      for (const p of c.lista) if (!S.ordem.includes(p.uid) && !noTime.has(p.id) && !porEspecie.has(p.id)) porEspecie.set(p.id, p);
      sug = sugerir(A, [...porEspecie.values()], c.lista[0] ? c.lista[0].poder : 0).slice(0, 3);
    }
    $('#pv-g-sug').hidden = cheio;
    $('#pv-sug').innerHTML = sug.length ? sug.map(({ c: p, porque, contra, curto, curtoContra }) => {
      const m = metaPor.get(p.id);
      return linha({
        chave: `sug:${p.uid}`, img: sprite(p.id, p.shiny), nome: p.nome, cab: funHTML(p) + alcHTML(p.alc) + tiposHTML(p.tipos),
        tags: curto.slice(0, 2), ruins: curtoContra.slice(0, 1),
        detalhe: [...porque.map((t) => [t]), ...contra.map((t) => [t, true]), [m ? `No meta: ${pct(m.wr)} de vitórias e ${mi(m.dano)} de dano por entrada. Poder ${fmt(p.poder)}.` : `Poder ${fmt(p.poder)}. Fora dos 200 mais usados da semana.`]],
        acao: `<button type="button" class="btn pv-mini" data-por="${p.uid}" aria-label="Pôr ${esc(p.nome)} no time">Pôr no time</button>`,
      });
    }).join('') : vazio(A.time.length ? 'Nada na caixa cobre o que falta.' : 'Ponha um pokémon no tabuleiro.');
    resumo('#pv-res-caixa', [cheio ? '' : `${sug.length} para completar`, nTrocas ? `${nTrocas} troca${nTrocas > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · '));

    const amea = A.ameacas.slice(0, 3);
    $('#pv-ameacas').innerHTML = !META().length ? vazio(S.metaErro || 'Carregando o meta…')
      : amea.length ? amea.map(({ m, t, n }) => linha({
        chave: `amea:${m.id}`, img: sprite(m.id), nome: m.nome, cab: alcHTML(alcDaEspecie(m.id)) + tiposHTML(m.tipos),
        ruins: [`Acerta ${n.length} dos seus com ${NOME_TIPO[t]} ×2`],
        detalhe: [[`Acerta com ${NOME_TIPO[t]} ×2: ${nomes(n)}`, true], [`${mi(m.partidas)} partidas na semana, ${pct(m.wr)} de vitórias.`]],
        acao: `<button type="button" class="btn pv-mini" data-adv-add="${m.id}" aria-label="Pôr ${esc(m.nome)} no time adversário" title="Põe no time adversário do tabuleiro">Pôr no adversário</button>`,
      })).join('')
        : vazio(A.time.length ? 'Nenhuma entre os 20 mais usados.' : 'Aparece com o time montado.');

    let caca = [];
    if (c && A.time.length && META().length) {
      const tenho = new Set(c.lista.map((p) => p.id));
      const cands = [];
      const vistos = new Set();
      for (const m of META().slice(0, 60)) {
        if (tenho.has(m.id) || vistos.has(m.id) || !doTipoAqui(m) || !alcDaEspecie(m.id)) continue;
        vistos.add(m.id);
        cands.push({ id: m.id, nome: m.nome, tipos: m.tipos, alc: alcDaEspecie(m.id), poder: 0 });
      }
      caca = sugerir(A, cands, 0).slice(0, 4);
    }
    // cada linha diz onde achar; a ação abre as hunts quando o jogo informou uma (megas e espécies de evento não têm)
    $('#pv-cacar').innerHTML = caca.length ? caca.map(({ c: e, porque, curto }) => {
      const o = ondeTexto(e.id, c.nivel);
      return linha({
        chave: `caca:${e.id}`, img: sprite(e.id), nome: e.nome, cab: funHTML(e) + alcHTML(e.alc) + tiposHTML(e.tipos),
        tags: curto.slice(0, 2), detalhe: porque.map((t) => [t]), sub: esc(o.texto),
        acao: o.busca ? `<button type="button" class="btn pv-mini" data-hunt="${esc(o.busca)}" aria-label="Ver as hunts de ${esc(e.nome)}">Ver hunts</button>` : '',
      });
    }).join('') : vazio(!A.time.length ? 'Aparece com o time montado.' : !META().length ? 'Precisa do meta da semana.' : 'Sua caixa já tem os 60 mais usados que entrariam bem.');
    resumo('#pv-res-meta', META().length && A.time.length ? `${amea.length} ameaça${amea.length === 1 ? '' : 's'} · ${caca.length} para caçar` : '');
  }

  function desenharMontar() {
    const c = S.caixas.get(S.conta);
    const semConta = S.conta < 0 || (!S.lendo && (!c || (c.erro && !M.jogando(S.conta))));
    $('#pv-montar').hidden = !!semConta;
    $('#pv-sem-conta').hidden = !semConta;
    desenharContas(); desenharEstado();
    if (semConta) {
      M.semConta($('#pv-sem-conta'), 'A caixa de pokémon vem de uma conta logada. Entre no jogo em pelo menos uma conta e volte aqui. O meta da semana funciona sem conta.', 448);
      return;
    }
    const A = analisar();
    desenharGin(); desenharCaixa(); desenharTabuleiro(); desenharAdv(); desenharSalvos(); desenharFormacoes(); desenharTime(A); desenharContra(A); desenharSugestoes(A, desenharTrocas(A)); desenharMeus(); aplicarRecolher();
    if (!S.ordem.length && c && !S.caixaVista && !S.gin) { S.caixaVista = true; abrirCaixa(true); }   // time vazio: a caixa já aparece aberta
    if (window.PvpSimular && window.PvpSimular.mudou) window.PvpSimular.mudou();
  }

  // ---------- desenho: Meta da semana ----------
  const dataCurta = (iso) => { const [, m, d] = String(iso).split('-'); return `${d}/${m}`; };
  function desenharMetaEstado() {
    const e = $('#pv-meta-estado');
    e.classList.toggle('aviso', !!S.metaErro);
    e.textContent = S.metaCarregando ? 'Baixando o meta do tracker do jogo…' : S.metaErro
      || (S.meta ? `${S.meta.temporadas && S.meta.temporadas.length ? '' : `Semana de ${dataCurta(S.meta.temporada)} · `}${fmt(S.meta.total)} espécies jogadas · ${mi(S.meta.amostra)} de entradas · baixado às ${new Date(S.meta.em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}${S.metaVer === 'tabela' ? ' · clique no título de uma coluna para ordenar' : ''}` : '');
  }
  function papelDe(m) {
    if (m.dano < 3000 && m.rec < 5000) return 'Pouco impacto';
    if (m.dano >= m.rec * 1.2) return 'Dano';
    if (m.rec >= m.dano * 1.2 && m.rec >= 9000) return 'Tanque';
    return 'Equilíbrio';
  }
  // os filtros de tipo, dono e nome valem para as quatro visões; não mudam a nota nem a faixa de ninguém
  const ehMega = (m) => /^(mega|primal)\s/i.test(m.nome);
  function tenhoDoMeta() {
    const c = caixaToda(); if (!c) return () => '';
    const ids = new Set(c.lista.map((p) => p.id)), nomes = new Set(c.lista.map((p) => chave(p.nome)));
    const semMega = (n) => String(n).replace(/^(mega|primal)\s+/i, '');
    // da Mega, o que se tem na caixa é a espécie: "Mega Charizard X" conta como tida por quem tem um Charizard
    return (m) => (ids.has(m.id) ? 'sim' : ehMega(m) && (nomes.has(chave(semMega(m.nome))) || nomes.has(chave(semMega(m.nome).replace(/\s+[xyz]$/i, '')))) ? 'base' : '');
  }
  function passaMeta(tenho) {
    const q = chave(S.metaBusca), tenhoCaixa = !!caixaToda();
    return (m) => (!S.metaAlc || alcDaEspecie(m.id) === S.metaAlc) && (!S.metaTipo || m.tipos.includes(S.metaTipo))
      && (S.metaQuem !== 'semmega' || !ehMega(m)) && (S.metaQuem !== 'tenho' || !tenhoCaixa || !!tenho(m))
      && (!q || chave(m.nome).includes(q) || chave((passiva(m.nome) || {}).nome).includes(q));
  }
  const usoTxt = (u) => pct(u, u < 0.1 ? (u < 0.01 ? 2 : 1) : 0);
  function cartaMeta(m, tenho, linha1) {
    const t = tenho(m), pas = passiva(m.nome);
    const dica = `${m.nome}: ${usoTxt(m.uso)} dos times, ${pct(m.wr)} de vitórias em ${mi(m.partidas)} partidas, ${fmt(m.dano)} de dano e ${fmt(m.rec)} recebido por entrada, ${fmt2(m.abates)} abates.${pas ? ` Passiva ${pas.nome}.` : ''}${t === 'sim' ? ' Você tem na caixa.' : t ? ' Você tem a espécie na caixa; falta a Mega Evolução.' : ''} Abre a Pokédex.`;
    return `<div class="pv-mt${t ? ' tenho' : ''}"><button type="button" class="pv-mt-abre" data-dex="${m.id}" title="${esc(dica)}"><img src="${sprite(m.id)}" alt="" loading="lazy" /><b>${esc(m.nome)}</b>
      <span class="pv-mt-tp" role="img" aria-label="${m.tipos.map((x) => NOME_TIPO[x] || x).join(' e ')}">${m.tipos.map((x) => `<i style="background:${COR[x] || 'var(--sup-3)'}"></i>`).join('')}</span><small class="u">${linha1}</small><small>${pct(m.wr)} vitórias</small>${t ? `<span class="pv-mt-tem">${t === 'sim' ? 'Tenho' : 'Tenho a base'}</span>` : ''}</button>
      <button type="button" class="pv-tira pv-mt-mais" data-adv-add="${m.id}" title="Pôr no time adversário do tabuleiro (Montar time)" aria-label="Pôr ${esc(m.nome)} no time adversário"><i class="ic ic-plus" aria-hidden="true"></i></button></div>`;
  }
  const COMO = {
    tier: 'A nota junta vitórias (50%), uso (20%), dano causado e recebido (15%) e abates (15%), entre as 200 espécies mais usadas da faixa de rank. S+ são as 3% de maior nota. O uso mostra quem você mais enfrenta, não quem é mais forte.',
    alta: 'Quem mais cresceu em uso da semana anterior para esta, sem vencer menos que a espécie do meio da faixa.',
    promessas: 'Até 1% dos times usa, ainda não está em S+ nem S, e vence mais que a espécie do meio da faixa. Com poucos usuários, parte da vitória pode ser mérito de quem joga.',
  };
  function desenharCartasMeta() {
    const alvo = $('#pv-meta-tiers'), PM = window.PvpMeta, linhas = META();
    const recado = (t) => { alvo.innerHTML = `<p class="pv-card pv-mt-vazio">${esc(t)}</p>`; };
    if (!linhas.length) { recado(S.metaCarregando ? 'Baixando…' : (S.metaErro || 'Sem dados.')); return; }
    const tenho = tenhoDoMeta(), passa = passaMeta(tenho), todas = [...linhas, ...(S.meta.mais || [])], am = S.meta.amostra;
    const nada = 'Nenhuma espécie com estes filtros.';
    if (S.metaVer === 'tier') {
      const l = PM.tierList(linhas, am).filter(passa);
      if (!l.length) { recado(nada); return; }
      alvo.innerHTML = PM.TIERS.map((t) => {
        const d = l.filter((m) => m.tier === t);
        return d.length ? `<section class="pv-tier" data-tier="${t}" aria-label="Tier ${t}"><h2>${t}</h2><div class="pv-mts">${d.map((m) => cartaMeta(m, tenho, `${usoTxt(m.uso)} dos times`)).join('')}</div></section>` : '';
      }).join('');
      return;
    }
    let l;
    if (S.metaVer === 'alta') {
      const a = S.metaAntes && S.metaAntes.chave === `${S.meta.temporada}|${S.meta.faixa}` ? S.metaAntes : null;
      if (!a || a.lendo) { recado('Baixando a semana anterior…'); return; }
      if (a.erro) { recado(a.erro); return; }
      l = PM.emAlta(todas, am, a.linhas, a.amostra);
    } else l = PM.promessas(todas, am, new Set(PM.tierList(linhas, am).filter((m) => m.tier[0] === 'S').map((m) => m.id)));
    const v = l.filter(passa);
    if (!v.length) { recado(l.length ? nada : 'Nenhuma espécie nesta situação nesta semana.'); return; }
    alvo.innerHTML = `<div class="pv-mts solto">${v.map((m) => cartaMeta(m, tenho, S.metaVer === 'alta' ? `${m.novo ? 'mais de ' : ''}+${pct(m.sobe, 0)} de uso` : `${usoTxt(m.uso)} dos times`)).join('')}</div>`;
  }
  async function mostrarMeta() {
    desenharMeta();
    if (S.metaVer === 'alta' && S.meta) { const p = carregarMetaAntes(); desenharCartasMeta(); await p; if (S.metaVer === 'alta') desenharMeta(); }
  }
  function desenharMeta() {
    desenharMetaEstado();
    const tabela = S.metaVer === 'tabela';
    document.querySelectorAll('#pv-m-ver button').forEach((b) => { const on = b.dataset.ver === S.metaVer; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    $('#pv-meta-como').textContent = COMO[S.metaVer] || ''; $('#pv-meta-como').hidden = tabela;
    $('#pv-meta-tabela').hidden = !tabela; $('#pv-meta-tiers').hidden = tabela;
    const op = $('#pv-m-quem option[value="tenho"]'); op.disabled = !caixaToda(); op.textContent = caixaToda() ? 'Só os que tenho' : 'Só os que tenho (entre numa conta)';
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
    if (!tabela) { desenharCartasMeta(); return; }
    const linhas = META(), passa = passaMeta(tenhoDoMeta());
    const max = linhas.length ? Math.max(...linhas.map((m) => m.partidas)) : 1;
    const vis = linhas.map((m, i) => ({ m, i, alc: alcDaEspecie(m.id) })).filter((x) => passa(x.m))
      .sort((a, b) => dir * ((a.m[col] || 0) - (b.m[col] || 0)) || a.i - b.i);
    $('#pv-meta-linhas').innerHTML = vis.length ? vis.map(({ m, i, alc }) => {
      const wr = m.wr >= 0.52 ? 'pv-bom' : m.wr <= 0.48 ? 'pv-ruim' : '';
      return `<tr><td class="pos">${i + 1}</td>
        <td><div class="pv-quem"><img class="pv-spr" src="${sprite(m.id)}" alt="" loading="lazy" /><div><b>${esc(m.nome)}</b><div class="pv-tipos">${tiposHTML(m.tipos)}</div></div></div></td>
        <td>${alc ? alcHTML(alc) : '<span class="lv-muted" title="Entre numa conta para o app ler o alcance desta espécie">?</span>'}</td><td><span class="chip">${papelDe(m)}</span></td>
        <td class="n"><div class="pv-uso"><i style="--p:${((m.partidas / max) * 100).toFixed(1)}%"></i>${mi(m.partidas)}</div></td>
        <td class="n ${wr}">${pct(m.wr)}</td><td class="n">${fmt(m.dano)}</td><td class="n">${fmt(m.rec)}</td><td class="n">${fmt2(m.abates)}</td><td class="n">${pct(m.sob, 0)}</td>
        <td class="pv-acao"><button type="button" class="pv-tira" data-adv-add="${m.id}" title="Pôr no time adversário do tabuleiro (Montar time)" aria-label="Pôr ${esc(m.nome)} no time adversário"><i class="ic ic-plus" aria-hidden="true"></i></button></td></tr>`;
    }).join('') : `<tr class="vazio"><td colspan="11">${S.metaCarregando ? 'Baixando…' : linhas.length ? 'Nenhuma espécie com estes filtros no top 200.' : (S.metaErro || 'Sem dados.')}</td></tr>`;
  }

  // ---------- abrir, trocar de conta e de aba ----------
  async function trocarConta(c) {
    const fica = S.visita && c === S.conta;   // voltar à tela PvP não tira o time de outro jogador; trocar de conta tira
    if (S.gin && c !== S.conta) { S.adv = S.gin.adv; S.gin = null; }
    S.conta = c;
    if (!fica && !S.gin) carregarTime();
    S.lendo = c >= 0;
    desenharMontar();
    if (c < 0) return;
    await lerCaixa(c, false);
    S.lendo = false;
    // sai do time quem não está mais na caixa (vendido, sacrificado)
    const cx = caixa();
    if (cx && !S.visita) { const antes = S.ordem.length; S.ordem = S.ordem.filter((u) => cx.porUid.has(u)); if (S.ordem.length !== antes) { for (const u of Object.keys(S.casas)) if (!S.ordem.includes(Number(u))) delete S.casas[u]; salvarTime(); } }
    if (cx && S.ordem.some((u) => S.casas[u] == null)) { S.casas = montarCasas(S.ordem, alcU, S.casas, S.formacao || 'jogo'); salvarTime(); }
    desenharMontar();
  }
  let abrindo = null;
  window.pvpAbriu = () => (abrindo = abrindo || (async () => {
    try {
      if (!S.meta) { await carregarMeta(false); desenharMeta(); }
      await trocarConta(S.conta >= 0 && M.refConta(S.conta) && M.jogando(S.conta) ? S.conta : M.contaAtiva());
      lerCatalogo().then(() => { if (S.aba === 'meta') mostrarMeta(); else desenharMontar(); });
    } finally { abrindo = null; }
  })());

  function abrirAba(nome) {
    S.aba = nome;
    document.querySelectorAll('#pv-abas button').forEach((b) => { const on = b.dataset.aba === nome; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
    document.querySelectorAll('#view-pvp .pv-aba').forEach((s) => { s.hidden = s.dataset.aba !== nome; });
    if (nome === 'meta') { if (window.PvpSimular) window.PvpSimular.fecharLuta(); mostrarMeta(); } else if (nome === 'auto') { if (window.PvpSimular) window.PvpSimular.fecharLuta(); if (window.PvpAuto) window.PvpAuto.abrir(S.conta); } else if (window.PvpSimular) window.PvpSimular.mudou();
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
      if (!S.meta || S.metaErro) { await carregarMeta(false); if (S.aba === 'meta') mostrarMeta(); }
      await lerCaixa(S.conta, true); relerGin();
      S.lendo = false; desenharMontar();
      if (window.PvpSimular) window.PvpSimular.reler();
    });
    $('#pv-form').addEventListener('click', (e) => { const b = e.target.closest('button[data-f]'); if (!b) return; S.formacao = b.dataset.f; posicionar(); salvarTime(); desenharMontar(); });
    $('#pv-espelhar').addEventListener('click', () => { for (const u of S.ordem) if (S.casas[u] != null) S.casas[u] = espelho(S.casas[u]); S.formacao = ''; salvarTime(); desenharMontar(); });
    const selPas = $('#pv-f-passiva');
    if (PAS) selPas.insertAdjacentHTML('beforeend', Object.entries(PAS.P).map(([k, x]) => `<option value="${k}">${esc(x.nome)}</option>`).join(''));
    selPas.addEventListener('change', (e) => { S.passiva = e.target.value; desenharCaixa(); });
    $('#pv-f-funcao').addEventListener('change', (e) => { S.funcao = e.target.value; desenharCaixa(); });
    $('#pv-f-alc').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-a]'); if (!b) return;
      S.filtroAlc = Number(b.dataset.a);
      $('#pv-f-alc').querySelectorAll('button').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
      desenharCaixa();
    });
    const campoPoder = $('#pv-f-poder');
    campoPoder.addEventListener('input', () => { S.poderMin = Number(campoPoder.value.replace(/\D/g, '')) || 0; desenharCaixa(); });
    campoPoder.addEventListener('change', () => { campoPoder.value = S.poderMin ? fmt(S.poderMin) : ''; });
    $('#pv-busca').addEventListener('input', (e) => { S.busca = e.target.value; desenharCaixa(); });
    $('#pv-visita').querySelector('button').addEventListener('click', sairVisita);
    $('#pv-modo').addEventListener('click', (e) => { const b = e.target.closest('[data-modo]'); if (!b) return; if (b.dataset.modo === 'gin') entrarGin(); else sairGin(); });
    $('#pv-gin-tipo').addEventListener('change', (e) => abrirGin(e.target.value, false));
    $('#pv-gin-rival').addEventListener('change', (e) => { porRival(e.target.value); desenharMontar(); });
    $('#pv-gin-de-novo').addEventListener('click', relerGin);
    $('#pv-gin-fortes').addEventListener('click', () => { const c = caixa(); if (!S.gin || !c) return; const antes = fotoMeu(); porFortes(c); desenharMontar(); desfazer(S.ordem.length ? 'Os mais fortes do tipo no seu lado.' : 'Nenhum pokémon livre deste tipo na conta.', () => voltarMeu(antes)); });
    $('#pv-limpar').addEventListener('click', () => {
      if (S.visita) { sairVisita(); return; }
      if (!S.ordem.length) return;
      const antes = fotoMeu();
      S.ordem = []; S.casas = {}; S.escolhido = null; S.formacao = 'jogo'; salvarTime(null); desenharMontar();
      desfazer('Seu lado do tabuleiro foi limpo.', () => voltarMeu(antes));
    });
    $('#pv-salvo').addEventListener('change', (e) => abrirSalvo(e.target.value));
    $('#pv-guardar').addEventListener('click', pedirNome);
    $('#pv-copiar').addEventListener('click', () => { const t = salvoAtual(); copiarTime(S.visita ? S.visita.nome : t ? t.nome : '', S.ordem.map((u) => { const p = pk(u); return p && { id: p.id, nome: p.nome, nivel: p.nivel, nvPvp: p.nvPvp, shiny: p.shiny, casa: S.casas[u] }; }).filter(Boolean)); });
    $('#pv-adv-copiar').addEventListener('click', () => copiarTime(S.adv.nome, S.adv.pecas.map((p) => ({ id: p.id, nome: p.nome, nivel: p.nivel, nvPvp: p.nvPvp, shiny: p.shiny, casa: S.adv.casas[p.k] }))));
    $('#pv-jogador').addEventListener('click', () => abrirJogador());
    $('#pv-topo-adv').addEventListener('submit', (e) => { e.preventDefault(); const c = $('#pv-topo-q'), q = c.value.trim(); c.value = ''; abrirAba('montar'); abrirJogador(q); });
    $('#pv-esquecer').addEventListener('click', esquecerSalvo);
    $('#pv-do-jogo').addEventListener('click', () => {
      const c = caixa(); if (!c || !c.jogo) return;
      S.visita = null;
      S.ordem = c.jogo.time.filter((u) => c.porUid.has(u)).slice(0, TIME_MAX);
      const pedidas = {};
      for (const u of S.ordem) { const x = Number(c.jogo.casas && c.jogo.casas[u]); if (Number.isInteger(x)) pedidas[u] = x; }
      S.formacao = '';
      S.casas = montarCasas(S.ordem, alcU, pedidas, 'jogo');
      S.escolhido = null; salvarTime(null); desenharMontar();
    });

    // adversário
    const campoEspecie = (campo, fazer) => {
      const ir = (reclamar) => { const e = especieDoCampo(campo, reclamar); if (e) fazer(e); };
      // escolher na lista vem como "insertReplacementText"; digitado, só entra com Enter
      campo.addEventListener('input', (e) => { if (!e.inputType || e.inputType === 'insertReplacementText') ir(false); });
      campo.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ir(true); } });
    };
    const repetidoTxt = (e, r) => `${e.nome} já estava no time adversário: agora são ${r.repetido + 1}. Tire o repetido pelo × se foi sem querer.`;
    campoEspecie($('#pv-adv-busca'), (e) => { const r = porNoAdv(e); if (r) { desenharMontar(); $('#pv-adv-busca').focus(); if (r.repetido) avisar(repetidoTxt(e, r)); } });
    // montar um adversário com nível, IVs e Z-Move escolhidos: abre a janela dos pokémon de fora já com a espécie escrita na busca
    $('#pv-adv-status').addEventListener('click', () => { const v = $('#pv-adv-busca').value.trim(); $('#pv-adv-busca').value = ''; abrirFora(null, { adv: true, nome: v }); });
    $('#pv-adv-form').addEventListener('change', (e) => { if (e.target.value === 'vistas') { S.adv.formacao = ''; S.adv.casas = { ...S.adv.vistas.casas }; posicionarAdv(true); } else { S.adv.formacao = e.target.value; posicionarAdv(false); } salvarAdv(); desenharMontar(); });
    $('#pv-adv-limpar').addEventListener('click', () => {
      const antes = fotoAdv();
      trocarAdv('', []); desenharMontar();
      desfazer('O time adversário foi limpo.', () => voltarAdv(antes));
    });
    $('#pv-adv-pronto').addEventListener('change', async (e) => {
      const sel = e.target, v = sel.value; sel.value = '';
      if (!/^\d+$/.test(v)) { const t = window.PvpTela.prontos().find((x) => x.id === v); if (t) porTimeNoAdv(t.nome, t.pks.map((p) => ({ e: especie(p.id) }))); else avisar('O meta desta faixa não tem 5 pokémon para montar esse time.'); return; }
      const vazia = sel.options[0], rotulo = vazia.textContent;
      sel.disabled = true; vazia.textContent = 'Sorteando…';
      try {
        const t = await window.PvpMelhorar.sortear(Number(v));
        window.PvpTela.adversario(`${t.nick} (${fmt(t.posicao)}º)`, t.pks);
      } catch (x) { avisar(`Não deu para sortear um time agora (${x.message}).`); }
      finally { sel.disabled = false; vazia.textContent = rotulo; }
    });
    $('#pv-adv-forca').addEventListener('click', (e) => {
      const b = e.target.closest('[data-forca]'); if (!b) return;
      S.adv.balanco = b.dataset.forca === 'nivelado' ? 'nivelado' : 'jogo'; salvarAdv(); desenharAdv(); window.PvpSimular.mudou();
    });

    // os cards: clicar num dos seus abre a caixa para trocar; no adversário, mostra o alcance
    $('#pv-meus').addEventListener('click', (e) => {
      if (e.target.closest('[data-vaga]')) { S.escolhido = null; desenharMontar(); abrirCaixa(true, true); return; }
      const b = e.target.closest('.pv-cd-abre'); if (!b) return;
      if (S.visita) { const u = b.dataset.uid; escolher(Number(u)); const de = $(`#pv-meus [data-uid="${u}"]`); if (de) de.focus(); return; }
      const u = Number(b.dataset.uid), aberta = !$('#pv-caixa-gav').hidden && S.escolhido === u;
      S.escolhido = aberta ? null : u; S.escolhidoAdv = null; desenharMontar(); abrirCaixa(!aberta, true);
    });
    $('#pv-deles').addEventListener('click', (e) => { const b = e.target.closest('.pv-cd-abre'); if (b) { const k = b.dataset.adv; escolherAdv(k); const de = $(`#pv-deles [data-adv="${k}"]`); if (de) de.focus(); } });
    $('#pv-caixa-fecha').addEventListener('click', () => abrirCaixa(false, true));
    $('#pv-caixa-gav').addEventListener('keydown', (e) => { if (e.key === 'Escape' && !(e.target.matches('input') && e.target.value)) { e.stopPropagation(); abrirCaixa(false, true); } });
    $('#pv-lado-fecha').addEventListener('click', () => { aplicarGaveta(false); $('#pv-lado-tog').focus(); });
    // escolher na caixa: entra no lugar de quem está escolhido no time, ou numa vaga; com o time cheio e ninguém escolhido, espera a casa
    const daCaixa = (u) => {
      const sai = S.escolhido;
      if (sai != null && sai !== u && S.ordem.includes(sai) && S.casas[sai] != null) {
        const antes = fotoMeu(), a = pk(sai), b = pk(u);
        porNaCasa(u, S.casas[sai]);
        desfazer(`${b.nome} entrou no lugar de ${a.nome}.`, () => voltarMeu(antes)); abrirCaixa(false, true);
      } else if (S.ordem.length < TIME_MAX) { porNoTime(u); S.escolhido = null; desenharMontar(); if (S.ordem.length >= TIME_MAX) abrirCaixa(false, true); } else escolher(u);
    };
    const lista = $('#pv-lista');
    const escolher = (u) => { S.escolhido = S.escolhido === u ? null : u; S.escolhidoAdv = null; desenharMontar(); };
    const escolherAdv = (k) => { S.escolhidoAdv = S.escolhidoAdv === k ? null : k; S.escolhido = null; desenharMontar(); };
    lista.addEventListener('click', (e) => { const r = e.target.closest('.pv-pk'); if (r && !r.classList.contains('no-time') && !e.target.closest('button')) daCaixa(Number(r.dataset.uid)); });
    $('#pv-fora-abre').addEventListener('click', () => abrirFora(null));
    lista.addEventListener('click', (e) => { const b = e.target.closest('[data-fora-edita]'); if (b) { e.stopPropagation(); abrirFora(Number(b.dataset.foraEdita)); } }, true);
    lista.addEventListener('toggle', (e) => { if (e.target.matches && e.target.matches('.pv-fora-grupo')) { foraAberto = e.target.open; gravar(FORA_ABERTO_KEY, foraAberto); } }, true);
    lista.addEventListener('keydown', (e) => {
      const r = e.target.closest('.pv-pk'); if (!r || r.classList.contains('no-time') || e.target.closest('button')) return;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); daCaixa(Number(r.dataset.uid)); }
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
    aplicarRecolher(); aplicarLegenda(); aplicarGaveta(false);
    // a gaveta da análise (janela estreita): o botão abre e fecha; Esc dentro dela fecha e volta ao botão
    $('#pv-lado-tog').addEventListener('click', () => aplicarGaveta(!gavetaAberta(), true));
    // clicar fora da gaveta (no tabuleiro, na caixa) fecha; o aviso de rodapé e as janelas por cima não contam
    document.addEventListener('pointerdown', (e) => {
      if (!gavetaAberta() || !modoGaveta()) return;
      if (e.target.closest('#pv-lado, #pv-lado-tog, .pim-desfazer, dialog')) return;
      aplicarGaveta(false);
    });
    $('#pv-lado').addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !modoGaveta() || !$('#pv-montar').classList.contains('lado-aberto')) return;
      e.stopPropagation(); aplicarGaveta(false); $('#pv-lado-tog').focus();
    });
    tela.addEventListener('click', (e) => {
      const ab = e.target.closest('[data-abre]'); if (ab) { alternarLinha(ab); return; }
      const sc = e.target.closest('.pv-sec-cab'); if (sc) { alternarSecao(sc.closest('.pv-sec').dataset.sec); return; }
      if (e.target.closest('#pv-recolher-tudo')) { alternarTudo(); return; }
      if (e.target.closest('#pv-leg-tog')) { gravar(LEG_KEY, ler(LEG_KEY, false) !== true); aplicarLegenda(); return; }
      const t = e.target.closest('[data-tira]'); if (t) { tirar(Number(t.dataset.tira)); return; }
      const ae = e.target.closest('[data-adv-edita]'); if (ae) { abrirFora(foraDe(Number(ae.dataset.advEdita)) ? Number(ae.dataset.advEdita) : null, { adv: true }); return; }
      const at = e.target.closest('[data-adv-tira]');
      if (at) { tirarAdv(at.dataset.advTira); return; }
      const aa = e.target.closest('[data-adv-add]');
      if (aa) {
        const es = especie(aa.dataset.advAdd);
        const r = es && porNoAdv(es);
        if (r) {
          desenharMontar();
          desfazer(r.repetido ? repetidoTxt(es, r) : `${es.nome} entrou no time adversário (${S.adv.pecas.length} de 5).`, () => {
            S.adv.pecas = S.adv.pecas.filter((p) => p.k !== r.k); delete S.adv.casas[r.k];
            if (S.escolhidoAdv === r.k) S.escolhidoAdv = null;
            salvarAdv(); desenharMontar();
          });
        }
        return;
      }
      if (e.target.closest('[data-colar]')) { abrirColar(); return; }
      const tr = e.target.closest('[data-trocar]');
      if (tr) { const [novo, velho] = tr.dataset.trocar.split('|').map(Number); const casa = S.casas[velho]; if (casa != null) porNaCasa(novo, casa); return; }
      const p = e.target.closest('[data-por]'); if (p) { porNoTime(Number(p.dataset.por)); return; }
      const h = e.target.closest('[data-hunt]'); if (h) verHunts(h.dataset.hunt);
    });

    // Meta da semana
    $('#pv-faixa').addEventListener('click', async (e) => {
      const b = e.target.closest('button[data-f]'); if (!b || b.dataset.f === S.faixa) return;
      S.faixa = b.dataset.f; desenharMeta();
      await carregarMeta(false); mostrarMeta(); if (caixa()) desenharMontar();
    });
    $('#pv-temporada').addEventListener('change', async (e) => { S.temporada = e.target.value; await carregarMeta(false); mostrarMeta(); if (caixa()) desenharMontar(); });
    $('#pv-m-tipo').insertAdjacentHTML('beforeend', Object.keys(NOME_TIPO).map((t) => `<option value="${t}">${NOME_TIPO[t]}</option>`).join(''));
    $('#pv-m-ver').addEventListener('click', (e) => { const b = e.target.closest('button[data-ver]'); if (b) { S.metaVer = b.dataset.ver; mostrarMeta(); } });
    $('#pv-m-tipo').addEventListener('change', (e) => { S.metaTipo = e.target.value; desenharMeta(); });
    $('#pv-m-quem').addEventListener('change', (e) => { S.metaQuem = e.target.value; desenharMeta(); });
    $('#pv-m-busca').addEventListener('input', (e) => { S.metaBusca = e.target.value; desenharMeta(); });
    $('#pv-meta-tiers').addEventListener('click', (e) => { const b = e.target.closest('[data-dex]'); if (b && M.verNaPokedex) M.verNaPokedex(Number(b.dataset.dex)); });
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
  // para a simulação (pvp-simular.js): o que está no tabuleiro agora, dos dois lados
  window.PvpTela = {
    luta: () => ({
      conta: S.conta,
      meus: S.ordem.filter((u) => pk(u) && S.casas[u] != null).map((u) => { const p = pk(u); return { uid: u, id: p.id, nome: p.nome, shiny: p.shiny, nivel: p.nivel, casa: S.casas[u], ...(p.visita ? { visita: true, nvPvp: p.nvPvp, hp: p.hp || 0, z: p.z || null } : {}) }; }),
      visita: S.visita ? S.visita.nome : '',
      gin: S.gin ? S.gin.tipo : '',
      vistas: nasVistas(),   // o adversário está nas casas que uma luta mostrou
      adv: S.adv.pecas.filter((p) => S.adv.casas[p.k] != null).map((p) => ({ id: p.id, nome: p.nome, shiny: p.shiny, nivel: p.nivel, nvPvp: p.nvPvp, hp: p.hp || 0, z: p.z || null, casa: S.adv.casas[p.k], ...(p.fora && foraDe(p.fora) ? { fora: p.fora } : {}), ...(p.ficha ? { ficha: p.ficha } : {}) })),
      nomeAdv: S.adv.nome,
      balanco: S.adv.balanco || 'jogo',
    }),
    salvarNoGinasio,
    fora: () => FORA,
    nomeGolpe,
    // das Últimas lutas: o time do oponente, com a vida e o Z-Move daquela luta
    adversario: (nome, l) => porTimeNoAdv(nome, l.map((p) => ({ ...p, e: especie(p.id), nvPvp: !!p.nivel }))),
    // os times montados com o meta da faixa escolhida
    prontos: () => (META().length ? window.PvpMeta.prontos(META(), S.meta.amostra, { conhece: (id) => !!especie(id), temPassiva: (n) => !!passiva(n) }) : []),
    // para o Melhorar meu time (pvp-melhorar.js)
    porCasas: (casas) => {
      const antes = fotoMeu();
      for (const u of S.ordem) if (Number.isInteger(casas[u])) S.casas[u] = casas[u];
      S.formacao = ''; S.escolhido = null; salvarTime(); desenharMontar();
      desfazer('Posição sugerida no tabuleiro.', () => voltarMeu(antes));
    },
    porCasasAdv: (casas) => {
      const antes = fotoAdv();
      S.adv.pecas.filter((p) => S.adv.casas[p.k] != null).forEach((p, i) => { S.adv.casas[p.k] = casas[i]; });
      S.adv.formacao = ''; S.escolhidoAdv = null; salvarAdv(); desenharMontar();
      desfazer('Adversário nas melhores casas dele.', () => voltarAdv(antes));
    },
    trocar: (sai, entra, casa) => {
      const a = pk(sai), b = pk(entra);
      if (!a || !b || !S.ordem.includes(sai) || S.ordem.includes(entra)) return;
      const antes = fotoMeu();
      S.ordem[S.ordem.indexOf(sai)] = entra; delete S.casas[sai]; S.casas[entra] = casa;
      S.formacao = ''; S.escolhido = entra; salvarTime(); desenharMontar();
      desfazer(`${b.nome} entrou no lugar de ${a.nome}.`, () => voltarMeu(antes));
    },
    // os mais fortes da caixa, um por espécie, fora as que já estão no time (e fora os pokémon de fora, que não são seus)
    paraTrocar: (n) => {
      const c = caixa(); if (!c || S.visita) return [];
      const vistas = new Set(S.ordem.map((u) => (pk(u) || {}).id));
      return c.lista.filter((p) => p.uid > 0 && !vistas.has(p.id) && vistas.add(p.id)).slice(0, n).map((p) => ({ uid: p.uid, id: p.id, nome: p.nome, poder: p.poder }));
    },
    // das Últimas lutas: o seu time de lá, com os pokémon desta caixa; mesmoTime compara pela espécie base (Mega conta como a mesma)
    meuTime: (pks) => porNoMeuLado(pks.map((p) => ({ ...p, e: especie(p.id), nvPvp: true })), ''),
    mesmoTime: (a, b) => a.map((p) => base(p.nome)).sort().join() === b.map((p) => base(p.nome)).sort().join(),
    // do meta da semana, quem falta na caixa e aparece em hunt
    paraCacar: (n) => {
      const c = caixa(); if (!c) return [];
      const tenho = new Set(c.lista.map((p) => p.id));
      return META().filter((m) => !tenho.has(m.id) && doTipoAqui(m)).map((m) => ({ id: m.id, nome: m.nome, o: ondeTexto(m.id, c.nivel) })).filter((x) => x.o.busca).slice(0, n).map(({ id, nome, o }) => ({ id, nome, onde: o.texto, busca: o.busca }));
    },
    verHunts,
    sprite, COR, NOME_TIPO, CASAS, DELE,
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
