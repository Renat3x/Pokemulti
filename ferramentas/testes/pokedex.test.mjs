// Guia > Pokédex: os dados embutidos (data/pokedex.js) e as contas da ficha (mercado-pokedex.js), contra as bases que o app já usava.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import vm from 'node:vm';
const ler = (f) => fs.readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const c = { window: {}, console }; vm.createContext(c);
for (const f of ['data/species.js', 'data/evolution.js', 'data/market-hunts.js', 'data/pvp-passivas.js', 'data/sprite-formas.js', 'sprite.js', 'wiki-regras.js', 'data/pokedex.js']) vm.runInContext(ler(f), c);
const fonte = ler('mercado-pokedex.js');
const cab = fonte.slice(fonte.indexOf('  const TIPO_PT'), fonte.indexOf('/* pokedex:conta */'));
const conta = fonte.slice(fonte.indexOf('/* pokedex:conta */'), fonte.indexOf('/* pokedex:fim */'));
const F = vm.runInContext(`(()=>{const W=window.PokeWiki;${cab}${conta};return {montar,defesas,forteContra,linhaEvolutiva,tetoCaptura,precoNpc,filtrar,fontesDe,fonteQueServe,termoDeBusca};})()`, c);
const dex = F.montar(c.window.PIM_DEX);
const de = (n) => dex.especies.find((e) => e.nome === n);
const puro = (x) => JSON.parse(JSON.stringify(x));

