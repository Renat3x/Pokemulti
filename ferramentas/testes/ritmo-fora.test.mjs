// Economia por foco: a conta fora da tela desenha 1 quadro por segundo e volta ao ritmo normal ao voltar para a tela.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../../webview-preload.js', import.meta.url), 'utf8');
const ini = src.indexOf('function limitarRitmo');
const limitarRitmo = src.slice(ini, src.indexOf('\n}', ini) + 2);

test('fora da tela o desenho quase para, e volta ao normal', () => {
  let agora = 0, prox = 1;
  const filas = new Map();
  const marcar = (fn, ms, repete) => { const id = prox++; filas.set(id, { fn, em: agora + ms, ms, repete }); return id; };
  const window = { requestAnimationFrame: (cb) => marcar(() => cb(agora), 16), cancelAnimationFrame: (id) => filas.delete(id), setInterval: (fn, ms) => marcar(fn, ms, true) };
  window.top = window;
  new Function('window', 'performance', 'setTimeout', 'clearTimeout', `${limitarRitmo}; limitarRitmo(60, 220);`)(
    window, { now: () => agora }, (fn, ms) => marcar(fn, ms), (id) => filas.delete(id));
  const correr = (ms) => {
    for (const fim = agora + ms; agora < fim; agora++) for (const [id, t] of [...filas]) {
      if (t.em > agora) continue;
      if (t.repete) t.em = agora + t.ms; else filas.delete(id);
      t.fn();
    }
  };
  let quadros = 0, trocas = 0;
  const laco = () => { quadros++; window.requestAnimationFrame(laco); };
  laco();
  window.__pimFora = true;
  window.setInterval(() => trocas++, 220);   // sprite criado com a conta fora da tela
  correr(1000); quadros = trocas = 0;
  correr(10000);
  assert.ok(quadros <= 11, `${quadros} quadros em 10 s`);
  assert.ok(trocas <= 5, `${trocas} trocas em 10 s`);
  window.__pimFora = false;
  correr(1100); quadros = trocas = 0;
  correr(1000);
  assert.ok(quadros > 50, `${quadros} quadros em 1 s`);
  assert.ok(trocas >= 4, `${trocas} trocas em 1 s`);
});
