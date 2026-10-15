// Janelinha "Opções" (bandeja / iniciar com o Windows) e controle das janelinhas da barra.
// As opções ficam em settings.json (via main.js).
(function () {
  const $ = (id) => document.getElementById(id);
  // a feature "Perfis de layout" foi removida: apaga o que ela tinha guardado
  try { localStorage.removeItem('pokeidle-multi-profiles-v1'); } catch (_) { /* sem armazenamento */ }

  /* ---------- janelinhas: só uma aberta por vez; o botão aberto fica em destaque ---------- */
  const POPS = [['btn-config', 'pop-config'], ['btn-status', 'pop-status'], ['btn-streams', 'pop-streams']];
  function fecharPops(exceto) {
    POPS.forEach(([b, p]) => {
      if (p === exceto) return;
      $(p).hidden = true;
      $(b).classList.remove('on');
    });
  }
  POPS.forEach(([b, p]) => $(b).addEventListener('click', (e) => {
    e.stopPropagation();
    const abrir = $(p).hidden;
    fecharPops(abrir ? p : null);
    $(p).hidden = !abrir;
    $(b).classList.toggle('on', abrir);
    if (abrir && p === 'pop-config') carregarOpcoes();
  }));
  document.addEventListener('click', (e) => { if (!e.target.closest('.pop')) fecharPops(null); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') fecharPops(null); });

  /* ---------- opções (bandeja / iniciar com o Windows) ---------- */
  async function carregarOpcoes() {
    const s = await window.api.getSettings();
    if (!s) return;
    $('cfg-tray').checked = s.trayOnClose;
    $('cfg-auto').checked = s.autoStart;
    $('cfg-hidden').checked = s.startHidden;
    $('cfg-auto').disabled = !s.packaged;
    $('cfg-hidden').disabled = !s.trayOnClose || !s.packaged;
    $('cfg-auto-nota').textContent = s.packaged ? 'Abre o app quando você entra no Windows.' : 'Disponível só no executável (não no npm start).';
  }
  async function salvarOpcoes() {
    const s = await window.api.setSettings({
      trayOnClose: $('cfg-tray').checked,
      autoStart: $('cfg-auto').checked,
      startHidden: $('cfg-hidden').checked
    });
    if (s) carregarOpcoes();
  }
  ['cfg-tray', 'cfg-auto', 'cfg-hidden'].forEach((id) => $(id).addEventListener('change', salvarOpcoes));
})();

/* ---------- largura da calculadora: arraste a alça (duplo clique alterna 480 / 760) ---------- */
(function () {
  const rs = document.getElementById('calc-resizer');
  if (!rs) return;
  const MIN = 340;
  const maxW = () => Math.max(MIN, Math.min(1100, innerWidth - 380));
  function setW(w) {
    w = Math.round(Math.min(maxW(), Math.max(MIN, w)));
    document.documentElement.style.setProperty('--calc-w', w + 'px');
    state.calcW = w;
    return w;
  }
  setW(state.calcW || 480);
  rs.addEventListener('pointerdown', (e) => {
    rs.setPointerCapture(e.pointerId);
    document.body.classList.add('resizing');
    rs.classList.add('drag');
  });
  rs.addEventListener('pointermove', (e) => {
    if (!rs.hasPointerCapture(e.pointerId)) return;
    setW(innerWidth - e.clientX - 4);
  });
  const fim = (e) => {
    if (rs.hasPointerCapture(e.pointerId)) rs.releasePointerCapture(e.pointerId);
    document.body.classList.remove('resizing');
    rs.classList.remove('drag');
    save();
  };
  rs.addEventListener('pointerup', fim);
  rs.addEventListener('pointercancel', fim);
  rs.addEventListener('dblclick', () => { setW(state.calcW >= 700 ? 480 : 760); save(); });
  addEventListener('resize', () => setW(state.calcW || 480));
})();