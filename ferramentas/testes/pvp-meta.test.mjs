// Teste da Tier list, do Em alta e das Promessas (pvp-meta.js). Uso: node --test ferramentas/testes/pvp-meta.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const window = {};
new Function('window', 'module', fs.readFileSync(new URL('../../pvp-meta.js', import.meta.url), 'utf8'))(window, undefined);
const P = window.PvpMeta;
const AM = 5e6;   // 1 milhão de times
const m = (id, partidas, wr, x = {}) => ({ id, nome: `E${id}`, tipos: ['fire'], partidas, wr, dano: 10000, rec: 10000, sob: 0.4, abates: 1, ...x });
const duzentas = Array.from({ length: 200 }, (_, i) => m(i + 1, 300000 - i * 1400, 0.47 + ((i * 37) % 200) * 0.0003));

test('tiers com os tamanhos certos e a nota em ordem', () => {
  const l = P.tierList(duzentas, AM);
  assert.deepEqual(P.TIERS.map((t) => l.filter((x) => x.tier === t).length), [6, 14, 30, 50, 50, 50]);
  assert.ok(l.every((x, i) => x.lugar === i + 1 && (!i || l[i - 1].nota >= x.nota) && x.nota >= 0 && x.nota <= 100));
  assert.equal(Object.values(P.PESOS).reduce((a, b) => a + b).toFixed(6), '1.000000');
  assert.equal(l.find((x) => x.id === 1).uso, 0.3);
});
test('com o resto igual, quem vence mais fica na frente; pouca amostra não dispara', () => {
  const [a] = P.tierList([m(1, 5e4, 0.5), m(2, 5e4, 0.53)], AM);
  assert.equal(a.id, 2);
  const [x] = P.comConta([m(3, 50, 0.9)], AM);
  assert.ok(x.forca < 0.515);
});
test('em alta: compara a parte dos times, não o total de partidas, e tira quem vence pouco', () => {
  const antes = [m(1, 20000, 0.52), m(2, 20000, 0.52), m(3, 20000, 0.45), m(5, 1000, 0.5)];
  // a semana de agora tem metade das partidas: o 1 manteve a parte (não subiu), o 2 dobrou, o 3 dobrou vencendo pouco, o 4 é novo
  const l = P.emAlta([m(1, 10000, 0.52), m(2, 20000, 0.52), m(3, 20000, 0.45), m(4, 10000, 0.53), m(5, 500, 0.5)], AM / 2, antes, AM);
  assert.deepEqual(l.map((x) => [x.id, x.novo, Math.round(x.sobe * 100)]), [[4, true, 1900], [2, false, 100]]);
  assert.deepEqual(P.emAlta(duzentas, AM, [], 0), []);
});
test('promessas: pouco usados, acima do meio e fora do topo', () => {
  const l = P.promessas([...duzentas, m(900, 5000, 0.56), m(901, 5000, 0.56), m(902, 5000, 0.4), m(903, 300, 0.9)], AM, new Set([901]));
  assert.equal(l[0].id, 900);
  assert.ok(l.every((x) => x.uso <= 0.01 && ![901, 902, 903].includes(x.id)));
});
test('semana anterior', () => {
  const t = ['2026-12-20', '2026-12-13', '2026-12-06'].map((temporada) => ({ temporada }));
  assert.deepEqual([P.anterior(t, '2026-12-20'), P.anterior(t, '2026-12-13'), P.anterior(t, '2026-12-06')], ['2026-12-13', '2026-12-06', '']);
});
test('leitura do tracker no main.js: 400 espécies em 4 páginas, e a cópia antiga sem `mais` é lida de novo', async () => {
  const f = fs.readFileSync(new URL('../../main.js', import.meta.url), 'utf8');
  const cod = f.slice(f.indexOf("const PVP_META_API"), f.indexOf("ipcMain.handle('pvp-meta'"));
  const T = [{ temporada: '2026-12-20', amostra: 9e6 }, { temporada: '2026-12-13', amostra: 9e6 }];
  let pedidos = 0;
  const fetch = async (u) => {
    pedidos++;
    const q = new URL(u).searchParams, p = Number(q.get('pagina'));
    const linhas = Array.from({ length: Number(q.get('limite')) }, (_, i) => ({ id: p * 100 + i + 1, nome: 'x', tipos: ['FIRE'], partidas: 1, winrate: 0.5 }));
    return { ok: true, text: async () => JSON.stringify({ linhas, amostra: 9e6, total: 900, temporadas: T }) };
  };
  const velho = JSON.stringify({ '2026-12-20|todas': { em: Date.now(), faixa: 'todas', temporada: '2026-12-20', linhas: [] } });
  const busca = new Function('fetch', 'fs', 'path', 'app', `${cod}; return buscarMetaPvp;`)(fetch, { readFileSync: () => velho, writeFileSync() {} }, { join: () => '' }, { getPath: () => '' });
  const d = await busca('', 'todas', false);
  assert.deepEqual([d.erro, d.linhas.length, d.mais.length, d.mais[0][0], d.linhas[0][2][0]], [undefined, 200, 200, 201, 'fire']);
  const n = pedidos; await busca('2026-12-20', 'todas', false);
  assert.equal(pedidos, n, 'a segunda leitura vem da cópia');
});
test('adversários prontos: 5 cada, sem repetir a espécie nem a forma, e só quem o catálogo conhece', () => {
  const l = duzentas.map((x, i) => ({ ...x, nome: i < 40 ? `Mega Bicho${Math.floor(i / 2)} ${i % 2 ? 'Y' : 'X'}` : `Bicho${i}` }));
  const p = P.prontos(l, AM, { conhece: (id) => id !== 1, temPassiva: (n) => /^Bicho/.test(n) });
  assert.deepEqual(p.map((t) => t.id), ['usados', 'topo', 'megas', 'passivas']);
  for (const t of p) { assert.equal(t.pks.length, 5); assert.equal(new Set(t.pks.map((x) => x.nome.replace(/^Mega | [XY]$/g, ''))).size, 5); assert.ok(t.pks.every((x) => x.id !== 1)); }
  assert.deepEqual(p[0].pks.map((x) => x.id), [2, 3, 5, 7, 9]);
  assert.ok(p[2].pks.every((x) => /^Mega/.test(x.nome)) && p[1].pks.every((x) => !/^Mega/.test(x.nome)));
  assert.deepEqual(P.prontos([], 0), []);
});
