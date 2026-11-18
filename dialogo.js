// Janelas de confirmação e aviso no estilo do app (no lugar do confirm/alert do Windows) e o aviso curto com "Desfazer".
// Usa <dialog> do próprio navegador: prende o foco, fecha com Esc e devolve o foco ao que estava antes.
(() => {
  'use strict';
  const botao = (texto, classe, onClick) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = classe;
    b.textContent = texto;
    b.addEventListener('click', onClick);
    return b;
  };

  function abrir({ titulo, texto, ok = 'OK', cancelar = '', perigo = false }) {
    return new Promise((resolve) => {
      const antes = document.activeElement;
      const d = document.createElement('dialog');
      d.className = 'pim-dialogo';
      const h = document.createElement('h3');
      h.textContent = titulo;
      d.appendChild(h);
      if (texto) {
        const p = document.createElement('p');
        p.textContent = texto;
        d.appendChild(p);
      }
      let resultado = false;
      const acoes = document.createElement('div');
      acoes.className = 'pim-dialogo-acoes';
      const nao = cancelar ? botao(cancelar, 'btn', () => d.close()) : null;
      const sim = botao(ok, perigo ? 'btn perigo' : 'btn pr', () => { resultado = true; d.close(); });
      if (nao) acoes.appendChild(nao);
      acoes.appendChild(sim);
      d.appendChild(acoes);
      d.addEventListener('close', () => {
        d.remove();
        if (antes && antes.isConnected && typeof antes.focus === 'function') antes.focus();
        resolve(resultado);
      });
      document.body.appendChild(d);
      d.showModal();
      // ação perigosa: o foco começa em "Cancelar", para um Enter distraído não apagar nada
      (perigo && nao ? nao : sim).focus();
    });
  }

  window.pimConfirmar = (o) => abrir({ cancelar: 'Cancelar', ...o });
  window.pimAvisar = (o) => abrir({ ok: 'Entendi', ...o });

  // Aviso curto no rodapé com "Desfazer" (some sozinho em 7 s)
  let caixa = null;
  let timer = null;
  window.pimDesfazer = (texto, desfazer) => {
    if (!caixa) {
      caixa = document.createElement('div');
      caixa.className = 'pim-desfazer';
      caixa.setAttribute('role', 'status');
      document.body.appendChild(caixa);
    }
    clearTimeout(timer);
    const msg = document.createElement('span');
    msg.textContent = texto;
    const b = botao('Desfazer', 'btn', () => { clearTimeout(timer); caixa.hidden = true; desfazer(); });
    caixa.replaceChildren(msg, b);
    caixa.hidden = false;
    timer = setTimeout(() => { caixa.hidden = true; }, 7000);
  };
})();
