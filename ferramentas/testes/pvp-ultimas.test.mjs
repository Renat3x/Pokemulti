// Teste da leitura das últimas lutas (pvp-ultimas.js). Uso: node --test ferramentas/testes/pvp-ultimas.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const window = {};
new Function('window', 'module', fs.readFileSync(new URL('../../pvp-ultimas.js', import.meta.url), 'utf8'))(window, undefined);
const U = window.PvpUltimas;
const p = (id, nome) => ({ id, nome, shiny: false, hp: 100 });
const A = p(1, 'A'), B = p(2, 'B'), X = p(8, 'X'), Y = p(9, 'Y');
const luta = (venci, golpes, eu = [A, B]) => ({ venci, eu, ele: [X, Y], golpes });
const LUTAS = [
  luta(false, [[100, 1, 0, 1, 'g', 'fire', 100, 0, 100], [150, 1, 0, 1, 'g', 'fire', 5, 0, 100], [200, 1, 1, 0, 'g', 'fire', 50, 0, 100], [300, 0, 0, 0, 'g', 'fire', 40, 60, 100]]),
  luta(false, [[100, 1, 0, 1, 'g', 'fire', 100, 0, 100], [200, 1, 0, 0, 'g', 'fire', 100, 0, 100]]),
  luta(true, [[100, 1, 1, 0, 'g', 'fire', 999, 0, 100], [200, 0, 1, 0, 'g', 'fire', 60, 0, 100]], [B, A]),
];
test('conta vitórias, o primeiro a cair nas derrotas e quem mais causou dano nelas', () => {
  const d = U.diagnostico(LUTAS);
  assert.deepEqual([d.total, d.vitorias, d.derrotas], [3, 1, 2]);
  assert.deepEqual([d.primeiro.nome, d.primeiro.primeiro], ['B', 2]);
  assert.deepEqual(d.ameacas.map((x) => [x.nome, x.dano, x.derrotas]), [['X', 305, 2], ['Y', 50, 2]]);   // o dano da vitória fica de fora
  assert.equal(d.meus.find((x) => x.nome === 'B').caiu, 3);   // o golpe em quem já caiu não conta de novo; na vitória, o alvo 0 é o B
});
test('só vitórias: sem ameaça nem primeiro a cair', () => { const d = U.diagnostico([LUTAS[2]]); assert.deepEqual([d.ameacas.length, d.primeiro, d.derrotas], [0, null, 0]); });
test('o time mais usado não depende da ordem dos pokémon', () => { assert.equal(U.timeUsado([...LUTAS, luta(true, [], [X])]).n, 3); });
test('acerta com ×2 usa só golpe do tipo da espécie', () => {
  const g = [{ tipo: 'fire', power: 90 }, { tipo: 'ice', power: 90 }, { tipo: 'normal', power: 0 }];
  const r = U.acerta(g, ['fire'], [X, Y], (id) => (id === 8 ? ['grass'] : ['dragon']), (t, d) => ((t === 'fire' && d[0] === 'grass') || (t === 'ice' && d[0] === 'dragon') ? 2 : 1));
  assert.deepEqual(r.map((x) => x.nome), ['X']);
});
test('subir de nível: o mesmo XP para todos, pela curva do jogo, com os stats na proporção do nível de arena', () => {
  assert.equal(U.xpDe(100), (50 / 3) * (1e6 - 6e4 + 1700 - 12));
  assert.equal(U.nivelComXp(3000, U.xpDe(3500) - U.xpDe(3000)), 3500);
  assert.equal(U.nivelComXp(3000, U.xpDe(3500) - U.xpDe(3000) - 1), 3499);
  const arena = (n) => n / 10, u = (nivelReal) => ({ nivelReal, nivel: nivelReal / 10, stats: { hp: nivelReal, atk: 100 } });
  const s = U.subindo([u(1000), u(3000), u(5000)], arena);
  assert.deepEqual([s.deReferencia, s.opcoes[1].para], [3000, 3500]);
  assert.ok(s.opcoes[0].para - 1000 > 500 && s.opcoes[2].para - 5000 < 500);
  for (const o of s.opcoes) { assert.ok(U.xpDe(o.para) - U.xpDe(o.de) <= s.xp && U.xpDe(o.para + 1) - U.xpDe(o.de) > s.xp); assert.equal(o.unidade.stats.hp, o.para); }
});
