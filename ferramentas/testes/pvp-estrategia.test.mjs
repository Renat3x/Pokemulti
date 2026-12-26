// Teste das estratégias do PvP: a busca melhora uma posição ruim, a conferência usa lutas novas, a troca melhor aparece primeiro, cancelar devolve
// null e os dois formatos de código de time são lidos. Uso: node --test ferramentas/testes/pvp-estrategia.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const ler = (f) => fs.readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const window = {};
new Function('window', ler('wiki-regras.js'))(window);
new Function('window', 'module', ler('pvp-luta.js'))(window, undefined);
new Function('window', 'module', ler('pvp-estrategia.js'))(window, undefined);
const PL = window.PvpLuta, ES = window.PvpEstrategia;
PL.usarTabela((t, d) => window.PokeWiki.efetividade(t, d));

const golpe = (tipo, power) => ({ nome: tipo, tipo, cat: 1, power, cd: 4000, learn: 1 });
const un = (nome, alc, hp, forca) => ({ nome, id: 1, tipos: ['normal'], nivel: 800, nivelReal: 5000, stats: { hp, atk: forca, def: 900, spAtk: forca, spDef: 900, speed: 900 }, golpes: [golpe('normal', 100)], z: null, alc, baseSpeed: 80, ivSpeed: 28, passiva: '', bst: 480 });
const base = () => [un('A', 1, 1500, 900), un('B', 2, 1000, 900), un('C', 4, 800, 1000)];
const nas = (t, casas) => t.map((u, i) => ({ ...u, casa: casas[i] }));
const adv = nas(base(), [2, 9, 23]);
const avaliar = async (ts) => ts.map((t) => PL.estimar(t.entrada, t.opcoes));
// relógio de mentira: cada leitura vale 100 ms, para a busca parar sempre no mesmo ponto
const relogio = () => { let t = 0; return () => (t += 100); };

test('as formações do adversário não repetem casa nem cenário', () => {
  const c = ES.cenariosDe(adv, 6);
  assert.ok(c.length >= 6);
  assert.deepEqual(c[0].map((u) => u.casa), [2, 9, 23]);
  for (const t of c) assert.equal(new Set(t.map((u) => u.casa)).size, 3);
  assert.equal(new Set(c.map((t) => t.map((u) => u.casa).join())).size, c.length);
  assert.deepEqual(ES.cenariosDe(adv, 6), c);
});

test('a busca nunca sugere casas inválidas e melhora ou empata a nota de cada estratégia', async () => {
  for (const estrategia of [{ tipo: 'maior' }, { tipo: 'segura' }, { tipo: 'alvo', i: 2 }, { tipo: 'proteger', i: 2 }]) {
    const r = await ES.buscarPosicao({ time: nas(base(), [27, 28, 0]), cenarios: ES.cenariosDe(adv), estrategia, passivas: false, limiteMs: 2500, avaliar, relogio: relogio(), semente: 3 });
    assert.equal(new Set(r.depois.casas).size, 3);
    assert.ok(r.depois.casas.every((c) => c >= 0 && c < 30));
    assert.deepEqual(r.antes.casas, [27, 28, 0]);
    assert.ok(ES.nota(r.depois.r, estrategia) >= ES.nota(r.antes.r, estrategia) - 0.03, estrategia.tipo);
    assert.ok(r.maior.r.chance >= r.depois.r.chance - 0.08);
  }
});

test('com quantas, devolve posições diferentes entre si, da melhor para a pior, sem a de agora; sem quantas, nada muda', async () => {
  for (const estrategia of [{ tipo: 'maior' }, { tipo: 'proteger', i: 2 }]) {
    const p = { time: nas(base(), [27, 28, 0]), cenarios: ES.cenariosDe(adv), estrategia, passivas: false, limiteMs: 2500, avaliar, semente: 3 };
    const r = await ES.buscarPosicao({ ...p, relogio: relogio(), quantas: 5 }), o = r.opcoes;
    assert.equal(o.length, 5);
    for (let i = 0; i < 5; i++) {
      assert.equal(new Set(o[i].casas).size, 3);
      assert.notDeepEqual(o[i].casas, r.antes.casas);
      if (i) assert.ok(ES.nota(o[i - 1].r, estrategia) >= ES.nota(o[i].r, estrategia));
      for (let j = 0; j < i; j++) assert.ok(o[i].casas.filter((c, k) => c !== o[j].casas[k]).length >= 2);
      assert.equal(o[i].r.n, r.antes.r.n, 'todas medidas com o mesmo tanto de lutas');
    }
    assert.equal(r.depois, o[0]);
    assert.ok(r.maior.r.chance >= o[0].r.chance);
    assert.equal((await ES.buscarPosicao({ ...p, relogio: relogio() })).opcoes, undefined);
  }
  const um = await ES.buscarPosicao({ time: nas(base().slice(0, 1), [27]), cenarios: ES.cenariosDe(adv), estrategia: { tipo: 'maior' }, passivas: false, limiteMs: 1500, avaliar, relogio: relogio(), quantas: 5 });
  assert.equal(new Set(um.opcoes.map((x) => x.casas[0])).size, um.opcoes.length);
});

