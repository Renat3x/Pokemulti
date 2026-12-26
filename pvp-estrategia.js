// Estratégias do PvP: procura as casas e as trocas que mais aumentam a chance no motor (pvp-luta.js). Não desenha nada e não fala com o jogo:
// recebe avaliar(tarefas), que roda as lutas em segundo plano (pvp-simular.js), e devolve números.
// As casas do adversário não aparecem no tracker: cada posição é testada contra várias formações prováveis dele, não contra uma só.
(function (root) {
  'use strict';
  const PL = root.PvpLuta || (typeof require === 'function' ? require('./pvp-luta.js') : null);
  // formações prováveis do adversário, além do Auto-posicionar do jogo: a ordem das casas por alcance
  const FORMACOES = [
    { 1: [2, 3, 1, 4, 0, 5], 2: [9, 10, 8, 11], 3: [17, 18, 16, 19], 4: [17, 18, 23, 24] },
    { 1: [9, 10, 8, 11, 7, 12], 2: [17, 18, 16, 19], 3: [23, 24, 22, 25], 4: [27, 28, 26, 29] },
    { 1: [0, 5, 6, 13, 1, 4], 2: [8, 11, 9, 10], 3: [23, 24, 17, 18], 4: [27, 28, 23, 24] },
  ];
  const casasPor = (time, listas) => {
    const usadas = new Set();
    return time.map((u) => { const a = Math.min(4, Math.max(1, u.alc || 1)); const c = [...listas[a], ...Array(30).keys()].find((x) => !usadas.has(x)); usadas.add(c); return c; });
  };
  const por = (time, casas) => time.map((u, i) => ({ ...u, casa: casas[i] }));
  // o adversário nas casas do tabuleiro e nas outras formações prováveis, sem repetir; aMais: quantas sorteadas juntar (sempre as mesmas)
  function cenariosDe(time, aMais = 0) {
    const r = rng(4242);
    const sorteada = () => { const s = new Set(); while (s.size < time.length) s.add(Math.floor(r() * 30)); return [...s]; };
    const todas = [time.map((u) => u.casa), PL.casasDoJogo(time.map((u) => u.alc)), ...FORMACOES.map((f) => casasPor(time, f)), ...Array.from({ length: aMais }, sorteada)];
    const vistos = new Set();
    return todas.filter((c) => { const k = c.join(); if (vistos.has(k)) return false; vistos.add(k); return true; }).map((c) => por(time, c));
  }

  function rng(seed) { let s = (seed >>> 0) || 1; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  // o que se guarda de cada opção testada, por cenário: lutas, vitórias (empate vale meia), quantas vezes cada um cai, e o 1º a cair dele
  const vazio = (n) => Array.from({ length: n }, () => ({ n: 0, v: 0, caiu: [], dano: [], alvo: [] }));
  function somar(c, r) {
    const s = (a, b) => b.map((x, i) => (a[i] || 0) + x * r.vezes);
    c.n += r.vezes; c.v += r.vitorias[0] + r.empates / 2;
    c.caiu = s(c.caiu, r.unidades[0].map((u) => u.caiu)); c.dano = s(c.dano, r.unidades[0].map((u) => u.dano + u.danoPas)); c.alvo = s(c.alvo, r.primeiroLado[1]);
  }
  // a média do terço de cenários em que você vai pior (um só seria quase todo sorteio)
  const piores = (l) => { const o = l.slice().sort((a, b) => a - b).slice(0, Math.max(1, Math.round(l.length / 3))); return o.reduce((s, x) => s + x, 0) / o.length; };
  // pesos: quanto cada cenário conta na chance (somam 1; sem eles, todos iguais). vr: a variância da chance com
  // pesos, somada cenário a cenário (as lutas são divididas entre eles, então a diferença entre um e outro não é sorteio)
  function resumo(cen, pesos) {
    const n = cen.reduce((s, c) => s + c.n, 0) || 1;
    const media = (k) => (cen[0][k] || []).map((_, i) => cen.reduce((s, c) => s + (c[k][i] || 0), 0) / n);
    const por = cen.map((c) => (c.n ? c.v / c.n : 0));
    return { n, ...(pesos ? { vr: cen.reduce((s, c, i) => { const q = (c.v + 1) / (c.n + 2); return s + (pesos[i] ** 2 * q * (1 - q)) / Math.max(1, c.n); }, 0) } : {}), chance: pesos ? por.reduce((s, x, i) => s + x * pesos[i], 0) : por.reduce((s, x) => s + x, 0) / por.length, pior: piores(por), caiu: media('caiu'), dano: media('dano'), alvo: media('alvo') };
  }
  // a nota de cada estratégia. Focar e proteger levam a chance em conta, para não trocar a luta inteira por um pokémon só
  function nota(r, est) {
    if (est.tipo === 'segura') return r.pior * 0.7 + r.chance * 0.3;
    if (est.tipo === 'alvo') return (r.alvo[est.i] || 0) * 0.6 + r.chance * 0.4;
    if (est.tipo === 'proteger') return (1 - (r.caiu[est.i] ?? 1)) * 0.6 + r.chance * 0.4;
    return r.chance;
  }

  // roda "vezes" lutas por cenário para cada opção; "de" separa os sorteios de cada etapa
  async function testar(ops, cenarios, vezes, de, x) {
    const tarefas = [];
    for (const o of ops) cenarios.forEach((c, k) => tarefas.push({ o, k, entrada: [o.time, c], opcoes: { vezes, de, seed: x.semente, passivas: x.passivas, variar: true, leve: true } }));
    const r = await x.avaliar(tarefas.map(({ entrada, opcoes }) => ({ entrada, opcoes })));
    if (!r) return false;
    tarefas.forEach((t, i) => somar(t.o.cen[t.k], r[i]));
    for (const o of ops) o.r = resumo(o.cen, x.pesos);
    x.lutas += tarefas.length * vezes;
    return true;
  }
  const ordenar = (l, est) => l.slice().sort((a, b) => nota(b.r, est) - nota(a.r, est));
  // as melhores que são de verdade outra posição: pelo menos 2 pokémon em casas diferentes (as vizinhas da melhor seriam quase a mesma)
  function diferentes(l, quantas) {
    const fica = [];
    for (const o of l) {
      if (fica.length >= quantas) break;
      const min = Math.min(2, o.casas.length);
      if (fica.every((f) => f.casas.filter((c, i) => c !== o.casas[i]).length >= min)) fica.push(o);
    }
    return fica;
  }
  const zerar = (o, n) => ({ ...o, cen: vazio(n), r: null });

  // Procura as casas do seu time. p: { time, cenarios (times adversários já nas casas), estrategia: { tipo, i }, passivas, limiteMs, avaliar,
  // semente, relogio, aoAndar(fração, melhor até agora), quantas (opcional: devolve também opcoes, as melhores posições diferentes entre si) }. Devolve { antes, depois, maior, casas, lutas } ou null (cancelada).
  // depois e antes saem de lutas novas, que não serviram para escolher: senão a melhor pareceria melhor do que é.
  // com quantas, as opções saem na ordem dessas lutas novas e depois é a primeira delas: entre opções dentro da margem, a ordem é quase sorteio.
  async function buscarPosicao(p) {
    const est = p.estrategia, rel = p.relogio || (() => Date.now()), t0 = rel(), limite = p.limiteMs || 10000;
    const x = { avaliar: p.avaliar, semente: p.semente || 1, passivas: p.passivas, pesos: p.pesos, lutas: 0 };
    const r = rng(x.semente), n = p.time.length, nc = p.cenarios.length;
    const vistos = new Set(), todos = [];
    const criar = (casas) => { const k = casas.join(); if (vistos.has(k)) return null; vistos.add(k); const o = { casas, time: por(p.time, casas), cen: vazio(nc), r: null }; todos.push(o); return o; };
    const sortear = () => { const s = new Set(); while (s.size < n) s.add(Math.floor(r() * 30)); return [...s]; };
    const vizinho = (casas) => {
      const c = casas.slice(), i = Math.floor(r() * n), nova = Math.floor(r() * 30), j = c.indexOf(nova);
      if (j >= 0) c[j] = c[i];
      c[i] = nova;
      return c;
    };
    const atual = criar(p.time.map((u) => u.casa));
    const ini = [atual, criar(PL.casasDoJogo(p.time.map((u) => u.alc))), ...FORMACOES.map((f) => criar(casasPor(p.time, f)))].filter(Boolean);
    for (let k = 0; k < 500 && ini.length < 48; k++) { const o = criar(sortear()); if (o) ini.push(o); }   // com 1 pokémon só há 30 posições: sem o limite, não acabava nunca
    const base = Math.max(2, Math.round(40 / nc));   // ~40 lutas por posição na primeira olhada
    const andar = (f) => { if (p.aoAndar) p.aoAndar(Math.min(1, f), ordenar(todos.filter((o) => o.r && o.r.n >= base * nc * 2), est)[0] || null); };
    if (!(await testar(ini, p.cenarios, base, 0, x))) return null;
    if (!(await testar(ordenar(ini, est).slice(0, 12), p.cenarios, base * 2, 1000, x))) return null;
    andar((rel() - t0) / limite);
    // melhora as melhores mexendo um pokémon por vez, até gastar 55% do tempo
    for (let volta = 0; volta < 60 && rel() - t0 < limite * 0.55; volta++) {
      const elite = ordenar(todos.filter((o) => o.r.n >= base * nc * 2), est).slice(0, 4);
      const novos = [];
      for (const e of elite) for (let k = 0; k < 7; k++) { const o = criar(vizinho(e.casas)); if (o) novos.push(o); }
      for (let k = 0; k < 4; k++) { const o = criar(sortear()); if (o) novos.push(o); }
      if (!novos.length) break;
      if (!(await testar(novos, p.cenarios, base, 0, x))) return null;
      if (!(await testar(ordenar(novos, est).slice(0, 8), p.cenarios, base * 2, 1000, x))) return null;
      andar((rel() - t0) / limite);
    }
    const prontos = todos.filter((o) => o.r.n >= base * nc * 2);
    const maior = { tipo: 'maior' };
    const outras = p.quantas > 1 ? (l, n) => diferentes(l.filter((o) => o !== atual), n) : (l, n) => l.slice(0, n);
    const fin = [...new Set([atual, ...outras(ordenar(prontos, est), p.quantas > 1 ? p.quantas + 3 : 6), ...(est.tipo === 'maior' || est.tipo === 'ranking' ? [] : ordenar(prontos, maior).slice(0, 3))])].map((o) => zerar(o, nc));
    // o tempo que sobra, pela velocidade medida até aqui: metade para escolher entre as finalistas, metade para conferir
    const porMs = x.lutas / Math.max(1, rel() - t0);
    const sobra = Math.max(limite * 0.2, limite * 0.92 - (rel() - t0)) * porMs;
    const nf = Math.max(10, Math.min(400, Math.floor(sobra / 2 / fin.length / nc)));
    if (!(await testar(fin, p.cenarios, nf, 100000, x))) return null;
    andar(0.85);
    const escolha = ordenar(fin, est)[0], melhorChance = ordenar(fin, maior)[0];
    const lista = p.quantas > 1 ? outras(ordenar(fin, est), p.quantas) : [escolha];
    const conf = [...new Map([...lista, melhorChance, { ...atual }].map((o) => [o.casas.join(), zerar(o, nc)])).values()];
    const nk = Math.max(20, Math.min(1000, Math.floor(sobra / 2 / conf.length / nc)));
    if (!(await testar(conf, p.cenarios, nk, 200000, x))) return null;
    const acha = (o) => conf.find((c) => c.casas.join() === o.casas.join());
    // a escolhida que não se confirma nas lutas novas não é sugerida: fica a de agora
    const antes = acha(atual), opcoes = ordenar(lista.map(acha), est), prim = opcoes[0];
    const depois = nota(prim.r, est) > nota(antes.r, est) ? prim : antes;
    if (p.aoAndar) p.aoAndar(1, null);
    return { antes, depois, maior: p.quantas > 1 ? ordenar(conf, maior)[0] : acha(melhorChance), lutas: x.lutas, ...(p.quantas > 1 ? { opcoes } : {}) };
  }

  // Testa trocas: opcoes = [{ i (quem sai), unidade (quem entra), ...o que a tela quiser }]. Quem entra fica na casa de quem saiu ou na
  // primeira livre do alcance dele, o que for melhor. Devolve { base, trocas: [{ opcao, casa, r }] } com as 5 melhores, conferidas em lutas novas.
  async function buscarTrocas(p) {
    const rel = p.relogio || (() => Date.now()), t0 = rel(), limite = p.limiteMs || 10000, est = { tipo: 'maior' };
    const x = { avaliar: p.avaliar, semente: p.semente || 1, passivas: p.passivas, lutas: 0 };
    const nc = p.cenarios.length;
    const livre = (time, i, u) => { const pedidas = time.map((y, k) => (k === i ? null : y.casa)); return PL.casasDoJogo(time.map((y, k) => (k === i ? u.alc : y.alc)), pedidas)[i]; };
    let ops = [];
    for (const o of p.opcoes) {
      const casas = new Set([p.time[o.i].casa, livre(p.time, o.i, o.unidade)]);
      for (const casa of casas) ops.push({ opcao: o, casa, time: p.time.map((u, k) => (k === o.i ? { ...o.unidade, casa } : u)), cen: vazio(nc), r: null });
    }
    if (!ops.length) return { base: null, trocas: [], lutas: 0 };
    let vezes = Math.max(nc > 12 ? 1 : 2, Math.round(16 / nc)), de = 0;   // com muitos adversários, uma luta contra cada já dá a primeira olhada
    while (ops.length > 8) {
      if (!(await testar(ops, p.cenarios, vezes, de, x))) return null;
      if (p.aoAndar) p.aoAndar(Math.min(0.8, (rel() - t0) / limite + 0.1));
      de += vezes; vezes = Math.min(vezes * 2, 200);
      ops = ordenar(ops, est).slice(0, Math.max(8, Math.ceil(ops.length / 3)));
    }
    if (!(await testar(ops, p.cenarios, vezes, de, x))) return null;
    // a mesma troca em duas casas: fica a melhor
    const unicas = [];
    for (const o of ordenar(ops, est)) if (!unicas.some((u) => u.opcao === o.opcao)) unicas.push(o);
    const base = { time: p.time, cen: vazio(nc), r: null };
    const fin = [base, ...unicas.slice(0, 5).map((o) => zerar(o, nc))];
    const porMs = x.lutas / Math.max(1, rel() - t0);
    const nk = Math.max(30, Math.min(600, Math.floor((Math.max(limite * 0.25, limite * 0.9 - (rel() - t0)) * porMs) / fin.length / nc)));
    if (!(await testar(fin, p.cenarios, nk, 200000, x))) return null;
    if (p.aoAndar) p.aoAndar(1);
    return { base, trocas: ordenar(fin.slice(1), est), lutas: x.lutas };
  }
  // Compara o time de agora com versões dele (opcoes = [{ unidade, i, ... }], uma troca de ficha na mesma casa), todas nas mesmas lutas.
  // Devolve { base, opcoes: [{ opcao, r }] da melhor para a pior, lutas } ou null (cancelada).
  async function compararFichas(p) {
    const rel = p.relogio || (() => Date.now()), t0 = rel(), limite = p.limiteMs || 5000, nc = p.cenarios.length;
    const x = { avaliar: p.avaliar, semente: p.semente || 1, passivas: p.passivas, lutas: 0 };
    const base = { time: p.time, cen: vazio(nc), r: null };
    const ops = p.opcoes.map((o) => ({ opcao: o, time: p.time.map((u, k) => (k === o.i ? { ...o.unidade, casa: u.casa } : u)), cen: vazio(nc), r: null }));
    const vezes = Math.max(4, Math.round(200 / nc));
    for (let de = 0, volta = 0; volta < 20 && (volta < 2 || rel() - t0 < limite); volta++, de += vezes) {
      if (!(await testar([base, ...ops], p.cenarios, vezes, de, x))) return null;
      if (p.aoAndar) p.aoAndar(Math.min(1, (rel() - t0) / limite));
    }
    return { base, opcoes: ordenar(ops, { tipo: 'maior' }), lutas: x.lutas };
  }
  // O seu time, como está, contra vários adversários ({ nome, time, ... }), cada um nas formações prováveis dele. Devolve
  // { contra: [{ ...adversário, r, n }] do mais difícil para o mais fácil, geral (a média deles, todos com o mesmo peso), lutas } ou null (cancelada)
  async function enfrentar(p) {
    const vezes = p.vezes || 1000, contra = [];
    let lutas = 0;
    for (let k = 0; k < p.adversarios.length; k += 4) {
      const lote = p.adversarios.slice(k, k + 4).map((a) => ({ a, cen: cenariosDe(a.time) }));
      const tarefas = lote.flatMap(({ cen }, i) => cen.map((c, j) => { const n = Math.ceil(vezes / cen.length); return { i, entrada: [p.time, c], opcoes: { vezes: n, de: j * n, seed: 1 + (p.semente || 0), passivas: p.passivas, variar: true, leve: true } }; }));
      const r = await p.avaliar(tarefas.map(({ entrada, opcoes }) => ({ entrada, opcoes })));
      if (!r) return null;
      lote.forEach(({ a }, i) => {
        const j = PL.juntar(r.filter((_, t) => tarefas[t].i === i));
        lutas += j.vezes;
        contra.push({ ...a, n: j.vezes, r: { chance: (j.vitorias[0] + j.empates / 2) / j.vezes, unidades: j.unidades[0].map((u, x) => ({ dano: u.dano + u.danoPas, recebido: u.recebido, caiu: u.caiu, abates: u.abates, primeiro: j.primeiroLado[0][x] })) } });
      });
      if (p.aoAndar) p.aoAndar(Math.min(1, contra.length / p.adversarios.length));
    }
    const m = (f) => contra.reduce((s, c) => s + f(c.r), 0) / (contra.length || 1);
    const geral = { chance: m((r) => r.chance), unidades: p.time.map((_, i) => Object.fromEntries(['dano', 'recebido', 'caiu', 'abates', 'primeiro'].map((c) => [c, m((r) => r.unidades[i][c])]))) };
    return { contra: contra.sort((a, b) => a.r.chance - b.r.chance), geral, lutas };
  }
  // a margem (95%) da diferença entre duas chances medidas com n lutas cada
  const variancia = (x) => x.vr ?? (x.chance * (1 - x.chance)) / x.n;
  const margemDif = (a, b) => 1.96 * Math.sqrt(variancia(a) + variancia(b));

  const API = { cenariosDe, buscarPosicao, buscarTrocas, compararFichas, enfrentar, margemDif, nota, resumo };
  if (typeof module === 'object' && module.exports) module.exports = API;
  root.PvpEstrategia = API;
})(typeof window !== 'undefined' ? window : globalThis);
