// Teste da simulação em segundo plano do PvP: dividir as lutas não muda o resultado, a margem é a combinada, a tabela de tipos chega igual ao
// pvp-worker.js e a vida vista no tracker vira a força do adversário. Uso: node --test ferramentas/testes/pvp-simulacao.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const ler = (f) => fs.readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const window = { Mercado: {} };
const document = { getElementById: () => null, querySelector: () => null };
new Function('window', ler('wiki-regras.js'))(window);
new Function('window', 'module', ler('pvp-luta.js'))(window, undefined);
new Function('window', 'document', 'localStorage', ler('pvp-simular.js'))(window, document, { getItem: () => null, setItem() {} });
const PL = window.PvpLuta, SIM = window.PvpSimular, W = window.PokeWiki;

const GOLPES = [['Fogo', 'fire', 1, 100, 4000, 1], ['Forte', 'fire', 1, 600, 60000, 1]];
const e = { id: 1, nome: 'E1', tipos: ['fire', 'flying'], bases: [80, 100, 80, 110, 80, 80], golpes: GOLPES, alc: 2, lendario: false, passiva: 'burn', bst: 480 };
const adv = (x) => SIM.montarEntrada({ meus: [], adv: [{ id: 1, nome: 'E1', nivel: 800, nvPvp: true, shiny: true, casa: 0, ...x }] }, { meus: [], especies: [e] }, 300, false).entrada[1][0];
const ent = () => [[2, 9, 17].map((casa) => ({ ...adv({ hp: 90000 }), casa })), [2, 9, 17].map((casa) => ({ ...adv({}), casa }))];

test('dividir em pedaços dá o mesmo que rodar de uma vez', () => {
  const op = { seed: 5, passivas: true, variar: true };
  const tudo = PL.estimar(ent(), { ...op, vezes: 90 });
  const junto = PL.juntar([[60, 30], [0, 25], [25, 35]].map(([de, vezes]) => PL.estimar(ent(), { ...op, de, vezes })));
  assert.deepEqual(junto.vitorias, tudo.vitorias);
  assert.equal(junto.vezes, 90);
  assert.ok(Math.abs(junto.msMedio - tudo.msMedio) < 1e-6);
  assert.ok(Math.abs(junto.unidades[1][2].dano - tudo.unidades[1][2].dano) < 1e-3);
  assert.deepEqual(junto.exemplo.eventos, tudo.exemplo.eventos);
});

test('sem worker, a conta roda do mesmo jeito e pode ser cancelada', async () => {
  const andou = [];
  const r = await SIM.rodarLutas(ent(), { vezes: 120, seed: 5, passivas: true }, (n) => andou.push(n)).fim;
  assert.deepEqual(r.vitorias, PL.estimar(ent(), { vezes: 120, seed: 5, passivas: true, variar: true }).vitorias);
  assert.deepEqual(andou, [50, 100, 120]);
  const c = SIM.rodarLutas(ent(), { vezes: 5000, seed: 5, passivas: true });
  c.cancelar();
  assert.equal(await c.fim, null);
});

test('a margem é a combinada: 4,4, 3,1 e 1,4 pontos', () => {
  for (const [n, m] of [[500, 4.4], [1000, 3.1], [5000, 1.4]]) assert.equal(Math.round(PL.margem(0.5, n) * 1000) / 10, m);
  assert.ok(PL.margem(1, 500) > 0 && PL.margem(1, 500) < 0.01);
});

test('a tabela de tipos em dados puros é igual à da Wiki', () => {
  const f = PL.tabelaDe(JSON.parse(JSON.stringify(PL.tabelaPura(W.efetividade, W.TIPOS))));
  assert.equal(W.TIPOS.length, 18);
  for (const a of W.TIPOS) for (const x of W.TIPOS) for (const y of W.TIPOS) if (x !== y) assert.equal(f(a, [x, y]), W.efetividade(a, [x, y]), `${a} em ${x}/${y}`);
});

test('a vida e o Z-Move do tracker valem no lugar da estimativa', () => {
  const real = adv({ hp: 90000, z: { tipo: 'fire', inicial: false } }), tipica = adv({});
  assert.equal(real.stats.hp, 5000);
  assert.equal(real.vida, 90000);
  assert.deepEqual(real.z, { tipo: 'fire', inicial: false, fisico: false });
  assert.equal(tipica.vida, undefined);
  assert.ok(Math.abs(real.stats.spAtk / real.stats.hp - tipica.stats.spAtk / tipica.stats.hp) < 0.01);
  // o seu lado nunca é sorteado; o adversário com a vida vista mantém a vida
  const v = PL.variarAdversario([[real], [real]], 3);
  assert.equal(v[0][0], real);
  assert.equal(v[1][0].stats.hp, real.stats.hp);
  assert.notEqual(v[1][0].stats.spAtk, real.stats.spAtk);
});

// ---- a regra do alvo (Wiki de 27/12/2026) ----
const peca = (casa, x = {}) => ({ ...adv({ hp: 90000 }), nome: 'P', passiva: null, z: null, alc: 1, casa, ...x });
// quem leva o primeiro golpe do lado 0, em 40 sorteios
const primeiros = (eu, eles) => {
  const cont = {};
  for (let seed = 1; seed <= 40; seed++) {
    const r = PL.simular([eu, eles], { seed, passivas: true });
    const g = r.eventos.find((v) => v.k === 'golpe' && v.l === 0);
    cont[g.ai] = (cont[g.ai] || 0) + 1;
  }
  return cont;
};
test('o alvo é quem está de frente: a diagonal pesa 1,5', () => {
  // a fileira da frente dos dois lados se encosta; o de baixo vê três inimigos lado a lado, o do meio bem na frente dele
  const meio = 14, casaEm = (cx) => cx - 12, casaDele = (cx) => 29 - cx - 12;
  const c = primeiros([peca(casaEm(meio))], [peca(casaDele(meio - 1)), peca(casaDele(meio)), peca(casaDele(meio + 1))]);
  assert.deepEqual(Object.keys(c), ['1']);
});
test('dois Poison se espalham, do mais longe para o mais perto', () => {
  const eu = [peca(2, { passiva: 'poison' }), peca(3, { passiva: 'poison' })];
  const eles = [peca(2), peca(17), peca(27)];
  for (let seed = 1; seed <= 20; seed++) {
    const r = PL.simular([eu, eles], { seed, passivas: true });
    const alvos = r.eventos.filter((v) => v.k === 'pas' && v.nome === 'poison' && v.t === 0).map((v) => v.ai);
    assert.deepEqual([...alvos].sort(), [1, 2]);
    assert.equal(alvos[0], 2);
  }
});
