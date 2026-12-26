const { ipcRenderer, webFrame } = require('electron');

// Lê, das mensagens de ESTADO que o próprio jogo já recebe, (1) os canais oficiais da Twitch e da Kick e (2) o bônus de stream
// da conta (Twitch e Kick: vínculo, % e até quando cada bônus resgatado vale). A aba Lives usa
// isso sozinha, sem ninguém precisar abrir janela nem clicar em nada.
// Só interpreta mensagens "welcome", "estado", "batalha", "market", "ginasio" e "pvp" (desta, o time salvo, a fila e, de cada luta, o resultado e os dois times; o tipo vem no começo do texto): o chat do jogo e qualquer outra mensagem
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
      q: numero(f.quality ?? f.qualidade), quality: numero(f.quality ?? f.qualidade),
      ivTotal: numero(f.ivTotal ?? f.iv) || (f.ivs && typeof f.ivs === 'object' ? Object.values(f.ivs).reduce((s, v) => s + numero(v), 0) : 0), bst: bstDe(f.speciesId), zmove: !!f.tmElemental, aoe: !!f.tmAoe,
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
            aoe: !!f.tmAoe, zmove: !!f.tmElemental,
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
        emitir({ tipo: 'meus', linhas: bruto.map((a) => { const o = ofertaDe(a, extra, true); guardarAnuncio(o); return o; }).filter(Boolean).slice(0, 200) });
        return;
      }
      if (aba === 'cancelado') return;
      const ofertas = bruto.map((a) => { const o = ofertaDe(a, extra, false); guardarFicha(a, o); guardarAnuncio(o); return o; }).filter(Boolean).slice(0, 200);
      // a lista vai mesmo vazia: o Catálogo e a Pokédex precisam saber que a consulta voltou ("sem ofertas", não "carregando")
      if (ofertas.length || aba === 'item' || [p.anuncios, p.itens, p.linhas].some(Array.isArray)) emitir({ tipo: 'ofertas', aba, itemId: numero(p.itemId), moeda: moedaDe(p.moeda), ofertas });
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
        else if (e.k === 'tfaPedir') { if (e.acao === 'descarte') casa.pediuCodigo(); }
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
    slot: k.slot == null ? null : numero(k.slot), held: numero(k.heldItemId), xp: numero(k.xp), starter: !!k.starter,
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
      treinador: { level: numero(c.level), xp: numero(c.xp) },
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
    return { nota, ramif, refino, mist, outl, especies };
  })().catch((e) => { notaJogo = null; throw e; }));
  /** A nota de agora, a melhor nota entre as últimas evoluções (sem Mega; null para quem não evolui mais) e se é raro (shiny, P5, lendário ou mítico). */
  const notasDe = (J, k) => {
    const { nota: N, ramif, refino, mist, especies } = J;
    const get = (id) => especies.get(id);
    const tres = (x) => (x == null || !Number.isFinite(Number(x)) ? null : Math.round(Number(x) * 1000) / 1000);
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
    return { nota: notaAgora, sempre, final: melhor };
  };
  window.__pimMercadoVendaveis = async () => {
    let J;
    try { J = await carregarNotaJogo(); } catch (e) { return JSON.stringify({ ok: false, erro: texto(e && e.message) || 'erro' }); }
    const MIN = J.nota.MERCADO_POKEMON_MIN || { level: 50, nota: 3.5 };
    const r = {};
    for (const k of [...eu.pokemons.values()].slice(0, PK_MAX)) {
      try { r[k.id] = notasDe(J, k); } catch (_) { /* um pokémon estranho não derruba a lista */ }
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
          // a Mega conta como a forma normal dela (as pedras saem do preço em mercado-precos.js)
          const n = numero(especie), mega = (n >= 3000 && n < 4000) || (n >= 9000 && n < 10000);
          const esp = (mega && get(n % 1000)) || get(n);
          if (esp && numero(iv) > 0) {
            const pk = { level: 100, ivs: J.nota.ivsDeSoma(Math.round(numero(iv))), quality: Number(q) || 1, potencia: Math.min(5, Math.max(1, numero(pot) || 1)), shiny: !!shiny };
            const finais = J.ramif.evolucoesFinais(esp, get);   // vazio para quem não evolui mais: aí vale ela mesma
            for (const alvo of finais.length ? finais : [esp]) {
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
      pvpCasas.aoReceber(p);
    } catch (_) { /* mensagem incompleta */ }
  };
  // PvP > Automático e "Aplicar no jogo": guarda o time e as casas pelo mesmo pedido do botão Salvar equipe do jogo (pvp.time.salvar). O jogo
  // fecha a equipe antes da fila, então na fila nada é mandado. De cada luta que chega, só o resultado e os dois times com as casas da fita.
  const pvpCasas = (() => {
    const est = { fila: null, nvReal: false, pedido: 0, pend: null };
    const conectada = () => !!(eu.campos && socketJogo && socketJogo.readyState === 1);
    const mandar = (m) => { try { socketJogo.send(JSON.stringify(m)); return true; } catch (_) { return false; } };
    const nickDe = () => texto(eu.campos && (eu.campos.nick || eu.campos.name || eu.campos.nome));
    const mesmos = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
    const fim = (r) => { const p = est.pend; est.pend = null; if (p) { clearTimeout(p.t); p.ok(r); } };
    const lerPartida = (p) => {
      const atores = lista(p.replay && p.replay.atores, 40).filter((a) => a && typeof a === 'object' && !a.tr && (a.g === 0 || a.g === 1));
      let meu = numero(p.meuLado) === 1 ? 0 : numero(p.meuLado) === 2 ? 1 : null;
      if (meu == null) { const a = atores.find((x) => texto(x.dono).toLowerCase() === nickDe().toLowerCase()); meu = a ? a.g : null; }
      const lado = (g) => (meu == null ? [] : atores.filter((a) => a.g === g).slice(0, 5).map((a) => ({ id: numero(a.e), nome: texto(a.n), nivel: numero(a.nv), shiny: !!a.sh, hp: numero(a.mhp || a.hp),
        casa: Number.isInteger(a.cs) && a.cs >= 0 && a.cs < 30 ? a.cs : null })).filter((x) => x.id > 0));
      const eus = lado(meu), eles = lado(1 - meu);
      // a fita traz o nível de verdade ou o de arena? Os seus pokémon respondem: o nível deles a conta sabe
      const niveis = (pvpJogo.time || []).map((u) => eu.pokemons.get(u)).filter(Boolean).map((k) => [numero(k.speciesId), numero(k.level)]);
      const nvReal = eus.some((x) => x.nivel > 150 && niveis.some(([id, nv]) => id === x.id && Math.abs(nv - x.nivel) <= Math.max(3, nv * 0.02)));
      emitir({ tipo: 'pvp-partida', id: numero(p.id), nick: texto(p.oponente && p.oponente.nick), venci: !!p.venci, delta: numero(p.delta), nvReal, eu: eus, ele: eles });
    };
    const aoReceber = (p) => {
      if (p.fila && typeof p.fila === 'object' && p.fila.na !== undefined) est.fila = !!p.fila.na;
      if (p.filaRecusa) est.fila = false;
      if (est.fila == null && (p.rank !== undefined || p.regras !== undefined)) est.fila = false;   // sem fila na resposta completa: fora dela, como na tela do jogo
      if (p.timeSalvo !== undefined) fim({ ok: true });
      if (p.recusa) fim({ ok: false, motivo: texto(p.recusa.msg).slice(0, 160) || 'o jogo recusou a equipe' });
      if (p.partida && typeof p.partida === 'object') { est.fila = false; lerPartida(p.partida); }
    };
    // o que falta saber (time, casas e se está na fila) vem do mesmo pedido que a tela PvP do jogo faz ao abrir, no máximo um por minuto
    const falta = () => !pvpJogo.time || !pvpJogo.casas || est.fila == null;
    const saber = async () => {
      if (!conectada()) return false;
      if (falta() && Date.now() - est.pedido > 60000) { est.pedido = Date.now(); mandar({ t: 'pvp.info' }); }
      for (let i = 0; i < 25 && falta(); i++) await new Promise((r) => setTimeout(r, 200));
      return !falta();
    };
    const estado = async () => {
      const sabe = await saber();
      return JSON.stringify({ conectada: conectada(), sabe, nick: nickDe(), naFila: est.fila, time: pvpJogo.time, casas: pvpJogo.casas,
        pks: (pvpJogo.time || []).map((u) => { const k = eu.pokemons.get(u); return k ? { uid: u, id: numero(k.speciesId), nome: texto(k.nome), nivel: numero(k.level), shiny: !!k.shiny } : null; }) });
    };
    // esperado: o time que o app calculou. Se o do jogo mudou no meio da conta, nada é mandado
    const aplicar = async ({ time, casas, esperado } = {}) => {
      const r = (motivo, codigo) => JSON.stringify({ ok: false, motivo, codigo });
      if (!conectada()) return r('a conta não está conectada ao jogo', 'fora');
      if (!(await saber())) return r('o jogo não respondeu como está a sua equipe', 'fora');
      const ids = lista(time, 5).map(numero).filter((u) => u > 0 && eu.pokemons.has(u));
      const mapa = casasLimpas(casas);
      if (!ids.length || ids.length !== lista(time, 5).length || new Set(ids).size !== ids.length) return r('algum pokémon desse time não está mais na conta', 'time');
      if (ids.some((u) => mapa[u] === undefined) || new Set(ids.map((u) => mapa[u])).size !== ids.length) return r('as casas não ficaram completas', 'casas');
      if (esperado && !mesmos(lista(esperado, 5).map(numero), pvpJogo.time)) return r('a equipe do jogo mudou durante a conta', 'time');
      if (est.fila) return r('a conta está na fila, e o jogo fecha a equipe antes dela', 'fila');
      if (document.querySelector('.tbu')) return r('o tabuleiro do jogo está aberto', 'aberto');
      if (est.pend) return r('já há um pedido em andamento', 'espera');
      if (mesmos(ids, pvpJogo.time) && ids.every((u) => pvpJogo.casas[u] === mapa[u])) return JSON.stringify({ ok: true, igual: true });
      const resposta = new Promise((ok) => { est.pend = { ok, t: setTimeout(() => fim({ ok: false, motivo: 'o jogo não confirmou em 10 segundos', codigo: 'tempo' }), 10000) }; });
      if (!mandar({ t: 'pvp.time.salvar', pokemonIds: ids, casas: Object.fromEntries(ids.map((u) => [String(u), mapa[u]])) })) fim({ ok: false, motivo: 'a conexão caiu', codigo: 'fora' });
      const d = await resposta;
      // confere no que o jogo guardou, e não só na resposta
      if (d.ok && !(mesmos(ids, pvpJogo.time || []) && ids.every((u) => (pvpJogo.casas || {})[u] === mapa[u]))) return r('o jogo guardou casas diferentes das pedidas', 'conferir');
      return JSON.stringify(d);
    };
    window.__pimPvpCasas = Object.freeze({ estado, aplicar });
    return { aoReceber, welcome: () => { est.fila = null; est.pedido = 0; fim({ ok: false, motivo: 'a conta reconectou', codigo: 'fora' }); } };
  })();

  // PvP > Pokémon de fora: um pokémon que a conta não tem, montado à mão (espécie, nível, shiny, IVs, qualidade, potência e Z-Move).
  // Vira um "pokémon" no formato do jogo para as mesmas contas dele (statsNoGinasio, poderNoGinasio); o uid é negativo. Só conta.
  const limitar = (v, a, b, p) => { const n = Number(v); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : p; };
  const ficticiosLimpos = (l) => lista(l, 40).map((f) => {
    if (!f || typeof f !== 'object' || !(numero(f.uid) < 0) || !(numero(f.id) > 0)) return null;
    const iv = f.ivs && typeof f.ivs === 'object' ? f.ivs : {};
    const ivs = {};
    for (const k of ['hp', 'atk', 'def', 'spAtk', 'spDef', 'speed']) ivs[k] = Math.round(limitar(iv[k], 1, 32, 28));
    const z = f.z && typeof f.z === 'object' && /^[a-z]{3,10}$/i.test(texto(f.z.tipo)) ? { tipo: texto(f.z.tipo), fisico: f.z.fisico === true } : null;
    return { uid: Math.round(numero(f.uid)), id: Math.round(numero(f.id)), nivel: Math.round(limitar(f.nivel, 1, 20000, 100)), shiny: f.shiny === true, ivs,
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

  // as contas públicas do jogo que a simulação usa, e a ficha de combate de um pokémon com elas
  const contasDeLuta = async (P) => {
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
    const fichaDe = (u, k) => {
      const e = esp(k.speciesId) || porNome.get(texto(k.nome));
      if (!e) return { uid: u, erro: 'Espécie fora do catálogo.' };
      let st = null;
      try { st = gin.statsNoGinasio(k, e); } catch (_) { /* sem IVs: o app estima */ }
      const ivs = k.ivs && typeof k.ivs === 'object' ? k.ivs : {};
      return {
        uid: u, id: numero(e.pokeId), nome: texto(e.name), nivel: numero(k.level), shiny: !!k.shiny, tipos: tiposDe(e),
        stats: st ? { hp: numero(st.hp), atk: numero(st.atk), def: numero(st.def), spAtk: numero(st.spAtk), spDef: numero(st.spDef), speed: numero(st.speed) } : null,
        golpes: golpesDe(e), z: k.tmElemental ? { tipo: texto(k.tmElemental).toLowerCase(), fisico: k.tmFisico === true, inicial: k.zmoveInicial === true } : null,
        alc: alcDe(e), baseSpeed: numero(e.baseSpeed), ivSpeed: numero(ivs.speed) || 1, passiva: pasDe(e), bst: bstDe(e),
      };
    };
    return { gin, mi, jogo, esp, tiposDe, golpesDe, pasDe, bstDe, alcDe, fichaDe };
  };

  // PvP > Ginásio: os 18 ginásios, o pódio de um tipo com a ficha de cada um e "Salvar no ginásio", pelos mesmos pedidos da tela Ginásios do
  // jogo (ginasio.info, ginasio.painel e ginasio.salvar). Só salva quando você manda, e nunca desafia o líder: isso gasta o desafio do dia.
  const ginasio = (() => {
    const est = { info: null, infoEm: 0, paineis: new Map(), pend: null, ocupado: false };
    const conectada = () => !!(eu.campos && socketJogo && socketJogo.readyState === 1);
    const mandar = (m) => { try { socketJogo.send(JSON.stringify(m)); return true; } catch (_) { return false; } };
    const nickDe = () => texto(eu.campos && (eu.campos.nick || eu.campos.name || eu.campos.nome));
    const TIPO = /^[A-Z]{3,10}$/;
    const tipoDe = (x) => { const t = texto(x).toUpperCase(); return TIPO.test(t) ? t : ''; };
    const nao = (motivo, codigo) => JSON.stringify({ ok: false, motivo, codigo });
    const fim = (x) => { const p = est.pend; est.pend = null; if (p) { clearTimeout(p.t); p.ok(x); } };
    const lerDesafio = (d) => {
      // as casas do líder só aparecem na fita do seu desafio
      const nick = texto(d.lider && d.lider.nick), tipo = tipoDe(d.tipo);
      const ele = lista(d.replay && d.replay.atores, 40).filter((a) => a && !a.tr && a.g === 1).slice(0, 5)
        .map((a) => ({ id: numero(a.e), nome: texto(a.n), nivel: numero(a.nv), shiny: !!a.sh, hp: numero(a.mhp || a.hp), casa: Number.isInteger(a.cs) && a.cs >= 0 && a.cs < 30 ? a.cs : null })).filter((x) => x.id > 0);
      if (nick && tipo && ele.length) emitir({ tipo: 'gin-desafio', ginasio: tipo.toLowerCase(), nick, venci: !!d.venci, ele });
    };
    const ler = (txt) => {
      try {
        const m = JSON.parse(txt);
        if (m.info && typeof m.info === 'object') { est.info = m.info; est.infoEm = Date.now(); }
        if (m.painel && tipoDe(m.painel.tipo)) est.paineis.set(tipoDe(m.painel.tipo), { p: m.painel, em: Date.now() });
        if (m.salvo) { const t = tipoDe(m.salvo.tipo); est.paineis.delete(t); est.infoEm = 0; if (est.pend && est.pend.tipo === t) fim({ ok: true, ids: lista(m.salvo.pokemonIds, 5).map(numero), casas: casasLimpas(m.salvo.casas) }); }
        if (m.recusado) fim({ ok: false, motivo: texto(m.recusado.msg || (typeof m.recusado === 'string' ? m.recusado : '')).slice(0, 160) || 'o jogo recusou o time' });
        if (m.desafio && typeof m.desafio === 'object') lerDesafio(m.desafio);
      } catch (_) { /* mensagem incompleta */ }
    };
    const ate = async (pronto) => { for (let i = 0; i < 40; i++) { if (pronto()) return true; await new Promise((ok) => setTimeout(ok, 200)); } return pronto(); };
    const pegarInfo = async (forcar) => {
      const idade = Date.now() - est.infoEm;
      if (est.info && idade < (forcar ? 3000 : 60000)) return true;
      const em = est.infoEm;
      return mandar({ t: 'ginasio.info' }) && ate(() => est.infoEm > em);
    };
    const pegarPainel = async (tipo, forcar) => {
      const v = est.paineis.get(tipo);
      if (v && Date.now() - v.em < (forcar ? 3000 : 60000)) return true;
      return mandar({ t: 'ginasio.painel', tipo }) && ate(() => { const n = est.paineis.get(tipo); return !!n && n !== v; });
    };
    const donos = () => Object.fromEntries(Object.entries((est.info && est.info.pokemonEmGinasio) || {}).slice(0, 200).map(([u, t]) => [numero(u), tipoDe(t).toLowerCase()]).filter(([u, t]) => u > 0 && t));
    const info = async (forcar) => {
      if (!conectada()) return nao('A conta não está conectada ao jogo.', 'fora');
      if (!(await pegarInfo(forcar))) return nao('O jogo não respondeu sobre os ginásios.', 'tempo');
      const n = est.info;
      return JSON.stringify({ ok: true, podeRegistrar: !!n.podeRegistrar, nivelMin: numero(n.nivelMin) || 150, emGinasio: donos(),
        ginasios: lista(n.ginasios, 30).map((g) => ({ tipo: tipoDe(g && g.tipo).toLowerCase(), lider: g.lider ? { nick: texto(g.lider.nick), poder: numero(g.lider.poder) } : null, souLider: !!g.souLider, meuLugar: numero(g.meuLugar), meuPoder: numero(g.meuTime && g.meuTime.poder) })).filter((g) => g.tipo) });
    };
    // o pódio manda o pokémon inteiro. Sem os IVs, os stats saem do poder que o jogo mostra: ele cresce com ataque × vida × defesa
    const fichaDoPodio = (c, k) => {
      const e = c.esp(k.speciesId);
      if (!e) return null;
      const real = !!(k.ivs && typeof k.ivs === 'object');
      const q = real ? k : { ...k, ivs: { hp: 28, atk: 28, def: 28, spAtk: 28, spDef: 28, speed: 28 }, quality: Number(k.quality ?? k.qualidade) || 1 };
      const f = c.fichaDe(0, q);
      if (f.erro || !f.stats) return null;
      if (!real) {
        let p = 0;
        try { p = numero(c.gin.poderNoGinasio(q, e)); } catch (_) { /* fica com a média */ }
        const x = p > 0 && numero(k.poder) > 0 ? Math.cbrt(numero(k.poder) / p) : 1;
        for (const s of Object.keys(f.stats)) f.stats[s] = Math.max(1, Math.round(f.stats[s] * x));
      }
      return { ...f, est: !real };
    };
    const painel = async (qual, forcar) => {
      const tipo = tipoDe(qual), P = window.__pokeidleHunt;
      if (!tipo) return nao('Tipo de ginásio desconhecido.', 'tipo');
      if (!conectada()) return nao('A conta não está conectada ao jogo.', 'fora');
      if (!P || typeof P.carregarJogo !== 'function') return nao('A /hunt não carregou nesta conta (ela traz o catálogo de espécies).', 'fora');
      if (!(await pegarPainel(tipo, forcar))) return nao('O jogo não respondeu sobre este ginásio.', 'tempo');
      try {
        const p = est.paineis.get(tipo).p, c = await contasDeLuta(P), eles = nickDe().toLowerCase();
        const ranking = lista(p.ranking, 50).map((l, i) => {
          const casas = l.casas && typeof l.casas === 'object' ? casasLimpas(l.casas) : {};
          return { pos: numero(l.pos) || i + 1, nick: texto(l.nick), poder: numero(l.poder), eu: texto(l.nick).toLowerCase() === eles,
            pks: i >= 10 ? [] : lista(l.pokemons, 5).map((k) => { const f = k && fichaDoPodio(c, k); return f ? { ...f, poder: numero(k.poder), casa: casas[numero(k.id)] ?? null } : null; }).filter(Boolean) };
        });
        const meu = p.meuTime;
        return JSON.stringify({ ok: true, tipo: tipo.toLowerCase(), total: numero(p.total) || ranking.length, cooldownMs: numero(p.desafioCooldownMs), ranking,
          meu: meu ? { time: lista(meu.pokemons, 5).map((k) => numero(k && k.id)).filter(Boolean), casas: casasLimpas(meu.casas), poder: numero(meu.poder) } : null });
      } catch (e) { return nao(`Não deu para ler o pódio (${texto(String((e && e.message) || e)).slice(0, 120)}).`, 'erro'); }
    };
    const aplicar = async ({ tipo: qual, time, casas } = {}) => {
      const tipo = tipoDe(qual);
      if (!tipo) return nao('o tipo do ginásio não veio', 'tipo');
      if (!conectada()) return nao('a conta não está conectada ao jogo', 'fora');
      const ids = lista(time, 5).map(numero).filter((u) => u > 0 && eu.pokemons.has(u)), mapa = casasLimpas(casas);
      if (!ids.length || ids.length !== lista(time, 6).length || new Set(ids).size !== ids.length) return nao('algum pokémon desse time não está mais na conta', 'time');
      if (ids.some((u) => mapa[u] === undefined) || new Set(ids.map((u) => mapa[u])).size !== ids.length) return nao('as casas não ficaram completas', 'casas');
      if (document.querySelector('.tbu')) return nao('o tabuleiro do jogo está aberto', 'aberto');
      if (est.ocupado) return nao('já há um pedido em andamento', 'espera');
      est.ocupado = true;
      try { return await salvar(tipo, ids, mapa); } finally { est.ocupado = false; }
    };
    const salvar = async (tipo, ids, mapa) => {
      // as regras do próprio jogo (tipo, uma por espécie, um ginásio por pokémon), com quem defende o quê lido agora
      if (!(await pegarInfo(true))) return nao('o jogo não respondeu como estão os seus ginásios', 'fora');
      if (!est.info.podeRegistrar) return nao(`os ginásios abrem no nível ${numero(est.info.nivelMin) || 150} de treinador`, 'nivel');
      const dono = donos(), outro = ids.find((u) => dono[u] && dono[u] !== tipo.toLowerCase());
      if (outro) return nao(`${texto(eu.pokemons.get(outro).nome) || 'Um dos pokémon'} já defende outro ginásio`, 'outro');
      if (new Set(ids.map((u) => numero(eu.pokemons.get(u).speciesId))).size !== ids.length) return nao('há dois pokémon da mesma espécie', 'especie');
      const resposta = new Promise((ok) => { est.pend = { ok, tipo, t: setTimeout(() => fim({ ok: false, motivo: 'o jogo não confirmou em 10 segundos', codigo: 'tempo' }), 10000) }; });
      if (!mandar({ t: 'ginasio.salvar', tipo, pokemonIds: ids, casas: Object.fromEntries(ids.map((u) => [String(u), mapa[u]])) })) fim({ ok: false, motivo: 'a conexão caiu', codigo: 'fora' });
      const d = await resposta;
      if (d.ok && !(d.ids.length === ids.length && ids.every((u) => d.ids.includes(u) && d.casas[u] === mapa[u]))) return nao('o jogo guardou um time diferente do pedido', 'conferir');
      return JSON.stringify(d.ok ? { ok: true } : d);
    };
    window.__pimGinasio = Object.freeze({ info, painel, aplicar });
    return { ler, welcome: () => { est.info = null; est.infoEm = 0; est.paineis.clear(); fim({ ok: false, motivo: 'a conta reconectou', codigo: 'fora' }); } };
  })();

  // PvP > a simulação: a ficha de combate de cada pokémon do seu time (os stats no nível de arena pelo statsNoGinasio do jogo, os golpes,
  // o Z-Move da TM, o IV de Speed e a passiva) e a das espécies do adversário (stats-base, golpes, alcance, lendário e passiva), pelas
  // contas públicas do jogo (shared/ginasios.mjs, pvp-tabuleiro.mjs, pvp-passivas.mjs e mistico.mjs). Só leitura.
  window.__pimPvpLuta = async (uids, especiesIds, ficticios, advUids) => {
    try {
      const P = window.__pokeidleHunt;
      if (!eu.campos) return JSON.stringify({ ok: false, motivo: 'A conta ainda está carregando.' });
      if (!P || typeof P.carregarJogo !== 'function') return JSON.stringify({ ok: false, motivo: 'A /hunt não carregou nesta conta (ela traz o catálogo de espécies).' });
      const { mi, jogo, esp, tiposDe, golpesDe, pasDe, bstDe, alcDe, fichaDe } = await contasDeLuta(P);
      const fora = new Map(ficticiosLimpos(ficticios).map((f) => [f.uid, f]));
      // a ficha de um pokémon da conta (uid positivo) ou de um de fora (uid negativo, montado à mão)
      const ficha = (u) => {
        const k = u < 0 ? (fora.has(u) ? pkFicticio(fora.get(u), esp(fora.get(u).id)) : null) : eu.pokemons.get(u) || eu.pokemons.get(String(u));
        if (!k) return { uid: u, erro: u < 0 ? 'Foi apagado dos pokémon de fora.' : 'Não está mais na conta.' };
        return fichaDe(u, k);
      };
      const meus = lista(uids, 60).map(numero).map(ficha);
      // do adversário só os de fora: os outros são só espécie e nível, e o app estima
      const deles = lista(advUids, 5).map(numero).filter((u) => u < 0).map(ficha);
      const especies = [];
      for (const id of lista(especiesIds, 260).map(numero)) {
        const e = esp(id);
        if (!e) continue;
        let lend = false;
        try { lend = !!(mi && mi.ehLendarioOuMitico(e.pokeId)); } catch (_) { /* conta como comum */ }
        especies.push({ id, nome: texto(e.name), tipos: tiposDe(e), bases: [e.baseHp, e.baseAtk, e.baseDef, e.baseSpAtk, e.baseSpDef, e.baseSpeed].map(numero), golpes: golpesDe(e), alc: alcDe(e), lendario: lend, passiva: pasDe(e), bst: bstDe(e) });
      }
      return JSON.stringify({ ok: true, meus, deles, especies, nick: texto(eu.campos.nick || eu.campos.name || eu.campos.nome) });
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
    const MARGEM = 0.1;              // só troca se a melhor hunt render 10% a mais que a atual (a hunt do Prey entra sem margem: ver decidir)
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
      // a conta do próprio painel /hunt (tipo do dia, bicicleta, ritmo medido, Prey): o ranking daqui é o que a pessoa vê lá
      if (doPainel()) return pih.calculo.contexto(jogo, pk);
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
    const doPainel = () => !!(pih.calculo && typeof pih.calculo.contexto === 'function' && typeof pih.calculo.opcoes === 'function' && pih.calculo.pronto());
    const opcoesDaConta = () => ({ ...(doPainel() ? pih.calculo.opcoes() : {}), ordem: config.caca.ordem === 'ouro' ? 'ouro' : 'xp', comPocao: true, soLiberadas: true });
    // o Prey e o tipo do dia mudam o ranking: quando viram, a conta é refeita na hora
    const assinaturaDoDia = () => JSON.stringify([pihEu && pihEu.automation && pihEu.automation.prey, pihEu && pihEu.diaSazonal && pihEu.diaSazonal.tipo]);
    const valor = (l) => (config.caca.ordem === 'ouro' ? numero(l.ouroH) : numero(l.xpPokemonH));
    const riscoPct = (l) => (l.umHit || numero(l.mortesH) >= 0.5 ? 100 : Math.round(numero(l.hitPct) * 100));
    const segura = (l) => !l.inviavel && riscoPct(l) < (config.caca.evitarAlerta ? 50 : 100);
    const linhaCurta = (l) => (l ? { slug: l.slug, nome: texto(l.nome), regiao: texto(l.regiao), nivel: numero(l.nivel), valor: valor(l), risco: riscoPct(l), inviavel: !!l.inviavel, prey: !!l.prey } : null);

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
    const conta = { em: 0, pkId: null, dia: '', calculando: false, motivo: 'desligada', atual: null, melhor: null, regioes: [], erro: '' };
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
      const dia = assinaturaDoDia();
      try {
        const jogo = await p.carregarJogo();
        const r = p.engine.analisar(pk, contexto(jogo, pk), opcoesDaConta());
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
        conta.dia = dia;
        conta.erro = '';
        conta.em = Date.now();
        if (rota.precisaMontar()) rota.montar(seguras);
        // a melhor hunt com Prey do mesmo grupo de onde saiu a melhor (a região escolhida ou, se a dela não é segura, todas)
        const naRegiao = !!regiao && !!melhor && texto(melhor.regiao).toLowerCase() === regiao;
        const doPrey = seguras.find((l) => l.prey && (!naRegiao || texto(l.regiao).toLowerCase() === regiao)) || null;
        decidir(atual, melhor, doPrey, !!regiao && !!melhor && texto(melhor.regiao).toLowerCase() !== regiao);
        // indo trocar: a barra espera a hunt nova (a conta refaz a conta lá); senão, segue o risco de onde está
        if (config.pocao.ligada && atual && !alvo) pocao.ajustar(atual);
        tentarTroca();
      } catch (e) {
        conta.erro = `não consegui fazer a conta do /hunt (${texto(e && e.message) || 'erro'})`;
      } finally {
        conta.calculando = false;
      }
    }
    function decidir(atual, melhor, doPrey, foraDaRegiao) {
      alvo = null;
      if (seguirRota()) return;
      if (!config.caca.ligada) { conta.motivo = 'desligada'; return; }
      if (!melhor) { conta.motivo = 'nenhuma hunt segura para este pokémon: fica onde está'; anotarSeMudou('caca', conta.motivo); return; }
      if (atual && atual.slug === melhor.slug) { conta.motivo = `já está na melhor (${texto(melhor.nome)})`; return; }
      let escolhida = melhor;
      if (atual && segura(atual) && valor(melhor) < valor(atual) * (1 + MARGEM)) {
        // hunt com o Prey do dia: basta render mais que a atual. Para sair dela vale a margem, então a conta não fica indo e voltando
        escolhida = doPrey && !atual.prey && valor(doPrey) > valor(atual) ? doPrey : null;
      }
      if (!escolhida) {
        conta.motivo = `${texto(melhor.nome)} rende menos de ${Math.round(MARGEM * 100)}% a mais: fica em ${texto(atual.nome)}`;
        return;
      }
      alvo = { slug: escolhida.slug, nome: `${texto(escolhida.nome)}${escolhida.prey ? ' (Prey)' : ''}`, valor: valor(escolhida), foraDaRegiao };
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
        if (!pedido && (rota.precisaMontar() || mudouPk || (!conta.erro && assinaturaDoDia() !== conta.dia) || Date.now() - conta.em >= config.caca.minutos * 60000)) calcular();
      }
      if (!seguirRota() && alvo && alvo.rota) alvo = null;   // rota acabou: a caça por XP/Ouro volta no próximo cálculo
      tentarTroca();
    };
    const inteiroEntre = (x, min, max, padrao) => { const n = Math.trunc(Number(x)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : padrao; };
    // o intervalo entre dois combates pode durar menos que o tique de 2 s: com uma troca esperando, olha mais vezes
    const tiqueCurto = () => { if (config && eu.campos && alvo && !pedido && conectada()) tentarTroca(); };
    let relogioCurto = null;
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
        clearInterval(relogioCurto);
        relogioCurto = precisaDaConta() ? setInterval(tiqueCurto, 200) : null;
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

  // ---- Casa automática (Automação > Casa) ----
  // Os postos de XP Share das casas em uso (o mesmo pedido do botão Casa do jogo, `xpshare.escolher`), só nas casas que o jogador
  // escolheu e desligada de fábrica. Quem terminou sai e entra o próximo da fila: o que falta menos XP, do Depot ou da Coleção (o jogo só
  // aceita no posto quem é da equipe ou da Coleção, então o do Depot vai antes para a Coleção). A equipe nunca entra na fila.
  // Uma ação por vez, conferida no estado que o jogo manda; o que não deu certo fica de fora por 30 min.
  const casa = (() => {
    const ENTRE = 3000, SEM_RESPOSTA = 10000, PAUSA = 600000, FORA = 1800000, FILA_VAZIA = 60000;
    const XP_SHARE_HELD = 70050;     // quem segura Exp. Share não entra na casa
    const CHAVE = 'pim-casa-v1';
    let config = null, relogio = null, J = null, erroJ = '', ocupado = false;
    let pedras = {}, pedrasShiny = [], shinyLooks = {}, dexExibicao = null;
    let pend = null, proxima = 0, pausaAte = 0, falhas = 0, filaVaziaAte = 0, vendaParada = '', sincronizou = false;
    const foraAte = new Map();       // pokémon -> até quando a fila o pula
    const semEvoluir = new Set();    // evolução recusada pelo jogo: não insiste até religar
    const notas = new Map();
    const situacao = new Map();      // "casa:posto" -> o que está acontecendo nele
    // quem o app tirou do Depot (só esses podem ser vendidos) e quem já saiu da casa e espera a venda; sobrevive a recarregar a página
    let meus = new Set(), vender = [];
    try {
      const x = JSON.parse(localStorage.getItem(CHAVE) || '{}');
      meus = new Set(lista(x.meus, 500).map(numero).filter(Boolean)); vender = lista(x.vender, 200).map(numero).filter(Boolean);
    } catch (_) { /* começa vazio */ }
    const gravar = () => { try { localStorage.setItem(CHAVE, JSON.stringify({ meus: [...meus].slice(-500), vender })); } catch (_) { /* fica só na memória */ } };
    const conectada = () => !!(eu.campos && socketJogo && socketJogo.readyState === 1);
    const anotar = (txt, alerta) => emitir({ tipo: 'casa', texto: `${new Date().toLocaleTimeString('pt-BR')} ${txt}`, alerta: alerta === true });
    const casas = () => lista(eu.campos && eu.campos.casa && eu.campos.casa.lista, 300).filter((c) => c && !c.anunciada && c.emUso !== false);
    const naColecao = () => new Set(lista(eu.campos && eu.campos.automation && eu.campos.automation.pokemonTravado, PK_MAX).map(numero));
    const nomeDe = (k) => `${k.shiny ? '★ ' : ''}${texto(k.nome) || 'pokémon'} Nv ${numero(k.level)}`;
    const xpDoNivel = (n) => 50 / 3 * (n ** 3 - 6 * n ** 2 + 17 * n - 12);
    const get = (id) => J.especies.get(id);

    const carregar = () => {
      if (J || ocupado) return;
      ocupado = true;
      Promise.all([carregarNotaJogo(), import(`${location.origin}/shared/megas.mjs`), import(`${location.origin}/shared/formas.mjs`)])
        // o número com que o cliente procura a forma shiny (dexDoPokeId do app.js)
        .then(([j, mg, fo]) => { J = j; dexExibicao = (id) => (id <= 1025 || mg.isMegaPokeId(id) || fo.isFormaPokeId(id) ? id : id % 1000); erroJ = ''; })
        .catch((e) => { erroJ = `não consegui ler as espécies do jogo (${texto(e && e.message) || 'erro'}); tento de novo`; proxima = Date.now() + 30000; })
        .finally(() => { ocupado = false; });
    };

    /**
     * O caminho até a última evolução, sem Mega: `alvo` é o nível em que ela fica pronta. Onde a espécie tem mais de um caminho, a escolha
     * é do jogador: o app só sobe até o primeiro nível em que dá para evoluir (`ramo`). null = já é a última.
     */
    const caminho = (k) => {
      const ultima = (id) => J.outl.isOutlandPokeId(id);
      let esp = get(k.speciesId), alvo = 0, proximo = null, ramo = false;
      for (let i = 0; esp && i < 8 && !ultima(esp.pokeId); i++) {
        const d = J.ramif.destinosDeEvolucao(esp, get).filter((x) => x.temArte && x.nivel > 0);
        if (!d.length) break;
        if (d.length > 1) { alvo = Math.max(alvo, Math.min(...d.map((x) => x.nivel))); ramo = true; break; }
        alvo = Math.max(alvo, d[0].nivel);
        if (!proximo) proximo = { ...d[0], de: esp };
        esp = d[0].especie;
      }
      return alvo ? { alvo, proximo, ramo } : null;
    };
    const alvoDe = (k) => (config.modo === 'fixo' ? config.nivel : (caminho(k) || { alvo: 0 }).alvo);
    /** A nota na última evolução (ou a de agora, para quem não evolui mais). null = não deu para calcular. */
    const notaFinal = (k) => {
      const chave = `${k.id}:${k.speciesId}`;
      if (!notas.has(chave)) {
        let n = null;
        try { const r = notasDe(J, k); n = r.final ? r.final.nota : r.nota; } catch (_) { /* fica sem nota */ }
        if (n == null) return null;
        notas.set(chave, n);
      }
      return notas.get(chave);
    };
    const minimo = () => numero(J.nota.MERCADO_POKEMON_MIN && J.nota.MERCADO_POKEMON_MIN.nota) || 3.5;
    const notaServe = (k) => { if (!config.soNota) return true; const n = notaFinal(k); return n != null && n >= minimo(); };

    // a próxima evolução que já dá para fazer: caminho único, nível, pedra na mochila e, se for shiny, a forma shiny existe
    const evolucao = (k) => {
      if (config.modo !== 'evolucao' || semEvoluir.has(k.id)) return null;
      const c = caminho(k), p = c && c.proximo;
      if (!p || numero(k.level) < p.nivel) return null;
      if (k.shiny && shinyLooks[dexExibicao(p.pokeId)] == null) return { motivo: 'a evolução não tem forma shiny: evolua à mão se quiser' };
      const tipo = J.ramif.tipoDaPedraDeEvolucao(p.de, p.especie);
      const pedra = k.shiny ? pedrasShiny.find((x) => x && x.tipo === tipo) : (pedras[tipo] || pedras.NORMAL);
      const id = numero(pedra && pedra.itemId);
      const nomePedra = texto(pedra && pedra.nome) || (k.shiny ? 'Shiny Stone' : 'a pedra');
      if (!id || numero(eu.campos.items && eu.campos.items[id]) < 1) return { motivo: `sem ${nomePedra}: só sobe` };
      return { alvoId: p.pokeId, nome: texto(p.especie.name), pedra: nomePedra };
    };

    const noPosto = () => new Set(lista(eu.campos.casa && eu.campos.casa.lista, 300).flatMap((c) => lista(c && c.postos, 10)).filter((x) => x != null).map(numero));
    /** Quem pode entrar, do que falta menos XP para o que falta mais. A nota (a conta cara) só é feita até achar o primeiro que serve. */
    const proximoDaFila = () => {
      const ocupados = noPosto(), agora = Date.now();
      const cand = [];
      for (const k of eu.pokemons.values()) {
        if (!k || k.slot != null || k.id === eu.campos.activeId || ocupados.has(k.id) || vender.includes(k.id)) continue;
        if (numero(k.heldItemId) === XP_SHARE_HELD || (foraAte.get(k.id) || 0) > agora) continue;
        const alvo = alvoDe(k), nv = numero(k.level);
        if (nv < 1 || nv >= alvo) continue;
        cand.push([xpDoNivel(alvo) - Math.max(xpDoNivel(nv), numero(k.xp)), k]);
      }
      cand.sort((a, b) => a[0] - b[0] || a[1].id - b[1].id);
      for (const [, k] of cand) if (notaServe(k)) return k;
      return null;
    };

    // ---- uma ação por vez, conferida no estado ----
    const fazer = (msg, a) => {
      try { socketJogo.send(JSON.stringify(msg)); } catch (_) { return; }
      pend = { ...a, em: Date.now(), motivo: '' };
      proxima = Date.now() + ENTRE;
    };
    const conferir = () => {
      const p = pend;
      if (p.ok()) { pend = null; falhas = 0; if (p.feito) p.feito(); return; }
      if (Date.now() - p.em < SEM_RESPOSTA) return;
      pend = null;
      anotar(`${p.nome}: não deu certo (${p.motivo || 'o jogo não respondeu'})`);
      if (p.falhou) p.falhou();
      if (++falhas >= 3) { falhas = 0; pausaAte = Date.now() + PAUSA; anotar('3 tentativas seguidas sem dar certo: pausa de 10 min', true); }
    };
    const pular = (id) => foraAte.set(id, Date.now() + FORA);

    // ---- venda ao terminar ----
    // Só quem o app tirou do Depot e levou até o fim, com nota final conhecida e abaixo do mínimo. Nunca: raro (a lista do próprio jogo),
    // inicial, com item, golpe de TM, refino, na vitrine, no time de PvP, na equipe ou num posto. Conferido de novo na hora de vender.
    const podeVender = (k) => {
      if (!config.vender || vendaParada || !meus.has(k.id)) return false;
      if (k.slot != null || k.id === eu.campos.activeId || noPosto().has(k.id)) return false;
      if (k.starter || k.heldItemId != null && numero(k.heldItemId) !== 0 || k.tmElemental || k.tmAoe || numero(k.refinoTotal) > 0 || (k.refino && Object.values(k.refino).some((v) => numero(v) > 0))) return false;
      if (lista(eu.campos.vitrine, 600).map(numero).includes(k.id) || lista(pvpJogo.time, 20).map(numero).includes(k.id)) return false;
      const alvo = alvoDe(k);
      if (alvo && numero(k.level) < alvo) return false;
      if (config.modo === 'evolucao') { const c = caminho(k); if (c && c.ramo) return false; }   // a evolução ainda é escolha do jogador
      try { const r = notasDe(J, k), n = r.final ? r.final.nota : r.nota; return !r.sempre && n != null && n < minimo() && !(r.nota >= minimo()); } catch (_) { return false; }
    };
    const tentarVender = () => {
      while (vender.length) {
        const k = eu.pokemons.get(vender[0]);
        if (!k || !podeVender(k)) { vender.shift(); gravar(); continue; }
        const id = k.id, nome = nomeDe(k);
        const desistir = () => { vender = vender.filter((x) => x !== id); meus.delete(id); gravar(); };
        if (naColecao().has(id)) {
          fazer({ t: 'colecao.mover', pokemonId: id, para: 'depot' }, { tipo: 'depot', nome, ok: () => !naColecao().has(id), falhou: desistir });
        } else {
          const n = notaFinal(k);
          fazer({ t: 'shop.sellPokemon', pokemonId: id }, { tipo: 'vender', nome, ok: () => !eu.pokemons.has(id), falhou: desistir,
            feito: () => { anotar(`vendeu ${nome} no NPC (nota final ${n == null ? '?' : n.toLocaleString('pt-BR', { maximumFractionDigits: 2 })})`); desistir(); } });
        }
        return true;
      }
      return false;
    };

    const rotulo = (c) => { const r = { comum: 'Comum', incomum: 'Incomum', rara: 'Rara', mitica: 'Mítica', lendaria: 'Lendária' }[c.rar] || 'Casa'; return `${r} #${String(numero(c.id)).padStart(6, '0')}`; };
    /** Cuida de um posto. true = mandou alguma coisa ao jogo. */
    const cuidar = (c, slot) => {
      const chave = `${c.id}:${slot}`, id = c.postos[slot], k = id == null ? null : eu.pokemons.get(id);
      if (id != null && !k) { situacao.set(chave, 'esperando os dados do pokémon'); return false; }
      if (k) {
        const alvo = alvoDe(k), serve = notaServe(k), ev = serve ? evolucao(k) : null;
        if (ev && ev.alvoId) {
          const de = k.speciesId, nome = nomeDe(k);
          fazer({ t: 'pokemon.evoluir', pokemonId: k.id, alvoId: ev.alvoId }, { tipo: 'evoluir', nome: `${nome}: evoluir para ${ev.nome}`,
            ok: () => { const x = eu.pokemons.get(id); return !!x && x.speciesId !== de; },
            feito: () => anotar(`${nome} evoluiu para ${ev.nome} (gastou 1 ${ev.pedra})`), falhou: () => semEvoluir.add(id) });
          situacao.set(chave, `evoluindo para ${ev.nome}`);
          return true;
        }
        if (serve && numero(k.level) < alvo) {
          situacao.set(chave, k.id === eu.campos.activeId ? 'é o pokémon de batalha: não recebe XP da casa' : ev ? ev.motivo : `até o Nv ${alvo}`);
          return false;
        }
        situacao.set(chave, !serve ? 'nota final abaixo do mínimo: sai quando houver outro' : 'terminou: sai quando houver outro');
      } else situacao.set(chave, 'posto livre');
      const novo = Date.now() < filaVaziaAte ? null : proximoDaFila();
      if (!novo) { if (Date.now() >= filaVaziaAte) filaVaziaAte = Date.now() + FILA_VAZIA; return false; }
      const nid = novo.id, nome = nomeDe(novo);
      if (!naColecao().has(nid)) {
        fazer({ t: 'colecao.mover', pokemonId: nid, para: 'colecao' }, { tipo: 'colecao', nome: `${nome}: levar do Depot para a Coleção`,
          ok: () => naColecao().has(nid), feito: () => { meus.add(nid); gravar(); }, falhou: () => pular(nid) });
        return true;
      }
      const alvoNovo = alvoDe(novo);
      fazer({ t: 'xpshare.escolher', casaId: c.id, slot, pokemonId: nid }, { tipo: 'posto', nome: `${nome}: entrar na ${rotulo(c)}`,
        ok: () => { const x = casas().find((y) => y.id === c.id); return !!x && lista(x.postos, 10)[slot] === nid; },
        feito: () => {
          anotar(`${rotulo(c)}: ${k ? `saiu ${nomeDe(k)}, ` : ''}entrou ${nome} (até o Nv ${alvoNovo})`);
          if (k && podeVender(k)) { vender.push(k.id); gravar(); }
        },
        falhou: () => pular(nid) });
      situacao.set(chave, `entrando ${nome}`);
      return true;
    };
    const tique = () => {
      if (!config || !config.ligada || !conectada()) return;
      if (!J) { if (Date.now() >= proxima) carregar(); return; }
      if (pend) { conferir(); if (pend) return; }
      const agora = Date.now();
      if (agora < proxima || agora < pausaAte) return;
      if (!eu.campos.casa || !Array.isArray(eu.campos.casa.lista)) {
        if (!sincronizou) { sincronizou = true; try { socketJogo.send(JSON.stringify({ t: 'casa.sincronizar' })); } catch (_) { /* tenta quando reconectar */ } }
        return;
      }
      if (config.vender && tentarVender()) return;
      for (const c of casas()) {
        if (!config.casas.includes(c.id)) continue;
        const n = lista(c.postos, 10).length;
        for (let s = 0; s < n; s++) if (cuidar(c, s)) return;
      }
    };
    const motivoGeral = () => {
      if (!config || !config.ligada) return 'desligada';
      if (!conectada()) return 'esperando a conexão';
      if (!J) return erroJ || 'lendo as espécies do jogo';
      if (pausaAte > Date.now()) return 'pausada por 10 min depois de 3 tentativas sem dar certo';
      if (!casas().some((c) => config.casas.includes(c.id))) return 'nenhuma das casas escolhidas está em uso';
      if (pend) return `${pend.nome}…`;
      if (filaVaziaAte > Date.now()) return 'ninguém na fila agora: nenhum pokémon do Depot ou da Coleção se encaixa nas regras';
      return 'cuidando das casas escolhidas';
    };
    window.__pimCasa = Object.freeze({
      configurar: (c) => {
        if (!c || typeof c !== 'object') return false;
        const antes = !!(config && config.ligada);
        const nv = Math.trunc(Number(c.nivel));
        config = { ligada: c.ligada === true, casas: lista(c.casas, 50).map(numero).filter(Boolean), modo: c.modo === 'fixo' ? 'fixo' : 'evolucao',
          nivel: Number.isFinite(nv) ? Math.min(1000000, Math.max(2, nv)) : 100, soNota: c.soNota !== false, vender: c.vender === true };
        if (!config.casas.length) config.ligada = false;
        if (antes !== config.ligada) anotar(`casa automática ${config.ligada ? 'ligada' : 'desligada'}`);
        if (!config.vender) { vender = []; gravar(); }
        falhas = 0; pausaAte = 0; filaVaziaAte = 0; vendaParada = '';
        semEvoluir.clear(); foraAte.clear(); situacao.clear();
        clearInterval(relogio);
        relogio = config.ligada ? setInterval(tique, 1000) : null;
        if (!config.ligada) pend = null;
        return true;
      },
      resumo: () => {
        if (!eu.campos) return JSON.stringify({ conectada: false, casas: null });
        const temLista = !!(eu.campos.casa && Array.isArray(eu.campos.casa.lista));
        return JSON.stringify({
          conectada: conectada(), motivo: motivoGeral(), vendaParada, treinador: numero(eu.campos.level),
          casas: temLista ? casas().map((c) => ({ id: numero(c.id), rar: texto(c.rar), postos: lista(c.postos, 10).map((id, s) => {
            const k = id == null ? null : eu.pokemons.get(id);
            return { pk: k ? { especie: numero(k.speciesId), nome: texto(k.nome), nivel: numero(k.level), shiny: !!k.shiny } : null,
              alvo: k && J && config ? alvoDe(k) : 0, situacao: config && config.ligada && config.casas.includes(c.id) ? situacao.get(`${c.id}:${s}`) || '' : '' };
          }) })) : null,
        });
      },
    });
    return {
      socketNovo: () => { pend = null; sincronizou = false; },
      welcome: (p) => {
        pedras = p.pedrasEvolucao && typeof p.pedrasEvolucao === 'object' ? p.pedrasEvolucao : {};
        pedrasShiny = lista(p.shinyStone && p.shinyStone.pedras, 40);
        shinyLooks = p.shinyLooks && typeof p.shinyLooks === 'object' ? p.shinyLooks : {};
      },
      // o motivo da recusa só explica a falha: quem decide se deu certo é o estado
      recusou: (msg) => {
        if (!pend || Date.now() - pend.em > 5000) return;
        try { const p = JSON.parse(msg); pend.motivo = texto(p.msg || p.chave); } catch (_) { /* mensagem incompleta */ }
      },
      // a conta pede o código 2FA para descartar: o app não vende mais nada; quem digita código é o jogador, no jogo
      pediuCodigo: () => {
        if (!pend || pend.tipo !== 'vender') return;
        vendaParada = 'o jogo pediu o código 2FA: a venda parou, venda à mão'; vender = []; pend = null; gravar();
        anotar(`venda: ${vendaParada}`, true);
      },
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
  // ---- Preço justo no Mercado do jogo ----
  // Escreve, na tela do próprio Mercado, o veredito de cada pokémon à venda e, em Anunciar/Editar, a faixa de preço pelas vendas. As contas
  // são do app (mercado-selos.js): daqui saem os anúncios à vista e a ficha escolhida, e voltam os textos. Clicar numa sugestão só preenche o
  // campo de preço do jogo; publicar continua sendo com você.
  const anunciosVistos = new Map();   // número do anúncio -> oferta (os seus também), para achar a ficha pelo card
  const guardarAnuncio = (o) => {
    if (!o || !o.poke || !o.especie) return;
    anunciosVistos.delete(o.id);
    anunciosVistos.set(o.id, o);
    if (anunciosVistos.size > 600) anunciosVistos.delete(anunciosVistos.keys().next().value);
  };
  (function selosDoMercado() {
    const VALE_MS = 5 * 60000, VALE_SEM_MS = 30000, REPETE_MS = 20000;
    const vereditos = new Map();   // "id|preço|moeda" -> { tipo, rotulo, pct, dica, em }
    const pedidos = new Map();     // idem -> quando pediu
    let ligado = true;
    let modal = null;
    const chaveDe = (o) => `${o.id}|${o.preco}|${o.moeda}`;
    const criar = (tag, classe, txt) => { const e = document.createElement(tag); if (classe) e.className = classe; if (txt !== undefined) e.textContent = txt; return e; };
    const fmtN = (n) => Number(n).toLocaleString('pt-BR');
    const NOME_MOEDA = { orb: 'Gemas', gold: 'Coins' };
    const CSS = `
      .pim-selo { display: flex; flex-wrap: wrap; gap: 0 5px; margin: 3px 0 1px; padding: 2px 5px; border-radius: 4px; font: 700 11px/1.35 Tahoma, Verdana, "Segoe UI", sans-serif;
        color: #f3e6ea; background: #0000004d; box-shadow: inset 0 0 0 1px #ffffff2e; cursor: help; }
      .pim-selo small { font-size: 11px; font-weight: 400; }
      .pim-selo[data-tipo="excepcional"], .pim-selo[data-tipo="otimo"] { color: #06240f; background: #7be29a; box-shadow: none; }
      .pim-selo[data-tipo="bom"] { color: #9df0b5; box-shadow: inset 0 0 0 1px #7be29a; }
      .pim-selo[data-tipo="caro"] { color: #ffc4b8; box-shadow: inset 0 0 0 1px #ff8a73; }
      .pim-selo[data-tipo="sem"] { font-weight: 400; color: #d3bcc4; background: none; box-shadow: none; padding: 0; }
      .pim-preco { display: flex; flex-direction: column; gap: 6px; padding: 8px 10px; border-radius: 6px; background: #00000040; box-shadow: inset 0 0 0 1px #ffffff2e;
        font: 400 12px/1.4 Tahoma, Verdana, "Segoe UI", sans-serif; color: #f3e6ea; text-align: left; }
      .pim-preco-ops { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
      .pim-preco-ops button { display: flex; flex-direction: column; gap: 1px; padding: 6px 4px; border: 0; border-radius: 5px; cursor: pointer; font: inherit; color: inherit; background: #ffffff1a; box-shadow: inset 0 0 0 1px #ffffff2e; }
      .pim-preco-ops button:hover { background: #ffffff2e; }
      .pim-preco-ops button:focus-visible { outline: 2px solid #fff; outline-offset: 1px; }
      .pim-preco-ops button:disabled { cursor: default; opacity: .6; }
      .pim-preco-ops b { font-size: 14px; overflow-wrap: anywhere; }
      .pim-preco p { margin: 0; }
      .pim-preco-ops small { font-size: 11px; opacity: .85; overflow-wrap: anywhere; }
      .pim-pesaram summary { cursor: pointer; }
      .pim-pesaram summary:focus-visible { outline: 2px solid #fff; outline-offset: 1px; }
      .pim-pesaram ul { margin: 6px 0 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 4px; }
      .pim-pesaram li { display: grid; grid-template-columns: minmax(56px, auto) 1fr; gap: 8px; }
      .pim-pesaram li b { text-align: right; }
      .pim-preco .pim-alerta { color: #ffd59a; }
      .pim-preco-ficha { margin: 10px 0; }
      .pim-preco-topo { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px; }
      .pim-preco-moedas { display: flex; gap: 4px; }
      .pim-preco-moedas button { padding: 3px 9px; border: 0; border-radius: 5px; cursor: pointer; font: inherit; color: inherit; background: #ffffff1a; box-shadow: inset 0 0 0 1px #ffffff2e; }
      .pim-preco-moedas button:hover { background: #ffffff2e; }
      .pim-preco-moedas button[aria-pressed="true"] { font-weight: 700; color: #2b1014; background: #f3e6ea; }
      .pim-preco-moedas button:focus-visible { outline: 2px solid #fff; outline-offset: 1px; }
      .pim-preco-ops > div { display: flex; flex-direction: column; gap: 1px; padding: 6px 4px; border-radius: 5px; text-align: center; background: #ffffff1a; box-shadow: inset 0 0 0 1px #ffffff2e; }`;

    // ---- selo nos cards ----
    const idDoCard = (card) => { const e = card.querySelector('.cm-fav[data-fav], .cm-fav-n[data-fav-n]'); return e ? numero(e.dataset.fav || e.dataset.favN) : 0; };
    const pintarCards = () => {
      const faltam = [], agora = Date.now();
      for (const card of modal.querySelectorAll('#cm-lista .cm-card.poke:not(.cm-card-especie):not(.cm-fechado)')) {
        const o = anunciosVistos.get(idDoCard(card));
        const rodape = card.querySelector('.cm-rodape');
        if (!o || !rodape) continue;
        const chave = chaveDe(o), v = vereditos.get(chave);
        let selo = rodape.querySelector('.pim-selo');
        if (v && (!selo || selo.dataset.chave !== `${chave}|${v.em}`)) {
          if (!selo) { selo = criar('div', 'pim-selo'); const preco = rodape.querySelector('.cm-preco'); if (preco) preco.after(selo); else rodape.prepend(selo); }
          selo.dataset.chave = `${chave}|${v.em}`; selo.dataset.tipo = v.tipo; selo.title = `${v.dica} · Pokemulti`;
          const pct = v.pct && v.tipo !== 'sem' ? (v.pct < -100 ? `${fmtN(Math.round((1 - v.pct / 100) * 10) / 10)}× o preço` : `${Math.abs(v.pct)}% ${v.pct > 0 ? 'abaixo' : 'acima'}`) : '';
          selo.replaceChildren(criar('span', '', v.tipo === 'sem' ? 'Poucas referências' : v.rotulo), ...(pct ? [criar('small', '', pct)] : []));
        }
        if ((!v || agora - v.em > (v.tipo === 'sem' ? VALE_SEM_MS : VALE_MS)) && agora - (pedidos.get(chave) || 0) > REPETE_MS) { pedidos.set(chave, agora); faltam.push(o); }
      }
      if (faltam.length) emitir({ tipo: 'selos-pedir', ofertas: faltam.slice(0, 100).map(({ id, preco, moeda, poke, especie, shiny, potencia, nota, level, quality, ivTotal, zmove, aoe }) => ({ id, preco, moeda, poke, especie, shiny, potencia, nota, level, quality, ivTotal, zmove, aoe })) });
    };

    // ---- faixa de preço ao anunciar ou editar ----
    let escolhido = 0;     // o pokémon clicado na grade "Qual pokémon?"
    let editando = 0;      // o anúncio do card em que você clicou
    let painel = null;     // { folha, el, ficha, moeda, chave, dados }
    let seqPainel = 0;
    const anotarClique = (ev) => {
      if (ev.type === 'keydown' && ev.key !== 'Enter' && ev.key !== ' ') return;
      const alvo = ev.target && ev.target.closest ? ev.target : null;
      if (!alvo || alvo.closest('.mk-ficha-btn')) return;
      const card = alvo.closest('.mk-card[data-chave^="cm-sel"]');
      if (card) { escolhido = numero(card.dataset.chave.slice(6)); return; }
      if (alvo.closest('#cmpkq-anunciar')) { escolhido = 0; return; }   // "Quem entra no Mercado": o card não diz qual é; acha pelo nome e nível
      const meu = alvo.closest('#cm-lista .cm-card.poke');
      if (meu) editando = idDoCard(meu);
    };
    document.addEventListener('click', anotarClique, true);
    document.addEventListener('keydown', anotarClique, true);
    // o pokémon da janela aberta. Só vale se o nível escrito nela for o mesmo: na dúvida, não mostra preço nenhum
    const fichaDaJanela = async (folha) => {
      const nivel = numero(((folha.querySelector('.dlg-ator-sub') || {}).textContent || '').replace(/\D/g, ''));
      const nome = ((folha.querySelector('.dlg-ator-nome') || {}).textContent || '').trim();
      if (folha.querySelector('#cm-salvar')) {
        const o = anunciosVistos.get(editando);
        return o && o.level === nivel ? { especie: o.especie, nome: o.poke, shiny: o.shiny, potencia: o.potencia, nota: o.nota || null, level: o.level, quality: o.quality, ivTotal: o.ivTotal, zmove: !!o.zmove, aoe: !!o.aoe } : null;
      }
      let k = eu.pokemons.get(escolhido);
      if (!k) {
        const iguais = [...eu.pokemons.values()].filter((x) => numero(x.level) === nivel && nome && (texto(x.apelido) === nome || texto(x.nome) === nome));
        if (iguais.length === 1) k = iguais[0];
      }
      if (!k || numero(k.level) !== nivel) return null;
      const f = pokeLite(k);
      if (f.nota == null) { try { const J = await carregarNotaJogo(); const n = Number(J.nota.notaMercadoDoPokemon(k, J.especies)); f.nota = n > 0 ? n : null; } catch (_) { /* sem a nota: compara pelo resto */ } }
      return { especie: f.speciesId, nome: f.nome, shiny: f.shiny, potencia: f.potencia, nota: f.nota, level: f.level, quality: f.quality, ivTotal: f.ivTotal, zmove: f.zmove, aoe: f.aoe };
    };
    const rodapeDoPreco = (d, m) => [
      criar('p', '', `Em ${m}. Confiança ${d.confianca}. ${fmtN(d.usadas)} ${d.usadas === 1 ? 'venda usada' : 'vendas usadas'}: ${fmtN(d.vendas)} da família${d.outras > 0 ? ` e ${fmtN(d.outras)} de outras espécies, que pesam menos` : ''}.${d.buscando ? ' Atualizando…' : ''}`),
      ...(d.adicionais.length ? [criar('p', '', `Preço justo: ${fmtN(d.soPokemon)} do pokémon${d.adicionais.map((a) => ` + ${fmtN(a.total)} do ${a.nome}`).join('')}.`)] : []),
      ...(d.grupos ? [criar('p', 'pim-alerta', `Esta espécie vende em dois preços: ${fmtN(d.grupos.barato.n)} vendas perto de ${fmtN(d.grupos.barato.preco)} e ${fmtN(d.grupos.caro.n)} perto de ${fmtN(d.grupos.caro.preco)}.`)] : []),
    ];
    // as vendas que mais pesaram na conta, fechadas até a pessoa abrir; continuam abertas quando chega um preço novo
    const haQuanto = (em) => { const h = (Date.now() - em) / 3600000; return h < 1 ? 'há menos de 1 h' : h < 24 ? `há ${Math.round(h)} h` : `há ${Math.round(h / 24)} d`; };
    const vendasQuePesaram = (d, dono) => {
      if (!Array.isArray(d.pesaram) || !d.pesaram.length) return [];
      const caixa = criar('details', 'pim-pesaram'), ul = criar('ul');
      caixa.open = !!dono.aberto;
      caixa.addEventListener('toggle', () => { if (caixa.isConnected) dono.aberto = caixa.open; });
      for (const v of d.pesaram) {
        const li = criar('li'), nota = Number.isFinite(v.nota) && v.nota ? `, nota ${v.nota.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}` : '';
        li.append(criar('b', '', fmtN(v.preco)), criar('span', '', `${v.nome} P${v.potencia}, Nv ${fmtN(v.level)}${nota}, ${haQuanto(v.em)}${v.limpo ? ` (${fmtN(v.limpo)} sem os adicionais)` : ''}`));
        ul.append(li);
      }
      caixa.append(criar('summary', '', 'Vendas que mais pesaram'), ul);
      return [caixa];
    };
    const recebeDe = (d, k) => (d.recebe && d.recebe[k] > 0 ? [criar('small', '', `recebe ${fmtN(d.recebe[k])}`)] : []);
    const pintarPainel = () => {
      const { el, dados: d, moeda, folha } = painel;
      if (!d) { el.replaceChildren(criar('p', '', 'Calculando o preço pelas vendas…')); return; }
      const m = NOME_MOEDA[moeda];
      const linhas = [criar('b', '', 'Preço pelas vendas dos últimos 14 dias')];
      if (!d.ok) linhas.push(criar('p', '', d.buscando ? 'Buscando vendas desta espécie…' : `Poucas vendas parecidas em ${m} para sugerir um preço.`));
      else {
        const campo = folha.querySelector('#cm-preco');
        const ops = criar('div', 'pim-preco-ops');
        for (const [k, rotulo] of [['rapido', 'Vender rápido'], ['justo', 'Preço justo'], ['esperar', 'Esperar']]) {
          const b = criar('button'); b.type = 'button'; b.disabled = !campo || campo.disabled; b.title = `Preenche o preço com ${fmtN(d[k])} ${m}`;
          b.append(criar('span', '', rotulo), criar('b', '', fmtN(d[k])), ...recebeDe(d, k));
          b.addEventListener('click', () => { campo.value = String(d[k]); campo.dispatchEvent(new Event('input', { bubbles: true })); });
          ops.append(b);
        }
        linhas.push(ops, ...rodapeDoPreco(d, m), ...vendasQuePesaram(d, painel));
      }
      el.replaceChildren(...linhas);
    };
    const pedirPreco = () => {
      painel.dados = null; painel.chave = ++seqPainel;
      pintarPainel();
      emitir({ tipo: 'selos-ficha', chave: painel.chave, moeda: painel.moeda, ficha: painel.ficha });
    };
    const moedaDaFolha = (folha) => { const b = folha.querySelector('.cm-moedas-anuncio .cm-moeda.on'); return b && b.dataset.moeda === 'orb' ? 'orb' : 'gold'; };
    const olharFolha = () => {
      const form = document.querySelector('.cm-folha .cm-form');
      const folha = form && form.querySelector('#cm-preco') && form.querySelector('.cm-moedas-anuncio') && !form.querySelector('#cm-preco-refs') ? form.closest('.cm-folha') : null;
      if (!folha) { painel = null; return; }
      if (painel && painel.form === form) return;
      const meu = painel = { form, folha, el: criar('div', 'pim-preco'), ficha: null, moeda: moedaDaFolha(folha), chave: 0, dados: null };
      meu.el.setAttribute('role', 'status');
      fichaDaJanela(folha).then((f) => {
        if (painel !== meu || !f || !form.isConnected || !ligado) return;
        meu.ficha = f;
        form.querySelector('.cm-moedas-anuncio').after(meu.el);
        // o jogo troca a moeda no próprio clique: lê depois dele
        form.querySelector('.cm-moedas-anuncio').addEventListener('click', () => setTimeout(() => { const m = moedaDaFolha(folha); if (painel === meu && m !== meu.moeda) { meu.moeda = m; pedirPreco(); } }, 0));
        pedirPreco();
      }).catch(() => {});
    };

    // ---- por quanto vende, na ficha de qualquer pokémon (seu, do Mercado, de um perfil) ----
    let naFicha = null;    // { id, el, ficha, moeda, chave, dados, em }
    // sai do que a ficha mostra: vale igual para o pokémon de outra pessoa. Sem nível é a página da espécie, que não tem preço único
    const lerFichaAberta = async (corpo) => {
      const q = (s) => corpo.querySelector(s), num = (s) => numero(((q(s) || {}).textContent || '').replace(/\D/g, ''));
      const level = num('.fi-nivel-chip');
      if (!level) return null;
      const placas = [...corpo.querySelectorAll('.fi-placa > b')].map((b) => b.textContent.trim());
      const id = numero((placas.map((t) => /^#\s*(\d{1,15})$/.exec(t)).find(Boolean) || [])[1]);
      const nome = (placas.map((t) => /^#[\d.,\s]*\d\s+(\D.*)$/.exec(t)).find(Boolean) || [])[1] || '';
      const o = [...anunciosVistos.values()].reverse().find((x) => id && x.pokemonId === id && x.level === level);
      const meu = eu.pokemons.get(id) || eu.pokemons.get(String(id));
      let especie = meu ? numero(meu.speciesId) : o ? o.especie : 0, especieNome = meu ? texto(meu.nome) : o ? o.poke : '';
      if (!especie && nome) {
        const J = await carregarNotaJogo(), n = nome.toLowerCase();
        const e = [...J.especies.values()].find((x) => x && texto(x.name).toLowerCase() === n);
        if (e) { especie = numero(e.pokeId); especieNome = texto(e.name); }
      }
      if (!especie || !especieNome) return null;
      // Z-Move e AoE: num pokémon seu, dos dados da conta; nos outros, só o selo próprio deles (alcance e passiva usam a mesma classe .tm-selo)
      const nota = Number((q('.fi-nota-num') || { dataset: {} }).dataset.nota);
      // qualidade e soma dos IVs: dos dados da conta ou do anúncio; na ficha de outra pessoa, do texto ("Qualidade 1,200", "IV somado 112/192")
      const txt = corpo.textContent || '', lite = meu ? pokeLite(meu) : o || {};
      const quality = lite.quality || Number(((/qualidade\s*(\d[.,]\d{1,3})/i.exec(txt) || [])[1] || '0').replace(',', '.'));
      const ivTotal = lite.ivTotal || numero((/iv\s+somado\s*(\d{1,3})\s*\/\s*192/i.exec(txt) || [])[1]);
      return {
        id: `${id}|${especie}|${level}`, moeda: o ? o.moeda : '',
        ficha: { especie, nome: especieNome, shiny: !!q('.fi-selos-linha .cm-selo-shiny'), potencia: num('.pk-selo-pot > b') || 1, nota: nota > 0 ? nota : null, level, quality, ivTotal,
          ...(meu ? { zmove: lite.zmove, aoe: lite.aoe } : { zmove: !!q('.fi-selos-linha .tm-selo-zm, .fi-selos-linha .tm-selo-ico:not(.aoe)'), aoe: !!q('.fi-selos-linha .tm-selo.aoe:not(.fi-ini-selo)') }) },
      };
    };
    const pintarNaFicha = () => {
      const { el, dados: d, moeda, ficha } = naFicha, m = NOME_MOEDA[moeda];
      const topo = criar('div', 'pim-preco-topo');
      topo.append(criar('b', '', 'Por quanto vende: vendas dos últimos 14 dias'));
      if (!ficha.shiny) {   // shiny só se vende em Gemas
        const moedas = criar('div', 'pim-preco-moedas'); moedas.setAttribute('role', 'group'); moedas.setAttribute('aria-label', 'Moeda');
        for (const k of ['orb', 'gold']) {
          const b = criar('button', '', NOME_MOEDA[k]); b.type = 'button'; b.setAttribute('aria-pressed', String(k === moeda));
          b.addEventListener('click', () => { if (naFicha && naFicha.el === el && k !== naFicha.moeda) { naFicha.moeda = k; pedirNaFicha(); const n = el.querySelector('[aria-pressed="true"]'); if (n) n.focus({ preventScroll: true }); } });
          moedas.append(b);
        }
        topo.append(moedas);
      }
      const linhas = [topo];
      if (!d) linhas.push(criar('p', '', 'Calculando o preço pelas vendas…'));
      else if (!d.ok) linhas.push(criar('p', '', d.buscando ? 'Buscando vendas desta espécie…' : `Poucas vendas parecidas em ${m} para dizer um preço.`));
      else {
        const ops = criar('div', 'pim-preco-ops');
        for (const [k, rotulo] of [['rapido', 'Vender rápido'], ['justo', 'Preço justo'], ['esperar', 'Esperar']]) { const c = criar('div'); c.append(criar('span', '', rotulo), criar('b', '', fmtN(d[k])), ...recebeDe(d, k)); ops.append(c); }
        linhas.push(ops, ...rodapeDoPreco(d, m), ...vendasQuePesaram(d, naFicha));
      }
      // mexer na moeda ou chegar um preço novo não pode tirar o foco do botão
      const foco = el.contains(document.activeElement), noResumo = foco && document.activeElement.tagName === 'SUMMARY';
      el.replaceChildren(...linhas);
      if (foco) { const n = (noResumo && el.querySelector('summary')) || el.querySelector('[aria-pressed="true"]'); if (n) n.focus({ preventScroll: true }); }
    };
    const pedirNaFicha = () => {
      naFicha.dados = null; naFicha.chave = ++seqPainel;
      pintarNaFicha();
      emitir({ tipo: 'selos-ficha', chave: naFicha.chave, moeda: naFicha.moeda, ficha: naFicha.ficha });
    };
    let vezFicha = 0;
    const olharFicha = async () => {
      const vez = ++vezFicha, corpo = document.querySelector('#ficha-corpo'), heroi = corpo && corpo.querySelector('.fi-heroi');
      if (!ligado || !heroi || !corpo.querySelector('.fi-nivel-chip')) { naFicha = null; return; }
      if (corpo.querySelector('.pim-preco-ficha')) return;
      try {
        const f = await lerFichaAberta(corpo);
        if (vez !== vezFicha || !ligado || !heroi.isConnected) return;
        if (!f) { naFicha = null; return; }
        // o jogo refaz a ficha aberta quando algo muda nela: o mesmo pokémon volta com o preço que já tinha
        const mesma = naFicha && naFicha.id === f.id && JSON.stringify(naFicha.ficha) === JSON.stringify(f.ficha) && Date.now() - naFicha.em < VALE_MS;
        if (!mesma) naFicha = { id: f.id, el: criar('div', 'pim-preco pim-preco-ficha'), ficha: f.ficha, moeda: f.ficha.shiny ? 'orb' : f.moeda || 'orb', chave: 0, dados: null, em: Date.now() };
        naFicha.el.setAttribute('role', 'status');
        heroi.after(naFicha.el);
        if (!mesma) pedirNaFicha();
      } catch (_) { /* o jogo mudou a ficha: fica sem o preço */ }
    };

    const passar = () => { if (ligado && modal && mercadoDoJogoAberto()) { try { pintarCards(); olharFolha(); } catch (_) { /* o jogo mudou a tela: fica sem o selo */ } } };
    const limparTela = () => { document.querySelectorAll('.pim-selo, .pim-preco').forEach((e) => e.remove()); painel = null; naFicha = null; };
    window.__pimSelos = {
      receber: (l) => { for (const v of lista(l, 100)) { vereditos.set(chaveDe(v), { ...v, em: Date.now() }); pedidos.delete(chaveDe(v)); } while (vereditos.size > 1500) vereditos.delete(vereditos.keys().next().value); passar(); },
      preco: (d) => { if (painel && d && d.chave === painel.chave) { painel.dados = d; pintarPainel(); } if (naFicha && d && d.chave === naFicha.chave) { naFicha.dados = d; pintarNaFicha(); } },
      ligar: (sim) => { ligado = !!sim; pedidos.clear(); if (ligado) { passar(); olharFicha(); } else limparTela(); },
    };
    // a lista do jogo é refeita a cada poucos segundos: o observador repõe o selo antes de a tela ser pintada, sem piscar
    const comecar = () => {
      modal = document.querySelector('#modal');
      if (!modal) return;
      const estilo = criar('style'); estilo.textContent = CSS; document.head.append(estilo);
      new MutationObserver(passar).observe(modal, { childList: true, subtree: true });
      const corpoFicha = document.querySelector('#ficha-corpo');
      if (corpoFicha) new MutationObserver(olharFicha).observe(corpoFicha, { childList: true });   // cada ficha aberta troca o conteúdo inteiro
      setInterval(passar, 5000);   // vereditos vencidos com a lista parada
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', comecar); else comecar();
  })();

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
    // Depósito/Saque de Gemas abertos no jogo: só o preço da Gema em dólar (endereço, saldo e extrato são ignorados)
    if (cab.includes('"t":"orbs"')) {
      try { const pr = JSON.parse(event.data).precos; if (pr && numero(pr.saque) > 0) emitir({ tipo: 'preco-gema', saque: numero(pr.saque) }); } catch (_) { /* ignora */ }
      return;
    }
    if (cab.includes('"t":"pvp"')) { lerPvp(event.data); return; }   // o time salvo (ids e casas), se está na fila e, de cada luta, o resultado e os dois times
    if (cab.includes('"t":"ginasio"')) { ginasio.ler(event.data); return; }   // os ginásios e o pódio que o jogo mostra, o time salvo e, de um desafio seu, as casas do líder
    if (cab.includes('"t":"erro"')) {
      const chave = (event.data.slice(0, 240).match(/"chave":"([A-Za-z.]{3,60})"/) || [])[1];
      if (chave && ALERTAS_JOGO[chave]) { alertaJogo = ALERTAS_JOGO[chave]; emitir({ tipo: 'sessao', estado: alertaJogo }); return; }
      recompra.recusou(event.data);
      casa.recusou(event.data);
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
        casa.welcome(pacote);
        pvpCasas.welcome(); ginasio.welcome();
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
            socketJogo = socket; naFila = false; entrou = false; recompra.socketNovo(); automacao.socketNovo(); casa.socketNovo(); socket.addEventListener('message', ler);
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
