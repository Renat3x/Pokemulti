// Nome do app + cabeça da tartaruga de óculos.
// - ao passar o mouse: um brilho passa pelos óculos e um laranja cruza o texto (que segue branco)
// - tudo local; o canvas só desenha (a máscara dos óculos é uma imagem pré-calculada)
(function () {
  const brand = document.getElementById('brand');
  const nome = document.getElementById('brand-name');
  if (!brand || !nome) return;

  // cada letra num <span> para o laranja "cruzar" o texto em sequência
  const texto = nome.textContent;
  nome.setAttribute('aria-label', texto);
  nome.textContent = '';
  [...texto].forEach((c, i) => {
    const s = document.createElement('span');
    s.className = 'ch';
    s.style.setProperty('--i', String(i));
    s.setAttribute('aria-hidden', 'true');
    s.textContent = c === ' ' ? '\u00a0' : c;
    nome.appendChild(s);
  });

  // brilho nos óculos
  const canvas = document.getElementById('head-shine');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const S = 256, MIN_X = 7, MAX_X = 230;
  const LARG = 46, INCL = -0.42, DUR = 700, PAUSA = 380;
  const mask = new Image();
  mask.src = 'assets/head-mask.png';

  let hover = false, rodando = false, inicio = 0;

  function limpar() { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'source-over'; ctx.clearRect(0, 0, S, S); }

  function quadro(agora) {
    const ciclo = (agora - inicio) % (DUR + PAUSA);
    limpar();
    if (ciclo < DUR) {
      const k = ciclo / DUR;
      const e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      const ini = MIN_X - LARG - 20, fim = MAX_X + LARG + 90;
      const x = ini + (fim - ini) * e;
      const g = ctx.createLinearGradient(x, 0, x + LARG, 0);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.5, 'rgba(255,255,255,1)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.setTransform(1, 0, INCL, 1, 0, 0);
      ctx.fillStyle = g;
      ctx.fillRect(x - 40, 0, LARG + 80, S);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'destination-in';
      ctx.drawImage(mask, 0, 0);
    }
    // continua enquanto o mouse estiver em cima; ao sair, termina a passada em curso
    if (hover || ciclo < DUR) requestAnimationFrame(quadro);
    else { rodando = false; limpar(); }
  }

  const semMovimento = window.matchMedia('(prefers-reduced-motion: reduce)');
  function comecar() {
    if (semMovimento.matches) return;   // "reduzir movimento" do Windows: sem o brilho, como já fica sem o giro da cabeça
    hover = true;
    if (rodando) return;
    rodando = true;
    inicio = performance.now();
    requestAnimationFrame(quadro);
  }
  brand.addEventListener('pointerenter', comecar);
  brand.addEventListener('pointerleave', () => { hover = false; });
})();