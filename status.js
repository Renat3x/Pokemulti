// Dois botões na barra superior:
//  - Status: uso de memória do app (medidores e gráfico);
//  - Streams: buffs de XP de stream nas contas (abas Twitch e Kick).
// Tudo local. A memória vem das métricas do próprio app. Os buffs são lidos SÓ dos elementos de bônus do
// jogo (a barra lateral de bônus e a janela "Bônus de XP"); o chat e o resto da página não são lidos.
// Nada é gravado nem enviado. Quando um buff cai, avisa na tela e pelo Windows.
(function () {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const MAX_LIVES = 4;            // 4 lives da Twitch = +22,5%
  const POLL_BUFF_MS = 10000;
  const AMOSTRA_MEM_MS = 3000;
  const HIST_MAX = 200;           // ~10 minutos de histórico (só na memória do app, nunca gravado)

  /* ---------- leitura dos buffs na página do jogo ---------- */
  // Roda dentro da página. Só aceita textos que BATEM INTEIROS com o formato dos bônus do jogo
  // (assim, mensagens do chat nunca entram) e as linhas Twitch/Kick da janela "Bônus de XP".
  const EXTRACT_BUFFS = `(() => {
    const norm = (s) => (s || '').replace(/\\s+/g, ' ').trim();
    const r = { online: false, itens: [], modal: null };
    const alvo = /b[ôo]nus|kick\\s*ao\\s*vivo|\\bonline\\b/i;
    const ancoras = [
      ['on', /^[\\d.,]+\\s*online$/i],
      ['tw', /^b[ôo]nus\\s*twitch\\s*\\+?\\s*[\\d.,]+\\s*%(\\s*xp)?$/i],
      ['kk', /^b[ôo]nus\\s*(na\\s*)?kick\\b.{0,50}%.{0,30}$/i],
      ['kv', /^kick\\s*ao\\s*vivo(\\s*\\W*\\s*assista)?$/i]
    ];
    let cab = null, twNo = null, kkNo = null;
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let n, vistos = 0;
    while ((n = w.nextNode()) && vistos < 30000) {
      vistos++;
      const v = n.nodeValue;
      if (!v || !alvo.test(v)) continue;
      const t = norm(v);
      if (/^b[ôo]nus de xp$/i.test(t)) { cab = n; continue; }
      if (/^b[ôo]nus twitch$/i.test(t)) { twNo = twNo || []; twNo.push(n); }
      if (/^b[ôo]nus na kick$/i.test(t)) { kkNo = kkNo || []; kkNo.push(n); }
      let el = n.parentElement;
      for (let k = 0; el && k < 4; k++, el = el.parentElement) {
        const s = norm(el.textContent);
        if (s.length > 70) break;
        const a = ancoras.find((x) => x[1].test(s));
        if (a) { if (a[0] === 'on') r.online = true; else if (!r.itens.some((i) => i.s === s)) r.itens.push({ t: a[0], s }); break; }
      }
    }
    if (cab) {
      let raiz = null, el = cab.parentElement;
      for (let k = 0; el && k < 10; k++, el = el.parentElement) {
        const s = norm(el.textContent);
        if (/b[ôo]nus twitch/i.test(s) && /b[ôo]nus na kick/i.test(s)) { raiz = el; break; }
      }
      const linha = (nos, outras) => {
        const no = (nos || []).find((x) => raiz && raiz.contains(x));
        if (!no) return null;
        let el = no.parentElement, melhor = null;
        for (let k = 0; el && k < 6; k++, el = el.parentElement) {
          const s = norm(el.textContent);
          if (s.length > 240 || outras.test(s)) break;
          melhor = s;
        }
        return melhor;
      };
      if (raiz) r.modal = { tw: linha(twNo, /b[ôo]nus na kick|boost d/i), kk: linha(kkNo, /b[ôo]nus twitch|boost d|a conta/i) };
    }
    return r;
  })()`;

  const clampLives = (pct) => Math.max(1, Math.min(MAX_LIVES, Math.round((pct - 15) / 2.5) + 1));
  const numero = (s) => parseFloat(String(s).replace(',', '.'));

  // "1h 56m", "26d 15h", "59m", "30s" -> milissegundos (null se não achar)
  function duracao(s) {
    const g = (u) => { const m = new RegExp('(\\d+)\\s*' + u + '(?![a-zà-ú])', 'i').exec(s); return m ? +m[1] : 0; };
    const ms = (((g('d') * 24 + g('h')) * 60 + g('m')) * 60 + g('s')) * 1000;
    return ms > 0 ? ms : null;
  }
  function fmtDur(ms) {
    const min = Math.max(1, Math.round(ms / 60000));
    const h = Math.floor(min / 60), m = min % 60;
    return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
  }

  // Interpreta o que foi lido. Devolve null se o jogo ainda não carregou.
  //  twitch: { lives (1..4, 0 sem bônus), pct }
  //  kick: 'on' (bônus ativo) | 'off' (live aberta ou desligado, sem bônus) | 'none' (nada da Kick à vista)
  //  kickResta: ms restantes da Kick quando o jogo informa ("acaba em 1h 56m")
  function lerBuffs(d) {
    if (!d || typeof d !== 'object' || !d.online) return null;
    const lidos = [];
    let twitch = { lives: 0, pct: 0 }, kick = 'none', kickResta = null, kickOff = false;
    for (const it of d.itens || []) {
      lidos.push(it.s);
      if (it.t === 'tw') {
        const m = /([\d.,]+)\s*%/.exec(it.s);
        if (m) { const pct = numero(m[1]); twitch = { lives: clampLives(pct), pct }; }
      } else if (it.t === 'kk') {
        kick = 'on';
        kickResta = duracao(it.s.replace(/^.*?%/, ''));
      } else if (it.t === 'kv' && kick !== 'on') {
        kick = 'off';
      }
    }
    const md = d.modal;   // janela "Bônus de XP" aberta no jogo: é a fonte mais precisa
    if (md && md.tw) {
      lidos.push(md.tw);
      if (/desligad/i.test(md.tw)) twitch = { lives: 0, pct: 0 };
      else {
        const m = /\+\s*([\d.,]+)\s*%\s*assistindo a (\d+|uma)\s*live/i.exec(md.tw);
        if (m) { const pct = numero(m[1]); twitch = { lives: m[2].toLowerCase() === 'uma' ? 1 : Math.min(MAX_LIVES, +m[2]), pct }; }
      }
    }
    if (md && md.kk) {
      lidos.push(md.kk);
      if (/desligad/i.test(md.kk)) { kick = 'off'; kickOff = true; kickResta = null; }
      else if (/%/.test(md.kk)) {
        kick = 'on';
        const m = /acaba em\s*(.+)$/i.exec(md.kk);
        kickResta = m ? duracao(m[1]) : null;
      }
    }
    return { twitch, kick, kickResta, kickOff, lidos };
  }

  /* ---------- estado e avisos ---------- */
  const contas = {};   // id -> { estavel, pendente, atual, linhas, kickAte }
  const nomeConta = (i) => (state.cells[i] && state.cells[i].name) || `Conta ${i + 1}`;
  const fmtPct = (p) => String(p).replace('.', ',') + '%';

  function aviso(titulo, texto) {
    const el = $('aviso-buff');
    el.innerHTML = `<b>${esc(titulo)}</b><span>${esc(texto)}</span>`;
    el.hidden = false;
    clearTimeout(aviso.t);
    aviso.t = setTimeout(() => { el.hidden = true; }, 25000);
    if (window.api && window.api.buffAviso) window.api.buffAviso(titulo, texto).catch(() => {});
  }
  $('aviso-buff').addEventListener('click', () => { $('aviso-buff').hidden = true; });

  // Guarda a leitura e compara com o estado confirmado. Só avisa de queda (e só depois de 2 leituras iguais,
  // para não alarmar com a tela do jogo recarregando).
  function processar(i, nova) {
    const c = contas[i] || (contas[i] = { estavel: null, pendente: null, atual: null, linhas: [], kickAte: null });
    if (!nova) { c.atual = null; return; }
    // a Kick vale por um tempo: lembra quando acaba e mantém "ativo" até lá, mesmo com a janela de bônus fechada
    const agora = Date.now();
    if (nova.kickResta != null) c.kickAte = agora + nova.kickResta;
    else if (nova.kickOff) c.kickAte = null;
    if (nova.kick !== 'on' && c.kickAte && c.kickAte > agora) nova.kick = 'on';
    if (nova.kick === 'on' && nova.kickResta == null && c.kickAte && c.kickAte > agora) nova.kickResta = c.kickAte - agora;
    if (nova.kick !== 'on') c.kickAte = null;
    c.atual = nova; c.linhas = nova.lidos || [];
    const chave = JSON.stringify({ l: nova.twitch.lives, k: nova.kick });
    if (!c.estavel) { c.estavel = { l: nova.twitch.lives, p: nova.twitch.pct, k: nova.kick, chave }; c.pendente = null; return; }
    if (chave === c.estavel.chave) { c.pendente = null; return; }
    if (!c.pendente || c.pendente !== chave) { c.pendente = chave; return; }
    c.pendente = null;
    const antes = c.estavel;
    c.estavel = { l: nova.twitch.lives, p: nova.twitch.pct, k: nova.kick, chave };
    const nome = nomeConta(i);
    if (nova.twitch.lives < antes.l) {
      aviso(`${nome}: buff da Twitch caiu`, `De ${antes.l} para ${nova.twitch.lives} live${nova.twitch.lives === 1 ? '' : 's'}${nova.twitch.lives ? ` (${fmtPct(nova.twitch.pct)})` : ' (sem bônus)'}. Abra outra live oficial para voltar a ${MAX_LIVES} lives.`);
    }
    if (antes.k === 'on' && nova.kick !== 'on') {
      aviso(`${nome}: bônus da Kick acabou`, 'Resgate de novo com os pontos do canal para manter o +15%.');
    }
  }

  const abertas = () => [0, 1, 2, 3].filter((i) => cells[i] && cells[i].wv && i < state.layout);

  async function lerConta(i) {
    const ref = cells[i];
    if (!ref || !ref.wv || i >= state.layout) { delete contas[i]; return; }
    let dados = null;
    try { dados = await ref.wv.executeJavaScript(EXTRACT_BUFFS); } catch (_) { return; }
    processar(i, lerBuffs(dados));
  }
  async function lerTodas() {
    await Promise.all([0, 1, 2, 3].map(lerConta));
    atualizarAlertas();
    if (!$('pop-streams').hidden) desenharStreams();
  }

  /* ---------- botão Streams: vermelho só se NENHUMA conta tem XP de stream ativo ---------- */
  const lidas = () => abertas().filter((i) => contas[i] && contas[i].atual);
  const streamAtivo = (c) => c.atual.twitch.lives > 0 || c.atual.kick === 'on';
  function atualizarAlertas() {
    const l = lidas();
    $('btn-streams').classList.toggle('alerta', l.length > 0 && !l.some((i) => streamAtivo(contas[i])));
    $('st-sub-kick').classList.toggle('bad', l.some((i) => contas[i].atual.kick !== 'on'));
    $('st-sub-twitch').classList.toggle('warn', l.some((i) => contas[i].atual.twitch.lives < MAX_LIVES));
    $('st-sub-twitch').classList.toggle('bad', l.some((i) => contas[i].atual.twitch.lives === 0));
  }

  /* ---------- Status: medidores, gráfico e lista de memória ---------- */
  const GB = 1073741824;
  const gb = (b) => (b / GB).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const mb = (b) => Math.round(b / 1048576).toLocaleString('pt-BR') + ' MB';
  const hist = [];   // { t, total, contas }
  let ultima = null;

  function medidor(id, valor, rotulo, fracao, nivel) {
    const r = 30, circ = 2 * Math.PI * r, f = Math.max(0, Math.min(1, fracao));
    return `<div class="st-gauge st-${nivel}">
      <svg viewBox="0 0 80 80" aria-hidden="true">
        <defs><linearGradient id="gg-${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#29adff"/><stop offset="1" stop-color="#b061ff"/></linearGradient></defs>
        <circle cx="40" cy="40" r="${r}" class="st-trilho"/>
        <circle cx="40" cy="40" r="${r}" class="st-arco" stroke="url(#gg-${id})" stroke-dasharray="${(circ * f).toFixed(1)} ${circ.toFixed(1)}" transform="rotate(-90 40 40)"/>
        <text x="40" y="45" text-anchor="middle" class="st-num">${valor}</text>
      </svg>
      <span>${rotulo}</span></div>`;
  }

  function suave(p) {
    if (p.length < 2) return '';
    let d = `M${p[0][0].toFixed(1)},${p[0][1].toFixed(1)}`;
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i - 1] || p[i], b = p[i], c = p[i + 1], e = p[i + 2] || c;
      d += ` C${(b[0] + (c[0] - a[0]) / 6).toFixed(1)},${(b[1] + (c[1] - a[1]) / 6).toFixed(1)} ${(c[0] - (e[0] - b[0]) / 6).toFixed(1)},${(c[1] - (e[1] - b[1]) / 6).toFixed(1)} ${c[0].toFixed(1)},${c[1].toFixed(1)}`;
    }
    return d;
  }

  function desenharGrafico() {
    const el = $('st-chart');
    if (hist.length < 2) { el.innerHTML = '<div class="pop-vazio">Coletando dados… o gráfico aparece em alguns segundos.</div>'; return; }
    const W = 460, H = 180, L = 40, R = 12, T = 12, B = 24;
    const todos = hist.flatMap((h) => [h.total, h.contas]).map((v) => v / 1048576);
    const lo = Math.max(0, Math.min(...todos) * 0.85), hi = Math.max(...todos) * 1.08 + 10;
    const x = (k) => L + (k / (hist.length - 1)) * (W - L - R);
    const y = (b) => T + (1 - (b / 1048576 - lo) / (hi - lo)) * (H - T - B);
    const ptsTotal = hist.map((h, k) => [x(k), y(h.total)]);
    const ptsContas = hist.map((h, k) => [x(k), y(h.contas)]);
    let grade = '';
    for (let q = 0; q <= 4; q++) {
      const v = lo + ((hi - lo) * q) / 4, yy = T + (1 - q / 4) * (H - T - B);
      grade += `<line x1="${L}" y1="${yy.toFixed(1)}" x2="${W - R}" y2="${yy.toFixed(1)}" class="st-grade"/><text x="${L - 6}" y="${(yy + 3).toFixed(1)}" text-anchor="end" class="st-eixo">${(Math.round(v / 10) * 10).toLocaleString('pt-BR')}</text>`;
    }
    let tempos = '';
    for (let k = 0; k < 5; k++) {
      const idx = Math.round((k / 4) * (hist.length - 1));
      const d = new Date(hist[idx].t);
      tempos += `<text x="${x(idx).toFixed(1)}" y="${H - 6}" text-anchor="middle" class="st-eixo">${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}</text>`;
    }
    const fim = ptsTotal[ptsTotal.length - 1], fimC = ptsContas[ptsContas.length - 1];
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Uso de memória nos últimos minutos">
      <defs>
        <linearGradient id="gl-total" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#29adff"/><stop offset="1" stop-color="#6fe0ff"/></linearGradient>
        <linearGradient id="gl-contas" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#7b4cff"/><stop offset="1" stop-color="#d27bff"/></linearGradient>
        <filter id="gl-brilho" x="-5%" y="-20%" width="110%" height="140%"><feGaussianBlur stdDeviation="3"/></filter>
      </defs>
      ${grade}${tempos}
      <path d="${suave(ptsContas)}" class="st-linha-brilho" stroke="url(#gl-contas)" filter="url(#gl-brilho)"/>
      <path d="${suave(ptsContas)}" class="st-linha" stroke="url(#gl-contas)"/>
      <path d="${suave(ptsTotal)}" class="st-linha-brilho" stroke="url(#gl-total)" filter="url(#gl-brilho)"/>
      <path d="${suave(ptsTotal)}" class="st-linha" stroke="url(#gl-total)"/>
      <circle cx="${fimC[0].toFixed(1)}" cy="${fimC[1].toFixed(1)}" r="4" fill="#d27bff"/>
      <circle cx="${fim[0].toFixed(1)}" cy="${fim[1].toFixed(1)}" r="4" fill="#6fe0ff"/>
    </svg>
    <div class="st-legenda"><span><i class="a"></i>Total do app</span><span><i class="b"></i>Contas do jogo</span><em>MB · últimos ${Math.max(1, Math.round((hist[hist.length - 1].t - hist[0].t) / 60000))} min</em></div>`;
  }

  function desenharMemoria() {
    const m = ultima;
    if (!m) { $('st-gauges').innerHTML = ''; $('st-mem').innerHTML = '<div class="pop-vazio">Coletando dados…</div>'; return; }
    const nivel = m.total >= 5 * GB ? 'bad' : m.total >= 3 * GB ? 'warn' : 'ok';
    const pcRam = Math.round((1 - m.sistema.livre / m.sistema.total) * 100);
    const nivelPc = pcRam >= 92 ? 'bad' : pcRam >= 80 ? 'warn' : 'ok';
    const pico = Math.max(...hist.map((h) => h.total), m.total);
    $('st-gauges').innerHTML =
      medidor('app', gb(m.total), 'Total do app (GB)', m.total / m.sistema.total, nivel) +
      medidor('pc', pcRam + '%', 'RAM do PC', pcRam / 100, nivelPc) +
      medidor('pico', gb(pico), 'Pico (GB)', pico / m.sistema.total, pico >= 5 * GB ? 'bad' : pico >= 3 * GB ? 'warn' : 'ok');
    desenharGrafico();
    const linhas = m.contas.map((c) => `<div class="st-lin"><span>${esc(nomeConta(c.id))}</span><b>${c.aberta ? mb(c.bytes) : 'fechada'}</b></div>`).join('');
    $('st-mem').innerHTML = `${linhas}
      <div class="st-lin"><span>Interface e calculadora</span><b>${mb(m.interface)}</b></div>
      <div class="st-lin"><span>Núcleo do app (navegador, vídeo, rede)</span><b>${mb(m.outros)}</b></div>
      <div class="st-lin"><span>RAM livre no PC</span><b>${gb(m.sistema.livre)} GB</b></div>`;
  }

  async function amostrarMemoria() {
    if (!(window.api && window.api.getMemory)) return;
    let m = null;
    try { m = await window.api.getMemory(); } catch (_) {}
    if (!m) return;
    ultima = m;
    hist.push({ t: Date.now(), total: m.total, contas: m.contas.reduce((s, c) => s + c.bytes, 0) });
    if (hist.length > HIST_MAX) hist.shift();
    if (!$('pop-status').hidden) desenharMemoria();
  }

  /* ---------- Streams: abas Twitch e Kick ---------- */
  let subAtual = 'twitch';
  const NOTAS = {
    twitch: 'Máximo: 4 lives oficiais abertas ao mesmo tempo (+22,5% de XP). Cada live a menos tira 2,5%.',
    kick: 'O bônus da Kick (+15% de XP) vale 1h por resgate e precisa ser resgatado com os pontos do canal. Sem bônus, a aba fica vermelha.'
  };

  function desenharStreams() {
    $('st-nota').textContent = NOTAS[subAtual];
    const el = $('st-buffs');
    const ab = abertas();
    if (!ab.length) { el.innerHTML = '<div class="pop-vazio">Nenhuma conta aberta.</div>'; return; }
    el.innerHTML = ab.map((i) => {
      const c = contas[i];
      const nome = esc(nomeConta(i));
      if (!c || !c.atual) return `<div class="st-conta"><b>${nome}</b><div class="pop-vazio">Aguardando o jogo carregar (entre na conta).</div></div>`;
      const lido = c.linhas.length ? `<details><summary>O que foi lido (só bônus do jogo)</summary><small>${c.linhas.map(esc).join('<br>')}</small></details>` : '';
      if (subAtual === 'twitch') {
        const t = c.atual.twitch;
        const ok = t.lives === MAX_LIVES;
        const cls = ok ? 'ok' : t.lives === 0 ? 'bad' : 'warn';
        const pips = Array.from({ length: MAX_LIVES }, (_, k) => `<i class="${k < t.lives ? 'on' : ''}"></i>`).join('');
        const txt = t.lives === 0 ? 'Sem bônus · 0 de 4 lives' : `${t.lives} de ${MAX_LIVES} lives · +${String(t.pct).replace('.', ',')}%${ok ? ' · máximo' : ` · faltam ${MAX_LIVES - t.lives}`}`;
        return `<div class="st-conta ${ok ? 'max' : ''}"><div class="st-lin"><b>${nome}${ok ? ' ✓' : ''}</b><span class="st-pips">${pips}</span></div>
          <div class="st-lin"><span class="st-chip ${cls}">${txt}</span></div>${lido}</div>`;
      }
      const k = c.atual.kick;
      const resta = c.kickAte && c.kickAte > Date.now() ? ` · acaba em ${fmtDur(c.kickAte - Date.now())}` : '';
      const txt = k === 'on' ? `Bônus ativo (+15%)${resta}` : k === 'off' ? 'Sem bônus · resgate com os pontos do canal' : 'Sem bônus · nenhuma live da Kick detectada';
      return `<div class="st-conta ${k === 'on' ? 'max' : 'ruim'}"><div class="st-lin"><b>${nome}${k === 'on' ? ' ✓' : ''}</b></div>
        <div class="st-lin"><span class="st-chip ${k === 'on' ? 'ok' : 'bad'}">${txt}</span></div>${lido}</div>`;
    }).join('');
  }

  function abrirSub(s) {
    subAtual = s;
    document.querySelectorAll('#pop-streams .st-sub').forEach((b) => b.classList.toggle('on', b.dataset.sub === s));
    desenharStreams();
  }
  document.querySelectorAll('#pop-streams .st-sub').forEach((b) => b.addEventListener('click', () => abrirSub(b.dataset.sub)));

  // panels.js alterna as janelinhas; aqui só redesenha quando uma abre
  $('btn-status').addEventListener('click', () => {
    setTimeout(() => { if (!$('pop-status').hidden) { desenharMemoria(); amostrarMemoria(); } }, 0);
  });
  $('btn-streams').addEventListener('click', () => {
    setTimeout(() => { if (!$('pop-streams').hidden) { desenharStreams(); lerTodas(); } }, 0);
  });

  setInterval(lerTodas, POLL_BUFF_MS);
  setInterval(amostrarMemoria, AMOSTRA_MEM_MS);
  setTimeout(amostrarMemoria, 1500);
  setTimeout(lerTodas, 8000);
})();
