// Teste do resgate em lote (lives-resgate.js): a divisão das horas em pacotes é o que gasta os pontos do canal.
// Uso: node --test ferramentas/testes/resgate-lote.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// montar() vive dentro do IIFE da página (que precisa do DOM): o teste tira só o texto da função.
const src = fs.readFileSync(new URL('../../lives-resgate.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');   // o arquivo pode estar com CRLF
const corpo = /\n  function montar\(horas, opcoes\) \{[\s\S]*?\n  \}\n/.exec(src);
assert.ok(corpo, 'montar() não foi achada em lives-resgate.js (renomeada ou mudou de recuo?)');
const montar = new Function(`${corpo[0]}; return montar;`)();

const p = (horas, extra = {}) => ({ horas, custo: horas * 300, ...extra });
const PADRAO = [p(1), p(3), p(5), p(10)];
const horasDe = (plano) => plano && plano.map((o) => o.horas);

test('usa os maiores pacotes, do maior para o menor', () => {
  assert.deepEqual(horasDe(montar(13, PADRAO)), [10, 3]);
  assert.deepEqual(horasDe(montar(9, PADRAO)), [5, 3, 1]);
  assert.deepEqual(horasDe(montar(30, PADRAO)), [10, 10, 10]);
});

test('a soma das horas é sempre exatamente a pedida', () => {
  for (let h = 1; h <= 60; h++) {
    const plano = montar(h, PADRAO);
    assert.equal(plano.reduce((s, o) => s + o.horas, 0), h, `${h} h`);
  }
});

test('nada a resgatar quando não dá para fechar as horas', () => {
  assert.equal(montar(0, PADRAO), null);
  assert.equal(montar(7, [p(10)]), null);   // canal só com o de 10 h
  assert.equal(montar(5, []), null);
  assert.equal(montar(5, undefined), null);
});

test('ignora pacotes pausados, sem horas ou sem custo', () => {
  const ops = [p(1), p(10, { pausado: true }), { horas: 5, custo: 0 }, { horas: 0, custo: 300 }];
  assert.deepEqual(horasDe(montar(12, ops)), Array(12).fill(1));
});
