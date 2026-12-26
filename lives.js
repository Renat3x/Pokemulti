// Aba "Lives": vídeos e chats da Twitch e da Kick em blocos livres, com abertura/fechamento automático conforme o canal
// entra ou sai do ar, canais oficiais importados do jogo e faixa de pontos do chat.
// - até 4 contas nas lives, cada uma com login próprio (sessão separada) e a sua tela; as lives só abrem depois de você entrar
//   na Twitch e na Kick ou escolher abrir sem entrar (aviso na própria tela Lives; nada aparece por cima do jogo);
// - lista de canais ao lado, com o estado de cada um; cada conta das lives é casada com a conta do PokeIdle que usa a mesma
//   Twitch;
// - modos econômicos (Kick e Twitch) e limites de lives por conta.
// O gerenciador de lives (blocos, verificação online/offline, importação dos canais do jogo, chat compacto) é baseado no
// PokeFarm (MIT, © PokeFarm contributors) — ver PokeFarm-LICENSE.txt.
// Tudo fica neste computador (localStorage 'pim-lives-v1'); os logins ficam nas sessões 'persist:lives*'.
(function () {
  'use strict';
  const PARTITIONS = ['persist:lives', 'persist:lives-b', 'persist:lives-c', 'persist:lives-d'];
  const KEY = 'pim-lives-v1';
  const MAX_ACC = PARTITIONS.length;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random());
  const CHANNEL_RE = /^[a-z0-9_-]{2,40}$/;

  function el(tag, props = {}, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : String(v));
    }
    kids.flat().forEach((c) => { if (c != null) e.append(c); });
    return e;
  }
  const ico = (nome) => el('i', { class: `ic ic-${nome}`, 'aria-hidden': 'true' });
  /** Troca o conteúdo só se algo visível mudou: trocar à toa tira o botão no meio do clique (o clique se perde e pisca).
   *  `chave` entra quando os cliques dependem de algo que não aparece no HTML (a conta, por exemplo). */
  function trocarSeMudou(box, nos, chave = '') {
    const assinatura = chave + '|' + nos.map((n) => (n.outerHTML ?? n.textContent)).join('');
    if (box.dataset.assinatura === assinatura) return;
    box.dataset.assinatura = assinatura;
    box.replaceChildren(...nos);
  }

  // ---------------- Estado (salvo neste computador) ----------------

  const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (_) { return {}; } })();
  const okItem = (i) => i && typeof i.id === 'string' && typeof i.channel === 'string' && CHANNEL_RE.test(i.channel);
  const cleanItems = (l) => (Array.isArray(l) ? l.filter(okItem).slice(0, 200).map((i) => ({ id: i.id, channel: i.channel, muted: i.muted !== false, star: i.star === true })) : []);
  const cleanStrings = (l) => (Array.isArray(l) ? l.filter((s) => typeof s === 'string').slice(0, 400) : []);
  const RESGATES = ['xp', 'captura', 'lure'];
  const umResgate = (v) => (RESGATES.includes(v) ? v : 'off');
  const cleanResgate = (r) => (typeof r === 'string' ? { twitch: umResgate(r), kick: umResgate(r) } : { twitch: umResgate(r && r.twitch), kick: umResgate(r && r.kick) });
  // dados de cada conta das lives (a versão sem contas guardava tudo no nível de cima: vira a conta 1)
  const cleanAcc = (a) => ({
    kick: cleanItems(a && a.kick), twitch: cleanItems(a && a.twitch),
    ignored: cleanStrings(a && a.ignored),
    // resgate automático dos pontos do canal nesta conta, por site (lives-resgate.js): desligado de fábrica.
    // A versão antiga guardava um bônus só para os dois sites: vira o mesmo nos dois
    resgate: cleanResgate(a && a.resgate),
    resgateMin: Number.isInteger(a && a.resgateMin) && a.resgateMin > 0 ? Math.min(a.resgateMin, 1e7) : 0,   // saldo mínimo a manter no canal
  });
  const savedAcc = Array.isArray(saved.acc) ? saved.acc
    : [{ kick: saved.kick, twitch: saved.twitch, frames: saved.frames, ignored: saved.ignoredGameChannels }];
  const pick = (v, ok, def) => (ok.includes(v) ? v : def);
  // quanto as lives pesam: cada modo é um conjunto dos ajustes finos; "personalizado" é qualquer outra mistura
  const MODOS = {
    minimo: { nome: 'Mínimo', desc: 'Vídeo escondido, 160p, sem imagens, e cada página recarregada a cada 3 h. Continua assistindo de verdade. É o que menos pesa.', v: { ultra: true } },
    leve: { nome: 'Leve', desc: 'Vídeo a 160p em blocos compactos e chat leve. Os pontos do canal continuam vindo.', v: { ultra: false, twitchEco: 'video', kickEconomy: true, quality: 160 } },
    normal: { nome: 'Normal', desc: 'Qualidade automática e blocos grandes. Para assistir de verdade; é o que mais pesa.', v: { ultra: false, twitchEco: 'off', kickEconomy: false, quality: 0, blockExtras: false } },
    personalizado: { nome: 'Personalizado', desc: 'Você escolhe cada economia no Ajuste fino, abaixo.' },
  };
  const modoDe = (o) => (['minimo', 'leve', 'normal'].find((m) => Object.entries(MODOS[m].v).every(([k, v]) => o[k] === v)) || 'personalizado');
  // lembrete de falar no chat (lives-lembrete.js): desligado de fábrica; só avisa, quem manda é o seu clique
  const EMOJIS = ['🔥', '👏', '😂', '❤️', '👍'];
  function limparLembrete(l) {
    // uma lista por conta das lives, só da Kick (até a 1.2.61 havia também a da Twitch). As versões 1.2.56 e 1.2.57 guardavam
    // em `emojis` uma lista só ou uma por site: ela vira a mesma em todas as contas
    const lista = (i, p) => {
      const v = l && ((Array.isArray(l.contas) && l.contas[i] && l.contas[i][p]) || (l.emojis && (Array.isArray(l.emojis) ? l.emojis : l.emojis[p])));
      const ok = (Array.isArray(v) ? v : []).filter((x) => typeof x === 'string' && x && x.length <= 40 && !/^[/!.]|\s/.test(x));
      return ok.length ? [...new Set(ok)].slice(0, 5) : [...EMOJIS];
    };
    return { on: !!l && l.on === true, min: pick(l && l.min, [10, 15, 20, 30, 60], 20), contas: Array.from({ length: MAX_ACC }, (_, i) => ({ kick: lista(i, 'kick') })) };
  }
  const S = {
    view: ['lives', 'ajustes'].includes(saved.view) ? saved.view : 'pokeidle',
    nacc: Number.isInteger(saved.nacc) && saved.nacc >= 1 && saved.nacc <= MAX_ACC ? saved.nacc : 1,
    active: Number.isInteger(saved.active) && saved.active >= 0 && saved.active < MAX_ACC ? saved.active : 0,
    showChat: saved.showChat !== false,
    quality: pick(saved.quality, [0, 160, 360, 480], 160),   // altura máxima (0 = automática)
    autoLives: saved.autoLives !== false,
    kickEconomy: saved.kickEconomy === true,
    // Lives ultra leves (ligada de fábrica): Twitch e Kick na qualidade mínima, sem imagens, vídeo escondido e as páginas
    // recarregadas de tempos em tempos para soltar a memória que elas acumulam. Continua assistindo de verdade (o player toca).
    ultra: saved.ultra !== false,
    twitchEco: saved.twitchEco === 'video' || saved.twitchEco === 'chat' ? 'video' : 'off',   // o modo "só chat" foi removido: vira o vídeo mínimo
    maxTwitch: pick(saved.maxTwitch, [0, 2, 3, 4, 6], 2),    // cada live a mais rende pontos do canal, mas também pesa no PC
    // padrão: 2 lives da Kick por conta (o teste do PokeIdle Deck viu pontos em só 2 ao mesmo tempo). Quem estava sem limite passa a 2 uma vez;
    // a escolha feita depois fica salva
    maxKickV4: true,
    maxKick: saved.maxKickV4 ? pick(saved.maxKick, [0, 1, 2, 3, 4], 2) : pick(saved.maxKick, [1, 2, 3, 4], 2),
    blockExtras: saved.blockExtras === true,
    hideAway: saved.hideAway === true,
    livesOff: saved.livesOff === true,     // lives desligadas: nenhum bloco, nenhuma consulta, nenhuma página carregada
    entradaOk: saved.entradaOk === true,   // já escolheu abrir as lives mesmo sem entrar em todas as contas: não pergunta de novo
    livePoll: pick(saved.livePoll, [30, 60, 120, 300], 60),
    bauTwitch: saved.bauV2 === true && saved.bauTwitch === true,   // clicar sozinho no baú da Twitch: desligado de fábrica desde 09/12/2026 (parece bot)
    bauV2: true,
    lembrete: limparLembrete(saved.lembrete),
    gameChannels: normalizeGameChannels(saved.gameChannels),
    // canais com as recompensas do PokeIdle ativas, na última vez que o jogo informou (null: ainda não se sabe, e aí nada é escondido)
    ativos: Object.fromEntries(['twitch', 'kick'].map((p) => [p, saved.ativos && Array.isArray(saved.ativos[p]) && saved.ativos[p].length ? cleanStrings(saved.ativos[p]) : null])),
    acc: Array.from({ length: MAX_ACC }, (_, i) => cleanAcc(savedAcc[i])),
  };
  S.modo = saved.modo === 'personalizado' ? 'personalizado' : modoDe(S);
  if (S.active >= S.nacc) S.active = 0;
  // salva logo depois da última mudança (várias mudanças seguidas viram uma só gravação)
  let persistTimer = null;
  function persist() {
    clearTimeout(persistTimer);
    persistTimer = setTimeout(persistNow, 250);
  }
  function persistNow() {
    clearTimeout(persistTimer); persistTimer = null;
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (_) { /* sem armazenamento */ }
  }
  window.addEventListener('beforeunload', persistNow);

  const PLAT = {
    kick: {
      color: '#53ee19', host: 'kick.com',
      player: (c) => `https://player.kick.com/${c}?autoplay=true&muted=true`,
      chat: (c) => `https://kick.com/popout/${c}/chat`,
    },
    twitch: {
      color: '#9146ff', host: 'www.twitch.tv',
      // Página completa: mantém o player e reaproveita o chat nativo do canal.
      player: (c) => `https://www.twitch.tv/${c}`,
      chat: (c) => `https://www.twitch.tv/popout/${c}/chat?popout=`,
    },
  };

  // ---------------- Contas das lives ----------------

  // runtime de cada conta: blocos abertos, estados online/offline, a tela (grade) e o chat expandido
  const AC = Array.from({ length: MAX_ACC }, (_, i) => ({
    i, partition: PARTITIONS[i], data: S.acc[i], liveStates: new Map(), tiles: new Map(), grid: null, expandedChat: null,
  }));
  const activeAccounts = () => AC.slice(0, S.nacc);
  const current = () => AC[S.active];
  const items = (A) => [...A.data.kick.map((i) => ({ p: 'kick', i })), ...A.data.twitch.map((i) => ({ p: 'twitch', i }))];
  const findItem = (A, id) => items(A).find((e) => e.i.id === id);
  const eachTile = (fn) => activeAccounts().forEach((A) => A.tiles.forEach((t, id) => fn(t, id, A)));
  const eachView = (t) => new Set([t.player, t.chat]);

  function ensureGrid(A) {
    if (A.grid) return A.grid;
    A.grid = el('div', { class: 'lv-grid', 'data-acc': String(A.i) });
    $('#lv-grids').append(A.grid);
    new ResizeObserver(() => layout(A)).observe(A.grid);
    return A.grid;
  }

  // O que o próprio jogo informa de cada conta do PokeIdle (só mensagens de estado, nunca o chat; vem do preload do jogo):
  // os canais oficiais e o bônus de stream. Nada de clicar em botão nem abrir janela para "validar".
  const GT = {};   // índice da conta do PokeIdle -> { tw, kk, offset } (ver watchGame em webview-preload.js)
  window.livesReceiveGame = function (i, dados) {
    if (!Number.isInteger(i) || !dados || typeof dados !== 'object') return;
    if (Array.isArray(dados.canais) && dados.canais.length) window.livesReceiveGameChannels(dados.canais);
    const b = dados.bonus;
    if (b && typeof b === 'object') {
      GT[i] = { tw: b.tw || null, kk: b.kk || null, offset: Number(b.offset) || 0 };
      vigiarQueda(i);
      lembrarAtivos();
      aplicarAoVivoDoJogo();
      window.dispatchEvent(new CustomEvent('lives-bonus', { detail: { i } }));
    }
    scheduleRender();
  };
  // O servidor do jogo diz quais lives oficiais da Twitch estão no ar. Isso vale mesmo que a consulta direta à Twitch não
  // tenha respondido (é a mesma informação que o jogo usa para dar o bônus).
  const oficialDoJogo = (p, canal, campo) => Object.values(GT).some((g) => {
    const site = g && (p === 'twitch' ? g.tw : g.kk);
    return !!(site && site.oficiais.some((o) => (p === 'twitch' ? o.login : o.slug) === canal && o[campo]));
  });
  const jogoAoVivo = (p, canal) => oficialDoJogo(p, canal, 'aoVivo');
  // canal oficial com as recompensas do PokeIdle ativas agora: é só nele que o resgate vira bônus no jogo
  const comBonusNoJogo = (p, canal) => oficialDoJogo(p, canal, 'ativo');
  /** Todos os canais oficiais com as recompensas ativas, no ar ou não (aba Resgates: os pontos de todos os canais). */
  const canaisComBonus = () => [['twitch', 'tw', 'login'], ['kick', 'kk', 'slug']].flatMap(([p, site, nome]) =>
    [...new Set(Object.values(GT).flatMap((g) => (g && g[site] ? g[site].oficiais : [])).filter((o) => o.ativo).map((o) => o[nome]))]
      .map((canal) => ({ p, canal, aoVivo: jogoAoVivo(p, canal) })));
  /** Guarda quais canais têm as recompensas ativas. Lista vazia é o jogo sem informar (recarga, queda), não "todos perderam a parceria". */
  function lembrarAtivos() {
    let mudou = false;
    for (const [p, site, nome] of [['twitch', 'tw', 'login'], ['kick', 'kk', 'slug']]) {
      const l = [...new Set(Object.values(GT).flatMap((g) => (g && g[site] ? g[site].oficiais : [])).filter((o) => o.ativo).map((o) => o[nome]))].sort();
      if (!l.length || String(l) === String(S.ativos[p])) continue;
      S.ativos[p] = l;
      mudou = true;
    }
    if (mudou) syncAll();
  }
  const semBonusNoJogo = (p, canal) => !!S.ativos[p] && !S.ativos[p].includes(canal);
  // não dá bônus: fica fora do Ao vivo e não abre (a estrela é o "abrir mesmo assim")
  const oculto = (e) => !e.i.star && semBonusNoJogo(e.p, e.i.channel);
  function aplicarAoVivoDoJogo() {
    if (!S.autoLives) return;
    let mudou = false;
    for (const A of activeAccounts()) {
      for (const p of ['twitch', 'kick']) {
        for (const e of A.data[p]) {
          const st = A.liveStates.get(e.id);
          if (jogoAoVivo(p, e.channel) && !st?.open) { A.liveStates.set(e.id, nextLiveState(st, 'online', false)); mudou = true; }
        }
      }
    }
    if (mudou) syncAll();
  }
  let diagLive = null;   // último erro/via de cada consulta de status (mostrado no resumo)
  const loginTwitch = (A) => { const t = loginOf(A.i).twitch; return t && t !== 'conectada' ? t.toLowerCase() : null; };
  /** A conta do PokeIdle que usa a mesma Twitch desta conta das lives, se houver. */
  function pokeidleDe(A) {
    const l = loginTwitch(A);
    if (!l) return null;
    const idx = Object.keys(GT).find((k) => GT[k] && GT[k].tw && GT[k].tw.login === l);
    return idx === undefined ? null : { i: Number(idx), ...GT[idx] };
  }

  // ---------------- Bônus de stream (lido do jogo) ----------------

  // Twitch e Kick (a Twitch desde 04/11/2026): três bônus resgatados com os pontos do canal de um streamer oficial, cada um com o seu prazo.
  // Cada resgate vale 1 h de +15%, e as horas se somam.
  const BONUS_STREAM = [['xp', 'XP'], ['captura', 'captura'], ['shiny', 'Secret Lure']];
  const ativosDe = (site, agoraJogo) => (site && site.vinculado ? BONUS_STREAM.map(([k, nome]) => ({ nome, resta: (Number(site.bonus[k]) || 0) - agoraJogo })).filter((x) => x.resta > 0) : []);
  // só canal `ativo` conta: o streamer autorizou e as recompensas existem (sem isso, não há o que resgatar naquela live)
  const noArComBonus = (site) => !!(site && site.oficiais.some((o) => o.aoVivo && o.ativo));
  /** O bônus de uma conta do PokeIdle, já calculado: em cada site, se está vinculado, o que está valendo (e até quando) e se há live para juntar pontos. */
  function bonusDe(g) {
    const agoraJogo = Date.now() - (g.offset || 0);   // relógio do servidor do jogo
    const siteDe = (site) => ({ vinculado: !!(site && site.vinculado), ativos: ativosDe(site, agoraJogo), pct: site ? site.pct : 0, noAr: noArComBonus(site) });
    return { tw: siteDe(g.tw), kk: siteDe(g.kk) };
  }
  // para a faixa das contas (layout novo): o bônus de stream de uma conta do PokeIdle, ou null se o jogo ainda não informou
  window.livesBonusDe = (i) => (GT[i] && (GT[i].tw || GT[i].kk) ? bonusDe(GT[i]) : null);
  const fmtResta = (ms) => { const min = Math.max(1, Math.round(ms / 60000)); return min >= 60 ? `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min` : `${min} min`; };
  const fmtPct = (p) => `+${String(Math.round(p * 10) / 10).replace('.', ',')}%`;
  const nomeJogo = (i) => (typeof state !== 'undefined' && state.cells[i] && state.cells[i].name) || `Conta ${i + 1}`;

  // Aviso (na tela e pelo Windows) quando um bônus cai. Só avisa se a queda continuar 20 s depois (o jogo reenvia o estado
  // em recargas e reconexões, e isso não é queda de verdade).
  const bonusConfirmado = {};   // i -> último bônus já confirmado
  const quedaPendente = {};
  function avisoNaTela(titulo, texto) {
    const a = $('#aviso-buff');
    a.replaceChildren(el('b', { text: titulo }), el('span', { text: texto }));
    a.hidden = false;
    clearTimeout(avisoNaTela.t);
    avisoNaTela.t = setTimeout(() => { a.hidden = true; }, 25000);
    if (window.api && window.api.buffAviso) window.api.buffAviso(titulo, texto).catch(() => {});
  }
  function vigiarQueda(i) {
    const atual = bonusDe(GT[i]);
    const base = bonusConfirmado[i];
    if (!base) { bonusConfirmado[i] = atual; return; }
    const acabaram = (site, antes, depois) => antes[site].ativos.filter((x) => !depois[site].ativos.some((y) => y.nome === x.nome)).map((x) => x.nome);
    const caiu = acabaram('tw', base, atual).length > 0 || acabaram('kk', base, atual).length > 0;
    if (!caiu) { bonusConfirmado[i] = { ...base, ...atual }; clearTimeout(quedaPendente[i]); quedaPendente[i] = null; return; }
    if (quedaPendente[i]) return;
    quedaPendente[i] = setTimeout(() => {
      quedaPendente[i] = null;
      if (!GT[i]) return;
      const agora = bonusDe(GT[i]);
      const nome = nomeJogo(i);
      for (const [site, rotulo] of [['tw', 'Twitch'], ['kk', 'Kick']]) {
        const fim = acabaram(site, base, agora);
        if (fim.length) avisoNaTela(`${nome}: bônus da ${rotulo} acabou (${fim.join(', ')})`, 'Resgate de novo com os pontos do canal para manter o bônus.');
      }
      bonusConfirmado[i] = agora;
    }, 20000);
  }
  $('#aviso-buff').addEventListener('click', () => { $('#aviso-buff').hidden = true; });

  // O ponto vermelho do ícone Lives
  function renderBonus() {
    const bonus = Object.values(GT).filter((g) => g && (g.tw || g.kk)).map((g) => ({ b: bonusDe(g) }));
    // ponto vermelho no ícone: há bônus para pegar agora e alguma conta vinculada está sem ele (live oficial no ar, na Twitch ou na Kick, e
    // nada resgatado valendo). Sem live no ar, ou com as lives desligadas nos Ajustes, não há o que fazer
    const semBonus = (s) => s.vinculado && s.noAr && !s.ativos.length;
    const daPraPegar = bonus.some(({ b }) => semBonus(b.tw) || semBonus(b.kk));
    $('#lv-dot').hidden = S.livesOff || !daPraPegar;
  }
  setInterval(() => { if (Object.keys(GT).length) scheduleRender(); }, 30000);   // o tempo restante dos bônus anda sozinho
  window.livesResumo = () => ({ maxTwitchPorConta: Math.max(0, ...activeAccounts().map((A) => A.tiles.size ? [...A.tiles.keys()].filter((id) => findItem(A, id)?.p === 'twitch').length : 0)) });

  // ---------------- Canais oficiais do jogo ----------------

  function normalizeGameChannels(rows) {
    const channels = new Map();
    if (!Array.isArray(rows)) return [];
    for (const row of rows.slice(0, 200)) {
      if (!row || !['kick', 'twitch'].includes(row.platform) || typeof row.channel !== 'string') continue;
      const channel = row.channel.trim().toLowerCase();
      if (!CHANNEL_RE.test(channel)) continue;
      channels.set(`${row.platform}:${channel}`, { platform: row.platform, channel });
    }
    return [...channels.values()];
  }

  // chamado pelo renderer.js quando uma conta do jogo manda a lista de canais oficiais
  window.livesReceiveGameChannels = function (rows) {
    S.gameChannels = normalizeGameChannels([...S.gameChannels, ...normalizeGameChannels(rows)]);
    importGameChannels();
    if (manualDiscoveryPending && activeAccounts().some((A) => items(A).length)) void checkLivesNow();
  };

  // Os canais oficiais entram em todas as contas das lives (cada conta assiste o mesmo conjunto)
  function importGameChannels() {
    let added = 0;
    for (const A of activeAccounts()) {
      const ignored = new Set(A.data.ignored);
      for (const { platform, channel } of S.gameChannels) {
        if (ignored.has(`${platform}:${channel}`) || semBonusNoJogo(platform, channel) || A.data[platform].some((item) => item.channel === channel)) continue;
        A.data[platform].push({ id: uid(), channel, muted: true });
        added++;
      }
    }
    syncAll();
    if (added && S.autoLives && !liveRefreshing) scheduleLiveChecks();
  }

  /** Só letras, números, _ e - (o resto vira URL, então precisa ser seguro). */
  function cleanChannel(raw) {
    let s = String(raw).trim().toLowerCase();
    if (!s) return null;
    s = s.split(/[?#]/)[0];
    s = s.split('/').filter(Boolean).pop() || '';
    return CHANNEL_RE.test(s) ? s : null;
  }

  function addChannels(A, text, site) {
    for (const raw of String(text).split(/[,\s]+/)) {
      const c = cleanChannel(raw);
      if (!c) continue;
      const low = raw.toLowerCase();
      const p = low.includes('twitch.tv') ? 'twitch' : (low.includes('kick.com') ? 'kick' : site || 'kick');
      A.data.ignored = A.data.ignored.filter((key) => key !== `${p}:${c}`);
      if (!A.data[p].some((x) => x.channel === c)) A.data[p].push({ id: uid(), channel: c, muted: true });
      if (!S.autoLives) {
        const item = A.data[p].find((x) => x.channel === c);
        A.liveStates.set(item.id, nextLiveState(null, 'unknown', true));
      }
    }
    persist();
    syncTiles(A);
    scheduleLiveChecks();
  }

  // ---------------- WebViews ----------------

  // Erros de rede do Chromium (sem internet, conexão caiu, DNS, timeout...)
  const NET_ERRORS = new Set([-7, -21, -100, -101, -102, -103, -104, -105, -106, -109, -118, -130, -137]);

  // Carregamento gradual: as páginas das lives começam com 1,5 s de intervalo, para distribuir o trabalho na abertura.
  // Tarefas removidas não ocupam um intervalo. O jogo (tela PokeIdle) carrega na hora, fora desta fila.
  // A fila só anda depois da tela de entrada nas contas das streams (gateOpen).
  const loadQueue = [];
  let loadTimer = null;
  let lastPageLoad = -Infinity;
  let gateOpen = false;
  function enqueueLoad(job) { loadQueue.push(job); pumpLoadQueue(); }
  function pumpLoadQueue() {
    if (!gateOpen || loadTimer !== null || !loadQueue.length) return;
    loadTimer = setTimeout(() => {
      loadTimer = null;
      const job = loadQueue.shift();
      try { if (job()) lastPageLoad = performance.now(); } catch (_) { /* a página pode ter sido removida */ }
      pumpLoadQueue();
    }, Math.max(0, 1500 - (performance.now() - lastPageLoad)));
  }
  function openGate() { if (S.livesOff) return; gateOpen = true; pumpLoadQueue(); }

  /** Blocos cinza com brilho passando, no formato de cada tipo de página. */
  function skeleton(style) {
    const b = (cls) => el('div', { class: `lv-bone ${cls}` });
    const kids = { video: [b('screen'), b('play'), b('l1'), b('l2')], chat: [b('avatar'), b('bar'), b('btn')] }[style] || [];
    return el('div', { class: `lv-skeleton lv-sk-${style}`, 'aria-hidden': 'true' }, ...kids);
  }

  function refazerBloco(A, wv) {
    for (const [id, t] of A.tiles) {
      if (t.player !== wv && t.chat !== wv) continue;
      if (A.expandedChat === id) collapseChat(A);
      clearTimeout(t.chatFallbackTimer);
      t.root.remove();
      A.tiles.delete(id);
      syncAll();
      return;
    }
  }

  function reloadWebview(wv) {
    if (!wv.isConnected || wv.__morta) return;
    try { wv.__ready ? wv.reload() : (wv.src = wv.__pfSrc); } catch (_) { wv.src = wv.__pfSrc; }
  }

  /** Liga ou desliga o clique sozinho no baú da Twitch na página (o preload lê window.__pimSemBau a cada 5 s). */
  function aplicarBau(wv) {
    if (!wv || !wv.__ready || wv.__morta || !/twitch\.tv/.test(wv.__pfSrc || '')) return;
    wv.executeJavaScript(`window.__pimSemBau = ${!S.bauTwitch}`).catch(() => {});
  }

  function makeWebview(A, src, opts = {}) {
    const wv = document.createElement('webview');
    wv.setAttribute('partition', A.partition);
    wv.setAttribute('allowpopups', '');
    wv.setAttribute('webpreferences', 'backgroundThrottling=no');
    wv.__pfSrc = src;
    wv.__ready = false;
    wv.__muted = opts.muted ?? false;
    // esqueleto por cima enquanto a página carrega (o chamador coloca ao lado da webview)
    wv.__skeleton = skeleton(opts.skeleton || 'video');
    wv.addEventListener('did-start-loading', () => wv.__skeleton.classList.remove('gone'));
    wv.addEventListener('did-stop-loading', () => setTimeout(() => {
      let loading = false;
      try { loading = wv.isLoading(); } catch (_) { /* ainda não anexada */ }
      if (!loading) wv.__skeleton.classList.add('gone');
    }, 800));
    wv.addEventListener('dom-ready', () => {
      wv.__ready = true;
      wv.__desde = Date.now();
      wv.__visivel = undefined;
      try { wv.setAudioMuted(wv.__muted); } catch (_) { /* ignora */ }
      aplicarBau(wv);
      if (opts.onReady) opts.onReady(wv);
    });
    // baú, raid e momento clicados na página: vão para o registro dos resgates
    wv.addEventListener('ipc-message', (e) => { if (e.channel === 'lives-evento' && window.livesResgate) window.livesResgate.evento(A, wv, e.args[0]); });
    // você mandou uma mensagem digitando no chat: o lembrete daquele chat recomeça
    wv.addEventListener('ipc-message', (e) => { if (e.channel === 'chat-falou' && window.livesLembrete) window.livesLembrete.falou(A, wv); });
    // Página morreu (comum rodando por muito tempo, ou por falta de memória): o bloco é refeito do zero, porque recarregar uma página morta
    // derruba o app inteiro, com as contas junto (Electron 33). Página só travada recarrega normal.
    wv.addEventListener('render-process-gone', () => { wv.__morta = true; setTimeout(() => refazerBloco(A, wv), 2000); });
    wv.addEventListener('unresponsive', () => reloadWebview(wv));
    // Sem internet: tenta de novo em 30 s
    wv.addEventListener('did-fail-load', (e) => {
      if (!e.isMainFrame || !NET_ERRORS.has(e.errorCode)) return;
      setTimeout(() => {
        if (!wv.isConnected) return;
        try { wv.loadURL(e.validatedURL || wv.__pfSrc); } catch (_) { wv.src = wv.__pfSrc; }
      }, 30000);
    });
    enqueueLoad(() => {
      if (!wv.isConnected || wv.getAttribute('src')) return false;
      wv.src = src;
      return true;
    });
    return wv;
  }

  // ---------------- Blocos das lives ----------------

  let zTop = 10;
  const ecoVideo = () => S.ultra || S.twitchEco === 'video';
  const salvarImagens = () => S.ultra || S.blockExtras;

  function createTile(A, p, item) {
    const P = PLAT[p];
    const id = item.id;
    const t = { stalls: 0, A, id, sharedTwitch: p === 'twitch', chatFallbackTimer: null, account: undefined, pontos: null, parado: 0 };

    t.badge = el('span', { class: 'lv-badge', hidden: true });
    t.seguirBtn = el('button', { type: 'button', class: 'seguir', hidden: true, text: 'Seguir', title: `A conta ${A.i + 1} não segue ${item.channel}. Clique para seguir`, onclick: () => window.livesLembrete.seguir(A, id) });
    t.muteBtn = el('button', { type: 'button', onclick: () => toggleMute(A, id) });
    const hdr = el('div', { class: 'lv-hdr' },
      el('span', { class: `pf ${p}`, text: p === 'kick' ? 'KK' : 'TW', title: p === 'kick' ? 'Kick' : 'Twitch' }),
      el('span', { class: 'name', text: item.channel, title: item.channel }),
      t.badge,
      t.seguirBtn,
      t.muteBtn,
      el('button', { type: 'button', title: 'Recarregar', 'aria-label': `Recarregar ${item.channel}`, onclick: () => reloadTile(t) }, ico('refresh')),
      t.abrirBtn = el('button', { type: 'button', title: `Abrir no ${nomeNavegador()}`, 'aria-label': `Abrir no ${nomeNavegador()}`, onclick: () => window.api.abrirNoNavegador(`https://${P.host}/${item.channel}`) }, ico('external-link')),
    );
    t.pontosEl = el('b', { class: 'lv-num' });
    t.ritmoEl = el('span', { text: 'Lendo os pontos…' });
    t.faltaEl = el('span', { class: 'falta' });
    t.resgatarEl = el('button', { class: 'btn pr', type: 'button', hidden: true, title: 'Abre a aba Resgates com este canal e este bônus já escolhidos',
      onclick: () => window.livesResgate.abrirLote(A, id, t.pacoteMin) });

    t.player = makeWebview(A, P.player(item.channel), {
      muted: item.muted,
      skeleton: 'video',
      onReady: (wv) => { applyMute(A, id); applyQuality(wv); applyChatMode(A, id); aplicarAusencia(); },
    });
    t.playerBox = el('div', { class: `lv-player${t.sharedTwitch ? ' lv-shared' : ''}` }, t.player, t.player.__skeleton);
    if (t.sharedTwitch) {
      t.chat = t.player;
      t.chatBox = t.playerBox;
      t.player.addEventListener('ipc-message', (e) => {
        if (!t.sharedTwitch) return;
        if (e.channel === 'chat-click') expandChat(A, id);
        if (e.channel === 'twitch-chat-ready') checkTwitchChat(A, id, e.args[0] === true);
        if (e.channel === 'twitch-account') { t.account = e.args[0] || null; refreshBadge(A, id); }
      });
    } else attachSeparateChat(A, id, t, P.chat(item.channel));

    t.root = el('div', { class: 'lv-tile' },
      hdr,
      t.playerBox,
      t.sharedTwitch ? null : t.chatBox,
      el('div', { class: 'lv-pe' }, t.pontosEl, t.ritmoEl, t.faltaEl, t.resgatarEl),
      t.falarEl = el('div', { class: 'lv-falar', hidden: true }),
    );
    A.tiles.set(id, t);
    applyMute(A, id);
    refreshBadge(A, id);
    if (window.livesLembrete) window.livesLembrete.pintar(A, id);
    return t;
  }

  function reloadTile(t) { for (const wv of eachView(t)) reloadWebview(wv); }

  // juntando pontos: o saldo já subiu nesta abertura e não parou de subir
  const rendendo = (t) => t.pontos != null && !!t.ultimoGanho && !t.parado;
  /** Selo no título do bloco: se a live está rendendo (e qual conta da Twitch está na página). */
  function refreshBadge(A, id) {
    const t = A.tiles.get(id);
    const e = findItem(A, id);
    if (!t || !e) return;
    let txt = '', cls = '', tip = e.p === 'twitch' && t.account ? `Conta da Twitch: ${t.account}` : '';
    if (e.p === 'twitch' && t.account === null) { txt = 'sem login'; cls = 'warn'; tip = 'Esta página da Twitch não está logada. Use "Contas e login" para entrar.'; }
    else if (t.parado) { txt = `sem pontos há ${t.parado} min`; cls = 'warn'; tip = 'Veja se o vídeo está tocando e se a conta entrou no site. Recarregar costuma resolver.'; }
    else if (rendendo(t)) { txt = 'rendendo'; cls = 'ok'; }
    t.badge.hidden = !txt;
    t.badge.textContent = txt;
    t.badge.className = `lv-badge${cls ? ` ${cls}` : ''}`;
    t.badge.title = tip;
  }

  function attachSeparateChat(A, id, t, url) {
    t.chat = makeWebview(A, url, { muted: true, skeleton: 'chat', onReady: () => { applyChatMode(A, id); aplicarAusencia(); } });
    t.chatBox = el('div', { class: 'lv-chat' }, t.chat, t.chat.__skeleton);
    t.chat.addEventListener('ipc-message', (e) => { if (e.channel === 'chat-click') expandChat(A, id); });
  }

  // Se o chat da página da Twitch não aparecer em 30 s, passa a usar um chat separado (popout)
  function checkTwitchChat(A, id, ready) {
    const t = A.tiles.get(id);
    if (!t?.sharedTwitch) return;
    if (ready) { clearTimeout(t.chatFallbackTimer); t.chatFallbackTimer = null; return; }
    if (t.chatFallbackTimer !== null) return;
    t.chatFallbackTimer = setTimeout(() => {
      t.chatFallbackTimer = null;
      if (A.tiles.get(id) !== t || !t.sharedTwitch) return;
      const wasExpanded = A.expandedChat === id;
      if (wasExpanded) collapseChat(A);
      t.sharedTwitch = false;
      t.playerBox.classList.remove('lv-shared');
      t.player.executeJavaScript('window.__pfSetTwitchLayout && window.__pfSetTwitchLayout({enabled:false})').catch(() => {});
      attachSeparateChat(A, id, t, PLAT.twitch.chat(findItem(A, id).i.channel));
      t.playerBox.after(t.chatBox);
      if (wasExpanded) expandChat(A, id);
    }, 30000);
  }

  function applyMute(A, id) {
    const t = A.tiles.get(id);
    const e = findItem(A, id);
    if (!t || !e) return;
    const m = !!e.i.muted;
    t.muteBtn.replaceChildren(ico(m ? 'volume-off' : 'volume'));
    t.muteBtn.title = m ? 'Ativar som' : 'Silenciar';
    t.muteBtn.setAttribute('aria-label', t.muteBtn.title);
    t.player.__muted = m;
    if (!t.player.__ready) return;
    try { t.player.setAudioMuted(m); } catch (_) { /* ignora */ }
    t.player.executeJavaScript(`window.__kmSetMuted && window.__kmSetMuted(${m})`).catch(() => {});
  }

  // Qualidade inicial 160p; os modos econômicos (Kick e Twitch) deixam o player na mínima
  function applyQuality(wv) {
    if (!wv.__ready) return;
    const host = new URL(wv.__pfSrc).hostname;
    const minima = ((S.ultra || S.kickEconomy) && host === 'player.kick.com') || (ecoVideo() && host === 'www.twitch.tv');
    const quality = minima ? 160 : Number(S.quality) || 0;
    wv.executeJavaScript(`window.__kmApplyQuality && window.__kmApplyQuality(${quality})`).catch(() => {});
  }

  function applyChatMode(A, id) {
    const t = A.tiles.get(id);
    if (!t?.chat.__ready) return;
    const compact = A.expandedChat !== id;
    const kickEconomy = findItem(A, id)?.p === 'kick' && (S.ultra || S.kickEconomy) && compact;
    if (t.sharedTwitch) {
      t.player.executeJavaScript(`window.__pfSetTwitchLayout && window.__pfSetTwitchLayout(${JSON.stringify({
        enabled: true, expanded: !compact, showChat: S.showChat, hideVideo: S.ultra,
      })})`).then((ready) => checkTwitchChat(A, id, ready === true)).catch(() => checkTwitchChat(A, id, false));
      return;
    }
    t.chat.executeJavaScript(
      `window.__pfSetChatCompact && window.__pfSetChatCompact(${compact});` +
      `window.__pfSetKickEconomy && window.__pfSetKickEconomy(${kickEconomy});`,
    ).catch(() => {});
  }

  // Economia de GPU: com a opção ligada, o vídeo some (a página continua tocando) quando a tela Lives não está à vista
  function aplicarAusencia() {
    const naVista = S.view === 'lives';
    activeAccounts().forEach((A) => A.tiles.forEach((t) => {
      const visivelBase = !S.hideAway || (naVista && A === current());
      for (const wv of eachView(t)) {
        // ultra leve: o vídeo fica sempre escondido (o chat separado segue a regra de sempre)
        const visivel = visivelBase && !(S.ultra && wv === t.player && t.chat !== t.player);
        if (!wv.__ready || wv.__visivel === visivel) continue;
        wv.__visivel = visivel;
        wv.executeJavaScript(`document.documentElement.style.visibility = ${visivel ? "''" : "'hidden'"}`).catch(() => { wv.__visivel = undefined; });
      }
    }));
  }

  function toggleMute(A, id) {
    const e = findItem(A, id);
    if (!e) return;
    e.i.muted = !e.i.muted;
    persist();
    applyMute(A, id);
  }

  /** Tira canais da lista da conta (com Desfazer). Os oficiais tirados não voltam sozinhos do jogo. */
  function removerCanais(A, quais) {
    const fora = items(A).filter(quais);
    if (!fora.length) return;
    const ids = new Set(fora.map((e) => e.i.id));
    const antes = { kick: A.data.kick, twitch: A.data.twitch, ignored: A.data.ignored };
    A.data.ignored = [...new Set([...A.data.ignored, ...fora.map((e) => `${e.p}:${e.i.channel}`)])];
    for (const p of ['kick', 'twitch']) A.data[p] = A.data[p].filter((x) => !ids.has(x.id));
    persist();
    syncTiles(A);
    window.pimDesfazer(`${fora.length} ${fora.length === 1 ? 'canal removido' : 'canais removidos'} da lista`, () => {
      Object.assign(A.data, antes);
      persist();
      syncTiles(A);
      scheduleLiveChecks();
    });
  }

  // ---- Chat aberto inteiro (para resgatar pontos: o modal precisa de espaço) ----
  // Só muda o CSS: o chat não recarrega ao abrir/fechar.
  function expandChat(A, id) {
    if (A.expandedChat === id) return;
    collapseChat(A);
    const t = A.tiles.get(id);
    if (!t) return;
    A.expandedChat = id;
    t.root.style.zIndex = '9500';
    t.chatBox.classList.add('expanded');
    applyChatMode(A, id);
    $('#lv-backdrop').hidden = false;
  }

  function collapseChat(A) {
    if (!A.expandedChat) return;
    const id = A.expandedChat;
    const t = A.tiles.get(id);
    A.expandedChat = null;
    $('#lv-backdrop').hidden = true;
    if (!t) return;
    t.chatBox.classList.remove('expanded');
    applyChatMode(A, id);
    t.root.style.zIndex = String(++zTop);
  }
  const collapseAll = () => AC.forEach(collapseChat);

  /**
   * Quais canais no ar ganham bloco: os que dão bônus no jogo (ou com estrela), dentro dos limites por plataforma. Primeiro os oficiais com as recompensas do PokeIdle ativas (o jogo
   * informa), porque só neles o resgate vira bônus; depois os ⭐ principais; depois o resto, na ordem da lista (a aba Streamers ordena).
   */
  function blocosVisiveis(A) {
    if (S.livesOff) return [];
    const noAr = items(A).filter((e) => A.liveStates.get(e.i.id)?.open && !oculto(e));
    // sort estável: empate mantém a ordem da lista
    noAr.sort((a, b) => (Number(comBonusNoJogo(b.p, b.i.channel)) - Number(comBonusNoJogo(a.p, a.i.channel))) || (Number(b.i.star) - Number(a.i.star)));
    const out = [];
    const contagem = { twitch: 0, kick: 0 };
    for (const e of noAr) {
      const limite = e.p === 'twitch' ? S.maxTwitch : S.maxKick;
      if (limite && contagem[e.p] >= limite) continue;
      contagem[e.p]++;
      out.push(e);
    }
    return out;
  }

  function syncTiles(A) {
    if (A.i >= S.nacc) return;
    const grid = ensureGrid(A);
    const saved = items(A);
    const ids = new Set(saved.map((e) => e.i.id));
    const visible = blocosVisiveis(A);
    const visibleIds = new Set(visible.map((e) => e.i.id));
    for (const [id, t] of A.tiles) {
      if (!visibleIds.has(id)) {
        if (A.expandedChat === id) collapseChat(A);
        clearTimeout(t.chatFallbackTimer);
        t.root.remove(); A.tiles.delete(id);
      }
    }
    for (const id of A.liveStates.keys()) if (!ids.has(id)) A.liveStates.delete(id);
    for (const e of visible) if (!A.tiles.has(e.i.id)) grid.append(createTile(A, e.p, e.i).root);
    persist();
    layout(A);
    scheduleRender();
  }
  const syncAll = () => activeAccounts().forEach(syncTiles);


  // ---------------- Monitoramento online/offline ----------------

  // Duas confirmações seguidas de "offline" evitam fechar o player em quedas breves da transmissão.
  function nextLiveState(previous, status, wasOpen) {
    if (!['online', 'offline'].includes(status)) status = 'unknown';
    const offlineCount = status === 'offline' ? (previous?.offlineCount || 0) + 1 : 0;
    const open = status === 'online' || (wasOpen && (status === 'unknown' || offlineCount < 2));
    return { status, offlineCount, open };
  }

  let liveTimer = null;
  let proximaEm = 0;   // quando será a próxima verificação automática
  let liveChecking = false;
  let liveRefreshing = false;
  let manualDiscoveryPending = false;
  let liveGeneration = 0;
  const hasAnyItem = () => activeAccounts().some((A) => items(A).length);

  function scheduleLiveChecks() {
    clearTimeout(liveTimer);
    liveTimer = null;
    proximaEm = 0;
    liveGeneration++;
    // A consulta atual termina antes da próxima; a geração descarta respostas antigas.
    if (!S.livesOff && S.autoLives && hasAnyItem() && !liveChecking) liveTimer = setTimeout(checkLives, 0);
  }

  /** Pergunta a uma conta do jogo (a primeira que responder) a lista de canais oficiais. */
  async function readGameChannels() {
    const contas = typeof cells !== 'undefined' ? cells : [];
    for (const c of contas) {
      const wv = c && c.wv;
      if (!wv) continue;
      try {
        const rows = await wv.executeJavaScript('window.__pfReadGameChannels ? window.__pfReadGameChannels() : []');
        if (Array.isArray(rows) && rows.length) return rows;
      } catch (_) { /* a conta pode estar carregando */ }
    }
    return [];
  }

  async function checkLivesNow() {
    if (S.livesOff || liveChecking || liveRefreshing) return;
    liveRefreshing = true;
    manualDiscoveryPending = false;
    clearTimeout(liveTimer); liveTimer = null;
    scheduleRender();
    try {
      const rows = await readGameChannels();
      S.gameChannels = normalizeGameChannels([...S.gameChannels, ...normalizeGameChannels(rows)]);
    } catch (_) { /* usa os canais já conhecidos */ }
    activeAccounts().forEach((A) => { A.data.ignored = []; });
    importGameChannels();
    liveRefreshing = false;
    if (!hasAnyItem()) {
      manualDiscoveryPending = true;
      scheduleRender();
      return;
    }
    await checkLives(true);
  }

  async function checkLives(manual = false) {
    clearTimeout(liveTimer);
    liveTimer = null;
    if (S.livesOff || (!S.autoLives && !manual) || liveChecking || liveRefreshing || !hasAnyItem()) return;
    liveChecking = true;
    const generation = liveGeneration;
    scheduleRender();
    try {
      // Uma consulta por canal, mesmo que várias contas assistam o mesmo canal
      const entries = activeAccounts().flatMap((A) => items(A).map((e) => ({ A, ...e }))).filter((e) => !oculto(e));
      const jobs = [];
      for (const p of ['kick', 'twitch']) {
        const channels = [...new Set(entries.filter((e) => e.p === p).map((e) => e.i.channel))];
        const size = p === 'twitch' ? 30 : 1;
        for (let offset = 0; offset < channels.length; offset += size) jobs.push({ p, channels: channels.slice(offset, offset + size) });
      }
      // Até quatro requisições em paralelo; cada consulta da Twitch agrupa até 30 canais.
      for (let offset = 0; offset < jobs.length; offset += 4) {
        if (generation !== liveGeneration || (!S.autoLives && !manual)) break;
        await Promise.all(jobs.slice(offset, offset + 4).map(async ({ p, channels }) => {
          let statuses = {};
          try { statuses = await window.api.liveStatus(p, channels); } catch (_) { /* mantém estado */ }
          if (generation !== liveGeneration || (!S.autoLives && !manual)) return;
          for (const e of entries) {
            if (e.p !== p || !channels.includes(e.i.channel) || !findItem(e.A, e.i.id)) continue;
            const prev = e.A.liveStates.get(e.i.id);
            let status = statuses?.[e.i.channel];
            if (jogoAoVivo(e.p, e.i.channel)) status = 'online';   // o jogo confirma que está no ar
            e.A.liveStates.set(e.i.id, nextLiveState(prev, status, prev?.open === true));
          }
        }));
      }
      try { diagLive = await window.api.liveStatusDiag(); } catch (_) { /* sem diagnóstico */ }
      if (generation === liveGeneration) syncAll();   // uma só atualização depois de todas as consultas
    } finally {
      liveChecking = false;
      scheduleRender();
      proximaEm = 0;
      if (!S.livesOff && S.autoLives && hasAnyItem()) {
        const ms = generation === liveGeneration ? S.livePoll * 1000 : 0;
        proximaEm = Date.now() + ms;
        liveTimer = setTimeout(checkLives, ms);
      }
    }
  }

  // ---------------- Desenho do cabeçalho, da lista e dos selos (agrupado em um quadro) ----------------

  let renderPendente = false;
  function scheduleRender() {
    if (renderPendente) return;
    renderPendente = true;
    requestAnimationFrame(() => { renderPendente = false; renderLiveControls(); });
  }

  function pintarProxima() {
    const s = Math.max(0, Math.ceil((proximaEm - Date.now()) / 1000));
    $('#lv-prox').textContent = S.livesOff ? 'Lives desligadas' : liveChecking || liveRefreshing ? 'Verificando os canais…' : !S.autoLives ? 'Automático desligado'
      : proximaEm ? `Automático ligado. Próxima verificação em ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : 'Automático ligado';
  }
  setInterval(() => { if (S.view === 'lives') pintarProxima(); }, 1000);

  function chip(texto, cls) { return el('b', { class: cls || '', text: texto }); }

  function renderLiveControls() {
    const A = current();
    const todos = activeAccounts().flatMap((B) => items(B).filter((e) => !oculto(e)).map((e) => ({ A: B, ...e })));
    $('#lv-check').disabled = S.livesOff || liveChecking || liveRefreshing;
    pintarProxima();
    // só o que pede atenção: conta sem canais, canal sem resposta, site fora
    const chips = [], dicas = [];
    if (!S.livesOff && manualDiscoveryPending) chips.push(chip('Entre no PokeIdle para carregar os canais', 'warn'));
    const unknown = todos.filter(({ A: B, i }) => B.liveStates.get(i.id)?.status === 'unknown').length;
    if (!S.livesOff && unknown) chips.push(chip(`${unknown} sem confirmação`, 'warn'));
    for (const [site, nome] of [['twitch', 'Twitch'], ['kick', 'Kick']]) {
      const d = diagLive && diagLive[site];
      if (d && d.erro) chips.push(chip(`${nome}: sem resposta (${d.erro})`, 'warn'));
      else if (d && d.via && d.via.startsWith('página')) dicas.push(`${nome}: lido pela página do canal`);
    }
    $('#lv-summary').title = dicas.join(' · ');
    trocarSeMudou($('#lv-summary'), chips);

    const mine = items(A).filter((e) => !oculto(e));
    // enquanto as lives não foram abertas, o aviso com os dois caminhos ocupa o lugar do vazio
    $('#lv-empty').hidden = A.tiles.size > 0 || (!gateOpen && !S.livesOff);
    if (S.livesOff) {
      $('#lv-empty-title').textContent = 'Lives desligadas';
      $('#lv-empty-detail').textContent = 'Nada é aberto nem consultado: consumo zero. Os bônus de stream acima continuam, porque vêm do jogo. Ligue em Otimização (ou em Ajustes).';
      renderPills(); renderList(); renderBonus(); renderAbaAtual();
      return;
    }
    $('#lv-empty-title').textContent = !gateOpen ? 'As lives ainda não foram abertas' : mine.length ? 'Nenhuma live aberta no momento' : 'Entre no PokeIdle para carregar os canais';
    $('#lv-empty-detail').textContent = !gateOpen ? 'Use o aviso acima: entre nas contas da Twitch e da Kick ou abra sem entrar.' : !mine.length
      ? 'Os canais oficiais são reconhecidos pelo jogo. Use Verificar agora para abrir os online.'
      : mine.some(({ i }) => A.liveStates.get(i.id)?.status === 'unknown') ? 'Não foi possível verificar alguns canais. Use Verificar agora para tentar de novo.'
          : S.autoLives ? 'As lives abrirão automaticamente quando os canais estiverem online.'
            : 'Clique em Verificar agora para trazer os canais online à tela.';
    renderPills();
    renderList();
    renderBonus();
    renderAbaAtual();
    activeAccounts().forEach((a) => a.tiles.forEach((_t, id) => refreshBadge(a, id)));
  }

  /** O bônus de stream de um site numa conta do jogo, em poucas palavras: [texto, cor]. */
  function bonusCurto(s) {
    if (!s.vinculado) return ['não vinculada no jogo', 'warn'];
    if (s.ativos.length) return [`${fmtPct(s.pct || 15)}: ${s.ativos.map((x) => `${x.nome} ${fmtResta(x.resta)}`).join(', ')}`, 'ok'];
    return s.noAr ? ['sem bônus: resgate com os pontos', 'warn'] : ['sem bônus, nenhuma live no ar', ''];
  }
  const linhaSite = (nome, casas, [texto, cls]) => el('span', { class: 'lv-conta-site' }, el('b', { text: nome }), casas, el('em', { class: cls, text: texto, title: texto }));

  /** Um cartão por conta das lives, no máximo 4 (escolhe a conta). As contas do PokeIdle sem live não entram aqui. */
  function renderPills() {
    const cartoes = activeAccounts().map((A) => {
      const info = loginOf(A.i);
      const g = pokeidleDe(A);
      const b = g && bonusDe(g);
      const linha = (p, nome, chave) => {
        const blocos = [...A.tiles].filter(([id]) => findItem(A, id)?.p === p).map(([, t]) => t);
        const lit = blocos.filter(rendendo).length;
        const total = (p === 'twitch' ? S.maxTwitch : S.maxKick) || Math.max(1, blocos.length);
        const casas = el('span', { class: 'lv-casas', role: 'img', 'aria-label': `${lit} de ${total} lives rendendo`, title: `${lit} de ${total} lives rendendo pontos` },
          Array.from({ length: total }, (_, k) => el('i', { class: k < lit ? 'on' : '' })));
        return linhaSite(nome, casas, !info[p] ? [`entre na ${nome} para render`, 'warn'] : b ? bonusCurto(b[chave])
          : [Object.keys(GT).length ? 'nenhuma conta do PokeIdle com esta Twitch' : 'esperando o jogo', '']);
      };
      const on = A.i === S.active;
      return el('button', { type: 'button', class: `lv-conta${on ? ' on' : ''}`, 'aria-pressed': String(on), onclick: () => setActive(A.i) },
        el('span', { class: 'lv-conta-topo' }, el('b', { text: `Conta ${A.i + 1}` }), el('span', { text: g ? `PokeIdle: ${nomeJogo(g.i)}` : loginTwitch(A) || '' })),
        linha('twitch', 'Twitch', 'tw'), linha('kick', 'Kick', 'kk'));
    });
    trocarSeMudou($('#lv-accpills'), cartoes);
  }

  /** Ao lado dos blocos: só os canais que dão bônus e estão no ar. O resto vira uma linha de contagem. */
  function renderList() {
    const A = current();
    const todos = items(A);
    const vis = todos.filter((e) => !oculto(e));
    const noAr = vis.filter((e) => A.liveStates.get(e.i.id)?.open).sort((a, b) => Number(A.tiles.has(b.i.id)) - Number(A.tiles.has(a.i.id)));
    trocarSeMudou($('#lv-list'), noAr.map((e) => {
      const aberta = A.tiles.has(e.i.id);
      return el('li', { title: aberta ? 'Aberta' : 'No ar, mas sem vaga: o limite de lives por conta está na Otimização' },
        el('i', { class: `st${aberta ? ' aberta' : ''}` }),
        el('span', { class: 'nm', text: e.i.channel }),
        el('span', { class: `pf ${e.p}`, text: e.p === 'kick' ? 'KK' : 'TW', title: e.p === 'kick' ? 'Kick' : 'Twitch' }));
    }), A.i);
    const semResposta = vis.filter((e) => A.liveStates.get(e.i.id)?.status === 'unknown' && !A.liveStates.get(e.i.id).open).length;
    const fora = vis.length - noAr.length - semResposta;
    $('#lv-side-resto').textContent = !todos.length ? 'Nenhum canal ainda. Adicione na aba Streamers.'
      : [noAr.length ? '' : 'Nenhum no ar agora.', fora ? `${fora} fora do ar` : '', semResposta ? `${semResposta} sem confirmação` : ''].filter(Boolean).join(noAr.length ? ', ' : ' ');
    $('.lv-legenda').hidden = !noAr.length;
    const n = todos.length - vis.length;
    const link = $('#lv-ocultos-ver');
    link.hidden = !n;
    link.textContent = n === 1 ? '1 canal oculto: não dá bônus no jogo' : `${n} canais ocultos: não dão bônus no jogo`;
  }

  // ---------------- Posição e tamanho dos blocos ----------------

  /** Nº de colunas que deixa os vídeos maiores (16:9). */
  function autoColumns(n, W, H, chrome) {
    if (n <= 1) return 1;
    let best = 1;
    let bestArea = -1;
    for (let c = 1; c <= n; c++) {
      const r = Math.ceil(n / c);
      const w = W / c;
      const h = H / r - chrome;
      if (h <= 0) continue;
      const vw = Math.min(w, (h * 16) / 9);
      if (vw * vw > bestArea) { bestArea = vw * vw; best = c; }
    }
    return best;
  }

  const MINI_W = 340;   // tamanho dos blocos no modo Twitch econômica (vídeo mínimo)

  const TOPO_PE = 76;   // cabeçalho (36) e rodapé (40) do bloco, em lives.css
  const FALAR = 48;     // fileira de emojis do lembrete, quando ligado (.lv-falar)

  /** Posição de cada bloco na grade, que se arruma sozinha. */
  function layout(A) {
    const grid = A.grid;
    if (!grid) return;
    grid.classList.toggle('nochat', !S.showChat);
    const lista = items(A).filter((e) => A.tiles.has(e.i.id));
    if (A === current()) $('#lv-empty').hidden = lista.length > 0 || (!gateOpen && !S.livesOff);
    const W = grid.clientWidth;
    const H = grid.clientHeight;
    if (!lista.length || !W || !H) return;
    const gap = 6;
    const compacto = ecoVideo();
    // no modo econômico os blocos têm tamanho fixo e pequeno (menos pixels para desenhar)
    const chrome = TOPO_PE + (S.showChat ? 46 : 0) + (S.lembrete.on && lista.some((e) => e.p === 'kick') ? FALAR : 0);
    const miniH = chrome + Math.round((MINI_W * 9) / 16);
    const cols = compacto ? Math.max(1, Math.floor(W / (MINI_W + gap)))
      : Math.max(1, Math.min(autoColumns(lista.length, W, H, chrome), Math.floor(W / 300)));   // mais estreito que isso, o bloco não se lê
    const rows = Math.ceil(lista.length / cols);
    lista.forEach((e, idx) => {
      const t = A.tiles.get(e.i.id);
      if (!t) return;
      let r;
      if (compacto) {
        r = { x: (idx % cols) * (MINI_W + gap) + gap / 2, y: Math.floor(idx / cols) * (miniH + gap) + gap / 2, w: MINI_W, h: miniH };
      } else {
        const w = W / cols;
        const h = Math.max(H / rows, chrome + 160);   // não cabe: a área rola
        r = { x: (idx % cols) * w + gap / 2, y: Math.floor(idx / cols) * h + gap / 2, w: w - gap, h: h - gap };
      }
      Object.assign(t.root.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${Math.max(r.w, 10)}px`, height: `${Math.max(r.h, 10)}px` });
    });
  }

  // Saldo de pontos do canal de cada bloco, lido na própria página da live, com o login daquela conta das lives (nada sai do app).
  // Twitch: o número que o rodapé do chat mostra. Kick: a mesma consulta que o botão de pontos do chat faz.
  const LER_PONTOS_TWITCH = "(() => { const e = document.querySelector('[data-test-selector=\"copo-balance-string\"]'); return e ? e.textContent.trim() : null; })()";
  const lerPontosKick = (canal) => `(async () => { try {
    const m = document.cookie.match(/(?:^|; )session_token=([^;]+)/);
    if (!m) return null;
    const r = await fetch('/api/v2/channels/${canal}/points', { credentials: 'include', headers: { Accept: 'application/json', Authorization: 'Bearer ' + decodeURIComponent(m[1]) } });
    if (!r.ok) return null;
    const j = await r.json();
    return j && j.data && typeof j.data.points === 'number' ? String(j.data.points) : null;
  } catch (_) { return null; } })()`;
  /** "1.234", "850", "1,2 mil", "12.3K" -> número (null se não der para ler). */
  function numeroDePontos(txt) {
    if (typeof txt !== 'string') return null;
    const s = txt.replace(/\s/g, '').toLowerCase();
    const mult = /(mil|k)$/.test(s) ? 1e3 : /(mi|m)$/.test(s) ? 1e6 : 1;
    const n = mult > 1 ? parseFloat(s.replace(/[^\d,.]/g, '').replace(',', '.')) * mult : Number(s.replace(/\D/g, ''));
    return Number.isFinite(n) && /\d/.test(s) ? Math.round(n) : null;
  }
  // Quanto a live rendeu na última hora (só as subidas: um resgate não conta) e há quanto tempo o saldo não sobe.
  // Assistindo, os pontos sobem a cada 5 min; 20 min sem subir quer dizer vídeo parado, conta fora ou canal sem pontos.
  // Ideia do PokeIdle Deck (MIT): lá aparece como "+N/h" e "sem pontos de assistir".
  const SEM_PONTOS_MIN = 20;
  function rendimento(t, n) {
    const agora = Date.now();
    const h = t.pontosHist || (t.pontosHist = []);
    const antes = h.length ? h[h.length - 1] : null;
    if (!antes) t.pontosDesde = agora;
    if (antes && n > antes.n) t.ultimoGanho = agora;
    h.push({ em: agora, n });
    while (h.length > 1 && h[1].em <= agora - 60 * 60000) h.shift();
    let hora = 0;
    for (let k = 1; k < h.length; k++) if (h[k].n > h[k - 1].n) hora += h[k].n - h[k - 1].n;
    const observado = (agora - t.pontosDesde) / 60000;
    const parado = Math.round((agora - (t.ultimoGanho || t.pontosDesde)) / 60000);
    return { hora, observado, parado: parado >= SEM_PONTOS_MIN ? parado : 0 };
  }
  function mostrarPontos(t, n) {
    t.pontos = n;
    scheduleRender();   // as casas das contas e o selo do bloco seguem o saldo
    if (n == null) {
      t.parado = 0;
      t.pontosEl.textContent = t.faltaEl.textContent = '';
      t.ritmoEl.className = '';
      t.ritmoEl.textContent = t.account === null ? 'Entre na Twitch para juntar pontos' : 'Lendo os pontos…';
      t.resgatarEl.hidden = true;
      return;
    }
    // o selo acende quando o saldo paga o pacote mais barato DESTE canal (300 de XP de 1 h; 3.000 nos canais só com o de 10 h). Sem a
    // leitura dos pacotes ainda, vale o 300; canal sem os bônus do PokeIdle não acende
    const pac = t.pacoteMin;
    const custoMin = pac ? pac.custo : 300;
    const da = custoMin > 0 && n >= custoMin;
    const r = rendimento(t, n);
    t.parado = r.parado;
    t.pontosEl.textContent = n.toLocaleString('pt-BR');
    const ganho = !r.parado && r.observado >= SEM_PONTOS_MIN && r.hora > 0;
    t.ritmoEl.className = ganho ? 'ganho' : '';
    t.ritmoEl.textContent = ganho ? `+${r.hora.toLocaleString('pt-BR')}/h` : 'pontos';
    const bonus = pac && pac.custo ? `${pac.nome.replace('+15% ', '')} ${pac.horas} h` : '';
    t.resgatarEl.hidden = !bonus || !da;
    t.resgatarEl.textContent = `Resgatar ${bonus}`;
    t.faltaEl.textContent = !pac || (bonus && da) ? '' : bonus ? `Faltam ${(pac.custo - n).toLocaleString('pt-BR')} para ${bonus}` : 'Sem bônus neste canal';
    const qual = pac && pac.custo ? `neste canal o pacote mais barato é o ${pac.nome} de ${pac.horas} h, por ${pac.custo.toLocaleString('pt-BR')} pontos`
      : pac ? 'este canal não tem os bônus do PokeIdle para resgatar' : 'nos canais oficiais o bônus mais barato (1 h de +15% de XP) custa 300';
    const base = da ? `Pontos do canal nesta conta das lives. Já dá para resgatar: ${qual}.` : `Pontos do canal nesta conta das lives. ${qual[0].toUpperCase()}${qual.slice(1)}.`;
    const hora = r.observado >= SEM_PONTOS_MIN ? ` Na última hora: +${r.hora.toLocaleString('pt-BR')}.` : '';
    const aviso = r.parado ? ` O saldo não sobe há ${r.parado} min: veja se o vídeo está tocando e se a conta entrou no site (recarregar o bloco costuma resolver).` : '';
    t.pontosEl.title = base + hora + aviso + (t.resgateTxt ? ` Resgate automático: ${t.resgateTxt}.` : '');
  }
  async function lerPontos() {
    for (const A of activeAccounts()) {
      for (const [id, t] of A.tiles) {
        const e = findItem(A, id);
        const pagina = t.chat;
        if (!e || !pagina || !pagina.__ready || pagina.__morta) continue;
        // sem login a Twitch mostra um saldo zerado de enfeite: só vale o da conta logada
        if (e.p === 'twitch' && !t.account) { mostrarPontos(t, null); continue; }
        try {
          const txt = await pagina.executeJavaScript(e.p === 'twitch' ? LER_PONTOS_TWITCH : lerPontosKick(e.i.channel));
          // o pacote mais barato do canal (guardado por 30 min): o selo "· resgate" segue o custo dele
          if (window.livesResgate) { const pac = await window.livesResgate.pacoteMaisBarato(t, e); if (pac) t.pacoteMin = pac; }
          if (A.tiles.get(id) === t) mostrarPontos(t, numeroDePontos(txt));
        } catch (_) { /* página trocando */ }
        // resgate automático (lives-resgate.js): só com o saldo lido e a conta escolhida
        if (window.livesResgate && A.tiles.get(id) === t) {
          try { if (await window.livesResgate.depoisDoSaldo(A, id, t, e)) mostrarPontos(t, t.pontos); } catch (_) { /* tenta na próxima leitura */ }
        }
      }
    }
  }
  setInterval(lerPontos, 120000);
  setTimeout(lerPontos, 45000);

  // Ultra leve: as páginas das lives (player e chat) vão juntando memória com as horas; a cada 3 h cada uma é recarregada,
  // uma por vez a cada 5 min para não parar todas juntas
  const RECARGA_ULTRA = 3 * 3600 * 1000;
  setInterval(() => {
    if (!S.ultra) return;
    for (const A of activeAccounts()) for (const [id, t] of A.tiles) for (const wv of eachView(t)) {
      // não recarrega o chat que você abriu para ler
      if (wv.__ready && !wv.__morta && wv.__desde && Date.now() - wv.__desde > RECARGA_ULTRA && A.expandedChat !== id) {
        wv.__desde = Date.now(); reloadWebview(wv); return;
      }
    }
  }, 5 * 60 * 1000);

  // Vigia: se o vídeo de uma live ficar ~3 min parado ou travado, recarrega
  setInterval(() => {
    AC.forEach((A) => A.tiles.forEach((t) => {
      if (!t.player.__ready) return;
      t.player.executeJavaScript(
        // Tocando de verdade = não pausado E o tempo do vídeo andou desde a última checagem
        '(function(){var v=document.querySelector("video");if(!v||v.paused||v.readyState<2)return false;' +
        'var t=v.currentTime,ok=window.__kmLastT!==t;window.__kmLastT=t;return ok;})()',
      ).then((ok) => {
        if (ok) { t.stalls = 0; return; }
        t.stalls += 1;
        if (t.stalls >= 3) { t.stalls = 0; reloadWebview(t.player); }
      }).catch(() => {});
    }));
  }, 60000);

  // ---------------- Contas das lives: entrada na Twitch/Kick ----------------

  let loginInfo = [];   // por conta: { twitch: 'usuario' | 'conectada' | null, kick: true | false }
  const loginOf = (i) => loginInfo[i] || { twitch: null, kick: false };

  function setActive(i) {
    S.active = Math.min(Math.max(0, i), S.nacc - 1);
    activeAccounts().forEach((A) => ensureGrid(A).classList.toggle('active', A.i === S.active));
    persist();
    scheduleRender();
    layout(current());
    aplicarAusencia();
  }

  function setAccountCount(n) {
    n = Math.min(MAX_ACC, Math.max(1, Number(n) || 1));
    // contas que saem da tela fecham os blocos (o login, a lista de canais e as posições ficam guardados)
    for (const A of AC.slice(n)) {
      A.tiles.forEach((t, id) => { if (A.expandedChat === id) collapseChat(A); clearTimeout(t.chatFallbackTimer); t.root.remove(); });
      A.tiles.clear(); A.liveStates.clear();
      if (A.grid) A.grid.classList.remove('active');
    }
    S.nacc = n;
    importGameChannels();
    setActive(S.active >= n ? 0 : S.active);
    renderLoginRows();
    scheduleLiveChecks();
    renderAbaAtual();
    if (window.livesLembrete) window.livesLembrete.mostrar();
  }

  async function refreshLogin() {
    let info = null;
    try { info = await window.api.livesLoginStatus(); } catch (_) { /* tenta de novo depois */ }
    if (!Array.isArray(info)) return;
    const before = loginInfo;
    loginInfo = info;
    // quem acabou de entrar ou sair: as lives já abertas dessa conta recarregam para usar o login novo
    if (gateOpen) {
      activeAccounts().forEach((A) => {
        const a = before[A.i], b = loginOf(A.i);
        if (a && (a.twitch !== b.twitch || a.kick !== b.kick)) A.tiles.forEach(reloadTile);
      });
    }
    scheduleRender();
    renderLoginRows();
  }

  function loginLine(A, site, nome, conectado) {
    const quem = !conectado ? 'não conectada' : (nome && nome !== 'conectada' ? `conectada como ${nome}` : 'conectada');
    return el('div', { class: 'lv-acc-line' },
      el('span', { class: 'lv-site', text: site === 'twitch' ? 'Twitch' : 'Kick' }),
      // o mesmo ponto quadrado de estado dos chips do Jogo: verde conectada, laranja não conectada
      el('span', { class: `lv-estado ${conectado ? 'ok' : 'no'}` }, el('i', { class: 'px-ponto', 'aria-hidden': 'true' }), quem),
      el('span', { class: 'lv-spacer' }),
      el('button', { class: 'btn', type: 'button', text: conectado ? 'Trocar' : `Entrar na ${site === 'twitch' ? 'Twitch' : 'Kick'}`, onclick: () => window.api.openLiveLogin(site, A.i) }));
  }

  function renderLoginRows() {
    const box = $('#lv-login-rows');
    if (!box) return;
    $('#lv-nacc').value = String(S.nacc);
    box.replaceChildren(...activeAccounts().map((A) => {
      const info = loginOf(A.i);
      return el('div', { class: 'lv-acc-row' },
        el('div', { class: 'lv-acc-line' },
          el('b', { text: `Conta ${A.i + 1}` }),
          el('span', { class: 'lv-spacer' }),
          el('button', { class: 'btn', type: 'button', text: 'Sair desta conta', title: 'Apaga o login da Twitch e da Kick desta conta das lives', onclick: () => signOut(A) })),
        loginLine(A, 'twitch', info.twitch, !!info.twitch),
        loginLine(A, 'kick', '', !!info.kick));
    }));
    // "Abrir lives" abre com as contas conectadas (sem nenhuma conectada, abre deslogado); "Agora não" só fecha
    const algumaConectada = activeAccounts().some((A) => loginOf(A.i).twitch || loginOf(A.i).kick);
    $('#lv-login-ok').title = algumaConectada ? 'Abre as lives com as contas conectadas' : 'Abre as lives sem login (sem login, os pontos do canal não sobem)';
  }

  async function signOut(A) {
    const ok = await window.pimConfirmar({ titulo: `Sair da conta ${A.i + 1} das lives?`, texto: 'O login da Twitch e da Kick desta conta é apagado deste computador. As lives dela recarregam deslogadas e os pontos do canal param de subir; o bônus já resgatado continua até o prazo. O vínculo com o jogo (Conectar Twitch e Vincular Kick) não muda.', ok: 'Sair e apagar o login', perigo: true });
    if (!ok) return;
    await window.api.clearLivesLogin(A.i);
    A.tiles.forEach(reloadTile);
    toast(`Login da conta ${A.i + 1} apagado`);
    refreshLogin();
  }

  // A entrada nas contas das streams nunca aparece sozinha na abertura do app: as contas do jogo vêm primeiro.
  // Enquanto as lives não foram abertas, a tela Lives mostra um aviso com "Entrar nas contas" e "Abrir sem entrar".
  let loginPoll = null;
  let loginOrigem = null;
  function showLogin() {
    loginOrigem = document.activeElement;
    renderLoginRows();
    $('#lv-login').hidden = false;
    refreshLogin();
    clearInterval(loginPoll);
    loginPoll = setInterval(refreshLogin, 3000);
    requestAnimationFrame(() => $('#lv-login-ok').focus());
  }
  // "Agora não" e Esc: só fecha (as lives continuam como estavam)
  function fecharLogin() {
    if ($('#lv-login').hidden) return;
    $('#lv-login').hidden = true;
    clearInterval(loginPoll); loginPoll = null;
    if (loginOrigem && loginOrigem.isConnected) loginOrigem.focus();
    loginOrigem = null;
  }
  // "Abrir lives": fecha e começa a carregar; a escolha fica lembrada para as próximas aberturas
  function hideLogin() {
    S.entradaOk = true;
    persist();
    fecharLogin();
    openGate();
    renderEntrada();
  }
  function renderEntrada() {
    const aviso = $('#lv-entrada');
    if (aviso) aviso.hidden = gateOpen || S.livesOff;
    scheduleRender();
  }

  // ---------------- Abas da tela Lives: Ao vivo, Streamers e Resgates ----------------

  // As abas de configuração ficam por cima dos blocos: as lives continuam tocando (e juntando pontos) embaixo.
  let abaLives = 'aovivo';
  function abrirAbaLives(nome) {
    abaLives = ['streamers', 'resgates'].includes(nome) ? nome : 'aovivo';
    $$('#lv-abas button').forEach((b) => { const on = b.dataset.aba === abaLives; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
    $$('#view-lives .lv-cfg').forEach((s) => { s.hidden = s.dataset.aba !== abaLives; });
    if (abaLives !== 'aovivo') collapseAll();
    renderAbaAtual(true);
  }
  window.livesAbrirAba = (nome) => { setView('lives'); abrirAbaLives(nome); };
  function renderAbaAtual(tudo) {
    if (abaLives === 'streamers') renderStreamers();
    else if (abaLives === 'resgates' && window.livesResgate) window.livesResgate.pintarAba(tudo);
  }

  /** Leva o canal para o lugar de outro na lista: a ordem é a prioridade. */
  function moverCanal(A, p, id, alvo) {
    const l = A.data[p], k = l.findIndex((x) => x.id === id), j = l.findIndex((x) => x.id === alvo);
    if (k < 0 || j < 0 || k === j) return;
    l.splice(j, 0, l.splice(k, 1)[0]);
    persist(); syncTiles(A);
  }
  const estrelar = (A, i) => { i.star = !i.star; persist(); syncTiles(A); scheduleLiveChecks(); };
  let arrastando = null;   // { p, id } do canal sendo arrastado: a lista não é refeita no meio
  function renderStreamers() {
    const A = current();
    $('#lv-st-conta').textContent = S.nacc > 1 ? `Ordem de abertura da conta ${A.i + 1}` : 'Ordem de abertura';
    $('#lv-copiar').hidden = S.nacc < 2;
    if (arrastando) return;
    // a lista é refeita a cada mudança: o foco volta para o mesmo botão (mesmo aria-label) se ele ainda existir
    const foco = document.activeElement && document.activeElement.closest('.lv-prio') ? document.activeElement.getAttribute('aria-label') : null;
    const painel = $('#view-lives .lv-cfg[data-aba="streamers"]'), rolagem = painel.scrollTop;
    for (const p of ['twitch', 'kick']) {
      const l = A.data[p].filter((i) => !oculto({ p, i }));
      trocarSeMudou($(`#lv-prio-${p}`), l.length ? l.map((i, k) => {
        const aberto = A.liveStates.get(i.id)?.open;
        return el('li', { class: aberto ? 'live' : '', 'data-id': i.id, draggable: 'true' },
          el('button', { class: 'pega', type: 'button', 'aria-label': `Mover ${i.channel} com as setas para cima e para baixo`, title: 'Arraste, ou use as setas do teclado', text: '⋮⋮' }),
          el('span', { class: 'n lv-num', text: String(k + 1) }),
          el('i', { class: 'st', title: aberto ? (A.tiles.has(i.id) ? 'No ar, aberta' : 'No ar, sem vaga') : 'Fora do ar' }),
          el('span', { class: 'nm', text: i.channel }),
          semBonusNoJogo(p, i.channel) ? el('span', { class: 'sem', text: 'sem bônus', title: 'Não dá bônus no jogo; abre porque está com a estrela' }) : null,
          el('button', { class: `star${i.star ? ' on' : ''}`, type: 'button', 'aria-pressed': String(i.star), 'aria-label': `Principal: ${i.channel}`, title: i.star ? 'Principal: abre antes dos outros. Clique para tirar' : 'Marcar como principal', text: i.star ? '★' : '☆',
            onclick: () => estrelar(A, i) }),
          el('button', { type: 'button', 'aria-label': `Remover ${i.channel}`, title: 'Remover canal', text: '✕', onclick: () => removerCanais(A, (e) => e.i.id === i.id) }));
      }) : [el('li', { class: 'vazio', text: 'Nenhum canal ainda.' })], A.i);
    }
    const fora = items(A).filter(oculto);
    $('#lv-ocultos').hidden = !fora.length;
    $('#lv-ocultos-tirar').textContent = fora.length === 1 ? 'Remover' : `Remover os ${fora.length}`;
    trocarSeMudou($('#lv-ocultos-lista'), fora.map(({ p, i }) => el('li', {},
      el('span', { class: `pf ${p}`, text: p === 'kick' ? 'KK' : 'TW' }), i.channel,
      el('button', { class: 'star', type: 'button', 'aria-label': `Abrir ${i.channel} mesmo assim`, title: 'Abrir mesmo assim', text: '☆', onclick: () => estrelar(A, i) }))), A.i);
    if (foco) { const b = [...document.querySelectorAll('.lv-prio button')].find((x) => x.getAttribute('aria-label') === foco); if (b && b !== document.activeElement) b.focus({ preventScroll: true }); }
    painel.scrollTop = rolagem;   // o foco e a lista refeita não podem puxar a tela de volta para cima
  }
  /** Arrastar (ou setas no pegador) muda a prioridade. */
  function setupOrdem(p) {
    const lista = $(`#lv-prio-${p}`);
    const marcar = (li) => $$('.alvo', lista).concat(li || []).forEach((x) => x.classList.toggle('alvo', x === li));
    lista.addEventListener('dragstart', (e) => {
      const li = e.target.closest && e.target.closest('li[data-id]');
      if (!li) return;
      arrastando = { p, id: li.dataset.id };
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', li.dataset.id);
    });
    lista.addEventListener('dragover', (e) => {
      const li = e.target.closest('li[data-id]');
      if (!li || !arrastando || arrastando.p !== p) return;
      e.preventDefault();
      marcar(li);
    });
    lista.addEventListener('drop', (e) => {
      const li = e.target.closest('li[data-id]');
      if (!li || !arrastando || arrastando.p !== p) return;
      e.preventDefault();
      const { id } = arrastando;
      arrastando = null;
      moverCanal(current(), p, id, li.dataset.id);
    });
    lista.addEventListener('dragend', () => { arrastando = null; marcar(null); scheduleRender(); });
    lista.addEventListener('keydown', (e) => {
      if (!e.target.matches('.pega') || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
      e.preventDefault();
      const li = e.target.closest('li');
      const vizinho = e.key === 'ArrowUp' ? li.previousElementSibling : li.nextElementSibling;
      if (vizinho) moverCanal(current(), p, li.dataset.id, vizinho.dataset.id);
    });
  }
  /** As outras contas ficam com a lista desta (mesma ordem e principais). Quem já tinha o canal mantém o bloco e a posição. */
  async function copiarLista() {
    const A = current();
    const outras = activeAccounts().filter((B) => B !== A);
    if (!outras.length) return;
    if (!await window.pimConfirmar({ titulo: `Copiar a lista da conta ${A.i + 1}?`, texto: `As contas ${outras.map((B) => B.i + 1).join(', ')} das lives ficam com estes canais, nesta ordem e com os mesmos principais. Os canais que só elas tinham saem da lista.`, ok: 'Copiar', cancelar: 'Cancelar' })) return;
    for (const B of outras) {
      for (const p of ['twitch', 'kick']) {
        const antes = new Map(B.data[p].map((x) => [x.channel, x]));
        B.data[p] = A.data[p].map((x) => ({ id: antes.get(x.channel)?.id || uid(), channel: x.channel, muted: antes.get(x.channel)?.muted ?? true, star: x.star }));
      }
      B.data.ignored = [...A.data.ignored];
      syncTiles(B);
    }
    persist();
    scheduleLiveChecks();
    toast('Lista copiada para as outras contas');
  }
  function setupAbasLives() {
    $('#lv-abas').addEventListener('click', (e) => { const b = e.target.closest('button[data-aba]'); if (b) abrirAbaLives(b.dataset.aba); });
    $('#lv-abas').addEventListener('keydown', (e) => {
      const abas = $$('#lv-abas button');
      const k = abas.indexOf(document.activeElement);
      const ir = { ArrowRight: k + 1, ArrowLeft: k - 1, Home: 0, End: abas.length - 1 }[e.key];
      if (k < 0 || ir === undefined) return;
      e.preventDefault();
      const alvo = abas[(ir + abas.length) % abas.length];
      alvo.focus(); abrirAbaLives(alvo.dataset.aba);
    });
    for (const p of ['twitch', 'kick']) {
      const input = $(`.lv-cfg input[data-site="${p}"]`);
      const add = () => { if (!input.value.trim()) return; addChannels(current(), input.value, p); input.value = ''; input.focus(); };
      $(`.lv-cfg button[data-add="${p}"]`).addEventListener('click', add);
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
      setupOrdem(p);
    }
    $('#lv-ocultos-tirar').addEventListener('click', () => removerCanais(current(), oculto));
    $('#lv-ocultos-ver').addEventListener('click', () => abrirAbaLives('streamers'));
    $('#lv-bau').checked = S.bauTwitch;
    $('#lv-bau').addEventListener('change', (e) => {
      S.bauTwitch = e.target.checked;
      persist();
      eachTile((t) => eachView(t).forEach(aplicarBau));
      toast(S.bauTwitch ? 'Baú da Twitch: clica sozinho' : 'Baú da Twitch desligado'); renderAbaAtual();
    });
    $('#lv-copiar').addEventListener('click', copiarLista);
  }

  // ---------------- Telas (Jogo / Lives / Ajustes), escolhidas na barra lateral ----------------

  // "guia" e "automacao" usam a mesma tela do Mercado, cada um com as suas abas
  function setView(v) {
    S.view = ['lives', 'mercado', 'guia', 'automacao', 'pvp', 'ajustes'].includes(v) ? v : 'pokeidle';
    const tela = S.view === 'guia' || S.view === 'automacao' ? 'mercado' : S.view;
    $('#views').dataset.view = tela;
    // as telas de trás continuam rodando, mas saem do Tab e do leitor de tela
    const TELAS = { pokeidle: '.views > .main', lives: '#view-lives', mercado: '#view-mercado', pvp: '#view-pvp', ajustes: '#view-ajustes' };
    for (const [nome, sel] of Object.entries(TELAS)) { const el = document.querySelector(sel); if (el) el.inert = nome !== tela; }
    $$('.rail-btn[data-view]').forEach((b) => {
      const on = b.dataset.view === S.view;
      b.classList.toggle('on', on);
      b.setAttribute('aria-current', on ? 'page' : 'false');
    });
    if (S.view !== 'lives') { collapseAll(); $('#lv-gaveta').close(); }
    persist();
    if (S.view === 'lives') layout(current());
    if (tela === 'mercado' && window.mercadoGrupo) window.mercadoGrupo(S.view);
    if (tela === 'mercado' && window.mercadoAbriu) window.mercadoAbriu();
    if (S.view === 'ajustes') { if (window.ajustesAbriu) window.ajustesAbriu(); if (window.sistemaAbriu) window.sistemaAbriu(); }
    if (S.view === 'pvp' && window.pvpAbriu) window.pvpAbriu();
    aplicarAusencia();
  }
  window.livesSetView = setView;

  // ---------------- Barra de controles ----------------

  let toastTimer = null;
  // o que o resgate dos pontos (lives-resgate.js) usa daqui
  window.__livesInterno = {
    el, AC, activeAccounts, current, findItem, persist, abrirAbaLives, comBonusNoJogo, canaisComBonus, pokeidleDe, loginOf,
    expandChat, collapseChat, lembrete: S.lembrete, limparLembrete, arrumar: () => activeAccounts().forEach(layout),
    toast: (m) => toast(m), avisoNaTela: (a, b) => avisoNaTela(a, b), renderLoginRows: () => renderLoginRows(),
  };
  function toast(msg) {
    const t = $('#lv-toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 3000);
  }

  // o menu aberto cabe inteiro na tela Lives: perto da borda ele é empurrado para dentro e encolhe se precisar
  const MARGEM_MENU = 8;
  function encaixarMenu(m) {
    const l = $('.lv-menu-list', m);
    if (!l || !m.classList.contains('open')) return;
    for (const p of ['left', 'right', 'width', 'maxHeight']) l.style[p] = '';
    const tela = (m.closest('.lives-view') || document.body).getBoundingClientRect();
    const esq = Math.max(tela.left, 0) + MARGEM_MENU, dir = Math.min(tela.right, innerWidth) - MARGEM_MENU;
    const caixa = m.getBoundingClientRect(), r = l.getBoundingClientRect();
    const larg = Math.min(r.width, dir - esq);
    const x = Math.min(Math.max(caixa.left, esq), dir - larg);
    l.style.width = `${larg}px`;
    l.style.left = `${x - caixa.left}px`;
    l.style.right = 'auto';
    const baixo = Math.min(tela.bottom, innerHeight) - MARGEM_MENU;
    if (!l.classList.contains('lv-up')) l.style.maxHeight = `${Math.max(160, baixo - r.top)}px`;
  }
  function setupMenus() {
    $$('.lv-menu').forEach((m) => $('.lv-menu-btn', m).addEventListener('click', (e) => {
      e.stopPropagation();
      const open = !m.classList.contains('open');
      $$('.lv-menu').forEach((x) => x.classList.remove('open'));
      m.classList.toggle('open', open);
      encaixarMenu(m);
    }));
    $$('.lv-menu-list').forEach((l) => l.addEventListener('click', (e) => e.stopPropagation()));
    document.addEventListener('click', () => $$('.lv-menu').forEach((x) => x.classList.remove('open')));
    addEventListener('resize', () => $$('.lv-menu.open').forEach(encaixarMenu));
  }

  // navegador que o botão "abrir" de cada bloco abre (fica nos ajustes do app)
  let navegador = 'edge';
  const nomeNavegador = () => ({ edge: 'Edge', chrome: 'Chrome' }[navegador] || 'navegador padrão');
  function pintarNavegador() {
    for (const sel of [$('#lv-navegador'), document.querySelector('#cfg-navegador')]) if (sel) sel.value = navegador;
    eachTile((t) => { if (t.abrirBtn) { t.abrirBtn.title = `Abrir no ${nomeNavegador()}`; t.abrirBtn.setAttribute('aria-label', t.abrirBtn.title); } });
  }
  window.api.getSettings().then((s) => {
    if (!s) return;
    navegador = s.navegador || 'edge';
    const chrome = document.querySelector('#lv-navegador option[value="chrome"]');
    if (chrome && !s.temChrome) chrome.textContent = 'Chrome (não encontrado: abre no padrão)';
    pintarNavegador();
  }).catch(() => {});
  window.livesDefinirNavegador = (v) => { navegador = v; pintarNavegador(); };
  $('#lv-navegador').addEventListener('change', async (e) => {
    navegador = e.target.value;
    pintarNavegador();
    try { await window.api.setSettings({ navegador }); } catch (_) { /* fica só nesta sessão */ }
  });

  const LIMITES = { twitch: ['maxTwitch', [2, 3, 4, 6, 0], 'Twitch'], kick: ['maxKick', [1, 2, 3, 4, 0], 'Kick'] };   // 0 = sem limite
  function aplicarOpcoes() {
    $$('#lv-modos input').forEach((r) => { r.checked = r.value === S.modo; });
    $('#lv-modo-desc').textContent = MODOS[S.modo].desc;
    $('#lv-modo-nome').textContent = MODOS[S.modo].nome;
    $('#lv-auto').checked = S.autoLives;
    $('#lv-poll').value = String(S.livePoll);
    for (const d of $$('.lv-limite')) {
      const [campo, lista, nome] = LIMITES[d.dataset.p];
      const n = S[campo], k = lista.indexOf(n), demais = n === 0 || n > 2;
      $('output', d).textContent = n ? `Até ${n}` : 'Sem limite';
      $('[data-d="-1"]', d).disabled = k <= 0;
      $('[data-d="1"]', d).disabled = k === lista.length - 1;
      const nota = $('small', d);
      nota.textContent = demais ? `A ${nome} costuma contar pontos em só 2 lives por vez em cada conta. Cada uma a mais pesa e quase nunca rende.` : `A ${nome} costuma contar pontos em 2 lives por vez em cada conta.`;
      nota.classList.toggle('lv-aviso', demais);
    }
    // no modo Mínimo estas economias valem todas, mesmo sem estar escolhidas uma a uma
    $('#lv-quality').value = String(S.ultra ? 160 : S.quality);
    $('#lv-twitch-eco').checked = ecoVideo();
    $('#lv-kick-eco').checked = S.ultra || S.kickEconomy;
    $('#lv-block').checked = salvarImagens();
    $('#lv-hide-away').checked = S.hideAway;
    $('#lv-chat').checked = S.showChat;
    const c = document.querySelector('#cfg-lives-off');
    if (c) c.checked = S.livesOff;
    $('#lv-off').textContent = S.livesOff ? 'Ligar as lives' : 'Desligar as lives';
    $('#lv-off').classList.toggle('perigo', !S.livesOff);
    $('#lv-off').classList.toggle('pr', S.livesOff);
  }

  /** Sai do modo pronto para os ajustes um a um. Vindo do Mínimo, guarda o que ele já economizava: nada fica mais pesado sozinho. */
  function personalizar() {
    const eraUltra = S.ultra;
    if (eraUltra) Object.assign(S, { ultra: false, twitchEco: 'video', kickEconomy: true, quality: 160, blockExtras: true });
    S.modo = 'personalizado';
    if (eraUltra) eachTile(reloadTile);
  }
  function definirModo(m) {
    if (m === 'personalizado') { personalizar(); $('#lv-fino').open = true; }
    else { Object.assign(S, MODOS[m].v, { modo: m }); eachTile(reloadTile); }
    persist();
    window.api.setLivesSaver(salvarImagens());
    syncAll();   // os blocos passam ao tamanho compacto (ou voltam ao normal)
    aplicarOpcoes();
  }

  function setupBar() {
    $$('.rail-btn[data-view]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));

    const gaveta = $('#lv-gaveta');
    $('#lv-otimizar').addEventListener('click', () => { aplicarOpcoes(); gaveta.showModal(); });
    $('#lv-gaveta-x').addEventListener('click', () => gaveta.close());
    gaveta.addEventListener('click', (e) => { if (e.target === gaveta && e.offsetX < 0) gaveta.close(); });   // clique fora, à esquerda
    gaveta.addEventListener('change', aplicarOpcoes);   // depois do ajuste de cada campo
    $$('#lv-modos input').forEach((r) => r.addEventListener('change', () => definirModo(r.value)));
    $$('.lv-limite').forEach((d) => d.addEventListener('click', (e) => {
      const b = e.target.closest('[data-d]');
      if (!b) return;
      const [campo, lista] = LIMITES[d.dataset.p];
      const novo = lista[lista.indexOf(S[campo]) + Number(b.dataset.d)];
      if (novo === undefined) return;
      S[campo] = novo;
      persist(); syncAll(); aplicarOpcoes();
    }));

    $('#lv-chat').addEventListener('change', (e) => { S.showChat = e.target.checked; persist(); activeAccounts().forEach(layout); eachTile((_t, id, A) => applyChatMode(A, id)); });

    $('#lv-quality').addEventListener('change', (e) => {
      personalizar();
      S.quality = Number(e.target.value) || 0;
      persist();
      eachTile((t) => {
        // Kick no automático: recarrega para o player voltar a escolher sozinho
        if (!S.quality && /player\.kick\.com/.test(t.player.__pfSrc)) reloadWebview(t.player);
        else applyQuality(t.player);
      });
    });

    $('#lv-mute').addEventListener('click', () => {
      activeAccounts().forEach((A) => { items(A).forEach((e) => { e.i.muted = true; }); });
      persist();
      eachTile((_t, id, A) => applyMute(A, id));
    });
    $('#lv-reload').addEventListener('click', () => eachTile(reloadTile));

    $('#lv-auto').addEventListener('change', (e) => {
      S.autoLives = e.target.checked;
      // A chave controla o monitoramento, sem abrir canais offline nem fechar a tela atual.
      if (S.autoLives) activeAccounts().forEach((A) => A.liveStates.forEach((state, id) => A.liveStates.set(id, nextLiveState(null, 'unknown', state.open))));
      persist(); syncAll(); scheduleLiveChecks();
    });
    $('#lv-poll').addEventListener('change', (e) => { S.livePoll = Number(e.target.value) || 60; persist(); scheduleLiveChecks(); });
    $('#lv-check').addEventListener('click', () => { void checkLivesNow(); });

    $('#lv-kick-eco').addEventListener('change', (e) => {
      personalizar();
      S.kickEconomy = e.target.checked;
      persist();
      eachTile((t, id, A) => {
        if (findItem(A, id)?.p !== 'kick') return;
        applyChatMode(A, id);
        if (!S.kickEconomy && !S.quality) reloadWebview(t.player);
        else applyQuality(t.player);
      });
    });

    // Twitch econômica: desligada | vídeo mínimo (conta a view) | só chat compartilhado (sem vídeo)
    $('#lv-twitch-eco').addEventListener('change', (e) => {
      personalizar();
      S.twitchEco = e.target.checked ? 'video' : 'off';
      persist();
      syncAll();   // os blocos passam ao tamanho compacto (ou voltam ao normal)
      eachTile((tl) => { if (tl.player.__pfSrc.includes('twitch.tv')) applyQuality(tl.player); });
    });
    $('#lv-block').addEventListener('change', (e) => {
      personalizar();
      S.blockExtras = e.target.checked;
      persist();
      window.api.setLivesSaver(salvarImagens());
      eachTile(reloadTile);   // as páginas abertas recarregam já sem (ou com) as imagens
    });
    $('#lv-hide-away').addEventListener('change', (e) => {
      S.hideAway = e.target.checked;
      persist();
      activeAccounts().forEach((A) => A.tiles.forEach((t) => { for (const wv of eachView(t)) wv.__visivel = undefined; }));
      aplicarAusencia();
    });

    // Lives desligadas (zero consumo): a tela e os Ajustes usam a mesma chave
    $('#lv-off').addEventListener('click', () => definirLivesOff(!S.livesOff));
    document.querySelector('#cfg-lives-off')?.addEventListener('change', (e) => definirLivesOff(e.target.checked));

    // Entrada nas contas das streams
    $('#lv-accounts').addEventListener('click', showLogin);
    $('#lv-login-ok').addEventListener('click', hideLogin);
    $('#lv-login-skip').addEventListener('click', fecharLogin);
    $('#lv-entrada-login').addEventListener('click', showLogin);
    $('#lv-entrada-abrir').addEventListener('click', hideLogin);
    // a janela de entrada prende o Tab dentro dela enquanto está aberta
    $('#lv-login').addEventListener('keydown', (e) => {
      if (e.key !== 'Tab') return;
      const f = [...$('#lv-login').querySelectorAll('button, select, input')].filter((x) => !x.disabled && x.offsetParent);
      if (!f.length) return;
      const i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
    });
    $('#lv-nacc').addEventListener('change', (e) => setAccountCount(e.target.value));
    window.api.onLivesLoginChanged(refreshLogin);

    $$('[data-clear]').forEach((b) => b.addEventListener('click', () => {
      $$('.lv-menu').forEach((x) => x.classList.remove('open'));
      removerCanais(current(), (e) => b.dataset.clear === 'all' || e.p === b.dataset.clear);
    }));

    setupMenus();

    // Link de live clicado no jogo: vira bloco na aba Lives (o jogo continua aberto), em todas as contas das lives
    window.api.onAddLive((link) => {
      const name = link.split('/').pop();
      const plat = link.includes('twitch.tv') ? 'Twitch' : 'Kick';
      const before = activeAccounts().reduce((n, A) => n + items(A).length, 0);
      activeAccounts().forEach((A) => addChannels(A, link));
      const after = activeAccounts().reduce((n, A) => n + items(A).length, 0);
      toast(S.livesOff ? `✓ ${name} (${plat}) guardado na lista (as lives estão desligadas)` : after > before ? `✓ ${name} (${plat}) adicionado às Lives` : `${name} já está nas Lives`);
    });

    $('#lv-backdrop').addEventListener('click', collapseAll);
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (!$('#lv-login').hidden) { fecharLogin(); return; }
      collapseAll();
    });
  }

  // ---------------- Lives desligadas ----------------

  function fecharTodosOsBlocos() {
    for (const A of AC) {
      for (const [id, t] of [...A.tiles]) {
        if (A.expandedChat === id) collapseChat(A);
        clearTimeout(t.chatFallbackTimer);
        t.root.remove(); A.tiles.delete(id);
      }
    }
  }
  async function iniciarLives() {
    // antes de iniciar as lives: confere quem está logado. Faltando alguma conta (e sem a escolha "abrir mesmo assim"),
    // as lives esperam e a tela Lives mostra o aviso; nada cobre a tela do jogo.
    await refreshLogin();
    const faltam = activeAccounts().some((A) => !loginOf(A.i).twitch || !loginOf(A.i).kick);
    if (!faltam || S.entradaOk) openGate();
    renderEntrada();
  }
  function definirLivesOff(off) {
    S.livesOff = !!off;
    persist();
    if (S.livesOff) {
      loadQueue.length = 0;   // páginas que ainda esperavam a vez não carregam
      fecharLogin();
      renderEntrada();
      fecharTodosOsBlocos();
      scheduleLiveChecks();
      syncAll();
    } else {
      importGameChannels();   // os estados online/offline ficaram guardados: os blocos que estavam abertos voltam sozinhos
      scheduleLiveChecks();
      syncAll();
      if (gateOpen) pumpLoadQueue(); else iniciarLives();
    }
    aplicarOpcoes();
    scheduleRender();
  }
  window.livesSetOff = definirLivesOff;

  // ---------------- Início ----------------

  async function start() {
    setupBar();
    setupAbasLives();
    aplicarOpcoes();
    window.api.setLivesSaver(salvarImagens());
    activeAccounts().forEach(ensureGrid);
    setActive(S.active);
    importGameChannels();
    scheduleLiveChecks();
    setView(S.view);
    // Antes de iniciar as lives: confere quem está logado e, se faltar alguma conta, pede a entrada (com as lives desligadas, nada disso acontece).
    if (S.livesOff) { scheduleRender(); return; }
    await iniciarLives();
  }
  start();
})();
