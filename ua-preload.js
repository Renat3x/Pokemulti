'use strict';
// Preload de sessão (contas do jogo e contas das lives): faz o navigator.userAgentData listar a marca "Google Chrome",
// como num Chrome de verdade. O Google usa isso para decidir se aceita o login ("navegador ou app não seguro").
// O mesmo ajuste vai no cabeçalho Sec-CH-UA (main.js). Não lê nem envia nada.
// Só nas páginas do Google (o login "Entrar com o Google"). No jogo, na verificação da Cloudflare e nas lives nada é alterado: a
// Cloudflare percebe a troca (getter que não é do navegador, marca diferente da do quadro dela) e trava em "Verificando…".
const { webFrame } = require('electron');

const FULL = process.versions.chrome || '130.0.0.0';
const MAJOR = FULL.split('.')[0];
const paginaDoGoogle = /(^|\.)(google\.com|youtube\.com)$/.test(location.hostname);

if (paginaDoGoogle) try {
  webFrame.executeJavaScript(`(() => {
    try {
      const uad = navigator.userAgentData;
      if (!uad) throw new Error('sem userAgentData');   // cai no catch: os ajustes abaixo continuam
      const proto = Object.getPrototypeOf(uad);
      const marcas = (cheia) => [
        { brand: 'Chromium', version: cheia ? ${JSON.stringify(FULL)} : ${JSON.stringify(MAJOR)} },
        { brand: 'Google Chrome', version: cheia ? ${JSON.stringify(FULL)} : ${JSON.stringify(MAJOR)} },
        { brand: 'Not?A_Brand', version: cheia ? '99.0.0.0' : '99' },
      ];
      Object.defineProperty(proto, 'brands', { get() { return marcas(false); }, configurable: true });
      const original = proto.getHighEntropyValues;
      proto.getHighEntropyValues = function (hints) {
        return original.call(this, hints).then((r) => {
          if (r && r.brands) r.brands = marcas(false);
          if (r && r.fullVersionList) r.fullVersionList = marcas(true);
          return r;
        });
      };
      const json = proto.toJSON;
      if (json) proto.toJSON = function () { const o = json.call(this); o.brands = marcas(false); return o; };
    } catch (_) { /* não interfere na página */ }

    // Um Chrome de verdade tem window.chrome com app/csi/loadTimes; no Electron ele vem vazio, o que entrega o app embutido.
    try {
      const chrome = window.chrome || (window.chrome = {});
      const agora = () => Date.now() / 1000;
      if (!chrome.app) chrome.app = {
        isInstalled: false,
        InstallState: { DISABLED: 'disabled', INSTALLED: 'installed', NOT_INSTALLED: 'not_installed' },
        RunningState: { CANNOT_RUN: 'cannot_run', READY_TO_RUN: 'ready_to_run', RUNNING: 'running' },
        getDetails() { return null; }, getIsInstalled() { return false; }, runningState() { return 'cannot_run'; },
      };
      if (!chrome.csi) chrome.csi = function csi() {
        const t = performance.timing;
        return { onloadT: t.domContentLoadedEventEnd, startE: t.navigationStart, pageT: performance.now(), tran: 15 };
      };
      if (!chrome.loadTimes) chrome.loadTimes = function loadTimes() {
        const t = performance.timing;
        return {
          requestTime: t.navigationStart / 1000, startLoadTime: t.navigationStart / 1000, commitLoadTime: t.responseStart / 1000,
          finishDocumentLoadTime: t.domContentLoadedEventEnd / 1000, finishLoadTime: t.loadEventEnd / 1000, firstPaintTime: agora(),
          firstPaintAfterLoadTime: 0, navigationType: 'Other', wasFetchedViaSpdy: true, wasNpnNegotiated: true, npnNegotiatedProtocol: 'h2',
          wasAlternateProtocolAvailable: false, connectionInfo: 'h2',
        };
      };
    } catch (_) { /* não interfere na página */ }

    // Idiomas como num Chrome com o idioma do sistema (o Electron manda só um) e notificações "ainda não decididas".
    try {
      const base = navigator.languages && navigator.languages.length ? Array.from(navigator.languages) : ['pt-BR'];
      const extras = base[0] && base[0].includes('-') ? [base[0], base[0].split('-')[0], 'en-US', 'en'] : [base[0], 'en-US', 'en'];
      const langs = Object.freeze([...new Set(extras)]);
      Object.defineProperty(Navigator.prototype, 'languages', { get() { return langs; }, configurable: true });
    } catch (_) { /* não interfere na página */ }
    try {
      if (typeof Notification !== 'undefined' && Notification.permission === 'denied') {
        Object.defineProperty(Notification, 'permission', { get() { return 'default'; }, configurable: true });
        const consulta = navigator.permissions && navigator.permissions.query;
        if (consulta) navigator.permissions.query = function (d) {
          if (d && d.name === 'notifications') return Promise.resolve({ state: 'prompt', onchange: null, addEventListener() {}, removeEventListener() {} });
          return consulta.call(this, d);
        };
      }
    } catch (_) { /* não interfere na página */ }
  })()`).catch(() => {});
} catch (_) { /* página ainda não pronta */ }
