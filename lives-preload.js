'use strict';
// Preload das <webview> da aba Lives (Twitch e Kick). Baseado no PokeFarm (MIT, © PokeFarm contributors):
// https://github.com/RaullPereira/PokeFarm — ver PokeFarm-LICENSE.txt.
// Roda isolado da página; os scripts abaixo são injetados no "mundo" da página antes dela carregar.
// Só mexe na apresentação do player/chat, resgata o bônus de pontos do canal, manda o emoji em que você clicou e avisa o app de cliques. O saldo de pontos do canal é
// lido pela tela Lives (lives.js), na própria página; nada é enviado para fora.
// Preload de todas as <webview> (lives, chats e jogo).
// Roda isolado da página; os scripts abaixo são injetados no "mundo" da página antes dela carregar.
const { contextBridge, ipcRenderer, webFrame } = require('electron');

function inject(fn, ...args) {
  try {
    if (contextBridge.executeInMainWorld) {
      contextBridge.executeInMainWorld({ func: fn, args });
      return;
    }
  } catch (_) { /* cai no plano B */ }
  webFrame.executeJavaScript(`(${fn.toString()}).apply(null, ${JSON.stringify(args)})`).catch(() => {});
}

// ---------- Scripts injetados na página ----------

/** Página sempre "visível" e com foco: tela bloqueada/janela minimizada não pausa nada. */
function keepAlive() {
  try {
    const def = (k, v) => Object.defineProperty(document, k, { get: () => v, configurable: true });
    def('hidden', false);
    def('visibilityState', 'visible');
    def('webkitHidden', false);
    def('webkitVisibilityState', 'visible');
    document.hasFocus = () => true;
    ['visibilitychange', 'webkitvisibilitychange'].forEach((ev) =>
      document.addEventListener(ev, (e) => e.stopImmediatePropagation(), true));
    ['blur', 'pagehide', 'freeze'].forEach((ev) =>
      window.addEventListener(ev, (e) => e.stopImmediatePropagation(), true));
  } catch (_) { /* ignora */ }
}

/** As lives não usam câmera nem microfone: sem a lista de dispositivos, o Chromium não sobe o serviço de captura de vídeo
 *  (~140 MB) só porque a Twitch/Kick perguntaram quais câmeras existem. Não muda o player nem os pontos. */
function semDispositivos() {
  try {
    const md = navigator.mediaDevices;
    if (md) Object.defineProperty(md, 'enumerateDevices', { value: () => Promise.resolve([]), configurable: true });
  } catch (_) { /* ignora */ }
}

/** Player: mudo por padrão, volta a tocar se parar, Twitch em 160p e só o vídeo na tela. */
function player() {
  window.__kmMuted = true;
  window.__kmSetMuted = (m) => {
    window.__kmMuted = m;
    document.querySelectorAll('video').forEach((v) => { v.muted = m; if (!m) v.volume = 1; });
  };
  setInterval(() => {
    document.querySelectorAll('video').forEach((v) => {
      if (window.__kmMuted && !v.muted) v.muted = true;
      if (v.paused && !v.ended) v.play().catch(() => {});
    });
  }, 3000);

  // Qualidade (altura máxima, 0 = automática). O app chama isto ao carregar e ao trocar.
  let kickTimer = null;
  window.__kmApplyQuality = (q) => {
    q = Number(q) || 0;
    if (location.hostname === 'www.twitch.tv') {
      // A Twitch só lê a preferência ao abrir o player: se mudou, recarrega a página
      const want = q ? JSON.stringify({ default: `${q}p30` }) : null;
      const had = localStorage.getItem('video-quality');
      if (want) localStorage.setItem('video-quality', want); else localStorage.removeItem('video-quality');
      if (had !== want) location.reload();
      return;
    }
    if (location.hostname === 'player.kick.com' && window.__pfApplyKickQuality) {
      clearInterval(kickTimer);
      window.__pfApplyKickQuality(q);
      return;
    }
    if (location.hostname !== 'player.kick.com' || !q) return;
    // Kick: abre o menu de qualidade e escolhe a maior opção que não passe do limite (ou a menor)
    clearInterval(kickTimer);
    let tries = 0;
    kickTimer = setInterval(() => {
      if (++tries > 20) { clearInterval(kickTimer); return; }
      const opts = Array.from(document.querySelectorAll('[role="menuitemradio"],[role="menuitem"],[role="option"],li,button'))
        .filter((e) => { const t = (e.textContent || '').trim(); return /^\d{3,4}p/.test(t) && t.length < 20; });
      if (!opts.length) {
        const s = document.querySelector('button[aria-label*="setting" i],button[aria-label*="configura" i],' +
          'button[aria-label*="quality" i],button[aria-label*="qualidade" i]');
        if (s) s.click();
        return;
      }
      let best = null; let bh = 0; let low = null; let lh = 1e9;
      opts.forEach((e) => {
        const h = parseInt((e.textContent || '').trim(), 10);
        if (h <= q && h > bh) { best = e; bh = h; }
        if (h < lh) { low = e; lh = h; }
      });
      (best || low).click();
      clearInterval(kickTimer);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    }, 4000);
  };

  // Player da Kick: ele pausa sozinho (ociosidade, "aba inativa", aviso de HD).
  // Só deixa pausar se foi você que clicou; se pausar mesmo assim, aperta play de novo.
  if (location.hostname === 'player.kick.com') {
    let user = 0;
    const touch = () => { user = Date.now(); };
    document.addEventListener('pointerdown', touch, true);
    document.addEventListener('keydown', touch, true);
    const origPause = HTMLMediaElement.prototype.pause;
    HTMLMediaElement.prototype.pause = function () {
      if (Date.now() - user < 1500) return origPause.apply(this, arguments);
      return undefined;
    };
    setInterval(() => {
      const v = document.querySelector('video');
      if (!v || !v.paused || v.ended || Date.now() - user < 10000) return;
      const btn = document.querySelector('button[aria-label*="play" i], button[aria-label*="reproduzir" i], [data-testid*="play" i]');
      if (btn) btn.click();
      if (window.__kmMuted !== false) v.muted = true;
      v.play().catch(() => { v.muted = true; v.play().catch(() => {}); });
    }, 3000);
  }

  if (location.hostname !== 'www.twitch.tv') return;
  try {
    localStorage.setItem('video-muted', JSON.stringify({ default: true }));
    localStorage.setItem('mature', 'true');
  } catch (_) { /* ignora */ }
  const css =
    'html,body{background:#000!important;overflow:hidden!important}' +
    '.km-player{position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;' +
    'max-width:none!important;max-height:none!important;margin:0!important;transform:none!important;' +
    'z-index:2147483646!important;background:#000!important}' +
    '.km-player video{width:100%!important;height:100%!important;object-fit:contain!important}' +
    '.km-unclip{transform:none!important;contain:none!important;filter:none!important;will-change:auto!important}' +
    '.consent-banner,[data-a-target="consent-banner"]{display:none!important}';
  const addCSS = () => {
    if (document.getElementById('km-css')) return;
    const st = document.createElement('style');
    st.id = 'km-css';
    st.textContent = css;
    (document.head || document.documentElement).appendChild(st);
  };
  document.addEventListener('DOMContentLoaded', addCSS);
  setInterval(() => {
    addCSS();
    // Aviso "Destinado a públicos específicos"
    let gate = document.querySelector(
      'button[data-a-target="content-classification-gate-overlay-start-watching-button"],' +
      'button[data-a-target="player-overlay-mature-accept"]');
    if (!gate) {
      gate = Array.from(document.querySelectorAll('button'))
        .find((b) => /começar a assistir|start watching/i.test(b.textContent || ''));
    }
    if (gate) gate.click();
    // Prende o container do <video> real na tela inteira
    const v = document.querySelector('video');
    if (!v) { window.__pfRefreshTwitchLayout?.(); return; }
    const box = v.closest('[data-a-target="video-player"]') || v.closest('.video-player') ||
      v.closest('.video-player__container') || v.parentElement;
    if (box && !box.classList.contains('km-player')) {
      document.querySelectorAll('.km-player').forEach((e) => e.classList.remove('km-player'));
      box.classList.add('km-player');
    }
    for (let a = box && box.parentElement; a && a !== document.body; a = a.parentElement) a.classList.add('km-unclip');
    window.__pfRefreshTwitchLayout?.();
  }, 1500);
}

