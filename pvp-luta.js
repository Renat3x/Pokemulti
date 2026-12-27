// Motor da luta do PvP: uma luta de tabuleiro simulada, golpe a golpe, para a tela PvP estimar quem ganha com as casas escolhidas.
// A luta de verdade roda no servidor do jogo e não é pública. As regras daqui vêm das contas públicas do jogo (shared/ginasios.mjs,
// pvp-tabuleiro.mjs, tm-elemental.mjs, cooldown-golpes.mjs e pvp-passivas.mjs, mais os textos de ajuda do jogo) e do que se mede nas
// lutas do tracker (pokeidle.io/tracker):
// - vida no tabuleiro = HP de combate do ginásio × 1,5 (18 × o HP no nível de arena); o tracker mostra esse número;
// - dano = ((2 × nível / 5 + 2) × poder × ATK / DEF / 50 + 2) × 1,5 de STAB × efetividade amplificada × sorteio de 0,85 a 1,00,
//   com o nível e os stats no nível de arena, dos dois lados (ginasios.mjs do jogo; é também o nível que o tracker mostra);
// - cada um escolhe, dos golpes fora de recarga, o de mais dano contra o alvo; a Investida (poder 30, 2 s) quando não sobra nenhum;
//   o Z-Move tem poder 1.800 e 60 s de recarga; as recargas têm o desconto do Speed do jogo;
// - entre um golpe e outro passam 750 ms ou 1 s (varia por pokémon, o tracker não diz por quê), e o primeiro sai entre 0,75 e 1,5 s;
// - o alvo (Wiki de 27/12/2026 e distanciaDaMira, em pvp-tabuleiro.mjs): quem ele já alcança vem antes de quem o faria andar; depois, o mais
//   perto, com o passo reto valendo 1 e o na diagonal 1,5; empate: menos passos na diagonal, o alvo que já tinha, sorteio. Troca assim que
//   outro fica mais perto. O alcance segue em casas (a diagonal vale uma); fora dele, anda uma casa por vez.
// Passivas (opção passivas: true; shared/pvp-passivas.mjs): as de reforço valem desde o começo; as de ciclo saem no começo (no inimigo
// mais perto; Poison e Leech Seed, sempre no mais longe que ainda não tem o efeito) e a cada ciclo (quando ele usou todos os golpes do moveset desde a última vez; Z-Move e Investida não contam), no alvo de
// agora; o Recover sai quando ele ou um aliado de BST até 500 (sem ser nem ter mega) cai a 50% do HP e só volta depois de um ciclo. Dano de passiva não passa por
// tipo, defesa nem reforço. Onde o jogo não diz a conta (como os bônus de dano se somam), soma-se, com o piso de 0,5 do jogo.
// O que NÃO se sabe e aqui é estimado: o passo do andar e os stats exatos do adversário. Só conta: nada aqui fala
// com o jogo.
(function (root) {
  'use strict';

  // ---------- tabuleiro (shared/pvp-tabuleiro.mjs) ----------
  const FILEIRAS = [{ cy: 13, de: 12, ate: 17 }, { cy: 14, de: 11, ate: 18 }, { cy: 15, de: 11, ate: 18 }, { cy: 16, de: 13, ate: 16 }, { cy: 17, de: 13, ate: 16 }];
  const CASAS = [];
  FILEIRAS.forEach((f, fileira) => { for (let cx = f.de; cx <= f.ate; cx++) CASAS.push({ casa: CASAS.length, fileira, cx, cy: f.cy }); });
  const girar = (c) => ({ cx: 29 - c.cx, cy: 25 - c.cy });
  const noMapa = (casa, lado) => { const c = CASAS[casa]; return lado === 1 ? girar(c) : { cx: c.cx, cy: c.cy }; };
  // as casas por onde se anda: as 30 de cada lado
  const PISO = new Set();
  for (const c of CASAS) { PISO.add(`${c.cx},${c.cy}`); const g = girar(c); PISO.add(`${g.cx},${g.cy}`); }
  const F0 = [2, 3, 1, 4, 0, 5], F1 = [9, 10, 8, 11, 7, 12, 6, 13], F2 = [17, 18, 16, 19, 15, 20, 14, 21], F3 = [23, 24, 22, 25], F4 = [27, 28, 26, 29];
  const PRIORIDADE = { 1: [...F0, ...F1, ...F2, ...F3, ...F4], 2: [...F1, ...F2, ...F0, ...F3, ...F4], 3: [17, 18, 16, 19, ...F3, 15, 20, ...F4, 14, 21, ...F1, ...F0], 4: [...F3, ...F2, ...F4, ...F1, ...F0] };
  const alcValido = (a) => Math.min(4, Math.max(1, Math.round(Number(a)) || 1));
  // o Auto-posicionar do jogo (casasDaEquipe): quem pediu casa fica nela; os outros, na ordem, na primeira livre do alcance
  function casasDoJogo(alcances, pedidas) {
    const usadas = new Set();
    const saida = alcances.map((_, i) => { const c = pedidas && pedidas[i]; if (Number.isInteger(c) && c >= 0 && c < 30 && !usadas.has(c)) { usadas.add(c); return c; } return null; });
    return saida.map((c, i) => { if (c != null) return c; const l = PRIORIDADE[alcValido(alcances[i])].find((x) => !usadas.has(x)); usadas.add(l); return l; });
  }

  // ---------- regras de dano (shared/ginasios.mjs e a tabela de tipos da Wiki, amplificada como no jogo) ----------
  const VIDA_TABULEIRO = 1.5;
  const nivelDeArena = (level) => { const n = Math.max(1, Math.floor(Number(level) || 1)); return n <= 150 ? n : Math.max(150, Math.round(150 * (n / 150) ** 0.45)); };
  // o caminho de volta, aproximado: o nível de verdade de quem o tracker mostra no nível de arena
  const nivelReal = (arena) => { const n = Math.max(1, Math.floor(Number(arena) || 1)); return n <= 150 ? n : Math.round(150 * (n / 150) ** (1 / 0.45)); };
  const vidaNoTabuleiro = (hp) => Math.max(24, Math.round(hp * 12)) * VIDA_TABULEIRO;
  const INVESTIDA = { nome: 'Investida', power: 30, cd: 2000, cat: 0, basico: true };
  const Z_PODER = 1800, Z_CD = 60000;
  const TM_INICIAL = 0.5;   // o TM do inicial (300.000 abates) bate com metade do Z-Move (shared/habilidades-inicial.mjs)
  const AMPLIFICADA = { 0: 0, 0.25: 1 / 6, 0.5: 1 / 3, 1: 1, 2: 2.5, 4: 5.5 };
  let tabela = null;   // (tipoGolpe, [tiposDefensor]) -> multiplicador cru
  const efetividade = (tipo, defs) => { const e = tabela ? tabela(tipo, defs) : 1; return e in AMPLIFICADA ? AMPLIFICADA[e] : e; };
  // o desconto do Speed nas recargas (shared/cooldown-golpes.mjs): até 7%, pelo Speed-base e pelo IV de Speed
  const potencialSpeed = (s) => { s = Math.max(0, Number(s) || 0); return Math.min(7, s <= 120 ? s / 20 : 6 + (s - 120) / 40); };
  const cdComSpeed = (cd, base, iv) => Math.round(cd * (1 - (potencialSpeed(base) * (Math.min(32, Math.max(1, Math.round(Number(iv) || 1))) / 32)) / 100));
  // o ritmo (Wiki de 27/11): o intervalo entre ataques (0,9 s) e a Investida (2 s) perdem 10 ms por ponto de IV de Speed, com piso de
  // 400 ms; o PvP anda em passos de 250 ms, então dá 750 ms (IV 15+) ou 1 s, e Investida a cada 1,75 s (IV 25+) ou 2 s — o mesmo que
  // as lutas do tracker mostram (73% com 750 ms; destes, 60% com a Investida de 1,75 s)
  const ivValido = (iv) => Math.min(32, Math.max(1, Math.round(Number(iv) || 1)));
  const aoPasso = (ms) => Math.ceil(ms / 250) * 250;
  const intervaloDoIv = (iv) => aoPasso(Math.max(400, 900 - 10 * ivValido(iv)));
  const investidaDoIv = (iv) => aoPasso(Math.max(400, 2000 - 10 * ivValido(iv)));

  // ---------- passivas (shared/pvp-passivas.mjs) ----------
  const PASSIVAS = {
    rocky_helmet: { nome: 'Rocky Helmet', ic: '⛰️', gatilho: 'inicio', devolve: 0.20 },
    rain_dance: { nome: 'Rain Dance', ic: '🌧️', gatilho: 'inicio', dano: 0.20, recarga: -0.10 },
    swarm: { nome: 'Swarm', ic: '🐝', gatilho: 'inicio', dano: 0.35, porInseto: 0.05, teto: 0.50 },
    intimidate: { nome: 'Intimidate', ic: '🐉', gatilho: 'inicio', dano: -0.10 },
    iron_defense: { nome: 'Iron Defense', ic: '🔩', gatilho: 'inicio', defesa: 0.35 },
    burn: { nome: 'Burn', ic: '🔥', gatilho: 'ciclo', porSeg: 0.04, durMs: 5000 },
    poison: { nome: 'Poison', ic: '☠️', gatilho: 'ciclo', porSeg: 0.015, durMs: 12000 },
    freeze: { nome: 'Freeze', ic: '❄️', gatilho: 'ciclo', durMs: 2500, danoRecebido: 0.20 },
    paralyze: { nome: 'Paralyze', ic: '🌩️', gatilho: 'ciclo', atrasoMs: 3000, durMs: 12000, recarga: 0.30, falha: 0.25 },
    leech_seed: { nome: 'Leech Seed', ic: '🌱', gatilho: 'ciclo', porSeg: 0.015, durMs: 10000, curaMax: 0.15 },
    dig: { nome: 'Dig', ic: '🕳️', gatilho: 'ciclo' },
    confusion: { nome: 'Confusion', ic: '💫', gatilho: 'ciclo' },
    fear: { nome: 'Fear', ic: '👻', gatilho: 'ciclo', durMs: 4000 },
    rock_smash: { nome: 'Rock Smash', ic: '👊', gatilho: 'ciclo', defesa: -0.20, durMs: 15000 },
    whirlwind: { nome: 'Whirlwind', ic: '🌪️', gatilho: 'ciclo', dano: 0.15 },
    assurance: { nome: 'Assurance', ic: '🌑', gatilho: 'ciclo', dano: 0.25, faltando: 0.25 },
    charm: { nome: 'Charm', ic: '💗', gatilho: 'ciclo', dano: 0.10 },
    recover: { nome: 'Recover', ic: '💚', gatilho: 'cura', cura: 0.20, gatilhoHp: 0.50 },
  };
  const BST_MAX = 500, PISO_MULT = 0.5, PODER_600 = 600;

  // ---------- sorteio com semente (a mesma semente dá a mesma luta) ----------
  function rng(seed) {
    let s = (seed >>> 0) || 1;
    return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  // ---------- a luta ----------
  const TICK = 250;
  // escolha: 'dano' (o golpe de mais dano) ou 'peso' (sorteia entre os prontos, pesando a efetividade); ordem: 'sorteio' ou 'fixa' (os dois
  // times intercalados). As que valem saem do teste com lutas reais (ferramentas/teste-luta)
  const PADRAO = { passoMs: 250, tMax: 300000, inicio: [750, 1000, 1250, 1500], passivas: false, escolha: 'dano', ordem: 'sorteio' };

  // unidade de entrada: { nome, tipos:['fire',...], nivel (o de arena), nivelReal (só para saber os golpes já aprendidos), stats:{hp,atk,def,spAtk,spDef,speed} (no nível de arena), vida (opcional: a do
  // tabuleiro), golpes:[{nome,tipo,cat:0|1,power,cd,learn}], z:{tipo,fisico,inicial}|null, alc, casa, intervalo (750|1000), investidaMs,
  // baseSpeed, ivSpeed, passiva ('burn', 'rain_dance'… ou null), bst }
  function preparar(u, lado, i, comPassiva) {
    const nivel = Math.max(1, Math.floor(Number(u.nivel) || 1));
    const vida = Math.round(Number(u.vida) || vidaNoTabuleiro(u.stats.hp));
    const golpes = (u.golpes || []).filter((g) => g && g.power > 0 && (g.learn || 1) <= (Number(u.nivelReal) || nivel)).map((g) => ({ ...g, cd: cdComSpeed(g.cd, u.baseSpeed, u.ivSpeed) }));
    if (u.z && u.z.tipo) golpes.push({ nome: `${u.z.inicial ? 'TM' : 'Z-Move'} ${String(u.z.tipo).toUpperCase()}`, tipo: String(u.z.tipo).toLowerCase(), cat: u.z.fisico ? 0 : 1, power: u.z.inicial ? Z_PODER * TM_INICIAL : Z_PODER, cd: cdComSpeed(Z_CD, u.baseSpeed, u.ivSpeed), z: true });
    const pos = noMapa(u.casa, lado);
    const pas = comPassiva && u.passiva && PASSIVAS[u.passiva] ? { id: u.passiva, ...PASSIVAS[u.passiva] } : null;
    return {
      lado, i, nome: u.nome, tipos: (u.tipos || []).map((t) => String(t).toLowerCase()), nivel, st: u.stats, vida, hp: vida, alc: alcValido(u.alc),
      golpes, pronto: golpes.map(() => 0), investida: { ...INVESTIDA, cd: Number(u.investidaMs) || investidaDoIv(u.ivSpeed) },
      prontoInv: 0, intervalo: Number(u.intervalo) || intervaloDoIv(u.ivSpeed), cx: pos.cx, cy: pos.cy, prox: 0, alvo: null,
      bst: Number(u.bst) || 0, pas,
      // reforços (somados no começo) e efeitos de agora
      bonusDano: 0, bonusRecarga: 0, bonusDef: 0, intimidado: false, devolve: 0,
      congeladoAte: 0, medoAte: 0, paraAte: 0, smashAte: 0, dig: false, confuso: null, dots: [], usados: new Set(), recoverPronto: true,
      dano: 0, recebido: 0, danoPas: 0, cura: 0, abates: 0, nGolpes: 0, caiuEm: null,
    };
  }
  const dist = (a, b) => Math.max(Math.abs(a.cx - b.cx), Math.abs(a.cy - b.cy));
  // a distância da mira (só escolhe o alvo): passo reto 1, passo na diagonal 1,5
  const diagonais = (a, b) => Math.min(Math.abs(a.cx - b.cx), Math.abs(a.cy - b.cy));
  const mira = (a, b) => dist(a, b) + diagonais(a, b) * 0.5;
  // o tipo da Investida: o primeiro tipo do atacante que acerta o alvo (basicoContra do jogo), senão Normal
  const tipoInvestida = (a, d) => (a.tipos.find((t) => efetividade(t, d.tipos) > 0) || 'normal');
  const elegivel = (x) => x.bst > 0 && x.bst <= BST_MAX;

  // DEF/SP.DEF de agora: Iron Defense (+35%) e Rock Smash (-20% por 15 s), com o piso
  const fatorDef = (d, t) => Math.max(PISO_MULT, 1 + d.bonusDef + (t < d.smashAte ? PASSIVAS.rock_smash.defesa : 0));
  function nota(a, d, g, tipo, t = 0) {
    const ef = efetividade(tipo, d.tipos);
    if (ef === 0) return -1;
    const atk = g.cat === 1 ? a.st.spAtk : a.st.atk;
    const def = (g.cat === 1 ? d.st.spDef : d.st.def) * fatorDef(d, t);
    return (((2 * a.nivel) / 5 + 2) * g.power * (atk / Math.max(1, def)) / 50 + 2) * (a.tipos.includes(tipo) ? 1.5 : 1) * ef;
  }

  // os reforços do começo da luta (o time inteiro é olhado uma vez)
  function reforcos(U) {
    for (const lado of [0, 1]) {
      const time = U.filter((x) => x.lado === lado);
      const insetos = time.filter((x) => x.tipos.includes('bug')).length;
      const dragoes = time.filter((x) => x.tipos.includes('dragon')).length;
      const chuva = time.find((x) => x.pas && x.pas.id === 'rain_dance');
      if (chuva) for (const x of time) if (x === chuva || elegivel(x)) { x.bonusDano += PASSIVAS.rain_dance.dano; x.bonusRecarga = PASSIVAS.rain_dance.recarga; }
      for (const x of time) {
        if (!x.pas) continue;
        if (x.pas.id === 'swarm') x.bonusDano += Math.min(PASSIVAS.swarm.teto, PASSIVAS.swarm.dano + PASSIVAS.swarm.porInseto * Math.max(0, insetos - 1));
        if (x.pas.id === 'iron_defense') x.bonusDef += PASSIVAS.iron_defense.defesa;
        if (x.pas.id === 'rocky_helmet') x.devolve = PASSIVAS.rocky_helmet.devolve;
        if (x.pas.id === 'intimidate' && dragoes === 1) for (const y of U) if (y.lado !== lado) y.intimidado = true;
      }
    }
  }

  // só os reforços do começo de cada um (o teste de acerto tira dos golpes reais o que é da passiva)
  function reforcosDe(entrada) {
    const U = [];
    entrada.forEach((time, lado) => time.forEach((u, i) => U.push(preparar(u, lado, i, true))));
    reforcos(U);
    return entrada.map((_, lado) => U.filter((x) => x.lado === lado).map((x) => ({ dano: x.bonusDano, def: x.bonusDef, intimidado: x.intimidado })));
  }

  function simular(entrada, opcoes = {}) {
    const op = { ...PADRAO, ...opcoes };
    const sorte = rng(op.seed == null ? 1 : op.seed);
    const U = [];
    entrada.forEach((time, lado) => time.forEach((u, i) => U.push(preparar(u, lado, i, !!op.passivas))));
    for (const u of U) u.prox = op.inicio[Math.floor(sorte() * op.inicio.length)];
    if (op.passivas) reforcos(U);
    const ev = [];      // o que aconteceu, para o replay: { t, k, l, i, al, ai, ... }
    const passos = [];  // [t, lado, i, cx, cy]
    const ocupada = (cx, cy, eu) => U.some((x) => x !== eu && x.hp > 0 && x.cx === cx && x.cy === cy);
    const vivos = (lado) => U.filter((x) => x.lado === lado && x.hp > 0);
    const mover = (x, cx, cy, t) => { x.cx = cx; x.cy = cy; passos.push([t, x.lado, x.i, cx, cy]); };
    let t = 0;
    let vencedor = -1;
    const intercalada = U.slice().sort((a, b) => a.i - b.i || a.lado - b.lado);

    // ---- vida: todo dano e toda cura passam por aqui (o Recover olha quem cruzou 50%) ----
    function cair(x, quem, tq) { x.caiuEm = tq; ev.push({ t: tq, k: 'cai', l: x.lado, i: x.i }); if (quem && quem.lado !== x.lado) quem.abates++; for (const y of U) if (y.alvo === x) y.alvo = null; }
    function ferir(x, dano, quem, tq) {
      if (x.hp <= 0 || dano <= 0) return 0;
      const antes = x.hp;
      x.hp = Math.max(0, x.hp - dano);
      const tirou = antes - x.hp;
      x.recebido += tirou;
      if (x.hp <= 0) cair(x, quem, tq);
      else if (op.passivas && antes / x.vida > PASSIVAS.recover.gatilhoHp && x.hp / x.vida <= PASSIVAS.recover.gatilhoHp) recover(x, tq);
      return tirou;
    }
    function curar(x, quanto, quem, nome, tq) {
      if (x.hp <= 0 || quanto <= 0) return 0;
      const c = Math.min(Math.round(quanto), x.vida - x.hp);
      if (c <= 0) return 0;
      x.hp += c; quem.cura += c;
      ev.push({ t: tq, k: 'cura', l: quem.lado, i: quem.i, al: x.lado, ai: x.i, nome, cura: c, hp: x.hp });
      return c;
    }
    // Recover: cada um que estiver pronto cura uma vez (dois Recover no time curam duas vezes), se houver alguém ferido
    function recover(x, tq) {
      const time = U.filter((y) => y.lado === x.lado && y.hp > 0);
      for (const r of time) {
        if (!r.pas || r.pas.id !== 'recover' || !r.recoverPronto || (x !== r && !elegivel(x))) continue;
        const cand = time.filter((y) => (y === r || elegivel(y)) && y.hp < y.vida);
        if (!cand.length) continue;
        const mais = cand.reduce((m, y) => (y.hp / y.vida < m.hp / m.vida ? y : m));
        r.recoverPronto = false;
        ev.push({ t: tq, k: 'pas', l: r.lado, i: r.i, al: mais.lado, ai: mais.i, nome: 'recover' });
        curar(mais, mais.vida * PASSIVAS.recover.cura, r, 'recover', tq);
      }
    }
    // "mais à frente no lado dele": o lado de baixo (0) avança para cy menor; o de cima (1), para cy maior
    const frente = (x) => (x.lado === 0 ? -x.cy : x.cy);
    // os de menor valor em cada critério, na ordem; o que ainda empatar sai no sorteio
    function escolher(lista, ...criterios) {
      let l = lista;
      for (const c of criterios) {
        if (l.length === 1) break;
        const v = l.map(c), m = Math.min(...v);
        l = l.filter((_, i) => v[i] === m);
      }
      return l.length === 1 ? l[0] : l[Math.floor(sorte() * l.length)];
    }
    // o alvo do ataque, pela regra do tabuleiro
    const alvoDoAtaque = (a, inimigos) => escolher(inimigos, (x) => (dist(a, x) <= a.alc ? 0 : 1), (x) => mira(a, x), (x) => diagonais(a, x), (x) => (x === a.alvo ? 0 : 1));
    // o alvo da passiva no começo (e quando o alvo de agora caiu): o mais perto pela mesma mira, sem olhar o alcance
    const maisPerto = (a, inimigos) => escolher(inimigos, (x) => mira(a, x), (x) => diagonais(a, x));
    // Poison e Leech Seed: o mais longe que ainda não tem o efeito; com todos já com ele, o mais longe. A Wiki só diz "mais longe": aqui, pela mira
    function maisLongeSem(a, inimigos, id) {
      const sem = inimigos.filter((x) => !x.dots.some((d) => d.id === id));
      return escolher(sem.length ? sem : inimigos, (x) => -mira(a, x), (x) => diagonais(a, x));
    }
    // dano de passiva: direto na vida, sem tipo, defesa nem reforço
    function danoDePassiva(dono, x, quanto, nome, tq) {
      const d = ferir(x, Math.round(quanto), dono, tq);
      if (d > 0) { dono.danoPas += d; ev.push({ t: tq, k: 'dot', l: dono.lado, i: dono.i, al: x.lado, ai: x.i, nome, dano: d, hp: x.hp }); }
      return d;
    }
    // congela as recargas e a vez de x até "ate" (Freeze e Fear)
    function parar(x, ate, tq) {
      const ext = ate - Math.max(tq, x.congeladoAte, x.medoAte);
      if (ext > 0) { x.pronto = x.pronto.map((p) => p + ext); x.prontoInv += ext; }
      x.prox = Math.max(x.prox, ate);
    }
    // ---- as passivas de ciclo ----
    function disparar(a, alvoBase, tq) {
      const p = a.pas;
      if (!p || p.gatilho !== 'ciclo') return;
      const inimigos = vivos(1 - a.lado);
      if (!inimigos.length) return;
      let alvo = alvoBase && alvoBase.hp > 0 ? alvoBase : null;
      // Charm: sempre o inimigo mais longe (empate: o mais ao fundo do lado dele)
      if (p.id === 'charm') alvo = inimigos.reduce((m, x) => (dist(a, x) > dist(a, m) || (dist(a, x) === dist(a, m) && frente(x) < frente(m)) ? x : m));
      else if (p.id === 'poison' || p.id === 'leech_seed') alvo = maisLongeSem(a, inimigos, p.id);
      else if (!alvo) alvo = maisPerto(a, inimigos);
      if (p.id === 'dig') { a.dig = true; ev.push({ t: tq, k: 'pas', l: a.lado, i: a.i, al: a.lado, ai: a.i, nome: p.id }); return; }
      ev.push({ t: tq, k: 'pas', l: a.lado, i: a.i, al: alvo.lado, ai: alvo.i, nome: p.id });
      switch (p.id) {
        case 'burn': case 'poison': case 'leech_seed':
          // a mesma passiva no mesmo alvo não soma: renova o prazo (e, na Leech Seed, o teto de cura)
          alvo.dots = alvo.dots.filter((d) => d.id !== p.id);
          alvo.dots.push({ id: p.id, dono: a, porSeg: p.porSeg, ate: tq + p.durMs, prox: tq + 1000, curaRest: p.curaMax ? a.vida * p.curaMax : 0 });
          break;
        case 'freeze': parar(alvo, tq + p.durMs, tq); alvo.congeladoAte = Math.max(alvo.congeladoAte, tq + p.durMs); break;
        case 'fear': parar(alvo, tq + p.durMs, tq); alvo.medoAte = Math.max(alvo.medoAte, tq + p.durMs); break;
        case 'paralyze':
          // já paralisado: só renova os 12 s (o atraso de 3 s não vem de novo)
          if (tq >= alvo.paraAte) { alvo.pronto = alvo.pronto.map((x) => Math.max(x, tq) + p.atrasoMs); alvo.prontoInv = Math.max(alvo.prontoInv, tq) + p.atrasoMs; }
          alvo.paraAte = tq + p.durMs;
          break;
        case 'confusion': alvo.confuso = a; break;
        case 'rock_smash': alvo.smashAte = tq + p.durMs; break;
        case 'assurance': danoDePassiva(a, alvo, alvo.vida * p.dano + (alvo.vida - alvo.hp) * p.faltando, p.id, tq); break;
        case 'whirlwind': {
          // para o fundo do lado dele, na mesma coluna, até antes de quem estiver no caminho
          const passo = alvo.lado === 0 ? 1 : -1;
          let cy = alvo.cy;
          while (PISO.has(`${alvo.cx},${cy + passo}`) && !ocupada(alvo.cx, cy + passo, alvo)) cy += passo;
          if (cy !== alvo.cy) { mover(alvo, alvo.cx, cy, tq); ev.push({ t: tq, k: 'empurra', l: alvo.lado, i: alvo.i, cx: alvo.cx, cy }); }
          danoDePassiva(a, alvo, alvo.vida * p.dano, p.id, tq);
          break;
        }
        case 'charm': {
          // para a casa livre mais à frente do lado dele — a mais perto de quem usou
          const livres = CASAS.map((c) => ({ c, m: noMapa(c.casa, alvo.lado) })).filter(({ m }) => !ocupada(m.cx, m.cy, alvo));
          if (livres.length) {
            const f = Math.min(...livres.map(({ c }) => c.fileira));
            const dest = livres.filter(({ c }) => c.fileira === f).reduce((m, x) => (dist(a, x.m) < dist(a, m.m) ? x : m)).m;
            if (dest.cx !== alvo.cx || dest.cy !== alvo.cy) { mover(alvo, dest.cx, dest.cy, tq); ev.push({ t: tq, k: 'empurra', l: alvo.lado, i: alvo.i, cx: dest.cx, cy: dest.cy }); }
          }
          danoDePassiva(a, alvo, alvo.vida * p.dano, p.id, tq);
          break;
        }
        default: break;
      }
    }

    // ---- começo: as passivas de ciclo saem todas uma vez ----
    if (op.passivas) {
      const ordem = U.slice();
      for (let k = ordem.length - 1; k > 0; k--) { const j = Math.floor(sorte() * (k + 1)); [ordem[k], ordem[j]] = [ordem[j], ordem[k]]; }
      for (const a of ordem) if (a.hp > 0) disparar(a, null, 0);
    }

    while (t <= op.tMax) {
      // venenos, queimaduras e sementes: um pedaço por segundo
      if (op.passivas) {
        for (const x of U) {
          if (x.hp <= 0 || !x.dots.length) continue;
          for (const d of x.dots) {
            while (d.prox <= t && d.prox <= d.ate && x.hp > 0) {
              const tirou = danoDePassiva(d.dono, x, x.vida * d.porSeg, d.id, d.prox);
              if (d.id === 'leech_seed' && d.dono.hp > 0 && d.curaRest > 0) d.curaRest -= curar(d.dono, Math.min(tirou, d.curaRest), d.dono, 'leech_seed', d.prox);
              d.prox += 1000;
            }
          }
          x.dots = x.dots.filter((d) => d.prox <= d.ate);
        }
      }
      const ordem = (op.ordem === 'fixa' ? intercalada : U).filter((x) => x.hp > 0);
      if (op.ordem !== 'fixa') for (let k = ordem.length - 1; k > 0; k--) { const j = Math.floor(sorte() * (k + 1)); [ordem[k], ordem[j]] = [ordem[j], ordem[k]]; }
      for (const a of ordem) {
        if (a.hp <= 0 || t < a.prox) continue;
        const inimigos = vivos(1 - a.lado);
        if (!inimigos.length) break;
        if (t < a.medoAte) {
          // Fear: recua uma casa por vez, para longe do inimigo mais perto, sem atacar
          const perto = inimigos.reduce((m, x) => (dist(a, x) < dist(a, m) ? x : m));
          let melhor = null;
          for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
            const cx = a.cx + dx, cy = a.cy + dy;
            if ((!dx && !dy) || !PISO.has(`${cx},${cy}`) || ocupada(cx, cy, a)) continue;
            const nd = Math.max(Math.abs(cx - perto.cx), Math.abs(cy - perto.cy));
            if (nd > dist(a, perto) && (!melhor || nd > melhor.nd)) melhor = { cx, cy, nd };
          }
          if (melhor) mover(a, melhor.cx, melhor.cy, t);
          a.prox = t + op.passoMs;
          continue;
        }
        if (t < a.congeladoAte) continue;
        a.alvo = alvoDoAtaque(a, inimigos);
        const d = a.alvo;
        if (dist(a, d) > a.alc) {
          // anda uma casa: a vizinha livre que mais encurta a distância
          let melhor = null;
          for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
            if (!dx && !dy) continue;
            const cx = a.cx + dx, cy = a.cy + dy;
            if (!PISO.has(`${cx},${cy}`) || ocupada(cx, cy, a)) continue;
            const nd = Math.max(Math.abs(cx - d.cx), Math.abs(cy - d.cy));
            const desvio = Math.abs(cx - d.cx) + Math.abs(cy - d.cy);
            if (!melhor || nd < melhor.nd || (nd === melhor.nd && desvio < melhor.desvio)) melhor = { cx, cy, nd, desvio };
          }
          if (melhor && melhor.nd < dist(a, d)) mover(a, melhor.cx, melhor.cy, t);
          else a.alvo = null;   // preso: na próxima vez procura outro
          a.prox = t + op.passoMs;
          continue;
        }
        // o golpe de mais dano entre os fora de recarga; a Investida se nenhum estiver pronto
        let esc = -1, notaEsc = -1;
        a.golpes.forEach((g, gi) => { if (a.pronto[gi] > t) return; const n = nota(a, d, g, g.tipo, t); if (n > notaEsc) { notaEsc = n; esc = gi; } });
        if (op.escolha === 'peso' && esc >= 0) {
          const cand = a.golpes.map((g, gi) => [gi, a.pronto[gi] > t ? 0 : efetividade(g.tipo, d.tipos) ** 1.5]).filter((x) => x[1] > 0);
          let x = sorte() * cand.reduce((s, y) => s + y[1], 0);
          for (const [gi, p] of cand) { esc = gi; x -= p; if (x <= 0) break; }
        }
        // recarga: Rain Dance (−10%) e Paralyze (+30%) somam, com o piso de 50% (Paralyze + Rain Dance = 20% mais lenta)
        const lento = op.passivas ? Math.max(PISO_MULT, 1 + a.bonusRecarga + (t < a.paraAte ? PASSIVAS.paralyze.recarga : 0)) : 1;
        let g, tipo;
        if (esc >= 0) { g = a.golpes[esc]; tipo = g.tipo; a.pronto[esc] = t + Math.round(g.cd * lento); }
        else if (a.prontoInv <= t) { g = a.investida; tipo = tipoInvestida(a, d); a.prontoInv = t + Math.round(g.cd * lento); }
        else { a.prox = Math.min(a.prontoInv, ...a.golpes.map((_, gi) => a.pronto[gi])); a.prox = Math.ceil(a.prox / TICK) * TICK; continue; }
        a.prox = t + a.intervalo;
        a.nGolpes++;
        // o ciclo: todos os golpes do moveset usados desde a última vez (Z-Move e Investida não contam)
        let fechouCiclo = false;
        if (op.passivas && esc >= 0 && !g.z) {
          a.usados.add(esc);
          if (a.golpes.every((x, gi) => x.z || a.usados.has(gi) || nota(a, d, x, x.tipo, t) < 0)) { a.usados.clear(); fechouCiclo = true; }
        }
        if (op.passivas && t < a.paraAte && sorte() < PASSIVAS.paralyze.falha) { ev.push({ t, k: 'falha', l: a.lado, i: a.i }); }
        else {
          // Confusion: o próximo golpe de até 600 (não Z nem Investida) acerta o aliado mais perto dele (sozinho, ele mesmo)
          let alvoReal = d, credito = a;
          if (op.passivas && a.confuso && !g.z && !g.basico && g.power <= PODER_600) {
            const aliados = vivos(a.lado).filter((x) => x !== a);
            alvoReal = aliados.length ? aliados.reduce((m, x) => (dist(a, x) < dist(a, m) ? x : m)) : a;
            credito = a.confuso; a.confuso = null;
            ev.push({ t, k: 'confuso', l: a.lado, i: a.i, al: alvoReal.lado, ai: alvoReal.i });
          }
          if (op.passivas && alvoReal.dig && !g.z && g.power >= PODER_600) {
            // Dig: desvia do próximo golpe de 600
            alvoReal.dig = false;
            ev.push({ t, k: 'esquiva', l: a.lado, i: a.i, al: alvoReal.lado, ai: alvoReal.i, nome: g.nome });
          } else {
            const ef = efetividade(tipo, alvoReal.tipos);
            const base = nota(a, alvoReal, g, tipo, t);
            const mult = op.passivas ? Math.max(PISO_MULT, 1 + a.bonusDano + (a.intimidado && alvoReal.lado !== a.lado ? PASSIVAS.intimidate.dano : 0) + (t < alvoReal.congeladoAte ? PASSIVAS.freeze.danoRecebido : 0)) : 1;
            const dano = ef === 0 ? 0 : Math.max(1, Math.floor(base * (0.85 + sorte() * 0.15) * mult));
            const tirou = ferir(alvoReal, dano, credito, t);
            credito.dano += tirou;
            ev.push({ t, k: 'golpe', l: a.lado, i: a.i, al: alvoReal.lado, ai: alvoReal.i, nome: g.nome, tipo, dano: tirou, hp: alvoReal.hp, ef: Math.round(ef * 100), z: !!g.z, inv: !!g.basico });
            // Rocky Helmet: devolve 20% do dano de cada golpe a quem bateu
            if (op.passivas && alvoReal.devolve && alvoReal.lado !== a.lado && a.hp > 0 && tirou > 0) danoDePassiva(alvoReal, a, tirou * alvoReal.devolve, 'rocky_helmet', t);
          }
        }
        if (fechouCiclo && a.hp > 0) {
          if (a.pas && a.pas.id === 'recover') a.recoverPronto = true;
          disparar(a, a.alvo, t);
        }
      }
      const v0 = vivos(0).length, v1 = vivos(1).length;
      if (!v0 || !v1) { vencedor = v0 ? 0 : v1 ? 1 : -1; break; }
      t += TICK;
    }
    if (t > op.tMax) {
      // passou do tempo: ganha quem tem mais vida, em proporção
      const pv = (lado) => U.filter((x) => x.lado === lado).reduce((s, x) => s + x.hp / x.vida, 0);
      vencedor = pv(0) === pv(1) ? -1 : pv(0) > pv(1) ? 0 : 1;
    }
    return {
      vencedor, ms: Math.min(t, op.tMax), eventos: ev, passos,
      unidades: U.map((u) => {
        const ini = noMapa(entrada[u.lado][u.i].casa, u.lado);
        return { lado: u.lado, i: u.i, nome: u.nome, vida: u.vida, hp: u.hp, alc: u.alc, cx: ini.cx, cy: ini.cy, passiva: u.pas ? u.pas.id : null,
          dano: u.dano, recebido: u.recebido, danoPas: u.danoPas, cura: u.cura, abates: u.abates, golpes: u.nGolpes, caiuEm: u.caiuEm };
      }),
    };
  }

  // stats que não se sabem ao certo: ataque e defesa sorteados em volta da estimativa (normal no logaritmo; r() dá de 0 a 1)
  function incerto(stats, desvio, r) {
    if (!(desvio > 0)) return stats;
    const f = () => Math.exp(desvio * Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()));
    return { ...stats, atk: stats.atk * f(), def: stats.def * f(), spAtk: stats.spAtk * f(), spDef: stats.spDef * f() };
  }

  // o que não se sabe do adversário, sorteado a cada luta como aparece nas lutas reais: o IV de Speed, que dá o ritmo (750 ms em 73%;
  // destes, Investida a cada 1,75 s em 60%), o Z-Move de quem não se viu usar (4 em 10, do 1º tipo dele) e os stats. O tracker mostra no máximo a
  // vida: ataque e defesa são estimados, e sorteá-los em volta da estimativa deixa a chance menos exagerada do que tomá-los por certos
  // (Brier de 0,218 para 0,203 nas 717 lutas de dezembro, com o acerto em ~71%). Sem a vida, a força inteira também varia, como de um pokémon para outro no Ranqueado.
  const Z_ADV = 0.4, DESVIO_STATS = 0.4, DESVIO_FORCA = { comum: 0.14, shiny: 0.23 };
  function variarAdversario(ent, k) {
    let s = ((k + 1) * 2654435761) >>> 0;
    const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    // incerto: do tracker e no seu lado (o time de outro jogador). exato: a ficha da conta posta no lado de cima (a busca das casas do adversário)
    return ent.map((time, lado) => time.map((u) => {
      if (u.fora || (lado === 0 ? !u.incerto : u.exato)) return u;
      const rapido = r() < 0.73;
      const z = u.z || (r() < (u.zChance ?? Z_ADV) ? { tipo: u.tipos[0], fisico: u.stats.atk > u.stats.spAtk } : null);
      let stats = u.stats;
      if (!u.nivelado) {
        if (!u.vida) {
          const f = Math.exp((u.shiny ? DESVIO_FORCA.shiny : DESVIO_FORCA.comum) * Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()));
          stats = Object.fromEntries(Object.entries(stats).map(([c, v]) => [c, v * f]));
        }
        stats = incerto(stats, DESVIO_STATS, r);
      }
      return { ...u, z, stats, intervalo: rapido ? 750 : 1000, investidaMs: rapido && r() < 0.6 ? 1750 : 2000 };
    }));
  }

  // muitas lutas com sorteios diferentes: chance de vitória, dano médio e quem cai primeiro; guarda uma luta de cada desfecho para o replay.
  // opcoes.de: o número da primeira luta. Dividir em pedaços e juntar (juntar) dá o mesmo resultado que rodar tudo de uma vez.
  function estimar(entrada, opcoes = {}) {
    const n = Math.max(1, Math.min(10000, opcoes.vezes || 200));
    const de = opcoes.de || 0;
    const seed0 = opcoes.seed == null ? 12345 : opcoes.seed;
    const variar = opcoes.variar === true ? variarAdversario : opcoes.variar;
    const res = { de, vezes: n, vitorias: [0, 0], empates: 0, msMedio: 0, unidades: entrada.map((t) => t.map(() => ({ dano: 0, recebido: 0, danoPas: 0, cura: 0, caiu: 0, abates: 0 }))), primeiro: entrada.map((t) => t.map(() => 0)), primeiroLado: entrada.map((t) => t.map(() => 0)), exemplos: {} };
    for (let k = de; k < de + n; k++) {
      const r = simular(variar ? variar(entrada, k) : entrada, { ...opcoes, seed: seed0 + k * 7919 });
      if (r.vencedor < 0) res.empates++; else res.vitorias[r.vencedor]++;
      res.msMedio += r.ms / n;
      let prim = null;
      const primLado = [null, null];   // o primeiro a cair de cada lado
      for (const u of r.unidades) {
        const x = res.unidades[u.lado][u.i];
        x.dano += u.dano / n; x.recebido += u.recebido / n; x.danoPas += u.danoPas / n; x.cura += u.cura / n; x.abates += u.abates / n;
        if (u.caiuEm != null) { x.caiu += 1 / n; if (!prim || u.caiuEm < prim.caiuEm) prim = u; if (!primLado[u.lado] || u.caiuEm < primLado[u.lado].caiuEm) primLado[u.lado] = u; }
      }
      if (prim) res.primeiro[prim.lado][prim.i] += 1 / n;
      for (const u of primLado) if (u) res.primeiroLado[u.lado][u.i] += 1 / n;
      if (!opcoes.leve && !res.exemplos[r.vencedor]) res.exemplos[r.vencedor] = r;
    }
    return fechar(res);
  }
  function fechar(res) {
    res.chance = [res.vitorias[0] / res.vezes, res.vitorias[1] / res.vezes];
    // a luta de exemplo: uma com o desfecho mais comum
    const mais = res.vitorias[0] >= res.vitorias[1] ? 0 : 1;
    res.exemplo = res.exemplos[mais] || res.exemplos[1 - mais] || res.exemplos[-1] || null;
    return res;
  }
  // os pedaços de uma mesma conta (estimar com "de" diferente) num resultado só
  function juntar(partes) {
    const ps = partes.slice().sort((a, b) => a.de - b.de);
    const n = ps.reduce((s, p) => s + p.vezes, 0);
    const soma = (f) => ps.reduce((s, p) => s + f(p) * p.vezes, 0) / n;
    const total = (f) => ps.reduce((s, p) => s + f(p), 0);
    return fechar({
      de: ps[0].de, vezes: n, vitorias: [0, 1].map((l) => total((p) => p.vitorias[l])), empates: total((p) => p.empates), msMedio: soma((p) => p.msMedio),
      unidades: ps[0].unidades.map((t, l) => t.map((u, i) => Object.fromEntries(Object.keys(u).map((c) => [c, soma((p) => p.unidades[l][i][c])])))),
      primeiro: ps[0].primeiro.map((t, l) => t.map((_, i) => soma((p) => p.primeiro[l][i]))),
      primeiroLado: ps[0].primeiroLado.map((t, l) => t.map((_, i) => soma((p) => p.primeiroLado[l][i]))),
      exemplos: ps.reduce((o, p) => ({ ...p.exemplos, ...o }), {}),
    });
  }
  // a margem da simulação (95%, Wilson), em fração: quanto o número ainda pode mudar só pelo sorteio
  const margem = (p, n) => { const z = 1.96, q = z * z / n; return (z * Math.sqrt((p * (1 - p)) / n + q / (4 * n))) / (1 + q); };

  // a tabela de tipos em dados puros (vai para o pvp-worker.js) e de volta para função
  const tabelaPura = (f, tipos) => Object.fromEntries(tipos.map((a) => [a, Object.fromEntries(tipos.map((d) => [d, f(a, [d])]))]));
  const tabelaDe = (m) => (tipo, defs) => defs.reduce((x, d) => x * ((m[tipo] && m[tipo][d]) ?? 1), 1);

  const API = { CASAS, PISO, noMapa, casasDoJogo, nivelDeArena, nivelReal, vidaNoTabuleiro, efetividade, cdComSpeed, reforcosDe, incerto, variarAdversario, DESVIO_STATS, simular, estimar, juntar, margem, tabelaPura, tabelaDe, PASSIVAS, usarTabela: (f) => { tabela = f; }, PADRAO };
  if (typeof module === 'object' && module.exports) module.exports = API;
  else root.PvpLuta = API;
})(typeof window !== 'undefined' ? window : globalThis);
