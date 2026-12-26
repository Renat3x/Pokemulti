// Teste do tempo para o nível (mercado-nivel.js) e das Gemas em reais (mercado-reais.js).
// Uso: node --test ferramentas/testes/mercado-nivel-reais.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const raiz = { __PIM_TESTE__: true };
for (const f of ['mercado-nivel.js', 'mercado-reais.js']) new Function('window', fs.readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8'))(raiz);
const N = raiz.__PIM_NIVEL__, R = raiz.__PIM_REAIS__;

test('curva de XP do jogo e a volta dela', () => {
  assert.deepEqual([1, 2, 100, 3000].map(N.xpDe), [0, 100, 15694800, 449100849800]);
  for (const L of [1, 2, 50, 999, 25000, 99999]) { assert.equal(N.nivelDe(N.xpDe(L)), L); if (L > 1) assert.equal(N.nivelDe(N.xpDe(L) - 1), L - 1); }
});

test('quanto falta e em quanto tempo', () => {
  const r = N.calcular({ level: 100, xp: N.xpDe(100) + 1000 }, 101, 10000);
  assert.equal(r.falta, N.xpDe(101) - N.xpDe(100) - 1000);
  assert.equal(r.horas, r.falta / 10000);
  assert.equal(r.em24h, N.nivelDe(N.xpDe(100) + 1000 + 240000));
  // sem XP informado, conta do começo do nível; sem ritmo, não inventa tempo
  assert.equal(N.calcular({ level: 100, xp: 0 }, 101, 0).falta, N.xpDe(101) - N.xpDe(100));
  assert.equal(N.calcular({ level: 100, xp: 0 }, 101, 0).horas, null);
});

test('texto do tempo', () => {
  assert.deepEqual([0.1, 1, 5.5, 47, 49, 24 * 80, null].map(N.tempo), ['6 min', '1 h', '5 h 30 min', '47 h', '2 dias 1 h', '80 dias', '—']);
});

test('Gemas em reais', () => {
  assert.ok(Math.abs(R.emReais(1000, { usd: 0.01, dolar: 5.6568 }) - 56.568) < 1e-9);
  assert.equal(R.emReais(500, { manual: 50, usd: 0.01, dolar: 5 }), 25);
  assert.equal(R.emReais(500, { usd: 0.01, dolar: 0 }), null);
  assert.deepEqual(['56,57', '1.234,50', '56.57', 'R$ 60', '', 'abc'].map(R.lerValor), [56.57, 1234.5, 56.57, 60, 0, 0]);
});

test('comissão de pokémon em Gemas por faixas', () => {
  const src = fs.readFileSync(new URL('../../mercado.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const i = src.indexOf('  function taxaPokemonGema'), taxa = new Function(`${src.slice(i, src.indexOf('  window.Mercado = {'))} return taxaPokemonGema;`)();
  assert.deepEqual([0, 1, 100, 500, 920, 5000, 10000].map(taxa), [0, 1, 13, 65, 107, 515, 890]);
});