/** Chat da Twitch: clica sozinho no baú de pontos, no "entrar" da raid e no "resgatar" do momento, como uma pessoa faria.
 *  Cada clique vira uma linha no registro dos resgates (o app recebe pelo postMessage abaixo). */
function twitchChat() {
  const avisar = (ev) => window.postMessage({ __pimEvento: ev }, '*');
  const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const jaClicados = new WeakSet();
  // o texto em volta do botão (até 5 níveis acima): diz se é o aviso da raid ou o do momento
  const emVolta = (b) => { let e = b; for (let k = 0; k < 5 && e.parentElement; k++) e = e.parentElement; return norm(e.textContent); };
  const ehBau = (b) => !!(b.querySelector('.claimable-bonus__icon') || b.closest('.claimable-bonus') || /^(claim bonus|resgatar bônus)$/i.test(b.getAttribute('aria-label') || ''));
  setInterval(() => {
    if (!/\/popout\//.test(location.pathname) && !document.documentElement.classList.contains('pf-twitch-shared')) return;
    const icon = document.querySelector('.claimable-bonus__icon');
    const b = icon ? icon.closest('button')
      : document.querySelector('button[aria-label="Claim Bonus"], button[aria-label="Resgatar bônus"]');
    // window.__pimSemBau: o app desligou o baú (aba Resgates); a raid e o momento continuam
    if (b && !window.__pimSemBau && !jaClicados.has(b)) { jaClicados.add(b); b.click(); avisar({ tipo: 'bau' }); }
    for (const x of document.querySelectorAll('button')) {
      if (jaClicados.has(x) || ehBau(x) || !x.getClientRects().length) continue;
      const txt = norm(x.textContent) || norm(x.getAttribute('aria-label'));
      if (/^(entrar|participar|juntar-se|join)( (agora|now|na raid|à raid|raid))?$/i.test(txt) && /\braid\b|reide/i.test(emVolta(x))) {
        jaClicados.add(x); x.click(); avisar({ tipo: 'raid' });
      } else if (/^(resgatar|claim|pegar)$/i.test(txt) && /moment/i.test(emVolta(x))) {
        jaClicados.add(x); x.click(); avisar({ tipo: 'momento' });
      }
    }
  }, 5000);
}

/** Pontos do canal: lê os bônus do PokeIdle do canal e resgata um, pela própria página logada.
 *  Kick: as mesmas chamadas que o botão de pontos do chat faz. Twitch: a lista dos bônus é lida da API do site (só leitura) e o
 *  resgate é feito clicando no botão dos pontos, no bônus e no "Resgatar", como uma pessoa; nada de passar pela checagem
 *  anti-robô. Devolve { pontos, custo, titulo, pausado, resgatou, recusado, erro }. */
function resgatePagina() {
  if (window.__pimResgatar) return;
  const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
  const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const numero = (txt) => {
    const s = norm(txt).toLowerCase().replace(/\s/g, '');
    const mult = /(mil|k)$/.test(s) ? 1e3 : /(mi|m)$/.test(s) ? 1e6 : 1;
    const n = mult > 1 ? parseFloat(s.replace(/[^\d,.]/g, '').replace(',', '.')) * mult : Number(s.replace(/\D/g, ''));
    return /\d/.test(s) && Number.isFinite(n) ? Math.round(n) : null;
  };
  // os pacotes do bônus pedido, com "PokeIdle" no nome ou na descrição. Uns canais têm cada bônus em 1, 3, 5 e 10 h, outros só o de
  // 10 h; o preço por hora é o mesmo (XP 300, Capture Boost 500, Secret Lure 1.000). As horas vêm do nome ("… (3h)"); o de 1 h vem sem
  // o número, e aí a conta é o custo dividido pelo preço por hora do bônus (num canal só com o de 10 h, ele não vira "1 h").
  const POR_HORA = { '\\bxp\\b': 300, captur: 500, 'lure|shiny': 1000 };
  const pacotes = (lista, palavra) => {
    const w = new RegExp(palavra, 'i');
    const ok = lista.filter((r) => r.ativo && w.test(r.titulo) && /pokeidle/i.test(`${r.titulo} ${r.sobre}`) && r.custo > 0);
    const base = POR_HORA[palavra] || Math.min(...ok.map((r) => r.custo));
    return ok.map((r) => { const m = r.titulo.match(/\((\d{1,3})\s*h\)/i); return { ...r, horas: m ? Number(m[1]) : Math.max(1, Math.round(r.custo / base)) }; })
      .sort((a, b) => a.custo - b.custo);
  };
  // sem horas pedidas: o mais barato (o de 1 h), que é o do resgate automático
  const escolher = (lista, palavra, horas) => { const p = pacotes(lista, palavra); return (horas ? p.find((r) => r.horas === horas) : p[0]) || null; };
  const opcoesDe = (lista, palavra) => pacotes(lista, palavra).map((r) => ({ horas: r.horas, custo: r.custo, pausado: !!r.pausado }));
  const semPacote = (horas) => (horas ? `o canal não tem o pacote de ${horas} h desse bônus` : 'o canal não tem esse bônus do PokeIdle');
  const esperar = async (fn, ms = 6000) => {
    const fim = Date.now() + ms;
    for (;;) { const v = fn(); if (v) return v; if (Date.now() > fim) return null; await dorme(250); }
  };
  // id da transação no formato que o site da Kick usa (ULID)
  const ulid = () => {
    const abc = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
    let t = Date.now(), id = '';
    for (let i = 0; i < 10; i++) { id = abc[t % 32] + id; t = Math.floor(t / 32); }
    const r = crypto.getRandomValues(new Uint8Array(16));
    for (let i = 0; i < 16; i++) id += abc[r[i] % 32];
    return id;
  };

  async function kick(canal, palavra, gastar, horas, vinculada) {
    const m = document.cookie.match(/(?:^|; )session_token=([^;]+)/);
    if (!m) return { erro: 'sem o login da Kick nesta conta' };
    const head = { Accept: 'application/json', 'x-app-platform': 'web', Authorization: 'Bearer ' + decodeURIComponent(m[1]) };
    const base = `/api/v2/channels/${encodeURIComponent(canal)}`;
    let r = await fetch(base + '/points', { credentials: 'include', cache: 'no-cache', headers: head });
    if (!r.ok) return { erro: `saldo: erro ${r.status}` };
    const pontos = (await r.json())?.data?.points;
    if (typeof pontos !== 'number') return { erro: 'saldo: sem os pontos na resposta' };
    r = await fetch(base + '/rewards', { credentials: 'include', cache: 'no-cache', headers: head });
    if (!r.ok) return { pontos, erro: `bônus do canal: erro ${r.status}` };
    const lista = ((await r.json())?.data || []).map((x) => ({ id: String(x.id), titulo: x.title || '', sobre: x.description || '', custo: x.cost, ativo: !!x.is_enabled, pausado: !!x.is_paused }));
    const b = escolher(lista, palavra, horas);
    if (!b) return { pontos, erro: semPacote(horas), opcoes: opcoesDe(lista, palavra) };
    const out = { pontos, custo: b.custo, titulo: b.titulo, pausado: b.pausado, horas: b.horas, opcoes: opcoesDe(lista, palavra) };
    // o jogo só dá as horas à Kick vinculada nele: com outro usuário logado aqui, os pontos saem e o bônus não vem
    if (vinculada) {
      const eu = await fetch('/api/v1/user', { credentials: 'include', cache: 'no-cache', headers: head }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
      const usuario = eu && typeof eu.username === 'string' ? eu.username.toLowerCase() : '';
      if (usuario && usuario !== vinculada) out.outraConta = usuario;
    }
    if (!gastar || b.pausado || pontos < b.custo) return out;
    if (out.outraConta) return { ...out, recusado: `a Kick logada aqui é ${out.outraConta}, mas a vinculada no jogo é ${vinculada}` };
    r = await fetch(`${base}/rewards/${encodeURIComponent(b.id)}/redeem`, { method: 'POST', credentials: 'include', cache: 'no-cache',
      headers: { ...head, 'Content-Type': 'application/json' }, body: JSON.stringify({ transaction_id: ulid(), message: '' }) });
    if (r.ok) return { ...out, resgatou: true, pontos: pontos - b.custo };
    const j = await r.json().catch(() => null);
    return { ...out, recusado: `erro ${r.status}${j && typeof j.message === 'string' && j.message ? ' ' + j.message.slice(0, 80) : ''}` };
  }

  const saldoTwitch = () => { const e = document.querySelector('[data-test-selector="copo-balance-string"]'); return e ? numero(e.textContent) : null; };
  // a lista dos bônus do canal (título, custo, pausado), lida da API do site com o login desta página: só leitura
  async function listaTwitch(canal) {
    const tok = (document.cookie.match(/(?:^|; )auth-token=([^;]+)/) || [])[1];
    if (!tok) return { erro: 'sem o login da Twitch nesta conta' };
    const q = 'query($login:String!){user(login:$login){id channel{self{communityPoints{balance}} communityPointsSettings{customRewards{id title prompt cost isEnabled isPaused isInStock cooldownExpiresAt isUserInputRequired}}}}}';
    const r = await fetch('https://gql.twitch.tv/gql', { method: 'POST', cache: 'no-cache',
      headers: { 'Client-Id': 'kimne78kx3ncx6brgo4mv6wki5h1ko', Authorization: 'OAuth ' + decodeURIComponent(tok), 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify({ query: q, variables: { login: canal } }) });
    if (!r.ok) return { erro: `bônus do canal: erro ${r.status}` };
    const ch = (await r.json())?.data?.user?.channel;
    if (!ch) return { erro: 'a Twitch não achou o canal' };
    const bal = ch.self?.communityPoints?.balance;
    return {
      pontos: typeof bal === 'number' ? bal : saldoTwitch(),
      lista: (ch.communityPointsSettings?.customRewards || []).map((x) => ({ titulo: x.title || '', sobre: x.prompt || '', custo: x.cost, ativo: !!x.isEnabled,
        pausado: !!(x.isPaused || x.isInStock === false || x.cooldownExpiresAt), mensagem: !!x.isUserInputRequired })),
    };
  }
  const fecharTwitch = () => {
    for (const alvo of [document.activeElement, document.body]) alvo?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }));
  };
  // botão dos pontos -> o bônus na lista -> "Resgatar". Devolve null quando deu certo, ou o passo que falhou.
  async function clicarTwitch(b) {
    const botao = document.querySelector('[data-test-selector="copo-balance-string"]')?.closest('button')
      || document.querySelector('[data-test-selector="community-points-summary"] button');
    if (!botao) return 'não achei o botão dos pontos no chat';
    const antes = saldoTwitch();
    const titulo = norm(b.titulo).toLowerCase();
    // Na lista da Twitch (11/2026) cada bônus é um card de <div>: um <button> com a imagem e o custo ([data-test-selector="cost"]) e,
    // ao lado e fora dele, o nome num <p>. O clique é no botão do card que tem o nome exato e o custo do pacote.
    const doCard = () => {
      const nomes = [...document.querySelectorAll('p, span')].filter((x) => x.childElementCount === 0 && norm(x.textContent).toLowerCase() === titulo);
      for (const nome of nomes) {
        for (let card = nome.parentElement, k = 0; card && k < 4; card = card.parentElement, k++) {
          const btn = [...card.querySelectorAll('button')].find((x) => x !== botao && !x.contains(nome));
          if (!btn) continue;
          const custo = card.querySelector('[data-test-selector="cost"]');
          if (!custo || numero(custo.textContent) === b.custo) return btn;
          break;   // card de outro pacote com o mesmo nome: tenta o próximo nome
        }
      }
      return null;
    };
    // o jeito de antes: um botão com o nome dentro (o custo que sobra fora do nome tem de ser o do pacote)
    const comNomeDentro = () => {
      const comNome = [...document.querySelectorAll('button, [role="button"]')]
        .filter((x) => x !== botao && x.isConnected && norm(x.textContent).toLowerCase().includes(titulo))
        .sort((x, y) => norm(x.textContent).length - norm(y.textContent).length);
      return comNome.find((x) => norm(x.textContent).toLowerCase().replace(titulo, '').replace(/\D/g, '') === String(b.custo)) || comNome[0];
    };
    // a primeira vez que a conta abre os pontos do canal, o painel mostra uma apresentação com "Comece agora mesmo!" antes da lista
    const apresentacao = () => [...document.querySelectorAll('button')].find((x) => x.isConnected && x.getClientRects().length && /^(comece agora mesmo|começar agora|get started)!?$/i.test(norm(x.textContent)));
    const achar = () => { const intro = apresentacao(); if (intro) { intro.click(); return null; } return doCard() || comNomeDentro(); };
    if (!doCard() && !comNomeDentro()) botao.click();
    const item = await esperar(achar);
    if (!item) {
      // diz o que a lista mostrou, para o registro (ajuda a acertar se a Twitch mudar de novo)
      const vistos = [...document.querySelectorAll('p')].filter((x) => x.childElementCount === 0 && /pokeidle|capture boost|secret lure/i.test(x.textContent)).map((x) => norm(x.textContent)).slice(0, 4);
      fecharTwitch();
      return `não achei o bônus na lista de recompensas (${vistos.length ? `a lista mostrou: ${vistos.join('; ')}` : 'a lista não abriu ou veio sem os bônus do PokeIdle'})`;
    }
    const jaHavia = new Set(document.querySelectorAll('button'));
    item.click();
    await dorme(600);
    if (document.querySelector('textarea, [contenteditable="true"][data-a-target*="reward" i]') && b.mensagem) { fecharTwitch(); return 'esse bônus pede uma mensagem: resgate na mão'; }
    const custo = String(b.custo);
    // só um botão que apareceu com o detalhe do bônus (o do baú, "Resgatar bônus", já estava lá e fica de fora)
    const confirmar = await esperar(() => [...document.querySelectorAll('button')].find((x) => {
      if (jaHavia.has(x) || x === item || x === botao || !x.isConnected || x.disabled) return false;
      if (x.querySelector('.claimable-bonus__icon') || x.closest('.claimable-bonus')) return false;
      const txt = norm(x.textContent) + ' ' + norm(x.getAttribute('aria-label'));
      if (/resgatar|redeem/i.test(txt) && !/cancel|bônus|bonus/i.test(txt)) return true;
      return norm(x.textContent).replace(/\D/g, '') === custo;
    }));
    if (!confirmar) { fecharTwitch(); return 'não achei o botão de resgatar'; }
    confirmar.click();
    const ok = await esperar(() => {
      const agora = saldoTwitch();
      if (antes != null && agora != null && agora <= antes - b.custo * 0.9) return true;
      return [...document.querySelectorAll('p, span, div')].some((x) => x.childElementCount === 0 && /^(resgatad[oa]!?|redeemed!?)$/i.test(norm(x.textContent)));
    }, 8000);
    fecharTwitch();
    return ok ? null : 'cliquei em resgatar, mas o saldo não baixou';
  }
  let ocupado = false;
  async function twitch(canal, palavra, gastar, horas) {
    const info = await listaTwitch(canal);
    if (info.erro) return info;
    const b = escolher(info.lista, palavra, horas);
    if (!b) return { pontos: info.pontos, erro: semPacote(horas), opcoes: opcoesDe(info.lista, palavra) };
    const out = { pontos: info.pontos, custo: b.custo, titulo: b.titulo, pausado: b.pausado, horas: b.horas, opcoes: opcoesDe(info.lista, palavra) };
    if (!gastar || b.pausado || info.pontos == null || info.pontos < b.custo) return out;
    if (ocupado) return { ...out, erro: 'outro resgate em andamento nesta live' };
    ocupado = true;
    try {
      const falhou = await clicarTwitch(b);
      // o saldo na tela do chat demora a mudar (visto em 14/12/2026: 5.000 saíram e o app disse que não): confere na API do site
      if (falhou && /saldo não baixou/.test(falhou) && info.pontos != null) {
        await dorme(2000);
        const depois = await listaTwitch(canal);
        if (typeof depois.pontos === 'number' && depois.pontos <= info.pontos - b.custo * 0.9) return { ...out, resgatou: true, pontos: depois.pontos };
      }
      return falhou ? { ...out, recusado: falhou } : { ...out, resgatou: true, pontos: info.pontos - b.custo };
    } finally { ocupado = false; }
  }

  window.__pimResgatar = async (o) => {
    try {
      if (!o || !/^[a-z0-9_-]{2,40}$/.test(o.canal) || typeof o.palavra !== 'string') return { erro: 'pedido inválido' };
      const site = /twitch\.tv$/.test(location.hostname) ? twitch : /(^|\.)kick\.com$/.test(location.hostname) ? kick : null;
      if (!site) return { erro: 'esta página não é de live' };
      const horas = Number.isInteger(o.horas) && o.horas > 0 && o.horas <= 100 ? o.horas : 0;
      const vinculada = typeof o.vinculada === 'string' && /^[a-z0-9_-]{2,40}$/.test(o.vinculada) ? o.vinculada : '';
      return await site(o.canal, o.palavra, o.gastar === true, horas, vinculada);
    } catch (e) { return { erro: 'a página não respondeu: ' + String((e && e.message) || e).slice(0, 80) }; }
  };
}

