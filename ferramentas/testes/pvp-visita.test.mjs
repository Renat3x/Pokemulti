// Teste do simulador com outro jogador: as casas vistas numa luta, o time de fora no seu lado (só com o que o tracker mostra) e a busca com os
// lados trocados, para as melhores casas do adversário. Uso: node --test ferramentas/testes/pvp-visita.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const ler = (f) => fs.readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const window = { Mercado: {} };
const document = { getElementById: () => null, querySelector: () => null };
new Function('window', ler('wiki-regras.js'))(window);
new Function('window', 'module', ler('pvp-luta.js'))(window, undefined);
new Function('window', 'document', 'localStorage', ler('pvp-simular.js'))(window, document, { getItem: () => null, setItem() {} });
const PL = window.PvpLuta, SIM = window.PvpSimular;

const e = { id: 1, nome: 'E1', tipos: ['fire', 'flying'], bases: [80, 100, 80, 110, 80, 80], golpes: [['Fogo', 'fire', 1, 100, 4000, 1]], alc: 2, lendario: false, passiva: 'burn', bst: 480 };
const p = { id: 1, nome: 'E1', nivel: 800, nvPvp: true, shiny: false, hp: 90000, z: null, casa: 9 };
const stats = { hp: 5000, atk: 900, def: 800, spAtk: 900, spDef: 800, speed: 300 };
const ficha = { uid: 7, id: 1, nome: 'Meu', nivel: 3000, shiny: false, tipos: e.tipos, stats, golpes: e.golpes, z: null, alc: 2, baseSpeed: 80, ivSpeed: 20, passiva: 'burn', bst: 480 };

test('o time de fora no seu lado sai igual ao mesmo time no lado do adversário', () => {
  const m = SIM.montarEntrada({ meus: [{ uid: -5, visita: true, ...p }], adv: [p] }, { meus: [{ uid: -5, erro: 'não existe' }], especies: [e] }, 300, false);
  assert.deepEqual(m.entrada[0], m.entrada[1].map((u) => ({ ...u, incerto: true })));
  assert.equal(m.entrada[0].length, 1);
  assert.ok(!m.avisos.length);
});

test('o que não se sabe varia nos dois lados; a ficha da conta não varia em nenhum', () => {
  const m = SIM.montarEntrada({ meus: [{ uid: -5, visita: true, ...p }], adv: [p] }, { meus: [], especies: [e] }, 300, false);
  const meu = SIM.montarEntrada({ meus: [{ uid: 7, id: 1, nome: 'Meu', nivel: 3000, casa: 9 }], adv: [p] }, { meus: [ficha], especies: [e] }, 300, false).entrada[0];
  const visto = PL.variarAdversario(m.entrada, 0);
  for (const lado of [0, 1]) assert.notDeepEqual(visto[lado][0].stats, m.entrada[lado][0].stats);
  const r = PL.variarAdversario([m.entrada[0], meu.map((u) => ({ ...u, exato: true }))], 3);
  assert.deepEqual(r[1][0].stats, meu[0].stats);
  assert.deepEqual(PL.variarAdversario([meu, meu], 3)[0], meu);
});

test('com os lados trocados, as chances se completam', () => {
  const m = SIM.montarEntrada({ meus: [{ uid: 7, id: 1, nome: 'Meu', nivel: 3000, casa: 9 }], adv: [p] }, { meus: [ficha], especies: [e] }, 300, false);
  const op = { vezes: 1500, seed: 3, passivas: true, variar: true };
  const a = PL.estimar(m.entrada, op).chance[0];
  const b = PL.estimar([m.entrada[1].map((u) => ({ ...u, incerto: true })), m.entrada[0].map((u) => ({ ...u, exato: true }))], op).chance[1];
  assert.ok(Math.abs(a - b) < 0.06, `${a} e ${b}`);
});

test('o nível de quem vem do tracker volta ao de verdade na média', () => {
  assert.equal(SIM.nivelMedio({ meus: [{ nivel: 800, nvPvp: true }] }), Math.round(PL.nivelReal(800)));
  assert.equal(SIM.nivelMedio({ meus: [{ nivel: 2000 }, { nivel: 4000 }] }), 3000);
});