test('todas as espécies têm golpes, stats e arte; e batem com a base do app', () => {
  assert.equal(dex.especies.length, 1285);
  const base = new Map(c.window.POKE_DATA.map((r) => [r[0], r]));
  for (const e of dex.especies) {
    assert.ok(e.golpes.length && e.golpes.every((g) => g.nome && g.poder > 0 && g.recarga > 0), e.nome);
    for (const sh of [false, true]) assert.ok(fs.existsSync(new URL(`../../${c.window.pimSprite(e.id, sh)}`, import.meta.url)), `arte de ${e.nome}`);
    if (base.has(e.id)) assert.deepEqual(puro(e.s), puro(base.get(e.id)[2]), e.nome);
  }
  for (const h of c.window.MERCADO_HUNTS) assert.ok(dex.porId.has(h.pid), h.nome);
  assert.equal(dex.especies.filter((e) => e.passiva).length, 304);
});
test('formas ligadas à espécie certa', () => {
  for (const [f, n] of [['Galarian Darmanitan Zen', 'Darmanitan'], ['Mow Rotom', 'Rotom'], ["Galarian Farfetch'd", 'Farfetchd'], ['Mega Mewtwo X', 'Mewtwo'], ['Furious Scizor', 'Scizor'], ['Ogerpon Cornerstone', 'Ogerpon']]) assert.equal(de(f).base, de(n)?.id ?? 83, f);
  assert.equal(dex.especies.filter((e) => e.base > 1025).map((e) => e.nome).join(), '');
});
test('fraquezas com a ampliação do jogo', () => {
  const d = F.defesas(['dragon', 'flying']);
  assert.deepEqual(puro(d[0]), { e: 4, real: 5.5, tipos: ['ice'] });
  assert.equal(d.at(-1).real, 0); assert.deepEqual(puro(d.at(-1).tipos), ['ground']);
  assert.ok(F.forteContra(['grass']).includes('water'));
});
test('evolução: linha inteira, ramos e origem dupla', () => {
  const ids = (n) => puro(F.linhaEvolutiva(dex, de(n))).map((d) => d.map((x) => x.id));
  assert.deepEqual(ids('Ivysaur'), [[1], [2], [3]]);
  assert.equal(ids('Umbreon')[1].length, 8);
  assert.ok(ids('Alolan Raichu').flat().includes(25));
  for (const e of dex.especies) assert.ok(F.linhaEvolutiva(dex, e).flat().some((x) => x.id === e.id), e.nome);
});
test('captura e NPC', () => {
  assert.deepEqual(['Bulbasaur', 'Ivysaur', 'Venusaur', 'Eevee', 'Leafeon', 'Tauros', 'Furious Scizor'].map((n) => F.tetoCaptura(de(n).id)), [20, 40, 100, 40, 100, 100, 100]);
  assert.equal(F.precoNpc(25000, 100), 75000); assert.equal(F.precoNpc(25000, 5000), 75000); assert.equal(F.precoNpc(25000, 0, 1, true), 250000);
});
test('busca por stats-base e tipagem', () => {
  const f = (x) => F.filtrar(dex.especies, { busca: '', tipo: '', regiao: '', opcao: '', ordem: 'escolhidos', ...x }).lista;
  const muralha = f({ stats: [0, 2, 4] }), pos = (n) => muralha.findIndex((e) => e.nome === n);
  assert.equal(muralha.length, dex.especies.length);
  assert.ok(pos('Cresselia') < 30 && pos('Blissey') > 300, `Cresselia ${pos('Cresselia')}, Blissey ${pos('Blissey')}`);
  const m = f({ stats: [0, 2, 4], min: [100, 100, 0, 0, 110, 0] }); assert.ok(m.length && m.every((e) => e.s[0] >= 100 && e.s[1] >= 100 && e.s[4] >= 110));
  const t = f({ tipos: ['water', 'ground'] }); assert.ok(t.length && t.every((e) => e.tipos.includes('water') && e.tipos.includes('ground')));
  const q = f({ tipos: ['water', 'ground', 'fairy'], qualquer: true }); assert.ok(q.length > t.length && q.every((e) => e.tipos.some((x) => ['water', 'ground', 'fairy'].includes(x))));
  const d = f({ resiste: ['ice', 'fairy'] }); assert.ok(d.some((e) => e.nome === 'Steelix') === false && d.some((e) => e.nome === 'Metagross') && d.every((e) => ['ice', 'fairy'].every((x) => c.window.PokeWiki.efetividade(x, e.tipos) < 1)));
  const r = f({ resiste: ['ground'] }).map((e) => e.nome); assert.ok(r.includes('Charizard') && r.includes('Venusaur') === false && !r.includes('Pikachu'));
});
test('mapa e hunts que a conta já abre', () => {
  const H = new Map(c.window.MERCADO_HUNTS.map((h) => [h.pid, h]));
  for (const e of dex.especies) e.hunt = H.get(e.id) || null;
  for (const e of dex.especies) e.fontes = F.fontesDe(dex.porId, e, (h) => h.lvl);
  const f = (x) => F.filtrar(dex.especies, { busca: '', tipo: '', regiao: '', opcao: '', ordem: 'numero', ...x }).lista;
  const kanto = f({ regiao: 'Kanto' }); assert.ok(kanto.length && kanto.every((e) => e.fontes.some((x) => x.reg === 'Kanto')));
  const nv = de('Eevee').hunt.lvl, umb = de('Umbreon');
  assert.ok(umb.hunt.lvl > nv);
  assert.ok(f({ nivel: nv }).includes(umb)); assert.equal(F.fonteQueServe(umb, { nivel: nv }).de, 'Eevee');
  assert.ok(!f({ nivel: nv - 1 }).includes(umb)); assert.equal(F.fonteQueServe(umb, { nivel: umb.hunt.lvl }).de, '');
  assert.ok(f({ nivel: 1e9 }).every((e) => e.fontes.length));
});
test('termo da busca no mercado', () => {
  assert.deepEqual(['Umbreon', 'Mr. Mime', 'Mime Jr.', "Sirfetch'd", 'Hisuian Goodra', 'Porygon-Z'].map(F.termoDeBusca), ['Umbreon', 'Mime', 'Mime Jr', 'Sirfetch', 'Hisuian Goodra', 'Porygon-Z']);
});
test('busca e filtros', () => {
  const f = (x) => F.filtrar(dex.especies, { busca: '', tipo: '', regiao: '', opcao: '', ordem: 'numero', ...x });
  assert.equal(f({ busca: 'char' }).lista[0].nome, 'Charmander');
  assert.equal(f({ busca: 'mew' }).lista[0].nome, 'Mewtwo'); assert.ok(f({ busca: 'mew' }).lista.some((e) => e.nome === 'Mew'));
  assert.ok(f({ busca: '#6' }).lista.every((e) => e.base === 6)); assert.ok(f({ busca: '6' }).lista.length >= 3);
  assert.ok(f({ busca: 'rain dance' }).lista.every((e) => e.passiva?.nome === 'Rain Dance'));
  const g = f({ busca: 'hydro pump' }); assert.ok(g.porGolpe && g.lista.length > 20);
  assert.equal(f({ busca: 'xyzxyz' }).lista.length, 0);
  assert.equal(f({ opcao: 'mega' }).lista.length, dex.especies.filter((e) => e.mega).length);
  assert.equal(f({ busca: "farfetch'd" }).lista.length >= 2, true);
  const b = f({ ordem: 'bst' }).lista; assert.ok(b[0].bst >= b[1].bst && b[1].bst >= b[50].bst);
});