/** Escreve no chat desta página e manda, com a conta logada nela. Só roda no clique num emoji do bloco (lives-lembrete.js): nada chama
 *  isto por tempo. Não mexe no que você já estava escrevendo. Devolve { ok } ou { erro }. */
function falarNoChat() {
  if (window.__pimFalar) return;
  const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
  const campo = () => document.querySelector('[data-testid="chat-input"][contenteditable="true"]');
  const botao = () => document.querySelector('#send-message-button');
  // os emotes viram imagem com o nome no alt
  const escrito = (c) => (c.textContent + [...c.querySelectorAll('img')].map((i) => i.alt || '').join('')).replace(/[\uFEFF\u200B]/g, '').trim();
  // O campo do chat esvazia assim que você envia, mesmo quando o site recusa. O que vale é a resposta do servidor: enquanto um clique
  // seu está sendo enviado, a resposta do pedido de mensagem da própria página é lida (só ela; nada é mudado nem guardado).
  const MOTIVOS = [
    [/FOLLOWERS?_ONLY/, 'o chat é só para seguidores'], [/SUBSCRIBERS?_ONLY_EMOTE|COLLECTIBLE/, 'esse emote é só para inscritos'], [/SUBS(CRIBERS?)?_ONLY|SUBSCRIBER_ONLY/, 'o chat é só para inscritos'],
    [/EMOTES?_ONLY/, 'o chat está só com emotes'], [/SLOW_MODE/, 'modo lento: espere um pouco'], [/RATE_LIMIT/, 'mensagens rápidas demais: espere um pouco'],
    [/MSG_DUPLICATE|R9K/, 'mensagem igual à anterior: espere 30 s ou use outro emote'], [/ACCOUNT_AGE/, 'a conta é nova demais para este chat'],
    [/FOREIGN_CHANNEL_EMOTE|INVALID_EMOTE/, 'esse emote não vale neste canal'], [/VERIFIED/, 'o canal pede e-mail ou telefone verificado'],
    [/BANNED|SUSPENDED/, 'a conta está banida deste chat'], [/TIMED_OUT|CONSEQUENCE|WARNED/, 'a conta está com restrição neste chat'], [/AUTOMOD|REJECTED|CHANNEL_SETTINGS/, 'a moderação do canal segurou a mensagem'],
    [/Unauthenticated|integrity/i, 'o site pediu para confirmar o login: recarregue o bloco'],
  ];
  const motivo = (txt, status) => (MOTIVOS.find(([re]) => re.test(txt)) || [0, `o site recusou${status ? ` (erro ${status})` : ''}`])[1];
  let aoResponder = null;
  const fetchDaPagina = window.fetch;
  window.fetch = function (alvo) {
    const p = fetchDaPagina.apply(this, arguments);
    const avisa = aoResponder;
    if (!avisa) return p;
    let kick = false;
    try {
      const url = typeof alvo === 'string' ? alvo : alvo.url || String(alvo);
      kick = /\/messages\/send\/|\/chat\/messages/.test(url);
    } catch (_) { /* outro pedido */ }
    if (kick) {
      p.then(async (r) => {
        const txt = await r.clone().text();
        let j = null;
        try { j = JSON.parse(txt); } catch (_) { /* sem JSON */ }
        if (!r.ok) return avisa({ erro: motivo(txt, r.status) });
        return avisa(j?.status?.error ? { erro: motivo(JSON.stringify(j.status)) } : { ok: true });
      }).catch(() => avisa({ erro: 'sem resposta do site' }));
    }
    return p;
  };
  // Quando recusa, a Kick devolve a mensagem ao campo, às vezes depois da limpeza. Sem isto, o emote que voltou contaria como algo
  // que você escreveu e travaria todos os envios seguintes.
  const enviados = new Set();
  const soMeu = (txt) => {
    let resto = txt.replace(/\[emote:\d+:([^\]]*)\]/g, '$1');
    for (const x of [...enviados].sort((a, b) => b.length - a.length)) resto = resto.split(x).join('');
    return !resto.trim();
  };
  // Os editores precisam de um tempo entre selecionar e apagar; a Kick só apaga pela tecla
  async function limpar() {
    for (let k = 0, resto = campo(); resto && escrito(resto) && k < 5; k++, resto = campo()) {
      resto.focus();
      getSelection().selectAllChildren(resto);
      await dorme(250);
      resto.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', code: 'Backspace', keyCode: 8, bubbles: true, cancelable: true }));
      await dorme(200);
      if (escrito(resto)) { document.execCommand('delete'); await dorme(200); }
    }
    return !escrito(campo() || document.createElement('i'));
  }
  let ocupado = false;
  window.__pimFalar = async (texto) => {
    if (typeof texto !== 'string' || !texto.trim() || texto.length > 40) return { erro: 'mensagem inválida' };
    if (ocupado) return { erro: 'ainda enviando a anterior' };
    ocupado = true;
    try {
      let c = campo();
      if (!c) return { erro: 'não achei o campo do chat (veja se a conta entrou)' };
      enviados.add(texto.trim());
      if (escrito(c)) {
        if (!soMeu(escrito(c))) return { erro: 'já tem um texto seu escrito no chat. Mande ou apague e clique de novo', abrir: true };
        if (!await limpar()) return { erro: 'sobrou um emote no campo do chat e não deu para apagar. Apague e clique de novo', abrir: true };
        c = campo();
      }
      c.focus();
      await dorme(150);
      getSelection().selectAllChildren(c);
      getSelection().collapseToEnd();
      document.execCommand('insertText', false, texto);
      await dorme(400);
      if (!escrito(c)) return { erro: 'o chat não aceitou o texto' };
      const b = botao();
      // na Kick o botão fica travado até a conta aceitar as regras do canal: isso é com você
      const travado = !b || b.disabled;
      let resposta = null, saiu = false;
      if (!travado) {
        aoResponder = (r) => { resposta = r; };
        b.click();
        for (let k = 0; k < 24 && !resposta; k++) { await dorme(250); const agora = campo(); if (agora && !escrito(agora)) saiu = true; }
        aoResponder = null;
      }
      // recusado: espera o site devolver o texto, para apagar só o que o app escreveu
      if (resposta && resposta.erro) await dorme(500);
      if (escrito(campo() || c) && soMeu(escrito(campo() || c))) await limpar();
      if (travado) return { erro: 'aceite as regras do canal no chat e clique de novo', abrir: true };
      if (resposta) return resposta;
      return saiu ? { ok: true, semResposta: true } : { erro: 'o chat não mandou: veja o que ele pede', abrir: true };
    } finally { ocupado = false; aoResponder = null; }
  };
}

