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

  // Aviso curto no rodapé, com "Desfazer" (some sozinho em 7 s) ou só o texto (pimAviso, some em 6 s)
  let caixa = null;
  let timer = null;
  // Com uma janela modal aberta, tudo fora dela fica inerte: o aviso entra na janela, para o "Desfazer" continuar clicável.
  // Quando a janela fecha, o aviso volta para o body (a janela costuma ser removida ao fechar).
  const voltarAoBody = () => { if (caixa && caixa.parentNode !== document.body) document.body.appendChild(caixa); };
  function lugarDoAviso() {
    const modais = [...document.querySelectorAll('dialog[open]')].filter((d) => d.matches(':modal'));
    const d = modais[modais.length - 1];
    if (!d) return document.body;
    if (!d.__pimAviso) { d.__pimAviso = true; d.addEventListener('close', voltarAoBody); }
    return d;
  }
  function rodape(texto, desfazer) {
    if (!caixa) {
      caixa = document.createElement('div');
      caixa.className = 'pim-desfazer';
      caixa.setAttribute('role', 'status');
    }
    const lugar = lugarDoAviso();
    if (caixa.parentNode !== lugar) lugar.appendChild(caixa);
    clearTimeout(timer);
    const msg = document.createElement('span');
    msg.textContent = texto;
    const filhos = [msg];
    if (desfazer) filhos.push(botao('Desfazer', 'btn', () => { clearTimeout(timer); caixa.hidden = true; desfazer(); }));
    caixa.classList.toggle('so-texto', !desfazer);
    caixa.replaceChildren(...filhos);
    caixa.hidden = false;
    timer = setTimeout(() => { caixa.hidden = true; }, desfazer ? 7000 : 6000);
  }
  window.pimDesfazer = (texto, desfazer) => rodape(texto, desfazer);
  window.pimAviso = (texto) => rodape(texto, null);
})();
