// Teste de acerto do motor da luta (pvp-luta.js): refaz cada luta do tracker no motor muitas vezes e compara quem ele dá como
// favorito com quem ganhou de verdade.
// O tracker dá o time, o nível e a vida de cada pokémon e os golpes da luta; NÃO dá as casas (o teste usa o Auto-posicionar) nem os
// stats (vêm da vida no tabuleiro, com IV e qualidade médios). Por isso há três medidas:
//   estimado      os dois lados com stats tirados da vida (o pior caso)
//   seu lado      o lado do jogador com os stats acertados pelos golpes da luta (o caso do app: os seus stats o app sabe)
//   os dois       os dois lados acertados (o que sobra é a regra do motor e as casas)
// As lutas são divididas entre vários núcleos (até 8, e no máximo metade dos do computador); o resultado não muda com a divisão.
// Passivas: ligadas nas lutas do Ranqueado desde 29/11/2026, quando passaram a valer nele.
// Para comparar regras: node validar.mjs lutas.json 40 '{"agora":{},"passo 500":{"passoMs":500}}' (opções do PADRAO do motor; a 1ª é a
// referência, e a diferença sai luta a luta, com o erro dela).
// Uso: node validar.mjs [lutas.json] [vezes]   (antes: node catalogo.mjs e node baixar.mjs)
import fs from 'node:fs';
import os from 'node:os';
import { createRequire } from 'node:module';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
const require = createRequire(import.meta.url);
const raiz = new URL('../../', import.meta.url);
const dados = new URL('./dados/', import.meta.url);
const [arq = 'lutas.json', vezesTxt = '40', regrasTxt = ''] = (isMainThread ? process.argv.slice(2) : workerData.args);
const VEZES = Number(vezesTxt) || 40;
const PL = require(new URL('pvp-luta.js', raiz).pathname.replace(/^\/(\w:)/, '$1'));
const oraculo = require('./oraculo.cjs');
const w = {};
new Function('window', fs.readFileSync(new URL('wiki-regras.js', raiz), 'utf8'))(w);
PL.usarTabela((t, defs) => w.PokeWiki.efetividade(t, defs));
const C = JSON.parse(fs.readFileSync(new URL('catalogo.json', dados), 'utf8'));
const E = new Map(C.especies.map((e) => [e[0], e]));
const LUTAS = JSON.parse(fs.readFileSync(new URL(arq, dados), 'utf8'));

// o adversário pelo que o tracker mostra: a vida no tabuleiro (18 × o HP no nível de arena) e os stats-base da espécie
const IV = 28, Q = 0.941;   // IV médio por stat e qualidade^-0,15 (a qualidade pesa 0,95 no HP e 0,8 nos outros)
function time(d, lado) {
  const pks = lado ? d.ele.pks : d.eu.pks;
  const z = new Map();
  for (const g of d.golpes) if (g[1] === lado) { const n = d.tabelaGolpes[g[4]]; if (/^(Z-|TM )/.test(n.nome)) z.set(g[2], { tipo: n.tipo.toLowerCase(), inicial: /^TM/.test(n.nome) }); }
  const us = pks.map((pk, i) => {
    const e = E.get(pk.id);
    const b = e[3];
    const hp = pk.hp / 18;
    const st = (k) => Math.round(((b[k] + 2 * IV) / (b[0] + 2 * IV)) * hp * Q);
    const stats = { hp, atk: st(1), def: st(2), spAtk: st(3), spDef: st(4), speed: st(5) };
    return {
      nome: pk.nome, tipos: e[2], nivel: pk.nivel, nivelReal: PL.nivelReal(pk.nivel), passiva: e[7] || null, bst: e[8] || 0, stats, vida: pk.hp, alc: e[6], baseSpeed: b[5], ivSpeed: IV,
      golpes: e[4].map((a) => ({ nome: a[0], tipo: a[1], cat: a[2], power: a[3], cd: a[4], learn: a[5] })),
      z: z.has(i) ? { ...z.get(i), fisico: stats.atk > stats.spAtk } : null,
    };
  });
  const casas = PL.casasDoJogo(us.map((u) => u.alc));
  us.forEach((u, i) => { u.casa = casas[i]; });
  return us;
}
// o intervalo entre golpes (750 ms ou 1 s) e a recarga da Investida variam por pokémon e o tracker não diz o porquê: sorteados como
// aparecem nas lutas (73% com 750 ms; destes, 60% com a Investida a cada 1,75 s)
// desvio: quanto se sorteia de ataque e defesa nos lados que só se conhecem pela estimativa
const variarCom = (desvio, lados) => (ent, k) => {
  let s = (k * 2654435761) >>> 0;
  const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  return ent.map((t, l) => t.map((u) => { const rapido = r() < 0.73; return { ...u, stats: lados.includes(l) ? u.stats : PL.incerto(u.stats, desvio, r), intervalo: rapido ? 750 : 1000, investidaMs: rapido && r() < 0.6 ? 1750 : 2000 }; }));
};

