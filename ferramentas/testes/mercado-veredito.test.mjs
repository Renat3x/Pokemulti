// Teste do veredito das ofertas, dos dois grupos de preço, do medidor de acerto e da meta por % abaixo do mercado.
// Uso: node --test ferramentas/testes/mercado-veredito.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const ler = (f) => fs.readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const raiz = { __PIM_TESTE__: true };
new Function('window', ler('mercado-precos.js'))(raiz);
const Motor = raiz.__PIM_MOTOR__;
const AGORA = 1.7e12, HORA = 3600e3;
const venda = (i, preco, extra) => ({ id: i + 1, em: AGORA - (i + 1) * HORA, moeda: 'orb', preco, especie: 6, nome: 'Charizard', level: 100, nota: 4, potencia: 2, shiny: false, ...extra });
const alvo = { especie: 6, shiny: false, potencia: 2, nota: 4, level: 100 };
const estimar = (precos) => Motor.estimar(alvo, precos.map((p, i) => venda(i, p)), { moeda: 'orb', agora: AGORA });
const est = (extra) => ({ ok: true, moeda: 'orb', confianca: 'alta', rapido: 900, justo: 1000, esperar: 1100, daFamilia: 20, grupos: null, ...extra });

test('veredito: cada faixa de preço', () => {
  for (const [preco, tipo] of [[600, 'excepcional'], [601, 'otimo'], [750, 'otimo'], [751, 'bom'], [850, 'bom'], [851, 'justo'], [1299, 'justo'], [1300, 'caro']]) assert.equal(Motor.veredito(preco, est()).tipo, tipo, String(preco));
  assert.equal(Motor.veredito(700, est()).pct, 30);
  assert.equal(Motor.veredito(1500, est()).pct, -50);
});

test('veredito: conservador com pouca base', () => {
  assert.equal(Motor.veredito(100, est({ confianca: 'média' })).tipo, 'otimo');
  assert.equal(Motor.veredito(100, est({ confianca: 'baixa' })).tipo, 'sem');
  assert.equal(Motor.veredito(100, { ok: false }).tipo, 'sem');
  assert.equal(Motor.veredito(100, null).pct, null);
  // 1 Gema a menos não é desconto; em Coins a regra das 5 Gemas não vale
  assert.deepEqual([Motor.veredito(2, est({ justo: 3, rapido: 3 })).tipo, Motor.veredito(2, est({ justo: 3, rapido: 3 })).pct], ['justo', null]);
  assert.equal(Motor.veredito(2, est({ moeda: 'gold', justo: 4, rapido: 3 })).tipo, 'excepcional');
});

test('dois grupos: só é desconto abaixo do grupo barato', () => {
  const e = est({ justo: 300, rapido: 280, grupos: { barato: { preco: 100, n: 10 }, caro: { preco: 300, n: 12 } } });
  assert.deepEqual([Motor.veredito(150, e).tipo, Motor.veredito(150, e).pct], ['justo', null]);
  assert.equal(Motor.veredito(389, e).tipo, 'justo');
  assert.deepEqual([Motor.veredito(600, e).tipo, Motor.veredito(600, e).pct, Motor.veredito(600, e).ref], ['caro', -100, 300]);
  assert.deepEqual([Motor.veredito(50, e).tipo, Motor.veredito(50, e).pct], ['bom', 50]);
});

test('dois grupos: acha preços separados e não inventa em preços espalhados', () => {
  const e = estimar([...Array(24)].map((_, i) => (i % 2 ? 400 + i : 50 + i)));
  assert.ok(e.grupos);
  assert.equal(e.confianca, 'média');
  assert.equal(e.grupos.barato.n + e.grupos.caro.n, 24);
  assert.ok(e.grupos.caro.preco > 5 * e.grupos.barato.preco);
  assert.equal(estimar([...Array(24)].map((_, i) => Math.round(50 * 1.09 ** i))).grupos, null);
  assert.equal(estimar([50, 51, 52, 400, 401, 402]).grupos, null);
});

test('vendas com o poder já calculado contam igual quando o alvo não tem poder', () => {
  const sem = [...Array(12)].map((_, i) => venda(i, 100 + i));
  const com = sem.map((v, i) => (i % 2 ? { ...v, pve: 5e9 } : v));
  const de = (l) => { const { justo, daFamilia } = Motor.estimar(alvo, l, { moeda: 'orb', agora: AGORA }); return { justo, daFamilia }; };
  assert.deepEqual(de(com), de(sem));
});

test('medidor: usa só as vendas de antes', () => {
  const base = [...Array(12)].map((_, i) => venda(i + 1, 100));
  const nova = venda(0, 100);
  const erro = Motor.refazer(nova, [nova, ...base]);
  assert.ok(erro < 0.1);
  assert.equal(Motor.refazer(nova, [nova, ...base, { ...venda(0, 9999), id: 99, em: nova.em + HORA }]), erro);
  assert.equal(Motor.refazer(base[11], base), null);
  assert.deepEqual(Motor.resumirAcerto([0.1, null, 0.25, 0.5]), { n: 3, acertos: 2, tipico: 0.25 });
});

