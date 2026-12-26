// Regras da Wiki do PokeIdle usadas por mais de uma tela (Mercado e calculadora), com os números do servidor em 22/12/2026:
// estágio na cadeia de evolução, captura por estágio, pedra que cai, ouro de cada abate, tabela de tipos e a lista de lendários e míticos.
// Só contas locais, sem rede. Precisa de data/species.js e data/evolution.js carregados antes.
(() => {
  'use strict';
  const DE = new Map((window.POKE_EVO || []).map((r) => [r[0], r[1]]));
  const PROX = new Map();
  for (const [id, de] of window.POKE_EVO || []) if (de && DE.has(de)) { if (!PROX.has(de)) PROX.set(de, []); PROX.get(de).push(id); }
  const MEGAS = new Set((window.POKE_EVO || []).flatMap((r) => r[2] || []));
  const NOME = new Map((window.POKE_DATA || []).map((r) => [r[0], r[1]]));

  // pedra de cada tipo (tabela "Evolução e pedras"); DARK e GHOST usam a mesma Darkness Stone
  const PEDRA = {
    normal: 'Sun Stone', fire: 'Fire Stone', water: 'Water Stone', grass: 'Leaf Stone', electric: 'Thunder Stone', ice: 'Ice Stone', fighting: 'Punch Stone',
    poison: 'Venom Stone', ground: 'Earth Stone', flying: 'Feather Stone', psychic: 'Enigma Stone', bug: 'Cocoon Stone', rock: 'Rock Stone',
    ghost: 'Darkness Stone', dragon: 'Ancient Stone', dark: 'Darkness Stone', steel: 'Metal Stone', fairy: 'Heart Stone',
  };
  const pedrasDosTipos = (tipos) => [...new Set((tipos || []).map((t) => PEDRA[String(t).toLowerCase()]).filter(Boolean))];

  // o número no jogo: 2001 a 2058 são as variantes de Outland; de 4000 em diante, as formas regionais e especiais, que são espécies comuns
  const ehOutland = (id) => id >= 2001 && id < 3000;
  // posição na cadeia (1, 2, 3) e tamanho dela. Variantes de Outland (#2001 a 2058), Megas e quem não está na base contam como "não evolui".
  function cadeia(id) {
    if (!DE.has(id) || ehOutland(id) || MEGAS.has(id)) return { pos: 1, total: 1 };
    let pos = 1;
    for (let i = id; DE.get(i) && DE.has(DE.get(i)) && pos < 5; i = DE.get(i)) pos++;
    const fundo = (i, d) => { const n = PROX.get(i) || []; return n.length ? Math.max(...n.map((x) => fundo(x, d + 1))) : d; };
    return { pos, total: fundo(id, pos) };
  }
  // degrau de captura: 1º de três · meio (ou 1º de dois) · última (ou não evolui)
  function degrauCaptura(id) {
    const { pos, total } = cadeia(id);
    if (pos === total) return 'ultima';
    return pos === 1 && total >= 3 ? 'primeiro' : 'meio';
  }
  // Captura: chance = 0,0075 × (eficiência ÷ fator do degrau) × (1,4 − HP atual/máx), entre 0,30% e 10%
  const FATOR = { primeiro: 2.87, meio: 3.57, ultima: 4.47 };
  const NOME_DEGRAU = { primeiro: '1º de uma cadeia de três', meio: 'meio da cadeia (ou 1º de dois)', ultima: 'última evolução (ou não evolui)' };
  function chanceCaptura(degrau, eficiencia, hpFracao = 0, mult = 1) {
    const bruta = 0.0075 * (eficiencia / FATOR[degrau]) * (1.4 - hpFracao) * mult;
    return Math.min(0.10, Math.max(0.003, bruta));
  }
  // Drop: cada pokémon solta a pedra de cada tipo dele, com a chance do estágio (1ª evolução 0,2% · 2ª 0,35% · 3ª ou não evolui 0,5%)
  function chancePedra(id) {
    const { pos, total } = cadeia(id);
    if (pos === total) return 0.005;
    return pos === 1 ? 0.002 : 0.0035;
  }

  // Ouro de cada abate (desde 15/10/2026): curva + bônus de loot, os dois pelo nível do selvagem. As contas são as do jogo (shared/sell-value.mjs e
  // shared/recompensa-hunt.mjs) e batem com a tabela da Wiki: a curva para no Nv 25.000, e o total segue subindo com nível^0,3.
  // O Loot Boost (×1,4) e os bônus de guild e de evento multiplicam só o bônus de loot.
  const EXP_OURO = Math.log(6000 / 36) / Math.log(5000), NIVEL_TETO_OURO = 25000;
  function ouroPorAbate(nivel, multLoot = 1) {
    const L = Math.max(1, nivel);
    const curva = Math.round(36 * Math.min(L, NIVEL_TETO_OURO) ** EXP_OURO);
    const bonus = Math.round(curva * Math.max(1, L / NIVEL_TETO_OURO) ** 0.3 * 1.15) - curva;
    return { curva, bonus, total: curva + Math.round(bonus * multLoot) };
  }
  // XP de cada abate, sem boosts, só pelo nível do selvagem (shared/sell-value.mjs do jogo; confere com a tabela da Torre Eterna, que paga 5×)
  const xpPorAbate = (nivel) => (nivel <= 150 ? Math.floor(6 * nivel * nivel / 10) + 8 : Math.round(13500 * (nivel / 150) ** 1.25));

  // Tabela de tipos (linha = golpe, coluna = defensor; o que falta é neutro). Na hunt e no boss a vantagem é amplificada; no PvP, não.
  const TABELA = {
    normal: { rock: 0.5, ghost: 0, steel: 0.5 },
    fire: { fire: 0.5, water: 0.5, grass: 2, ice: 2, bug: 2, rock: 0.5, dragon: 0.5, steel: 2 },
    water: { fire: 2, water: 0.5, grass: 0.5, ground: 2, rock: 2, dragon: 0.5 },
    grass: { fire: 0.5, water: 2, grass: 0.5, poison: 0.5, ground: 2, flying: 0.5, bug: 0.5, rock: 2, dragon: 0.5, steel: 0.5 },
    electric: { water: 2, grass: 0.5, electric: 0.5, ground: 0, flying: 2, dragon: 0.5 },
    ice: { fire: 0.5, water: 0.5, grass: 2, ice: 0.5, ground: 2, flying: 2, dragon: 2, steel: 0.5 },
    fighting: { normal: 2, ice: 2, poison: 0.5, flying: 0.5, psychic: 0.5, bug: 0.5, rock: 2, ghost: 0, dark: 2, steel: 2, fairy: 0.5 },
    poison: { grass: 2, poison: 0.5, ground: 0.5, rock: 0.5, ghost: 0.5, steel: 0, fairy: 2 },
    ground: { fire: 2, grass: 0.5, electric: 2, poison: 2, flying: 0, bug: 0.5, rock: 2, steel: 2 },
    flying: { grass: 2, electric: 0.5, fighting: 2, bug: 2, rock: 0.5, steel: 0.5 },
    psychic: { fighting: 2, poison: 2, psychic: 0.5, dark: 0, steel: 0.5 },
    bug: { fire: 0.5, grass: 2, fighting: 0.5, poison: 0.5, flying: 0.5, psychic: 2, ghost: 0.5, dark: 2, steel: 0.5, fairy: 0.5 },
    rock: { fire: 2, ice: 2, fighting: 0.5, ground: 0.5, flying: 2, bug: 2, steel: 0.5 },
    ghost: { normal: 0, psychic: 2, ghost: 2, dark: 0.5 },
    dragon: { dragon: 2, steel: 0.5, fairy: 0 },
    dark: { fighting: 0.5, psychic: 2, ghost: 2, dark: 0.5, fairy: 0.5 },
    steel: { fire: 0.5, water: 0.5, electric: 0.5, ice: 2, rock: 2, steel: 0.5, fairy: 2 },
    fairy: { fire: 0.5, fighting: 2, poison: 0.5, dragon: 2, dark: 2, steel: 0.5 },
  };
  const TIPOS = Object.keys(TABELA);
  const efetividade = (golpe, defensor) => (defensor || []).reduce((m, d) => m * (TABELA[String(golpe).toLowerCase()][String(d).toLowerCase()] ?? 1), 1);
  const AMPLIFICADA = { 0: 0, 0.25: 1 / 6, 0.5: 1 / 3, 1: 1, 2: 2.5, 4: 5.5 };
  const amplificar = (e) => (e in AMPLIFICADA ? AMPLIFICADA[e] : e);

  // Lendários e míticos (×4): os 111 da Arena Mística, 88 + 23 (Wiki de 21/11/2026; nomes da PokeAPI; as formas, como "giratina-origin" e "galarian-articuno", entram pelo começo ou pelo fim do nome)
  const LENDARIOS = ('articuno zapdos moltres mewtwo raikou entei suicune lugia ho-oh regirock regice registeel latias latios kyogre groudon rayquaza uxie mesprit azelf '
    + 'dialga palkia heatran regigigas giratina cresselia cobalion terrakion virizion tornadus thundurus reshiram zekrom landorus kyurem xerneas yveltal zygarde '
    + 'type-null silvally tapu-koko tapu-lele tapu-bulu tapu-fini cosmog cosmoem solgaleo lunala nihilego buzzwole pheromosa xurkitree celesteela kartana guzzlord '
    + 'necrozma poipole naganadel stakataka blacephalon zacian zamazenta eternatus kubfu urshifu regieleki regidrago glastrier spectrier calyrex enamorus wo-chien chien-pao '
    + 'ting-lu chi-yu koraidon miraidon walking-wake iron-leaves okidogi munkidori fezandipiti ogerpon gouging-fire raging-bolt iron-boulder iron-crown terapagos').split(' ');
  const MITICOS = 'mew celebi jirachi deoxys phione manaphy darkrai shaymin arceus victini keldeo meloetta genesect diancie hoopa volcanion magearna marshadow zeraora meltan melmetal zarude pecharunt'.split(' ');
  const casa = (lista, nome) => !!nome && lista.some((x) => nome === x || nome.startsWith(`${x}-`) || nome.endsWith(`-${x}`));
  const ehLendario = (nomeOuId) => { const n = typeof nomeOuId === 'number' ? NOME.get(nomeOuId) : nomeOuId; return casa(LENDARIOS, n) || casa(MITICOS, n); };
  const ehMitico = (nomeOuId) => casa(MITICOS, typeof nomeOuId === 'number' ? NOME.get(nomeOuId) : nomeOuId);

  // régua de nível das arenas: inteiro até 150, comprimido acima (ginásio, PvP Ranqueado, campeonatos 0,45; Guerra de Guilds 0,2)
  const nivelArena = (L, k) => (L <= 150 ? L : Math.round(150 * ((L / 150) ** k)));

  // As 40 Outlands (Wiki de 21/11/2026): [número, nível do treinador, multiplicador dos cinco drops raros]. Na Outland 1 o Bronze Boss Token
  // cai 1 em 10.000 abates e cada um dos outros quatro (fragmentos de Chave, Shiny Stone e Bicicleta e o Osso do Sacrifício) 1 em 250.000.
  // O degrau multiplica depois do Loot Boost.
  const OUTLANDS = [[1, 150, 1], [2, 500, 1.1], [3, 750, 1.15], [4, 1000, 1.25], [5, 1250, 1.3], [6, 1500, 1.5], [7, 1800, 1.65], [8, 2000, 1.85],
    [9, 2250, 2], [10, 2500, 2.15], [11, 3000, 2.3], [12, 3250, 2.45], [13, 3500, 2.6], [14, 4000, 2.75], [15, 5000, 3], [16, 6000, 3.25], [17, 7000, 3.5],
    [18, 8000, 3.75], [19, 10000, 4], [20, 11000, 4.25], [21, 12000, 4.5], [22, 14000, 5], [23, 15000, 5.25], [24, 17000, 6], [25, 19000, 6.5],
    [26, 21000, 7], [27, 24000, 7.5], [28, 28000, 8], [29, 32000, 8.5], [30, 36000, 9], [31, 38000, 9.5], [32, 40000, 10], [33, 41000, 10.5],
    [34, 43000, 11], [35, 45000, 12], [36, 48000, 13], [37, 52000, 14], [38, 58000, 16], [39, 60000, 17], [40, 65000, 20]];
  const TOKEN_OUTLAND = 1 / 10000;
  const outlandDoNivel = (nivel) => OUTLANDS.filter(([, lv]) => lv <= nivel).pop() || OUTLANDS[0];

  // Prêmio dos chefes: gira dentro da trinca da região todo dia às 18:00 de Brasília (shared/bosses-lendarios.mjs do jogo, dia zero 17/11/2026).
  // posição 0, 1, 2 na trinca; no dia 0 a posição 0 dá os fragmentos de TM, a 1 os de Mega e a 2 os tickets; a cada dia cada prêmio anda uma posição.
  const PREMIOS_CHEFE = ['tm', 'mega', 'tickets'];
  const DIA_MS = 86400000;
  const chaveDia = (t) => new Date(Number(t) + 3 * 3600000).toISOString().slice(0, 10);   // vira às 18:00 de Brasília (21:00 UTC)
  const diaRotacao = (t) => { const d = Math.round(Date.parse(`${chaveDia(t)}T00:00:00Z`) / DIA_MS) - Math.round(Date.parse('2026-11-17T00:00:00Z') / DIA_MS); return ((d % 3) + 3) % 3; };
  const premioDoChefe = (posicao, t = Date.now()) => (Number.isFinite(Number(posicao)) ? PREMIOS_CHEFE[(((Math.floor(posicao) - diaRotacao(t)) % 3) + 3) % 3] : null);
  // próxima virada (18:00 de Brasília)
  const proximaRotacao = (t = Date.now()) => (Math.floor((Number(t) + 3 * 3600000) / DIA_MS) + 1) * DIA_MS - 3 * 3600000;

  window.PokeWiki = {
    PEDRA, pedrasDosTipos, cadeia, degrauCaptura, FATOR, NOME_DEGRAU, chanceCaptura, chancePedra, ouroPorAbate, xpPorAbate, ehOutland,
    TABELA, TIPOS, efetividade, amplificar, ehLendario, ehMitico, nivelArena,
    OUTLANDS, TOKEN_OUTLAND, outlandDoNivel, PREMIOS_CHEFE, premioDoChefe, proximaRotacao,
  };
})();
