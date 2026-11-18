// Janela solta do /hunt (acréscimo do Pokemulti; src/ da extensão fica intacto).
//
// - arrastar: segure o cabeçalho ("Onde caçar?") e mova
// - redimensionar: arraste a borda direita, a de baixo ou o canto inferior direito
// - a janela não fecha mais ao clicar fora (fecha no ×, no botão /hunt ou com Esc)
// - posição e tamanho ficam salvos e voltam na próxima abertura
// - o botão /hunt fica sempre na aba "Em campo", logo acima do pokémon (sem o "Apontar" da extensão)
// Roda antes de src/ui.js (ver ordem em main.js).
(function (root) {
  'use strict';
  const CHAVE = 'pokeidle-hunt:flutuante:v1';
  const MIN_W = 420;
  const MIN_H = 260;
  const BORDA = 7;   // espessura da zona de redimensionar nas bordas
  const CANTO = 18;  // lado da zona do canto

  // O ui.js fecha o painel num pointerdown fora dele. Aqui esse ouvinte não é registrado,
  // para a janela poder ficar aberta enquanto você joga. (Se a extensão renomear a função,
  // volta ao comportamento original sem quebrar nada.)
  const addOriginal = root.addEventListener;
  root.addEventListener = function (tipo, fn, opcoes) {
    if (tipo === 'pointerdown' && typeof fn === 'function' && fn.name === 'aoClicarFora') return undefined;
    return addOriginal.call(this, tipo, fn, opcoes);
  };

  // O botão /hunt fica sempre no mesmo lugar: na aba "Em campo", logo acima do pokémon (o card #ativo-card do jogo).
  // Quando a extensão não acha esse card a tempo, ela oferece "Apontar" outro ponto e o guarda por conta; esse ponto passava a
  // valer sempre, mesmo com o card de volta, e o botão flutuava fora do lugar (ex.: em cima do personagem, sobre o topo).
  // Aqui o ponto guardado é apagado antes do ui.js ler, e o aviso "Apontar" e o botão flutuante somem pelo theme.css.
  try { localStorage.removeItem('pokeidle-hunt:alvo:v1'); } catch { /* sem armazenamento */ }

  let geo = null;
  try { geo = JSON.parse(localStorage.getItem(CHAVE)); } catch { geo = null; }
  const salvar = () => { try { localStorage.setItem(CHAVE, JSON.stringify(geo)); } catch { /* sem armazenamento */ } };

  function limitar(g) {
    const w = Math.min(Math.max(MIN_W, g.w), Math.max(MIN_W, innerWidth - 8));
    const h = Math.min(Math.max(MIN_H, g.h), Math.max(MIN_H, innerHeight - 8));
    const x = Math.min(Math.max(0, g.x), Math.max(0, innerWidth - Math.min(w, 120)));
    const y = Math.min(Math.max(0, g.y), Math.max(0, innerHeight - 48));
    return { x, y, w: Math.min(w, Math.max(MIN_W, innerWidth - x)), h: Math.min(h, Math.max(MIN_H, innerHeight - y)) };
  }

  function aplicar(el) {
    el.style.setProperty('--fx', `${geo.x}px`);
    el.style.setProperty('--fy', `${geo.y}px`);
    el.style.setProperty('--fw', `${geo.w}px`);
    el.style.setProperty('--fh', `${geo.h}px`);
  }

  function zona(ev, el) {
    const r = el.getBoundingClientRect();
    const dx = r.right - ev.clientX;
    const dy = r.bottom - ev.clientY;
    if (dx < CANTO && dy < CANTO) return 'se';
    if (dx < BORDA) return 'e';
    if (dy < BORDA) return 's';
    const t = ev.target;
    if (t.closest?.('.pih-cab') && !t.closest('button, a, input, select, label')) return 'mover';
    return null;
  }
  const CURSOR = { se: 'nwse-resize', e: 'ew-resize', s: 'ns-resize', mover: 'grab' };

  function ativar(el) {
    if (el.dataset.flut) return;
    // O ui.js acabou de posicionar o painel: parte dali se não houver posição salva.
    const r = el.getBoundingClientRect();
    geo = limitar(geo ?? { x: r.left, y: r.top, w: r.width || 640, h: Math.min(innerHeight * 0.78, 760) });
    el.dataset.flut = '1';
    aplicar(el);

    let arrasto = null;
    el.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0) return;
      const modo = zona(ev, el);
      if (!modo) return;
      ev.preventDefault();
      el.setPointerCapture(ev.pointerId);
      arrasto = { modo, x0: ev.clientX, y0: ev.clientY, g0: { ...geo } };
      if (modo === 'mover') el.style.cursor = 'grabbing';
    });
    el.addEventListener('pointermove', (ev) => {
      if (!arrasto) { el.style.cursor = CURSOR[zona(ev, el)] ?? ''; return; }
      const dx = ev.clientX - arrasto.x0;
      const dy = ev.clientY - arrasto.y0;
      const g = { ...arrasto.g0 };
      if (arrasto.modo === 'mover') { g.x += dx; g.y += dy; }
      if (arrasto.modo === 'e' || arrasto.modo === 'se') g.w += dx;
      if (arrasto.modo === 's' || arrasto.modo === 'se') g.h += dy;
      geo = limitar(g);
      aplicar(el);
    });
    const soltar = (ev) => {
      if (!arrasto) return;
      arrasto = null;
      try { el.releasePointerCapture(ev.pointerId); } catch { /* já solto */ }
      el.style.cursor = '';
      salvar();
    };
    el.addEventListener('pointerup', soltar);
    el.addEventListener('pointercancel', soltar);
  }

  // Mantém a janela dentro da tela quando a janela do app muda de tamanho.
  root.addEventListener('resize', () => {
    const el = document.querySelector('.pih-painel[data-flut]');
    if (!el || !geo) return;
    geo = limitar(geo);
    aplicar(el);
  });

  function observar() {
    const olhar = (nos) => {
      for (const n of nos) if (n.nodeType === 1 && n.classList.contains('pih-painel')) ativar(n);
    };
    new MutationObserver((muts) => { for (const m of muts) olhar(m.addedNodes); })
      .observe(document.body, { childList: true });
    olhar(document.body.children);
  }
  if (document.body) observar();
  else document.addEventListener('DOMContentLoaded', observar, { once: true });
})(globalThis);
