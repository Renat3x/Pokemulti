// Teste da base embutida contra números da Wiki e da Pokedex do jogo de 22/12/2026: captura por estágio, XP, ouro, lendários, hunts e chefes.
// Uso: node --test ferramentas/testes/base-wiki.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const window = {};
for (const f of ['data/species.js', 'data/evolution.js', 'data/market-hunts.js', 'data/sprite-formas.js', 'wiki-regras.js']) new Function('window', fs.readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8'))(window);
const W = window.PokeWiki;
const ESP = new Map(window.POKE_DATA.map((r) => [r[0], r]));

test('captura com Beast Ball pelo estágio, inclusive nas formas regionais', () => {
  const certo = { 1: 2.93, 83: 1.88, 122: 1.88, 439: 2.93, 5122: 2.35, 211: 1.88, 6211: 2.35, 264: 2.35, 5264: 2.35, 862: 1.88, 746: 2.35, 8746: 1.88, 963: 2.93, 964: 2.35, 4074: 2.93, 2026: 1.88, 11351: 1.88 };
  for (const [id, pct] of Object.entries(certo)) assert.equal(Number((W.chanceCaptura(W.degrauCaptura(Number(id)), 8) * 100).toFixed(2)), pct, `#${id}`);
});

test('XP e ouro do abate pelo nível', () => {
  // a Torre Eterna paga 5× o selvagem do mesmo nível
  for (const [nv, torre] of [[20, 1240], [400, 230020], [3920, 3988385], [14700, 20813080]]) assert.equal(W.xpPorAbate(nv) * 5, torre, `nível ${nv}`);
  for (const [nv, total, boost] of [[1, 41, 43], [100, 658, 692], [1000, 2624, 2761], [5000, 6900, 7260], [25000, 18142, 19088], [160300, 31681, 38043]]) {
    assert.equal(W.ouroPorAbate(nv).total, total, `nível ${nv}`);
    assert.equal(W.ouroPorAbate(nv, 1.4).total, boost, `nível ${nv} com Loot Boost`);
  }
});

test('hunts: espécie conhecida, sem lendário e sem repetição', () => {
  const H = window.MERCADO_HUNTS;
  assert.equal(new Set(H.map((h) => h.pid)).size, H.length);
  for (const h of H) { assert.ok(ESP.has(h.pid) && h.lvl > 0, h.nome); assert.ok(!W.ehLendario(h.pid), h.nome); }
  for (const n of ['galarian-articuno', 'black-kyurem', 'giratina-origin', 'mewtwo-mega-x']) assert.ok(W.ehLendario(n), n);
});

test('chefes: três por região e o prêmio de 22/12/2026', () => {
  const B = window.MERCADO_BOSSES, hoje = Date.parse('2026-12-22T15:00:00Z');
  assert.equal(B.length, 27);
  assert.deepEqual(B.slice(0, 3).map((b) => [b.n, W.premioDoChefe(b.posicao, hoje)]), [['Articuno', 'mega'], ['Moltres', 'tickets'], ['Zapdos', 'tm']]);
});
