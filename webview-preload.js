const { ipcRenderer, webFrame } = require('electron');

// Lê, das mensagens de ESTADO que o próprio jogo já recebe, (1) os canais oficiais da Twitch e da Kick e (2) o bônus de stream
// da conta (Twitch e Kick: vínculo, % e até quando cada bônus resgatado vale). A aba Lives usa
// isso sozinha, sem ninguém precisar abrir janela nem clicar em nada.
// Só interpreta mensagens "welcome", "estado", "batalha", "market" e "pvp" (desta, só o time salvo; o tipo vem no começo do texto): o chat do jogo e qualquer outra mensagem
// nunca são lidos. As de "market" alimentam a aba Mercado (ver mais abaixo). A importação dos canais é baseada no game-channels.js do PokeFarm
// (MIT, © PokeFarm contributors — ver PokeFarm-LICENSE.txt).
function watchGame() {
  if (window.top !== window || !/(^|\.)pokeidle\.io$/.test(location.hostname) || window.__pimWatchingGame) return;
  window.__pimWatchingGame = true;
  const catalog = new Map();
  const bonus = { tw: null, kk: null, offset: 0 };
  let ultimo = '';
  const minusculo = (x) => (typeof x === 'string' ? x.trim().toLowerCase().slice(0, 40) : '');
  const numero = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0);
  const lista = (x, max = 60) => (Array.isArray(x) ? x.slice(0, max) : []);
  const add = (platform, raw) => {
    const channel = minusculo(raw);
    if (!/^[a-z0-9_-]{2,40}$/.test(channel) || catalog.size >= 200) return;
    catalog.set(`${platform}:${channel}`, { platform, channel });
  };
  const publicar = () => {
    const dados = { canais: [...catalog.values()].sort((a, b) => `${a.platform}:${a.channel}`.localeCompare(`${b.platform}:${b.channel}`)), bonus };
    const assinatura = JSON.stringify(dados);
    if (assinatura === ultimo) return;
    ultimo = assinatura;
    window.postMessage({ __pimGame: JSON.parse(assinatura) }, location.origin);
  };
  // Desde 04/11/2026 a Twitch funciona como a Kick: horas de bônus resgatadas com os pontos do canal (antes o jogo contava quem estava no chat)
  const resumoTwitch = (tw) => ({
    vinculado: !!(tw.vinculado ?? tw.login), login: minusculo(tw.login), pct: numero(tw.pct),
    bonus: { xp: numero(tw.bonus && tw.bonus.xp), captura: numero(tw.bonus && tw.bonus.captura), shiny: numero(tw.bonus && tw.bonus.shiny) },
    oficiais: lista(tw.oficiais, 100).map((o) => ({ login: minusculo(o && o.login), aoVivo: !!(o && o.aoVivo), ativo: !!(o && o.ativo) })).filter((o) => o.login),
  });
  const resumoKick = (kk) => ({
    vinculado: !!(kk.vinculado ?? kk.login), login: minusculo(kk.login), pct: numero(kk.pct),
    bonus: { xp: numero(kk.bonus && kk.bonus.xp), captura: numero(kk.bonus && kk.bonus.captura), shiny: numero(kk.bonus && kk.bonus.shiny) },
    oficiais: lista(kk.oficiais, 100).map((o) => ({ slug: minusculo(o && o.slug), aoVivo: !!(o && o.aoVivo), ativo: !!(o && o.ativo) })).filter((o) => o.slug),
  });

  // ---- Mercado (aba Mercado) ----
  // LEITURA: as ofertas, os eventos de batalha/mercado e o saldo que o próprio jogo já recebe (mensagens "market", "batalha",
  // "oferenda", "erro" e o estado do jogador). PEDIDOS: só as consultas de leitura de __pimMercadoPedir, as mesmas que a tela do
  // mercado do jogo faz. Nada de comprar, vender, cancelar nem oferecer.
  let socketJogo = null;
  let ultimoComandoEm = 0;
  // Avisos do jogo que param a conexão (o mesmo ALERTAS_DO_SOCKET do cliente, v1.416): o jogo fecha o socket por conta própria e mostra o
  // aviso no quadro. A barra da conta mostra o motivo em vez de "Reconectando". Na rede cheia o próprio jogo tenta de novo a cada 30 s.
  const ALERTAS_JOGO = {
    'login.limiteOnlineIp': 'redecheia', 'login.limiteOnlineIpLista': 'redecheia',
    'auth.contaBanida': 'banida', 'auth.contaExcluida': 'excluida',
    'auth.ipBanido': 'recusada', 'auth.provedorBanido': 'recusada',
    'auth.sessaoInvalida': 'login', 'auth.precisaLogin': 'login', 'login.precisaNick': 'nick',
  };
  let alertaJogo = '';
  let naFila = false, entrou = false;   // da conexão atual: esperando o servidor deixar entrar / já entrou
  const texto = (x) => (typeof x === 'string' ? x.trim().slice(0, 80) : '');
  const inteiro = (x) => (Number.isSafeInteger(x) && x > 0 ? x : 0);
  const moedaDe = (x) => (['orb', 'orbs', 'gema', 'gemas', 'gems', 'diamante'].includes(String(x).toLowerCase()) ? 'orb' : 'gold');
  const emitir = (obj) => window.postMessage({ __pimMercado: obj }, location.origin);
  let especiesJogo = null;   // catálogo do jogo, só quando uma meta filtra por BST (ver __pimMercadoPedir)
  const bstDe = (id) => {
    const e = especiesJogo && especiesJogo.get(id);
    return e ? ['baseHp', 'baseAtk', 'baseDef', 'baseSpAtk', 'baseSpDef', 'baseSpeed'].reduce((s, k) => s + numero(e[k]), 0) : 0;
  };
  const ofertaDe = (a, extra, todas) => {
    if (!a || typeof a !== 'object' || !numero(a.id)) return null;
    if (!todas && (a.comprador || (a.estado && a.estado !== 'aberto'))) return null;
    const f = a.ficha && typeof a.ficha === 'object' ? a.ficha : {};
    const diamante = a.tipo === 'diamante';
    return {
      id: numero(a.id), vendedor: texto(a.vendedor || a.vendedorNome || a.seller || a.dono),
      preco: numero(a.preco), qtd: numero(a.qtd) || 1, moeda: moedaDe(a.moeda || extra.moeda),
      itemId: diamante ? 999999 : numero(a.itemId || f.itemId || extra.itemId), itemNome: texto(a.itemNome),
      poke: texto(a.pokemonNome || f.nome), especie: numero(f.speciesId), pokemonId: numero(a.pokemonId || f.id),
      shiny: !!(a.shiny || a.isShiny || f.shiny || f.isShiny), potencia: numero(a.potencia || f.potencia), nota: numero(f.nota || a.nota), level: numero(f.level || a.level),
      q: numero(f.quality ?? f.qualidade), bst: bstDe(f.speciesId),
      ivs: f.ivs && typeof f.ivs === 'object' ? Object.fromEntries(['hp', 'atk', 'def', 'spAtk', 'spDef', 'speed'].map((k) => [k, numero(f.ivs[k])])) : null,
      liberaEm: numero(a.compravelEm), expiraEm: numero(a.expiraEm),
      aberto: !(a.comprador || (a.estado && a.estado !== 'aberto')),
    };
  };
  const lerMercado = (txt) => {
    try {
      const p = JSON.parse(txt);
      const aba = String(p.aba || '');
      // Histórico de vendas (a "Tabela de preços" do jogo): alimenta a aba Preços (mercado-precos.js). Vale tanto a resposta a um
      // pedido do app quanto a de quando você abre a Tabela no jogo. Guarda só preço, moeda, data e a ficha resumida: nunca nicks.
      if (aba === 'historicoGlobal') {
        const vendas = lista(p.linhas, 200).map((l) => {
          const f = l && l.ficha && typeof l.ficha === 'object' ? l.ficha : null;
          if (!f || (l.tipo && l.tipo !== 'pokemon') || !numero(l.id)) return null;
          const ivs = f.ivs && typeof f.ivs === 'object' ? Object.values(f.ivs).reduce((s, v) => s + numero(v), 0) : 0;
          return {
            id: numero(l.id), em: numero(l.em), moeda: moedaDe(l.moeda), preco: numero(l.bruto ?? l.preco),
            especie: numero(f.speciesId), nome: texto(f.nome), level: numero(f.level), nota: Number.isFinite(Number(f.nota)) ? Number(f.nota) : null,
            potencia: numero(f.potencia) || 1, quality: numero(f.quality ?? f.qualidade), shiny: !!(f.shiny || f.isShiny), ivTotal: numero(f.ivTotal) || ivs,
          };
        }).filter((v) => v && v.especie && v.preco > 0 && v.em > 0);
        emitir({ tipo: 'historico', seq: numero(p.seq) || null, pagina: numero(p.pagina), temMais: p.temMais === true, n: lista(p.linhas, 200).length, vendas });
        return;
      }
      if (aba.startsWith('historico')) return;
      if (aba === 'itens' && p.resumo && typeof p.resumo === 'object') {
        const resumo = {};
        for (const [id, r] of Object.entries(p.resumo).slice(0, 400)) {
          resumo[id] = Object.fromEntries(Object.entries(r && typeof r === 'object' ? r : {}).filter(([, v]) => typeof v === 'number').slice(0, 8));
        }
        emitir({ tipo: 'resumo', resumo });
        return;
      }
      const extra = aba === 'item' ? { itemId: p.itemId, moeda: p.moeda } : {};
      const bruto = [].concat(lista(p.anuncios, 200), lista(p.itens, 200), lista(p.linhas, 200), p.anuncio ? [p.anuncio] : []);
      if (aba === 'meus') {
        emitir({ tipo: 'meus', linhas: bruto.map((a) => ofertaDe(a, extra, true)).filter(Boolean).slice(0, 200) });
        return;
      }
      if (aba === 'cancelado') return;
      const ofertas = bruto.map((a) => { const o = ofertaDe(a, extra, false); guardarFicha(a, o); return o; }).filter(Boolean).slice(0, 200);
      // a lista de um item vai mesmo vazia: o Catálogo precisa saber que a consulta voltou ("sem ofertas", não "carregando")
      if (ofertas.length || aba === 'item') emitir({ tipo: 'ofertas', aba, itemId: numero(p.itemId), moeda: moedaDe(p.moeda), ofertas });
    } catch (_) { /* mensagem incompleta: espera a próxima */ }
  };

  // Eventos de batalha e de mercado, em lotes (a aba soma farm, confirma compras e registra o que aconteceu)
  const evFila = [];
  let evTimer = null;
  const empurrar = (e) => {
    evFila.push(e);
    if (!evTimer) evTimer = setTimeout(() => { evTimer = null; emitir({ tipo: 'eventos', lista: evFila.splice(0, 300) }); }, 600);
  };
  const EVENTOS_MERCADO = ['marketComprado', 'marketCompradoLote', 'marketVendido', 'marketCriado', 'marketCancelado', 'marketExpirou', 'marketDevolvido'];
  const lerBatalha = (txt) => {
    try {
      for (const e of lista(JSON.parse(txt).ev, 120)) {
        if (!e || typeof e.k !== 'string') continue;
        if (e.k === 'morte' && e.quem === 'selvagem' && !e.safari) {
          const bxp = (eu.campos && eu.campos.bonusXp) || {};   // multiplicadores de XP de agora (o servidor soma todos os bônus nestes dois)
          empurrar({
            k: 'morte', nome: texto(e.nome), xpT: numero(e.xpTreinador ?? e.xp), xpP: numero(e.xpPokemon ?? e.xp), ouro: numero(e.ouro),
            mTr: numero(bxp.tr) || 1, mPk: numero(bxp.pk) || 1,
            shiny: !!(e.shiny || e.isShiny),
            drops: lista(e.drops, 20).map((d) => ({ id: numero(d && d.itemId), nome: texto(d && d.nome), qtd: numero(d && d.qtd) || 1 })),
          });
        } else if (e.k === 'morte' && e.quem && e.quem !== 'selvagem') empurrar({ k: 'nocaute' });   // o seu pokémon desmaiou
        else if (e.k === 'xpPerdido') empurrar({ k: 'xpPerdido', qtd: numero(e.qtd) });
        else if (e.k === 'cura' || e.k === 'revive') empurrar({ k: e.k, itemId: numero(e.itemId) });   // uma poção/revive gasto por evento
        else if (e.k === 'bossMorto') {
          empurrar({
            k: 'boss', xpT: numero(e.xpTreinador ?? e.xp), xpP: numero(e.xpPokemon ?? e.xp), ouro: numero(e.valor),
            drops: lista(e.drops, 20).map((d) => ({ id: numero(d && d.itemId), nome: texto(d && d.nome), qtd: numero(d && d.qtd) || 1 })),
          });
        } else if (e.k === 'bossEntrou') empurrar({ k: 'bossEntrada', itemId: numero(e.entrada && e.entrada.itemId) || 70000, qtd: numero(e.entrada && e.entrada.qtd) || 1 });
        else if (e.k === 'compra') recompra.comprou(e);
        else if (e.k === 'hunt') automacao.porta(numero(e.trocaLivreEm));   // a porta de troca de hunt (o jogo segura trocas seguidas)
        else if (e.k === 'bola') empurrar({ k: 'bola', ok: !!e.sucesso, ballId: numero(e.ballId), shiny: !!e.shiny });
        else if (e.k === 'capturado' && e.pokemon) { empurrar({ k: 'capturado', nome: texto(e.pokemon.nome), shiny: !!e.pokemon.shiny }); automacao.capturou(); }
        else if (EVENTOS_MERCADO.includes(e.k)) {
          empurrar({ k: e.k, descricao: texto(e.descricao), id: numero(e.id), valor: numero(e.valor), moeda: moedaDe(e.moeda), qtd: numero(e.qtd) });
        } else if (e.k === 'oferenda') empurrar({ k: 'oferenda', pedra: texto(e.pedra), shiny: !!e.pedraShiny });
        else if (e.k === 'oferendaLote') empurrar({ k: 'oferendaLote', pedras: lista(e.pedras, 60).map((x) => texto(x && (x.pedra || x.nome))) });
      }
    } catch (_) { /* pacote incompleto */ }
  };

  // Conta parada na tela de entrada (a mesma conta que o jogo faz em `loginAVista`): a barra da conta avisa. Para de olhar quando a conta entra.
  let naEntrada = false;
  const olharEntrada = setInterval(() => {
    const portal = document.querySelector('#portal'), login = document.querySelector('#login');
    const agora = !!portal && !!login && !portal.classList.contains('hidden') && !login.classList.contains('hidden');
    if (agora !== naEntrada) { naEntrada = agora; emitir({ tipo: 'sessao', estado: agora ? 'login' : '' }); }
  }, 10000);

  // Espelho do estado do jogador (a mesma remontagem em delta que o cliente do jogo faz): saldo, pokémon, bolsa e proteções
  const eu = { campos: null, pokemons: new Map(), pokedex: {} };
  const PK_MAX = 7000;   // o jogo aceita 3.000 no depot e 3.000 na coleção (shared/teto-pokemon.mjs), mais a equipe
  // a Pokédex (abates "k" e capturas "c" por espécie) chega inteira no quadro cheio e depois em delta (dexMud/dexFora), como no cliente do jogo;
  // só o Bestiário (Guia > Bestiário) a lê
  const mesclarDex = (pokedex, dexMud, dexFora, cheio) => {
    if (cheio || (pokedex && typeof pokedex === 'object')) eu.pokedex = pokedex && typeof pokedex === 'object' ? { ...pokedex } : {};
    if (dexMud && typeof dexMud === 'object') Object.assign(eu.pokedex, dexMud);
    for (const chave of lista(dexFora, 5000)) delete eu.pokedex[chave];
  };
  const mesclar = (parcial) => {
    const { cheio, pokemons: todos, pkMud, pkFora, dexMud, dexFora, pokedex, ...resto } = parcial;
    if (cheio || !eu.campos) {
      eu.campos = resto;
      eu.pokemons = new Map(lista(todos, PK_MAX).map((k) => [k.id, k]));
      mesclarDex(pokedex, dexMud, dexFora, true);
      return;
    }
    mesclarDex(pokedex, dexMud, dexFora, false);
    Object.assign(eu.campos, resto);
    if (Array.isArray(todos)) eu.pokemons = new Map(todos.slice(0, PK_MAX).map((k) => [k.id, k]));
    for (const k of lista(pkMud, PK_MAX)) eu.pokemons.set(k.id, k);
    for (const id of lista(pkFora, PK_MAX)) eu.pokemons.delete(id);
  };
  let ultimoSaldo = '';
  let saldoTimer = null;
  const publicarSaldo = () => {
    saldoTimer = null;
    const c = eu.campos || {};
    const dados = { tipo: 'saldo', gold: numero(c.gold), orbs: numero(c.orbs), diamonds: numero(c.diamonds), hunt: texto(c.huntSlug), centro: !!c.noCentro, offset: bonus.offset, bxpTr: numero(c.bonusXp && c.bonusXp.tr) || 1, bxpPk: numero(c.bonusXp && c.bonusXp.pk) || 1, level: numero(c.level) };
    const assinatura = JSON.stringify(dados);
    if (assinatura !== ultimoSaldo) { ultimoSaldo = assinatura; emitir(dados); }
  };
  const pokeLite = (k) => ({
    id: numero(k.id), speciesId: numero(k.speciesId), nome: texto(k.nome), level: numero(k.level), shiny: !!k.shiny, potencia: numero(k.potencia) || 1,
    quality: numero(k.quality ?? k.qualidade), nota: Number.isFinite(Number(k.nota)) ? Number(k.nota) : null,
    ivTotal: numero(k.iv ?? k.ivTotal) || (k.ivs && typeof k.ivs === 'object' ? Object.values(k.ivs).reduce((s, v) => s + numero(v), 0) : 0),
    slot: k.slot == null ? null : numero(k.slot), held: numero(k.heldItemId),
    zmove: !!k.tmElemental, aoe: k.tmAoe === true || k.tmAoe === 1 || k.tmAoe === 'true',
  });
  // Leitura sob demanda (a aba pede quando precisa; nada disso fica em disco)
  // Bestiário (Guia > Bestiário): a mesma conta da tela do jogo (Mochila → Bestiário). A lista de espécies, os degraus e a chave da Pokédex
  // vêm dos módulos públicos do próprio jogo (shared/bestiario.mjs e shared/pokedex.mjs, os mesmos que o cliente importa); os tipos de cada
  // espécie, do catálogo que a /hunt já monta nesta página. Só leitura: nada é enviado ao jogo.
  let huntsBrutas = [];
  window.__pimBestiario = async () => {
    try {
      const P = window.__pokeidleHunt;
      if (!eu.campos || !huntsBrutas.length) return JSON.stringify({ ok: false, motivo: 'A conta ainda está carregando.' });
      if (!P || typeof P.carregarJogo !== 'function') return JSON.stringify({ ok: false, motivo: 'A /hunt não carregou nesta conta (ela traz o catálogo de espécies).' });
      const [b, dx, jogo] = await Promise.all([import(`${location.origin}/shared/bestiario.mjs`), import(`${location.origin}/shared/pokedex.mjs`), P.carregarJogo()]);
      const listaB = b.especiesDoBestiario(huntsBrutas, (id) => jogo.especies.get(id));
      const dex = eu.pokedex || {};
      // como o cliente lê uma espécie: a entrada da chave e, se o id for outro, a entrada antiga pelo id
      const abates = (pokeId, chave) => numero(dex[chave] && dex[chave].k) + (pokeId !== chave ? numero(dex[pokeId] && dex[pokeId].k) : 0);
      const especies = listaB.slice(0, 3000).map((e) => [numero(e.pokeId), texto((jogo.especies.get(e.pokeId) || {}).name), e.tipos.map(texto), numero(e.nivel), abates(e.pokeId, e.chave)]);
      return JSON.stringify({ ok: true, nivel: numero(eu.campos.level), degraus: b.BESTIARIO_DEGRAUS.map((g) => [numero(g.abates), numero(g.bp)]), especies });
    } catch (e) {
      return JSON.stringify({ ok: false, motivo: `Não deu para montar o Bestiário (${texto(String((e && e.message) || e)).slice(0, 120)}).` });
    }
  };

  window.__pimMercadoDados = () => {
    const c = eu.campos || {};
    return JSON.stringify({
      ok: !!eu.campos, ativo: c.activeId == null ? null : numero(c.activeId),
      itens: c.items && typeof c.items === 'object' ? c.items : {},
      vitrine: lista(c.vitrine, 600).map(numero), travados: lista(c.automation && c.automation.pokemonTravado, PK_MAX).map(numero),
      autoLock: numero(c.automation && c.automation.autoLockNotaMin), casas: numero(c.oferenda && c.oferenda.casas),
      pokemons: [...eu.pokemons.values()].slice(0, PK_MAX).map(pokeLite),
    });
  };

  // Quem pode ir ao Mercado da Comunidade, pela regra do próprio jogo (shared/nota-pokemon.mjs do pokeidle.io): shiny, P5 e
  // lendário/mítico sempre; os outros com nota 3,5 ou mais (MERCADO_POKEMON_MIN) e Nv 50. Também a nota que cada um teria na última
  // evolução (como "Potencial" na calculadora do jogo), para quem só chega a 3,5 evoluindo. As fórmulas e o catálogo de espécies
  // vêm dos módulos e JSONs do próprio jogo (os mesmos endereços que a página já usa), montados como o cliente monta. Só leitura.
  let notaJogo = null;
  const carregarNotaJogo = () => (notaJogo = notaJogo || (async () => {
    const imp = (c) => import(`${location.origin}/shared/${c}.mjs`);
    const js = (c) => fetch(`${location.origin}/assets/${c}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const [nota, ramif, linh, megas, cruz, outl, baseOut, lookOut, refino, mist] = await Promise.all(
      ['nota-pokemon', 'evolucoes-ramificadas', 'linhagem-nota', 'megas', 'evolucoes-cruzadas', 'outland', 'herdar-base-outland',
        'herdar-looktype-outland', 'refino-stats', 'mistico'].map(imp));
    const [cr, novos, outland, formas, lab, ovr] = await Promise.all(['creatures.json', 'creatures-novos.json', 'creatures-outland-novos.json',
      'creatures-formas.json', 'creatures-sprites-lab.json', 'creatures-audit-overrides.json'].map(js));
    if (!cr || !Array.isArray(cr.creatures) || !cr.creatures.length) throw new Error('sem o catálogo de espécies do jogo');
    // a mesma ordem do carregarCatalogoEspecies do cliente, só os passos que mexem em stats-base, aparência e evoluções
    const listaEsp = [...cr.creatures];
    for (const x of [novos, outland, formas]) if (x && Array.isArray(x.creatures)) listaEsp.push(...x.creatures);
    outl.aplicarRemapOutlandLista(listaEsp);
    for (const p of (lab && lab.patches) || []) { const c = listaEsp.find((x) => x.pokeId === p.pokeId); if (c && p.looktype) c.looktype = p.looktype; }
    for (const o of (ovr && ovr.overrides) || []) {
      const c = listaEsp.find((x) => x.pokeId === o.pokeId);
      if (c) for (const k of ['baseHp', 'baseAtk', 'baseDef', 'baseSpAtk', 'baseSpDef', 'baseSpeed']) if (typeof o[k] === 'number') c[k] = o[k];
    }
    lookOut.herdarLooktypeOutland(listaEsp);
    baseOut.herdarBaseOutland(listaEsp);
    cruz.aplicarCadeiasTruncadas(listaEsp);
    cruz.normalizarEvolveLevel600(listaEsp);
    const especies = new Map();
    for (const c of listaEsp) {
      if (outl.isEspelhoFantasmaPokeId(c.pokeId)) continue;
      if (outl.isOutlandPokeId(c.pokeId)) { c.evolvesToId = 0; c.evolveLevel = 0; }
      especies.set(c.pokeId, c);
    }
    cruz.aplicarEvolucoesEntreGeracoes(listaEsp);
    ramif.alinharNivelPadraoRamificado(listaEsp);
    cruz.corrigirNiveisDeEvolucao(listaEsp);
    for (const m of megas.criarEspeciesMega(listaEsp)) { listaEsp.push(m); especies.set(m.pokeId, m); }
    linh.anotarLinhagemDaNota(listaEsp, (id) => especies.get(id), megas.elosMegaDaNota(listaEsp));
    return { nota, ramif, refino, mist, especies };
  })().catch((e) => { notaJogo = null; throw e; }));
  window.__pimMercadoVendaveis = async () => {
    let J;
    try { J = await carregarNotaJogo(); } catch (e) { return JSON.stringify({ ok: false, erro: texto(e && e.message) || 'erro' }); }
    const { nota: N, ramif, refino, mist, especies } = J;
    const MIN = N.MERCADO_POKEMON_MIN || { level: 50, nota: 3.5 };
    const get = (id) => especies.get(id);
    const tres = (x) => (x == null || !Number.isFinite(Number(x)) ? null : Math.round(Number(x) * 1000) / 1000);
    const r = {};
    for (const k of [...eu.pokemons.values()].slice(0, PK_MAX)) {
      try {
        const esp = get(k.speciesId);
        const notaAgora = tres(N.notaMercadoDoPokemon(k, especies));
        const sempre = !!k.shiny || Number(k.potencia) === (N.POTENCIA_MAX || 5) || mist.ehLendarioOuMitico(k.speciesId);
        const iv = k.iv != null ? k.iv : k.ivTotal != null ? k.ivTotal : k.ivs ? Object.values(k.ivs).reduce((s, v) => s + (Number(v) || 0), 0) : null;
        let melhor = null;
        if (esp && iv != null && Number.isFinite(Number(iv))) {
          for (const alvo of ramif.evolucoesFinais(esp, get)) {
            const bl = N.basesDaEspecie(alvo);
            const n = tres(N.notaPokemon({
              iv: Math.round(Number(iv)), ivs: k.ivs, qualidade: Number(k.quality != null ? k.quality : k.qualidade) || 1,
              potencia: Math.min(N.POTENCIA_MAX || 5, Math.max(N.POTENCIA_MIN || 1, Number(k.potencia) || 1)), shiny: !!k.shiny,
              bases: k.refino ? refino.basesComRefino(alvo, k.refino) : bl, basesLimites: bl, basesAncestrais: alvo.notaAncestrais || null,
            }).nota);
            if (n != null && (!melhor || n > melhor.nota)) melhor = { especie: numero(alvo.pokeId), nome: texto(alvo.name), nota: n };
          }
        }
        r[k.id] = { nota: notaAgora, sempre, final: melhor };
      } catch (_) { /* um pokémon estranho não derruba a lista */ }
    }
    return JSON.stringify({ ok: true, min: { nota: numero(MIN.nota) || 3.5, level: numero(MIN.level) || 50 }, pokemons: r });
  };

  // Aba Preços: o poder PvE de cada ficha no Nv 100, na última evolução de maior poder (a "família"), como o Precificador do Brião
  // compara espécies diferentes. Poder = shared/ginasios.mjs `poderNoNivel` sobre o catálogo de combate da /hunt; os IVs vêm da soma
  // (shared/nota-pokemon.mjs `ivsDeSoma`), porque a Tabela de preços só manda o total. Entra [[espécie, potência, qualidade, soma dos IVs, shiny]],
  // sai [família, poder, tipos da família] para cada uma (null quando não dá para calcular). Só conta.
  const poderCache = new Map();
  window.__pimPoderFichas = async (fichas) => {
    try {
      const P = window.__pokeidleHunt;
      if (!P || typeof P.carregarJogo !== 'function') return '';
      const [J, jogo, gin] = await Promise.all([carregarNotaJogo(), P.carregarJogo(), import(`${location.origin}/shared/ginasios.mjs`)]);
      if (typeof gin.poderNoNivel !== 'function' || typeof J.nota.ivsDeSoma !== 'function') return '';
      const get = (id) => J.especies.get(id);
      const out = lista(fichas, 5000).map((f) => {
        const [especie, pot, q, iv, shiny] = Array.isArray(f) ? f : [];
        const chave = `${numero(especie)}|${numero(pot)}|${numero(q)}|${numero(iv)}|${shiny ? 1 : 0}`;
        if (poderCache.has(chave)) return poderCache.get(chave);
        let r = null;
        try {
          const esp = get(numero(especie));
          if (esp && numero(iv) > 0) {
            const pk = { level: 100, ivs: J.nota.ivsDeSoma(Math.round(numero(iv))), quality: Number(q) || 1, potencia: Math.min(5, Math.max(1, numero(pot) || 1)), shiny: !!shiny };
            for (const alvo of J.ramif.evolucoesFinais(esp, get)) {
              const e = jogo.especies.get(alvo.pokeId);
              if (!e) continue;
              const pve = numero(gin.poderNoNivel(pk, e, 100));
              if (pve > 0 && (!r || pve > r[1])) r = [numero(alvo.pokeId), pve, [e.type1, e.type2].map((t) => texto(t).toLowerCase()).filter(Boolean)];
            }
          }
        } catch (_) { r = null; }
        if (poderCache.size > 50000) poderCache.clear();
        poderCache.set(chave, r);
        return r;
      });
      return JSON.stringify(out);
    } catch (_) { return ''; }
  };

  // Botão "Avaliar" (calculadora): os números do pokémon direto dos dados que o jogo já mandou à conta, sem depender do texto da tela.
  // Com a ficha de um pokémon SEU aberta, é ele (a ficha mostra "Identidade #id", o mesmo id do jogo, shared/codigo-pokemon.mjs);
  // sem ficha aberta, é o pokémon em campo. Ficha de pokémon de outro jogador (Mercado, perfil) devolve "alheio" e o app lê o texto.
  // Stats-base, refino e a nota oficial saem dos módulos públicos do jogo (os mesmos dos Preços). Só leitura.
  // A espécie como o jogo a vê (formas de Hisui/Alola/Galar, Outland, Orre, Megas): nome, tipos, stats-base, se é lendária e se
  // ainda evolui. A calculadora só tem as 1025 espécies normais; sem isto um "Hisuian Typhlosion" virava o Typhlosion comum.
  const especieDoJogo = (J, esp) => {
    if (!esp || typeof esp !== 'object') return null;
    const b = J.nota.basesDaEspecie(esp) || {};
    const chaves = [['hp', 'hp'], ['atk', 'atk'], ['def', 'def'], ['spatk', 'spAtk'], ['spdef', 'spDef'], ['spd', 'speed']];
    let evolui = Number(esp.evolvesToId) > 0;
    try { evolui = J.ramif.evolucoesFinais(esp, (id) => J.especies.get(id)).some((a) => a && a.pokeId !== esp.pokeId); } catch (_) { /* fica o evolvesToId */ }
    let lendario = null;
    try { lendario = !!J.mist.ehLendarioOuMitico(esp.pokeId); } catch (_) { /* sem a regra do jogo, a calculadora usa a dela */ }
    const id = numero(esp.pokeId);
    return {
      pokeId: id, nome: texto(esp.name), tipos: [esp.type1, esp.type2].map((t) => texto(t).toLowerCase()).filter(Boolean),
      base: Object.fromEntries(chaves.map(([c, g]) => [c, numero(b[g])])), lendario, evolui,
      dex: id >= 1 && id <= 1025 ? id : id >= 13000 && id < 14000 ? id % 1000 : 0,
    };
  };
  // ficha de pokémon de outro jogador (Mercado, perfil): a espécie pelo nome no topo da ficha ("HISUIAN TYPHLOSION · APELIDO")
  const especieDaFichaAlheia = async (ficha) => {
    try {
      const J = await carregarNotaJogo();
      const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
      const porNome = new Map();
      for (const e of J.especies.values()) if (e && e.name) { const n = norm(e.name); if (!porNome.has(n)) porNome.set(n, e); }
      for (const l of String(ficha.innerText || '').split('\n').slice(0, 12)) {
        const n = norm(l.split('·')[0]);
        if (porNome.has(n)) return especieDoJogo(J, porNome.get(n));
      }
    } catch (_) { /* a calculadora tenta pelo texto */ }
    return null;
  };
  window.__pimFichaPokemon = async () => {
    try {
      let id = 0, fonte = 'ativo';
      const ficha = document.querySelector('#ficha');
      if (ficha && !ficha.classList.contains('hidden')) {
        const m = /identidade\s*#\s*(\d{1,15})/i.exec(ficha.innerText || '');
        if (!m) return JSON.stringify({ ok: false, motivo: 'alheio', especieJogo: await especieDaFichaAlheia(ficha) });
        id = Number(m[1]); fonte = 'ficha';
      }
      if (!eu.campos) return JSON.stringify({ ok: false, motivo: 'carregando' });
      if (fonte === 'ativo') id = numero(eu.campos.activeId);
      const k = eu.pokemons.get(id) || eu.pokemons.get(String(id));
      if (!k) return JSON.stringify({ ok: false, motivo: fonte === 'ficha' ? 'alheio' : 'sem-ativo', especieJogo: fonte === 'ficha' ? await especieDaFichaAlheia(ficha) : null });
      const J = await carregarNotaJogo();
      const { nota: N, refino, especies } = J;
      const esp = especies.get(k.speciesId);
      const base = N.basesDaEspecie(esp) || {};
      const comRefino = k.refino ? refino.basesComRefino(esp, k.refino) : base;
      const ivs = k.ivs && typeof k.ivs === 'object' ? k.ivs : {};
      const chaves = [['hp', 'hp'], ['atk', 'atk'], ['def', 'def'], ['spatk', 'spAtk'], ['spdef', 'spDef'], ['spd', 'speed']];
      const nota = N.notaMercadoDoPokemon(k, especies);
      return JSON.stringify({
        ok: true, fonte, id: numero(k.id), especie: numero(k.speciesId), nome: texto(esp && esp.name), apelido: texto(k.apelido || k.nick),
        level: numero(k.level), pot: Math.min(5, Math.max(1, numero(k.potencia) || 1)), q: numero(k.quality ?? k.qualidade), shiny: !!k.shiny,
        iv: Object.fromEntries(chaves.filter(([, g]) => ivs[g] != null).map(([c, g]) => [c, numero(ivs[g])])),
        base: Object.fromEntries(chaves.map(([c, g]) => [c, numero(comRefino[g])])),
        refine: Object.fromEntries(chaves.map(([c, g]) => [c, Math.max(0, numero(comRefino[g]) - numero(base[g]))])),
        nota: Number.isFinite(Number(nota)) ? Math.round(Number(nota) * 1000) / 1000 : null,
        especieJogo: especieDoJogo(J, esp),
      });
    } catch (e) {
      return JSON.stringify({ ok: false, motivo: 'erro', erro: texto(String((e && e.message) || e)) });
    }
  };

  // Guia > Shiny WishList: os shinies da conta com a nota de agora e a nota em cada evolução final possível (a régua do jogo, a mesma
  // dos Preços), para o app cruzar com os pedidos da lista. Só leitura.
  window.__pimShinies = async () => {
    let J;
    try { J = await carregarNotaJogo(); } catch (e) { return JSON.stringify({ ok: false, erro: texto(e && e.message) || 'erro' }); }
    if (!eu.campos) return JSON.stringify({ ok: false, erro: 'A conta ainda está carregando.' });
    const { nota: N, ramif, refino, especies } = J;
    const get = (id) => especies.get(id);
    const tres = (x) => (x == null || !Number.isFinite(Number(x)) ? null : Math.round(Number(x) * 1000) / 1000);
    const out = [];
    for (const k of [...eu.pokemons.values()].slice(0, PK_MAX)) {
      if (!k || !k.shiny) continue;
      try {
        const esp = get(k.speciesId);
        const iv = k.iv != null ? k.iv : k.ivTotal != null ? k.ivTotal : k.ivs ? Object.values(k.ivs).reduce((s, v) => s + (Number(v) || 0), 0) : null;
        const finais = [];
        if (esp && iv != null && Number.isFinite(Number(iv))) {
          for (const alvo of ramif.evolucoesFinais(esp, get)) {
            const bl = N.basesDaEspecie(alvo);
            const n = tres(N.notaPokemon({
              iv: Math.round(Number(iv)), ivs: k.ivs, qualidade: Number(k.quality != null ? k.quality : k.qualidade) || 1,
              potencia: Math.min(N.POTENCIA_MAX || 5, Math.max(N.POTENCIA_MIN || 1, Number(k.potencia) || 1)), shiny: true,
              bases: k.refino ? refino.basesComRefino(alvo, k.refino) : bl, basesLimites: bl, basesAncestrais: alvo.notaAncestrais || null,
            }).nota);
            finais.push([texto(alvo.name), n]);
          }
        }
        out.push({ id: numero(k.id), especie: numero(k.speciesId), nome: texto((esp && esp.name) || k.nome || k.name), apelido: texto(k.apelido || k.nick),
          nivel: numero(k.level), potencia: numero(k.potencia) || 1, nota: tres(N.notaMercadoDoPokemon(k, especies)), finais });
      } catch (_) { /* um pokémon estranho não derruba a lista */ }
    }
    return JSON.stringify({ ok: true, shinies: out.slice(0, 1000) });
  };

  // Tela PvP do app: a caixa da conta com o poder na luta e o alcance de cada pokémon, pelas mesmas contas do jogo: o "Poder" do time de PvP
  // é shared/ginasios.mjs `poderNoGinasio` e o alcance é shared/pvp-tabuleiro.mjs `alcanceDaEspecie`, sobre o catálogo de combate que a /hunt
  // monta nesta página (stats, tipos e golpes, como o cliente). Também a ficha das espécies que o app pede (as do meta da semana) e onde caçar
  // cada uma, pelas hunts que o jogo mandou e pelas evoluções do catálogo. Só leitura: o time é montado no app e salvo no jogo pelo jogador.
  const pvpJogo = { time: null, casas: null };
  const casasLimpas = (x) => Object.fromEntries(Object.entries(x && typeof x === 'object' ? x : {}).slice(0, 5)
    .map(([k, v]) => [String(numero(k)), numero(v)]).filter(([k, v]) => Number(k) > 0 && v >= 0 && v < 30));
  const lerPvp = (txt) => {
    try {
      const p = JSON.parse(txt);
      const time = p.timeSalvo !== undefined ? p.timeSalvo : p.time;
      const casas = p.timeSalvo !== undefined ? p.casasSalvas : p.casas;
      if (time !== undefined) pvpJogo.time = lista(time, 5).map(numero).filter(Boolean);
      if (casas !== undefined) pvpJogo.casas = casasLimpas(casas);
    } catch (_) { /* mensagem incompleta */ }
  };
  // PvP > Pokémon de fora: um pokémon que a conta não tem, montado à mão (espécie, nível, shiny, IVs, qualidade, potência e Z-Move).
  // Vira um "pokémon" no formato do jogo para as mesmas contas dele (statsNoGinasio, poderNoGinasio); o uid é negativo. Só conta.
  const limitar = (v, a, b, p) => { const n = Number(v); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : p; };
  const ficticiosLimpos = (l) => lista(l, 40).map((f) => {
    if (!f || typeof f !== 'object' || !(numero(f.uid) < 0) || !(numero(f.id) > 0)) return null;
    const iv = f.ivs && typeof f.ivs === 'object' ? f.ivs : {};
    const ivs = {};
    for (const k of ['hp', 'atk', 'def', 'spAtk', 'spDef', 'speed']) ivs[k] = Math.round(limitar(iv[k], 1, 32, 28));
    const z = f.z && typeof f.z === 'object' && /^[a-z]{3,10}$/i.test(texto(f.z.tipo)) ? { tipo: texto(f.z.tipo), fisico: f.z.fisico === true } : null;
    return { uid: Math.round(numero(f.uid)), id: Math.round(numero(f.id)), nivel: Math.round(limitar(f.nivel, 1, 5000, 100)), shiny: f.shiny === true, ivs,
      qualidade: limitar(f.qualidade, 0.8, 1.8, 1), potencia: Math.round(limitar(f.potencia, 1, 5, 1)), z };
  }).filter(Boolean);
  const pkFicticio = (f, e) => {
    const caso = (t) => (/[A-Z]/.test(String(e && e.type1)) ? t.toUpperCase() : t.toLowerCase());
    return { id: f.uid, speciesId: f.id, level: f.nivel, shiny: f.shiny, ivs: f.ivs, quality: f.qualidade, potencia: f.potencia,
      tmElemental: f.z ? caso(f.z.tipo) : null, tmFisico: !!(f.z && f.z.fisico) };
  };

  window.__pimPvp = async (pedidos, ficticios) => {
    try {
      const P = window.__pokeidleHunt;
      if (!eu.campos) return JSON.stringify({ ok: false, motivo: 'A conta ainda está carregando.' });
      if (!P || typeof P.carregarJogo !== 'function') return JSON.stringify({ ok: false, motivo: 'A /hunt não carregou nesta conta (ela traz o catálogo de espécies).' });
      const imp = (c) => import(`${location.origin}/shared/${c}.mjs`);
      const [gin, tab, rank, jogo] = await Promise.all([imp('ginasios'), imp('pvp-tabuleiro'), imp('pvp-rank').catch(() => ({})), P.carregarJogo()]);
      const esp = (id) => jogo.especies.get(Number(id));
      const tiposDe = (e) => [e.type1, e.type2].map((t) => texto(t).toLowerCase()).filter(Boolean);
      // o nível mínimo do PvP é o do TREINADOR; no time entra qualquer pokémon da conta, como no seletor do jogo (equipe, depot e coleção)
      const nivelMin = numero(rank.PVP_NIVEL_MIN) || 150;
      const porNome = new Map();
      for (const e of jogo.especies.values()) { const n = texto(e && e.name); if (n && !porNome.has(n)) porNome.set(n, e); }
      const caixa = [];
      for (const k of [...eu.pokemons.values()].slice(0, PK_MAX)) {
        if (!k || !numero(k.id)) continue;
        // a mesma busca do jogo (pelo número e, sem ele, pelo nome); fora do catálogo entra com o que o jogo mandou, sem poder
        const e = esp(k.speciesId) || porNome.get(texto(k.nome)) || null;
        let poder = 0;
        try { if (e) poder = numero(gin.poderNoGinasio(k, e)); } catch (_) { /* fica sem poder */ }
        const tipos = e ? tiposDe(e) : lista(k.tipos, 2).map((t) => texto(t).toLowerCase()).filter(Boolean);
        caixa.push([numero(k.id), numero(k.speciesId) || numero(e && e.pokeId), texto((e && e.name) || k.nome) || 'Sem nome', texto(k.apelido || k.nick), numero(k.level), !!k.shiny, poder, numero(tab.alcanceDaEspecie(e)), tipos]);
      }
      caixa.sort((a, b) => b[6] - a[6]);
      const fora = [];
      for (const f of ficticiosLimpos(ficticios)) {
        const e = esp(f.id);
        if (!e) continue;
        let poder = 0;
        try { poder = numero(gin.poderNoGinasio(pkFicticio(f, e), e)); } catch (_) { /* fica sem poder */ }
        let alc = 1;
        try { alc = numero(tab.alcanceDaEspecie(e)); } catch (_) { /* encostado */ }
        fora.push([f.uid, f.id, texto(e.name), '', f.nivel, f.shiny, poder, alc, tiposDe(e)]);
      }
      // onde caçar: cada espécie das hunts e tudo em que ela evolui (a cadeia direta e as evoluções finais, que cobrem as ramificadas)
      const onde = new Map();
      const ids = lista(pedidos, 300).map(numero).filter(Boolean);
      if (ids.length) {
        let J = null;
        try { J = await carregarNotaJogo(); } catch (_) { /* sem evoluções: só a própria espécie */ }
        const get = (id) => (J && J.especies.get(id)) || esp(id);
        const quer = new Set(ids);
        const anotar = (alvo, h, de) => {
          if (!quer.has(alvo)) return;
          const atual = onde.get(alvo);
          if (!atual || numero(h.nivel) < atual.nivel) onde.set(alvo, { nivel: numero(h.nivel), hunt: texto(h.nome), regiao: texto(h.regiao), de });
        };
        for (const h of huntsBrutas) {
          for (const s of lista(h && h.especies, 40)) {
            const id = numero(s && s.pokeId);
            const e = get(id);
            if (!e) continue;
            const nome = texto(e.name);
            anotar(id, h, '');
            let x = e;
            for (let passo = 0; passo < 4 && x && numero(x.evolvesToId); passo++) { x = get(numero(x.evolvesToId)); if (x) anotar(numero(x.pokeId), h, nome); }
            if (J) { try { for (const f of J.ramif.evolucoesFinais(e, get)) if (f && f.pokeId !== id) anotar(numero(f.pokeId), h, nome); } catch (_) { /* sem ramificadas */ } }
          }
        }
      }
      const especies = ids.map((id) => {
        const e = esp(id);
        if (!e) return null;
        const o = onde.get(id);
        return [id, texto(e.name), tiposDe(e), tab.alcanceDaEspecie(e), o ? [o.hunt, o.nivel, o.regiao, o.de] : null];
      }).filter(Boolean);
      return JSON.stringify({ ok: true, nivel: numero(eu.campos.level), nivelMin, caixa, fora, especies, jogo: pvpJogo.time ? { time: pvpJogo.time, casas: pvpJogo.casas || {} } : null });
    } catch (e) {
      return JSON.stringify({ ok: false, motivo: `Não deu para ler a caixa (${texto(String((e && e.message) || e)).slice(0, 120)}).` });
    }
  };

  // O catálogo inteiro de espécies (nome, tipos e alcance no tabuleiro), para a tela PvP reconhecer os nomes de uma luta colada do tracker
  // (Megas e formas do jogo incluídas). Não depende de login: só da /hunt, que traz o catálogo.
  window.__pimPvpCatalogo = async () => {
    try {
      const P = window.__pokeidleHunt;
      if (!P || typeof P.carregarJogo !== 'function') return '';
      const [tab, pas, jogo] = await Promise.all([import(`${location.origin}/shared/pvp-tabuleiro.mjs`), import(`${location.origin}/shared/pvp-passivas.mjs`).catch(() => null), P.carregarJogo()]);
      const lista = [];
      for (const e of jogo.especies.values()) {
        const id = numero(e && e.pokeId);
        const nome = texto(e && e.name);
        if (!id || !nome) continue;
        let alc = 0;
        try { alc = numero(tab.alcanceDaEspecie(e)); } catch (_) { /* sem alcance */ }
        // a passiva do PvP da espécie, pela lista do próprio jogo ('' = sem passiva; null = o jogo não tem o módulo)
        let p = null;
        try { if (pas) { const x = pas.passivaDaEspecie(e); p = x ? texto(x.id) : ''; } } catch (_) { /* fica sem */ }
        // é ou tem mega, pela regra do jogo (1/0; null = o jogo não tem a função): os avisos de Rain Dance/Recover do quadro usam
        let mg = null;
        try { if (pas && typeof pas.ehOuTemMega === 'function') mg = pas.ehOuTemMega(e) ? 1 : 0; } catch (_) { /* fica sem */ }
        lista.push([id, nome, [e.type1, e.type2].map((t) => texto(t).toLowerCase()).filter(Boolean), alc, p, mg]);
        if (lista.length >= 6000) break;
      }
      return JSON.stringify(lista);
    } catch (_) { return ''; }
  };

  // PvP > Simular luta: a ficha de combate de cada pokémon do seu time (os stats no nível de arena pelo statsNoGinasio do jogo, os golpes,
  // o Z-Move da TM, o IV de Speed e a passiva) e a das espécies do adversário (stats-base, golpes, alcance, lendário e passiva), pelas
  // contas públicas do jogo (shared/ginasios.mjs, pvp-tabuleiro.mjs, pvp-passivas.mjs e mistico.mjs). Só leitura.
  window.__pimPvpLuta = async (uids, especiesIds, ficticios, advUids) => {
    try {
      const P = window.__pokeidleHunt;
      if (!eu.campos) return JSON.stringify({ ok: false, motivo: 'A conta ainda está carregando.' });
      if (!P || typeof P.carregarJogo !== 'function') return JSON.stringify({ ok: false, motivo: 'A /hunt não carregou nesta conta (ela traz o catálogo de espécies).' });
      const imp = (c) => import(`${location.origin}/shared/${c}.mjs`);
      const [gin, tab, pas, mi, jogo] = await Promise.all([imp('ginasios'), imp('pvp-tabuleiro'), imp('pvp-passivas').catch(() => null), imp('mistico').catch(() => null), P.carregarJogo()]);
      const esp = (id) => jogo.especies.get(Number(id));
      const porNome = new Map();
      for (const e of jogo.especies.values()) { const n = texto(e && e.name); if (n && !porNome.has(n)) porNome.set(n, e); }
      const tiposDe = (e) => [e.type1, e.type2].map((t) => texto(t).toLowerCase()).filter(Boolean);
      const golpesDe = (e) => lista(e.attacks, 40).map((a) => [texto(a.name), texto(a.type).toLowerCase(), a.category === 'SPECIAL' ? 1 : 0, numero(a.power), numero(a.cooldownMs), numero(a.learnLevel) || 1]);
      const pasDe = (e) => { try { const p = pas && pas.passivaDaEspecie(e); return p ? texto(p.id) : null; } catch (_) { return null; } };
      // quem é ou tem mega não recebe nem dispara Rain Dance/Recover (Wiki de 12/12): o motor vê como BST acima de 500
      const bstDe = (e) => { try { return pas && typeof pas.ehOuTemMega === 'function' && pas.ehOuTemMega(e) ? 999 : numero(pas && pas.bstDaEspecie(e)); } catch (_) { return 0; } };
      const alcDe = (e) => { try { return numero(tab.alcanceDaEspecie(e)); } catch (_) { return 1; } };
      const fora = new Map(ficticiosLimpos(ficticios).map((f) => [f.uid, f]));
      // a ficha de um pokémon da conta (uid positivo) ou de um de fora (uid negativo, montado à mão)
      const ficha = (u) => {
        const k = u < 0 ? (fora.has(u) ? pkFicticio(fora.get(u), esp(fora.get(u).id)) : null) : eu.pokemons.get(u) || eu.pokemons.get(String(u));
        if (!k) return { uid: u, erro: u < 0 ? 'Foi apagado dos pokémon de fora.' : 'Não está mais na conta.' };
        const e = esp(k.speciesId) || porNome.get(texto(k.nome));
        if (!e) return { uid: u, erro: 'Espécie fora do catálogo.' };
        let st = null;
        try { st = gin.statsNoGinasio(k, e); } catch (_) { /* sem IVs: o app estima */ }
        const ivs = k.ivs && typeof k.ivs === 'object' ? k.ivs : {};
        return {
          uid: u, id: numero(e.pokeId), nome: texto(e.name), nivel: numero(k.level), shiny: !!k.shiny, tipos: tiposDe(e),
          stats: st ? { hp: numero(st.hp), atk: numero(st.atk), def: numero(st.def), spAtk: numero(st.spAtk), spDef: numero(st.spDef), speed: numero(st.speed) } : null,
          golpes: golpesDe(e), z: k.tmElemental ? { tipo: texto(k.tmElemental).toLowerCase(), fisico: k.tmFisico === true } : null,
          alc: alcDe(e), baseSpeed: numero(e.baseSpeed), ivSpeed: numero(ivs.speed) || 1, passiva: pasDe(e), bst: bstDe(e),
        };
      };
      const meus = lista(uids, 5).map(numero).map(ficha);
      // do adversário só os de fora: os outros são só espécie e nível, e o app estima
      const deles = lista(advUids, 5).map(numero).filter((u) => u < 0).map(ficha);
      const especies = [];
      for (const id of lista(especiesIds, 10).map(numero)) {
        const e = esp(id);
        if (!e) continue;
        let lend = false;
        try { lend = !!(mi && mi.ehLendarioOuMitico(e.pokeId)); } catch (_) { /* conta como comum */ }
        especies.push({ id, nome: texto(e.name), tipos: tiposDe(e), bases: [e.baseHp, e.baseAtk, e.baseDef, e.baseSpAtk, e.baseSpDef, e.baseSpeed].map(numero), golpes: golpesDe(e), alc: alcDe(e), lendario: lend, passiva: pasDe(e), bst: bstDe(e) });
      }
      return JSON.stringify({ ok: true, meus, deles, especies });
    } catch (e) {
      return JSON.stringify({ ok: false, motivo: `Não deu para ler as fichas (${texto(String((e && e.message) || e)).slice(0, 120)}).` });
    }
  };

  // ---- Mercado > Preços de pokémon > Vale a pena?: a conta da própria /hunt (PIH.calculo e PIH.engine), feita aqui na página da conta. Só leitura. ----
  // A conta sai em pedaços de 20 hunts, entre um quadro e outro do jogo.
  const huntPronta = () => {
    const P = window.__pokeidleHunt;
    if (!P || typeof P.carregarJogo !== 'function' || !P.engine || typeof P.engine.analisar !== 'function' || !P.calculo) return { motivo: 'A /hunt não carregou nesta conta (a conta é dela).' };
    if (!eu.campos || !P.calculo.pronto()) return { motivo: 'A conta ainda está carregando, ou está sem pokémon em campo.' };
    return { P };
  };
  const respiro = () => new Promise((r) => setTimeout(r, 0));
  async function analisarHunts(P, jogo, pk) {
    const calc = P.calculo;
    const ctx = { ...calc.contexto(jogo, pk), ritmoMedido: () => null };
    const op = { ...calc.opcoes(), ordem: 'xp', soLiberadas: false };
    // o Bestiário é o mesmo em todos os pedaços: sai uma vez só
    op.bestiario = P.engine._interno.bestiarioDoJogador(ctx);
    const hunts = P.engine.huntsLiberadas(ctx);
    const linhas = [];
    for (let i = 0; i < hunts.length; i += 20) {
      linhas.push(...P.engine.analisar(pk, { ...ctx, hunts: hunts.slice(i, i + 20), huntsDoJogo: ctx.hunts }, op).linhas);
      await respiro();
    }
    return { ctx, op, linhas };
  }

  // Vale a pena?: os anúncios de pokémon que esta página já recebeu (você olhando o Mercado do jogo, o monitor ou a busca da aba)
  const fichasVistas = new Map();   // número do anúncio -> { ficha, preco, moeda, em }
  const guardarFicha = (a, oferta) => {
    const f = a && a.ficha;
    if (!oferta || !f || typeof f !== 'object' || !numero(f.speciesId)) return;
    fichasVistas.delete(oferta.id);
    fichasVistas.set(oferta.id, { ficha: f, preco: oferta.preco, moeda: oferta.moeda, em: Date.now() });
    if (fichasVistas.size > 400) fichasVistas.delete(fichasVistas.keys().next().value);
  };
  const ivDe = (f) => {
    if (f.ivs && typeof f.ivs === 'object') return Object.values(f.ivs).reduce((s, v) => s + (Number(v) || 0), 0);
    return numero(f.ivTotal ?? f.iv);
  };
  const fichaLite = (f, esp) => ({
    especie: numero(f.speciesId), nome: texto(esp && esp.name) || texto(f.nome), apelido: texto(f.apelido || f.nick), level: numero(f.level), shiny: !!f.shiny,
    pot: numero(f.potencia) || 1, q: numero(f.quality ?? f.qualidade), iv: numero(ivDe(f)), nota: Number.isFinite(Number(f.nota)) ? Number(f.nota) : null,
  });
  window.__pimValeLista = async () => {
    try {
      const { P, motivo } = huntPronta();
      if (!P) return JSON.stringify({ ok: false, motivo });
      const jogo = await P.carregarJogo();
      const meus = [...eu.pokemons.values()].slice(0, PK_MAX).filter((k) => k && numero(k.id) && jogo.especies.has(k.speciesId) && k.ivs)
        .map((k) => ({ id: numero(k.id), ...fichaLite(k, jogo.especies.get(k.speciesId)) }));
      const proprios = new Set(meus.map((k) => k.id));
      const anuncios = [...fichasVistas].filter(([, v]) => jogo.especies.has(v.ficha.speciesId) && !proprios.has(numero(v.ficha.id)))
        .map(([id, v]) => ({ id, preco: v.preco, moeda: v.moeda, em: v.em, ...fichaLite(v.ficha, jogo.especies.get(v.ficha.speciesId)) })).reverse();
      return JSON.stringify({ ok: true, nivel: numero(eu.campos.level), ativo: numero(eu.campos.activeId), meus, anuncios });
    } catch (e) {
      return JSON.stringify({ ok: false, motivo: `Não deu para ler a conta (${texto(String((e && e.message) || e)).slice(0, 120)}).` });
    }
  };
  // o risco de cada hunt, como a caça automática o mede: 100 = o time cai
  const riscoDaLinha = (l) => (l.umHit || numero(l.mortesH) >= 0.5 ? 100 : Math.round(numero(l.hitPct) * 100));
  const entre = (v, a, b, padrao) => { const n = Number(v); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : padrao; };
  window.__pimValeConta = async (pedido) => {
    try {
      const { P, motivo } = huntPronta();
      if (!P) return JSON.stringify({ ok: false, motivo });
      const [jogo, gin, N] = await Promise.all([P.carregarJogo(), import(`${location.origin}/shared/ginasios.mjs`), import(`${location.origin}/shared/nota-pokemon.mjs`)]);
      if (typeof gin.statsNoNivel !== 'function') return JSON.stringify({ ok: false, motivo: 'O jogo mudou a conta dos stats: não dá para comparar agora.' });
      const meu = eu.pokemons.get(Number(pedido && pedido.meu)) || eu.pokemons.get(String(pedido && pedido.meu));
      if (!meu) return JSON.stringify({ ok: false, motivo: 'Este pokémon não está mais na conta: atualize a lista.' });
      let f = null;
      let ivEstimado = false;
      if (pedido.anuncio) {
        const v = fichasVistas.get(Number(pedido.anuncio));
        if (!v) return JSON.stringify({ ok: false, motivo: 'Este anúncio saiu da lista: busque de novo.' });
        f = { ...v.ficha };
      } else if (pedido.manual) {
        const x = pedido.manual;
        f = { speciesId: Number(x.especie), level: Math.round(entre(x.level, 1, 500000, 1)), quality: entre(x.q, N.QUALIDADE_MIN || 0.8, N.QUALIDADE_MAX || 1.8, 1), potencia: Math.round(entre(x.pot, 1, 5, 1)), shiny: x.shiny === true, ivTotal: Math.round(entre(x.iv, N.IV_MIN || 6, N.IV_MAX || 192, 99)) };
      }
      if (!f) return JSON.stringify({ ok: false, motivo: 'Escolha um anúncio ou preencha os números dele.' });
      const IVS = ['hp', 'atk', 'def', 'spAtk', 'spDef', 'speed'];
      if (!f.ivs || !IVS.every((k) => Number.isFinite(Number(f.ivs[k])))) {
        const total = numero(f.ivTotal ?? f.iv);
        if (!total || typeof N.ivsDeSoma !== 'function') return JSON.stringify({ ok: false, motivo: 'O anúncio não trouxe os IVs deste pokémon: abra a ficha dele no jogo e preencha os números à mão.' });
        f.ivs = N.ivsDeSoma(total); ivEstimado = true;
      }
      // os dois pela mesma régua: os stats da fórmula do jogo (shared/ginasios.mjs statsNoNivel), no nível pedido
      const montar = (k, level) => {
        const esp = jogo.especies.get(k.speciesId);
        if (!esp) throw new Error('espécie fora do catálogo do jogo');
        const stats = gin.statsNoNivel(k, esp, level);
        if (!stats) throw new Error('faltam os IVs');
        return { id: -1, speciesId: k.speciesId, nome: texto(esp.name), level, ivs: k.ivs, quality: k.quality ?? k.qualidade, potencia: k.potencia, shiny: !!k.shiny, refino: k.refino, tmAoe: k.tmAoe, stats, tipos: [esp.type1, esp.type2].filter(Boolean) };
      };
      const rodar = async (k, level) => {
        const pk = montar(k, level);
        const { linhas } = await analisarHunts(P, jogo, pk, null);
        const boas = linhas.filter((l) => !l.inviavel && l.xpPokemonH > 0 && riscoDaLinha(l) < 100).sort((a, b) => b.xpPokemonH - a.xpPokemonH);
        return {
          level, soma: IVS.reduce((s, c) => s + pk.stats[c], 0), stats: pk.stats,
          top: boas.slice(0, 3).map((l) => ({ nome: texto(l.nome), nivel: numero(l.nivel), regiao: texto(l.regiao), xp: numero(l.xpPokemonH), ouro: numero(l.ouroH), kph: numero(l.kph), risco: riscoDaLinha(l) })),
        };
      };
      const nMeu = numero(meu.level) || 1, nDele = numero(f.level) || 1;
      const eHoje = await rodar(meu, nMeu);
      const deleHoje = await rodar(f, nDele);
      const deleIgual = nDele === nMeu ? deleHoje : await rodar(f, nMeu);
      // quanto o que o jogo mostra do seu foge da fórmula (item segurado, Mega ligada…): a comparação não conta isso
      let foge = null;
      if (meu.stats && typeof meu.stats === 'object') {
        foge = IVS.reduce((m, c) => { const a = Number(meu.stats[c]), b = eHoje.stats[c]; return Number.isFinite(a) && b > 0 ? Math.max(m, Math.abs(a / b - 1)) : m; }, 0);
      }
      return JSON.stringify({
        ok: true, meu: { ...fichaLite(meu, jogo.especies.get(meu.speciesId)), aoe: !!meu.tmAoe, hoje: eHoje }, dele: { ...fichaLite(f, jogo.especies.get(f.speciesId)), aoe: !!f.tmAoe, hoje: deleHoje, igual: deleIgual }, ivEstimado, foge,
      });
    } catch (e) {
      return JSON.stringify({ ok: false, motivo: `A conta falhou (${texto(String((e && e.message) || e)).slice(0, 120)}).` });
    }
  };

  // Em que luta a conta está, pela mesma regra do aviso de "sair da página" do jogo (fora do Centro: arena do boss, Arena Mística ou
  // Safari). O app pergunta antes de fechar a conta, porque tirar o quadro da tela não passa por esse aviso.
  window.__pimEmLuta = () => {
    const c = eu.campos || {};
    if (c.noCentro) return '';
    if (c.mistico) return 'mistico';
    if (c.safari && c.safari.dentro) return 'safari';
    if (c.boss && c.boss.arena) return 'boss';
    return '';
  };

  // Modo Economia ou ULTRA trocado dentro do jogo (a bateria, o "Ligar a cena", o "Voltar ao jogo" ou as Configurações): avisa o app, que acende
  // ou apaga o que mostra. Só avisa quando o modo muda de fato: ao carregar, o jogo regrava a chave com o mesmo valor (ou "0" se ela não existia).
  try {
    const gravar = Storage.prototype.setItem;
    const ligado = (v) => v === '1' || v === 'true';
    Storage.prototype.setItem = function (chave, valor) {
      const modo = this === window.localStorage ? { 'cfg-economia': 'economia', 'cfg-ultra': 'ultra' }[chave] : null;
      const antes = modo ? ligado(this.getItem(chave)) : false;
      const r = gravar.apply(this, arguments);
      if (modo && ligado(String(valor)) !== antes) emitir({ tipo: modo, liga: ligado(String(valor)) });
      return r;
    };
  } catch (_) { /* sem armazenamento: o botão do app só segue o próprio clique */ }

  // ---- Recompra (Automação > Recompra) ----
  // Compra pokébolas, revives e poções no Market do NPC quando o estoque da conta fica abaixo do pedido, pelo mesmo pedido do botão
  // Comprar do jogo (`shop.buy`). Só age com a recompra ligada pelo jogador nesta conta, nunca deixa o ouro abaixo do mínimo e faz no
  // máximo uma compra a cada 4 s. O Mercado da Comunidade continua só leitura.
  // Adaptada do recompra.js do PokeIdle Deck (MIT, © 2026 Artur Bruno — ver PokeIdleDeck-LICENSE.txt).
  const recompra = (() => {
    const INTERVALO = 4000;        // uma compra a cada 4 s
    const MAX_QTD = 9999;          // o teto do jogo por pedido (`maxCompraPorOuro`)
    const SEM_RESPOSTA = 15000;    // compra sem resposta do jogo depois disso conta como falha
    const GOLDEN_POTION = 70070;   // a única que cura por % do HP: fica de fora (nem conta, nem compra)
    let config = null;
    let relogio = null;
    let bolas = [];                // catalogoBolas do welcome
    let nossos = [];               // itensNossos do welcome: os itens do jogo que não estão no items.json
    let espelho = null;            // poções e revives do /assets/items.json
    let espelhoEm = 0;
    let pendente = null;           // a compra no ar
    let proxima = 0;
    let pausaAte = 0;
    let falhas = 0;
    const pago = new Map();        // item -> preço por unidade cobrado na última compra (vale mais que o catálogo)
    const registro = [];
    const umaVez = new Set();
    const enchendo = { bolas: false, revives: false, pocoes: false };
    const fmtN = (n) => Math.round(n).toLocaleString('pt-BR');
    const anotar = (texto, alerta) => {
      const linha = `${new Date().toLocaleTimeString('pt-BR')} ${texto}`;
      registro.push(linha);
      if (registro.length > 40) registro.shift();
      emitir({ tipo: 'recompra', texto: linha, alerta: alerta === true });
    };
    const anotarUmaVez = (chave, texto) => { if (!umaVez.has(chave)) { umaVez.add(chave); anotar(texto); } };
    const carregarEspelho = () => {
      if (espelho || Date.now() < espelhoEm) return;
      espelhoEm = Date.now() + 30000;
      fetch('/assets/items.json', { cache: 'no-store' }).then((r) => r.json())
        .then((j) => { espelho = lista(j && j.items, 5000).filter((i) => i && (i.category === 'heal' || i.category === 'revive')); })
        .catch(() => anotarUmaVez('itens', 'não consegui ler a lista de itens do jogo; tento de novo em 30 s'));
    };
    /** As poções (heal) ou os revives que o NPC vende, do mais barato ao mais caro. */
    const loja = (categoria) => {
      const itens = new Map();
      for (const i of [...(espelho || []), ...nossos]) {
        if (!i || i.category !== categoria || !(i.npcPrice > 0) || i.id === GOLDEN_POTION) continue;
        itens.set(i.id, { id: i.id, nome: i.name, preco: pago.get(i.id) ?? i.npcPrice, cura: numero(i.healAmount), curaPct: numero(i.healPct) });
      }
      return [...itens.values()].sort((a, b) => a.preco - b.preco);
    };
    const tem = (item) => numero(eu.campos && eu.campos.items && eu.campos.items[item.id]);
    const total = (itens) => itens.reduce((soma, item) => soma + tem(item), 0);
    /**
     * O custo-benefício: ouro por HP que a poção cura DE VERDADE no pokémon ativo. A automação do jogo usa a poção quando a vida cai abaixo do
     * limiar (30% de fábrica), então falta pelo menos (100% − limiar) do HP máximo; o que a poção curar além disso pode se perder.
     */
    const avaliar = (pocoes) => {
      const ativo = eu.pokemons.get(eu.campos && eu.campos.activeId);
      const hp = numero(ativo && ativo.maxHp);
      if (!(hp > 0)) return null;
      const limiar = Math.min(1, Math.max(0.1, numero(eu.campos.automation && eu.campos.automation.hpLimiar) || 0.3));
      const espaco = Math.max(0.1, 1 - limiar) * hp;
      for (const p of pocoes) {
        p.util = Math.min(p.curaPct > 0 ? p.curaPct * hp : p.cura, espaco);
        p.custo = p.util > 0 ? p.preco / p.util : Infinity;
      }
      return { hp, limiar };
    };
    const escolherPocao = (pocoes) => {
      if (config.pocoes.id > 0) return pocoes.find((p) => p.id === config.pocoes.id) || null;
      if (!avaliar(pocoes)) return null;
      return pocoes.filter((p) => p.custo < Infinity).sort((a, b) => a.custo - b.custo || b.util - a.util)[0] || null;
    };
    /**
     * O que comprar de um tipo: abaixo de `abaixo` começa, e compra até `manter`. Compra no máximo: o que falta de uma vez (até 9.999 por
     * pedido, o teto do jogo). Sem ouro para tudo, junta ouro até dar um lote de pelo menos 1/4 do que falta, em vez de comprar de pouco em
     * pouco enquanto o ouro da caça entra; só com o estoque zerado compra o que der. `{ espera: true }` = está juntando ouro para este tipo.
     */
    const planejar = (tipo, regra, conta, item) => {
      if (!regra.liga) { enchendo[tipo] = false; return null; }
      const alvo = Math.max(regra.manter, regra.abaixo);
      if (conta >= alvo) { enchendo[tipo] = false; return null; }
      if (!enchendo[tipo] && conta >= regra.abaixo) return null;
      enchendo[tipo] = true;
      if (!item || !(item.preco > 0)) return null;
      const falta = Math.min(MAX_QTD, alvo - conta);
      const cabe = Math.max(0, Math.floor((numero(eu.campos.gold) - config.ouroMinimo) / item.preco));
      const lote = Math.min(falta, Math.max(1, Math.ceil(falta / 4)));
      let qtd = 0;
      if (cabe >= falta) qtd = falta;
      else if (cabe >= lote || (conta <= 0 && cabe >= 1)) qtd = cabe;
      if (qtd < 1) {
        anotarUmaVez(`ouro:${tipo}`, `${item.nome}: juntando ouro para comprar ${fmtN(lote)} ou mais de uma vez (precisa passar de ${fmtN(config.ouroMinimo + lote * item.preco)} de ouro)`);
        return { espera: true, tipo };
      }
      umaVez.delete(`ouro:${tipo}`);
      return { tipo, item, qtd, conta };
    };
    const terminou = (texto) => { anotar(texto); pendente = null; falhas = 0; };
    const falhou = (texto) => {
      anotar(texto);
      pendente = null;
      if (++falhas >= 3) { falhas = 0; pausaAte = Date.now() + 120000; anotar('3 compras seguidas sem dar certo: pausa de 2 min', true); }
    };
    const estoqueDe = (tipo, item) => (tipo === 'bolas' ? numero(eu.campos.balls && eu.campos.balls[item.id]) : tem(item));
    const bolaEscolhida = () => {
      const b = bolas.find((x) => x && x.id === config.bolas.id && x.compravel && x.priceGold > 0);
      return b && { id: b.id, nome: texto(b.nome), preco: pago.get(`bola${b.id}`) ?? b.priceGold };
    };
    const tique = () => {
      if (!config || !config.ligada || !eu.campos || !socketJogo || socketJogo.readyState !== 1) return;
      const agora = Date.now();
      if (!espelho) { carregarEspelho(); return; }
      if (pendente) {
        // sem o aviso da compra, o estoque que subiu também confirma
        if (estoqueDe(pendente.tipo, pendente.item) - pendente.conta >= pendente.qtd / 2) terminou(`comprou ${pendente.item.nome} ×${fmtN(pendente.qtd)}`);
        else if (agora - pendente.em < SEM_RESPOSTA) return;
        else falhou(`${pendente.item.nome}: o jogo não respondeu à compra`);
      }
      if (agora < proxima || agora < pausaAte) return;
      const pocoes = loja('heal'), revives = loja('revive');
      // a ordem pedida pelo jogador: pokébolas, depois poções, depois revives. Enquanto um tipo de cima junta ouro para o lote dele, os de
      // baixo esperam (o ouro fica guardado para ele); a exceção é um tipo com o estoque zerado, que compra assim mesmo.
      const ordem = [
        ['bolas', config.bolas, numero(eu.campos.balls && eu.campos.balls[config.bolas.id]), bolaEscolhida()],
        ['pocoes', config.pocoes, total(pocoes), escolherPocao(pocoes)],
        ['revives', config.revives, total(revives), revives[0]],
      ];
      let pedido = null, guardando = false;
      for (const [tipo, regraTipo, conta, item] of ordem) {
        const p = planejar(tipo, regraTipo, conta, item);
        if (!p) continue;
        if (p.espera) { guardando = true; continue; }
        if (guardando && conta > 0) continue;
        pedido = p;
        break;
      }
      if (!pedido) return;
      pendente = { ...pedido, em: agora };
      proxima = agora + INTERVALO;
      socketJogo.send(JSON.stringify({ t: 'shop.buy', kind: pedido.tipo === 'bolas' ? 'ball' : 'item', id: pedido.item.id, qty: pedido.qtd }));
    };
    // relido campo a campo: número que não é número vira 0 (e 0 em "manter" e "abaixo de" não compra nada)
    const inteiroOuZero = (x) => Math.max(0, Math.trunc(numero(x)));
    const regra = (r) => ({ liga: !!(r && r.liga), id: inteiroOuZero(r && r.id), manter: inteiroOuZero(r && r.manter), abaixo: inteiroOuZero(r && r.abaixo) });
    window.__pimRecompra = Object.freeze({
      configurar: (c) => {
        if (!c || typeof c !== 'object') return false;
        if (!!c.ligada !== !!(config && config.ligada)) anotar(c.ligada ? 'recompra ligada' : 'recompra desligada');
        config = { ligada: !!c.ligada, bolas: regra(c.bolas), revives: regra(c.revives), pocoes: regra(c.pocoes), ouroMinimo: inteiroOuZero(c.ouroMinimo) };
        for (const tipo of Object.keys(enchendo)) if (!config[tipo].liga) enchendo[tipo] = false;
        umaVez.clear();
        pausaAte = 0;
        falhas = 0;
        clearInterval(relogio);
        relogio = config.ligada ? setInterval(tique, 1000) : null;
        if (config.ligada) carregarEspelho();
        return true;
      },
      resumo: () => {
        const r = { ligada: !!(config && config.ligada), conectada: !!(eu.campos && socketJogo && socketJogo.readyState === 1) };
        if (!eu.campos) return JSON.stringify(r);
        carregarEspelho();
        const pocoes = loja('heal'), revives = loja('revive');
        const fit = avaliar(pocoes);
        const c = config || { pocoes: { id: 0 } };
        const escolhida = config ? escolherPocao(pocoes) : null;
        return JSON.stringify({
          ...r, ouro: numero(eu.campos.gold), pausada: pausaAte > Date.now(),
          bolas: bolas.filter((b) => b && b.compravel && b.priceGold > 0).map((b) => ({ id: b.id, nome: texto(b.nome), preco: pago.get(`bola${b.id}`) ?? b.priceGold, tem: numero(eu.campos.balls && eu.campos.balls[b.id]) })),
          revives: revives.map((x) => ({ id: x.id, nome: x.nome, preco: x.preco, tem: tem(x) })),
          pocoes: pocoes.map((p) => ({ id: p.id, nome: p.nome, preco: p.preco, tem: tem(p), custo: fit && Number.isFinite(p.custo) ? p.custo : null })),
          pocaoEscolhida: escolhida ? escolhida.id : c.pocoes.id, hp: fit ? fit.hp : null, limiar: fit ? fit.limiar : null,
        });
      },
    });
    return {
      socketNovo: () => { pendente = null; },
      welcome: (pacote) => {
        bolas = lista(pacote.catalogoBolas, 30);
        nossos = lista(pacote.itensNossos, 2000);
      },
      comprou: (e) => {
        if (!pendente || numero(e.qtd) !== pendente.qtd) return;   // compra feita à mão: o próprio jogo avisa
        const gasto = numero(e.gasto);
        if (gasto > 0) pago.set(pendente.tipo === 'bolas' ? `bola${pendente.item.id}` : pendente.item.id, gasto / pendente.qtd);
        terminou(`comprou ${pendente.item.nome} ×${fmtN(pendente.qtd)}${gasto > 0 ? ` (−${fmtN(gasto)} ouro)` : ''}`);
      },
      recusou: (msg) => {
        if (!pendente || Date.now() - pendente.em > 5000) return;
        let motivo = 'sem motivo';
        try { const p = JSON.parse(msg); motivo = texto(p.msg || p.chave) || motivo; } catch (_) { /* mensagem incompleta */ }
        falhou(`${pendente.item.nome}: o jogo recusou a compra (${motivo})`);
        proxima = Date.now() + 30000;
      },
    };
  })();

  // ---- Automação da caça (Automação > Caça) ----
  // Duas ajudas, desligadas de fábrica e ligadas pelo jogador conta por conta. Ideia da extensão "Pokeidle Bot Manager"
  // (samufelassis-bit); o código é deste app. Cada uma manda ao jogo o mesmo pedido que um botão dele manda:
  // 1) Caça automática: de tempos em tempos faz a conta do /hunt (Liang) para o pokémon em campo e, se outra hunt segura rende
  //    bem mais, entra nela (`hunt.select`, o clique no mapa). Nunca troca no Centro, no Safari, na arena do boss nem na Arena
  //    Mística, espera o fim do combate e a porta de troca do jogo, e não sai para hunt que mata com um golpe (☠).
  // 2) Poção pelo risco: põe a barra "usar poção abaixo de" da automação do jogo (`auto.set`) em 100% − risco da hunt atual,
  //    com o risco arredondado para cima de 10 em 10; de 50% de risco para cima, deixa a vida quase sempre cheia (95%).
  const automacao = (() => {
    const MARGEM = 0.1;              // só troca se a melhor hunt render 10% a mais que a atual
    const ESPERA_TROCA = 15000;      // sem entrar na hunt nova depois disso, conta como falha
    const ENTRE_TROCAS = 60000;      // no mínimo 1 min entre duas trocas
    const ENTRE_POCOES = 60000;      // no mínimo 1 min entre dois ajustes da barra
    const LIMIAR_MAX = 0.95, LIMIAR_MIN = 0.1;
    let config = null;
    let relogio = null;
    let trocaLivreEm = 0;            // hora do servidor em que a porta de troca de hunt abre (vem na batalha)
    const fmtN = (n) => Math.round(n).toLocaleString('pt-BR');
    const agoraServidor = () => Date.now() - (numero(bonus.offset) || 0);
    const conectada = () => !!(eu.campos && socketJogo && socketJogo.readyState === 1);
    const enviar = (msg) => { try { socketJogo.send(JSON.stringify(msg)); return true; } catch (_) { return false; } };
    const anotar = (texto, alerta) => emitir({ tipo: 'automacao', texto: `${new Date().toLocaleTimeString('pt-BR')} ${texto}`, alerta: alerta === true });
    const umaVez = new Map();        // chave -> último texto anotado (o mesmo motivo não enche o registro)
    const anotarSeMudou = (chave, texto) => { if (umaVez.get(chave) !== texto) { umaVez.set(chave, texto); anotar(texto); } };
    const ondeEsta = () => {
      const c = eu.campos || {};
      if (c.noCentro) return 'no Centro Pokémon';
      if (c.mistico) return 'na Arena Mística';
      if (c.safari && c.safari.dentro) return 'no Safari';
      if (c.boss && c.boss.arena) return 'na arena do boss';
      return '';
    };

    // ---- o /hunt (mesmo mundo da página): o welcome e o estado que ele monta, e a conta dele ----
    let pih = null, pihWelcome = null, pihEu = null;
    const ligarPih = () => {
      if (pih) return pih;
      const p = window.__pokeidleHunt;
      if (!p || typeof p.on !== 'function' || !p.engine || typeof p.engine.analisar !== 'function' || typeof p.carregarJogo !== 'function') return null;
      pih = p;
      p.on('welcome', (m) => { pihWelcome = m; });
      p.on('estado', (e) => { pihEu = e; });
      return pih;
    };
    const contexto = (jogo, pk) => {
      const precoItem = new Map(jogo.precoItem);
      for (const i of lista(pihWelcome.itensNossos, 3000)) if (i && i.name && numero(i.npcPrice) > 0) precoItem.set(i.name, numero(i.npcPrice));
      const chave = pih.geo && typeof pih.geo.chaveDoPokemon === 'function' ? pih.geo.chaveDoPokemon(pk) : null;
      return {
        mod: jogo.mod, especies: jogo.especies, precoItem, hunts: pihWelcome.hunts || [], eu: pihEu,
        consts: { tabelaTipos: pihWelcome.tabelaTipos, ampliacaoHunt: pihWelcome.ampliacaoHunt, multHpSelvagem: pihWelcome.multHpSelvagem,
          multDanoSelvagem: pihWelcome.multDanoSelvagem, tiposBoost: pihWelcome.tiposBoost },
        geo: (slug) => (pih.geo && pih.geo.daHunt ? pih.geo.daHunt(slug) : null),
        ritmoMedido: (slug) => (chave && pih.geo && pih.geo.ritmoMedido ? pih.geo.ritmoMedido(slug, chave) : null),
      };
    };
    const valor = (l) => (config.caca.ordem === 'ouro' ? numero(l.ouroH) : numero(l.xpPokemonH));
    const riscoPct = (l) => (l.umHit || numero(l.mortesH) >= 0.5 ? 100 : Math.round(numero(l.hitPct) * 100));
    const segura = (l) => !l.inviavel && riscoPct(l) < (config.caca.evitarAlerta ? 50 : 100);
    const linhaCurta = (l) => (l ? { slug: l.slug, nome: texto(l.nome), regiao: texto(l.regiao), nivel: numero(l.nivel), valor: valor(l), risco: riscoPct(l), inviavel: !!l.inviavel } : null);

    // ---- rota de captura: uma vez por semana (virada do Top Catch, sábado 23:59), passa por cada hunt segura liberada, da de nível
    //      mais baixo para a mais alta, e fica nela até capturar 1 pokémon ou o tempo por mapa acabar. Enquanto roda, manda na troca. ----
    const ROTA_CHAVE = 'pim-rota-v1';
    const semanaAtual = (agora = new Date()) => {
      const s = new Date(agora);
      s.setHours(23, 59, 0, 0);
      s.setDate(s.getDate() - ((s.getDay() + 1) % 7));   // o sábado desta semana (sábado = hoje)
      if (s > agora) s.setDate(s.getDate() - 7);
      return s.getTime();
    };
    const rota = (() => {
      let st = null;   // { semana, fila: [{ slug, nome }], i, desde, capturas, pulados }
      try { const x = JSON.parse(localStorage.getItem(ROTA_CHAVE) || 'null'); if (x && Array.isArray(x.fila) && Number.isInteger(x.i)) st = x; } catch (_) { /* recomeça */ }
      const gravar = () => { try { localStorage.setItem(ROTA_CHAVE, JSON.stringify(st)); } catch (_) { /* fica só na memória */ } };
      const daSemana = () => !!st && st.semana === semanaAtual();
      const ativa = () => !!(config && config.rota.ligada && daSemana() && st.i < st.fila.length);
      const avancar = (texto, pulou) => {
        const r = st.fila[st.i];
        if (pulou) st.pulados++; else st.capturas++;
        anotar(`rota: ${r.nome} ${texto} (${st.i + 1}/${st.fila.length})`);
        st.i++; st.desde = 0;
        if (st.i >= st.fila.length) anotar(`rota: semana concluída, ${st.capturas} captura${st.capturas === 1 ? '' : 's'} e ${st.pulados} pulada${st.pulados === 1 ? '' : 's'}`, true);
        gravar();
      };
      return {
        ativa,
        precisaMontar: () => !!(config && config.rota.ligada && !daSemana()),
        montar(linhas) {
          const vistos = new Set();
          const fila = linhas.filter((l) => l.slug && !vistos.has(l.slug) && vistos.add(l.slug))
            .sort((a, b) => numero(a.nivel) - numero(b.nivel)).map((l) => ({ slug: texto(l.slug), nome: texto(l.nome) }));
          st = { semana: semanaAtual(), fila, i: 0, desde: 0, capturas: 0, pulados: 0 };
          gravar();
          anotar(fila.length ? `rota: semana nova, ${fila.length} hunts seguras na fila` : 'rota: nenhuma hunt segura para este pokémon nesta semana', !fila.length);
        },
        alvo: () => st.fila[st.i],
        // a conta chegou na hunt da vez: o relógio do tempo máximo começa
        chegou: () => { if (!st.desde) { st.desde = Date.now(); gravar(); } },
        capturou: () => { if (ativa() && st.desde && texto(eu.campos && eu.campos.huntSlug) === st.fila[st.i].slug) avancar('capturado'); },
        conferirTempo: () => { if (ativa() && st.desde && Date.now() - st.desde > config.rota.minutos * 60000) avancar(`sem captura em ${config.rota.minutos} min: pulada`, true); },
        pular: (motivo) => { if (ativa()) avancar(motivo, true); },
        recomecar: () => { st = null; try { localStorage.removeItem(ROTA_CHAVE); } catch (_) { /* nada */ } },
        resumo: () => ({ ligada: !!(config && config.rota.ligada), daSemana: daSemana(), feitas: st ? st.i : 0, total: st ? st.fila.length : 0,
          capturas: st ? st.capturas : 0, pulados: st ? st.pulados : 0, atual: ativa() ? st.fila[st.i].nome : '', desde: st ? st.desde : 0 }),
      };
    })();
    // com a rota em andamento, o alvo é a hunt da vez (a caça por XP/Ouro espera a rota acabar)
    const seguirRota = () => {
      if (!rota.ativa()) return false;
      const r = rota.alvo(), n = rota.resumo();
      if (texto(eu.campos && eu.campos.huntSlug) === r.slug) {
        alvo = null; rota.chegou();
        conta.motivo = `rota (${n.feitas + 1}/${n.total}): em ${r.nome}, esperando 1 captura`;
      } else if (!pedido) {
        alvo = { slug: r.slug, nome: r.nome, valor: 0, rota: true };
        conta.motivo = `rota (${n.feitas + 1}/${n.total}): quer ir para ${r.nome}`;
      }
      return true;
    };

    // ---- a conta (de tempos em tempos e quando o pokémon em campo muda) ----
    const conta = { em: 0, pkId: null, calculando: false, motivo: 'desligada', atual: null, melhor: null, regioes: [], erro: '' };
    let alvo = null;                 // a hunt para onde a caça automática quer ir
    let pedido = null;               // a troca no ar
    let ultimaTroca = 0, falhasTroca = 0, pausaAte = 0, trocas = 0;
    const precisaDaConta = () => config && (config.caca.ligada || config.pocao.ligada || config.rota.ligada);
    async function calcular() {
      if (conta.calculando) return;
      const p = ligarPih();
      if (!p) { conta.erro = 'a extensão /hunt não carregou nesta conta (as duas ajudas dependem da conta dela)'; return; }
      if (!pihWelcome || !pihEu) { conta.erro = 'esperando o jogo'; return; }
      const pk = lista(pihEu.pokemons, PK_MAX).find((x) => x && x.id === pihEu.activeId);
      if (!pk) { conta.erro = 'nenhum pokémon em campo'; conta.em = Date.now(); return; }
      conta.calculando = true;
      try {
        const jogo = await p.carregarJogo();
        const r = p.engine.analisar(pk, contexto(jogo, pk), { ordem: config.caca.ordem === 'ouro' ? 'ouro' : 'xp', comPocao: true, soLiberadas: true });
        const linhas = lista(r && r.linhas, 5000);
        const regiao = config.caca.regiao.toLowerCase();
        const seguras = linhas.filter(segura);
        // com região escolhida, vale a melhor hunt dela; se essa mata (☠, ou ⚠ com "evitar ⚠"), vale a melhor segura de todas as regiões
        const topoDaRegiao = regiao ? linhas.find((l) => !l.inviavel && texto(l.regiao).toLowerCase() === regiao) : null;
        const melhor = topoDaRegiao && segura(topoDaRegiao) ? topoDaRegiao : seguras[0] || null;
        const atual = linhas.find((l) => l.slug === texto(eu.campos && eu.campos.huntSlug)) || null;
        conta.atual = linhaCurta(atual);
        conta.melhor = linhaCurta(melhor);
        conta.regioes = [...new Set(linhas.map((l) => texto(l.regiao)).filter(Boolean))].sort();
        conta.pkId = pk.id;
        conta.erro = '';
        conta.em = Date.now();
        if (rota.precisaMontar()) rota.montar(seguras);
        decidir(atual, melhor, !!regiao && !!melhor && texto(melhor.regiao).toLowerCase() !== regiao);
        // indo trocar: a barra espera a hunt nova (a conta refaz a conta lá); senão, segue o risco de onde está
        if (config.pocao.ligada && atual && !alvo) pocao.ajustar(atual);
        tentarTroca();
      } catch (e) {
        conta.erro = `não consegui fazer a conta do /hunt (${texto(e && e.message) || 'erro'})`;
      } finally {
        conta.calculando = false;
      }
    }
    function decidir(atual, melhor, foraDaRegiao) {
      alvo = null;
      if (seguirRota()) return;
      if (!config.caca.ligada) { conta.motivo = 'desligada'; return; }
      if (!melhor) { conta.motivo = 'nenhuma hunt segura para este pokémon: fica onde está'; anotarSeMudou('caca', conta.motivo); return; }
      if (atual && atual.slug === melhor.slug) { conta.motivo = `já está na melhor (${texto(melhor.nome)})`; return; }
      if (atual && segura(atual) && valor(melhor) < valor(atual) * (1 + MARGEM)) {
        conta.motivo = `${texto(melhor.nome)} rende menos de ${Math.round(MARGEM * 100)}% a mais: fica em ${texto(atual.nome)}`;
        return;
      }
      alvo = { slug: melhor.slug, nome: texto(melhor.nome), valor: valor(melhor), foraDaRegiao };
      conta.motivo = `quer ir para ${alvo.nome}${foraDaRegiao ? ' (a melhor da região escolhida não é segura)' : ''}`;
    }
    function tentarTroca() {
      if (!alvo || pedido || !(config.caca.ligada || alvo.rota)) return;
      const agora = Date.now();
      if (agora < pausaAte) { conta.motivo = 'pausada por 10 min depois de 3 trocas sem dar certo'; return; }
      const onde = ondeEsta();
      if (onde) { conta.motivo = `quer ir para ${alvo.nome}; espera: a conta está ${onde}`; return; }
      if (!eu.campos.huntSlug) { conta.motivo = `quer ir para ${alvo.nome}; espera a conta estar numa hunt`; return; }
      const srv = agoraServidor();
      if (numero(eu.campos.centroLivreEm) > srv) { conta.motivo = `quer ir para ${alvo.nome}; espera o fim do combate`; return; }
      if (trocaLivreEm > srv) { conta.motivo = `quer ir para ${alvo.nome}; espera a porta de troca do jogo`; return; }
      if (agora - ultimaTroca < ENTRE_TROCAS) return;
      const origem = texto(eu.campos.huntSlug);
      if (!enviar({ t: 'hunt.select', slug: alvo.slug })) return;
      pedido = { ...alvo, origem, em: agora };
      ultimaTroca = agora;
      conta.motivo = `entrando em ${alvo.nome}…`;
    }
    function conferirTroca() {
      if (!pedido) return;
      if (texto(eu.campos.huntSlug) === pedido.slug) {
        trocas++;
        falhasTroca = 0;
        anotar(pedido.rota ? `rota: entrou em ${pedido.nome}` : `caça: entrou em ${pedido.nome} (${fmtN(pedido.valor)} ${config.caca.ordem === 'ouro' ? 'ouro' : 'XP'}/h estimado)`);
        umaVez.delete('caca');
        pedido = null; alvo = null;
        conta.em = 0;   // refaz a conta na hunt nova (a barra da poção segue o risco dela)
        return;
      }
      if (Date.now() - pedido.em < ESPERA_TROCA) return;
      anotar(`caça: o jogo não entrou em ${pedido.nome}`);
      // a rota não insiste numa hunt que o jogo recusa: pula para a próxima
      if (pedido.rota) { pedido = null; if (++falhasTroca >= 2) { falhasTroca = 0; alvo = null; rota.pular('o jogo não deixou entrar duas vezes: pulada'); } return; }
      pedido = null;
      if (++falhasTroca >= 3) {
        falhasTroca = 0; alvo = null;
        pausaAte = Date.now() + 600000;
        anotar('caça: 3 trocas seguidas sem dar certo: pausa de 10 min', true);
      }
    }

    // ---- poção pelo risco ----
    const pocao = (() => {
      let pend = null, ultimo = 0, ultimaHunt = '', recusas = 0, desistiu = false;
      const st = { motivo: 'desligada', alvo: null, risco: null };
      // a automação do jogo como o próprio cliente a remontou (o /hunt) ou, sem ele, o espelho deste app
      const doJogo = () => {
        const a = (pihEu && pihEu.automation) || (eu.campos && eu.campos.automation);
        return a && typeof a === 'object' && Number.isFinite(Number(a.hpLimiar)) ? a : null;
      };
      const alvoDe = (risco) => {
        const r10 = Math.ceil(risco / 10) * 10;
        return r10 >= 50 ? LIMIAR_MAX : Math.min(0.9, Math.max(LIMIAR_MIN, (100 - r10) / 100));
      };
      return {
        st,
        reiniciar: () => { pend = null; recusas = 0; desistiu = false; st.motivo = config && config.pocao.ligada ? 'esperando a conta do /hunt' : 'desligada'; },
        ajustar(linha) {
          if (!config.pocao.ligada) { st.motivo = 'desligada'; return; }
          if (desistiu) return;
          const risco = riscoPct(linha);
          const meta = alvoDe(risco);
          st.alvo = meta; st.risco = risco;
          const a = doJogo();
          if (!a) { st.motivo = 'o jogo ainda não mandou a barra da poção'; return; }
          if (Math.abs(Number(a.hpLimiar) - meta) < 0.025) { st.motivo = `barra em ${Math.round(meta * 100)}% (risco ${risco}% em ${texto(linha.nome)})`; return; }
          // na mesma hunt, no máximo um ajuste por minuto; hunt nova ajusta na hora
          if (pend || (linha.slug === ultimaHunt && Date.now() - ultimo < ENTRE_POCOES) || !conectada()) return;
          // o pedido é a automação inteira (como o jogo manda ao mexer na barra), só com o limiar trocado
          if (!enviar({ ...a, t: 'auto.set', hpLimiar: meta })) return;
          pend = { meta, risco, nome: texto(linha.nome), de: Number(a.hpLimiar), em: Date.now() };
          ultimo = Date.now();
          ultimaHunt = linha.slug;
          st.motivo = `ajustando a barra para ${Math.round(meta * 100)}%…`;
        },
        conferir() {
          if (!pend) return;
          const a = doJogo();
          if (a && Math.abs(Number(a.hpLimiar) - pend.meta) < 0.025) {
            anotar(`poção: barra de ${Math.round(pend.de * 100)}% para ${Math.round(pend.meta * 100)}% (risco ${pend.risco}% em ${pend.nome})`);
            st.motivo = `barra em ${Math.round(pend.meta * 100)}% (risco ${pend.risco}% em ${pend.nome})`;
            pend = null; recusas = 0;
            return;
          }
          if (Date.now() - pend.em < 10000) return;
          pend = null;
          if (++recusas >= 2) {
            desistiu = true;
            st.motivo = 'o jogo não aceitou a mudança da barra: ajuste parado até você desligar e ligar de novo';
            anotar('poção: o jogo não aceitou a mudança da barra duas vezes; ajuste parado', true);
          }
        },
      };
    })();

    const tique = () => {
      if (!config || !eu.campos) return;
      if (!conectada()) { conta.motivo = config.caca.ligada ? 'esperando a conexão' : 'desligada'; return; }
      conferirTroca();
      pocao.conferir();
      rota.conferirTempo();
      if (precisaDaConta()) {
        const mudouPk = pihEu && pihEu.activeId !== conta.pkId;
        if (!pedido && (rota.precisaMontar() || mudouPk || Date.now() - conta.em >= config.caca.minutos * 60000)) calcular();
      }
      if (!seguirRota() && alvo && alvo.rota) alvo = null;   // rota acabou: a caça por XP/Ouro volta no próximo cálculo
      tentarTroca();
    };
    const inteiroEntre = (x, min, max, padrao) => { const n = Math.trunc(Number(x)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : padrao; };
    window.__pimAuto = Object.freeze({
      configurar: (c) => {
        if (!c || typeof c !== 'object') return false;
        const antes = config;
        const k = c.caca || {}, p = c.pocao || {}, ro = c.rota || {};
        config = {
          caca: { ligada: k.ligada === true, ordem: k.ordem === 'ouro' ? 'ouro' : 'xp', regiao: texto(k.regiao), minutos: inteiroEntre(k.minutos, 2, 60, 5), evitarAlerta: k.evitarAlerta === true },
          pocao: { ligada: p.ligada === true },
          rota: { ligada: ro.ligada === true, minutos: inteiroEntre(ro.minutos, 3, 30, 10) },
        };
        if (c.recomecarRota === true) { rota.recomecar(); anotar('rota: recomeçada a pedido'); }
        for (const [chave, nome] of [['caca', 'caça automática'], ['pocao', 'poção pelo risco'], ['rota', 'rota de captura']]) {
          if (!!(antes && antes[chave].ligada) !== config[chave].ligada) anotar(`${nome} ${config[chave].ligada ? 'ligada' : 'desligada'}`);
        }
        if (!antes || antes.pocao.ligada !== config.pocao.ligada) pocao.reiniciar();
        if (!config.caca.ligada && !rota.ativa()) { alvo = null; pedido = null; conta.motivo = 'desligada'; }
        falhasTroca = 0; pausaAte = 0;
        umaVez.clear();
        conta.em = 0;   // configuração nova: refaz a conta no próximo tique
        clearInterval(relogio);
        relogio = precisaDaConta() ? setInterval(tique, 2000) : null;
        if (precisaDaConta()) ligarPih();
        return true;
      },
      resumo: () => JSON.stringify({
        conectada: conectada(), temHunt: !!ligarPih(), hunt: texto(eu.campos && eu.campos.huntSlug), onde: eu.campos ? ondeEsta() : '',
        rota: rota.resumo(),
        caca: { motivo: conta.erro || conta.motivo, atual: conta.atual, melhor: conta.melhor, regioes: conta.regioes, em: conta.em, trocas, pausada: pausaAte > Date.now() },
        pocao: { motivo: pocao.st.motivo, alvo: pocao.st.alvo, risco: pocao.st.risco,
          limiar: (() => { const a = (pihEu && pihEu.automation) || (eu.campos && eu.campos.automation); return a && Number.isFinite(Number(a.hpLimiar)) ? Number(a.hpLimiar) : null; })() },
      }),
    });
    return {
      porta: (quando) => { if (quando > 0) trocaLivreEm = quando; },
      capturou: () => rota.capturou(),
      socketNovo: () => { pedido = null; },
    };
  })();

  // Vote & Ganhe no IdleHub.io (no lugar do TopIdle): o jogo pergunta ao servidor dele (POST /idlehub/me, com a sessão da conta) quando a conta
  // entra, quando o painel Votar abre e quando um voto é creditado. O app lê essa resposta: se o Vote & Ganhe está ligado, quanto falta para o
  // próximo voto, o link de votar que o jogo monta com o nick, o total de votos e quanto falta para o próximo diamante.
  // Sem login (401/403) o botão some; outro erro passageiro não mexe no que já se sabia.
  const lerVoto = (d) => {
    let link = '';
    try { const u = new URL(String(d.url || '')); if (u.protocol === 'https:' && /(^|\.)idlehub\.io$/.test(u.hostname)) link = u.href.slice(0, 500); } catch (_) { /* sem link */ }
    const porDiamante = numero(d.votosPorDiamante);
    emitir({
      tipo: 'voto', ativo: d.ativo === true, livreEm: Date.now() + Math.max(0, numero(d.esperaMs)), url: link,
      votos: numero(d.votos), porDiamante, faltam: porDiamante ? Math.max(0, porDiamante - numero(d.noPar)) : 0, porPar: numero(d.porPar),
    });
  };
  try {
    const buscar = window.fetch;
    window.fetch = function (entrada, ...resto) {
      const resposta = buscar.call(this, entrada, ...resto);
      try {
        const url = new URL(typeof entrada === 'string' ? entrada : entrada && entrada.url, location.href);
        if (url.origin === location.origin && url.pathname === '/idlehub/me') {
          resposta.then((r) => {
            if (r.status === 401 || r.status === 403) { emitir({ tipo: 'voto', ativo: false }); return; }
            if (r.ok) r.clone().json().then((d) => { if (d && typeof d === 'object') lerVoto(d); }).catch(() => {});
          }).catch(() => {});
        }
      } catch (_) { /* não atrapalha o pedido do jogo */ }
      return resposta;
    };
  } catch (_) { /* sem fetch: o aviso de voto só não aparece */ }
  // Depois de votar na janela do IdleHub (o app chama quando ela fecha): a mesma consulta que o painel Votar do jogo faz, com a sessão que o
  // próprio jogo guardou. A resposta passa pelo leitor acima e o botão já começa a contar até o próximo voto. A sessão não sai da página.
  window.__pimVotoAtualizar = () => {
    let s = null;
    try { s = JSON.parse(localStorage.getItem('sessao') || 'null'); } catch (_) { s = null; }
    if (!s || !s.token) return false;
    window.fetch('/idlehub/me', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: s.token }) }).catch(() => {});
    return true;
  };

  // Pedidos aceitos: só consultas de leitura (qualquer outro formato é recusado). Compra, venda, cancelamento e oferenda não existem aqui.
  // O Mercado da Comunidade aberto no jogo (a janela #modal com data-modal="community"): cada resposta de mercado que chega faz o jogo
  // redesenhar a lista dele, e quem está olhando perde o lugar. As consultas automáticas do monitor esperam enquanto ele estiver aberto.
  const mercadoDoJogoAberto = () => {
    const m = document.querySelector('#modal');
    const caixa = m && m.querySelector('.modal-caixa');
    return !!(m && caixa && !m.classList.contains('hidden') && caixa.dataset.modal === 'community');
  };
  // faixas mín./máx. no formato do filtro do cliente (nivelMin, nivelMax, ivHpMin...): '' é sem limite
  const CAMPO_FAIXA = { nivel: 'nivel', pot: 'potencia', q: 'qualidade', nota: 'nota', bst: 'bst', hp: 'ivHp', atk: 'ivAtk', def: 'ivDef', spAtk: 'ivSpAtk', spDef: 'ivSpDef', speed: 'ivSpd' };
  const faixasDoPedido = (faixas) => {
    const out = {};
    for (const [k, campo] of Object.entries(CAMPO_FAIXA)) {
      const par = faixas && faixas[k];
      if (!Array.isArray(par)) continue;
      ['Min', 'Max'].forEach((lado, i) => { out[campo + lado] = Number.isFinite(par[i]) ? String(par[i]) : ''; });
    }
    return out;
  };
  window.__pimMercadoPedir = (pedido, opcoes) => {
    if (opcoes && opcoes.naoAtrapalhar === true && mercadoDoJogoAberto()) return 'mercado-aberto';
    if (!socketJogo || socketJogo.readyState !== 1 || !pedido || typeof pedido !== 'object') return false;
    const moeda = ['gold', 'orb'].includes(pedido.moeda) ? pedido.moeda : '';
    const filtros = { busca: '', criterios: [], elementos: [], categoria: '', soShiny: false, soP5: false, pagina: 0 };
    let msg = null;
    switch (pedido.tipo) {
      case 'resumo': msg = { t: 'market.itens' }; break;
      case 'meus': msg = { t: 'market.meus' }; break;
      case 'item': if (inteiro(pedido.itemId) && moeda) msg = { t: 'market.item', itemId: pedido.itemId, moeda }; break;
      case 'pokemon':
        if (['recentes', 'menor_preco'].includes(pedido.ordem)) {
          // o servidor filtra: só shiny, só P5 e busca por nome (assim a oferta que importa não fica numa página que a consulta não lê)
          const busca = typeof pedido.busca === 'string' ? pedido.busca.replace(/[^\p{L}\p{N} -]/gu, '').trim().slice(0, 30) : '';
          msg = { t: 'market.listar', tipo: 'pokemon', ordem: pedido.ordem, moeda, ...filtros, busca, soShiny: pedido.soShiny === true, soP5: pedido.soP5 === true, semOutland: pedido.semOutland === true, ...faixasDoPedido(pedido.faixas) };
          // o anúncio não traz o BST: com o catálogo carregado, as próximas respostas já saem com ele
          if (pedido.faixas && pedido.faixas.bst && !especiesJogo) carregarNotaJogo().then((J) => { especiesJogo = J.especies; }).catch(() => {});
        }
        break;
      case 'anuncio': if (inteiro(pedido.id)) msg = { t: 'market.anuncio', id: pedido.id }; break;
      // Tabela de preços do jogo (vendas já concluídas de pokémon), uma página por pedido. Leitura pura; o ritmo é controlado em mercado-precos.js.
      case 'historico':
        if (moeda && Number.isSafeInteger(pedido.pagina) && pedido.pagina >= 0 && pedido.pagina <= 2000) {
          const busca = typeof pedido.busca === 'string' ? pedido.busca.replace(/[^\p{L}\p{N} .'-]/gu, '').trim().slice(0, 30) : '';
          msg = { t: 'market.historicoGlobal', pagina: pedido.pagina, tipo: 'pokemon', moeda };
          if (inteiro(pedido.seq)) msg.seq = pedido.seq;
          if (busca) msg.busca = busca;
          if (pedido.soShiny === true) msg.soShiny = 1;
          if (pedido.soP5 === true) msg.soP5 = 1;
        }
        break;
      default: break;
    }
    if (!msg) return false;
    try { socketJogo.send(JSON.stringify(msg)); ultimoComandoEm = Date.now(); return true; } catch (_) { return false; }
  };

  const ler = (event) => {
    if (typeof event.data !== 'string') return;
    const cab = event.data.slice(0, 40);
    // o servidor manda "vivo" a cada 10 s enquanto segura a entrada da conta; recarregar aqui só recomeçaria a espera
    if (cab.includes('"t":"vivo"')) { if (!naFila && event.currentTarget === socketJogo && !entrou) { naFila = true; emitir({ tipo: 'sessao', estado: 'fila' }); } return; }
    if (cab.includes('"t":"market"')) { lerMercado(event.data); return; }
    if (cab.includes('"t":"batalha"')) { lerBatalha(event.data); return; }
    if (cab.includes('"t":"pvp"')) { lerPvp(event.data); return; }   // só o time de PvP salvo no jogo (ids e casas), para a tela PvP
    if (cab.includes('"t":"erro"')) {
      const chave = (event.data.slice(0, 240).match(/"chave":"([A-Za-z.]{3,60})"/) || [])[1];
      if (chave && ALERTAS_JOGO[chave]) { alertaJogo = ALERTAS_JOGO[chave]; emitir({ tipo: 'sessao', estado: alertaJogo }); return; }
      recompra.recusou(event.data);
      // só repassa a recusa se foi uma resposta a um pedido da aba (o resto é assunto do jogo)
      if (Date.now() - ultimoComandoEm < 15000) {
        try { const p = JSON.parse(event.data); emitir({ tipo: 'erro', msg: texto(p.msg || p.chave) }); } catch (_) { /* ignora */ }
      }
      return;
    }
    if (!cab.includes('"t":"welcome"') && !cab.includes('"t":"estado"')) return;   // chat e o resto: ignorado sem ler
    try {
      const pacote = JSON.parse(event.data);
      const estado = pacote.estado;
      if (cab.includes('"t":"welcome"')) {
        clearInterval(olharEntrada);
        naEntrada = false;
        entrou = true;
        alertaJogo = '';
        emitir({ tipo: 'sessao', estado: 'ativa' });
        recompra.welcome(pacote);
        // nomes dos itens do mercado (para o Catálogo mostrar itens novos do jogo pelo nome)
        const nomes = {};
        for (const rol of [pacote.itensNossos, pacote.mercado && pacote.mercado.catalogo]) {
          for (const it of lista(rol, 800)) { const id = numero(it && it.id); const nome = texto(it && (it.nome || it.name)); if (id && nome) nomes[id] = nome; }
        }
        // Mega Stones (e fragmentos): o jogo manda a lista no welcome (`mega.pedras`), com o id da pedra comum e da shiny
        const mega = [];
        const mg = pacote.mega && typeof pacote.mega === 'object' ? pacote.mega : null;
        if (mg) {
          for (const x of lista(mg.pedras, 300)) {
            const nome = texto(x && (x.pedra || x.nome));
            const id = numero(x && x.itemId);
            const idShiny = numero(x && x.itemShinyId);
            if (nome && id) { nomes[id] = nome; mega.push(id); }
            if (nome && idShiny) { nomes[idShiny] = `Shiny ${nome}`; mega.push(idShiny); }
          }
          const frag = numero(mg.fragmentoId);
          const fragShiny = numero(mg.fragmentoShinyId);
          if (frag) { nomes[frag] = 'Mega Stone Fragment'; mega.push(frag); }
          if (fragShiny) { nomes[fragShiny] = 'Mega Shiny Stone Fragment'; mega.push(fragShiny); }
        }
        if (Object.keys(nomes).length) emitir({ tipo: 'nomes', itens: nomes, mega });
        // preço de loja das pokébolas (para o custo do Farm) e a lista de hunts do jogo (nível e região atuais)
        const bolas = {};
        for (const b of lista(pacote.catalogoBolas, 20)) { const id = numero(b && b.id); if (id) bolas[id] = { nome: texto(b.nome), preco: numero(b.priceGold) }; }
        if (Object.keys(bolas).length) emitir({ tipo: 'bolas', bolas });
        const hunts = lista(pacote.hunts, 1500).map((h) => ({ slug: texto(h && h.slug), nome: texto(h && h.nome), nivel: numero(h && h.nivel), regiao: texto(h && h.regiao) })).filter((h) => h.slug && h.nivel);
        if (hunts.length) emitir({ tipo: 'hunts', hunts });
        huntsBrutas = lista(pacote.hunts, 1500);   // com as espécies de cada hunt: a base do Bestiário
        // os chefes que têm arena (nível, entrada e a chance de cada drop, a mesma tabela com que o servidor sorteia) e a arte do catálogo
        const catalogoBoss = new Map(lista(pacote.bossesCatalogo, 300).map((b) => [texto(b && b.key), b || {}]));
        const lerDropChefe = (d) => ({ itemId: numero(d && d.itemId), nome: texto(d && (d.nome || d.name)), chance: numero(d && d.chance) });
        const chefes = lista(pacote.bossesJogaveis, 120).map((b) => {
          const c = catalogoBoss.get(texto(b && b.key)) || {};
          const ent = b && b.entrada && typeof b.entrada === 'object' ? b.entrada : null;
          return {
            k: texto(b && b.key), n: texto(b && (b.nome || b.name)) || texto(c.name), pid: numero(c.pokeId ?? (b && b.pokeId)),
            lvl: numero((b && b.level) ?? c.level), nvTreinador: numero((b && b.minNivelTreinador) ?? (b && b.level) ?? c.level),
            t1: texto((b && b.type1) || c.type1) || null, t2: texto((b && b.type2) || c.type2) || null,
            regiao: texto((b && b.regiao) || c.regiao), posicao: numero(c.posicao ?? (b && b.posicao)), premio: texto(b && b.premio),
            entrada: ent ? { itemId: numero(ent.itemId), qtd: numero(ent.qtd) || 1, nome: texto(ent.nome) } : null,
            drops: lista(b && b.drops, 20).map(lerDropChefe).filter((d) => d.itemId),
            // o prêmio gira dentro da trinca todo dia às 18:00: os drops de cada prêmio, para o app mostrar o de hoje sem esperar outro welcome
            porPremio: Object.fromEntries(['tm', 'mega', 'tickets'].map((pr) => [pr, lista(b && b.dropsPorPremio && b.dropsPorPremio[pr], 20).map(lerDropChefe).filter((d) => d.itemId)])
              .filter(([, l]) => l.length)),
          };
        }).filter((b) => b.k && b.n);
        if (chefes.length) emitir({ tipo: 'bosses', chefes });
      }
      if (!estado || typeof estado !== 'object') return;
      mesclar(estado);
      if (!saldoTimer) saldoTimer = setTimeout(publicarSaldo, 1500);
      if (Number.isFinite(estado.servidorAgora)) bonus.offset = Date.now() - estado.servidorAgora;
      // em deltas, plataforma ausente = não mudou; quando vem, vem inteira
      if ('twitch' in estado) {
        bonus.tw = estado.twitch && typeof estado.twitch === 'object' ? resumoTwitch(estado.twitch) : null;
        for (const row of lista(estado.twitch && estado.twitch.oficiais, 100)) add('twitch', row && row.login);
      }
      if ('kick' in estado) {
        bonus.kk = estado.kick && typeof estado.kick === 'object' ? resumoKick(estado.kick) : null;
        for (const row of lista(estado.kick && estado.kick.oficiais, 100)) add('kick', row && row.slug);
      }
      publicar();
    } catch (_) { /* mensagem incompleta: espera a próxima */ }
  };

  if (window.WebSocket) {
    window.WebSocket = new Proxy(window.WebSocket, {
      construct(target, args, newTarget) {
        const socket = Reflect.construct(target, args, newTarget);
        try {
          const url = new URL(String(args[0]), location.href);
          if (url.hostname === location.hostname && ['ws:', 'wss:'].includes(url.protocol)) {
            socketJogo = socket; naFila = false; entrou = false; recompra.socketNovo(); automacao.socketNovo(); socket.addEventListener('message', ler);
            // fechamento 4001 = a conta foi aberta em outro lugar; 4003 = o servidor recusou esta rede ou provedor (nos dois o jogo
            // para de reconectar e mostra um aviso no quadro); qualquer outro = conexão caiu e o jogo tenta voltar
            // (depois de um aviso do jogo, o fechamento é dele: o estado continua o do aviso)
            socket.addEventListener('close', (ev) => {
              if (alertaJogo && ev.code !== 4001 && ev.code !== 4003) return;
              emitir({ tipo: 'sessao', estado: ev.code === 4001 ? 'tomada' : ev.code === 4003 ? 'recusada' : 'caiu' });
            });
          }
        } catch (_) { /* não interfere na conexão do jogo */ }
        return socket;
      },
    });
  }

  // "Verificar agora" (aba Lives): lê também os links das listas oficiais já montadas nos painéis de bônus do jogo
  // (só esses dois painéis; nada do chat). Roda sob demanda, não em intervalo.
  window.__pfReadGameChannels = () => {
    for (const link of document.querySelectorAll('#tw-corpo .tw-canal[href], #kk-corpo .kk-canal[href]')) {
      try {
        const url = new URL(link.getAttribute('href'), location.href);
        if (url.protocol !== 'https:' || url.username || url.password || url.port) continue;
        const platform = ['twitch.tv', 'www.twitch.tv'].includes(url.hostname) ? 'twitch'
          : ['kick.com', 'www.kick.com'].includes(url.hostname) ? 'kick' : null;
        const parts = url.pathname.split('/').filter(Boolean);
        if (platform && parts.length === 1) add(platform, parts[0]);
      } catch (_) { /* ignora links inválidos */ }
    }
    publicar();
    return [...catalog.values()].map((c) => ({ ...c }));
  };
}

// Quadros do mapa e sprites animados (Ajustes > Contas e jogo). Roda no mundo da página antes dos scripts do jogo:
// - o mapa da caça é desenhado em requestAnimationFrame: com limite, o próximo quadro espera a sua vez;
// - cada sprite animado é um setInterval de 220 ms (sprites.mjs): com um passo maior, ele pula as trocas no meio.
// Os outros relógios do jogo não mudam. window.__pimFps e window.__pimSpriteMs mudam na hora pelos Ajustes.
// Ideia do PokeIdle Deck (MIT, © 2026 Artur Bruno — ver PokeIdleDeck-LICENSE.txt).
function limitarRitmo(fps, spriteMs) {
  if (window !== window.top || window.__pimRitmo) return;
  window.__pimRitmo = true;
  window.__pimFps = fps;
  window.__pimSpriteMs = spriteMs;
  window.__pimQuadros = 0;
  window.__pimTrocas = 0;
  const raf = window.requestAnimationFrame.bind(window), caf = window.cancelAnimationFrame.bind(window);
  const pendentes = new Map();
  let proximo = 1, vez = 0, ultimoT = -1;
  const limite = () => { const f = +window.__pimFps || 0; return f > 0 && f < 60 ? f : 0; };
  const quadro = (id, cb) => raf((t) => {
    if (!pendentes.delete(id)) return;
    const f = limite();
    // todos os pedidos do mesmo quadro saem juntos; o próximo quadro só depois de 1/f s
    if (f && t !== ultimoT) { ultimoT = t; vez = performance.now() + 1000 / f - 8; }
    window.__pimQuadros++;
    cb(t);
  });
  window.requestAnimationFrame = (cb) => {
    const id = proximo++, e = {};
    pendentes.set(id, e);
    const espera = limite() ? vez - performance.now() : 0;
    if (espera > 1) e.timer = setTimeout(() => { if (pendentes.has(id)) e.quadro = quadro(id, cb); }, espera);
    else e.quadro = quadro(id, cb);
    return id;
  };
  window.cancelAnimationFrame = (id) => {
    const e = pendentes.get(id);
    if (!e) return;
    pendentes.delete(id);
    clearTimeout(e.timer);
    if (e.quadro) caf(e.quadro);
  };
  const si = window.setInterval.bind(window);
  const passo = () => Math.max(220, +window.__pimSpriteMs || 220);
  window.setInterval = function (fn, ms, ...resto) {
    if (ms !== 220 || typeof fn !== 'function') return si(fn, ms, ...resto);
    const base = passo();
    let ultimo = 0;
    return si(function () {
      // ficou mais devagar depois de criado: pula as trocas até dar o tempo novo
      const quer = passo();
      if (quer > base + 5) { const agora = performance.now(); if (agora - ultimo < quer - 5) return undefined; ultimo = agora; }
      window.__pimTrocas++;
      return fn.apply(this, arguments);
    }, base, ...resto);
  };
}

// Preload dos quadrantes (webviews). Roda antes dos scripts da página e injeta a
// extensão "/hunt" (pasta hunt/) no mundo da página, só em pokeidle.io (quadro principal).
if (location.protocol === 'https:' && location.hostname === 'pokeidle.io' && window === window.top) {
  // A janelinha Pocket do jogo tenta abrir uma janela de Picture-in-Picture do sistema, que o Electron não
  // consegue mostrar: a cena era movida para lá e a conta ficava numa tela cinza (principalmente depois do
  // Modo Economia). Sem essas APIs o jogo usa o cartão flutuante dentro da própria página.
  try {
    webFrame.executeJavaScript(`(() => {
      try { delete window.documentPictureInPicture; } catch (_) {}
      try { Object.defineProperty(document, 'pictureInPictureEnabled', { value: false, configurable: true }); } catch (_) {}
    })()`).catch(() => {});
  } catch (_) { /* página ainda não pronta */ }
  // Canais oficiais e bônus de stream -> aba Lives
  try {
    window.addEventListener('message', (event) => {
      if (event.source !== window || event.origin !== location.origin || !event.data || typeof event.data.__pimGame !== 'object') return;
      ipcRenderer.sendToHost('game-data', event.data.__pimGame);
    });
    window.addEventListener('message', (event) => {
      if (event.source !== window || event.origin !== location.origin || !event.data || typeof event.data.__pimMercado !== 'object') return;
      ipcRenderer.sendToHost('game-market', event.data.__pimMercado);
    });
    // Shiny WishList da /hunt: faz o papel do wishlist-ponte.js da extensão (o pedido vem da página, a lista vem do app)
    window.addEventListener('message', (event) => {
      const d = event.data;
      if (event.source !== window || event.origin !== location.origin || !d || d.tipo !== 'pih:wishlist:pedir' || typeof d.id !== 'string') return;
      const id = d.id.slice(0, 40);
      ipcRenderer.invoke('hunt-wishlist')
        .then((r) => window.postMessage({ tipo: 'pih:wishlist:lista', id, ...(r && typeof r === 'object' ? r : { erro: 'sem resposta' }) }, location.origin))
        .catch((e) => window.postMessage({ tipo: 'pih:wishlist:lista', id, erro: String((e && e.message) || e) }, location.origin));
    });
    // Medidas coletivas da /hunt: faz o papel do medidas-ponte.js da extensão (a página pede, o app busca/envia)
    window.addEventListener('message', (event) => {
      const d = event.data;
      if (event.source !== window || event.origin !== location.origin || !d || typeof d.id !== 'string') return;
      if (d.tipo !== 'pih:medidas:medianas' && d.tipo !== 'pih:medidas:enviar') return;
      const id = d.id.slice(0, 40);
      const resp = d.tipo + ':resp';
      ipcRenderer.invoke('hunt-medidas', d.tipo === 'pih:medidas:enviar' ? { enviar: d.registro } : {})
        .then((r) => window.postMessage({ tipo: resp, id, ...(r && typeof r === 'object' ? r : { erro: 'sem resposta' }) }, location.origin))
        .catch((e) => window.postMessage({ tipo: resp, id, erro: String((e && e.message) || e) }, location.origin));
    });
    webFrame.executeJavaScript(`(${watchGame.toString()})()`).catch(() => {});
  } catch (_) { /* página ainda não pronta */ }
  try {
    const src = ipcRenderer.sendSync('hunt-sources');
    const ritmo = (src && src.ritmo) || {};
    webFrame.executeJavaScript(`(${limitarRitmo.toString()})(${Number(ritmo.fps) || 60}, ${Number(ritmo.spriteMs) || 220})`).catch(() => {});
    if (src && typeof src.js === 'string') {
      webFrame.executeJavaScript(src.js).catch((e) => console.error('[hunt]', e));
      if (src.css) webFrame.insertCSS(src.css);
    }
  } catch (e) {
    console.error('[hunt] falha ao injetar', e);
  }
}