const src = ler('mercado.js');
const trecho = (ini, fim) => { const a = src.indexOf(ini), b = src.indexOf(fim, a); assert.ok(a >= 0 && b > a, `${ini} não foi achado em mercado.js`); return src.slice(a, b); };
const { metaValida, casa, temDesconto } = new Function(`const MOEDA = {}; const fmt = String;
  ${trecho('  const num = ', '  function carregar()')}
  ${trecho('  const ehOutland', '  // relógio do servidor')}
  return { metaValida, casa, temDesconto };`)();

test('meta com desconto: preço máximo opcional e só com o veredito calculado', () => {
  const o = { moeda: 'orb', preco: 5e6, poke: 'Charizard', especie: 6 };
  const m = metaValida({ tipo: 'pokemon', moeda: 'orb', max: 0, especie: 'charizard', desconto: '20' });
  assert.equal(m.desconto, 20);
  assert.deepEqual(metaValida(JSON.parse(JSON.stringify(m))), m);
  assert.equal(casa(m, o), true);
  assert.equal(casa({ ...m, max: 1000 }, o), false);
  for (const [v, ok] of [[null, false], [{ pct: null }, false], [{ pct: 19 }, false], [{ pct: 20 }, true], [{ pct: -50 }, false]]) assert.equal(temDesconto(m, v), ok);
  assert.equal(temDesconto(metaValida({ tipo: 'pokemon', moeda: 'orb', max: 10 }), null), true);
  assert.equal(metaValida({ tipo: 'pokemon', moeda: 'orb', max: 0 }), null);
  assert.equal(metaValida({ tipo: 'item', moeda: 'orb', max: 0, itemId: 5, desconto: 20 }), null);
});

test('adicionais: a venda é comparada sem o valor do Z-Move e do AoE', () => {
  const custo = (v) => (v.aoe ? 3000 : 0);
  const puras = [...Array(12)].map((_, i) => venda(i, 1000 + i));
  const limpos = (extra) => Motor.limparAdicionais([...puras, venda(20, extra.preco, { aoe: true, ...extra })], custo).filter((v) => v.id === 21).map((v) => v.limpo || v.preco);
  assert.deepEqual(limpos({ preco: 4000 }), [1000]);                                  // lida depois, mas o preço só fecha com o AoE
  assert.deepEqual(limpos({ preco: 1100 }), [1100]);                                  // barata demais para ter o AoE: foi posto depois
  assert.deepEqual(limpos({ preco: 3400 }), [400]);
  const logo = { lida: AGORA - 21 * HORA + 60000 };
  assert.deepEqual(limpos({ preco: 3400, ...logo }), [400]);
  assert.deepEqual(limpos({ preco: 1100, ...logo }), []);                             // certa e abaixo dos adicionais: fora
  const comAoe = [...puras, ...[...Array(6)].map((_, i) => venda(30 + i, 4000 + i, { aoe: true }))];
  const j = (l, o) => Motor.estimar(alvo, l, { moeda: 'orb', agora: AGORA, ...o }).justo;
  assert.ok(Math.abs(j(comAoe, { custo }) / j(puras) - 1) < 0.02);
});

test('mercado todo: a correção do desvio acompanha a queda dos preços', () => {
  const m = (queda) => [...Array(200)].map((_, i) => ({ ...venda(0, Math.round(1000 * Math.exp(queda * i / 200))), id: i + 1, em: AGORA - i * 0.8 * HORA, pve: 100, familia: 6, tipos: ['fire'] }));
  const j = (l) => Motor.estimar({ ...alvo, pve: 100, familia: 6, tipos: ['fire'] }, l, { moeda: 'orb', agora: AGORA }).justo;
  const parado = j(m(0)), caindo = j(m(0.6));                                         // caiu de ~1.800 para 1.000 em uma semana
  assert.ok(parado > 930 && parado <= 1000, String(parado));
  assert.ok(caindo > 900 && caindo < 1250, String(caindo));
});

test('Mega: a venda conta sem as pedras e pesa menos para a forma normal', () => {
  const mega = venda(20, 1800, { especie: 3006, nome: 'Mega Charizard Y', nota: 4.1 });
  const [v] = Motor.limparAdicionais([mega], () => 0, () => 800);
  assert.deepEqual([v.preco, v.limpo], [1800, 1000]);
  assert.deepEqual(Motor.limparAdicionais([{ ...mega, preco: 700 }], () => 0, () => 800), []);
  const a = { ...alvo, familia: 6, pve: 100 }, n = venda(20, 1000, { familia: 6, pve: 100 });
  assert.ok(Math.abs(Motor.semelhanca(a, { ...v, familia: 6, pve: 100 }, AGORA) / Motor.semelhanca(a, n, AGORA) - 0.2) < 1e-6);
});

test('ficha: o selo de alcance e o de passiva não são Z-Move', () => {
  const src = ler('webview-preload.js');
  assert.ok(!src.includes('.tm-selo:not(.aoe)'));
  assert.ok(src.includes('.fi-selos-linha .tm-selo-zm'));
});