const PASSIVAS_DESDE = Date.UTC(2026, 10, 29, 3, 0);
// uma luta -> { p: chance do lado 0, y: ganhou de verdade, base: o palpite "mais vida × ataque" acertou }
function umaLuta({ d }, lados, regras = {}) {
  let ent = [time(d, 0), time(d, 1)];
  const passivas = Date.parse(d.em) >= PASSIVAS_DESDE;
  // semVida: o adversário só com espécie, nível e shiny, na força típica do Ranqueado (o app sem o time vindo do tracker)
  if (regras.semVida) ent[1] = ent[1].map((u, i) => { const pk = d.ele.pks[i]; const f = (((E.get(pk.id)[3][0] + 56) * pk.nivel) / 100 * (pk.shiny ? 3.58 : 1.737) * (E.get(pk.id)[5] ? 2 : 1)) / u.stats.hp; return { ...u, vida: 0, stats: Object.fromEntries(Object.entries(u.stats).map(([c, v]) => [c, v * f])) }; });
  if (lados.length) ent = oraculo(d, ent, lados, passivas && regras.passivas !== false ? PL.reforcosDe(ent) : null);
  const est = PL.estimar(ent, { vezes: VEZES, variar: variarCom(regras.desvio ?? PL.DESVIO_STATS, lados), passivas, ...regras });
  const forca = (t) => t.reduce((s, u) => s + u.vida * Math.max(u.stats.atk, u.stats.spAtk), 0);
  const y = d.venci ? 1 : 0;
  return { p: est.chance[0] + est.empates / est.vezes / 2, y, base: (forca(ent[0]) > forca(ent[1])) === !!y };
}
function resumir(l) {
  let acerto = 0, brier = 0, base = 0;
  const conf = { forte: [0, 0], media: [0, 0], fraca: [0, 0] };
  for (const { p, y, base: b } of l) {
    const certo = p === 0.5 ? 0.5 : (p > 0.5) === !!y ? 1 : 0;
    acerto += certo; brier += (p - y) ** 2; if (b) base++;
    const c = Math.abs(p - 0.5) >= 0.4 ? 'forte' : Math.abs(p - 0.5) >= 0.2 ? 'media' : 'fraca';
    conf[c][0]++; conf[c][1] += certo;
  }
  const n = l.length;
  return { lutas: n, acerto: acerto / n, brier: brier / n, base: base / n, conf };
}
const valida = ({ d }) => [d.eu, d.ele].every((t) => t && t.pks.length && t.pks.every((p) => E.has(p.id) && p.hp > 0));
const BOAS = LUTAS.filter(valida);
const REGRAS = regrasTxt ? JSON.parse(regrasTxt) : null;
const MEDIDAS = REGRAS ? Object.entries(REGRAS).flatMap(([n, r]) => [[`${n} · seu lado`, [0], r], [`${n} · os dois`, [0, 1], r]]) : [['estimado', []], ['seu lado', [0]], ['os dois', [0, 1]]];
if (!isMainThread) {
  const { k, n } = workerData;
  parentPort.postMessage(MEDIDAS.map(([, lados, regras]) => BOAS.flatMap((l, i) => (i % n === k ? [[i, umaLuta(l, lados, regras)]] : []))));
} else {
  if (BOAS.length < LUTAS.length) console.log(`${LUTAS.length - BOAS.length} lutas de fora (espécie que o catálogo não tem)`);
  const n = Math.max(1, Math.min(8, os.availableParallelism() >> 1));
  const partes = await Promise.all(Array.from({ length: n }, (_, k) => new Promise((ok, erro) => {
    const t = new Worker(new URL(import.meta.url), { workerData: { args: [arq, vezesTxt, regrasTxt], k, n } });
    t.once('message', ok); t.once('error', erro);
  })));
  const pc = (x) => `${(x * 100).toFixed(1)}%`;
  const res = {}, listas = [];
  MEDIDAS.forEach(([nome], m) => {
    const lista = partes.flatMap((p) => p[m]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    const r = resumir(lista);
    res[nome] = r;
    if (REGRAS) {
      listas[m] = lista;
      const dif = lista.map((x, i) => (x.p - x.y) ** 2 - (listas[m % 2][i].p - x.y) ** 2);
      const md = dif.reduce((s, x) => s + x, 0) / dif.length;
      const ep = Math.sqrt(dif.reduce((s, x) => s + (x - md) ** 2, 0)) / dif.length;
      console.log(`${nome.padEnd(30)} acerto ${pc(r.acerto)}  Brier ${r.brier.toFixed(4)}  (${md > 0 ? '+' : ''}${md.toFixed(4)} ± ${(1.96 * ep).toFixed(4)})`);
      return;
    }
    console.log(`${nome.padEnd(9)} ${r.lutas} lutas: acertou o vencedor em ${pc(r.acerto)} (Brier ${r.brier.toFixed(3)}; o palpite "mais vida × ataque" acerta ${pc(r.base)})`);
    console.log(`          com certeza de 90%+: ${r.conf.forte[1]}/${r.conf.forte[0]} · 70–90%: ${r.conf.media[1]}/${r.conf.media[0]} · abaixo de 70%: ${r.conf.fraca[1]}/${r.conf.fraca[0]}`);
  });
  if (!REGRAS) fs.writeFileSync(new URL(`resultado-${arq}`, dados), JSON.stringify({ em: new Date().toISOString(), vezes: VEZES, ...res }, null, 1));
}
