// Teste das faixas mín./máx. das metas de pokémon (mercado.js): decidem quando o app avisa.
// Uso: node --test ferramentas/testes/metas-faixas.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// tudo vive dentro do IIFE da página (que precisa do DOM): o teste tira só o texto das funções.
const src = fs.readFileSync(new URL('../../mercado.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const trecho = (ini, fim) => { const a = src.indexOf(ini), b = src.indexOf(fim, a); assert.ok(a >= 0 && b > a, `${ini} não foi achado em mercado.js`); return src.slice(a, b); };
const { metaValida, casa, lerFaixas } = new Function(`const fmt = String;
  ${trecho('  const num = ', '  function carregar()')}
  ${trecho('  const ehOutland', '  // relógio do servidor')}
  ${trecho('  function lerFaixas', '  function adicionar')}
  return { metaValida, casa, lerFaixas };`)();

const meta = (extra) => metaValida({ tipo: 'pokemon', moeda: 'gold', max: 1000, ...extra });
const oferta = (extra) => ({ moeda: 'gold', preco: 500, poke: 'Charizard', especie: 6, level: 150, potencia: 2, q: 1.2, nota: 4.5, bst: 534, ivs: { hp: 30, atk: 10, def: 10, spAtk: 10, spDef: 10, speed: 32 }, ...extra });

test('nível: mínimo, máximo e os dois, com as pontas incluídas', () => {
  const m = meta({ faixas: { nivel: [100, 200] } });
  for (const [level, ok] of [[99, false], [100, true], [200, true], [201, false]]) assert.equal(casa(m, oferta({ level })), ok, `nível ${level}`);
  assert.equal(casa(meta({ faixas: { nivel: [100, null] } }), oferta({ level: 9999 })), true);
  assert.equal(casa(meta({ faixas: { nivel: [null, 100] } }), oferta({ level: 101 })), false);
});

test('cada faixa confere o seu dado, e sem o dado não avisa', () => {
  const certas = { pot: [2, 2], q: [1.1, 1.3], nota: [4, 5], bst: [500, 600], hp: [30, null], speed: [32, 32] };
  assert.equal(casa(meta({ faixas: certas }), oferta()), true);
  for (const [k, par] of Object.entries({ pot: [3, 5], q: [1.3, null], nota: [null, 4], bst: [535, null], hp: [31, null], speed: [null, 31] })) assert.equal(casa(meta({ faixas: { [k]: par } }), oferta()), false, k);
  assert.equal(casa(meta({ faixas: { hp: [1, null] } }), oferta({ ivs: null })), false);
  assert.equal(casa(meta({ faixas: { bst: [null, 600] } }), oferta({ bst: 0 })), false);
});

test('metas salvas antes das faixas continuam valendo', () => {
  assert.deepEqual(meta({ pot: 3, nota: 4.5 }).faixas, { pot: [3, null], nota: [4.5, null] });
  assert.deepEqual(meta({ pot: 1, nota: 0 }).faixas, {});
  const m = meta({ faixas: { nivel: [100, null] } });
  assert.deepEqual(metaValida(JSON.parse(JSON.stringify(m))), m);
});

test('formulário: vírgula, milhar e erros', () => {
  const ler = (v) => lerFaixas((k, i) => (v[k] || [])[i] || '');
  assert.deepEqual(ler({ nivel: ['1.500', ''], nota: ['3,5', '4.5'] }), { faixas: { nivel: [1500, null], nota: [3.5, 4.5] } });
  assert.match(ler({ nivel: ['200', '100'] }).erro, /mínimo está maior/);
  assert.ok(ler({ nivel: ['abc'] }).erro);
  assert.ok(ler({ hp: ['', '33'] }).erro);
  assert.ok(ler({ pot: ['2.5'] }).erro);
});