/** Imagens dos emotes pedidos pelo nome: procura nos globais e nos do canal (só leitura) e devolve { nome: 'data:image/...' }. */
function imagensDosEmotes() {
  if (window.__pimImagens) return;
  const TIPOS = [['png', [0x89, 0x50, 0x4e, 0x47]], ['gif', [0x47, 0x49, 0x46, 0x38]], ['webp', [0x52, 0x49, 0x46, 0x46]], ['jpeg', [0xff, 0xd8, 0xff]]];
  // cada item: [nome, endereço da imagem, grupo, só para inscritos]
  async function kick(canal) {
    const r = await fetch(`/emotes/${encodeURIComponent(canal)}`, { headers: { Accept: 'application/json' } });
    const grupos = r.ok ? await r.json() : [];
    return grupos.flatMap((g) => (g.emotes || []).map((x) => [x.name, `https://files.kick.com/emotes/${encodeURIComponent(x.id)}/fullsize`, g.slug || g.name || '', !!x.subscribers_only]));
  }
  async function baixar(url) {
    const r = await fetch(url);
    if (!r.ok) return null;
    const b = new Uint8Array(await r.arrayBuffer());
    // a Kick nem sempre diz o tipo: vale o começo do arquivo
    const tipo = TIPOS.find(([, ini]) => ini.every((n, k) => b[k] === n));
    if (!tipo || b.length > 1e6) return null;
    let s = '';
    for (let k = 0; k < b.length; k += 8192) s += String.fromCharCode(...b.subarray(k, k + 8192));
    return `data:image/${tipo[0]};base64,${btoa(s)}`;
  }
  let guardada = null;   // a lista do canal vale por 10 min
  async function listaDo(canal) {
    if (guardada && guardada.canal === canal && Date.now() - guardada.em < 600000) return guardada.lista;
    const lista = await kick(canal);
    if (lista.length) guardada = { canal, em: Date.now(), lista };
    return lista;
  }
  /** Todos os emotes que o canal oferece, sem as imagens: [{ nome, grupo, sub }]. */
  window.__pimListaEmotes = async (canal) => {
    try { return (await listaDo(canal)).map(([nome, , grupo, sub]) => ({ nome, grupo, sub })); } catch (_) { return null; }
  };
  /** Quem pode falar neste chat e se esta conta segue o canal (só leitura). segue: true, false ou null (não deu para saber). */
  window.__pimRegrasChat = async (canal) => {
    const cookie = (n) => { const m = document.cookie.match(new RegExp(`(?:^|; )${n}=([^;]+)`)); return m ? decodeURIComponent(m[1]) : ''; };
    const minutosDesde = (d) => { const t = Date.parse(d); return Number.isFinite(t) ? (Date.now() - t) / 60000 : null; };
    try {
      const base = `/api/v2/channels/${encodeURIComponent(canal)}`, tok = cookie('session_token');
      const r = await fetch(`${base}/chatroom`, { headers: { Accept: 'application/json' } });
      if (!r.ok) return null;
      const c = await r.json();
      const eu = tok ? await fetch(`${base}/me`, { credentials: 'include', headers: { Accept: 'application/json', Authorization: `Bearer ${tok}` } }).then((x) => (x.ok ? x.json() : null)).catch(() => null) : null;
      const segue = !eu ? null : !!eu.following_since || eu.is_following === true;   // a mesma conta que a página da Kick faz
      return { seguidores: !!c.followers_mode?.enabled, min: Number(c.followers_mode?.min_duration) || 0, inscritos: !!c.subscribers_mode?.enabled, segue, ha: minutosDesde(eu?.following_since) };
    } catch (_) { return null; }
  };
  /** Seguir o canal com a conta desta página: só pelo clique no botão Seguir do bloco, um canal por vez. */
  window.__pimSeguir = async (canal) => {
    try {
      const m = document.cookie.match(/(?:^|; )session_token=([^;]+)/);
      if (!m) return false;
      const r = await fetch(`/api/v2/channels/${encodeURIComponent(canal)}/follow`, { method: 'POST', credentials: 'include', headers: { Accept: 'application/json', Authorization: `Bearer ${decodeURIComponent(m[1])}` } });
      return r.ok;
    } catch (_) { return false; }
  };
  window.__pimImagens = async (canal, nomes) => {
    const out = {};
    try {
      const lista = await listaDo(canal);
      await Promise.all(nomes.slice(0, 10).map(async (n) => {
        const e = lista.find(([nome]) => nome === n);
        try { const src = e && await baixar(e[1]); if (src) out[n] = src; } catch (_) { /* fica o nome */ }
      }));
    } catch (_) { /* fica o nome */ }
    return out;
  };
}

