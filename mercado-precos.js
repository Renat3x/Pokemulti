// Aba Preços (Mercado): quanto vale um pokémon no Mercado da Comunidade, estimado pelas vendas já concluídas dos últimos 30 dias
// (a "Tabela de preços" do próprio jogo). Código próprio do Pokemulti. SÓ LEITURA: o app nunca compra, vende nem anuncia.
// - As vendas chegam pelo webview da conta (webview-preload.js, mensagem "historico") e ficam só neste computador (IndexedDB), sem nicks.
// - As consultas seguem um ritmo lento e fixo (1,5 s entre elas, no máximo 12 por minuto, uma de cada vez) e param 3 min se o jogo pedir calma.
// - O motor compara com vendas da mesma espécie, mesmo shiny e mesma moeda, pesando potência, nota, nível e idade da venda.
(function (raiz) {
  'use strict';
  const DIA = 24 * 3600 * 1000;
  const JANELA_MS = 30 * DIA;

  // ---------------- motor (puro: sem tela, sem jogo) ----------------
  const Motor = (() => {
    // quanto uma venda se parece com o pokémon avaliado (0 a 1)
    function semelhanca(alvo, v, agora) {
      let w = Math.exp(-1.1 * Math.abs((v.potencia || 1) - (alvo.potencia || 1)));
      if (alvo.nota != null && v.nota != null) w *= Math.exp(-Math.abs(v.nota - alvo.nota) / 1.2);
      else w *= 0.6;
      if (alvo.level > 0 && v.level > 0) w *= Math.exp(-Math.abs(Math.log((v.level + 20) / (alvo.level + 20))) / 0.6);
      const idadeDias = Math.max(0, (agora - v.em) / DIA);
      w *= Math.pow(0.5, idadeDias / 10);   // uma venda de 10 dias atrás vale metade de uma de hoje
      return w;
    }
    // quantil ponderado de pares {x, w} já ordenados por x
    function quantil(pares, q) {
      const total = pares.reduce((s, p) => s + p.w, 0);
      let acum = 0;
      for (const p of pares) { acum += p.w; if (acum >= q * total - 1e-12) return p.x; }
      return pares[pares.length - 1].x;
    }
    // preço "redondo" com 3 algarismos (12.345 -> 12.300); abaixo de 100 fica inteiro
    function arredondar(n) {
      if (!(n > 0)) return 0;
      if (n < 100) return Math.max(1, Math.round(n));
      const passo = Math.pow(10, Math.floor(Math.log10(n)) - 2);
      return Math.round(n / passo) * passo;
    }
    function estimar(alvo, vendas, opcoes = {}) {
      const agora = opcoes.agora || Date.now();
      const moeda = opcoes.moeda;
      const desde = agora - JANELA_MS;
      const daEspecie = vendas.filter((v) => v.especie === alvo.especie && v.moeda === moeda && v.preco > 0 && v.em >= desde && v.em <= agora + DIA);
      const candidatas = daEspecie.filter((v) => !!v.shiny === !!alvo.shiny);
      const base = { ok: false, vendasEspecie: daEspecie.length, candidatas: candidatas.length };
      if (!candidatas.length) return { ...base, motivo: 'sem-vendas' };
      let pesadas = candidatas.map((v) => ({ v, w: semelhanca(alvo, v, agora), x: Math.log(v.preco) })).filter((p) => p.w >= 0.02);
      if (pesadas.length < 2) return { ...base, motivo: 'poucas' };
      // tira preços muito fora (erro de digitação de quem vendeu, venda entre amigos): além de 3 desvios absolutos da mediana
      pesadas.sort((a, b) => a.x - b.x);
      const med = quantil(pesadas, 0.5);
      const desvios = pesadas.map((p) => ({ x: Math.abs(p.x - med), w: p.w })).sort((a, b) => a.x - b.x);
      const mad = Math.max(quantil(desvios, 0.5), 0.1);
      const limpas = pesadas.filter((p) => Math.abs(p.x - med) <= 3 * mad * 1.4826);
      if (limpas.length >= 2) pesadas = limpas;
      const somaW = pesadas.reduce((s, p) => s + p.w, 0);
      const nEf = (somaW * somaW) / pesadas.reduce((s, p) => s + p.w * p.w, 0);
      const rapido = Math.exp(quantil(pesadas, 0.25));
      const justo = Math.exp(quantil(pesadas, 0.5));
      const esperar = Math.exp(quantil(pesadas, 0.75));
      const espalhado = esperar / Math.max(rapido, 1e-9);
      const confianca = nEf >= 8 && espalhado <= 2.2 ? 'alta' : nEf >= 3 ? 'média' : 'baixa';
      const wMax = Math.max(...pesadas.map((p) => p.w));
      const comparaveis = pesadas.slice().sort((a, b) => b.w - a.w).slice(0, 12).map((p) => ({ ...p.v, parecido: p.w / wMax }));
      return {
        ...base, ok: true, moeda, confianca, nEf, usadas: pesadas.length,
        rapido: arredondar(rapido), justo: arredondar(justo), esperar: arredondar(Math.max(esperar, justo)), comparaveis,
      };
    }
    // oferta comparada com o preço justo: desconto (15%+ abaixo) ou caro (30%+ acima). Com confiança baixa não opina.
    function comparar(preco, est) {
      if (!est || !est.ok || est.confianca === 'baixa' || !(preco > 0) || !(est.justo > 0)) return null;
      const r = preco / est.justo;
      if (r <= 0.85) return { tipo: 'desconto', pct: Math.round((1 - r) * 100) };
      if (r >= 1.3) return { tipo: 'caro', pct: Math.round((r - 1) * 100) };
      return { tipo: 'normal', pct: Math.round((r - 1) * 100) };
    }
    return { estimar, comparar, semelhanca, arredondar };
  })();

  if (raiz.__PIM_TESTE__) { raiz.__PIM_MOTOR__ = Motor; return; }
  const M = raiz.Mercado;
  if (!M || typeof document === 'undefined') return;
  const { el, limpar, fmt, MOEDA } = M;
  const $ = (s) => document.querySelector(s);

  // ---------------- vendas guardadas (IndexedDB, só neste computador) ----------------
  const vendas = new Map();   // id -> venda
  const buscas = new Map();   // "busca|moeda|shiny" -> { em, maxId }: quando cada busca foi atualizada
  let db = null;
  const abrirDb = () => new Promise((ok) => {
    try {
      const pedido = indexedDB.open('pim-precos', 1);
      pedido.onupgradeneeded = () => {
        const d = pedido.result;
        if (!d.objectStoreNames.contains('vendas')) d.createObjectStore('vendas', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('buscas')) d.createObjectStore('buscas', { keyPath: 'chave' });
      };
      pedido.onsuccess = () => ok(pedido.result);
      pedido.onerror = () => ok(null);
    } catch (_) { ok(null); }
  });
  const lerTudo = (loja) => new Promise((ok) => {
    try { const r = db.transaction(loja).objectStore(loja).getAll(); r.onsuccess = () => ok(r.result || []); r.onerror = () => ok([]); } catch (_) { ok([]); }
  });
  function gravar(loja, itens, apagar = []) {
    if (!db || (!itens.length && !apagar.length)) return;
    try {
      const tx = db.transaction(loja, 'readwrite');
      const os = tx.objectStore(loja);
      for (const x of itens) os.put(x);
      for (const k of apagar) os.delete(k);
    } catch (_) { /* sem espaço: segue só em memória */ }
  }
  const pronto = (async () => {
    db = await abrirDb();
    if (!db) return;
    const limite = Date.now() - JANELA_MS;
    const velhas = [];
    for (const v of await lerTudo('vendas')) { if (v.em >= limite) vendas.set(v.id, v); else velhas.push(v.id); }
    for (const b of await lerTudo('buscas')) buscas.set(b.chave, b);
    gravar('vendas', [], velhas);
    desenharCache();
  })();
  function guardarVendas(lista) {
    const limite = Date.now() - JANELA_MS;
    const novas = [];
    for (const v of lista) {
      if (!v || !(v.em >= limite)) continue;
      if (!vendas.has(v.id)) novas.push(v);
      vendas.set(v.id, v);
    }
    gravar('vendas', novas);
    return novas.length;
  }

  // ---------------- consultas ao jogo: uma por vez, em ritmo lento ----------------
  const RITMO = { entreMs: 1500, porMinuto: 12, pausaMs: 3 * 60 * 1000, esperaMs: 9000, maxPaginas: 10, refrescoMs: 30 * 60 * 1000 };
  let seq = 8000000 + Math.floor(Math.random() * 100000);   // longe dos números que o próprio jogo usa
  let pendente = null;          // { seq, ok, falha, timer }
  let ultimoEnvio = 0;
  const envios = [];
  let pausadoAte = 0;
  let falhasSeguidas = 0;
  let foraDoArAte = 0;          // depois de 3 falhas seguidas, a Tabela fica 1 h sem ser consultada
  let corrente = Promise.resolve();
  const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
  const erro = (msg, extra = {}) => Object.assign(new Error(msg), extra);

  function consultar(pedido) {
    const tarefa = corrente.then(async () => {
      if (Date.now() < pausadoAte) throw erro(`o jogo pediu para ir mais devagar; consultas pausadas por ~${Math.ceil((pausadoAte - Date.now()) / 60000)} min`);
      if (Date.now() < foraDoArAte) throw erro('a Tabela de preços do jogo não está respondendo; nova tentativa daqui a pouco (use as vendas guardadas)');
      const conta = M.contaAtiva();
      if (conta < 0 || !M.algumaJogando()) throw erro('precisa de uma conta jogando', { semConta: true });
      const espera = ultimoEnvio + RITMO.entreMs - Date.now();
      if (espera > 0) await dormir(espera);
      while (envios.length && Date.now() - envios[0] > 60000) envios.shift();
      if (envios.length >= RITMO.porMinuto) { await dormir(60000 - (Date.now() - envios[0]) + 50); envios.shift(); }
      ultimoEnvio = Date.now();
      envios.push(ultimoEnvio);
      const meu = ++seq;
      return new Promise((ok, falha) => {
        const timer = setTimeout(() => { if (pendente && pendente.seq === meu) { pendente = null; contarFalha(); falha(erro('o jogo não respondeu')); } }, RITMO.esperaMs);
        pendente = { seq: meu, ok, falha, timer };
        M.pedir(conta, { tipo: 'historico', seq: meu, ...pedido });
      });
    });
    corrente = tarefa.catch(() => {});
    return tarefa;
  }
  function contarFalha() {
    if (++falhasSeguidas >= 3) { foraDoArAte = Date.now() + 60 * 60 * 1000; falhasSeguidas = 0; }
  }
  // chegou uma página da Tabela (pedida pelo app ou aberta por você no jogo): guarda sempre; se for a resposta esperada, libera a fila
  M.ouvir('historico', (_conta, d) => {
    guardarVendas(Array.isArray(d.vendas) ? d.vendas : []);
    if (pendente && (d.seq == null || d.seq === pendente.seq)) {
      const p = pendente; pendente = null; clearTimeout(p.timer);
      falhasSeguidas = 0; foraDoArAte = 0;
      p.ok(d);
    }
    desenharCacheLogo();
  });
  M.ouvir('erro', (_conta, d) => {
    const msg = String(d.msg || '');
    const calma = /devagar|desacelera|muitas mensagens|flood|slow down|too many|rate.?limit/i.test(msg);
    if (calma) pausadoAte = Date.now() + RITMO.pausaMs;
    if (!pendente) return;
    const p = pendente; pendente = null; clearTimeout(p.timer);
    if (!calma) contarFalha();
    p.falha(erro(calma ? 'o jogo pediu para ir mais devagar; consultas pausadas por 3 min' : `o jogo recusou a consulta (${msg.slice(0, 80)})`));
  });

  // Atualiza as vendas de uma busca (nome da espécie) numa moeda: lê página por página até chegar no que já tinha, no fim
  // da lista, em vendas de mais de 30 dias ou em RITMO.maxPaginas. Uma busca atualizada há menos de 30 min não é refeita.
  const emAndamento = new Map();
  function sincronizar(busca, moeda, shiny, aoProgresso, maxPaginas = RITMO.maxPaginas) {
    const chave = `${busca.toLowerCase()}|${moeda}|${shiny ? 1 : 0}`;
    if (emAndamento.has(chave)) return emAndamento.get(chave);
    const b = buscas.get(chave);
    if (b && Date.now() - b.em < RITMO.refrescoMs) return Promise.resolve({ paginas: 0, novas: 0, recente: true });
    const tarefa = (async () => {
      let maxId = b ? b.maxId : 0, novas = 0, paginas = 0;
      const limite = Date.now() - JANELA_MS;
      for (let pagina = 0; pagina < maxPaginas; pagina++) {
        if (aoProgresso) aoProgresso(pagina + 1);
        const r = await consultar({ pagina, moeda, busca, soShiny: shiny });
        paginas++;
        const lista = Array.isArray(r.vendas) ? r.vendas : [];
        novas += guardarVendas(lista);
        const ids = lista.map((v) => v.id);
        const jaTinha = b && b.maxId && ids.some((id) => id <= b.maxId);
        if (ids.length) maxId = Math.max(maxId, ...ids);
        if (!r.temMais || !r.n || jaTinha || lista.some((v) => v.em < limite)) break;
      }
      const nova = { chave, em: Date.now(), maxId };
      buscas.set(chave, nova);
      gravar('buscas', [nova]);
      return { paginas, novas };
    })();
    emAndamento.set(chave, tarefa);
    tarefa.finally(() => emAndamento.delete(chave)).catch(() => {});
    return tarefa;
  }

  // ---------------- estimativa ----------------
  const todas = () => [...vendas.values()];
  // espécie pelo nome digitado: a mais vendida com aquele nome exato nas vendas guardadas
  function especiePorNome(nome) {
    const n = nome.trim().toLowerCase();
    const conta = new Map();
    for (const v of vendas.values()) if (v.nome && v.nome.toLowerCase() === n) conta.set(v.especie, (conta.get(v.especie) || 0) + 1);
    let melhor = 0, max = 0;
    for (const [e, c] of conta) if (c > max) { max = c; melhor = e; }
    return melhor;
  }
  const taxa = (preco, moeda) => (moeda === 'orb' && M.formulas && M.formulas.taxaPokemonGema ? M.formulas.taxaPokemonGema(preco) : preco * 0.15);
  const liquido = (preco, moeda) => Math.floor(preco - taxa(preco, moeda));

  // Selo para os Encontrados das metas: usa só as vendas já guardadas (não consulta nada na hora). Sem base suficiente, não diz nada
  // e agenda uma atualização daquela espécie em segundo plano (no máximo uma por minuto).
  let ultimoFundo = 0;
  function seloOferta(o) {
    if (!o || !o.especie || !(o.preco > 0)) return '';
    const est = Motor.estimar({ especie: o.especie, shiny: o.shiny, potencia: o.potencia || 1, nota: o.nota || null, level: o.level || 0 }, todas(), { moeda: o.moeda });
    const c = Motor.comparar(o.preco, est);
    if (!c) {
      if (o.poke && Date.now() - ultimoFundo > 60000 && M.algumaJogando()) { ultimoFundo = Date.now(); sincronizar(o.poke, o.moeda, !!o.shiny).catch(() => {}); }
      return '';
    }
    if (c.tipo === 'desconto') return ` · ${c.pct}% abaixo do preço estimado (${fmt(est.justo)})`;
    if (c.tipo === 'caro') return ` · ${c.pct}% acima do preço estimado (${fmt(est.justo)})`;
    return ` · perto do preço estimado (${fmt(est.justo)})`;
  }

  // ---------------- tela ----------------
  let meus = [];   // pokémon de todas as contas abertas, lidos com "Ler meus pokémon": { ...pokémon, conta, emCampo }
  const numeroBr = (s) => { const n = Number(String(s || '').replace(',', '.')); return Number.isFinite(n) ? n : null; };
  const estado = (t) => { $('#pr-estado').textContent = t || ''; };
  const quando = (em) => { const d = (Date.now() - em) / DIA; return d < 1 / 24 ? 'agora há pouco' : d < 1 ? `há ${Math.round(d * 24)} h` : `há ${Math.round(d)} d`; };

  // Lê os pokémon de TODAS as contas abertas (até 4), cada uma pela própria página. Uma conta que ainda não entrou ou não recebeu a lista
  // do jogo fica de fora e o aviso diz qual.
  // Só entram os que têm nota 3,5 ou mais (o mínimo do Mercado no jogo) e os que chegam a 3,5 na última evolução; esses são estimados
  // como a forma evoluída (é ela que vai à venda). Só a nota decide: shiny, P5 e lendário/mítico abaixo de 3,5 também ficam de fora.
  // A nota vem da página da conta, com as fórmulas do próprio jogo (webview-preload.js, __pimMercadoVendaveis).
  function filtrarVendaveis(pokemons, v) {
    if (!v || !v.ok) return { lista: pokemons, fora: 0, evoluindo: 0, semRegra: true };
    const min = (v.min && v.min.nota) || 3.5, nivelMin = (v.min && v.min.level) || 50;
    const lista = [];
    let fora = 0, evoluindo = 0;
    for (const p of pokemons) {
      const n = v.pokemons && v.pokemons[p.id];
      if (!n) { fora++; continue; }
      if (n.nota != null && n.nota >= min - 1e-9) { lista.push({ ...p, nota: n.nota, nivelMin }); continue; }
      if (n.final && n.final.nota >= min - 1e-9) {
        evoluindo++;
        lista.push({ ...p, evolucao: p.nome, especieAntes: p.speciesId, speciesId: n.final.especie, nome: n.final.nome, nota: n.final.nota, nivelMin });
        continue;
      }
      fora++;
    }
    return { lista, fora, evoluindo, min };
  }
  const lidas = new Map();   // conta -> quantos pokémon
  async function lerMeus() {
    const abertas = [0, 1, 2, 3].filter((i) => M.refConta(i));
    if (!abertas.length) { estado('Abra uma conta no Jogo para ler os seus pokémon.'); return; }
    estado(`Lendo os pokémon de ${abertas.length === 1 ? M.nomeConta(abertas[0]) : `${abertas.length} contas`}…`);
    descartarLote();
    const novos = [], faltou = [];
    let fora = 0, evoluindo = 0, min = 3.5;
    const semRegra = [];
    lidas.clear();
    for (const conta of abertas) {
      let d = null, v = null;
      const wv = M.refConta(conta).wv;
      try { d = JSON.parse(await wv.executeJavaScript('window.__pimMercadoDados ? window.__pimMercadoDados() : ""') || 'null'); } catch (_) { d = null; }
      if (!d || !d.ok) { faltou.push(M.nomeConta(conta)); continue; }
      try { v = JSON.parse(await wv.executeJavaScript('window.__pimMercadoVendaveis ? window.__pimMercadoVendaveis() : ""') || 'null'); } catch (_) { v = null; }
      const f = filtrarVendaveis((d.pokemons || []).filter((p) => p.speciesId && p.nome), v);
      fora += f.fora; evoluindo += f.evoluindo; if (f.semRegra) semRegra.push(M.nomeConta(conta)); if (f.min) min = f.min;
      const daConta = f.lista.map((p) => ({ ...p, conta, emCampo: p.id === d.ativo }))
        .sort((a, b) => b.emCampo - a.emCampo || (b.nota || 0) - (a.nota || 0));
      lidas.set(conta, daConta.length);
      novos.push(...daConta);
    }
    meus = novos;
    pintarContas();
    pintarMeus();
    const resumo = [...lidas].map(([c, n]) => (n ? `${fmt(n)} de ${M.nomeConta(c)}` : `nenhum de ${M.nomeConta(c)}`)).join(', ');
    const notaMin = String(min).replace('.', ',');
    const comRegra = lidas.size > semRegra.length;
    const regra = (comRegra ? ` Só os de nota ${notaMin} ou mais${evoluindo ? ` e ${fmt(evoluindo)} que ${evoluindo === 1 ? 'chega' : 'chegam'} a ${notaMin} evoluindo (estimados já evoluídos)` : ''}${fora ? `; ${fmt(fora)} de fora por nota abaixo de ${notaMin} mesmo na última evolução` : ''}.` : '')
      + (semRegra.length ? ` Em ${semRegra.join(', ')} não deu para calcular a nota pela regra do jogo (recarregue a conta): ${semRegra.length === 1 ? 'nela aparecem' : 'nelas aparecem'} todos os pokémon.` : '');
    const faltaram = faltou.length ? ` ${faltou.join(', ')} ainda não ${faltou.length === 1 ? 'recebeu' : 'receberam'} a lista do jogo (entre na conta e espere carregar).` : '';
    estado(meus.length ? `Lidos ${resumo}.${regra} Escolha um pokémon na lista para preencher os campos.${faltaram}` : `Nenhum pokémon que dê para vender.${lidas.size ? regra : ''}${faltaram}`);
  }
  // o filtro de conta: "Todas as contas" e cada conta lida, com quantos pokémon
  function pintarContas() {
    const sel = $('#pr-conta');
    const antes = sel.value;
    limpar(sel);
    sel.appendChild(new Option(`Todas as contas${lidas.size > 1 ? ` (${fmt(meus.length)})` : ''}`, 'todas'));
    for (const [c, n] of lidas) sel.appendChild(new Option(`${M.nomeConta(c)} (${fmt(n)})`, String(c)));
    sel.value = [...sel.options].some((o) => o.value === antes) ? antes : 'todas';
    sel.disabled = lidas.size < 2;
  }
  // a lista de pokémon, agrupada por conta (no filtro "Todas") ou só da conta escolhida
  function pintarMeus() {
    const sel = $('#pr-meus');
    const filtro = $('#pr-conta').value;
    const lista = filtro === 'todas' ? meus : meus.filter((p) => String(p.conta) === filtro);
    limpar(sel);
    const de = filtro === 'todas' ? (lidas.size > 1 ? `${lidas.size} contas` : M.nomeConta([...lidas.keys()][0])) : M.nomeConta(Number(filtro));
    sel.appendChild(new Option(lista.length ? `Escolha um dos ${fmt(lista.length)} pokémon de ${de}` : 'Nenhum pokémon lido', ''));
    const rotulo = (p) => `${p.shiny ? '✨ ' : ''}${nomeDe(p)} · Nv ${fmt(p.level)} · P${p.potencia}${p.nota != null ? ` · nota ${String(p.nota).replace('.', ',')}${p.evolucao ? ' evoluído' : ''}` : ''}${faltaNivel(p)}${p.emCampo ? ' (em campo)' : ''}`;
    const porConta = new Map();
    for (const p of lista) { if (!porConta.has(p.conta)) porConta.set(p.conta, []); porConta.get(p.conta).push(p); }
    for (const [conta, ps] of porConta) {
      const grupo = porConta.size > 1 || filtro === 'todas' ? document.createElement('optgroup') : sel;
      if (grupo !== sel) { grupo.label = `${M.nomeConta(conta)} (${fmt(ps.length)})`; sel.appendChild(grupo); }
      for (const p of ps.slice(0, 1500)) grupo.appendChild(new Option(rotulo(p), `${conta}:${p.id}`));
    }
  }
  const nomeDe = (p) => (p.evolucao ? `${p.evolucao} → ${p.nome}` : p.nome);
  const faltaNivel = (p) => (p.nivelMin && (p.level || 0) < p.nivelMin ? ` · vende do Nv ${p.nivelMin}` : '');
  function preencherDe(valor) {
    const [conta, id] = String(valor).split(':');
    const p = meus.find((x) => String(x.conta) === conta && String(x.id) === id);
    if (!p) return;
    $('#pr-especie').value = p.nome;
    $('#pr-especie').dataset.especie = String(p.speciesId);
    $('#pr-level').value = p.level || '';
    $('#pr-nota').value = p.nota != null ? String(p.nota).replace('.', ',') : '';
    $('#pr-pot').value = String(Math.min(5, Math.max(1, p.potencia || 1)));
    $('#pr-shiny').checked = !!p.shiny;
    if (p.shiny) $('#pr-moeda').value = 'orb';
  }

  // ---------------- todos de uma vez ----------------
  // Estima todos os pokémon lidos: primeiro na hora, com as vendas guardadas; depois atualiza as vendas de cada espécie (as com mais
  // pokémon primeiro), na mesma fila lenta das consultas (até LOTE_PAGINAS páginas cada; o que foi atualizado há menos de 30 min
  // não é consultado de novo), e refaz os preços daquela espécie. Normais na moeda escolhida no formulário, shiny sempre em Gemas.
  const LOTE_PAGINAS = 3;
  const LOTE_LINHAS = 200;    // linhas desenhadas antes do "Mostrar todos"
  let lote = null;            // { ger, itens: [{ p, moeda, chave, est }], status: Map(chave -> fila|buscando|pronta|falhou), feitas, total, fim, motivo, atual, todos }
  let loteGer = 0;
  const vendasPorEspecie = () => { const m = new Map(); for (const v of vendas.values()) { if (!m.has(v.especie)) m.set(v.especie, []); m.get(v.especie).push(v); } return m; };
  function reestimar(itens) {
    const mapa = vendasPorEspecie(), agora = Date.now();
    for (const it of itens) {
      const p = it.p;
      it.est = Motor.estimar({ especie: p.speciesId, shiny: !!p.shiny, potencia: p.potencia || 1, nota: p.nota ?? null, level: p.level || 0 }, mapa.get(p.speciesId) || [], { moeda: it.moeda, agora });
    }
  }
  function descartarLote() {
    loteGer++; lote = null;
    if ($('#pr-lote')) $('#pr-lote').hidden = true;
    pintarBotaoLote();
  }
  function pintarBotaoLote() {
    const rodando = !!(lote && !lote.fim);
    $('#pr-todos span').textContent = rodando ? 'Parar' : 'Estimar todos';
    $('#pr-todos').classList.toggle('on', rodando);
  }
  async function estimarTodos() {
    if (lote && !lote.fim) {
      lote.fim = true; lote.motivo = 'Parado. As espécies que faltaram usam só as vendas já guardadas; "Estimar todos" de novo continua de onde parou.';
      pintarLote(); return;
    }
    if (!meus.length) await lerMeus();
    if (!meus.length) return;
    await pronto;
    const moedaNormal = $('#pr-moeda').value === 'gold' ? 'gold' : 'orb';
    const ger = ++loteGer;
    const itens = meus.map((p) => {
      const moeda = p.shiny ? 'orb' : moedaNormal;
      return { p, moeda, chave: `${p.nome.toLowerCase()}|${moeda}|${p.shiny ? 1 : 0}` };
    });
    reestimar(itens);
    const grupos = new Map();
    for (const it of itens) { if (!grupos.has(it.chave)) grupos.set(it.chave, []); grupos.get(it.chave).push(it); }
    const fila = [...grupos.values()].sort((a, b) => b.length - a.length || a[0].p.nome.localeCompare(b[0].p.nome));
    lote = { ger, itens, status: new Map(fila.map((g) => [g[0].chave, 'fila'])), feitas: 0, total: fila.length, fim: false, motivo: '', atual: '', todos: false };
    $('#pr-lote').hidden = false;
    pintarLote();
    if (!M.algumaJogando()) { lote.fim = true; lote.motivo = 'Sem conta jogando: preços só com as vendas já guardadas.'; pintarLote(); return; }
    for (const grupo of fila) {
      if (ger !== loteGer || lote.fim) break;
      const { chave, moeda, p } = grupo[0];
      lote.status.set(chave, 'buscando'); lote.atual = p.nome;
      pintarLoteLogo();
      try {
        await sincronizar(p.nome, moeda, !!p.shiny, null, LOTE_PAGINAS);
      } catch (e) {
        if (ger !== loteGer) return;
        lote.status.set(chave, 'falhou');
        if (!lote.fim) {
          lote.fim = true;
          lote.motivo = `Parou em ${p.nome}: ${e.message}. As espécies que faltaram usam só as vendas já guardadas; "Estimar todos" de novo continua de onde parou.`;
        }
        break;
      }
      if (ger !== loteGer) return;
      lote.status.set(chave, 'pronta'); lote.feitas++;
      reestimar(grupo);
      pintarLoteLogo();
    }
    if (ger !== loteGer) return;
    lote.fim = true; lote.atual = '';
    reestimar(lote.itens);
    pintarLote();
    desenharCache();
  }
  let loteTimer = null;
  const pintarLoteLogo = () => { if (!loteTimer) loteTimer = setTimeout(() => { loteTimer = null; pintarLote(); }, 400); };
  function pintarLote() {
    pintarBotaoLote();
    if (!lote) return;
    const filtro = $('#pr-conta').value;
    const itens = lote.itens.filter((it) => filtro === 'todas' || String(it.p.conta) === filtro);
    const com = itens.filter((it) => it.est.ok);
    // somas pelo preço justo, por moeda (e por conta quando há mais de uma)
    const soma = (lista) => {
      const s = {};
      for (const it of lista) { const m = (s[it.moeda] ||= { n: 0, justo: 0, recebe: 0 }); m.n++; m.justo += it.est.justo; m.recebe += liquido(it.est.justo, it.moeda); }
      return ['orb', 'gold'].filter((m) => s[m]).map((m) => `${fmt(s[m].justo)} ${MOEDA[m]}`).join(' + ') || '—';
    };
    const resumo = $('#pr-lote-resumo');
    limpar(resumo);
    const rodando = !lote.fim;
    const somaTot = {};
    for (const it of com) { const m = (somaTot[it.moeda] ||= { n: 0, justo: 0, recebe: 0 }); m.n++; m.justo += it.est.justo; m.recebe += liquido(it.est.justo, it.moeda); }
    const cartoes = el('div', 'mc-cartoes-grade pr-lote-somas');
    for (const m of ['orb', 'gold']) {
      if (!somaTot[m]) continue;
      const c = el('div', 'card mc-cartao pr-faixa pr-destaque');
      c.append(el('small', 'lv-muted', `Soma pelo preço justo · ${fmt(somaTot[m].n)} pokémon`), el('b', '', `${fmt(somaTot[m].justo)} ${MOEDA[m]}`),
        el('small', 'lv-muted', `você recebe ≈ ${fmt(somaTot[m].recebe)} depois da taxa`));
      cartoes.appendChild(c);
    }
    if (cartoes.children.length) resumo.appendChild(cartoes);
    const linhas = [];
    if (rodando) linhas.push(`Atualizando as vendas: espécie ${fmt(Math.min(lote.feitas + 1, lote.total))} de ${fmt(lote.total)}${lote.atual ? ` (${lote.atual})` : ''}… São no máximo 12 consultas por minuto, então pode levar alguns minutos. Os preços abaixo já usam as vendas guardadas e melhoram conforme chegam mais.`);
    else if (lote.motivo) linhas.push(lote.motivo);
    else linhas.push(`Vendas de ${fmt(lote.total)} ${lote.total === 1 ? 'espécie atualizadas' : 'espécies atualizadas'} (até ${LOTE_PAGINAS} páginas cada). Para ver todas as vendas de um pokémon, use "Detalhes".`);
    const sem = itens.length - com.length;
    if (sem) linhas.push(`${fmt(sem)} sem estimativa (poucas vendas parecidas nos últimos 30 dias${rodando ? ' ou ainda na fila' : ''}).`);
    if (filtro === 'todas' && lidas.size > 1) {
      linhas.push([...lidas.keys()].map((c) => `${M.nomeConta(c)}: ${soma(com.filter((it) => it.p.conta === c))}`).join(' · '));
    }
    for (const t of linhas) resumo.appendChild(el('div', 'lv-muted mc-estado', t));
    // a lista: maior preço justo primeiro (Gemas antes de Coins), depois os sem estimativa
    const lista = $('#pr-lote-lista');
    limpar(lista);
    const ord = itens.slice().sort((a, b) => (b.est.ok - a.est.ok) || (a.moeda === b.moeda ? 0 : a.moeda === 'orb' ? -1 : 1) || ((b.est.justo || 0) - (a.est.justo || 0)));
    const mostrar = lote.todos ? ord : ord.slice(0, LOTE_LINHAS);
    for (const it of mostrar) {
      const p = it.p, est = it.est;
      const ln = el('div', 'mc-linha pr-lote-linha');
      const img = el('img', 'mc-sprite'); img.alt = ''; img.loading = 'lazy'; img.src = `assets/sprites/${p.shiny ? 'shiny/' : ''}${p.speciesId}.png`;
      img.onerror = () => { img.hidden = true; };
      const info = el('div', 'mc-info');
      info.append(el('b', '', `${p.shiny ? '✨ ' : ''}${nomeDe(p)}`),
        el('small', 'lv-muted', `${M.nomeConta(p.conta)} · Nv ${fmt(p.level)} · P${p.potencia}${p.nota != null ? ` · nota ${String(p.nota).replace('.', ',')}${p.evolucao ? ' evoluído' : ''}` : ''}${faltaNivel(p)}${p.emCampo ? ' · em campo' : ''}`));
      const preco = el('div', 'pr-lote-preco');
      if (est.ok) {
        preco.append(el('b', est.confianca === 'baixa' ? 'pr-incerto' : '', `${fmt(est.justo)} ${MOEDA[it.moeda]}`),
          el('small', 'lv-muted', `rápido ${fmt(est.rapido)} · esperar ${fmt(est.esperar)} · confiança ${est.confianca}`));
      } else {
        const st = lote.status.get(it.chave);
        const txt = rodando && st === 'buscando' ? 'buscando vendas…' : rodando && st === 'fila' ? 'na fila' : est.motivo === 'poucas' ? 'poucas vendas parecidas' : 'sem vendas nos últimos 30 dias';
        preco.append(el('small', 'lv-muted', txt));
      }
      const det = el('button', 'btn', 'Detalhes'); det.type = 'button';
      det.title = 'Preencher o formulário com este pokémon e ver as vendas parecidas';
      det.addEventListener('click', () => detalhar(it));
      ln.append(img, info, preco, det);
      lista.appendChild(ln);
    }
    if (ord.length > mostrar.length) {
      const mais = el('button', 'btn pr-lote-mais', `Mostrar todos (${fmt(ord.length)})`); mais.type = 'button';
      mais.addEventListener('click', () => { lote.todos = true; pintarLote(); });
      lista.appendChild(mais);
    }
    if (!itens.length) lista.appendChild(el('div', 'lv-muted mc-estado', 'Nenhum pokémon desta conta.'));
  }
  function detalhar(it) {
    const valor = `${it.p.conta}:${it.p.id}`;
    preencherDe(valor);
    if ([...$('#pr-meus').options].some((o) => o.value === valor)) $('#pr-meus').value = valor;
    $('#pr-especie').dataset.nome = it.p.nome;
    $('#pr-moeda').value = it.moeda;
    $('#pr-form').scrollIntoView({ block: 'start', behavior: 'smooth' });
    estimarDoFormulario();
  }

  let geracao = 0;
  async function estimarDoFormulario(ev) {
    if (ev) ev.preventDefault();
    const nome = $('#pr-especie').value.trim();
    if (!nome) { estado('Escreva a espécie ou escolha um dos seus pokémon.'); return; }
    const shiny = $('#pr-shiny').checked;
    let moeda = $('#pr-moeda').value === 'gold' ? 'gold' : 'orb';
    let aviso = '';
    if (shiny && moeda === 'gold') { moeda = 'orb'; $('#pr-moeda').value = 'orb'; aviso = 'Shiny só se vende em Gemas: a estimativa é em Gemas. '; }
    const alvoBase = { shiny, potencia: Number($('#pr-pot').value) || 1, nota: numeroBr($('#pr-nota').value), level: Math.round(numeroBr($('#pr-level').value) || 0) };
    const g = ++geracao;
    $('#pr-resultado').hidden = true;
    await pronto;
    if (M.algumaJogando()) {
      try {
        const r = await sincronizar(nome, moeda, shiny, (pag) => { if (g === geracao) estado(`${aviso}Buscando vendas de ${nome} na Tabela de preços do jogo… página ${pag}`); });
        if (g !== geracao) return;
        if (r.recente) aviso += 'Vendas atualizadas há menos de 30 min. ';
      } catch (e) {
        if (g !== geracao) return;
        aviso += `Não deu para atualizar agora (${e.message}); usando as vendas guardadas. `;
      }
    } else aviso += 'Sem conta jogando: usando só as vendas guardadas. ';
    const especie = (nome.toLowerCase() === ($('#pr-especie').dataset.nome || '').toLowerCase() && Number($('#pr-especie').dataset.especie)) || especiePorNome(nome);
    if (!especie) { estado(`${aviso}Nenhuma venda de "${nome}" nos últimos 30 dias. Confira o nome (como aparece no jogo).`); desenharCache(); return; }
    const est = Motor.estimar({ ...alvoBase, especie }, todas(), { moeda });
    desenharResultado(nome, alvoBase, est, aviso);
    desenharCache();
  }

  function desenharResultado(nome, alvo, est, aviso) {
    if (!est.ok) {
      const outras = est.vendasEspecie - est.candidatas;
      const dica = est.candidatas === 0 && outras > 0 ? ` Há ${outras} venda(s) ${alvo.shiny ? 'não shiny' : 'shiny'} desta espécie, mas shiny e não shiny têm preços muito diferentes.` : '';
      estado(`${aviso}${est.candidatas ? `Só ${est.candidatas} venda(s) parecida(s) de ${nome} em ${MOEDA[est.moeda || $('#pr-moeda').value]} nos últimos 30 dias: pouco para estimar.` : `Nenhuma venda ${alvo.shiny ? 'shiny ' : ''}de ${nome} em ${MOEDA[$('#pr-moeda').value]} nos últimos 30 dias.`}${dica}`);
      return;
    }
    estado(aviso.trim());
    const moeda = MOEDA[est.moeda];
    const faixas = $('#pr-faixas');
    limpar(faixas);
    const cartao = (rotulo, valor, sub, dica) => {
      const c = el('div', 'card mc-cartao pr-faixa');
      c.title = dica;
      c.append(el('small', 'lv-muted', rotulo), el('b', '', `${fmt(valor)} ${moeda}`), el('small', 'lv-muted', sub));
      return c;
    };
    faixas.append(
      cartao('Vender rápido', est.rapido, `você recebe ≈ ${fmt(liquido(est.rapido, est.moeda))}`, 'Abaixo de 3 em cada 4 vendas parecidas: deve sair logo'),
      cartao('Preço justo', est.justo, `você recebe ≈ ${fmt(liquido(est.justo, est.moeda))}`, 'O meio das vendas parecidas'),
      cartao('Esperar', est.esperar, `você recebe ≈ ${fmt(liquido(est.esperar, est.moeda))}`, 'Acima de 3 em cada 4 vendas parecidas: pode demorar'),
    );
    faixas.lastChild.previousSibling.classList.add('pr-destaque');
    $('#pr-conf').textContent = `Confiança ${est.confianca} · baseada em ${est.usadas} venda(s) parecida(s) de ${est.vendasEspecie} desta espécie em ${moeda} nos últimos 30 dias. Estimativa, não garantia.`;
    const lista = $('#pr-vendas');
    limpar(lista);
    for (const v of est.comparaveis) {
      const ln = el('div', 'mc-linha');
      const img = el('img', 'mc-sprite'); img.alt = ''; img.src = `assets/sprites/${v.shiny ? 'shiny/' : ''}${v.especie}.png`;
      img.onerror = () => { img.hidden = true; };
      const info = el('div', 'mc-info');
      info.append(el('b', '', `${fmt(v.preco)} ${moeda}`),
        el('small', 'lv-muted', `${v.shiny ? '✨ ' : ''}${v.nome} · Nv ${fmt(v.level)} · P${v.potencia}${v.nota != null ? ` · nota ${String(v.nota).replace('.', ',')}` : ''} · vendido ${quando(v.em)}`));
      const pc = el('span', 'pr-parecido lv-muted', `${Math.round(v.parecido * 100)}% parecido`);
      pc.title = 'Quanto esta venda pesou na conta (potência, nota, nível e idade da venda)';
      ln.append(img, info, pc);
      lista.appendChild(ln);
    }
    $('#pr-resultado').hidden = false;
  }

  let cacheTimer = null;
  const desenharCacheLogo = () => { if (!cacheTimer) cacheTimer = setTimeout(() => { cacheTimer = null; desenharCache(); }, 1500); };
  function desenharCache() {
    const alvo = $('#pr-cache');
    if (!alvo) return;
    const especies = new Set([...vendas.values()].map((v) => v.especie)).size;
    const pausa = Date.now() < pausadoAte ? ` · consultas pausadas a pedido do jogo por mais ~${Math.ceil((pausadoAte - Date.now()) / 60000)} min` : '';
    alvo.textContent = vendas.size
      ? `${fmt(vendas.size)} ${vendas.size === 1 ? 'venda' : 'vendas'} de ${fmt(especies)} ${especies === 1 ? 'espécie guardada' : 'espécies guardadas'} neste computador (últimos 30 dias)${pausa}.`
      : `Nenhuma venda guardada ainda: elas chegam quando você estima um pokémon ou abre a Tabela de preços no jogo${pausa}.`;
  }
  async function apagarCache() {
    const antes = vendas.size;
    vendas.clear(); buscas.clear();
    try { const tx = db.transaction(['vendas', 'buscas'], 'readwrite'); tx.objectStore('vendas').clear(); tx.objectStore('buscas').clear(); } catch (_) { /* sem banco */ }
    $('#pr-resultado').hidden = true;
    desenharCache();
    estado(antes ? `${fmt(antes)} vendas apagadas.` : '');
  }

  function iniciar() {
    if (!$('#pr-form')) return;
    $('#pr-form').addEventListener('submit', estimarDoFormulario);
    $('#pr-ler').addEventListener('click', lerMeus);
    $('#pr-meus').addEventListener('change', (e) => preencherDe(e.target.value));
    $('#pr-conta').addEventListener('change', () => { pintarMeus(); pintarLote(); });
    $('#pr-todos').addEventListener('click', estimarTodos);
    // ao escolher da lista, guarda a espécie exata; se o nome for editado à mão, ela é procurada de novo pelo nome
    $('#pr-meus').addEventListener('change', () => { $('#pr-especie').dataset.nome = $('#pr-especie').value; });
    $('#pr-especie').addEventListener('input', () => { delete $('#pr-especie').dataset.especie; delete $('#pr-especie').dataset.nome; });
    $('#pr-shiny').addEventListener('change', (e) => { if (e.target.checked) $('#pr-moeda').value = 'orb'; });
    $('#pr-limpar').addEventListener('click', apagarCache);
    M.aoAbrir('precos', () => { desenharCache(); if (!meus.length && M.algumaJogando()) lerMeus(); });
    desenharCache();
  }
  iniciar();
  raiz.MercadoPrecos = { Motor, seloOferta, sincronizar, estimar: (alvo, moeda) => Motor.estimar(alvo, todas(), { moeda }) };
})(typeof window !== 'undefined' ? window : globalThis);
