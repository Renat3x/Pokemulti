// Aba Mercado: avisa quando aparece, no mercado do jogo, uma oferta dentro da meta que você definiu (preço máximo de um item,
// ou um pokémon por espécie / shiny / faixas de nível, potência, qualidade, nota, BST e IVs). SÓ CONSULTA: o app nunca compra, vende, cancela nem oferece nada.
// As ofertas vêm do webview da conta escolhida (webview-preload.js), que lê o que o próprio jogo recebe e, a cada intervalo,
// faz as mesmas três consultas de leitura da tela do mercado dele. Metas e avisos ficam só neste computador (localStorage).
(() => {
  'use strict';
  const CHAVE = 'pim-mercado-v1';
  const MAX_METAS = 40;
  const MAX_ACHADOS = 60;
  const MAX_VISTOS = 400;
  const ESPACO_PEDIDOS_MS = 700;   // intervalo entre uma consulta e outra ao jogo
  const MAX_DETALHES = 6;          // itens consultados em detalhe por varredura
  const PAUSA_MS = 3 * 60 * 1000;  // depois de "Ir para o jogo", o monitor espera para não mexer na tela do mercado do jogo
  const $ = (s) => document.querySelector(s);
  const NOME_ITEM = new Map((window.MERCADO_ITENS || []).map(([id, nome]) => [id, nome]));   // [id, nome, categoria]
  const PRECO_BOLA = new Map();     // id da pokébola → { nome, preco em ouro } (catálogo de bolas do welcome)
  let HUNTS_JOGO = new Map();       // slug → { nome, nivel, regiao }: as hunts como o jogo as lista hoje
  const saldos = [null, null, null, null];   // último saldo/bônus lido de cada conta
  const NOMES_DO_JOGO = new Map();   // nomes que o próprio jogo informa (itens que a lista embutida ainda não tem)
  const MOEDA = { gold: 'Coins', orb: 'Gemas' };
  const fmt = (n) => Number(n).toLocaleString('pt-BR');
  // itens que o Mercado da Comunidade deixou de aceitar (Wiki de 30/10/2026): uma meta antiga para eles nunca vai bater
  const FORA_DO_MERCADO = new Map([[999999, 'Diamantes'], [5, 'Beast Ball'], [70060, 'Founder Box'], [70061, 'Co-Founder Box'], [40575, 'AoE TM Disk'],
    ...[...Array(17)].map((_, i) => [59200 + i, 'Disco de Z-Move']), [59247, 'Disco de Z-Move'], ...[...Array(18)].map((_, i) => [70020 + i, 'Shiny Stone'])]);
  const nomeItem = (id) => NOME_ITEM.get(id) || NOMES_DO_JOGO.get(id) || FORA_DO_MERCADO.get(id) || `Item #${id}`;
  const ESCALAS = [
    { v: 1, um: '', varios: '' }, { v: 1e3, um: 'mil', varios: 'mil' }, { v: 1e6, um: 'milhão', varios: 'milhões' },
    { v: 1e9, um: 'bilhão', varios: 'bilhões' }, { v: 1e12, um: 'trilhão', varios: 'trilhões' },
  ];
  // 1200000 -> "1,2 milhão"; 50000 -> "50 mil"; abaixo de mil devolve o próprio número
  const abreviar = (n) => {
    const e = ESCALAS.slice().reverse().find((x) => n >= x.v);
    if (!e || e.v === 1) return fmt(n);
    const q = Math.round((n / e.v) * 100) / 100;
    return `${fmt(q)} ${q === 1 ? e.um : e.varios}`;
  };

  // ---------------- estado salvo ----------------
  const num = (x, min, max, padrao) => { const n = Number(x); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : padrao; };
  // faixas mín./máx. de uma meta de pokémon, as mesmas do filtro do Mercado do jogo: [chave, nome, menor, maior, aceita decimal, é IV]
  const FAIXAS = [
    ['nivel', 'Nível', 1, 1e6], ['pot', 'Potência', 1, 5], ['q', 'Qualidade', 0, 10, true], ['nota', 'Nota', 0, 10, true], ['bst', 'BST', 1, 1e5],
    ['hp', 'HP', 1, 32, false, true], ['atk', 'ATK', 1, 32, false, true], ['def', 'DEF', 1, 32, false, true],
    ['spAtk', 'SP.ATK', 1, 32, false, true], ['spDef', 'SP.DEF', 1, 32, false, true], ['speed', 'SPD', 1, 32, false, true],
  ];
  // só as faixas com algum limite: { nivel: [100, null] } = nível 100 ou mais
  function faixasValidas(m) {
    // metas salvas antes das faixas tinham só a potência e a nota mínimas
    const f = m.faixas && typeof m.faixas === 'object' ? m.faixas : { pot: [m.pot > 1 ? m.pot : null, null], nota: [m.nota > 0 ? m.nota : null, null] };
    const out = {};
    for (const [k, , min, max, decimal] of FAIXAS) {
      const par = [0, 1].map((i) => {
        const v = Array.isArray(f[k]) && f[k][i] != null ? num(f[k][i], min, max, null) : null;
        return v === null || decimal ? v : Math.round(v);
      });
      if (par[0] !== null || par[1] !== null) out[k] = par;
    }
    return out;
  }
  // sem o dado no anúncio não há como conferir a faixa: não avisa
  const naFaixa = (v, [min, max]) => v > 0 && (min === null || v >= min) && (max === null || v <= max);
  const valorDaFaixa = (o, k) => ({ nivel: o.level, pot: o.potencia, q: o.q, nota: o.nota, bst: o.bst })[k] ?? (o.ivs && o.ivs[k]);
  const nasFaixas = (m, o) => Object.entries(m.faixas).every(([k, par]) => naFaixa(valorDaFaixa(o, k), par));
  function metaValida(m) {
    if (!m || typeof m !== 'object' || !['item', 'pokemon'].includes(m.tipo) || !['gold', 'orb'].includes(m.moeda)) return null;
    const max = m.max ? Math.round(num(m.max, 1, 1e12, 0)) : 0;
    const desconto = m.tipo === 'pokemon' ? Math.round(num(m.desconto, 0, 90, 0)) : 0;   // só avisa a partir de X% abaixo do mercado
    if (!max && !desconto) return null;   // com desconto, o preço máximo é opcional (0 = sem teto)
    const meta = { id: String(m.id || '').slice(0, 20) || Math.random().toString(36).slice(2, 10), tipo: m.tipo, moeda: m.moeda, max, ativa: m.ativa !== false };
    if (m.tipo === 'item') {
      meta.itemId = Math.round(num(m.itemId, 1, 1e9, 0));
      if (!meta.itemId) return null;
      meta.qtd = Math.round(num(m.qtd, 1, 1e9, 1));
    } else {
      meta.especie = String(m.especie || '').trim().toLowerCase().slice(0, 40);
      meta.shiny = m.shiny === true;
      meta.semOutland = m.semOutland === true;
      meta.faixas = faixasValidas(m);
      if (desconto) meta.desconto = desconto;
    }
    return meta;
  }
  function carregar() {
    let s = {};
    try { s = JSON.parse(localStorage.getItem(CHAVE)) || {}; } catch (_) { /* começa do zero */ }
    return {
      conta: Math.round(num(s.conta, 0, 3, 0)),
      // anúncio novo (e o de preço mudado) fica 2 min retido: a cada 30 s o app já vê todos bem antes de liberarem. Os 8 s de antes viram 15.
      intervalo: [15, 30, 60].includes(s.intervalo) ? s.intervalo : s.intervalo === 8 ? 15 : 30,
      som: s.som !== false,
      ligado: s.ligado !== false,
      // com o Mercado da Comunidade aberto no jogo da conta que vigia, o monitor não consulta (a resposta redesenharia a lista do jogo)
      respeitar: s.respeitar !== false,
      metas: (Array.isArray(s.metas) ? s.metas : []).map(metaValida).filter(Boolean).slice(0, MAX_METAS),
      achados: (Array.isArray(s.achados) ? s.achados : []).filter((a) => a && typeof a.texto === 'string').slice(0, MAX_ACHADOS),
      vistos: (Array.isArray(s.vistos) ? s.vistos : []).filter(Number.isFinite).slice(-MAX_VISTOS),
    };
  }
  const S = carregar();
  const vistos = new Set(S.vistos);
  const salvar = () => {
    S.vistos = [...vistos].slice(-MAX_VISTOS);
    try { localStorage.setItem(CHAVE, JSON.stringify(S)); } catch (_) { /* sem espaço: segue sem salvar */ }
  };

  // ---------------- consultas ao jogo ----------------
  const refConta = (i) => (typeof cells !== 'undefined' && cells[i] && cells[i].wv ? cells[i] : null);
  // "jogando" = conectada ao jogo (o mesmo estado dos chips do Jogo); uma conta aberta na tela de login não responde às consultas
  const jogando = (i) => { const r = refConta(i); return !!(r && r.estado && r.estado.dataset.estado === 'ativa'); };
  const algumaJogando = () => [0, 1, 2, 3].some(jogando);
  // a escolhida, se está jogando; senão outra que esteja; senão qualquer conta aberta
  function contaAtiva() {
    if (jogando(S.conta)) return S.conta;
    for (let i = 0; i < 4; i++) if (jogando(i)) return i;
    if (refConta(S.conta)) return S.conta;
    for (let i = 0; i < 4; i++) if (refConta(i)) return i;
    return -1;
  }
  // estado vazio das seções que leem o jogo: diz o que falta e leva ao Jogo
  function semConta(alvo, texto, sprite = 52) {
    limpar(alvo);
    const caixa = el('div', 'vazio-cena vazio-bloco');
    const img = el('img', 'vazio-sprite'); img.alt = ''; img.src = `assets/sprites/${sprite}.png`;
    const ir = el('button', 'btn pr', 'Ir para o Jogo'); ir.type = 'button';
    ir.addEventListener('click', () => { if (typeof window.livesSetView === 'function') window.livesSetView('pokeidle'); });
    const acoes = el('div', 'vazio-acoes'); acoes.appendChild(ir);
    caixa.append(img, el('h2', '', 'Precisa de uma conta jogando'), el('p', '', texto), acoes);
    alvo.appendChild(caixa);
  }
  let fila = [];
  let drenando = false;
  let semConexao = false;
  let ultimaVarredura = 0;
  let resumo = { em: 0, mapa: {} };
  let pausadoAte = 0;
  let mercadoDoJogoAberto = null;   // { conta, em }: a conta recusou uma consulta do monitor porque o Mercado do jogo estava aberto
  let rodizio = 0;   // posição do rodízio das consultas quando passam do limite por varredura
  let ultimoErro = null;   // última recusa do servidor a uma consulta (mostrada por 1 minuto)

  // `manual`: pedido de um clique seu (catálogo, meus anúncios...); a varredura automática não o descarta
  function pedir(conta, pedido, manual = false) {
    fila.push({ conta, pedido, manual });
    if (!drenando) { drenando = true; setTimeout(drenar, 0); }
  }
  async function drenar() {
    const item = fila.shift();
    if (!item) { drenando = false; return; }
    const ref = refConta(item.conta);
    if (ref) {
      try {
        // as consultas do monitor (não as de um clique seu) esperam se o Mercado do jogo estiver aberto nesta conta: a conta recusa e avisa
        const opcoes = { naoAtrapalhar: !item.manual && S.respeitar };
        const ok = await ref.wv.executeJavaScript(`window.__pimMercadoPedir ? window.__pimMercadoPedir(${JSON.stringify(item.pedido)}, ${JSON.stringify(opcoes)}) : false`);
        if (ok === 'mercado-aberto') {
          mercadoDoJogoAberto = { conta: item.conta, em: Date.now() };
          fila = fila.filter((x) => x.manual || x.conta !== item.conta);   // o resto desta varredura também espera
          desenharEstado();
        } else {
          if (!item.manual && mercadoDoJogoAberto && mercadoDoJogoAberto.conta === item.conta) { mercadoDoJogoAberto = null; desenharEstado(); }
          semConexao = !ok;
        }
      } catch (_) { semConexao = true; }
    }
    setTimeout(drenar, ESPACO_PEDIDOS_MS);
  }

  function varrer() {
    const conta = contaAtiva();
    const ativas = S.metas.filter((m) => m.ativa);
    if (!S.ligado || !ativas.length || conta < 0 || Date.now() < pausadoAte) { desenharEstado(); return; }
    fila = fila.filter((x) => x.manual);
    ultimaVarredura = Date.now();
    if (ativas.some((m) => m.tipo === 'item')) pedir(conta, { tipo: 'resumo' });
    const pokes = ativas.filter((m) => m.tipo === 'pokemon');
    const moedasPoke = [...new Set(pokes.map((m) => m.moeda))];
    if (moedasPoke.length) {
      // pedidos únicos: a lista geral (mais recentes e menor preço) e, por meta, o filtro do servidor (espécie, shiny, faixas)
      const pedidos = new Map();
      const add = (p) => pedidos.set(JSON.stringify(p), p);
      add({ tipo: 'pokemon', ordem: 'recentes', moeda: '' });
      for (const moeda of moedasPoke) add({ tipo: 'pokemon', ordem: 'menor_preco', moeda });
      for (const m of pokes) {
        // meta com desconto: a boa oferta pode não estar entre as mais baratas, então olha também as mais recentes com os mesmos filtros.
        // As vendas da espécie são postas em dia antes (de 30 em 30 min, na fila lenta da aba Preços).
        if (m.desconto) {
          add({ tipo: 'pokemon', ordem: 'recentes', moeda: m.moeda, busca: m.especie, soShiny: m.shiny, semOutland: m.semOutland, faixas: m.faixas });
          if (m.especie && window.MercadoPrecos && algumaJogando() && !(S.respeitar && mercadoDoJogoAberto)) window.MercadoPrecos.sincronizar(m.especie, m.moeda, m.shiny).catch(() => {});
        }
        // com faixas, um pedido só com todos os filtros da meta: a primeira página já traz os mais baratos que servem
        if (Object.keys(m.faixas).length) {
          add({ tipo: 'pokemon', ordem: 'menor_preco', moeda: m.moeda, busca: m.especie, soShiny: m.shiny, semOutland: m.semOutland, faixas: m.faixas });
          continue;
        }
        if (m.especie) add({ tipo: 'pokemon', ordem: 'menor_preco', moeda: m.moeda, busca: m.especie });
        if (m.shiny) add({ tipo: 'pokemon', ordem: 'menor_preco', moeda: m.moeda, soShiny: true });
        // o próprio servidor tira os pokémon de Outland (#2001+) da lista, para eles não ocuparem as páginas que a consulta lê
        if (m.semOutland) { add({ tipo: 'pokemon', ordem: 'menor_preco', moeda: m.moeda, semOutland: true }); add({ tipo: 'pokemon', ordem: 'recentes', moeda: m.moeda, semOutland: true }); }
      }
      // no máximo 10 consultas por varredura; se houver mais, o conjunto gira (cada varredura pega as próximas), e nenhuma meta fica sem consulta
      const todos = [...pedidos.values()];
      let escolhidos = todos;
      if (todos.length > 10) { const ini = rodizio % todos.length; escolhidos = Array.from({ length: 10 }, (_, k) => todos[(ini + k) % todos.length]); rodizio += 10; }
      for (const p of escolhidos) pedir(conta, p);
    }
    desenharEstado();
  }

  // ---------------- o que chegou do jogo ----------------
  const MENOR = { gold: 'minGold', orb: 'minOrb' };   // campos do resumo do catálogo do jogo
  const menorPreco = (itemId, moeda) => { const r = resumo.mapa[itemId]; return r ? Number(r[MENOR[moeda]]) || 0 : 0; };
  // Histórico de menor preço por item (só neste computador): um ponto quando o preço muda (no mínimo 10 min depois do anterior)
  // ou a cada 2 h; guarda 7 dias. Alimentado por toda leitura do resumo do catálogo.
  const CHAVE_H = 'pim-mercado-hist-v1';
  const SETE_DIAS = 7 * 24 * 3600 * 1000;
  const MAX_PONTOS = 150;
  let hist = {};
  try { hist = JSON.parse(localStorage.getItem(CHAVE_H)) || {}; } catch (_) { hist = {}; }
  // a gravação é adiada e agrupada (o histórico todo é um JSON grande: não vai ao disco a cada varredura)
  let histTimer = null;
  const gravarHist = () => { clearTimeout(histTimer); histTimer = null; try { localStorage.setItem(CHAVE_H, JSON.stringify(hist)); } catch (_) { /* sem espaço: segue sem salvar */ } };
  window.addEventListener('beforeunload', () => { if (histTimer) gravarHist(); });
  function registrarHistorico(mapa) {
    const agora = Date.now();
    for (const id of Object.keys(mapa)) {
      for (const moeda of ['gold', 'orb']) {
        const p = Number(mapa[id][MENOR[moeda]]) || 0;
        if (!(p > 0)) continue;
        const h = hist[id] = hist[id] || {};
        const serie = h[moeda] = (Array.isArray(h[moeda]) ? h[moeda] : []).filter((x) => agora - x[0] < SETE_DIAS);
        const ult = serie[serie.length - 1];
        if (!ult || (ult[1] !== p && agora - ult[0] >= 10 * 60 * 1000) || agora - ult[0] >= 2 * 3600 * 1000) serie.push([agora, p]);
        if (serie.length > MAX_PONTOS) serie.splice(0, serie.length - MAX_PONTOS);
      }
    }
    // itens que saíram do catálogo e não têm mais ponto dos últimos 7 dias são esquecidos
    for (const id of Object.keys(hist)) {
      if (id in mapa) continue;
      const vivo = ['gold', 'orb'].some((m) => (hist[id][m] || []).some((x) => agora - x[0] < SETE_DIAS));
      if (!vivo) delete hist[id];
    }
    if (!histTimer) histTimer = setTimeout(gravarHist, 60000);
  }
  // resumo da série dos últimos 7 dias: menor, mediana PONDERADA PELO TEMPO (cada preço pesa quanto tempo valeu), atual e variação
  function historico(itemId, moeda) {
    const agora = Date.now();
    const serie = ((hist[itemId] || {})[moeda] || []).filter((x) => agora - x[0] < SETE_DIAS);
    if (!serie.length) return null;
    const precos = serie.map((x) => x[1]).sort((a, b) => a - b);
    const pesos = serie.map((x, i) => ({ p: x[1], w: Math.max(1, (i + 1 < serie.length ? serie[i + 1][0] : agora) - x[0]) })).sort((a, b) => a.p - b.p);
    const total = pesos.reduce((s, x) => s + x.w, 0);
    let acum = 0, mediana = pesos[pesos.length - 1].p;
    for (const x of pesos) { acum += x.w; if (acum >= total / 2) { mediana = x.p; break; } }
    const atual = serie[serie.length - 1][1];
    const dias = (agora - serie[0][0]) / 86400000;
    return { serie, n: serie.length, min: precos[0], max: precos[precos.length - 1], mediana, atual, dias, queda: serie.length >= 4 && atual <= mediana * 0.75 };
  }
  // Aviso de queda forte nas metas de item: o menor preço de agora está 25% ou mais abaixo da mediana de 7 dias (mín. 4 pontos).
  // Repete só depois de 6 h ou se cair mais 10% abaixo do preço já avisado; o que já foi avisado fica guardado (reiniciar o app não repete).
  const CHAVE_QUEDAS = 'pim-mercado-quedas-v1';
  const quedaAvisada = new Map();
  try { for (const [k, v] of Object.entries(JSON.parse(localStorage.getItem(CHAVE_QUEDAS)) || {})) if (v && Number.isFinite(v.t) && Number.isFinite(v.p)) quedaAvisada.set(k, v); } catch (_) { /* recomeça */ }
  const gravarQuedas = () => { try { localStorage.setItem(CHAVE_QUEDAS, JSON.stringify(Object.fromEntries(quedaAvisada))); } catch (_) { /* sem espaço */ } };
  function avaliarQuedas() {
    const novos = [];
    for (const m of S.metas) {
      if (!m.ativa || m.tipo !== 'item') continue;
      const h = historico(m.itemId, m.moeda);
      const p = menorPreco(m.itemId, m.moeda);
      if (!h || h.n < 4 || !(p > 0) || p > h.mediana * 0.75) continue;
      const chave = `${m.itemId}:${m.moeda}`;
      const antes = quedaAvisada.get(chave);
      if (antes && Date.now() - antes.t < 6 * 3600 * 1000 && p > antes.p * 0.9) continue;
      quedaAvisada.set(chave, { t: Date.now(), p });
      const pct = Math.round((1 - p / h.mediana) * 100);
      novos.push({ t: Date.now(), conta: Math.max(0, contaAtiva()), oferta: 0, queda: true, meta: nomeItem(m.itemId),
        texto: `Queda forte: ${nomeItem(m.itemId)} a ${fmt(p)} ${MOEDA[m.moeda]} (${pct}% abaixo da mediana de 7 dias, ${fmt(h.mediana)})` });
    }
    if (!novos.length) return;
    gravarQuedas();
    S.achados = novos.concat(S.achados).slice(0, MAX_ACHADOS);
    salvar();
    avisar(novos);
    desenharAchados();
  }  const ouvintes = {};   // as outras seções (catálogo, meus anúncios, farm...) assinam por tipo de mensagem
  const ouvir = (tipo, fn) => { (ouvintes[tipo] = ouvintes[tipo] || []).push(fn); };
  window.mercadoReceber = (conta, dados) => {
    if (!dados || typeof dados !== 'object') return;
    if (dados.tipo === 'saldo' && Number.isFinite(dados.offset)) offsets[conta] = dados.offset;
    if (dados.tipo === 'saldo') saldos[conta] = dados;
    if (dados.tipo === 'bolas' && dados.bolas && typeof dados.bolas === 'object') for (const [id, b] of Object.entries(dados.bolas)) PRECO_BOLA.set(Number(id), b);
    if (dados.tipo === 'hunts' && Array.isArray(dados.hunts)) HUNTS_JOGO = new Map(dados.hunts.map((h) => [h.slug, h]));
    if (dados.tipo === 'nomes' && dados.itens && typeof dados.itens === 'object') {
      for (const [id, nome] of Object.entries(dados.itens)) if (typeof nome === 'string' && !NOME_ITEM.has(Number(id))) NOMES_DO_JOGO.set(Number(id), nome);
    }
    if (dados.tipo === 'resumo' && dados.resumo && typeof dados.resumo === 'object') {
      resumo = { em: Date.now(), mapa: dados.resumo };
      registrarHistorico(dados.resumo);
      avaliarQuedas();
      // só detalha (pede a lista de vendedores) os itens cujo menor preço já está dentro da meta
      const ativa = contaAtiva();
      let n = 0;
      for (const m of S.metas) {
        if (!m.ativa || m.tipo !== 'item' || n >= MAX_DETALHES || ativa < 0) continue;
        const menor = menorPreco(m.itemId, m.moeda);
        if (menor > 0 && menor <= m.max) { pedir(ativa, { tipo: 'item', itemId: m.itemId, moeda: m.moeda }); n++; }
      }
      desenharMetas();
    } else if (dados.tipo === 'ofertas' && Array.isArray(dados.ofertas)) {
      avaliar(conta, dados.ofertas);
    }
    if (dados.tipo === 'erro' && dados.msg) { ultimoErro = { msg: dados.msg, t: Date.now() }; desenharEstado(); }
    for (const fn of ouvintes[dados.tipo] || []) { try { fn(conta, dados); } catch (_) { /* uma seção com erro não derruba as outras */ } }
  };

  // pokémon de Outland: espécies do catálogo #2001 em diante (e as variantes "Ancient" e "Furious", que nunca existem fora dela)
  const ehOutland = (o) => (o.especie >= 2001 && o.especie < 3000) || /^(ancient|furious) /i.test(o.poke || '');   // #2001 a #2999; as Megas são #3000+ e NÃO são Outland
  function casa(m, o) {
    if (!o || o.moeda !== m.moeda || !(o.preco > 0) || (m.max && o.preco > m.max)) return false;
    if (m.tipo === 'item') return !o.poke && o.itemId === m.itemId && o.qtd >= m.qtd;
    if (m.semOutland && ehOutland(o)) return false;
    return !!o.poke && (!m.especie || o.poke.toLowerCase().includes(m.especie)) && (!m.shiny || o.shiny) && nasFaixas(m, o);
  }
  // a meta com desconto só vale com o veredito calculado: sem vendas para comparar, a oferta espera (não conta como vista)
  const temDesconto = (m, v) => !m.desconto || (!!v && v.pct !== null && v.pct >= m.desconto);
  const precoVeredito = (v, moeda) => (v.tipo === 'sem' ? '' : ` · ${explicarVeredito(v, moeda)}`);
  function explicarVeredito(v, moeda) {
    if (v.tipo === 'sem') return 'Ainda não há vendas parecidas suficientes para comparar o preço';
    const quanto = v.pct < -100 ? `${fmt(Math.round((1 - v.pct / 100) * 10) / 10)} vezes o preço do mercado` : v.pct ? `${Math.abs(v.pct)}% ${v.pct > 0 ? 'abaixo' : 'acima'} do mercado` : v.grupos ? 'esta espécie vende em dois preços bem diferentes' : 'no preço do mercado';
    return `${quanto} (${v.grupos ? (v.tipo === 'caro' ? 'grupo mais caro: ' : 'grupo mais barato: ') : ''}${fmt(v.ref)} ${MOEDA[moeda]}, ${fmt(v.vendas)} vendas)`;
  }
  // relógio do servidor de cada conta (vem junto do saldo): a retenção de 2 min dos anúncios novos é medida por ele
  const offsets = [0, 0, 0, 0];
  const agoraServidor = (conta) => Date.now() - (offsets[conta] || 0);
  async function avaliar(conta, ofertas) {
    // o poder PvE das ofertas que interessam: com ele, o preço compara com o mercado todo e não só com a mesma espécie
    if (window.MercadoPrecos) {
      const pokes = ofertas.filter((o) => o && o.poke && !vistos.has(o.id) && S.metas.some((m) => m.ativa && casa(m, o)));
      if (pokes.length) { try { await window.MercadoPrecos.preparar(pokes); } catch (_) { /* compara só com a mesma espécie */ } }
    }
    const novos = [];
    const retidos = [];
    for (const o of ofertas) {
      if (!o || !Number.isFinite(o.id) || vistos.has(o.id)) continue;
      const servem = S.metas.filter((m) => m.ativa && casa(m, o));
      if (!servem.length) continue;
      // pokémon: compara com as vendas guardadas (aba Preços de pokémon)
      let v = null;
      if (o.poke && window.MercadoPrecos) { try { v = window.MercadoPrecos.avaliarOferta(o); } catch (_) { v = null; } }
      const meta = servem.find((m) => temDesconto(m, v));
      if (!meta) continue;
      vistos.add(o.id);
      const nome = meta.tipo === 'item' ? nomeItem(o.itemId) : `${o.shiny ? '✨ ' : ''}${o.poke}${o.level ? ` Nv ${fmt(o.level)}` : ''}${o.potencia > 1 ? ` P${o.potencia}` : ''}${o.nota ? ` · nota ${o.nota}` : ''}`;
      const unid = meta.tipo === 'item' && o.qtd > 1 ? ` (${fmt(o.qtd)} un.)` : '';
      // anúncio novo fica 2 min retido; quem pede nos 3 s da liberação entra num sorteio igual para todos (velocidade não ajuda)
      const falta = o.liberaEm ? o.liberaEm - agoraServidor(conta) : 0;
      const retencao = falta > 1000 ? ` · libera em ${Math.ceil(falta / 1000)} s` : '';
      const texto = `${nome}${unid} por ${fmt(o.preco)} ${MOEDA[o.moeda]}${v ? precoVeredito(v, o.moeda) : ''}${o.vendedor ? ` · vendedor ${o.vendedor}` : ''}${retencao}`;
      const achado = { t: Date.now(), conta, oferta: o.id, texto, meta: meta.tipo === 'item' ? nomeItem(meta.itemId) : descricaoPokemon(meta), ...(o.poke && o.shiny ? { shiny: true } : {}), ...(v ? { veredito: v.tipo, rotulo: v.rotulo } : {}) };
      novos.push(achado);
      if (falta > 1000 && falta < 10 * 60 * 1000) retidos.push({ achado, falta });
    }
    if (!novos.length) return;
    S.achados = novos.reverse().concat(S.achados).slice(0, MAX_ACHADOS);
    salvar();
    avisar(novos);
    desenharAchados();
    // avisa de novo quando a retenção acabar (a compra só abre nessa hora)
    for (const { achado, falta } of retidos) {
      setTimeout(() => avisar([{ ...achado, texto: `Liberada para compra: ${achado.texto.replace(/ · libera em \d+ s$/, '')}` }]), falta + 500);
    }
  }

  // ---------------- aviso ----------------
  function bipe() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      [880, 1175].forEach((freq, k) => {
        const osc = ctx.createOscillator(); const ganho = ctx.createGain();
        osc.frequency.value = freq; ganho.gain.value = 0.08;
        osc.connect(ganho); ganho.connect(ctx.destination);
        osc.start(ctx.currentTime + k * 0.18); osc.stop(ctx.currentTime + k * 0.18 + 0.14);
      });
      setTimeout(() => ctx.close().catch(() => {}), 800);
    } catch (_) { /* sem áudio */ }
  }
  function avisar(novos) {
    const primeiro = novos[0];
    const corpo = `${primeiro.rotulo && primeiro.veredito !== 'sem' ? `${primeiro.rotulo}: ` : ''}${primeiro.texto}${novos.length > 1 ? ` (e mais ${novos.length - 1})` : ''}`;
    if (window.api && window.api.buffAviso) window.api.buffAviso('Meta no mercado', corpo).catch(() => {});
    if (S.som) bipe();
    if (vistaAtual() !== 'mercado') $('#mc-dot').hidden = false;
  }
  // a tela à vista pela barra lateral (o Guia e a Automação ocupam a mesma área do Mercado, mas a meta só aparece na aba do Mercado)
  const vistaAtual = () => { const b = document.querySelector('.rail-btn.on[data-view]'); return b ? b.dataset.view : ''; };

  // ---------------- tela ----------------
  const limpar = (el) => { while (el.firstChild) el.removeChild(el.firstChild); };
  function el(tag, classe, texto) {
    const e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto !== undefined) e.textContent = texto;
    return e;
  }
  const descricaoPokemon = (m) => {
    const partes = [m.especie ? m.especie.charAt(0).toUpperCase() + m.especie.slice(1) : 'Qualquer pokémon'];
    if (m.shiny) partes.push('shiny');
    if (m.semOutland) partes.push('sem Outland');
    if (m.desconto) partes.push(`${m.desconto}% abaixo do mercado`);
    for (const [k, nome, , , , iv] of FAIXAS) {
      if (!m.faixas[k]) continue;
      const [min, max] = m.faixas[k];
      partes.push(`${iv ? `IV ${nome}` : k === 'bst' ? nome : nome.toLowerCase()} ${max === null ? `${fmt(min)}+` : min === null ? `até ${fmt(max)}` : min === max ? fmt(min) : `${fmt(min)} a ${fmt(max)}`}`);
    }
    return partes.join(' · ');
  };
  const nomeConta = (i) => (typeof state !== 'undefined' && state.cells[i] ? state.cells[i].name : `Conta ${i + 1}`);

  function desenharEstado() {
    const alvo = $('#mc-estado');
    const conta = contaAtiva();
    const ativas = S.metas.filter((m) => m.ativa).length;
    let msg;
    if (!S.metas.length) msg = 'Sem metas ainda. Crie a primeira em Nova meta: o monitor liga sozinho.';
    else if (!S.ligado) msg = 'Monitor desligado.';
    else if (!ativas) msg = 'Todas as metas estão pausadas.';
    else if (conta < 0 || !jogando(conta)) msg = 'Nenhuma conta jogando. Entre em uma conta no Jogo para vigiar o mercado.';
    else if (Date.now() < pausadoAte) msg = `Pausado para você ver a oferta no jogo (volta sozinho em ${Math.ceil((pausadoAte - Date.now()) / 1000)} s).`;
    else if (S.respeitar && mercadoDoJogoAberto && mercadoDoJogoAberto.conta === conta && Date.now() - mercadoDoJogoAberto.em < S.intervalo * 2000 + 5000) {
      msg = `Pausado: o Mercado está aberto no jogo da ${nomeConta(conta)}, e o app não consulta para a lista dele não mudar. Volta sozinho quando você fechar o Mercado.`;
    }
    else if (semConexao) msg = `${nomeConta(conta)}: sem conexão com o jogo (entre na conta e espere carregar).`;
    else {
      const seg = ultimaVarredura ? Math.round((Date.now() - ultimaVarredura) / 1000) : null;
      msg = `Vigiando pela ${nomeConta(conta)} · ${ativas} meta${ativas > 1 ? 's' : ''} ativa${ativas > 1 ? 's' : ''}${seg === null ? '' : ` · última consulta há ${seg} s`}`;
    }
    if (ultimoErro && Date.now() - ultimoErro.t < 60000) msg += ` · o jogo recusou uma consulta: ${ultimoErro.msg}`;
    if (alvo.textContent !== msg) alvo.textContent = msg;
    $('#mc-retomar').hidden = !(S.ligado && Date.now() < pausadoAte);
    marcarDependencia();
  }

  // abas que leem o jogo ganham um ponto quando nenhuma conta está jogando, e os botões que leem o jogo ficam apagados;
  // quando uma conta entra, a aba aberta recarrega
  let jogavaAntes = null;
  function marcarDependencia() {
    const agora = algumaJogando();
    if (agora === jogavaAntes) return;
    const voltou = jogavaAntes === false && agora;
    jogavaAntes = agora;
    const abas = $('#mc-abas');
    abas.classList.toggle('sem-conta', !agora);
    abas.querySelectorAll('button[data-conta]').forEach((b) => { b.title = agora ? '' : 'Precisa de uma conta jogando'; });
    document.querySelectorAll('.mc-aba button[data-conta]').forEach((b) => { b.disabled = !agora; });
    const aberta = abas.querySelector('button.on');
    if (voltou && aberta && aberta.dataset.conta !== undefined) abrirAba(aberta.dataset.aba);
  }

  // "Ir para o jogo": abre a conta e pede ao PRÓPRIO jogo para mostrar aquela oferta (o mesmo que clicar no link de um anúncio
  // do alto-falante no chat dele). Quem compra é você, à mão. O monitor pausa um tempo para as consultas dele não trocarem a
  // tela do mercado do jogo enquanto você olha a oferta.
  function irParaOferta(a) {
    pausadoAte = Date.now() + PAUSA_MS;
    fila = fila.filter((x) => x.manual);
    const conta = refConta(a.conta) ? a.conta : contaAtiva();
    if (typeof window.livesSetView === 'function') window.livesSetView('pokeidle');
    if (conta >= 0 && typeof setFocus === 'function') setFocus(conta);
    const id = Number(a.oferta);
    const ref = conta >= 0 ? refConta(conta) : null;
    if (!ref || !Number.isSafeInteger(id) || id <= 0) { desenharEstado(); return; }
    ref.wv.executeJavaScript(`(() => {
      const box = document.querySelector('#chat-msgs');
      if (!box) return false;
      const link = document.createElement('span');
      link.className = 'm-anuncio-link';
      link.dataset.anuncio = '${id}';
      box.appendChild(link);
      link.click();
      link.remove();
      return true;
    })()`).catch(() => {});
    desenharEstado();
  }

  function desenharContas() {
    const sel = $('#mc-conta');
    limpar(sel);
    for (let i = 0; i < 4; i++) {
      const o = el('option', '', `${nomeConta(i)}${refConta(i) ? '' : ' (fechada)'}`);
      o.value = String(i);
      sel.appendChild(o);
    }
    sel.value = String(S.conta);
  }

  // lista vazia com um sprite ao lado (o mesmo formato do Farm vazio)
  function vazioComSprite(sprite, titulo, texto) {
    const caixa = el('div', 'mc-vazio-farm mc-vazio-lista');
    const img = el('img', 'mc-sprite'); img.alt = ''; img.src = `assets/sprites/${sprite}.png`;
    const info = el('div', 'mc-info');
    info.append(el('b', '', titulo), el('span', 'lv-muted', texto));
    caixa.append(img, info);
    return caixa;
  }

  // shiny se destaca em Encontrados e em Suas metas: barra e fundo dourados na linha e a etiqueta "Shiny" (não depende só da cor)
  function chipShiny() {
    const chip = el('span', 'chip mc-shiny');
    const ic = el('i', 'ic ic-sparkles'); ic.setAttribute('aria-hidden', 'true');
    chip.append(ic, 'Shiny');
    return chip;
  }
  // as ofertas guardadas antes de 24/12/2026 não têm a marca, só o ✨ no começo do texto
  const achadoShiny = (a) => a.shiny === true || a.texto.startsWith('✨');

  function desenharMetas() {
    const caixa = $('#mc-metas');
    limpar(caixa);
    if (!S.metas.length) { caixa.appendChild(vazioComSprite(52, 'Nenhuma meta ainda', 'Crie uma em Nova meta, ao lado: item ou pokémon e o preço máximo que você pagaria.')); return; }
    for (const m of S.metas) {
      const soShiny = m.tipo === 'pokemon' && m.shiny;
      const linha = el('div', `mc-linha${soShiny ? ' shiny' : ''}${m.ativa ? '' : ' off'}`);
      const info = el('div', 'mc-info');
      const nomeMeta = el('b', '', m.tipo === 'item' ? nomeItem(m.itemId) : descricaoPokemon(m));
      if (soShiny) nomeMeta.prepend(chipShiny());
      info.appendChild(nomeMeta);
      let detalhe = `${m.max ? `até ${fmt(m.max)}${m.max >= 1000 ? ` (${abreviar(m.max)})` : ''} ` : 'sem preço máximo, em '}${MOEDA[m.moeda]}${m.tipo === 'item' && m.qtd > 1 ? ` · mín. ${fmt(m.qtd)} un.` : ''}`;
      if (m.tipo === 'item' && FORA_DO_MERCADO.has(m.itemId)) {
        detalhe += ' · este item não vai mais à vitrine do Mercado da Comunidade: a meta nunca vai avisar. Pode apagar.';
        linha.classList.add('off');
      } else if (m.tipo === 'item' && resumo.em) {
        const menor = menorPreco(m.itemId, m.moeda);
        detalhe += menor > 0 ? ` · menor preço agora: ${fmt(menor)}` : ' · sem ofertas agora';
      }
      info.appendChild(el('small', 'lv-muted', detalhe));
      const sw = el('input', 'sw'); sw.type = 'checkbox'; sw.checked = m.ativa; sw.title = m.ativa ? 'Meta ativa' : 'Meta pausada';
      sw.addEventListener('change', () => { m.ativa = sw.checked; salvar(); desenharMetas(); desenharEstado(); });
      const del = el('button', 'btn mc-x'); del.type = 'button'; del.title = 'Apagar esta meta';
      const ic = el('i', 'ic ic-trash'); ic.setAttribute('aria-hidden', 'true'); del.appendChild(ic);
      del.addEventListener('click', () => { S.metas = S.metas.filter((x) => x !== m); if (!S.metas.length) ligar(false); salvar(); desenharMetas(); desenharEstado(); });
      // meta de item que não vai mais à vitrine: sem interruptor (ligar não faria nada), só apagar
      if (m.tipo === 'item' && FORA_DO_MERCADO.has(m.itemId)) linha.append(info, del);
      else linha.append(info, sw, del);
      caixa.appendChild(linha);
    }
  }

  const ACHADOS_NA_TELA = 5;
  function desenharAchados() {
    const caixa = $('#mc-achados');
    limpar(caixa);
    $('#mc-limpar').hidden = !S.achados.length;
    if (!S.achados.length) { caixa.appendChild(vazioComSprite(53, 'Nada encontrado ainda', 'Quando uma oferta bater com uma meta, ela aparece aqui e o app avisa.')); return; }
    // só os 5 mais recentes na tela (a lista já vem do mais novo para o mais antigo)
    for (const a of S.achados.slice(0, ACHADOS_NA_TELA)) {
      const shiny = achadoShiny(a);
      const linha = el('div', `mc-linha${shiny ? ' shiny' : ''}`);
      const info = el('div', 'mc-info');
      const titulo = el('b', '', shiny ? a.texto.replace(/^✨\s*/, '') : a.texto);
      const classe = { excepcional: 'ok', otimo: 'ok', bom: 'ok', justo: '', caro: 'bad', sem: '' }[a.veredito];
      if (classe !== undefined && typeof a.rotulo === 'string') {
        const chip = el('span', `chip mc-veredito ${classe}`, a.rotulo);
        if (a.veredito === 'sem') chip.title = 'Ainda não há vendas parecidas suficientes para comparar o preço';
        titulo.prepend(chip);
      }
      if (shiny) titulo.prepend(chipShiny());
      info.appendChild(titulo);
      info.appendChild(el('small', 'lv-muted', `${new Date(a.t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} · meta: ${a.meta} · vista pela ${nomeConta(a.conta)}`));
      linha.appendChild(info);
      if (!a.queda) {
        const ir = el('button', 'btn', 'Ir para a oferta'); ir.type = 'button';
        ir.title = 'Abre a oferta no jogo para você comprar à mão (o app nunca compra sozinho) e pausa o monitor por 3 minutos';
        ir.addEventListener('click', () => irParaOferta(a));
        linha.appendChild(ir);
      }
      caixa.appendChild(linha);
    }
  }

  // ---------------- formulário ----------------
  let tipoForm = 'item';
  function mostrarTipo(t) {
    tipoForm = t;
    document.querySelectorAll('#mc-tipo button').forEach((b) => b.classList.toggle('on', b.dataset.t === t));
    document.querySelectorAll('#mc-form [data-para]').forEach((d) => { d.hidden = d.dataset.para !== t; });
  }
  // Preço em "dezena ou unidade + escala": 50 + Mil = 50.000; 1,2 + Milhão = 1.200.000
  function precoDoFormulario() {
    return Math.round(Number($('#mc-max').value) * Number($('#mc-escala').value));
  }
  function mostrarPrecoTotal() {
    const total = precoDoFormulario();
    $('#mc-preco-total').textContent = total > 0 ? `= ${fmt(total)}` : '';
  }
  function resolverItem(texto) {
    // sem acento e sem maiúscula: "casa mitica" acha a Casa Mítica
    const simples = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const q = simples(texto.trim());
    if (!q) return 0;
    if (/^\d+$/.test(q)) return Number(q);
    for (const [id, nome] of NOME_ITEM) if (simples(nome) === q) return id;
    const parecidos = [...NOME_ITEM].filter(([, nome]) => simples(nome).includes(q));
    return parecidos.length === 1 ? parecidos[0][0] : 0;
  }
  function montarFaixas() {
    for (const [k, nome, , , decimal, iv] of FAIXAS) {
      const linha = el('div', 'mc-campo mc-faixa');
      const [min, max] = ['mín.', 'máx.'].map((rotulo, i) => {
        const inp = el('input'); inp.id = `mc-fx-${k}-${i}`; inp.type = 'text'; inp.inputMode = decimal ? 'decimal' : 'numeric'; inp.placeholder = rotulo; inp.maxLength = 9;
        inp.setAttribute('aria-label', `${iv ? 'IV ' : ''}${nome} ${i ? 'máximo' : 'mínimo'}`);
        return inp;
      });
      linha.append(el('span', '', nome), min, el('span', '', 'a'), max);
      $(iv ? '#mc-ivs' : '#mc-faixas').appendChild(linha);
    }
  }
  // { faixas } com o que foi digitado, ou { erro } com a primeira faixa que não fecha
  function lerFaixas(valor) {
    const faixas = {};
    for (const [k, nome, min, max, decimal, iv] of FAIXAS) {
      const rotulo = iv ? `IV ${nome}` : nome;
      const par = [0, 1].map((i) => { const t = valor(k, i).trim(); return t ? Number(decimal ? t.replace(',', '.') : t.replace(/\.(?=\d{3}(\D|$))/g, '')) : null; });
      if (par.some((v) => v !== null && !(v >= min && v <= max && (decimal || Number.isInteger(v))))) return { erro: `${rotulo}: use ${decimal ? 'um número' : 'um número inteiro'} de ${fmt(min)} a ${fmt(max)}.` };
      if (par[0] !== null && par[1] !== null && par[0] > par[1]) return { erro: `${rotulo}: o mínimo está maior que o máximo.` };
      if (par[0] !== null || par[1] !== null) faixas[k] = par;
    }
    return { faixas };
  }
  function adicionar(ev) {
    ev.preventDefault();
    const erro = (msg) => { $('#mc-erro').textContent = msg; };
    erro('');
    if (S.metas.length >= MAX_METAS) return erro(`Limite de ${MAX_METAS} metas.`);
    const max = precoDoFormulario();
    const pct = tipoForm === 'pokemon' ? $('#mc-desconto').value.trim() : '';
    if (pct && !(Number.isInteger(Number(pct)) && Number(pct) >= 5 && Number(pct) <= 90)) return erro('Abaixo do mercado: use um número inteiro de 5 a 90.');
    if (!(max > 0) && !pct) return erro(tipoForm === 'pokemon' ? 'Informe o preço máximo ou quanto abaixo do mercado.' : 'Informe o preço máximo.');
    const base = { tipo: tipoForm, moeda: $('#mc-moeda').value, max, ativa: true };
    let meta;
    if (tipoForm === 'item') {
      const itemId = resolverItem($('#mc-item').value);
      if (!itemId) return erro('Escolha um item da lista (ou digite o número dele).');
      if (FORA_DO_MERCADO.has(itemId)) return erro(`${FORA_DO_MERCADO.get(itemId)} não vai à vitrine do Mercado da Comunidade: nunca haveria oferta para a meta.`);
      meta = metaValida({ ...base, itemId, qtd: $('#mc-qtd').value });
    } else {
      // regra do jogo: pokémon shiny só se vende em Gemas (em Coins nunca haveria oferta para a meta)
      if ($('#mc-shiny').checked && base.moeda === 'gold') return erro('Pokémon shiny só é vendido em Gemas: escolha a moeda Gemas.');
      const lidas = lerFaixas((k, i) => $(`#mc-fx-${k}-${i}`).value);
      if (lidas.erro) return erro(lidas.erro);
      meta = metaValida({ ...base, especie: $('#mc-especie').value, shiny: $('#mc-shiny').checked, semOutland: $('#mc-sem-outland').checked, faixas: lidas.faixas, desconto: pct });
      if (meta && !meta.especie && !meta.shiny && !meta.semOutland && !Object.keys(meta.faixas).length) return erro('Para pokémon, defina ao menos um filtro: espécie, shiny, uma faixa (nível, nota…) ou ignorar Outland.');
    }
    if (!meta) return erro('Confira os valores da meta.');
    if (!S.metas.length) ligar(true);   // a primeira meta liga o monitor
    S.metas.push(meta);
    salvar();
    $('#mc-max').value = ''; $('#mc-desconto').value = '';
    mostrarPrecoTotal();
    desenharMetas(); desenharEstado();
    varrer();
  }

  // sem metas não há o que vigiar: o interruptor Monitorar fica desligado até a primeira meta
  function ligar(on) { S.ligado = on; $('#mc-ligado').checked = on; }

  // ---------------- ligações ----------------
  function iniciar() {
    if (!S.metas.length) S.ligado = false;
    const lista = $('#mc-itens');
    for (const nome of NOME_ITEM.values()) { const o = document.createElement('option'); o.value = nome; lista.appendChild(o); }
    desenharContas();
    $('#mc-conta').addEventListener('change', (e) => { S.conta = Number(e.target.value); salvar(); desenharEstado(); varrer(); });
    $('#mc-intervalo').value = String(S.intervalo);
    $('#mc-intervalo').addEventListener('change', (e) => { S.intervalo = Number(e.target.value); salvar(); reagendar(); });
    $('#mc-respeitar').checked = S.respeitar;
    $('#mc-respeitar').addEventListener('change', (e) => { S.respeitar = e.target.checked; if (!S.respeitar) mercadoDoJogoAberto = null; salvar(); desenharEstado(); });
    $('#mc-som').checked = S.som;
    $('#mc-som').addEventListener('change', (e) => { S.som = e.target.checked; salvar(); if (S.som) bipe(); });
    $('#mc-ligado').checked = S.ligado;
    $('#mc-ligado').addEventListener('change', (e) => { S.ligado = e.target.checked; salvar(); desenharEstado(); if (S.ligado) varrer(); });
    document.querySelectorAll('#mc-tipo button').forEach((b) => b.addEventListener('click', () => mostrarTipo(b.dataset.t)));
    $('#mc-form').addEventListener('submit', adicionar);
    $('#mc-max').addEventListener('input', mostrarPrecoTotal);
    $('#mc-escala').addEventListener('change', mostrarPrecoTotal);
    $('#mc-retomar').addEventListener('click', () => { pausadoAte = 0; desenharEstado(); varrer(); });
    // limpar os encontrados: some na hora, com "Desfazer" por alguns segundos
    $('#mc-limpar').addEventListener('click', () => {
      const antes = S.achados.slice();
      if (!antes.length) return;
      S.achados = []; salvar(); desenharAchados();
      window.pimDesfazer(`${antes.length} ${antes.length === 1 ? 'oferta removida' : 'ofertas removidas'} de Encontrados`, () => { S.achados = antes.concat(S.achados); salvar(); desenharAchados(); });
    });
    montarFaixas();
    mostrarTipo('item');
    desenharMetas(); desenharAchados(); desenharEstado();
    reagendar();
    setInterval(desenharEstado, 1000);
  }
  let timer = null;
  function reagendar() { clearInterval(timer); timer = setInterval(varrer, S.intervalo * 1000); }

  // chamado quando a tela Mercado abre
  // (de volta à aba, o monitor retoma na hora)
  window.mercadoAbriu = () => {
    if (vistaAtual() === 'mercado') $('#mc-dot').hidden = true;
    const estavaPausado = Date.now() < pausadoAte;
    pausadoAte = 0;
    desenharContas(); desenharMetas(); desenharEstado();
    if (estavaPausado) varrer();
  };

  // ---------------- seções (abas) ----------------
  const aoAbrirAba = {};
  const ultimaAba = { mercado: 'metas', guia: 'farm', automacao: 'automacao' };
  function abrirAba(nome) {
    document.querySelectorAll('#mc-abas button').forEach((b) => {
      const on = b.dataset.aba === nome;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
      if (on) ultimaAba[b.dataset.grupo] = nome;
    });
    document.querySelectorAll('.mc-aba').forEach((p) => { p.hidden = p.dataset.aba !== nome; });
    for (const fn of aoAbrirAba[nome] || []) { try { fn(); } catch (_) { /* seção com erro não trava a troca */ } }
  }
  const GRUPOS = {
    mercado: ['Mercado', 'Metas de preço, preços da comunidade e os seus anúncios. Na comunidade é só consulta: comprar e vender é sempre no jogo.'],
    guia: ['Guia', 'O que suas contas rendem, onde caçar, o Bestiário, a Pokédex, o Altar e a agenda do jogo. Tudo calculado neste computador.'],
    automacao: ['Automação', 'O que o app faz sozinho em cada conta. Tudo vem desligado de fábrica; o Mercado da Comunidade continua só consulta.'],
  };
  // Mercado, Guia e Automação dividem a tela: cada um mostra só as suas abas e volta para a última aba usada nele
  window.mercadoGrupo = (grupo) => {
    const g = GRUPOS[grupo] ? grupo : 'mercado';
    const tela = $('#view-mercado');
    const mudou = tela.dataset.grupo !== g;
    tela.dataset.grupo = g;
    tela.setAttribute('aria-label', GRUPOS[g][0]);
    $('#mc-topo').dataset.faixa = g;
    $('#mc-titulo').textContent = GRUPOS[g][0];
    $('#mc-proposito').textContent = GRUPOS[g][1];
    $('#mc-titulo').title = GRUPOS[g][1];   // o "para que serve" fica na dica do título: o topo é uma linha só
    document.querySelectorAll('#mc-abas button').forEach((b) => { b.hidden = b.dataset.grupo !== g; });
    if (mudou || !document.querySelector(`#mc-abas button.on[data-grupo="${g}"]`)) abrirAba(ultimaAba[g]);
  };
  // Metas: preenche o formulário de "Nova meta" (usado pelo catálogo) e leva até ele
  function prefillMeta({ itemId, moeda, max }) {
    abrirAba('metas');
    mostrarTipo('item');
    $('#mc-item').value = nomeItem(itemId);
    $('#mc-moeda').value = moeda;
    if (max) {
      // põe o número na maior escala em que ele continua "redondo" (1.200.000 vira 1,2 milhão)
      const escala = ESCALAS.slice().reverse().find((e) => max >= e.v && Math.abs(max / e.v * 100 - Math.round(max / e.v * 100)) < 1e-6) || ESCALAS[0];
      $('#mc-escala').value = String(escala.v);
      $('#mc-max').value = String(Math.round(max / escala.v * 100) / 100);
      mostrarPrecoTotal();
    }
    $('#mc-max').focus();
  }
  // As seções (mercado-abas.js) usam só esta fachada
  // comissão de um pokémon vendido em Gemas, por faixas como no jogo (shared/taxa-mercado.mjs): 13% até 500, 10% até 5.000 e 7,5% acima
  function taxaPokemonGema(preco) {
    const t = Math.max(0, Math.floor(Number(preco) || 0));
    return Math.min(t, Math.ceil((Math.min(t, 500) * 1300 + Math.max(0, Math.min(t, 5000) - 500) * 1000 + Math.max(0, t - 5000) * 750) / 10000));
  }
  // da Pokédex: meta de uma espécie, sem as faixas que tivessem ficado de outra meta
  function prefillMetaPokemon(especie) {
    abrirAba('metas');
    $('#mc-form').reset();
    mostrarTipo('pokemon');
    mostrarPrecoTotal();
    $('#mc-erro').textContent = '';
    $('#mc-especie').value = especie;
    $('#mc-max').focus();
  }
  window.Mercado = {
    formulas: { taxaPokemonGema },
    pedir: (conta, pedido) => pedir(conta, pedido, true),
    ouvir, contaAtiva, refConta, nomeConta, irParaOferta, algumaJogando, jogando, semConta, prefillMeta, prefillMetaPokemon, explicarVeredito, menorPreco, nomeItem, historico,
    precoBola: (id) => (PRECO_BOLA.get(id) || {}).preco || 0, nomeBola: (id) => (PRECO_BOLA.get(id) || {}).nome || `Ball #${id}`,
    huntsDoJogo: () => HUNTS_JOGO, saldo: (c) => saldos[c],
    // itens que o Catálogo mostra: a lista embutida + o que está à venda agora e a lista ainda não conhece. Dos nomes que o jogo informa, só
    // entram fragmentos, tokens e tickets: o resto (Mega Stone pronta, por exemplo) o Mercado da Comunidade não aceita
    itens: () => {
      const base = (window.MERCADO_ITENS || []).slice();
      const conhecidos = new Set(base.map((x) => x[0]));
      const negociavel = (nome) => /fragment|ticket|token/i.test(nome);
      const extras = new Set([...Object.keys(resumo.mapa).map(Number), ...[...NOMES_DO_JOGO].filter(([, n]) => negociavel(n)).map(([id]) => id)]);
      for (const id of extras) if (!conhecidos.has(id) && Number.isFinite(id)) base.push([id, nomeItem(id), negociavel(nomeItem(id)) ? 'rare_loot' : 'outros']);
      return base;
    },
    resumo: () => resumo, MOEDA, fmt, el, limpar,
    aoAbrir: (aba, fn) => { (aoAbrirAba[aba] = aoAbrirAba[aba] || []).push(fn); },
  };
  document.querySelectorAll('#mc-abas button').forEach((b) => b.addEventListener('click', () => abrirAba(b.dataset.aba)));
  // abas pelo teclado: setas andam entre as abas visíveis, Home e End vão às pontas
  $('#mc-abas').addEventListener('keydown', (e) => {
    const abas = [...document.querySelectorAll('#mc-abas button:not([hidden])')];
    const k = abas.indexOf(document.activeElement);
    if (k < 0) return;
    const ir = { ArrowRight: k + 1, ArrowLeft: k - 1, Home: 0, End: abas.length - 1 }[e.key];
    if (ir === undefined) return;
    e.preventDefault();
    const alvo = abas[(ir + abas.length) % abas.length];
    alvo.focus();
    abrirAba(alvo.dataset.aba);
  });
  window.mercadoGrupo('mercado');
  abrirAba('metas');

  iniciar();
  setTimeout(varrer, 6000);   // primeira consulta logo depois de o jogo carregar
})();