/** Avisa o app que você mandou uma mensagem digitando no chat (só o fato, nunca o texto): o lembrete recomeça a contar. */
function avisarFala() {
  const CAMPO = '[data-testid="chat-input"]';
  const temTexto = () => { const c = document.querySelector(CAMPO); return !!c && (c.textContent.replace(/[\uFEFF\u200B]/g, '').trim() !== '' || !!c.querySelector('img')); };
  document.addEventListener('keydown', (e) => { if (e.isTrusted && e.key === 'Enter' && !e.shiftKey && e.target.closest?.(CAMPO) && temTexto()) ipcRenderer.sendToHost('chat-falou'); }, true);
  document.addEventListener('click', (e) => { if (e.isTrusted && e.target.closest?.('#send-message-button') && temTexto()) ipcRenderer.sendToHost('chat-falou'); }, true);
}

/** Usa o chat já conectado na página do canal; só altera a apresentação. */
function twitchLayout() {
  let state = { enabled: false, expanded: false, showChat: true, hideVideo: false };
  let lastReady;
  const changed = new Map();
  const style = (node, values) => {
    if (!node) return;
    if (!changed.has(node)) changed.set(node, new Map());
    const original = changed.get(node);
    for (const [key, value] of Object.entries(values)) {
      if (!original.has(key)) original.set(key, [node.style.getPropertyValue(key), node.style.getPropertyPriority(key)]);
      if (node.style.getPropertyValue(key) !== value || node.style.getPropertyPriority(key) !== 'important') node.style.setProperty(key, value, 'important');
    }
  };
  const unclip = node => {
    for (let p = node?.parentElement; p && p !== document.body; p = p.parentElement) style(p, {
      transform: 'none', contain: 'none', filter: 'none', 'will-change': 'auto',
      overflow: 'visible', 'z-index': 'auto', isolation: 'auto',
    });
  };
  const apply = () => {
    const root = document.documentElement;
    if (!root) return false;
    for (const node of changed.keys()) if (!node.isConnected) changed.delete(node);
    root.classList.toggle('pf-twitch-shared', state.enabled);
    root.classList.toggle('pf-twitch-points', state.enabled && state.showChat);
    // lives ultra leves: o vídeo da Twitch some da tela como o da Kick (o player continua tocando; o chat fica à vista)
    root.classList.toggle('pf-twitch-novideo', state.enabled && state.hideVideo === true);
    if (!document.getElementById('pf-twitch-novideo-css')) {
      const css = document.createElement('style');
      css.id = 'pf-twitch-novideo-css';
      css.textContent = '.pf-twitch-novideo .km-player video{visibility:hidden!important}';
      (document.head || root).appendChild(css);
    }
    window.__pfSetChatCompact?.(!state.expanded || !state.enabled);
    if (!state.enabled) return false;
    // A preferência salva da Twitch pode deixar o chat montado, mas com display:none.
    // Abre pelo controle nativo para preservar a conexão e o estado da própria página.
    if (document.querySelector('.right-column--collapsed')) {
      document.querySelector('[data-a-target="right-column__toggle-collapse-btn"]')?.click();
    }
    const chat = document.querySelector('.chat-shell');
    const ready = !!chat?.querySelector('.chat-room')?.getClientRects().length;
    if (ready !== lastReady) { lastReady = ready; window.postMessage({ __pfTwitchChatReady: ready }, '*'); }
    if (!ready) return false;
    unclip(chat);
    style(chat, {position:'fixed',left:'0px',right:'auto',bottom:'0px',top:state.expanded?'180px':'auto',
      width:'100vw',height:state.expanded?'calc(100vh - 180px)':'420px','max-height':'none',
      'z-index':state.expanded?'2147483647':'2147483645'});
    const box = document.querySelector('.km-player');
    unclip(box);
    style(box, {top:'0px',left:'0px',right:'auto',bottom:'auto',width:'100vw',
      height:state.expanded?'180px':state.showChat?'calc(100vh - 46px)':'100vh',
      'min-height':'0px','max-height':'none','z-index':'2147483646'});
    style(box?.querySelector('.video-player__container'), {height:'100%','max-height':'none','min-height':'0px'});
    // Avisos/anúncios podem aumentar o conteúdo mínimo do chat. Mantém o rodapé
    // dentro da faixa, mesmo enquanto a Twitch reorganiza esses elementos.
    const footer = chat.querySelector('.chat-input__buttons-container, .community-points-summary');
    const overflow = footer ? Math.ceil(Math.max(0, footer.getBoundingClientRect().bottom - innerHeight)) : 0;
    if (overflow) style(chat, state.expanded
      ? { height: `calc(100vh - ${180 + overflow}px)` }
      : { bottom: `${overflow}px` });
    return true;
  };
  window.__pfRefreshTwitchLayout = apply;
  window.__pfSetTwitchLayout = options => {
    state = { ...state, ...options };
    if (!state.enabled) {
      for (const [node, properties] of changed) for (const [key, [value, priority]] of properties) {
        if (value) node.style.setProperty(key, value, priority); else node.style.removeProperty(key);
      }
      changed.clear();
    }
    return apply();
  };
}

