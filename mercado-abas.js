// Seções da aba Mercado além das metas: Catálogo, Meus anúncios, Farm e Hunts e chefes. Tudo SÓ LEITURA: lê o que o
// próprio jogo mostra à conta e faz as mesmas consultas da tela do mercado dele. Não compra, não vende, não cancela, não oferece.
// Usa a fachada window.Mercado (mercado.js).
(() => {
  'use strict';
  const M = window.Mercado;
  if (!M) return;
  const { el, limpar, fmt, MOEDA } = M;
  const $ = (s) => document.querySelector(s);
  const TIPO_PT = {
    BUG: 'Inseto', DARK: 'Sombrio', DRAGON: 'Dragão', ELECTRIC: 'Elétrico', FAIRY: 'Fada', FIGHTING: 'Lutador', FIRE: 'Fogo', FLYING: 'Voador',
    GHOST: 'Fantasma', GRASS: 'Planta', GROUND: 'Terra', ICE: 'Gelo', NORMAL: 'Normal', POISON: 'Veneno', PSYCHIC: 'Psíquico', ROCK: 'Pedra',
    STEEL: 'Aço', WATER: 'Água',
  };
  const tipoPt = (t) => TIPO_PT[t] || t;
  const visivel = (aba) => { const p = document.querySelector(`.mc-aba[data-aba="${aba}"]`); return !!p && !p.hidden && document.getElementById('views').dataset.view === 'mercado'; };
  const aviso = (alvo, msg) => { limpar(alvo); alvo.appendChild(el('div', 'mc-vazio lv-muted', msg)); };
  const botao = (texto, titulo, onClick, classe = 'btn') => {
    const b = el('button', classe, texto); b.type = 'button'; if (titulo) b.title = titulo; b.addEventListener('click', onClick); return b;
  };
  const linha = (info, ...acoes) => {
    const l = el('div', 'mc-linha'); l.append(info, ...acoes); return l;
  };
  const info = (titulo, detalhe) => {
    const i = el('div', 'mc-info'); i.appendChild(el('b', '', titulo)); if (detalhe) i.appendChild(el('small', 'lv-muted', detalhe)); return i;
  };
  // relógio do servidor de cada conta (vem junto do saldo): usado para "libera em" e "expira em"
  const offsets = [0, 0, 0, 0];
  M.ouvir('saldo', (conta, d) => { if (Number.isFinite(d.offset)) offsets[conta] = d.offset; });
  const agoraServidor = (conta) => Date.now() - (offsets[conta] || 0);
  const duracao = (ms) => {
    const s = Math.max(0, Math.round(ms / 1000));
    if (s < 90) return `${s} s`;
    const m = Math.round(s / 60);
    return m < 90 ? `${m} min` : m < 2880 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} dias`;
  };
  // textos do estado vazio "Precisa de uma conta jogando" de cada seção que lê o jogo
  const SEM_CONTA = {
    catalogo: 'O Catálogo lê os menores preços no mercado do jogo por uma conta conectada. Entre em uma conta no Jogo e volte aqui.',
    meus: 'Os anúncios de cada conta são lidos no mercado do jogo pela própria conta. Entre em uma conta no Jogo e volte aqui.',
  };
  const contaOuAviso = (alvo, secao) => {
    if (!M.algumaJogando()) { M.semConta(alvo, SEM_CONTA[secao]); return -1; }
    return M.contaAtiva();
  };
  // filtros em chip: um escolhido por grupo
  const escolher = (grupo, b) => grupo.querySelectorAll('button').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); });

  // ======================= Catálogo =======================
  // as categorias do que o Mercado da Comunidade aceita (Wiki de 30/10/2026); diamante, Beast Ball, caixas e itens prontos não vão à vitrine
  const CATS = [['all', 'Todas'], ['stone', 'Pedras'], ['tm', 'Peças de TM'], ['rare_loot', 'Fragmentos, tokens e tickets'], ['casa', 'Casas'], ['bicicleta', 'Bicicletas'], ['outros', 'Outros']];
  const cat = { cat: 'all', busca: '', itemSel: 0, histSel: 0 };
  const ofertasItem = { gold: new Map(), orb: new Map() };

  function preco(n) { return n > 0 ? fmt(n) : '—'; }
  // histórico de menor preço: nota curta na linha do catálogo e painel com gráfico
  function notaHist(id, moeda) {
    const h = M.historico(id, moeda);
    if (!h || h.n < 2) return '';
    return h.queda ? ` ↓ queda (mín. 7 d ${fmt(h.min)})` : ` (mín. 7 d ${fmt(h.min)})`;
  }
  // "rápido" fica 1% abaixo do menor preço de agora (cobre o mais barato); "mercado" é a mediana dos últimos 7 dias, mas nunca abaixo do rápido
  function precoSugerido(h) {
    const rapido = Math.max(1, h.atual - Math.max(1, Math.floor(h.atual * 0.01)));
    return { rapido, mercado: Math.max(rapido, h.mediana) };
  }
  // Histórico e Ofertas abrem um painel ACIMA da lista (um de cada vez) e a tela rola até ele: abaixo de 40 itens ninguém o via
  const mostrarPainel = (sel) => { const p = $(sel); if (p && !p.hidden) p.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  function abrirHistorico(itemId) {
    cat.histSel = itemId; cat.itemSel = 0;
    desenharOfertas(); desenharHistorico();
    mostrarPainel('#mc-cat-hist');
  }
  function desenharHistorico() {
    const alvo = $('#mc-cat-hist');
    if (!alvo) return;
    alvo.hidden = !cat.histSel;
    if (!cat.histSel) return;
    limpar(alvo);
    const topo = el('div', 'mc-linha');
    topo.append(info(`Histórico de ${M.nomeItem(cat.histSel)}`, 'Menor preço do mercado a cada consulta feita por este app, até 7 dias. Só existe a partir do momento em que o app começou a consultar.'), botao('Fechar', '', () => { cat.histSel = 0; desenharHistorico(); }));
    alvo.appendChild(topo);
    let algum = false;
    for (const moeda of ['gold', 'orb']) {
      const h = M.historico(cat.histSel, moeda);
      if (!h) continue;
      algum = true;
      const delta = h.mediana > 0 ? Math.round((h.atual / h.mediana - 1) * 100) : 0;
      const tend = delta === 0 ? 'na mediana' : `${delta > 0 ? '+' : ''}${delta}% da mediana`;
      alvo.appendChild(linha(info(
        `${MOEDA[moeda]}: agora ${fmt(h.atual)} · mín. ${fmt(h.min)} · máx. ${fmt(h.max)} · mediana ${fmt(h.mediana)}`,
        `${h.n} ${h.n === 1 ? 'ponto' : 'pontos'} em ${h.dias < 1 ? 'menos de 1 dia' : `${h.dias.toFixed(1).replace('.', ',')} dias`} · agora está ${tend}${h.queda ? ' · queda forte (25% ou mais abaixo da mediana)' : ''}`,
      )));
      // com um ponto só não há o que desenhar: a linha começa na 2ª consulta
      if (h.n >= 2) alvo.appendChild(grafico(h));
      const s = precoSugerido(h);
      alvo.appendChild(linha(info(
        `Preço sugerido para anunciar (${MOEDA[moeda]}, por unidade)`,
        `Vender rápido: ${fmt(s.rapido)} (você recebe ≈ ${fmt(Math.floor(s.rapido * 0.85))}) · Preço de mercado: ${fmt(s.mercado)} (recebe ≈ ${fmt(Math.floor(s.mercado * 0.85))}) · comissão de 15%`,
      )));
    }
    if (!algum) alvo.appendChild(el('div', 'mc-vazio lv-muted', 'Ainda sem histórico deste item. Use "Atualizar preços" algumas vezes ou deixe uma meta de item ligada.'));
  }
  function grafico(h) {
    const NS = 'http://www.w3.org/2000/svg';
    const W = 320, H = 60, t0 = h.serie[0][0], t1 = Date.now();
    const lo = h.min, hi = h.max === h.min ? h.min + 1 : h.max;
    const pts = h.serie.map(([t, p]) => `${((t - t0) / Math.max(1, t1 - t0) * W).toFixed(1)},${(H - 4 - (p - lo) / (hi - lo) * (H - 8)).toFixed(1)}`);
    pts.push(`${W},${pts[pts.length - 1].split(',')[1]}`);   // o último preço vale até agora
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('class', 'mc-grafico');
    const poli = document.createElementNS(NS, 'polyline');
    poli.setAttribute('points', pts.join(' '));
    poli.setAttribute('fill', 'none'); poli.setAttribute('stroke', 'currentColor'); poli.setAttribute('stroke-width', '1.5');
    svg.appendChild(poli);
    return svg;
  }
  function desenharCatalogo() {
    const alvo = $('#mc-cat-lista');
    limpar(alvo);
    const r = M.resumo();
    if (!r.em && !M.algumaJogando()) { $('#mc-cat-estado').textContent = ''; return M.semConta(alvo, SEM_CONTA.catalogo); }
    const q = cat.busca.trim().toLowerCase();
    const itens = M.itens()
      .filter(([, nome, c]) => (cat.cat === 'all' || c === cat.cat) && (!q || nome.toLowerCase().includes(q)))
      .map(([id, nome]) => ({ id, nome, g: M.menorPreco(id, 'gold'), o: M.menorPreco(id, 'orb') }))
      .sort((a, b) => (b.g > 0 || b.o > 0) - (a.g > 0 || a.o > 0));
    $('#mc-cat-estado').textContent = r.em ? `Preços de há ${duracao(Date.now() - r.em)} · ${itens.length} itens` : 'Clique em "Atualizar preços" para buscar os menores preços do mercado.';
    if (!itens.length) return aviso(alvo, 'Nenhum item nessa categoria/busca.');
    for (const it of itens) {
      const detalhe = `Coins: ${preco(it.g)}${notaHist(it.id, 'gold')} · Gemas: ${preco(it.o)}${notaHist(it.id, 'orb')}`;
      alvo.appendChild(linha(
        info(it.nome, detalhe),
        botao('Histórico', 'Menor preço dos últimos 7 dias (guardado neste computador)', () => abrirHistorico(it.id)),
        botao('Ofertas', 'Ver os vendedores deste item', () => abrirOfertas(it.id)),
        botao('Criar meta', 'Criar uma meta de preço para este item', () => M.prefillMeta({ itemId: it.id, moeda: it.g > 0 || !it.o ? 'gold' : 'orb', max: Math.max(it.g || it.o ? Math.floor((it.g || it.o) * 0.9) : 0, 0) })),
      ));
    }
  }
  function atualizarCatalogo() {
    const c = contaOuAviso($('#mc-cat-lista'), 'catalogo');
    if (c < 0) return;
    M.pedir(c, { tipo: 'resumo' });
    $('#mc-cat-estado').textContent = 'Consultando o mercado…';
  }
  const ofertasPendentes = { gold: 0, orb: 0 };   // quando pediu cada moeda (0 = já respondeu)
  const ESPERA_OFERTAS = 15000;
  function abrirOfertas(itemId) {
    cat.itemSel = itemId; cat.histSel = 0;
    desenharHistorico();
    ofertasItem.gold.clear(); ofertasItem.orb.clear();
    const c = M.algumaJogando() ? M.contaAtiva() : -1;
    ofertasPendentes.gold = ofertasPendentes.orb = 0;
    if (c >= 0) {
      ofertasPendentes.gold = ofertasPendentes.orb = Date.now();
      M.pedir(c, { tipo: 'item', itemId, moeda: 'gold' });
      M.pedir(c, { tipo: 'item', itemId, moeda: 'orb' });
      setTimeout(() => { if (cat.itemSel === itemId) desenharOfertas(); }, ESPERA_OFERTAS + 500);
    }
    desenharOfertas();
    mostrarPainel('#mc-cat-ofertas');
  }
  function desenharOfertas() {
    const alvo = $('#mc-cat-ofertas');
    alvo.hidden = !cat.itemSel;
    if (!cat.itemSel) return;
    limpar(alvo);
    const topo = el('div', 'mc-linha');
    topo.append(info(`Ofertas de ${M.nomeItem(cat.itemSel)}`, 'Menor preço primeiro. "Ir para a oferta" abre o anúncio no jogo; a compra é feita lá.'), botao('Fechar', '', () => { cat.itemSel = 0; desenharOfertas(); }));
    alvo.appendChild(topo);
    const conta = M.contaAtiva();
    const aguardando = ['gold', 'orb'].some((m) => ofertasPendentes[m] && Date.now() - ofertasPendentes[m] < ESPERA_OFERTAS);
    const semResposta = ['gold', 'orb'].some((m) => ofertasPendentes[m] && Date.now() - ofertasPendentes[m] >= ESPERA_OFERTAS);
    let total = 0;
    for (const moeda of ['gold', 'orb']) {
      const lista = [...ofertasItem[moeda].values()].sort((a, b) => a.preco - b.preco);
      total += lista.length;
      for (const o of lista.slice(0, 40)) {
        const retido = o.liberaEm && o.liberaEm > agoraServidor(conta);
        const det = `${o.qtd > 1 ? `${fmt(o.qtd)} un. · ` : ''}${o.vendedor ? `vendedor ${o.vendedor}` : 'vendedor oculto'}${retido ? ` · libera em ${duracao(o.liberaEm - agoraServidor(conta))}` : ''}`;
        alvo.appendChild(linha(
          info(`${fmt(o.preco)} ${MOEDA[moeda]}${o.qtd > 1 ? ' por unidade' : ''}`, det),
          botao('Ir para a oferta', 'Abre a oferta no jogo (você compra à mão)', () => M.irParaOferta({ conta, oferta: o.id })),
          botao('Criar meta', 'Meta de preço um pouco abaixo desta oferta', () => M.prefillMeta({ itemId: cat.itemSel, moeda, max: Math.max(1, Math.floor(o.preco * 0.9)) })),
        ));
      }
    }
    if (!M.algumaJogando() && !total) alvo.appendChild(el('div', 'mc-vazio lv-muted', 'As ofertas são lidas no mercado do jogo por uma conta conectada. Entre em uma conta no Jogo e tente de novo.'));
    else if (aguardando) alvo.appendChild(el('div', 'mc-vazio lv-muted', `Consultando as ofertas pela ${M.nomeConta(conta)}…`));
    else if (semResposta) alvo.appendChild(el('div', 'mc-vazio lv-muted', 'O jogo não respondeu a consulta. Clique em "Ofertas" de novo daqui a pouco.'));
    else if (!total) alvo.appendChild(el('div', 'mc-vazio lv-muted', 'Ninguém está vendendo este item agora.'));
  }
  M.ouvir('ofertas', (conta, d) => {
    if (d.aba === 'item' && d.itemId && d.itemId === cat.itemSel) {
      for (const o of d.ofertas) ofertasItem[o.moeda].set(o.id, o);
      if (d.moeda in ofertasPendentes) ofertasPendentes[d.moeda] = 0;
      desenharOfertas();
    }
  });
  M.ouvir('resumo', () => { if (visivel('catalogo')) { desenharCatalogo(); desenharHistorico(); } });

  // ======================= Meus anúncios =======================
  // O jogo responde só pelos anúncios da conta que pergunta: lê cada conta conectada e mostra uma seção por conta (limites e pensão
  // são de cada conta).
  const meusPor = new Map();      // conta -> lista de anúncios (o que o jogo respondeu)
  const meusPedidos = new Map();  // conta -> quando pediu (ainda sem resposta)
  const ESPERA_MEUS = 15000;
  const contasLidas = () => [0, 1, 2, 3].filter((i) => M.refConta(i) && (M.jogando(i) || meusPor.has(i) || meusPedidos.has(i)));
  // quanto sobra depois da comissão (Wiki): pokémon em Gemas paga por faixa; o resto, 15%. O preço de item é por unidade.
  const liquidoDe = (o) => {
    const total = o.preco * (o.poke ? 1 : o.qtd);
    const taxa = o.poke && o.moeda === 'orb' && M.formulas ? M.formulas.taxaPokemonGema(total) : total * 0.15;
    return Math.floor(total - taxa);
  };
  const somaMoedas = (lista) => {
    const s = {};
    for (const o of lista) s[o.moeda] = (s[o.moeda] || 0) + liquidoDe(o);
    return Object.entries(s).map(([m, v]) => `${fmt(v)} ${MOEDA[m]}`).join(' + ');
  };
  function linhaAnuncio(o, conta) {
    const agora = agoraServidor(conta);
    const nome = o.poke ? `${o.shiny ? '✨ ' : ''}${o.poke}` : M.nomeItem(o.itemId);
    const quando = o.expiraEm ? (o.poke ? ` · pensão paga por mais ${duracao(o.expiraEm - agora)}, depois volta ao Depot` : ` · expira em ${duracao(o.expiraEm - agora)}`) : '';
    // anúncio novo (ou com preço mudado) fica 2 min retido antes de poder ser comprado
    const retido = o.liberaEm && o.liberaEm > agora ? ` · retido, libera para compra em ${duracao(o.liberaEm - agora)}` : '';
    const menor = !o.poke ? M.menorPreco(o.itemId, o.moeda) : 0;
    const concorrencia = menor > 0 && menor < o.preco ? ` · há oferta mais barata no mercado (${fmt(menor)})` : '';
    const hs = !o.poke ? M.historico(o.itemId, o.moeda) : null;
    const sug = hs && hs.n >= 2 ? ` · sugerido hoje ${fmt(precoSugerido(hs).rapido)}–${fmt(precoSugerido(hs).mercado)}` : '';
    return linha(
      info(nome, `${fmt(o.preco)} ${MOEDA[o.moeda]}${o.qtd > 1 ? ` por unidade · ${fmt(o.qtd)} un.` : ''}${retido}${quando} · você recebe ≈ ${fmt(liquidoDe(o))}${concorrencia}${sug}`),
      botao('Ver no jogo', `Abre o anúncio no jogo pela ${M.nomeConta(conta)} (para editar ou cancelar)`, () => M.irParaOferta({ conta, oferta: o.id })),
    );
  }
  function desenharMeus() {
    const alvo = $('#mc-meus-lista');
    const contas = contasLidas();
    if (!contas.length && !M.algumaJogando()) return M.semConta(alvo, SEM_CONTA.meus);
    if (!contas.some((c) => meusPor.has(c) || meusPedidos.has(c))) return aviso(alvo, 'Clique em "Atualizar" para ver o que cada conta tem à venda.');
    limpar(alvo);
    const abertosDe = (c) => (meusPor.get(c) || []).filter((o) => o.aberto !== false);
    // com mais de uma conta, o total no topo
    const todos = contas.flatMap(abertosDe);
    if (contas.length > 1 && todos.length) {
      const comAnuncio = contas.filter((c) => abertosDe(c).length).length;
      alvo.appendChild(el('div', 'mc-estado lv-muted mc-meus-total', `${fmt(todos.length)} anúncio${todos.length > 1 ? 's' : ''} aberto${todos.length > 1 ? 's' : ''} em ${fmt(comAnuncio)} de ${fmt(contas.length)} contas · se tudo vender, você recebe ≈ ${somaMoedas(todos)}`));
    }
    for (const conta of contas) {
      const sec = el('section', 'mc-meus-conta');
      const topo = el('div', 'mc-meus-topo');
      topo.appendChild(el('b', '', M.nomeConta(conta)));
      const pediu = meusPedidos.get(conta);
      const lista = meusPor.get(conta);
      if (!lista) {
        topo.appendChild(el('small', 'lv-muted', pediu && Date.now() - pediu < ESPERA_MEUS ? 'Lendo…' : M.jogando(conta) ? 'O jogo não respondeu. Clique em "Atualizar" para tentar de novo.' : 'Ainda não entrou no jogo.'));
        sec.appendChild(topo);
        alvo.appendChild(sec);
        continue;
      }
      // limites da Wiki: até 20 anúncios abertos por conta, e até 10 deles de pokémon
      const abertos = abertosDe(conta);
      const nPoke = abertos.filter((o) => o.poke).length;
      topo.appendChild(el('small', 'lv-muted', abertos.length
        ? `${fmt(abertos.length)} de 20 anúncios abertos · ${fmt(nPoke)} de 10 de pokémon${abertos.length >= 20 ? ' · no limite: o próximo espera um destes sair' : nPoke >= 10 ? ' · no limite de pokémon: o próximo espera um destes sair' : ''}`
        : 'Nenhum anúncio aberto no mercado.'));
      sec.appendChild(topo);
      for (const o of abertos) sec.appendChild(linhaAnuncio(o, conta));
      alvo.appendChild(sec);
    }
  }
  function atualizarMeus() {
    if (!M.algumaJogando()) { contaOuAviso($('#mc-meus-lista'), 'meus'); return; }
    for (let c = 0; c < 4; c++) {
      if (!M.jogando(c)) continue;
      meusPedidos.set(c, Date.now());
      M.pedir(c, { tipo: 'meus' });
    }
    desenharMeus();
    // quem não responder em 15 s ganha o aviso "não respondeu"
    setTimeout(() => { if (visivel('meus')) desenharMeus(); }, ESPERA_MEUS + 500);
  }
  M.ouvir('meus', (conta, d) => {
    meusPor.set(conta, Array.isArray(d.linhas) ? d.linhas : []);
    meusPedidos.delete(conta);
    if (visivel('meus')) desenharMeus();
    avisarPensao();
  });

  // Pensão da feira: o pokémon anunciado paga 100.000 Coins por dia (1 a 30 dias); no fim do prazo volta ao Depot. Avisa antes (Windows),
  // lendo os anúncios de cada conta de tempos em tempos (consulta de leitura) enquanto o aviso estiver ligado e houver pokémon anunciado.
  const CHAVE_PENSAO = 'pim-meus-v1';
  const pensao = (() => { try { const s = JSON.parse(localStorage.getItem(CHAVE_PENSAO)) || {}; return { avisar: s.avisar !== false, horas: [1, 3, 6, 12, 24].includes(s.horas) ? s.horas : 6 }; } catch (_) { return { avisar: true, horas: 6 }; } })();
  const salvarPensao = () => { try { localStorage.setItem(CHAVE_PENSAO, JSON.stringify(pensao)); } catch (_) { /* sem espaço */ } };
  const pensaoAvisados = new Set();
  function avisarPensao() {
    if (!pensao.avisar) return;
    const varias = meusPor.size > 1 || [0, 1, 2, 3].filter((i) => M.jogando(i)).length > 1;
    for (const [conta, lista] of meusPor) {
      for (const o of lista) {
        if (!o.poke || !o.expiraEm || o.aberto === false) continue;
        const falta = o.expiraEm - agoraServidor(conta);
        const chave = `${conta}:${o.id}:${o.expiraEm}`;
        if (falta <= 0 || falta > pensao.horas * 3600000 || pensaoAvisados.has(chave)) continue;
        pensaoAvisados.add(chave);
        const nome = `${o.shiny ? 'Shiny ' : ''}${o.poke}${varias ? ` (${M.nomeConta(conta)})` : ''}`;
        if (window.api && window.api.buffAviso) window.api.buffAviso('Anúncio de pokémon perto do fim', `${nome}: a pensão acaba em ${duracao(falta)} e ele volta ao seu Depot. Para ficar mais, use Editar → Aumentar a estadia no jogo.`).catch(() => {});
      }
    }
  }
  setInterval(avisarPensao, 60000);
  // renova a leitura a cada 30 min, conta por conta (só a que tem pokémon anunciado, com o aviso ligado)
  setInterval(() => {
    if (!pensao.avisar) return;
    for (const [conta, lista] of meusPor) if (M.jogando(conta) && lista.some((o) => o.poke && o.aberto !== false)) M.pedir(conta, { tipo: 'meus' });
  }, 30 * 60000);

  // ======================= Farm =======================
  const CHAVE_FARM = 'pim-mercado-farm-v1';
  const HUNT_POR_SLUG = new Map((window.MERCADO_HUNTS || []).filter((h) => h.slug).map((h) => [h.slug, h]));
  const numero = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0);
  const inc = (obj, k, v) => { obj[k] = (Number(obj[k]) || 0) + v; };
  const gastosVazios = () => ({ bolas: {}, pocoes: {}, revives: {}, tokens: {} });
  const huntVazia = (nome) => ({ nome, tempo: 0, abates: 0, capturas: 0, bolas: 0, shinies: 0, xpP: 0, xpT: 0, ouro: 0, xpPBase: 0, xpTBase: 0, nocautes: 0 });
  const sessaoVazia = () => ({
    inicio: Date.now(), tempo: 0, abates: 0, capturas: 0, bolas: 0, shinyVistos: 0, shinyCapt: 0, xpP: 0, xpT: 0, ouro: 0, drops: {}, dropIds: {},
    nocautes: 0, xpPerdido: 0, xpPBase: 0, xpTBase: 0, bossKills: 0, gastos: gastosVazios(),
  });
  function carregarFarm() {
    const base = { sessao: [0, 1, 2, 3].map(sessaoVazia), hunts: [{}, {}, {}, {}] };
    try {
      const s = JSON.parse(localStorage.getItem(CHAVE_FARM));
      if (s && Array.isArray(s.sessao) && s.sessao.length === 4 && Array.isArray(s.hunts) && s.hunts.length === 4) {
        const obj = (x) => (x && typeof x === 'object' ? x : {});
        s.sessao = s.sessao.map((x) => ({ ...sessaoVazia(), ...x, drops: obj(x && x.drops), dropIds: obj(x && x.dropIds), gastos: { ...gastosVazios(), ...obj(x && x.gastos) } }));
        return s;
      }
    } catch (_) { /* recomeça */ }
    return base;
  }
  const F = carregarFarm();
  const huntAtual = ['', '', '', ''];
  const ultimoEv = [0, 0, 0, 0];
  let farmConta = 0;
  // ritmo recente (só na memória): os abates dos últimos 30 min de caça na hunt de agora, para o "Tempo para o nível"
  const RECENTE_MS = 30 * 60000;
  const recente = [0, 1, 2, 3].map(() => ({ slug: '', lotes: [] }));
  let farmOrdem = 'xp';
  let farmTimer = null;
  const salvarFarm = () => {
    clearTimeout(farmTimer);
    farmTimer = setTimeout(() => { try { localStorage.setItem(CHAVE_FARM, JSON.stringify(F)); } catch (_) { /* sem espaço */ } }, 8000);
  };
  const nomeHunt = (slug) => (HUNT_POR_SLUG.get(slug) ? HUNT_POR_SLUG.get(slug).nome : slug ? slug.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : 'Sem hunt');
  M.ouvir('saldo', (conta, d) => { huntAtual[conta] = d.centro ? '' : d.hunt || ''; });

  // preços de loja (Wiki): poções e revives; o preço das bolas vem do catálogo que o jogo manda ao entrar
  const LOJA = { 200: ['Small Potion', 50], 201: ['Great Potion', 150], 202: ['Ultra Potion', 400], 203: ['Hyper Potion', 800], 204: ['Ultimate Potion', 1500], 205: ['Revive', 600], 206: ['Max Revive', 5000], 70070: ['Golden Potion', 2500] };
  const nomeLoja = (id) => (LOJA[id] ? LOJA[id][0] : M.nomeItem(id));
  const precoLoja = (id) => (LOJA[id] ? LOJA[id][1] : 0);
  // drops raros que se juntam de 10 em 10 (Wiki): o que cada 10 fabricam
  const RAROS = [
    [70011, 'Fragmento de Chave', 'uma Casa'], [70013, 'Fragmento de Bicicleta', 'uma Bicicleta'], [70012, 'Fragmento de Shiny Stone', 'uma Shiny Stone'],
    [70014, 'Fragmento de Mega Stone', 'uma Mega Stone'], [70015, 'Fragmento de Mega Shiny Stone', 'uma Mega Shiny Stone'], [70017, 'Fragmento de Ovo Shiny', 'um Ovo Shiny'],
    [59194, 'TM Disk Piece (Z-Move)', 'um Z-Move'], [40530, 'AoE TM Disk Piece', 'um disco AoE'],   // peças que caem dos chefes (ids da base de chefes)
  ];
  const RARO_IDS = new Set(RAROS.map((r) => r[0]));
  M.ouvir('eventos', (conta, d) => {
    const s = F.sessao[conta];
    const slug = huntAtual[conta] || 'sem-hunt';
    const h = F.hunts[conta][slug] || (F.hunts[conta][slug] = huntVazia(nomeHunt(slug)));
    const agora = Date.now();
    const dt = ultimoEv[conta] ? Math.min(agora - ultimoEv[conta], 20000) : 0;
    ultimoEv[conta] = agora;
    inc(s, 'tempo', dt); inc(h, 'tempo', dt);
    const rec = recente[conta];
    if (rec.slug !== slug) { rec.slug = slug; rec.lotes = []; }
    const loteXp = { tempo: dt, xpP: 0, xpPBase: 0, xpT: 0, xpTBase: 0 };
    rec.lotes.push(loteXp);
    const somaDrops = (lista) => {
      for (const dr of lista) {
        if (dr.id) inc(s.dropIds, dr.id, dr.qtd);
        if (!(dr.id && RARO_IDS.has(dr.id))) inc(s.drops, dr.nome || M.nomeItem(dr.id), dr.qtd);   // os raros ficam só por id (o nome muda de idioma)
      }
    };
    for (const e of d.lista) {
      if (e.k === 'morte') {
        inc(s, 'abates', 1); inc(h, 'abates', 1);
        inc(s, 'xpP', e.xpP); inc(h, 'xpP', e.xpP); inc(s, 'xpT', e.xpT); inc(h, 'xpT', e.xpT); inc(s, 'ouro', e.ouro); inc(h, 'ouro', e.ouro);
        // XP "sem bônus": o servidor dá o XP já multiplicado (boost, VIP, guild, lives...); dividir pelo multiplicador da hora tira o efeito
        const bP = e.xpP / (e.mPk || 1), bT = e.xpT / (e.mTr || 1);
        inc(s, 'xpPBase', bP); inc(h, 'xpPBase', bP); inc(s, 'xpTBase', bT); inc(h, 'xpTBase', bT);
        inc(loteXp, 'xpP', e.xpP); inc(loteXp, 'xpPBase', bP); inc(loteXp, 'xpT', e.xpT); inc(loteXp, 'xpTBase', bT);
        if (e.shiny) { inc(s, 'shinyVistos', 1); inc(h, 'shinies', 1); }
        somaDrops(e.drops);
      } else if (e.k === 'bola') {
        inc(s, 'bolas', 1); inc(h, 'bolas', 1);
        if (e.ballId) inc(s.gastos.bolas, e.ballId, 1);
      } else if (e.k === 'capturado') {
        inc(s, 'capturas', 1); inc(h, 'capturas', 1);
        if (e.shiny) inc(s, 'shinyCapt', 1);
      } else if (e.k === 'nocaute') {
        inc(s, 'nocautes', 1); inc(h, 'nocautes', 1);
      } else if (e.k === 'xpPerdido') {
        inc(s, 'xpPerdido', e.qtd);
      } else if (e.k === 'cura' && e.itemId) {
        inc(s.gastos.pocoes, e.itemId, 1);
      } else if (e.k === 'revive' && e.itemId) {
        inc(s.gastos.revives, e.itemId, 1);
      } else if (e.k === 'boss') {
        inc(s, 'bossKills', 1); inc(s, 'xpP', e.xpP); inc(s, 'xpT', e.xpT); inc(s, 'ouro', e.ouro);
        inc(s, 'xpPBase', e.xpP); inc(s, 'xpTBase', e.xpT);   // o boss paga o XP sem esse multiplicador separado: entra como está
        somaDrops(e.drops);
      } else if (e.k === 'bossEntrada') {
        inc(s.gastos.tokens, e.itemId, e.qtd);
      }
    }
    let tempoRec = rec.lotes.reduce((t, x) => t + x.tempo, 0);
    while (rec.lotes.length > 1 && tempoRec - rec.lotes[0].tempo >= RECENTE_MS) tempoRec -= rec.lotes.shift().tempo;
    salvarFarm();
  });
  const porHora = (valor, tempo) => (tempo >= 60000 ? Math.round(valor / (tempo / 3600000)) : 0);
  // ritmo medido da conta (as Hunts usam para estimar o rendimento)
  M.farmTaxas = (conta) => {
    const s = F.sessao[conta];
    return { tempo: s.tempo, xpT: porHora(s.xpT, s.tempo), xpP: porHora(s.xpP, s.tempo), ouro: porHora(s.ouro, s.tempo), abates: porHora(s.abates, s.tempo), bolas: s.bolas };
  };
  // XP/h para o "Tempo para o nível": a hunt de agora (a partir de 3 min medidos nela); antes disso, a média da sessão
  M.farmRitmo = (conta) => {
    const lotes = recente[conta].lotes, soma = { tempo: 0, xpP: 0, xpPBase: 0, xpT: 0, xpTBase: 0 };
    for (const l of lotes) for (const k of Object.keys(soma)) soma[k] += l[k];
    const usaHunt = soma.tempo >= 180000 && soma.xpP > 0;
    const de = usaHunt ? soma : F.sessao[conta];
    return { ...Object.fromEntries(['xpP', 'xpPBase', 'xpT', 'xpTBase'].map((k) => [k, porHora(de[k], de.tempo)])),
      fonte: usaHunt ? `medido nos últimos ${duracao(soma.tempo)} em ${nomeHunt(recente[conta].slug)}` : 'a média da sessão (a hunt de agora ainda tem menos de 3 min medidos)' };
  };
  const ouvintesFarm = [];
  M.aoDesenharFarm = (fn) => ouvintesFarm.push(fn);
  // custo do que a sessão gastou, a preço de loja (item sem preço de loja entra na lista com custo 0, fora do total)
  function custosDe(s) {
    const g = (mapa, preco, nome) => Object.entries(mapa || {}).map(([k, q]) => ({ id: Number(k), qtd: Math.floor(Number(q) || 0), unid: preco(Number(k)), nome: nome(Number(k)) }))
      .filter((x) => x.qtd > 0).sort((a, b) => a.id - b.id).map((x) => ({ ...x, custo: x.unid * x.qtd }));
    // o preço das bolas vem do catálogo que o jogo manda ao entrar: antes disso a bola fica sem preço, mas não é "sem preço de loja"
    // (bola que o catálogo conhece e vem sem preço é a Beast Ball, que só se compra com diamante)
    const bolas = g(s.gastos.bolas, M.precoBola, M.nomeBola).map((x) => ({ ...x, semCatalogo: !x.unid && /^Ball #/.test(x.nome) }));
    const pocoes = g(s.gastos.pocoes, precoLoja, nomeLoja);
    const revives = g(s.gastos.revives, precoLoja, nomeLoja);
    const tokens = g(s.gastos.tokens, () => 0, nomeLoja);
    return { bolas, pocoes, revives, tokens, total: [...bolas, ...pocoes, ...revives].reduce((t, x) => t + x.custo, 0) };
  }
  // bolsa da conta (itens por id), lida do espelho do jogo a cada 20 s enquanto o Farm está aberto
  const bolsa = [null, null, null, null];
  const bolsaTentou = [0, 0, 0, 0];
  const bolsaLendo = [false, false, false, false];
  async function atualizarBolsa(conta) {
    const ref = M.refConta(conta);
    if (!ref || bolsaLendo[conta] || Date.now() - bolsaTentou[conta] < 20000) return;   // uma leitura por vez, no máximo a cada 20 s (também quando a conta ainda carrega)
    bolsaTentou[conta] = Date.now();
    bolsaLendo[conta] = true;
    try {
      const txt = await ref.wv.executeJavaScript('window.__pimMercadoDados ? window.__pimMercadoDados() : ""');
      const dados = txt ? JSON.parse(txt) : null;
      if (dados && dados.ok) bolsa[conta] = { em: Date.now(), itens: dados.itens || {} };
    } catch (_) { /* conta carregando */ } finally { bolsaLendo[conta] = false; }
  }
  function cartao(rotulo, valor, sub) {
    const c = el('div', 'card mc-cartao'); c.append(el('small', 'lv-muted', rotulo), el('b', '', valor)); if (sub) c.appendChild(el('small', 'lv-muted', sub)); return c;
  }
  function desenharFarm() {
    const s = F.sessao[farmConta];
    for (const fn of ouvintesFarm) fn(farmConta);
    const resumo = $('#mc-farm-resumo');
    limpar(resumo);
    const contas = el('div', 'seg mc-farm-contas');
    for (let i = 0; i < 4; i++) {
      if (i !== farmConta && !M.refConta(i)) continue;   // contas fechadas não aparecem (a escolhida fica, para ver o que já rendeu)
      const b = botao(M.nomeConta(i), '', () => { farmConta = i; desenharFarm(); }, i === farmConta ? 'on' : '');
      contas.appendChild(b);
    }
    resumo.appendChild(contas);
    // sessão sem nada medido: uma explicação no lugar de dez cartões zerados
    if (!s.tempo && !s.abates && !s.ouro) {
      const vazio = el('div', 'card mc-vazio-farm');
      const img = el('img', 'mc-sprite'); img.alt = ''; img.src = 'assets/sprites/143.png';
      const texto = el('div', 'mc-info');
      texto.append(el('b', '', `Nada medido ainda em ${M.nomeConta(farmConta)}`),
        el('span', 'lv-muted', 'Deixe a conta caçando com o app aberto: tempo, abates, capturas, XP, Coins, custos e drops aparecem aqui sozinhos.'));
      vazio.append(img, texto);
      resumo.appendChild(vazio);
    }
    const grade = el('div', 'mc-cartoes-grade');
    grade.hidden = !s.tempo && !s.abates && !s.ouro;
    const taxa = s.bolas ? `${Math.round((s.capturas / s.bolas) * 100)}% das bolas` : '';
    const custo = custosDe(s);
    const liquido = s.ouro - custo.total;
    const mediaP = s.xpPBase > 0 ? s.xpP / s.xpPBase : 1;
    grade.append(
      cartao('Tempo caçando', duracao(s.tempo)),
      cartao('Abates', fmt(s.abates), `${fmt(porHora(s.abates, s.tempo))}/h${s.bossKills ? ` · ${fmt(s.bossKills)} boss` : ''}`),
      cartao('Capturas', fmt(s.capturas), taxa),
      cartao('Shinies', `${fmt(s.shinyCapt)} capt.`, `${fmt(s.shinyVistos)} vistos`),
      cartao('XP dos pokémon', fmt(s.xpP), `${fmt(porHora(s.xpP, s.tempo))}/h`),
      cartao('XP do treinador', fmt(s.xpT), `${fmt(porHora(s.xpT, s.tempo))}/h`),
      cartao('XP/h sem bônus', fmt(porHora(s.xpPBase, s.tempo)), `bônus médio ×${f2(mediaP)} (pokémon): para comparar sessões`),
      cartao('Coins', fmt(s.ouro), `${fmt(porHora(s.ouro, s.tempo))}/h`),
      // "nocaute" é cada pokémon seu que desmaia; XP só se perde quando o time inteiro cai (10% do XP do nível, nada com o Boost dos Atrasados)
      cartao('Pokémon desmaiados', fmt(s.nocautes), s.xpPerdido ? `${fmt(s.xpPerdido)} XP perdido quando o time inteiro caiu` : 'XP só se perde quando o time inteiro cai (10% do nível)'),
      cartao('Lucro líquido (Coins)', fmt(liquido), `${fmt(porHora(liquido, s.tempo))}/h · gastos ${fmt(custo.total)}`),
    );
    resumo.appendChild(grade);

    const alvoH = $('#mc-farm-hunts');
    limpar(alvoH);
    const hunts = Object.entries(F.hunts[farmConta]).map(([slug, h]) => ({ slug, ...h, xph: porHora(h.xpP, h.tempo), gph: porHora(h.ouro, h.tempo), kph: porHora(h.abates, h.tempo), cap: h.bolas ? h.capturas / h.bolas : 0 }));
    const chave = { xp: 'xph', gp: 'gph', kills: 'kph', captura: 'cap', shiny: 'shinies', tempo: 'tempo' }[farmOrdem];
    hunts.sort((a, b) => b[chave] - a[chave]);
    if (!hunts.length) aviso(alvoH, 'Ainda sem dados: jogue um pouco com esta conta aberta.');
    for (const h of hunts.slice(0, 40)) {
      alvoH.appendChild(linha(info(h.nome, `${duracao(h.tempo)} · ${fmt(h.abates)} abates · ${fmt(h.capturas)} capturas${h.bolas ? ` (${Math.round(h.cap * 100)}%)` : ''} · ${fmt(h.shinies)} shinies${h.nocautes ? ` · ${fmt(h.nocautes)} desmaios` : ''}`),
        el('div', 'mc-metricas', `${fmt(h.xph)} XP/h · ${fmt(h.gph)} Coins/h · ${fmt(h.kph)} abates/h`)));
    }

    // custos e lucro
    const alvoC = $('#mc-farm-custos');
    limpar(alvoC);
    const gastos = [...custo.bolas, ...custo.pocoes, ...custo.revives, ...custo.tokens];
    if (!gastos.length) aviso(alvoC, 'Nenhum gasto medido ainda (bolas, poções, revives e tokens de boss).');
    for (const x of gastos) alvoC.appendChild(linha(info(x.nome, `${fmt(x.qtd)} un.${x.unid ? ` × ${fmt(x.unid)} Coins (preço de loja)` : x.semCatalogo ? ' · o preço chega quando a conta entrar no jogo (fica fora do total até lá)' : ' · sem preço em Coins no Market (fica fora do total)'}`), el('b', '', x.unid ? `${fmt(x.custo)} Coins` : '—')));
    if (gastos.length) alvoC.appendChild(linha(info('Lucro líquido da sessão', `${fmt(s.ouro)} de Coins − ${fmt(custo.total)} de gastos`), el('b', '', `${fmt(liquido)} Coins (${fmt(porHora(liquido, s.tempo))}/h)`)));

    // drops raros por hora, e quanto falta para o que 10 fragmentos fabricam
    const alvoD = $('#mc-farm-drops');
    limpar(alvoD);
    atualizarBolsa(farmConta);
    const tem = bolsa[farmConta] ? bolsa[farmConta].itens : null;
    for (const [id, nome, para] of RAROS) {
      const q = Number(s.dropIds[id]) || 0;
      if (!q && !(tem && Number(tem[id]) > 0)) continue;
      const taxaH = s.tempo >= 60000 ? q / (s.tempo / 3600000) : 0;
      const nTem = tem ? Number(tem[id]) || 0 : null;
      const faltam = nTem == null ? null : Math.max(0, 10 - nTem);
      const prazo = faltam == null ? '' : faltam === 0 ? ' · já dá para fabricar' : taxaH > 0 ? ` · faltam ${faltam} para ${para} (≈ ${duracao((faltam / taxaH) * 3600000)} neste ritmo)` : ` · faltam ${faltam} para ${para}`;
      alvoD.appendChild(linha(info(nome, `${fmt(q)} na sessão${taxaH ? ` · ${f2(taxaH)}/h` : ''}${nTem != null ? ` · ${fmt(nTem)} na bolsa` : ''}${prazo}`), el('b', '', fmt(q))));
    }
    const outros = Object.entries(s.drops).sort((a, b) => b[1] - a[1]);
    if (!alvoD.children.length && !outros.length) aviso(alvoD, 'Nenhum drop ainda nesta sessão.');
    for (const [nome, qtd] of outros.slice(0, 60)) alvoD.appendChild(linha(info(nome, s.tempo >= 60000 ? `${f2(qtd / (s.tempo / 3600000))}/h` : ''), el('b', '', fmt(qtd))));
  }
  const f2 = (n) => Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  setInterval(() => { if (visivel('farm')) desenharFarm(); }, 2000);

  // ======================= Hunts e chefes =======================
  const W = window.PokeWiki;
  const TIPOS_DE = new Map((window.POKE_DATA || []).map((r) => [r[0], r[3]]));
  // tipos e fraquezas saem da espécie e da tabela de tipos, não da lista
  const HUNTS = (window.MERCADO_HUNTS || []).map((h) => {
    const tipos = TIPOS_DE.get(h.pid) || [];
    const fracoA = (e) => W.TIPOS.filter((t) => W.efetividade(t, tipos) === e).map((t) => t.toUpperCase());
    return { ...h, out: h.reg === 'Outland', types: tipos.map((t) => t.toUpperCase()), w4x: fracoA(4), w2x: fracoA(2) };
  });
  // Chefes: a lista que o jogo manda à conta (guardada para a próxima vez); sem ela, a da Wiki de 22/12/2026
  const CHAVE_CHEFES = 'pim-chefes-jogo-v1';
  let chefesDoJogo = null;   // { em, chefes }
  try { const s = JSON.parse(localStorage.getItem(CHAVE_CHEFES)); if (s && Array.isArray(s.chefes) && s.chefes.length) chefesDoJogo = s; } catch (_) { /* usa a lista antiga */ }
  let BOSSES = chefesDoJogo ? chefesDoJogo.chefes : (window.MERCADO_BOSSES || []);
  // nível mínimo do treinador de cada região (Wiki, Mapa: 25/10/2026)
  const REGIAO_MIN = { Kanto: 1, Outland: 150, Johto: 200, Hoenn: 500, Sinnoh: 1000, Unova: 5000, Kalos: 10000, Alola: 25000, Galar: 40000, Paldea: 75000 };
  const nivelParaCaçar = (h) => Math.max(h.lvl, REGIAO_MIN[h.reg] || 1);
  const capital = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');
  // XP e ouro do abate saem do nível; o que cai é a pedra de cada tipo, pelo estágio (wiki-regras.js)
  const xpDe = (h) => W.xpPorAbate(h.lvl);
  const ouroDe = (h) => W.ouroPorAbate(h.lvl).total;
  const pedrasDe = (h) => {
    if (!h.types.length) return [];
    const c = h.out ? 0.5 : Number((W.chancePedra(h.pid) * 100).toFixed(2));
    return W.pedrasDosTipos(h.types).map((n) => ({ n, c }));
  };
  const capturaDe = (h) => (h.pid && !h.novo ? W.chanceCaptura(h.out ? 'ultima' : W.degrauCaptura(h.pid), 8) : 0);
  // A base é a Pokedex de 22/12/2026. Quando a conta já mandou a lista de hunts do jogo, o nível e a região vêm dela, e as hunts que a
  // foto não tem entram sem tipos nem pedras. A hunt sem slug na base é achada pelo nome. Se quase nada bate (formato diferente), não mistura.
  function huntsAtuais() {
    const jogo = M.huntsDoJogo();
    if (!jogo.size) return { lista: HUNTS, novas: 0, mudou: 0, jogo: 0, ok: false };
    const chave = (n) => String(n).normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '');
    const porNome = new Map([...jogo].map(([slug, g]) => [chave(g.nome || slug), slug]));
    const vistos = new Set();
    let mudou = 0;
    const lista = HUNTS.map((h) => {
      const slug = jogo.has(h.slug) ? h.slug : porNome.get(chave(h.nome));
      const g = jogo.get(slug);
      if (!g || vistos.has(slug)) return h;
      vistos.add(slug);
      const reg = capital(g.regiao) || h.reg;
      if (g.nivel !== h.lvl || reg !== h.reg) mudou++;
      return { ...h, lvl: g.nivel, reg };
    });
    if (vistos.size < jogo.size * 0.3) return { lista: HUNTS, novas: 0, mudou: 0, jogo: jogo.size, ok: false };
    const novas = [];
    for (const [slug, g] of jogo) {
      if (vistos.has(slug)) continue;
      novas.push({ slug, nome: g.nome || slug, lvl: g.nivel, reg: capital(g.regiao) || '?', types: [], w4x: [], w2x: [], out: g.regiao === 'outland', novo: true });
    }
    return { lista: lista.concat(novas), novas: novas.length, mudou, jogo: jogo.size, ok: true };
  }
  M.huntsDoGuia = () => huntsAtuais().lista;   // a Pokédex usa a mesma lista
  M.chefesDoGuia = () => BOSSES;
  M.nivelParaCacar = (h) => nivelParaCaçar(h);
  const numCampo = (s) => Number(String($(s).value).replace(/\./g, '').replace(',', '.')) || 0;
  // sprite do pokémon da hunt (a hunt nova do jogo sem espécie na base fica com o quadro vazio, para a lista não desalinhar)
  function sprite(pid) {
    const img = el('img', 'mc-sprite'); img.alt = ''; img.loading = 'lazy'; img.decoding = 'async';
    if (pid) img.src = window.pimSprite(pid);
    img.addEventListener('error', () => { img.removeAttribute('src'); });
    return img;
  }
  function desenharHunts() {
    const q = $('#mc-h-busca').value.trim().toLowerCase();
    const reg = $('#mc-h-reg').value;
    const fraq = $('#mc-h-fraq').value;
    const outland = $('#mc-h-outmodo').value === 'so';
    const ocultar = $('#mc-h-outmodo').value === 'ocultar';
    const ordem = $('#mc-h-ordem').value;
    const meu = Math.round(Number(String($('#mc-h-meu').value).replace(/\D/g, '')) || 0);
    const soLiberadas = $('#mc-h-lib').checked && meu > 0;
    // analisador local: o seu ritmo de abates e o multiplicador de XP de agora aplicados a cada hunt
    const kph = numCampo('#mc-h-kph'), mult = numCampo('#mc-h-mult') || 1;
    const base = huntsAtuais();
    const achados = base.lista.filter((h) => (!q || h.nome.toLowerCase().includes(q) || pedrasDe(h).some((d) => d.n.toLowerCase().includes(q)))
      && (!reg || h.reg === reg) && (!fraq || h.w4x.includes(fraq) || h.w2x.includes(fraq)) && (!outland || h.out) && !(ocultar && h.out)
      && (!soLiberadas || nivelParaCaçar(h) <= meu));
    achados.sort((a, b) => (ordem === 'xp' ? xpDe(b) - xpDe(a) : ordem === 'gp' ? ouroDe(b) - ouroDe(a) : a.lvl - b.lvl));
    const fonte = base.ok ? ` · nível e região lidos do jogo (${fmt(base.jogo)} hunts; ${fmt(base.mudou)} diferentes da base, ${fmt(base.novas)} novas sem detalhes)` : base.jogo ? ' · lista do jogo recebida, mas não bate com a base: usando a base do app' : ' · entre numa conta para atualizar níveis e regiões pelo jogo';
    $('#mc-h-contagem').textContent = `${achados.length} hunts${achados.length > 120 ? ' (mostrando as 120 primeiras)' : ''}${meu > 0 ? ` · ${base.lista.filter((h) => nivelParaCaçar(h) <= meu).length} liberadas no nível ${fmt(meu)}` : ''}${fonte}`;
    const alvo = $('#mc-h-lista');
    limpar(alvo);
    if (!achados.length) return aviso(alvo, 'Nenhuma hunt com esses filtros.');
    for (const h of achados.slice(0, 120)) {
      const fr = [h.w4x.length ? `4x: ${h.w4x.map(tipoPt).join(', ')}` : '', h.w2x.length ? `2x: ${h.w2x.map(tipoPt).join(', ')}` : ''].filter(Boolean).join(' · ');
      const dr = pedrasDe(h).map((d) => `${d.n} ${String(d.c).replace('.', ',')}%`).join(', ');
      const cap = capturaDe(h);
      const precisa = nivelParaCaçar(h);
      const trancada = meu > 0 && precisa > meu;
      const detalhe = h.novo ? `${h.reg} (treinador Nv ${fmt(precisa)}+) · hunt nova do jogo: sem os tipos na base` : `${h.reg} (treinador Nv ${fmt(precisa)}+) · ${h.types.map(tipoPt).join('/')} · fraqueza ${fr || '—'}${dr ? ` · pedras: ${dr}` : ''}${cap ? ` · captura com Beast Ball ${f2(cap * 100)}%` : ''}`;
      const ouro = ouroDe(h);
      const est = kph > 0 ? ` · ≈ ${fmt(Math.round(xpDe(h) * kph * mult))} XP/h · ${fmt(Math.round(ouro * kph))} Coins/h` : '';
      const l = linha(
        sprite(h.pid),
        info(`${trancada ? '🔒 ' : ''}${h.nome} · nível ${h.lvl}${h.out ? ' · Outland' : ''}`, detalhe),
        el('div', 'mc-metricas', `${fmt(xpDe(h))} XP · ${fmt(ouro)} Coins${est}`),
      );
      if (trancada) l.classList.add('off');
      alvo.appendChild(l);
    }
  }
  // o ritmo e o multiplicador medidos na conta que vigia (Farm + bônus de XP que o servidor informa)
  function usarRitmoDoFarm() {
    const c = M.contaAtiva();
    const t = c >= 0 && M.farmTaxas ? M.farmTaxas(c) : null;
    const sd = c >= 0 ? M.saldo(c) : null;
    if (t && t.abates > 0) $('#mc-h-kph').value = String(t.abates);
    if (sd && sd.bxpPk) $('#mc-h-mult').value = String(Number(sd.bxpPk.toFixed(4))).replace('.', ',');
    desenharHunts();
  }

  // Lista da Wiki: a chance de cada drop é a de Kanto × a ordem da região (Johto 2, Hoenn 3 … Paldea 9), em fração por vitória
  if (!chefesDoJogo) {
    const item = (itemId, nome, chance) => (r) => ({ itemId, nome, chance: chance * r });
    const TABELA_CHEFE = {
      tm: [item(59194, 'Fragmento de Z-Move', 0.005), item(40530, 'TM AoE Piece', 0.005)],
      mega: [item(70014, 'Fragmento de MEGA Stone', 0.0065), item(70015, 'Fragmento de MEGA Shiny Stone', 0.005)],
      tickets: [item(70090, 'Mystic Ticket', 0.000005), item(70095, 'Safari Ticket', 0.005)],
    };
    BOSSES = BOSSES.map((b, i) => ({ ...b, porPremio: Object.fromEntries(Object.entries(TABELA_CHEFE).map(([p, l]) => [p, l.map((d) => d(Math.floor(i / 3) + 1))])) }));
  }
  // a chance é a da tabela do chefe para o prêmio do dia; 0 = este chefe não solta isso hoje
  const IDS_DROP = { peca: [59194, 40530], mega: [70014], megash: [70015], mystic: [70090], safari: [70095] };
  // O prêmio de cada chefe gira dentro da trinca todo dia às 18:00 (Wiki de 21/11/2026): o de hoje sai da posição dele na trinca, pela mesma
  // conta do jogo. Os drops vêm da tabela do próprio chefe para esse prêmio; numa lista lida antes da virada, sem essa tabela, vêm do chefe
  // da mesma trinca que tinha esse prêmio na leitura (a chance é a da região, igual para os três). W = window.PokeWiki (declarado acima).
  const premioHoje = (b, t = Date.now()) => (b && Number.isFinite(b.posicao) && b.regiao ? W.premioDoChefe(b.posicao, t) : (b && b.premio) || null);
  function dropsNoDia(b, t = Date.now()) {
    if (!b) return [];
    const pr = premioHoje(b, t);
    if (pr && b.porPremio && b.porPremio[pr] && b.porPremio[pr].length) return b.porPremio[pr];
    if (pr && b.premio && pr !== b.premio) {
      const outro = BOSSES.find((x) => x.regiao === b.regiao && x.premio === pr && x.drops && x.drops.length);
      if (outro) return outro.drops;
    }
    return b.drops || [];
  }
  const dropDoJogo = (b, tipo) => dropsNoDia(b).find((d) => IDS_DROP[tipo].includes(d.itemId)) || null;
  const chanceDoDrop = (i, tipo) => {
    const b = BOSSES[i];
    const d = b && dropDoJogo(b, tipo);
    return d ? Number((d.chance * 100).toFixed(6)) : 0;
  };
  // porcentagem com as casas que o número tem (o Mystic Ticket vai a 0,0005%; o fmt comum cortaria para 0,001%)
  const pctTxt = (x) => `${Number(x).toLocaleString('pt-BR', { maximumFractionDigits: 6 })}%`;
  // entradas necessárias para juntar `meta` drops com chance `p` por vitória: aproxima o tempo de espera por uma Gama(meta, 1/p) (Wilson-Hilferty)
  const quantilEntradas = (meta, p, z) => Math.max(meta, Math.ceil(((meta * (1 - 1 / (9 * meta) + z / (3 * Math.sqrt(meta))) ** 3) / p)));
  function calcularChefe() {
    const meta = Math.max(1, Math.round(Number($('#mc-b-meta').value) || 1));
    const p = Math.min(1, Math.max(0.000001, (Number($('#mc-b-chance').value) || 0) / 100));
    const media = Math.ceil(meta / p);
    const sorte = quantilEntradas(meta, p, -0.6745), seguro = quantilEntradas(meta, p, 1.2816);
    // cada entrada gasta 1 Bronze Boss Token; ele cai na Outland (1 em 10.000 abates na Outland 1, multiplicado pelo degrau e pelo loot)
    const pToken = Math.min(1, (W ? W.TOKEN_OUTLAND : 0.0001) * (Number($('#mc-b-out').value) || 1) * ($('#mc-b-loot').checked ? 1.4 : 1));
    const abates = (tokens) => fmt(Math.ceil(tokens / pToken));
    // custo no Mercado: o menor preço do Bronze Boss Token em Coins, se o Catálogo já o leu (id 70000)
    const precoToken = M.menorPreco(70000, 'gold');
    const gp = (tokens) => (precoToken > 0 ? `≈ ${fmt(tokens * precoToken)} Coins no mercado` : 'atualize os preços no Catálogo para ver o custo');
    const grade = $('#mc-b-cartoes');
    limpar(grade);
    grade.append(
      cartao('Média esperada', `≈ ${fmt(media)} Tokens`, gp(media)),
      cartao('Com sorte (25%)', `≈ ${fmt(sorte)} Tokens`, '25% dos mais sortudos'),
      cartao('Margem segura (90%)', `≈ ${fmt(seguro)} Tokens`, 'supera o azar estatístico'),
      cartao('Abates na Outland', `≈ ${abates(media)}`, 'para juntar os tokens da média'),
    );
    $('#mc-b-resultado').textContent = `Para ${fmt(meta)} drop${meta > 1 ? 's' : ''} com ${pctTxt(p * 100)} por vitória (cada entrada gasta 1 Bronze Boss Token). Para juntar os tokens da margem segura na Outland escolhida: cerca de ${abates(seguro)} abates. Valores aproximados.`;
  }
  function chefeAtual() { return BOSSES.findIndex((x) => x.k === $('#mc-b-chefe').value); }
  function chanceDoChefeNaTela() {
    const i = chefeAtual();
    if (i >= 0) $('#mc-b-chance').value = String(chanceDoDrop(i, $('#mc-b-drop').value));
    calcularChefe();
  }
  const NOME_DROP = { peca: null, mega: 'Fragmento de Mega Stone', megash: 'Fragmento de Mega Shiny Stone', mystic: 'Mystic Ticket', safari: 'Safari Ticket' };
  const PREMIO_CHEFE = { tm: 'Prêmio: Fragmentos de Z-Move e de TM AoE', mega: 'Prêmio: Fragmentos de Mega Stone e de Mega Stone Shiny', tickets: 'Prêmio: Mystic Ticket e Safari Ticket' };
  const regiaoTxt = (r) => String(r || '').replace(/^./, (c) => c.toUpperCase());
  function preencherChefes() {
    const sel = $('#mc-b-chefe');
    const antes = sel.value;
    limpar(sel);
    for (const b of BOSSES) { const o = el('option', '', `${b.n} (nível ${fmt(b.lvl)}${b.regiao ? `, ${regiaoTxt(b.regiao)}` : ''})`); o.value = b.k; sel.appendChild(o); }
    if (BOSSES.some((b) => b.k === antes)) sel.value = antes;
    $('#mc-b-titulo').textContent = `${fmt(BOSSES.length)} ${chefesDoJogo ? `com arena, lidos do jogo em ${new Date(chefesDoJogo.em).toLocaleDateString('pt-BR')}` : 'da Wiki de 22/12/2026'}`;
  }
  M.ouvir('bosses', (_conta, d) => {
    if (!Array.isArray(d.chefes) || !d.chefes.length) return;
    chefesDoJogo = { em: Date.now(), chefes: d.chefes.slice().sort((a, b) => a.lvl - b.lvl || a.posicao - b.posicao || a.n.localeCompare(b.n)) };
    BOSSES = chefesDoJogo.chefes;
    try { localStorage.setItem(CHAVE_CHEFES, JSON.stringify(chefesDoJogo)); } catch (_) { /* fica só nesta sessão */ }
    preencherChefes();
    desenharChefes();
  });
  function desenharChefes() {
    const alvo = $('#mc-b-lista');
    limpar(alvo);
    BOSSES.forEach((b, i) => {
      const card = el('div', 'card mc-boss');
      const topo = el('div', 'mc-boss-topo');
      const img = el('img', 'mc-boss-img'); img.alt = ''; img.src = window.pimSprite(b.pid); img.loading = 'lazy';
      img.addEventListener('error', () => { img.style.visibility = 'hidden'; });
      const nome = el('div', 'mc-boss-nome');
      nome.append(el('b', '', b.n), el('small', 'lv-muted',
        `${b.regiao ? `${regiaoTxt(b.regiao)} · ` : ''}luta no Nv ${fmt(b.lvl)} · treinador Nv ${fmt(b.nvTreinador || b.lvl)}+`));
      const tipos = el('div', 'mc-boss-tipos');
      for (const t of [b.t1, b.t2].filter(Boolean)) tipos.appendChild(el('span', 'chip', tipoPt(t)));
      topo.append(img, nome, tipos);
      const custo = el('div', 'mc-boss-linha');
      custo.append(el('span', 'lv-muted', 'Custo por entrada'), el('b', '', b.entrada ? `${fmt(b.entrada.qtd)}× ${b.entrada.nome || M.nomeItem(b.entrada.itemId)}` : '1× Bronze Boss Token'));
      const drops = el('div', 'mc-boss-drops');
      drops.appendChild(el('small', 'lv-muted', `${PREMIO_CHEFE[premioHoje(b)] || 'Drops'} hoje · chance por vitória`));
      for (const d of dropsNoDia(b).slice().sort((x, y) => y.chance - x.chance)) {
        const l = el('div', 'mc-boss-linha');
        l.append(el('span', '', d.nome || M.nomeItem(d.itemId)), el('b', '', pctTxt(Number((d.chance * 100).toFixed(6)))));
        drops.appendChild(l);
      }
      // a virada das 18:00: o que este chefe dá a seguir
      if (Number.isFinite(b.posicao) && b.regiao) {
        const vira = W.proximaRotacao();
        const amanha = premioHoje(b, vira + 60000);
        const quando = new Date(vira).toLocaleString('pt-BR', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
        drops.appendChild(el('small', 'lv-muted mc-boss-rot', `A partir de ${quando}: ${(PREMIO_CHEFE[amanha] || '').replace(/^Prêmio: /, '')}`));
      }
      const sim = botao('Simular tokens deste chefe', 'Leva este chefe e o drop escolhido para a calculadora', () => {
        $('#mc-b-chefe').value = b.k;
        chanceDoChefeNaTela();
        $('#mc-h-sub').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      card.append(topo, custo, drops, sim);
      alvo.appendChild(card);
    });
  }
  // ---------------- ligações ----------------
  function iniciar() {
    // catálogo
    const cats = $('#mc-cat');
    for (const [id, nome] of CATS) {
      const b = botao(nome, '', () => { cat.cat = id; escolher(cats, b); desenharCatalogo(); }, id === 'all' ? 'on' : '');
      b.setAttribute('aria-pressed', String(id === 'all'));
      cats.appendChild(b);
    }
    $('#mc-cat-busca').addEventListener('input', (e) => { cat.busca = e.target.value; desenharCatalogo(); });
    $('#mc-cat-atualizar').addEventListener('click', atualizarCatalogo);
    M.aoAbrir('catalogo', () => { desenharCatalogo(); if (!M.resumo().em) atualizarCatalogo(); });
    // meus anúncios
    $('#mc-meus-atualizar').addEventListener('click', atualizarMeus);
    M.aoAbrir('meus', () => { desenharMeus(); atualizarMeus(); });
    $('#mc-meus-avisar').checked = pensao.avisar;
    $('#mc-meus-horas').value = String(pensao.horas);
    $('#mc-meus-avisar').addEventListener('change', (e) => { pensao.avisar = e.target.checked; salvarPensao(); });
    $('#mc-meus-horas').addEventListener('change', (e) => { pensao.horas = Number(e.target.value); salvarPensao(); });
    // farm
    const ordens = $('#mc-farm-ordem');
    ordens.querySelectorAll('button').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.classList.contains('on')));
      b.addEventListener('click', () => { farmOrdem = b.dataset.o; escolher(ordens, b); desenharFarm(); });
    });
    // zerar: some na hora, com "Desfazer" por alguns segundos (sem caixa de confirmação)
    $('#mc-farm-zerar').addEventListener('click', () => {
      const c = farmConta, antes = F.sessao[c];
      F.sessao[c] = sessaoVazia(); salvarFarm(); desenharFarm();
      window.pimDesfazer(`Sessão de ${M.nomeConta(c)} zerada`, () => { F.sessao[c] = antes; salvarFarm(); desenharFarm(); });
    });
    $('#mc-farm-zerar-hunts').addEventListener('click', () => {
      const c = farmConta, antes = F.hunts[c];
      F.hunts[c] = {}; salvarFarm(); desenharFarm();
      window.pimDesfazer(`Rendimento por hunt de ${M.nomeConta(c)} zerado`, () => { F.hunts[c] = antes; salvarFarm(); desenharFarm(); });
    });
    M.aoAbrir('farm', () => { const c = M.contaAtiva(); if (c >= 0) farmConta = c; desenharFarm(); });
    // hunts e chefes
    const tipos = [...new Set(HUNTS.flatMap((h) => h.w4x.concat(h.w2x)))].sort((a, b) => tipoPt(a).localeCompare(tipoPt(b)));
    for (const t of tipos) { const o = el('option', '', tipoPt(t)); o.value = t; $('#mc-h-fraq').appendChild(o); }
    ['#mc-h-busca', '#mc-h-reg','#mc-h-fraq', '#mc-h-ordem', '#mc-h-outmodo', '#mc-h-meu', '#mc-h-lib', '#mc-h-kph', '#mc-h-mult'].forEach((s) => $(s).addEventListener('input', desenharHunts));
    $('#mc-h-farm').addEventListener('click', usarRitmoDoFarm);
    // Outland na lista: mostrar, só Outland ou ocultar (o "ocultar" fica lembrado neste computador)
    try { if (localStorage.getItem('pim-ocultar-outland') === '1') $('#mc-h-outmodo').value = 'ocultar'; } catch (_) { /* sem armazenamento */ }
    $('#mc-h-outmodo').addEventListener('change', (e) => {
      try { localStorage.setItem('pim-ocultar-outland', e.target.value === 'ocultar' ? '1' : '0'); } catch (_) { /* sem armazenamento */ }
    });
    // as 40 Outlands da Wiki de 21/11/2026 no seletor da calculadora de tokens (o valor é o multiplicador do degrau)
    if (W && W.OUTLANDS) {
      const selOut = $('#mc-b-out');
      limpar(selOut);
      for (const [n, lv, x] of W.OUTLANDS) { const o = el('option', '', `${n} · Nv ${fmt(lv)} (×${x.toLocaleString('pt-BR')})`); o.value = String(x); selOut.appendChild(o); }
    }
    preencherChefes();
    $('#mc-b-chefe').addEventListener('change', chanceDoChefeNaTela);
    $('#mc-b-drop').addEventListener('change', chanceDoChefeNaTela);
    ['#mc-b-meta', '#mc-b-chance', '#mc-b-out', '#mc-b-loot'].forEach((s) => $(s).addEventListener('input', calcularChefe));
    $('#mc-b-out').addEventListener('change', calcularChefe);
    $('#mc-b-loot').addEventListener('change', calcularChefe);
    chanceDoChefeNaTela();
    M.aoAbrir('hunts', () => { desenharHunts(); desenharChefes(); calcularChefe(); });
    M.ouvir('hunts', () => { if (visivel('hunts')) desenharHunts(); });
    // sub-abas: criaturas e hunts / chefes e bosses diários (a de chefes pede o preço do token ao mercado uma vez, para estimar o custo)
    document.querySelectorAll('#mc-h-sub button').forEach((b) => b.addEventListener('click', () => {
      document.querySelectorAll('#mc-h-sub button').forEach((x) => x.classList.toggle('on', x === b));
      document.querySelectorAll('.mc-aba[data-aba="hunts"] > [data-sub]').forEach((s) => { s.hidden = s.dataset.sub !== b.dataset.sub; });
      if (b.dataset.sub === 'chefes') { const c = M.contaAtiva(); if (c >= 0 && !M.resumo().em) M.pedir(c, { tipo: 'resumo' }); desenharChefes(); calcularChefe(); }
    }));
    M.ouvir('resumo', () => { if (visivel('hunts')) calcularChefe(); });
  }
  iniciar();
})();

