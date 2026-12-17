// Ajustes > Memória e cache: quanto o app usa (total, por origem, por conta e ao longo do tempo), o cache acumulado e o botão
// "Otimizar agora" (limpa só caches; não apaga logins nem dados dos sites). Tudo local: a memória vem das métricas dos próprios
// processos do app e o histórico fica só na memória enquanto o app está aberto.
(function () {
  const $ = (id) => document.getElementById(id);
  const GB = 1073741824;
  const MB = 1048576;
  const HIST_MAX = 240;
  const RAPIDO_MS = 3000;     // tela Ajustes à vista
  const LENTO_MS = 15000;     // fora dela: só o suficiente para manter o gráfico e o alerta
  const COR = { jogo: '#ff7a1a', lives: '#d9d9de', interface: '#ffb27a', nucleo: '#8a8a92', dividida: '#55555c' };   // sol, mar, poente e tinta-3 (tokens.css); dividida: tinta-3 mais escura

  const gb = (b) => (b / GB).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const mb = (b) => Math.round(b / MB).toLocaleString('pt-BR') + ' MB';
  const naTela = () => document.getElementById('views').dataset.view === 'ajustes';

  // preferências desta tela (só o limite de alerta; a limpeza automática fica em settings.json, no processo principal)
  const PREFS = 'pim-sistema-v1';
  let prefs = { alertaGB: 4 };
  try { const l = JSON.parse(localStorage.getItem(PREFS)); if (l && [0, 3, 4, 5].includes(l.alertaGB)) prefs.alertaGB = l.alertaGB; } catch (_) { /* padrão */ }
  const salvarPrefs = () => { try { localStorage.setItem(PREFS, JSON.stringify(prefs)); } catch (_) { /* sem armazenamento */ } };

  const hist = [];     // { t, total, jogo, lives }
  let ultima = null;
  let cacheBytes = null;
  let ultimaLimpeza = null;
  let alertou = false;

  function nome(i) { return (typeof state !== 'undefined' && state.cells[i] && state.cells[i].name) || `Conta ${i + 1}`; }

  /* ---------- gráfico dos últimos minutos ---------- */
  function desenharGrafico() {
    const el = $('sys-chart');
    if (hist.length < 2) { el.innerHTML = '<div class="lv-muted" style="font-size:12px;padding:10px 0">Coletando dados… o gráfico aparece em alguns segundos.</div>'; return; }
    // largura real do quadro: o SVG fica em escala 1:1 e os rótulos do eixo saem no mesmo tamanho do resto do texto
    const W = Math.round(el.clientWidth) || 400, H = 110, L = 34, R = 8, T = 8, B = 18;
    const max = Math.max(...hist.map((h) => h.total)) * 1.15 || GB;
    const t0 = hist[0].t, t1 = hist[hist.length - 1].t || t0 + 1;
    const x = (t) => L + ((t - t0) / Math.max(1, t1 - t0)) * (W - L - R);
    const y = (v) => T + (1 - v / max) * (H - T - B);
    const linha = (campo) => hist.map((h, i) => `${i ? 'L' : 'M'}${x(h.t).toFixed(1)} ${y(h[campo]).toFixed(1)}`).join(' ');
    let grade = '';
    for (let k = 0; k <= 2; k++) {
      const v = (max * k) / 2;
      const yy = y(v);
      grade += `<line class="sys-grade" x1="${L}" y1="${yy.toFixed(1)}" x2="${W - R}" y2="${yy.toFixed(1)}"/><text class="sys-eixo" x="${L - 5}" y="${(yy + 3).toFixed(1)}" text-anchor="end">${gb(v)}</text>`;
    }
    const minutos = Math.max(1, Math.round((t1 - t0) / 60000));
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Uso de memória nos últimos ${minutos} minutos">${grade}
      <path class="sys-linha" d="${linha('total')}" stroke="${COR.jogo}"/>
      <path class="sys-linha" d="${linha('jogoLives')}" stroke="${COR.lives}"/>
      <text class="sys-eixo" x="${L}" y="${H - 3}">há ${minutos} min</text><text class="sys-eixo" x="${W - R}" y="${H - 3}" text-anchor="end">agora</text></svg>
      <div class="sys-legend" style="margin-top:2px"><span><i style="background:${COR.jogo}"></i>Total do app</span><span><i style="background:${COR.lives}"></i>Contas e lives</span></div>`;
  }

  /* ---------- tela ---------- */
  function limiteBytes() { return prefs.alertaGB > 0 ? prefs.alertaGB * GB : 0; }

  function desenhar() {
    const m = ultima;
    if (!m) return;
    const jogo = m.contas.reduce((s, c) => s + c.bytes, 0);
    const lives = (m.lives || []).reduce((s, c) => s + c.bytes, 0);
    const lim = limiteBytes();
    const refAlto = lim || 5 * GB;
    const nivel = m.total >= refAlto ? 'bad' : m.total >= refAlto * 0.75 ? 'warn' : 'ok';

    $('sys-total').textContent = `${gb(m.total)} GB`;
    // CPU como no Gerenciador de Tarefas (% do PC inteiro, desde a leitura anterior)
    const cpuDe = (v) => (typeof v !== 'number' ? '' : v < 1 ? '<1%' : `${Math.round(v)}%`);
    $('sys-sub').textContent = `em uso pelo app · ${m.processos} processos${m.cpu ? ` · CPU ${cpuDe(m.cpu.total)}` : ''}`;
    const chip = $('sys-nivel');
    chip.className = `chip ${nivel}`;
    chip.textContent = nivel === 'bad' ? (lim ? 'acima do limite' : 'muito alto') : nivel === 'warn' ? 'alto' : 'normal';

    const partes = [['jogo', 'Jogo', jogo], ['lives', 'Lives', lives], ['interface', 'Interface', m.interface], ['nucleo', 'Base do app', m.outros]];
    if (m.dividida) partes.push(['dividida', 'Dividida', m.dividida]);
    const soma = partes.reduce((s, p) => s + p[2], 0) || 1;
    $('sys-stack').innerHTML = partes.map(([k, , b]) => `<i style="width:${((b / soma) * 100).toFixed(1)}%;background:${COR[k]}"></i>`).join('');
    $('sys-legend').innerHTML = partes.map(([k, rot, b]) => `<span><i style="background:${COR[k]}"></i>${rot} ${gb(b)} GB</span>`).join('');

    $('sys-nota').textContent = m.separada
      ? 'Cada item mostra só a memória dele, como no Gerenciador de Tarefas. O que os processos dividem entra uma vez só.'
      : 'O Windows não informou o que os processos dividem: essa parte entra mais de uma vez na soma, então o uso real é menor.';

    // por item: cada conta do jogo, cada conta das lives, interface e núcleo
    const itens = [];
    m.contas.forEach((c) => itens.push({ nome: nome(c.id), bytes: c.bytes, aberta: c.aberta, cor: COR.jogo, rotulo: c.aberta ? mb(c.bytes) : 'fechada', cpu: c.aberta ? cpuDe(c.cpu) : '' }));
    (m.lives || []).forEach((c) => { if (c.aberta) itens.push({ nome: `Lives · conta ${c.id + 1} (${c.paginas} ${c.paginas === 1 ? 'página' : 'páginas'})`, bytes: c.bytes, aberta: true, cor: COR.lives, rotulo: mb(c.bytes), cpu: cpuDe(c.cpu) }); });
    itens.push({ nome: 'Interface e calculadora', bytes: m.interface, aberta: true, cor: COR.interface, rotulo: mb(m.interface), cpu: m.cpu ? cpuDe(m.cpu.interface) : '' });
    itens.push({ nome: 'Base do app (navegador, vídeo e rede)', bytes: m.outros, aberta: true, cor: COR.nucleo, rotulo: mb(m.outros), cpu: m.cpu ? cpuDe(m.cpu.outros) : '' });
    if (m.dividida) itens.push({ nome: 'Dividida entre os processos', bytes: m.dividida, aberta: true, cor: COR.dividida, rotulo: mb(m.dividida), cpu: '' });
    const maior = Math.max(...itens.map((i) => i.bytes), 1);
    $('sys-list').innerHTML = itens.map((i) => `<div class="sys-item${i.aberta ? '' : ' off'}"><span>${i.nome.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))}</span><div class="sys-barra"><i style="width:${((i.bytes / maior) * 100).toFixed(1)}%;background:${i.cor}"></i></div><b>${i.rotulo}</b><em class="sys-cpu" title="CPU (% do PC)">${i.cpu || ''}</em></div>`).join('');

    const pc = Math.round((1 - m.sistema.livre / m.sistema.total) * 100);
    $('sys-pc-bar').style.width = `${pc}%`;
    $('sys-pc').textContent = `${pc}%`;

    desenharGrafico();
    desenharDica(m, nivel, lim);
    avisarSeAlto(m, lim);
  }

  function desenharDica(m, nivel, lim) {
    const dica = $('sys-dica');
    const r = typeof window.livesResumo === 'function' ? window.livesResumo() : null;
    let texto = '';
    // cada live a mais rende pontos do canal, mas pesa na memória: a dica só aparece quando a memória já está alta
    if (r && r.maxTwitchPorConta > 4 && nivel !== 'ok') texto = `Uma conta das lives está com ${r.maxTwitchPorConta} lives da Twitch abertas. Cada uma rende pontos do canal, mas também pesa na memória: reduza em Lives > Otimização se precisar de folga.`;
    else if (nivel !== 'ok') {
      // contas abertas com a cena ligada: o Modo Economia é o que mais alivia (a caça rende igual, segundo a Wiki)
      // (no ULTRA a cena também está fora do ar)
      const comCena = typeof state !== 'undefined' && window.economiaDe ? [...Array(state.layout).keys()].filter((i) => !window.economiaDe(i) && !(window.ultraDe && window.ultraDe(i))).length : 0;
      texto = `A memória está ${nivel === 'bad' ? 'acima do ideal' : 'ficando alta'}. Clique em "Otimizar agora" para limpar os caches${lim ? '' : ' ou defina um limite de alerta'}.`;
      if (comCena) texto += ` ${comCena === 1 ? 'Uma conta está' : `${comCena} contas estão`} com a cena ligada: o Modo Economia (em Contas e jogo, acima) gasta bem menos, e a caça rende igual.`;
    }
    dica.hidden = !texto;
    dica.textContent = texto;
  }

  // Notificação do Windows quando a memória passa do limite (uma vez por subida)
  function avisarSeAlto(m, lim) {
    if (!lim) { alertou = false; return; }
    if (m.total >= lim && !alertou) {
      alertou = true;
      if (window.api && window.api.buffAviso) window.api.buffAviso('Memória do app alta', `O app está usando ${gb(m.total)} GB (limite de ${prefs.alertaGB} GB). Abra Ajustes e clique em "Otimizar agora".`).catch(() => {});
    } else if (m.total < lim * 0.9) alertou = false;
  }

  function desenharCache() {
    $('sys-cache').textContent = cacheBytes == null ? '–' : mb(cacheBytes);
    const u = ultimaLimpeza;
    if (!u) { $('sys-ultima').textContent = 'Só caches: logins e dados dos sites ficam.'; return; }
    const min = Math.max(0, Math.round((Date.now() - u.em) / 60000));
    const quando = min < 1 ? 'agora há pouco' : min < 60 ? `há ${min} min` : `há ${Math.round(min / 60)} h`;
    $('sys-ultima').textContent = `Última limpeza ${quando}: ${mb(u.cache)} de cache limpos. Logins ficam.`;
  }

  async function amostrar() {
    if (!(window.api && window.api.getMemory)) return;
    let m = null;
    try { m = await window.api.getMemory(naTela()); } catch (_) { /* tenta na próxima */ }
    if (!m) return;
    ultima = m;
    const jogo = m.contas.reduce((s, c) => s + c.bytes, 0);
    const lives = (m.lives || []).reduce((s, c) => s + c.bytes, 0);
    hist.push({ t: Date.now(), total: m.total, jogoLives: jogo + lives });
    if (hist.length > HIST_MAX) hist.shift();
    if (naTela()) desenhar(); else { avisarSeAlto(m, limiteBytes()); }
  }

  async function atualizarCacheEConfig() {
    try { cacheBytes = await window.api.getCacheSize(); } catch (_) { /* sem valor */ }
    try {
      const s = await window.api.getSettings();
      if (s) {
        ultimaLimpeza = s.ultimaLimpeza || ultimaLimpeza;
        document.querySelectorAll('#sys-auto button').forEach((b) => b.classList.toggle('on', Number(b.dataset.h) === s.limpezaHoras));
      }
    } catch (_) { /* sem valor */ }
    desenharCache();
  }

  // Cada rodada só começa depois que a anterior terminou; rápida com a tela Ajustes à vista, lenta fora dela
  function repetir(tarefa, rapido, lento) {
    const rodar = async () => {
      try { await tarefa(); } catch (_) { /* tenta na próxima rodada */ }
      setTimeout(rodar, naTela() ? rapido : lento);
    };
    return rodar;
  }
  setTimeout(repetir(amostrar, RAPIDO_MS, LENTO_MS), 1500);
  setTimeout(repetir(async () => { if (naTela()) await atualizarCacheEConfig(); }, 10000, 30000), 2500);

  // chamado quando a tela Ajustes abre: desenha na hora com o que já foi coletado
  window.sistemaAbriu = () => { desenhar(); atualizarCacheEConfig(); amostrar(); };

  /* ---------- controles ---------- */
  document.querySelectorAll('#sys-auto button').forEach((b) => b.addEventListener('click', async () => {
    const h = Number(b.dataset.h);
    document.querySelectorAll('#sys-auto button').forEach((x) => x.classList.toggle('on', x === b));
    try { await window.api.setSettings({ limpezaHoras: h }); } catch (_) { /* mantém a escolha na tela */ }
  }));
  const marcarAlerta = () => document.querySelectorAll('#sys-alerta button').forEach((b) => b.classList.toggle('on', Number(b.dataset.gb) === prefs.alertaGB));
  document.querySelectorAll('#sys-alerta button').forEach((b) => b.addEventListener('click', () => {
    prefs.alertaGB = Number(b.dataset.gb);
    salvarPrefs(); marcarAlerta(); alertou = false;
    if (ultima) desenhar();
  }));
  marcarAlerta();

  // Otimizar agora: limpa os caches de todas as contas e lives, sem apagar logins nem dados dos sites
  const btnOtimizar = $('btn-otimizar');
  const rotuloOtimizar = btnOtimizar.innerHTML;
  btnOtimizar.addEventListener('click', async () => {
    if (btnOtimizar.disabled) return;
    btnOtimizar.disabled = true;
    btnOtimizar.textContent = 'Limpando…';
    let msg = 'Não consegui limpar';
    try {
      const r = await window.api.optimizeMemory();
      if (r) {
        ultimaLimpeza = r.ultimaLimpeza || ultimaLimpeza;
        msg = `Cache limpo: ${mb(r.cache)}`;
        await atualizarCacheEConfig();
        amostrar();
      }
    } catch (_) { /* mostra a mensagem de erro */ }
    btnOtimizar.textContent = msg;
    setTimeout(() => { btnOtimizar.innerHTML = rotuloOtimizar; btnOtimizar.disabled = false; }, 4000);
  });
})();
