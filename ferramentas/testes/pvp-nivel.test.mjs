// Teste do nível e do Z-Move na simulação do PvP: dois times iguais têm de dar perto de 50%, venha o adversário do tracker (nível já
// comprimido) ou escolhido à mão (nível de verdade), e o TM do inicial bate com metade do Z-Move.
// Uso: node --test ferramentas/testes/pvp-nivel.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const ler = (f) => fs.readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const window = {
  Mercado: {}, PokeWiki: { efetividade: () => 1 },
};
const document = { getElementById: () => null, querySelector: () => null };
new Function('window', 'module', ler('pvp-luta.js'))(window, undefined);
new Function('window', 'document', 'localStorage', ler('pvp-simular.js'))(window, document, { getItem: () => null, setItem() {} });
const PL = window.PvpLuta, SIM = window.PvpSimular;

const GOLPES = [['Golpe', 'normal', 0, 100, 4000, 1], ['Forte', 'normal', 0, 600, 60000, 1]];
const BASES = [80, 100, 80, 60, 80, 80];
const especie = (id) => ({ id, nome: `E${id}`, tipos: ['normal'], bases: BASES, golpes: GOLPES, alc: 1, lendario: false, passiva: null, bst: 480 });
const CASAS = [2, 3, 1, 4, 0];
// o seu time com a mesma força que o app dá a um adversário comum do mesmo nível: os dois lados ficam iguais
function luta(nivelReal, adv) {
  const arena = PL.nivelDeArena(nivelReal);
  const espelho = SIM.montarEntrada({ meus: [], adv: [{ id: 1, nome: 'E1', nivel: arena, nvPvp: true, shiny: false, casa: 0 }] }, { meus: [], especies: [especie(1)] }, 300, false).entrada[1][0].stats;
  const d = { meus: CASAS.map((casa, i) => ({ uid: i + 1, nome: 'E1', casa })), adv: CASAS.map((casa) => ({ id: 1, nome: 'E1', shiny: false, casa, ...adv(nivelReal, arena) })) };
  const meus = d.meus.map((m) => ({ uid: m.uid, id: 1, nome: 'E1', nivel: nivelReal, shiny: false, tipos: ['normal'], stats: { ...espelho }, golpes: GOLPES, z: null, alc: 1, baseSpeed: 80, ivSpeed: 28, passiva: null, bst: 480 }));
  return SIM.montarEntrada(d, { meus, especies: [especie(1)] }, nivelReal, false).entrada;
}
// 1.000 lutas: a margem de 95% é de 3 pontos; o limite de 8 só estoura com um erro de verdade
const chance = (ent) => { const r = PL.estimar(ent, { vezes: 1000, passivas: true }); return r.chance[0] + r.empates / r.vezes / 2; };

for (const nivel of [120, 300, 1000, 6450, 11471]) {
  test(`times iguais no nível ${nivel}: perto de 50%`, () => {
    for (const [nome, adv] of [
      ['do tracker', (real, arena) => ({ nivel: arena, nvPvp: true })],
      ['escolhido à mão', (real) => ({ nivel: real, nvPvp: false })],
      ['sem nível', () => ({ nivel: 0, nvPvp: false })],
    ]) {
      const ent = luta(nivel, adv);
      assert.equal(ent[0][0].nivel, ent[1][0].nivel, `${nome}: os dois lados no mesmo nível de arena`);
      const c = chance(ent);
      assert.ok(Math.abs(c - 0.5) < 0.08, `${nome}: ${c}`);
    }
  });
}

test('o nível de arena é o do jogo e volta ao de verdade', () => {
  // conferidos no tracker em 23/12/2026
  for (const [real, arena] of [[150, 150], [6450, 815], [11471, 1056], [11885, 1073]]) assert.equal(PL.nivelDeArena(real), arena);
  for (const real of [100, 300, 6450]) assert.ok(Math.abs(PL.nivelReal(PL.nivelDeArena(real)) / real - 1) < 0.01);
});

test('o TM do inicial bate com metade do Z-Move', () => {
  const u = (z) => ({ nome: 'x', tipos: ['normal'], nivel: 500, stats: { hp: 9e5, atk: 3000, def: 3000, spAtk: 3000, spDef: 3000, speed: 3000 }, golpes: [], z, alc: 4, casa: 2, baseSpeed: 80, ivSpeed: 28, bst: 600 });
  const dano = (inicial) => {
    const r = PL.simular([[u({ tipo: 'normal', fisico: true, inicial })], [u(null)]], { seed: 7, tMax: 20000 });
    return r.eventos.find((e) => e.k === 'golpe' && e.z);
  };
  const z = dano(false), tm = dano(true);
  assert.ok(Math.abs(tm.dano / z.dano - 0.5) < 0.01);
  assert.match(tm.nome, /^TM /); assert.match(z.nome, /^Z-Move /);
});