/** A faixa mostra só os pontos: não desenha as mensagens que ficam fora dela. */
function compactChat() {
  let compact = true;
  const apply = () => {
    document.documentElement?.classList.toggle('pf-chat-compact', compact);
    if (document.getElementById('pf-chat-compact-css')) return;
    const style = document.createElement('style');
    style.id = 'pf-chat-compact-css';
    // Não remove nós nem filtra mensagens. Ao expandir, o histórico e os eventos
    // recebidos continuam disponíveis; controles de pontos ficam fora dessas listas.
    style.textContent = '.pf-chat-compact .chat-scrollable-area__message-container,' +
      '.pf-chat-compact #chatroom-messages{content-visibility:hidden!important;visibility:hidden!important}';
    (document.head || document.documentElement)?.appendChild(style);
  };
  window.__pfSetChatCompact = value => { compact = value === true; apply(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', apply, { once: true });
  else apply();
}

/** Kick: qualidade mínima do player e chat leve (só reduz mensagens/animações do chat recolhido). */
function installKickEconomy() {
  if (window.top !== window) return;
  if (location.hostname === 'player.kick.com') {
    if (window.__pfApplyKickQuality) return;
    let timer = null;
    let requested = 0;
    const findPlayer = () => {
      const video = document.querySelector('video');
      if (!video) return null;
      // O embed atual mantém a API IVS em um useRef do componente que contém o vídeo.
      // Percorre apenas essa cadeia e seus hooks, sem varrer estado da conta ou toda a página.
      const key = Object.keys(video).find(name => name.startsWith('__reactFiber$'));
      let fiber = key && video[key];
      for (let depth = 0; fiber && depth < 40; depth++, fiber = fiber.return) {
        let hook = fiber.memoizedState;
        for (let index = 0; hook && index < 80; index++, hook = hook.next) {
          const api = hook.memoizedState?.current;
          if (api && ['getQualities', 'getQuality', 'setQuality', 'setAutoQualityMode', 'isAutoQualityMode']
            .every(name => typeof api[name] === 'function')) return api;
        }
      }
      return null;
    };
    const applyQuality = () => {
      try {
        const api = findPlayer();
        if (!api) return;
        if (!requested) { api.setAutoQualityMode(true); return; }
        const options = (api.getQualities() || []).filter(q => Number.isFinite(q.height) && q.height > 0)
          .sort((a, b) => a.height - b.height);
        const best = options.filter(q => q.height <= requested).pop() || options[0];
        if (!best) return;
        if (api.isAutoQualityMode() || api.getQuality()?.height !== best.height) {
          api.setAutoQualityMode(false); api.setQuality(best);
        }
      } catch (_) { /* versão desconhecida: não interfere na reprodução */ }
    };
    window.__pfApplyKickQuality = value => {
      requested = Math.max(0, Number(value) || 0);
      clearInterval(timer); timer = null;
      applyQuality();
      if (requested) timer = setInterval(applyQuality, 3000);
    };
    return;
  }
  if (window.top !== window || !['kick.com', 'www.kick.com'].includes(location.hostname) ||
      !/^\/popout\/[a-z0-9_-]+\/chat\/?$/i.test(location.pathname) || window.__pfSetKickEconomy) return;
  let enabled = false;
  const apply = () => {
    document.documentElement?.classList.toggle('pf-kick-economy', enabled);
    if (document.getElementById('pf-kick-economy-css')) return;
    const style = document.createElement('style'); style.id = 'pf-kick-economy-css';
    style.textContent = '.pf-kick-economy #chatroom-messages{visibility:hidden!important;content-visibility:hidden!important}' +
      '.pf-kick-economy #channel-chatroom *,.pf-kick-economy #channel-chatroom *::before,.pf-kick-economy #channel-chatroom *::after{animation:none!important;transition:none!important}';
    (document.head || document.documentElement)?.append(style);
  };
  window.__pfSetKickEconomy = value => { enabled = value === true; apply(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', apply, { once: true });
  else apply();

  if (!window.WebSocket) return;
  window.WebSocket = new Proxy(window.WebSocket, {
    construct(target, args, newTarget) {
      const socket = Reflect.construct(target, args, newTarget);
      let host;
      try { host = new URL(socket.url, location.href).hostname; } catch (_) { return socket; }
      if (host !== 'websockets.kick.com' && !host.endsWith('.pusher.com')) return socket;
      socket.addEventListener('message', event => {
        if (!enabled || typeof event.data !== 'string') return;
        try {
          const packet = JSON.parse(event.data);
          if (packet?.event !== 'App\\Events\\ChatMessageEvent') return;
          const data = typeof packet.data === 'string' ? JSON.parse(packet.data) : packet.data;
          // Não descarta celebrações, saldos, resgates, moderação, ping ou formatos desconhecidos.
          if (data?.type === 'message') event.stopImmediatePropagation();
        } catch (_) { /* transporte desconhecido: a página continua recebendo tudo */ }
      });
      return socket;
    },
  });
}

/** Avisa o app qual conta da Twitch está logada nesta página (lido do cookie "login"; não envia nada para fora). */
function reportarContaTwitch() {
  const enviar = () => {
    let login = '';
    try { const m = document.cookie.match(/(?:^|;\s*)login=([^;]+)/); login = m ? decodeURIComponent(m[1]) : ''; } catch (_) { /* sem cookie */ }
    ipcRenderer.sendToHost('twitch-account', /^[A-Za-z0-9_]{2,25}$/.test(login) ? login.toLowerCase() : null);
  };
  document.addEventListener('DOMContentLoaded', enviar, { once: true });
  setTimeout(enviar, 6000);
  setInterval(enviar, 30000);
}

// ---------- Qual página é esta? ----------

const host = location.hostname;
const isChat = /\/popout\//.test(location.pathname) && /chat/.test(location.pathname);

inject(keepAlive);
if (isChat || host === 'player.kick.com' || host === 'www.twitch.tv') inject(semDispositivos);

// raid, momento e baú clicados na página: vão para o registro dos resgates do app
window.addEventListener('message', (e) => {
  if (e.source === window && e.data && typeof e.data.__pimEvento === 'object' && ['bau', 'raid', 'momento'].includes(e.data.__pimEvento.tipo)) {
    ipcRenderer.sendToHost('lives-evento', { tipo: e.data.__pimEvento.tipo });
  }
});

if (isChat) {
  inject(compactChat);
  inject(resgatePagina);
  if (/twitch\.tv$/.test(host)) {
    inject(twitchChat);
    reportarContaTwitch();
  }
  if (/kick\.com$/.test(host)) {
    inject(installKickEconomy);
    // falar no chat pelo app é só na Kick: a Twitch trata como robô
    inject(falarNoChat);
    inject(imagensDosEmotes);
    avisarFala();
  }
  // Clique na faixa (ex.: botão de pontos): avisa o app para abrir o chat inteiro e o modal aparecer
  document.addEventListener('pointerdown', () => ipcRenderer.sendToHost('chat-click'), true);
} else if (host === 'player.kick.com' || host === 'www.twitch.tv') {
  inject(player);
  if (host === 'player.kick.com') inject(installKickEconomy);
  if (host === 'www.twitch.tv') {
    reportarContaTwitch();
    inject(resgatePagina);
    inject(compactChat);
    inject(twitchLayout);
    inject(twitchChat);
    window.addEventListener('message', (e) => {
      if (e.source === window && typeof e.data?.__pfTwitchChatReady === 'boolean') ipcRenderer.sendToHost('twitch-chat-ready', e.data.__pfTwitchChatReady);
    });
    document.addEventListener('pointerdown', (e) => {
      if (document.documentElement.classList.contains('pf-twitch-shared') && e.target.closest('.chat-shell')) ipcRenderer.sendToHost('chat-click');
    }, true);
  }
}
