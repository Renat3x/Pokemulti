// Teste da luta animada (pvp-arena.js) e da linha do tempo das Últimas lutas (pvp-historico.js): só as contas, sem desenho.
// Uso: node --test ferramentas/testes/pvp-arena.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const ler = (f) => fs.readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const window = {};
new Function('window', 'module', ler('pvp-luta.js'))(window, undefined);
new Function('window', 'module', ler('pvp-arena.js'))(window, undefined);
new Function('window', 'document', 'localStorage', ler('pvp-historico.js'))(window, { getElementById: () => ({ addEventListener() {} }) }, { getItem: () => null, setItem() {} });
const PL = window.PvpLuta, AR = window.PvpArena;

const un = (i, casa) => ({ nome: `P${i}`, id: i + 1, shiny: false, tipos: ['normal'], nivel: 800, nivelReal: 6000, stats: { hp: 2000, atk: 1800, def: 1800, spAtk: 1800, spDef: 1800, speed: 1800 }, golpes: [{ nome: 'Golpe', tipo: 'normal', cat: 0, power: 100, cd: 4000, learn: 1 }], z: i === 0 ? { tipo: 'fire', fisico: true } : null, alc: i % 2 ? 3 : 1, casa, baseSpeed: 80, ivSpeed: 28, passiva: ['rain_dance', 'poison', 'whirlwind', 'dig', null][i], bst: 480 });
const time = () => [2, 3, 9, 10, 17].map((c, i) => un(i, c));
const r = PL.estimar([time(), time()], { vezes: 40, passivas: true });

test('no fim da luta, a arena mostra a vida e as quedas que o motor calculou', () => {
  for (const luta of Object.values(r.exemplos).filter(Boolean)) {
    const s = AR.estadoEm(AR.arrumar(luta), luta.ms + 1);
    for (const u of luta.unidades) {
      const e = s.get(`${u.lado}-${u.i}`);
      assert.equal(e.caiu != null, u.caiuEm != null, `${u.nome}: queda`);
      if (u.caiuEm == null) assert.ok(Math.abs(e.hp - u.hp) <= 1, `${u.nome}: ${e.hp} e ${u.hp}`);
    }
    // só um dos lados fica sem ninguém
    if (luta.vencedor >= 0) assert.ok(luta.unidades.filter((u) => u.lado !== luta.vencedor).every((u) => s.get(`${u.lado}-${u.i}`).caiu != null));
  }
});

test('no começo todos estão de pé, com a vida cheia e na casa em que entraram; e ninguém anda para fora do piso', () => {
  const luta = AR.arrumar(r.exemplo), s = AR.estadoEm(luta, -1);
  for (const u of luta.unidades) { const e = s.get(`${u.lado}-${u.i}`); assert.deepEqual([e.cx, e.cy, e.hp, e.caiu], [u.cx, u.cy, u.vida, null]); }
  for (let t = 0; t < luta.ms; t += 500) for (const e of AR.estadoEm(luta, t).values()) assert.ok(PL.PISO.has(`${e.cx},${e.cy}`));
});

test('a câmera lenta só vale em volta do Z-Move', () => {
  assert.equal(AR.ritmo(1000, [5000]), 1);
  assert.ok(AR.ritmo(5000, [5000]) < 1);
  assert.equal(AR.ritmo(6000, [5000]), 1);
});

test('linha do tempo: soma o dano de cada um, marca a queda uma vez e o Z-Move', () => {
  const p = (nome) => ({ id: 1, nome, nivel: 800, shiny: false, hp: 1000 });
  const d = { ms: 9000, eu: [p('A')], ele: [p('B'), p('C')], golpes: [[500, 0, 0, 0, 'Z-Move FIRE', 'fire', 700, 300, 250], [900, 1, 1, 0, 'Golpe', 'normal', 100, 900, 100], [1500, 0, 0, 0, 'Golpe', 'normal', 300, 0, 100], [1600, 0, 0, 0, 'Golpe', 'normal', 5, 0, 100], [2000, 0, 7, 0, 'Golpe', 'normal', 5, 0, 100]] };
  const { U, fim, momentos } = window.PvpHistorico.linhaDoTempo(d);
  assert.equal(fim, 9000);
  assert.deepEqual([U[0][0].dano, U[1][1].dano, U[1][0].caiu, U[0][0].caiu], [1005, 100, 1500, null]);
  assert.deepEqual(momentos.map((m) => [m.t, !!m.z, !!m.cai]), [[500, true, false], [1500, false, true]]);
});
