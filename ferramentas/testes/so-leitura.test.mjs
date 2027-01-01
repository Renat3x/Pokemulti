// Desde 27/12/2026 os Termos do PokeIdle proíbem automação de fora do jogo. Este teste segura a regra: o app só manda ao jogo consultas de
// leitura, e nada na interface consulta o jogo por tempo. Uso: node --test ferramentas/testes/so-leitura.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const ler = (f) => fs.readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const LEITURA = ['ginasio.info', 'ginasio.painel', 'market.itens', 'market.meus', 'market.item', 'market.listar', 'market.anuncio', 'market.historicoGlobal'];
const preload = ler('webview-preload.js');

test('a página do jogo só manda consultas de leitura', () => {
  const tipos = [...preload.matchAll(/\bt: '([a-zA-Z.]+)'/g)].map((m) => m[1]);
  assert.ok(tipos.length >= 5);
  assert.deepEqual(tipos.filter((t) => !LEITURA.includes(t)), []);
  assert.equal([...preload.matchAll(/socketJogo\.send\(/g)].length, 2);   // ginásio e mercado
});

test('nenhum relógio da interface consulta o jogo', () => {
  for (const f of fs.readdirSync(new URL('../../', import.meta.url)).filter((x) => /^(mercado|pvp).*\.js$/.test(x))) {
    for (const linha of ler(f).split('\n')) if (/setInterval\(/.test(linha)) assert.ok(!/pedir\(|verificar\b|sincronizar|buscarMercado|atualizarMeus/.test(linha), `${f}: ${linha.trim()}`);
  }
});

test('o que vigia as contas fora da tela não clica no jogo', () => {
  const r = ler('renderer.js'), i = r.indexOf('async function vigiarForaDaTela');
  assert.ok(i > 0);
  assert.ok(!/ultraScript|economiaScript|aplicarUltra|aplicarEconomia|\.click\(/.test(r.slice(i, r.indexOf('setInterval(vigiarForaDaTela', i))));
});

test('todo script da tela existe e vai no .exe', () => {
  const files = JSON.parse(ler('package.json')).build.files;
  for (const [, s] of ler('index.html').matchAll(/<script src="([^"]+)"/g)) {
    assert.ok(fs.existsSync(new URL(`../../${s}`, import.meta.url)), s);
    if (!s.includes('/')) assert.ok(files.includes(s), `${s} fora do build.files`);
  }
});
