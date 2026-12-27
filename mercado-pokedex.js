// Guia > Pokédex: a ficha de cada espécie do jogo (stats-base, golpes, fraquezas, passiva do PvP, evoluções, captura e onde achar). Só consulta,
// sem conta e sem rede. Os dados são os do próprio jogo (data/pokedex.js, carregado na primeira vez que a aba abre); nível e região das hunts
// acompanham a lista que o jogo manda à conta (mercado-abas.js); captura e tabela de tipos vêm de wiki-regras.js.
(() => {
  'use strict';
  const M = window.Mercado, W = window.PokeWiki;
  if (!M || !W) return;
  const { el, limpar, fmt } = M;
  const $ = (s) => document.querySelector(s);
  const TIPO_PT = {
    normal: 'Normal', fire: 'Fogo', water: 'Água', electric: 'Elétrico', grass: 'Planta', ice: 'Gelo', fighting: 'Lutador', poison: 'Veneno', ground: 'Terra',
    flying: 'Voador', psychic: 'Psíquico', bug: 'Inseto', rock: 'Pedra', ghost: 'Fantasma', dragon: 'Dragão', dark: 'Sombrio', steel: 'Aço', fairy: 'Fada',
  };
  // as mesmas cores das etiquetas do PvP (texto branco com contraste de 4,5:1)
  const COR = { normal: '#75755d', fire: '#c35223', water: '#3376c1', electric: '#90710b', grass: '#3c833c', ice: '#367e85', fighting: '#b03a30', poison: '#8e3f9e', ground: '#8f702c', flying: '#6270b7', psychic: '#c84375', bug: '#6e7c0f', rock: '#847426', ghost: '#65508f', dragon: '#5a3fe0', dark: '#5a4a40', steel: '#657689', fairy: '#ad5789' };
  const STATS = ['HP', 'ATK', 'DEF', 'SP.ATK', 'SP.DEF', 'VEL'];
  const CHAVE = 'pim-pokedex-v1';
  const PASSO = 120;
  const semAcento = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const palavras = (s) => ` ${semAcento(s).replace(/['’.]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()} `;
  const num2 = (x) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: 2 });

  /* pokedex:conta */
  // ---------- contas (testadas em ferramentas/testes/pokedex.test.mjs) ----------
  // dos dados do jogo para objetos ligados entre si: de quem cada um evolui, a espécie nacional de cada forma e as Megas
  function montar(D) {
    const PAS = window.PVP_PASSIVAS;
    const especies = D.especies.map(([id, nome, tipos, s, g, raro, alcance, p, evolui, venda, mega]) => ({
      id, nome, tipos, s, bst: s.reduce((a, b) => a + b, 0), raro, alcance, evolui, venda, mega: mega ? { de: mega[0], pedra: mega[1] } : null,
      golpes: g.map((i) => { const [n, tipo, esp, poder, recarga] = D.golpes[i]; return { nome: n, tipo, especial: !!esp, poder, recarga: recarga / 1000 }; }),
      passiva: (p && PAS && PAS.P[PAS.DO_JOGO[p]]) || null, vemDe: [],
    }));
    const porId = new Map(especies.map((e) => [e.id, e]));
    for (const e of especies) for (const [para] of e.evolui) { const d = porId.get(para); if (d) d.vemDe.push(e.id); }
    // a forma pertence à espécie nacional que aparece no nome dela ("Galarian Darmanitan Zen" → Darmanitan); a Mega diz de quem é
    const nacionais = especies.filter((e) => e.id <= 1025).map((e) => [palavras(e.nome), e.id]).sort((a, b) => b[0].length - a[0].length);
    for (const e of especies) {
      if (e.id <= 1025) e.base = e.id;
      else if (e.mega && porId.has(e.mega.de)) e.base = e.mega.de;
      else { const n = palavras(e.nome); const m = nacionais.find(([x]) => n.includes(x)); e.base = m ? m[1] : e.id; }
      e.busca = palavras([e.nome, ...e.tipos.map((t) => TIPO_PT[t]), e.passiva ? e.passiva.nome : ''].join(' '));
      e.buscaGolpes = e.golpes.map((g) => palavras(g.nome)).join('');
    }
    return { em: D.em, especies, porId };
  }
  const REGIOES = [['Kanto', 151], ['Johto', 251], ['Hoenn', 386], ['Sinnoh', 493], ['Unova', 649], ['Kalos', 721], ['Alola', 809], ['Galar', 905], ['Paldea', 1025]];
  const regiaoDex = (n) => (REGIOES.find(([, ate]) => n <= ate) || [''])[0];
  // quanto cada tipo de golpe tira desta espécie, do pior para o melhor, já com a ampliação do jogo
  function defesas(tipos) {
    const grupos = new Map();
    for (const t of W.TIPOS) { const e = W.efetividade(t, tipos); if (e === 1) continue; if (!grupos.has(e)) grupos.set(e, []); grupos.get(e).push(t); }
    return [...grupos].sort((a, b) => b[0] - a[0]).map(([e, lista]) => ({ e, real: W.amplificar(e), tipos: lista }));
  }
  // os tipos em que um golpe do próprio tipo da espécie entra com vantagem
  const forteContra = (tipos) => W.TIPOS.filter((alvo) => tipos.some((t) => W.efetividade(t, [alvo]) > 1));
  // a linha de evolução inteira, em degraus: [[{ id, nivel }], …]. Quem tem mais de uma origem (Obstagoon) sobe pela primeira
  function linhaEvolutiva(dex, e) {
    let raiz = e;
    for (let i = 0; i < 6 && raiz.vemDe.length; i++) raiz = dex.porId.get(raiz.vemDe[0]);
    const degraus = [[{ id: raiz.id, nivel: 0 }]], vistos = new Set([raiz.id]);
    for (let i = 0; i < 6; i++) {
      const prox = [];
      for (const { id } of degraus.at(-1)) for (const [para, nivel] of dex.porId.get(id).evolui) if (!vistos.has(para) && dex.porId.has(para)) { vistos.add(para); prox.push({ id: para, nivel }); }
      if (!prox.length) break;
      degraus.push(prox);
    }
    return degraus;
  }
  // o nível máximo com que o capturado nasce (a escada da calculadora): cadeia de 3 → 20 · 40 · 100; de 2 → 40 · 100; sem evolução → 100
  const EVO = new Map((window.POKE_EVO || []).map((r) => [r[0], r[1]]));
  const FILHOS = new Map();
  for (const [id, de] of window.POKE_EVO || []) if (de && EVO.has(de)) FILHOS.set(de, (FILHOS.get(de) || []).concat(id));
  function tetoCaptura(id) {
    if (!EVO.has(id) || W.ehOutland(id)) return 100;
    let raiz = id, pos = 1;
    while (EVO.get(raiz) && EVO.has(EVO.get(raiz)) && pos < 5) { raiz = EVO.get(raiz); pos++; }
    const fundo = (i) => 1 + Math.max(0, ...(FILHOS.get(i) || []).map(fundo));
    const a = { 1: [100], 2: [40, 100], 3: [20, 40, 100] }[Math.min(3, fundo(raiz))];
    return a[Math.min(a.length, pos) - 1];
  }
  // o que o NPC paga: valor-base × (1 + nível ÷ 50, até o Nv 100) × qualidade; shiny vale 10 vezes
  const precoNpc = (venda, nivel, qualidade = 1, shiny = false) => Math.max(1, Math.floor(venda * (1 + Math.min(nivel, 100) / 50) * qualidade * (shiny ? 10 : 1)));

  const OPCOES = {
    '': () => true, passiva: (e) => !!e.passiva, final: (e) => !e.mega && !e.evolui.length, comum: (e) => !e.mega && !e.evolui.length && !e.raro, mega: (e) => !!e.mega, lendario: (e) => e.raro > 0 && !e.mega,
    forma: (e) => e.id > 1025 && !e.mega && !W.ehOutland(e.id), outland: (e) => W.ehOutland(e.id),
  };
  const ORDENS = {
    numero: (a, b) => a.base - b.base || a.id - b.id, nome: (a, b) => a.nome.localeCompare(b.nome), bst: (a, b) => b.bst - a.bst,
    hp: (a, b) => b.s[0] - a.s[0], atk: (a, b) => b.s[1] - a.s[1], def: (a, b) => b.s[2] - a.s[2], spatk: (a, b) => b.s[3] - a.s[3], spdef: (a, b) => b.s[4] - a.s[4], vel: (a, b) => b.s[5] - a.s[5],
    hunt: (a, b) => (a.hunt ? a.hunt.lvl : Infinity) - (b.hunt ? b.hunt.lvl : Infinity) || a.id - b.id,
  };
  // média equilibrada (geométrica) dos stats escolhidos: um stat muito baixo derruba a nota, então a DEF 10 da Blissey pesa mais que o HP 255
  const mediaStats = (e, quais) => (quais.length ? Math.pow(quais.reduce((m, i) => m * Math.max(1, e.s[i]), 1), 1 / quais.length) : 0);
  // de onde dá para tirar a espécie: a hunt dela e as de quem evolui para ela. A primeira que serve ao mapa e ao nível de treinador pedidos
  function fontesDe(porId, e, precisa) {
    const saida = [], vistos = new Set(), pilha = [e];
    while (pilha.length) {
      const x = pilha.shift();
      if (vistos.has(x.id)) continue;
      vistos.add(x.id);
      if (x.hunt) saida.push({ reg: x.hunt.reg, nivel: precisa(x.hunt), de: x === e ? '' : x.nome });
      for (const id of x.vemDe) if (porId.has(id)) pilha.push(porId.get(id));
    }
    return saida;
  }
  const fonteQueServe = (e, f) => (e.fontes || []).find((x) => (!f.regiao || x.reg === f.regiao) && (!(f.nivel > 0) || x.nivel <= f.nivel));
  // o termo da busca do mercado: ele não aceita ponto nem apóstrofo, então vai o maior pedaço sem eles ("Mr. Mime" → "Mime")
  const termoDeBusca = (nome) => nome.split(/[^\p{L}\p{N} -]+/u).map((p) => p.trim()).sort((a, b) => b.length - a.length)[0].slice(0, 30);
  // tipagem: todos os tipos marcados (ou qualquer um deles) e resistência, ou imunidade, a cada um dos marcados em "Resiste a"
  const temTipagem = (e, { tipos = [], qualquer = false, resiste = [] }) => (!tipos.length || (qualquer ? tipos.some((t) => e.tipos.includes(t)) : tipos.every((t) => e.tipos.includes(t))))
    && resiste.every((t) => W.efetividade(t, e.tipos) < 1);
  // busca por número exato, por nome, tipo e passiva; só quando nada disso casa, pelos golpes
  function filtrar(especies, f) {
    const q = palavras(f.busca).trim();
    const n = /^#?\d+$/.test(String(f.busca).trim()) ? Number(String(f.busca).trim().replace('#', '')) : 0;
    const quais = f.stats || [], min = f.min || [];
    let l = especies.filter((e) => temTipagem(e, f)
      && e.s.every((v, i) => !(min[i] > 0) || v >= min[i]) && ((!f.regiao && !(f.nivel > 0)) || !!fonteQueServe(e, f)) && (OPCOES[f.opcao] || OPCOES[''])(e));
    let porGolpe = false;
    if (n) l = l.filter((e) => e.id === n || e.base === n);
    else if (q) {
      const nomes = l.filter((e) => q.split(' ').every((p) => e.busca.includes(p)));
      if (nomes.length) l = nomes;
      else { l = l.filter((e) => e.buscaGolpes.includes(q)); porGolpe = l.length > 0; }
    }
    const ord = f.ordem === 'escolhidos' && quais.length ? (a, b) => mediaStats(b, quais) - mediaStats(a, quais) || b.bst - a.bst || a.id - b.id : ORDENS[f.ordem] || ORDENS.numero;
    const comeca = (e) => (q && !n && !porGolpe && !palavras(e.nome).startsWith(` ${q}`) ? 1 : 0);
    return { lista: l.sort((a, b) => comeca(a) - comeca(b) || ord(a, b)), porGolpe };
  }
  /* pokedex:fim */

  // ---------- estado ----------
  let dex = null, carregando = null, erro = '';
  let escolhido = 0, shiny = false, visiveis = PASSO, achados = [];
  const filtro = { busca: '', tipos: [], qualquer: false, resiste: [], regiao: '', opcao: '', ordem: 'numero', stats: [], min: [0, 0, 0, 0, 0, 0], conta: '', nivel: 0 };
  // nível de treinador de cada conta: o último que o jogo mandou, guardado para valer também com a conta fechada
  const CHAVE_NIVEIS = 'pim-pokedex-niveis-v1';
  let niveis = [0, 0, 0, 0];
  try { const n = JSON.parse(localStorage.getItem(CHAVE_NIVEIS)); if (Array.isArray(n)) niveis = niveis.map((_, i) => Number(n[i]) || 0); } catch (_) { /* espera o jogo mandar */ }
  try { escolhido = Number(JSON.parse(localStorage.getItem(CHAVE) || '{}').id) || 0; } catch (_) { /* começa do primeiro */ }

  const carregar = () => (carregando = carregando || new Promise((ok, falha) => {
    const s = document.createElement('script');
    s.src = 'data/pokedex.js'; s.onload = ok; s.onerror = () => falha(new Error('sem os dados'));
    document.head.appendChild(s);
  }).then(() => { dex = montar(window.PIM_DEX); window.PIM_DEX = null; }).catch((e) => { carregando = null; throw e; }));

  // nível e região de agora de cada hunt; quem não tem hunt fica com a região do número da espécie
  function ligarHunts() {
    const hunts = new Map();
    for (const h of M.huntsDoGuia ? M.huntsDoGuia() : []) if (h.pid && (!hunts.has(h.pid) || h.lvl < hunts.get(h.pid).lvl)) hunts.set(h.pid, h);
    const chefes = new Map((M.chefesDoGuia ? M.chefesDoGuia() : []).map((b) => [b.pid, b]));
    for (const e of dex.especies) {
      e.hunt = hunts.get(e.id) || null; e.chefe = chefes.get(e.id) || null;
      e.regiao = e.hunt ? e.hunt.reg : W.ehOutland(e.id) ? 'Outland' : regiaoDex(e.base);
    }
    for (const e of dex.especies) e.fontes = fontesDe(dex.porId, e, M.nivelParaCacar || ((h) => h.lvl));
  }
  // as contas com nível conhecido e, com uma escolhida, quais mapas ela já abre
  function pintarMapas() {
    const cc = $('#mc-dex-conta'), rr = $('#mc-dex-regiao');
    filtro.nivel = filtro.conta === '' ? 0 : niveis[filtro.conta];
    limpar(cc);
    cc.appendChild(Object.assign(el('option', '', 'Qualquer hunt'), { value: '' }));
    niveis.forEach((n, i) => { if (n) cc.appendChild(Object.assign(el('option', '', `${M.nomeConta(i)} (Nv ${fmt(n)})`), { value: String(i) })); });
    if (cc.options.length === 1) cc.appendChild(Object.assign(el('option', '', 'Entre numa conta para ler o nível'), { value: 'x', disabled: true }));
    cc.value = filtro.conta;
    const mapas = new Map();
    for (const e of dex.especies) if (e.hunt) {
      const m = mapas.get(e.hunt.reg) || { livres: 0, menor: Infinity }; mapas.set(e.hunt.reg, m);
      const n = e.fontes[0].nivel; m.menor = Math.min(m.menor, n); if (n <= filtro.nivel) m.livres++;
    }
    for (const o of rr.options) {
      if (!o.value) { o.textContent = filtro.nivel ? 'Todos os que já abre' : 'Todos'; continue; }
      const m = mapas.get(o.value);
      const fechado = !!filtro.nivel && !(m && m.livres);
      o.textContent = !filtro.nivel || !m ? o.value : fechado ? `${o.value} (abre no Nv ${fmt(m.menor)})` : `${o.value} (${fmt(m.livres)} liberadas)`;
      o.disabled = fechado;
      if (fechado && filtro.regiao === o.value) filtro.regiao = '';
    }
    rr.value = filtro.regiao;
  }

  // ---------- desenho ----------
  const numero = (e) => `#${String(e.base <= 1025 ? e.base : e.id).padStart(3, '0')}`;
  const tipo = (t) => { const s = el('span', 'pv-tp', TIPO_PT[t] || t); s.style.background = COR[t] || ''; return s; };
  function arte(e, classe, comShiny) {
    const img = el('img', classe); img.alt = ''; img.loading = 'lazy'; img.decoding = 'async'; img.src = window.pimSprite(e.id, comShiny);
    img.addEventListener('error', () => { img.style.visibility = 'hidden'; });
    return img;
  }
  const valorDaOrdem = (e) => {
    if (filtro.ordem === 'escolhidos' && filtro.stats.length) return filtro.stats.map((i) => `${STATS[i]} ${e.s[i]}`).join(' · ');
    const i = ['hp', 'atk', 'def', 'spatk', 'spdef', 'vel'].indexOf(filtro.ordem);
    if (i >= 0) return `${STATS[i]} ${e.s[i]}`;
    if (filtro.ordem === 'bst') return `BST ${e.bst}`;
    if (filtro.ordem === 'hunt') return e.hunt ? `Nv ${fmt(e.hunt.lvl)}` : 'sem hunt';
    return numero(e);
  };

  function desenharLista() {
    const alvo = $('#mc-dex-lista');
    const r = filtrar(dex.especies, filtro);
    achados = r.lista;
    $('#mc-dex-estado').textContent = achados.length
      ? `${fmt(achados.length)} de ${fmt(dex.especies.length)} espécies${r.porGolpe ? ` que têm o golpe "${filtro.busca.trim()}"` : ''}${filtro.ordem === 'escolhidos' && filtro.stats.length > 1 ? `, das mais equilibradas em ${filtro.stats.map((i) => STATS[i]).join(' + ')} para as menos` : ''}` : '';
    limpar(alvo);
    if (!achados.length) { alvo.appendChild(el('div', 'mc-vazio lv-muted', 'Nenhuma espécie com esses filtros.')); $('#mc-dex-mais').hidden = true; return; }
    for (const e of achados.slice(0, visiveis)) {
      const b = el('button', `mc-dex-item${e.id === escolhido ? ' on' : ''}`); b.type = 'button'; b.dataset.id = e.id;
      b.setAttribute('aria-pressed', String(e.id === escolhido));
      const pontos = el('span', 'mc-dex-pontos');
      for (const t of e.tipos) { const p = el('i'); p.style.background = COR[t]; p.title = TIPO_PT[t]; pontos.appendChild(p); }
      b.append(arte(e, 'mc-dex-mini'), el('b', '', e.nome), el('small', 'lv-muted', valorDaOrdem(e)));
      const onde = filtro.regiao || filtro.nivel ? fonteQueServe(e, filtro) : null;
      if (onde) b.append(el('small', 'mc-dex-mapa', `${onde.reg} Nv ${fmt(onde.nivel)}${onde.de ? `, evoluindo ${onde.de}` : ''}`));
      b.append(pontos);
      alvo.appendChild(b);
    }
    const mais = $('#mc-dex-mais');
    mais.hidden = achados.length <= visiveis;
    mais.textContent = `Mostrar mais ${fmt(Math.min(PASSO, achados.length - visiveis))}`;
  }

  const bloco = (titulo, ...filhos) => { const d = el('section', 'mc-dex-bloco'); d.append(el('h3', '', titulo), ...filhos.filter(Boolean)); return d; };
  const dado = (rotulo, valor, dica) => { const d = el('div', 'mc-dex-dado'); d.append(el('span', '', rotulo), el('b', '', valor)); if (dica) d.title = dica; return d; };
  // um pokémon clicável dentro da ficha (evolução, Mega, forma)
  function elo(e, embaixo) {
    const b = el('button', `mc-dex-elo${e.id === escolhido ? ' on' : ''}`); b.type = 'button';
    if (e.id === escolhido) b.setAttribute('aria-current', 'true');
    b.append(arte(e, 'mc-dex-mini', shiny), el('b', '', e.nome)); if (embaixo) b.append(el('small', 'lv-muted', embaixo));
    b.addEventListener('click', () => escolher(e.id));
    return b;
  }

  function ondeAchar(e) {
    const ul = el('ul', 'mc-dex-onde');
    const li = (t) => ul.appendChild(el('li', '', t));
    if (e.mega) li(`Mega Evolução de ${dex.porId.get(e.base).nome}${e.mega.pedra ? `, com a ${e.mega.pedra}` : ''}.`);
    if (e.hunt) li(`Hunt de ${e.hunt.reg}, nível ${fmt(e.hunt.lvl)}: ${fmt(W.xpPorAbate(e.hunt.lvl))} XP e ${fmt(W.ouroPorAbate(e.hunt.lvl).total)} Coins por abate, sem bônus.${M.nivelParaCacar ? ` Pede treinador Nv ${fmt(M.nivelParaCacar(e.hunt))}.` : ''}`);
    if (e.chefe) li(`Chefe de ${e.chefe.regiao ? e.chefe.regiao[0].toUpperCase() + e.chefe.regiao.slice(1) : 'região'}, nível ${fmt(e.chefe.lvl)}: dá drops, não captura.`);
    if (e.raro && !e.mega && !e.vemDe.length) li('Captura só na Arena Mística, com o Mystic Ticket: uma bola por luta.');
    for (const id of e.vemDe) { const o = dex.porId.get(id); const n = (o.evolui.find(([p]) => p === e.id) || [])[1]; li(`Evolui de ${o.nome}${n ? ` a partir do nível ${fmt(n)}` : ''}.`); }
    if (!ul.children.length) li('Sem hunt na lista do jogo.');
    return ul;
  }

  // ---------- anúncios da espécie no Mercado da Comunidade (só consulta, quando você clica) ----------
  const ESPERA = 12000, POR_MOEDA = 8;
  const venda = { id: 0, conta: -1, estado: '', ofertas: new Map(), respostas: 0, erro: '', timer: null };
  const idsAVenda = (e) => (e.mega ? [e.id, e.base] : [e.id]);
  function buscarAnuncios(e, nome) {
    clearTimeout(venda.timer);
    Object.assign(venda, { id: e.id, conta: -1, estado: 'semconta', ofertas: new Map(), respostas: 0, erro: '' });
    if (M.algumaJogando()) {
      Object.assign(venda, { conta: M.contaAtiva(), estado: 'buscando' });
      for (const moeda of ['orb', 'gold']) M.pedir(venda.conta, { tipo: 'pokemon', ordem: 'menor_preco', moeda, busca: termoDeBusca(nome) });
      venda.timer = setTimeout(() => { venda.estado = 'pronto'; desenharAnuncios(); }, ESPERA);
    }
    desenharAnuncios();
  }
  async function chegaramOfertas(conta, d) {
    if (venda.estado !== 'buscando' || conta !== venda.conta || d.aba === 'item' || !dex) return;
    const id = venda.id, ids = idsAVenda(dex.porId.get(id));
    venda.respostas++;
    const minhas = d.ofertas.filter((o) => ids.includes(o.especie) && o.preco > 0);
    if (!minhas.length) return;
    const P = window.MercadoPrecos;
    if (P) { try { await P.preparar(minhas); } catch (_) { /* compara só com a mesma espécie */ } }
    if (venda.id !== id) return;
    for (const o of minhas) { let v = null; if (P) { try { v = P.avaliarOferta(o); } catch (_) { /* sem comparação */ } } venda.ofertas.set(o.id, { ...o, v }); }
    desenharAnuncios();
  }
  function desenharAnuncios() {
    const alvo = $('#mc-dex-anuncios');
    if (!alvo) return;
    limpar(alvo);
    const daqui = venda.id === escolhido && !!venda.estado;
    alvo.hidden = !daqui;
    if (!daqui) return;
    const dizer = (t) => alvo.appendChild(el('p', 'lv-muted', t));
    alvo.appendChild(el('h3', '', 'À venda no Mercado da Comunidade'));
    if (venda.estado === 'semconta') { dizer('Os anúncios são lidos por uma conta conectada. Entre em uma conta no Jogo e tente de novo.'); return; }
    const CLASSE = { excepcional: 'ok', otimo: 'ok', bom: 'ok', justo: '', caro: 'bad' };
    for (const moeda of ['orb', 'gold']) {
      const lista = [...venda.ofertas.values()].filter((o) => o.moeda === moeda).sort((a, b) => a.preco - b.preco);
      for (const o of lista.slice(0, POR_MOEDA)) {
        const linha = el('div', 'mc-dex-anuncio');
        const info = el('div', 'mc-info');
        const preco = el('b', '', `${fmt(o.preco)} ${M.MOEDA[moeda]} `);
        if (o.shiny) preco.append(el('span', 'chip mc-shiny', 'Shiny'));
        if (o.v && o.v.tipo in CLASSE) { const c = el('span', `chip ${CLASSE[o.v.tipo]}`, o.v.rotulo); c.title = M.explicarVeredito(o.v, moeda); preco.append(c); }
        info.append(preco, el('small', 'lv-muted', [o.level ? `Nv ${fmt(o.level)}` : '', o.potencia ? `P${o.potencia}` : '', o.nota ? `nota ${num2(o.nota)}` : '', o.zmove ? 'Z-Move' : '', o.aoe ? 'AoE' : '', o.vendedor].filter(Boolean).join(' · ')));
        const ir = el('button', 'btn', 'Ver no jogo'); ir.type = 'button'; ir.title = 'Abre a conta e copia o nome, para você procurar no Mercado do jogo';
        ir.addEventListener('click', () => M.irParaOferta({ conta: venda.conta, nome: o.poke }));
        linha.append(info, ir); alvo.appendChild(linha);
      }
      if (lista.length > POR_MOEDA) dizer(`E mais ${fmt(lista.length - POR_MOEDA)} em ${M.MOEDA[moeda]}, mais caros.`);
    }
    if (venda.estado === 'buscando') dizer(`Consultando pela ${M.nomeConta(venda.conta)}…`);
    else if (venda.erro && !venda.ofertas.size) dizer(`O jogo recusou a consulta: ${venda.erro}`);
    else if (!venda.respostas) dizer('O jogo não respondeu. Tente de novo daqui a pouco.');
    else if (!venda.ofertas.size) dizer('Nenhum anúncio desta espécie na primeira página da busca.');
  }

  function desenharFicha() {
    const alvo = $('#mc-dex-ficha');
    limpar(alvo);
    const e = dex.porId.get(escolhido);
    alvo.hidden = !e;
    if (!e) return;
    const topo = el('div', 'mc-dex-topo');
    const quem = el('div', 'mc-dex-quem');
    const tipos = el('div', 'mc-dex-tipos'); tipos.append(...e.tipos.map(tipo));
    if (e.raro) tipos.appendChild(el('span', 'chip', e.raro === 2 ? 'Mítico' : 'Lendário'));
    quem.append(el('small', 'lv-muted', `${numero(e)} · ${e.regiao}`), el('h2', '', e.nome), tipos);
    const nav = el('div', 'mc-dex-nav');
    const pos = achados.findIndex((x) => x.id === e.id);
    for (const [passo, icone, rotulo] of [[-1, 'ic-chevron-right mc-dex-volta', 'Anterior'], [1, 'ic-chevron-right', 'Próximo']]) {
      const b = el('button', 'btn'); b.type = 'button'; b.title = rotulo; b.setAttribute('aria-label', `${rotulo} da lista`); b.dataset.passo = passo;
      b.appendChild(el('i', `ic ${icone}`)); b.disabled = pos < 0 || !achados[pos + passo];
      b.addEventListener('click', () => { escolher(achados[pos + passo].id); const n = $(`#mc-dex-ficha [data-passo="${passo}"]`); if (n && !n.disabled) n.focus(); });
      nav.appendChild(b);
    }
    topo.append(arte(e, 'mc-dex-arte', shiny), quem, nav);
    const seg = el('div', 'seg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Arte');
    for (const [v, t] of [[false, 'Comum'], [true, 'Shiny']]) {
      const b = el('button', v === shiny ? 'on' : '', t); b.type = 'button'; b.setAttribute('aria-pressed', String(v === shiny)); b.dataset.arte = v ? 'shiny' : 'comum';
      b.addEventListener('click', () => { shiny = v; desenharFicha(); $(`#mc-dex-ficha [data-arte="${v ? 'shiny' : 'comum'}"]`).focus(); });
      seg.appendChild(b);
    }
    seg.title = 'Só a arte: nem toda espécie tem shiny no jogo';
    // no mercado a Mega é vendida como a forma normal dela
    const nomeVenda = e.mega ? dex.porId.get(e.base).nome : e.nome;
    const acoes = el('div', 'mc-dex-acoes');
    const copiar = el('button', 'btn', 'Copiar nome'); copiar.type = 'button'; copiar.title = `Copia "${nomeVenda}" para colar na busca do mercado`;
    copiar.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(nomeVenda); copiar.textContent = 'Copiado'; } catch (_) { copiar.textContent = 'Não deu para copiar'; }
      setTimeout(() => { copiar.textContent = 'Copiar nome'; }, 1800);
    });
    const meta = el('button', 'btn', 'Criar meta no Mercado'); meta.type = 'button'; meta.title = `Abre uma meta de preço de ${nomeVenda}: o app avisa quando aparecer um à venda`;
    meta.addEventListener('click', () => { if (window.livesSetView) window.livesSetView('mercado'); M.prefillMetaPokemon(nomeVenda); });
    const ver = el('button', 'btn pr', 'Ver à venda agora'); ver.type = 'button'; ver.title = `Consulta os anúncios de ${nomeVenda} no Mercado da Comunidade`;
    ver.addEventListener('click', () => buscarAnuncios(e, nomeVenda));
    acoes.append(ver, copiar, meta);
    const anuncios = el('section', 'mc-dex-bloco'); anuncios.id = 'mc-dex-anuncios'; anuncios.setAttribute('aria-live', 'polite');

    const dados = el('div', 'mc-dex-dados');
    dados.append(dado('BST', String(e.bst), 'A soma dos seis stats-base'));
    if (e.hunt) {
      const degrau = W.ehOutland(e.id) ? 'ultima' : W.degrauCaptura(e.id);
      const c = (ef) => `${num2(W.chanceCaptura(degrau, ef) * 100)}%`;
      const teto = tetoCaptura(e.id);
      dados.append(dado('Nível da hunt', fmt(e.hunt.lvl)),
        dado('Captura', c(8), `Por corpo, com Beast Ball e sem bônus. Com Ultra Ball, ${c(4)}. O Capture Boost dobra.`),
        dado('Nasce no nível', fmt(Math.min(teto, e.hunt.lvl)), `O capturado nasce no nível da hunt, até o teto da espécie (${teto})`));
    }
    if (!e.mega && !e.raro) dados.append(dado('NPC paga', fmt(precoNpc(e.venda, 100)), `No nível 100 com qualidade 1,00. No nível 1, ${fmt(precoNpc(e.venda, 1))}. A qualidade multiplica e o shiny vale 10 vezes.`));
    dados.append(dado('Alcance no PvP', e.alcance > 1 ? `${e.alcance} casas` : 'De perto', e.alcance > 1 ? 'Ataca de longe no tabuleiro' : 'Só ataca quem está encostado'));

    const barras = el('div', 'mc-dex-stats');
    e.s.forEach((v, i) => {
      const trilho = el('div', 'mc-bst-barra'); const cheio = el('i'); cheio.style.width = `${Math.min(100, (v / 255) * 100).toFixed(1)}%`; trilho.appendChild(cheio);
      trilho.setAttribute('aria-hidden', 'true');
      barras.append(el('span', '', STATS[i]), el('b', '', String(v)), trilho);
    });

    const def = el('div', 'mc-dex-defesas');
    const quanto = defesas(e.tipos).reverse();
    if (!quanto.some((d) => d.e < 1)) def.appendChild(el('p', 'lv-muted', 'Não resiste a nenhum tipo.'));
    for (const d of quanto) {
      const linha = el('div', `mc-dex-def${d.e > 1 ? ' fraco' : ''}`);
      const lista = el('div', 'mc-dex-tipos'); lista.append(...d.tipos.map(tipo));
      linha.append(el('b', '', d.e === 0 ? 'Imune a' : `${d.e > 1 ? 'Fraco a' : 'Resiste a'} ×${num2(d.real)}`), lista);
      linha.title = d.e === 0 ? 'Golpes destes tipos não causam dano' : `Efetividade ×${num2(d.e)} na tabela; o jogo amplia para ×${num2(d.real)}`;
      def.appendChild(linha);
    }
    const forte = forteContra(e.tipos);
    const ataque = el('div', 'mc-dex-tipos'); ataque.append(...forte.map(tipo));

    let passiva = null;
    if (e.passiva) { const p = el('p', '', e.passiva.efeito); passiva = bloco(`Passiva do PvP: ${e.passiva.nome}`, p); }

    const degraus = linhaEvolutiva(dex, e);
    let evolucao = null;
    if (degraus.length > 1) {
      const cx = el('div', 'mc-dex-evo');
      degraus.forEach((d, i) => {
        if (i) cx.appendChild(el('i', 'ic ic-chevron-right'));
        const col = el('div', 'mc-dex-degrau'); col.append(...d.map(({ id, nivel }) => elo(dex.porId.get(id), nivel ? `Nv ${fmt(nivel)}` : ''))); cx.appendChild(col);
      });
      evolucao = bloco('Evolução', cx);
    }
    const naLinha = new Set(degraus.flat().map((x) => x.id));
    const parentes = dex.especies.filter((x) => x.base === e.base && x.id !== e.id && !naLinha.has(x.id));
    let formas = null;
    if (parentes.length) { const g = el('div', 'mc-dex-degrau solto'); g.append(...parentes.map((x) => elo(x, x.mega ? 'Mega' : W.ehOutland(x.id) ? 'Outland' : x.id <= 1025 ? 'Comum' : 'Forma'))); formas = bloco('Megas e outras formas', g); }

    const tab = el('table', 'mc-dex-golpes');
    const cab = el('tr'); for (const t of ['Golpe', 'Tipo', 'Lado', 'Poder', 'Recarga']) { const th = el('th', '', t); th.scope = 'col'; cab.appendChild(th); }
    const thead = el('thead'); thead.appendChild(cab);
    const corpo = el('tbody');
    for (const g of e.golpes.slice().sort((a, b) => b.poder - a.poder)) {
      const tr = el('tr'); const td = (x) => { const c = el('td'); if (typeof x === 'string') c.textContent = x; else c.appendChild(x); tr.appendChild(c); };
      td(g.nome); td(tipo(g.tipo)); td(g.especial ? 'Especial' : 'Físico'); td(fmt(g.poder)); td(`${num2(g.recarga)} s`);
      corpo.appendChild(tr);
    }
    tab.append(thead, corpo);
    const soma = (esp) => e.golpes.filter((g) => g.especial === esp).reduce((s, g) => s + g.poder / g.recarga, 0);
    const fis = soma(false), spa = soma(true);
    const lado = el('p', 'lv-muted', fis && spa ? `Bate dos dois lados: ${num2(fis)} de poder por segundo no físico e ${num2(spa)} no especial.` : `Só golpes ${fis ? 'físicos: vale o ATK' : 'especiais: vale o SP.ATK'}.`);

    alvo.append(topo, seg, acoes, anuncios, dados, bloco('Resistências e fraquezas', def), bloco('Onde achar', ondeAchar(e)), bloco('Stats-base', barras),
      forte.length ? bloco('Golpes dos tipos dele são fortes contra', ataque) : '', passiva || '', evolucao || '', formas || '', bloco(`Golpes (${e.golpes.length})`, lado, tab));
    desenharAnuncios();
  }

  function escolher(id, { rolar = true } = {}) {
    if (!dex.porId.has(id)) return;
    escolhido = id;
    try { localStorage.setItem(CHAVE, JSON.stringify({ id })); } catch (_) { /* só não lembra da próxima vez */ }
    document.querySelectorAll('#mc-dex-lista .mc-dex-item').forEach((b) => { const on = Number(b.dataset.id) === id; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    desenharFicha();
    const f = $('#mc-dex-ficha'); f.scrollTop = 0;
    // em janela estreita a ficha fica acima da lista: leva até ela
    if (rolar && getComputedStyle(f).position !== 'sticky') f.scrollIntoView({ block: 'start' });
  }

  async function abrir() {
    if (!dex) {
      $('#mc-dex-estado').textContent = 'Abrindo a Pokédex…';
      try { await carregar(); erro = ''; } catch (_) { erro = 'Não deu para abrir a Pokédex. Troque de aba e volte para tentar de novo.'; }
      if (erro) { $('#mc-dex-estado').textContent = erro; return; }
      $('#mc-dex-em').textContent = dex.em;
    }
    ligarHunts(); pintarMapas();
    if (!dex.porId.has(escolhido)) escolhido = 1;
    desenharLista(); desenharFicha();
  }
  // outras telas podem abrir a ficha de uma espécie
  M.verNaPokedex = async (id) => { const b = $('#mc-abas button[data-aba="pokedex"]'); if (window.livesSetView) window.livesSetView('guia'); b.click(); await abrir(); escolher(Number(id)); };

  function iniciar() {
    const reg = $('#mc-dex-regiao');
    for (const n of [...REGIOES.map(([r]) => r), 'Outland']) reg.appendChild(Object.assign(el('option', '', n), { value: n }));
    const refazer = () => { visiveis = PASSO; if (dex) { desenharLista(); desenharFicha(); } };
    const mudar = (campo) => (ev) => { filtro[campo] = ev.target.value; refazer(); };
    // tipagem: um botão por tipo. Ninguém tem mais de dois, então com "Todos juntos" o terceiro entra no lugar do mais antigo
    const pintarTipagem = () => {
      for (const campo of ['tipos', 'resiste']) document.querySelectorAll(`#mc-dex-f${campo} button`).forEach((b) => { const on = filtro[campo].includes(b.dataset.tipo); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
      document.querySelectorAll('#mc-dex-modo button').forEach((b) => { const on = (b.dataset.modo === 'qualquer') === filtro.qualquer; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    };
    for (const campo of ['tipos', 'resiste']) for (const [t, n] of Object.entries(TIPO_PT)) {
      const b = el('button', 'mc-dex-ftipo', n); b.type = 'button'; b.dataset.tipo = t; b.style.setProperty('--cor', COR[t]);
      b.addEventListener('click', () => {
        const l = filtro[campo];
        filtro[campo] = l.includes(t) ? l.filter((x) => x !== t) : campo === 'tipos' && !filtro.qualquer ? [...l, t].slice(-2) : [...l, t];
        pintarTipagem(); refazer();
      });
      $(`#mc-dex-f${campo}`).appendChild(b);
    }
    document.querySelectorAll('#mc-dex-modo button').forEach((b) => b.addEventListener('click', () => {
      filtro.qualquer = b.dataset.modo === 'qualquer';
      if (!filtro.qualquer) filtro.tipos = filtro.tipos.slice(-2);
      pintarTipagem(); refazer();
    }));
    pintarTipagem();
    // stats-base: clicar no nome prioriza (e passa a ordenar por eles); o número é o mínimo aceito
    const grade = $('#mc-dex-filtro-stats'), ordem = $('#mc-dex-ordem'), opEscolhidos = ordem.querySelector('[value="escolhidos"]');
    const ordenar = (v) => { filtro.ordem = v; ordem.value = v; };
    const pintarStats = () => {
      grade.querySelectorAll('button').forEach((b, i) => { const on = filtro.stats.includes(i); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
      opEscolhidos.disabled = !filtro.stats.length;
    };
    STATS.forEach((nome, i) => {
      const cx = el('div', 'mc-dex-fstat');
      const b = el('button', '', nome); b.type = 'button'; b.title = `Priorizar ${nome}: quem tem mais aparece primeiro`;
      const n = el('input'); Object.assign(n, { type: 'number', min: 0, max: 255, step: 5, placeholder: 'mín.' }); n.setAttribute('aria-label', `${nome} mínimo`);
      b.addEventListener('click', () => {
        const antes = filtro.stats.length;
        filtro.stats = filtro.stats.includes(i) ? filtro.stats.filter((x) => x !== i) : [...filtro.stats, i].sort((x, y) => x - y);
        if (!antes) ordenar('escolhidos'); else if (!filtro.stats.length && filtro.ordem === 'escolhidos') ordenar('numero');
        pintarStats(); refazer();
      });
      n.addEventListener('input', () => { filtro.min[i] = Number(n.value) || 0; refazer(); });
      cx.append(b, n); grade.appendChild(cx);
    });
    pintarStats();
    $('#mc-dex-limpar').addEventListener('click', () => {
      Object.assign(filtro, { busca: '', tipos: [], qualquer: false, resiste: [], regiao: '', opcao: '', stats: [], min: [0, 0, 0, 0, 0, 0], conta: '' });
      for (const id of ['busca', 'regiao', 'opcao']) $(`#mc-dex-${id}`).value = '';
      grade.querySelectorAll('input').forEach((n) => { n.value = ''; });
      ordenar('numero'); pintarStats(); pintarTipagem(); if (dex) pintarMapas(); refazer();
    });
    $('#mc-dex-conta').addEventListener('change', (ev) => { filtro.conta = ev.target.value; if (dex) pintarMapas(); refazer(); });
    M.ouvir('ofertas', chegaramOfertas);
    M.ouvir('erro', (conta, d) => { if (venda.estado === 'buscando' && conta === venda.conta) venda.erro = String(d.msg || ''); });
    M.ouvir('saldo', (conta, d) => {
      if (!(d.level > 0) || niveis[conta] === d.level) return;
      niveis[conta] = d.level;
      try { localStorage.setItem(CHAVE_NIVEIS, JSON.stringify(niveis)); } catch (_) { /* vale até fechar */ }
      if (dex) pintarMapas();
    });
    $('#mc-dex-busca').addEventListener('input', mudar('busca'));
    for (const [id, campo] of [['regiao', 'regiao'], ['opcao', 'opcao'], ['ordem', 'ordem']]) $(`#mc-dex-${id}`).addEventListener('change', mudar(campo));
    $('#mc-dex-busca').addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && achados.length) { ev.preventDefault(); escolher(achados[0].id); } });
    $('#mc-dex-lista').addEventListener('click', (ev) => { const b = ev.target.closest('.mc-dex-item'); if (b) escolher(Number(b.dataset.id)); });
    $('#mc-dex-mais').addEventListener('click', () => { visiveis += PASSO; desenharLista(); });
    M.aoAbrir('pokedex', abrir);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
