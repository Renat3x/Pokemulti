// Tela Ajustes: janela e inicialização (bandeja, iniciar com o Windows). As opções ficam em settings.json (via main.js).
// Também cuida da alça de largura da calculadora. A memória e o cache ficam em status.js; o tema, em renderer.js.
(function () {
  const $ = (id) => document.getElementById(id);
  try { localStorage.removeItem('pokeidle-multi-profiles-v1'); } catch (_) { /* a função de perfis foi removida: apaga o que ela guardava */ }

  async function carregar() {
    const s = await window.api.getSettings();
    if (!s) return;
    $('cfg-tray').checked = s.trayOnClose;
    $('cfg-auto').checked = s.autoStart;
    $('cfg-hidden').checked = s.startHidden;
    $('cfg-menos-anim').checked = s.menosAnimacoes;
    $('cfg-quadros').value = String(s.quadrosMapa || 60);
    $('cfg-sprites').value = String(s.spritesMs || 220);
    $('cfg-navegador').value = s.navegador || 'edge';
    const chrome = document.querySelector('#cfg-navegador option[value="chrome"]');
    if (chrome && !s.temChrome) chrome.textContent = 'Chrome (não encontrado: abre no padrão)';
    $('cfg-versao').checked = s.avisarVersao;
    $('cfg-auto').disabled = !s.packaged;
    $('cfg-hidden').disabled = !s.trayOnClose || !s.packaged || !s.autoStart;
    $('cfg-auto-nota').textContent = s.packaged ? 'Abre o app quando você entra no Windows.' : 'Só funciona no programa .exe.';
  }
  async function salvar() {
    const s = await window.api.setSettings({
      trayOnClose: $('cfg-tray').checked,
      autoStart: $('cfg-auto').checked,
      startHidden: $('cfg-hidden').checked,
      menosAnimacoes: $('cfg-menos-anim').checked
    });
    if (s) carregar();
  }
  // quadros do mapa e sprites: as contas abertas pegam na hora
  for (const [id, chave] of [['cfg-quadros', 'quadrosMapa'], ['cfg-sprites', 'spritesMs']]) {
    $(id).addEventListener('change', async (e) => {
      try { await window.api.setSettings({ [chave]: Number(e.target.value) }); } catch (_) { /* fica só nesta sessão */ }
    });
  }
  // o navegador é o mesmo da tela Lives: as duas listas andam juntas
  $('cfg-navegador').addEventListener('change', async (e) => {
    try { await window.api.setSettings({ navegador: e.target.value }); } catch (_) { /* fica só nesta sessão */ }
    if (window.livesDefinirNavegador) window.livesDefinirNavegador(e.target.value);
  });
  ['cfg-tray', 'cfg-auto', 'cfg-hidden', 'cfg-menos-anim'].forEach((id) => $(id).addEventListener('change', salvar));
  // resumo do PRIVACIDADE.md dentro do próprio app (o arquivo não vem junto do .exe)
  $('aj-privacidade').addEventListener('click', () => window.pimAvisar({
    titulo: 'O que fica guardado, e só neste computador',
    texto: 'Logins e cookies de cada conta do jogo e das lives (cada uma isolada), nomes das contas, preferências, canais das lives, metas e avisos do Mercado, os valores da recompra, a lista de chefes lida do jogo, números do Farm e o histórico da calculadora. Nada disso é enviado: o app não tem servidor, telemetria nem atualização automática. Para apagar tudo, feche o app e apague a pasta %APPDATA%\\pokeidle-multi.',
  }));
  // versão do app e aviso de versão nova (desligado em versao.js, só o número aparece)
  function mostrarVersao(v) {
    if (!v) return;
    $('aj-versao-num').textContent = `Pokemulti ${v.atual}`;
    for (const id of ['aj-versao-ver', 'aj-versao-linha', 'aj-versao-estado']) $(id).hidden = !v.ligado;
    $('aj-dot').hidden = !v.nova || !$('cfg-versao').checked;
    $('aj-nova').hidden = !v.nova;
    if (v.nova) {
      $('aj-nova-titulo').textContent = `Saiu a versão ${v.nova}`;
      $('aj-nova-texto').textContent = `Você está na ${v.atual}. Baixe o novo programa, feche o Pokemulti e troque o arquivo: logins e preferências continuam.`;
    }
    const quando = v.em ? new Date(v.em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '';
    $('aj-versao-estado').textContent = v.erro === 'rede' ? 'Não deu para consultar o GitHub agora. Confira a internet e tente de novo em um minuto.'
      : !v.em ? 'Ainda não procurou versão nova.'
      : v.erro === 'sem-release' ? `Nenhuma versão publicada ainda (${quando}).`
      : v.nova ? `A ${v.nova} já saiu (${quando}).`
      : `É a mais nova (${quando}).`;
  }
  const lerVersao = async () => { try { mostrarVersao(await window.api.versao()); } catch (_) { /* fica sem o número */ } };
  $('aj-versao-ver').addEventListener('click', async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    $('aj-versao-estado').textContent = 'Procurando…';
    try { mostrarVersao(await window.api.versao(true)); } catch (_) { lerVersao(); }
    b.disabled = false;
  });
  $('aj-nova-baixar').addEventListener('click', () => window.api.baixarVersao());
  $('cfg-versao').addEventListener('change', async (e) => {
    try { await window.api.setSettings({ avisarVersao: e.target.checked }); } catch (_) { /* fica só nesta sessão */ }
    lerVersao();
  });
  window.api.onVersaoMudou(lerVersao);

  window.ajustesAbriu = () => carregar().then(lerVersao);   // lives.js chama ao abrir a tela
  window.ajustesAbriu();
})();

/* ---------- largura da calculadora: arraste a alça (duplo clique alterna 480 / 760) ---------- */
(function () {
  const rs = document.getElementById('calc-resizer');
  if (!rs) return;
  const MIN = 340;
  // o jogo precisa de ~460px para a tela dele caber sem corte; a calculadora cede espaço até o mínimo dela
  const RESERVA_JOGO = 80 + 460;   // trilho + jogo
  const maxW = () => Math.max(MIN, Math.min(1100, innerWidth - RESERVA_JOGO));
  // guardar = false: só encaixa na janela atual (ao redimensionar), sem trocar a largura que a pessoa escolheu
  function setW(w, guardar = true) {
    w = Math.round(Math.min(maxW(), Math.max(MIN, w)));
    document.documentElement.style.setProperty('--calc-w', w + 'px');
    if (guardar) state.calcW = w;
    return w;
  }
  setW(state.calcW || 480, false);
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
  addEventListener('resize', () => setW(state.calcW || 480, false));
})();