test('a troca pelo pokémon mais forte vem primeiro e com ganho', async () => {
  const time = nas(base(), [2, 9, 23]);
  const opcoes = [un('Forte', 2, 3000, 2500), un('Fraco', 2, 200, 100)].flatMap((unidade) => time.map((_, i) => ({ i, unidade })));
  const r = await ES.buscarTrocas({ time, cenarios: ES.cenariosDe(adv), opcoes, passivas: false, limiteMs: 2000, avaliar, relogio: relogio() });
  assert.equal(r.trocas[0].opcao.unidade.nome, 'Forte');
  assert.ok(r.trocas[0].r.chance - r.base.r.chance > ES.margemDif(r.trocas[0].r, r.base.r));
  for (const t of r.trocas) assert.equal(new Set(t.time.map((u) => u.casa)).size, 3);
});

test('cancelar devolve null', async () => {
  const p = { time: nas(base(), [2, 9, 23]), cenarios: ES.cenariosDe(adv), passivas: false, avaliar: async () => null };
  assert.equal(await ES.buscarPosicao({ ...p, estrategia: { tipo: 'maior' } }), null);
  assert.equal(await ES.buscarTrocas({ ...p, opcoes: [{ i: 0, unidade: un('X', 1, 1000, 900) }] }), null);
});

test('lê o código do app e o do simulador da comunidade, e recusa um código alterado', () => {
  const src = ler('pvp.js').replace(/\r\n/g, '\n');
  const trecho = src.slice(src.indexOf("  const PREFIXO = 'PIM1.';"), src.indexOf('  async function copiarTime('));
  const { lerCodigo, textoDoTime } = new Function('TIME_MAX', 'especie', 'fmt', `${trecho}; return { lerCodigo, textoDoTime };`)(5, (id) => ({ id, nome: `E${id}` }), String);
  const corpo = '6-6450-5-1200-1-28_28_28_28_28_28-0_0_0_0_0_0-fire-0-0-burn-17~94-300-1-1000-0-1_1_1_1_1_1-0_0_0_0_0_0--0-0--';
  let h = 0x811c9dc5; for (const ch of corpo) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0;
  const soma = h.toString(36).padStart(4, '0').slice(-4);
  const [t] = lerCodigo(`meu time PIM1.${corpo}.${soma} fim`);
  assert.deepEqual(t.pecas.map((p) => [p.e.id, p.nivel, p.shiny, p.casa, p.nvPvp]), [[6, 6450, true, 17, false], [94, 300, false, undefined, false]]);
  assert.equal(lerCodigo(`PIM1.${corpo.replace('6450', '6451')}.${soma}`), null);
  const [meu] = lerCodigo(textoDoTime('X', [{ id: 6, nome: 'E6', nivel: 815, shiny: true, casa: 3, nvPvp: true }]));
  assert.deepEqual([meu.nome, meu.pecas[0].nivel, meu.pecas[0].casa, meu.pecas[0].nvPvp], ['X', 815, 3, true]);
});

test('contra vários: do mais difícil para o mais fácil, a média é a dos adversários, e cancelar devolve null', async () => {
  const time = nas(base(), [2, 9, 23]);
  const fraco = nas([un('F', 1, 300, 200)], [2]), forte = nas([un('X', 1, 6000, 4000), un('Y', 2, 6000, 4000)], [2, 9]);
  const adversarios = [{ nome: 'fraco', time: fraco }, { nome: 'igual', time: adv }, { nome: 'forte', time: forte }, ...['a', 'b'].map((nome) => ({ nome, time: adv }))];
  const r = await ES.enfrentar({ time, adversarios, vezes: 200, passivas: false, avaliar });
  assert.equal(r.contra[0].nome, 'forte');
  assert.equal(r.contra.at(-1).nome, 'fraco');
  assert.ok(r.contra[0].r.chance < 0.05 && r.contra.at(-1).r.chance > 0.95);
  assert.ok(r.contra.every((c, i) => c.n >= 200 && c.r.unidades.length === 3 && (!i || r.contra[i - 1].r.chance <= c.r.chance)));
  assert.equal(r.lutas, r.contra.reduce((s, c) => s + c.n, 0));
  assert.ok(Math.abs(r.geral.chance - r.contra.reduce((s, c) => s + c.r.chance, 0) / 5) < 1e-9);
  for (const c of r.contra) for (const u of c.r.unidades) assert.ok(u.caiu >= 0 && u.caiu < 1.001 && u.primeiro <= u.caiu + 1e-9 && u.dano >= 0);
  assert.equal(await ES.enfrentar({ time, adversarios, avaliar: async () => null }), null);
});
