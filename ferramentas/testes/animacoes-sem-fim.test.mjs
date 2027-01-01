// "Menos animações no jogo": só as animações CSS sem fim são canceladas, e só com o ajuste ligado.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../../webview-preload.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const ini = src.indexOf('function pararAnimacoesSemFim');
const codigo = src.slice(ini, src.indexOf('\n}', ini) + 2);

test('cancela as sem fim, deixa as que terminam e respeita o ajuste', () => {
  const anim = (iterations, animationName = 'x') => ({ animationName, effect: { getTiming: () => ({ iterations }) }, cancelada: false, cancel() { this.cancelada = true; } });
  let naPagina = [], ouvir;
  const window = {}; window.top = window;
  const document = { getAnimations: () => naPagina, addEventListener: (_t, fn) => { ouvir = fn; } };
  const aoComecar = (a) => ouvir({ target: { getAnimations: () => [a] } });
  new Function('window', 'document', `${codigo}; pararAnimacoesSemFim(false);`)(window, document);

  const antes = anim(Infinity); aoComecar(antes);
  assert.equal(antes.cancelada, false);

  const comFim = anim(1), script = anim(Infinity, undefined);
  script.animationName = undefined;
  naPagina = [antes, comFim, script];
  window.__pimPararAnim(true);
  assert.deepEqual([antes.cancelada, comFim.cancelada, script.cancelada], [true, false, false]);

  const nova = anim(Infinity); aoComecar(nova);
  assert.equal(nova.cancelada, true);
});
