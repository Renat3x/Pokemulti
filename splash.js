// Abertura: um brilho diagonal passa pelos óculos da tartaruga, da esquerda para a direita.
// A máscara dos óculos é uma imagem pré-calculada (assets/turtle-mask.png). O canvas só
// desenha por cima; nunca lê pixels (por isso funciona em file://, sem "canvas tainted").
(function () {
  const shine = document.getElementById('shine');
  const ctx = shine.getContext('2d');
  const S = 512;
  const MIN_X = 51, MAX_X = 344;   // extensão horizontal dos óculos na máscara

  const mask = new Image();
  mask.src = 'assets/turtle-mask.png';

  function animar() {
    const LARG = 70;          // largura do feixe de luz
    const INCL = -0.42;       // inclinação do feixe
    const DUR = 1100;         // tempo de uma passada (ms)
    const PAUSA = 450;        // descanso entre passadas (ms)
    const ini = MIN_X - LARG - 40;
    const fim = MAX_X + LARG + 160;
    const inicio = performance.now();

    function quadro(agora) {
      const ciclo = (agora - inicio) % (DUR + PAUSA);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, S, S);
      if (ciclo < DUR) {
        const k = ciclo / DUR;
        const e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        const x = ini + (fim - ini) * e;
        const g = ctx.createLinearGradient(x, 0, x + LARG, 0);
        g.addColorStop(0, 'rgba(255,255,255,0)');
        g.addColorStop(0.5, 'rgba(255,255,255,.95)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.setTransform(1, 0, INCL, 1, 0, 0);
        ctx.fillStyle = g;
        ctx.fillRect(x - 60, 0, LARG + 120, S);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalCompositeOperation = 'destination-in';
        ctx.drawImage(mask, 0, 0);
      }
      requestAnimationFrame(quadro);
    }
    requestAnimationFrame(quadro);
  }

  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return; // sem brilho para quem pediu menos movimento
  if (mask.complete && mask.naturalWidth) animar();
  else mask.addEventListener('load', animar, { once: true });
})();