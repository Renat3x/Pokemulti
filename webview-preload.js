const { ipcRenderer, webFrame } = require('electron');

// Preload dos quadrantes (webviews). Roda antes dos scripts da página e injeta a
// extensão "/hunt" (pasta hunt/) no mundo da página, só em pokeidle.io (quadro principal).
if (location.protocol === 'https:' && location.hostname === 'pokeidle.io' && window === window.top) {
  // A janelinha Pocket do jogo tenta abrir uma janela de Picture-in-Picture do sistema, que o Electron não
  // consegue mostrar: a cena era movida para lá e a conta ficava numa tela cinza (principalmente depois do
  // Modo Economia). Sem essas APIs o jogo usa o cartão flutuante dentro da própria página.
  try {
    webFrame.executeJavaScript(`(() => {
      try { delete window.documentPictureInPicture; } catch (_) {}
      try { Object.defineProperty(document, 'pictureInPictureEnabled', { value: false, configurable: true }); } catch (_) {}
    })()`).catch(() => {});
  } catch (_) { /* página ainda não pronta */ }
  try {
    const src = ipcRenderer.sendSync('hunt-sources');
    if (src && typeof src.js === 'string') {
      webFrame.executeJavaScript(src.js).catch((e) => console.error('[hunt]', e));
      if (src.css) webFrame.insertCSS(src.css);
      // tema da interface (Moderno ou Pixel art): o /hunt troca de visual junto com o app
      if (src.tema === 'pixel' || src.tema === 'moderno') {
        webFrame.executeJavaScript(`(() => { const t = '${src.tema}'; const set = () => { if (document.documentElement) document.documentElement.dataset.pihTema = t; }; set(); document.addEventListener('DOMContentLoaded', set); })()`).catch(() => {});
      }
    }
  } catch (e) {
    console.error('[hunt] falha ao injetar', e);
  }
}
