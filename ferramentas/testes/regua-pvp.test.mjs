// Teste da régua de PvP da calculadora: faixas, papel pelos golpes da Pokedex e os dois Mega Charizard Y conferidos com o painel do jogo.
// Uso: node --test ferramentas/testes/regua-pvp.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const window = {};
for (const f of ['data/species.js', 'data/golpes-lado.js', 'calculator-regua.js']) new Function('window', fs.readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8'))(window);
const R = window.PvpRegua, KEYS = ['hp', 'atk', 'def', 'spatk', 'spdef', 'spd'];
// calcStats e as constantes vêm do próprio calculator.js
const src = fs.readFileSync(new URL('../../calculator.js', import.meta.url), 'utf8');
const calcStats = new Function(`${src.match(/const KEYS[^\n]+/)[0]}\n${src.match(/const EXP[^\n]+/)[0]}\n${src.match(/const POT =[^\n]+/)[0]}\n${src.match(/function calcStats[\s\S]+?\n}/)[0]}\nreturn calcStats;`)();
const obj = (l) => Object.fromEntries(KEYS.map((k, i) => [k, l[i]]));
const base = (id) => obj(window.POKE_DATA.find((r) => r[0] === id)[2]);
const papel = (id) => (R.ehDefesa(base(id)) ? 'defesa' : R.ladoDe(base(id), id).lado);

test('limites das faixas', () => {
  for (const [v, n] of [[449, 'Fraco'], [450, 'Aceitável'], [499, 'Aceitável'], [500, 'Bom'], [549, 'Bom'], [550, 'Excelente'], [2000, 'Excelente']]) assert.equal(R.faixa(v, false).faixa, n, v);
  for (const [v, n] of [[749, 'Fraco'], [750, 'Razoável'], [799, 'Razoável'], [800, 'Bom'], [849, 'Bom'], [850, 'Excelente'], [1200, 'Excelente']]) assert.equal(R.faixa(v, true).faixa, n, v);
});

test('papel: golpes da Pokedex e o maior stat-base', () => {
  for (const [id, p] of [[6, 'elemental'], [10034, 'fisico'], [10035, 'elemental'], [36, 'elemental'], [143, 'defesa'], [9, 'defesa'], [68, 'fisico']]) assert.equal(papel(id), p, `#${id}`);
  // ATK e Sp.ATK iguais: decidem os golpes
  assert.equal(R.ladoDe(base(26), 26).lado, 'elemental');
  assert.equal(R.statDoPapel('defesa', { hp: 400, def: 510, spdef: 480 }), 'def');
});

test('Mega Charizard Y do painel do jogo', () => {
  const refine = obj([0, 0, 0, 0, 0, 0]);
  const conferir = (iv, extra, certo) => { const st = calcStats({ base: base(10035), refine, iv: obj(iv), level: 100, legend: false, ...extra }); assert.deepEqual(KEYS.map((k) => st[k]), certo); return R.faixa(st.spatk, extra.shiny).faixa; };
  assert.equal(conferir([23, 30, 16, 30, 19, 17], { q: 1.8, pot: 5, shiny: false }, [433, 525, 352, 701, 490, 468]), 'Excelente');
  assert.equal(conferir([31, 18, 14, 31, 23, 29], { q: 1.111, pot: 4, shiny: true }, [580, 571, 432, 902, 657, 655]), 'Excelente');
});
