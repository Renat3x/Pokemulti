// Pontos do canal (Twitch e Kick): resgate automático por conta, resgate em lote e o registro dos resgates.
// - O resgate roda na própria página da live aberta, com o vídeo tocando (window.__pimResgatar, em lives-preload.js): na Kick com as
//   mesmas chamadas do botão de pontos do chat; na Twitch clicando no botão dos pontos, no bônus e no "Resgatar", como uma pessoa.
//   Nada de audiência sem vídeo nem de passar pela checagem anti-robô.
// - Só nos canais oficiais com as recompensas do PokeIdle ativas (o jogo informa) e o maior pacote do bônus que o saldo paga na hora.
// - Prioridade: primeiro os pontos que a conta já tem em cada canal com os bônus (no ar ou offline), depois os novos das lives abertas.
// - Se os pontos voltam depois de um resgate (Twitch ou Kick não vinculada no jogo), para naquela conta e avisa.
// Ideia, regras e textos dos bônus do PokeIdle Deck (MIT, © 2026 Artur Bruno — ver PokeIdleDeck-LICENSE.txt).
// O registro fica neste computador (localStorage 'pim-lives-resgates-v1'), 7 dias.
(function () {
  'use strict';
  const L = window.__livesInterno;
  if (!L) return;
  const { el } = L;
  const $ = (sel, root = document) => root.querySelector(sel);

  // o nome de cada bônus nos canais: "Bônus +15% XP PokeIdle (1h)", "Bônus de +15% Capture Boost (1h)", "… Secret Lure (1h)"
  const BONUS = {
    xp: { nome: '+15% XP', palavra: '\\bxp\\b', custo: 300, custoKick: 200 },   // Wiki de 21/11/2026: o XP custa 200 na Kick
    captura: { nome: '+15% Captura', palavra: 'captur', custo: 500 },
    lure: { nome: '+15% Secret Lure', palavra: 'lure|shiny', custo: 1000 },
  };
  const SITE = { twitch: 'Twitch', kick: 'Kick' };
  const ESPERA_RECUSA = 30 * 60000;      // resgate recusado: tenta de novo naquele canal em 30 min
  const JANELA_DEVOLUCAO = 30 * 60000;   // saldo que sobe bem mais do que assistir dá, até 30 min depois do resgate, é devolução
  const fmt = (n) => Number(n).toLocaleString('pt-BR');
  const custoTxt = (b) => (b.custoKick ? `${fmt(b.custo)} na Twitch, ${fmt(b.custoKick)} na Kick` : fmt(b.custo));
  const dorme = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---------------- Registro dos resgates ----------------

  const KEY_REG = 'pim-lives-resgates-v1';
  const DIAS = 7, MAX_REG = 800;
  let reg = (() => { try { const v = JSON.parse(localStorage.getItem(KEY_REG)); return Array.isArray(v) ? v : []; } catch (_) { return []; } })();
  const podar = () => { const corte = Date.now() - DIAS * 864e5; reg = reg.filter((x) => x && x.em >= corte).slice(0, MAX_REG); };
  const salvarReg = () => { try { localStorage.setItem(KEY_REG, JSON.stringify(reg)); } catch (_) { /* sem armazenamento */ } };
  podar();
  function registrar(conta, site, canal, texto) {
    reg.unshift({ em: Date.now(), conta, site, canal, texto });
    podar(); salvarReg();
    if (abaVisivel()) { pintarRegistro(); pintarSituacao(); }
  }
  const abaVisivel = () => !$('.lv-cfg[data-aba="resgates"]').hidden;

  // ---------------- Chamada na página da live ----------------

  /** Roda window.__pimResgatar na página do chat do bloco (no máximo 40 s). */
  async function chamar(wv, pedido) {
    if (wv && wv.__escondida) { wv.__usado = Date.now(); if (!await pronta(wv)) return { erro: 'o chat do canal não abriu em 40 s' }; }
    if (!wv || !wv.__ready || wv.__morta) return Promise.resolve({ erro: 'a live ainda não carregou' });
    const js = `window.__pimResgatar ? window.__pimResgatar(${JSON.stringify(pedido)}) : ({ erro: 'a página ainda não está pronta' })`;
    return Promise.race([
      wv.executeJavaScript(js, true).catch((e) => ({ erro: `a página não respondeu (${String((e && e.message) || e).slice(0, 60)})` })),
      dorme(40000).then(() => ({ erro: 'a página não respondeu em 40 s' })),
    ]).then((r) => (r && typeof r === 'object' ? r : { erro: 'resposta estranha da página' }));
  }

  // ---------------- Canal que não está aberto em bloco ----------------

  // O saldo e os pacotes vêm da API do site com o nome do canal, então qualquer página logada do mesmo site serve para ler (e, na
  // Kick, para resgatar). O resgate da Twitch é clicando no chat do próprio canal: sem a live aberta, o app abre o chat dele numa
  // página escondida, que funciona com o canal offline (botão dos pontos e lista dos bônus vistos em 14/12/2026). Fecha sem uso em 5 min.
  const ESCONDIDAS = new Map();   // "conta:site:canal" -> webview
  function paginaEscondida(A, site, canal) {
    const k = `${A.i}:${site}:${canal}`;
    let wv = ESCONDIDAS.get(k);
    if (wv && !wv.__morta) return wv;
    if (wv) wv.remove();
    wv = document.createElement('webview');
    wv.setAttribute('partition', A.partition);
    wv.setAttribute('webpreferences', 'backgroundThrottling=no');
    wv.className = 'lv-escondida';
    Object.assign(wv, { __escondida: site, __ready: false, __usado: Date.now() });
    wv.addEventListener('dom-ready', () => { wv.__ready = true; try { wv.setAudioMuted(true); } catch (_) { /* ignora */ } });
    wv.addEventListener('render-process-gone', () => { wv.__morta = true; });
    wv.src = site === 'twitch' ? `https://www.twitch.tv/popout/${canal}/chat?popout=` : `https://kick.com/popout/${canal}/chat`;
    document.body.append(wv);
    ESCONDIDAS.set(k, wv);
    return wv;
  }
  setInterval(() => { for (const [k, wv] of ESCONDIDAS) if (Date.now() - wv.__usado > 5 * 60000) { wv.remove(); ESCONDIDAS.delete(k); } }, 60000);
  /** Espera a página escondida ter o __pimResgatar (e, na Twitch, o botão dos pontos, que o clique usa). */
  async function pronta(wv) {
    const teste = `typeof window.__pimResgatar === 'function'${wv.__escondida === 'twitch' ? ` && !!document.querySelector('[data-test-selector="copo-balance-string"]')` : ''}`;
    for (const fim = Date.now() + 40000; Date.now() < fim; await dorme(500)) {
      if (wv.__morta) return false;
      if (wv.__ready && await wv.executeJavaScript(teste).catch(() => false)) return true;
    }
    return false;
  }
  /** A página para ler ou resgatar num canal: o bloco dele, senão (para ler, ou na Kick) outra página do site, senão uma escondida. */
  function paginaDe(A, site, canal, clicar) {
    const vivas = [...A.tiles].map(([id, t]) => ({ e: L.findItem(A, id), wv: t.chat })).filter((x) => x.e && x.e.p === site && x.wv && x.wv.__ready && !x.wv.__morta);
    const propria = vivas.find((x) => x.e.i.channel === canal);
    if (propria) return propria.wv;
    if (!clicar || site === 'kick') {
      if (vivas.length) return vivas[0].wv;
      for (const [k, wv] of ESCONDIDAS) if (k.startsWith(`${A.i}:${site}:`) && !wv.__morta) return wv;
    }
    return paginaEscondida(A, site, canal);
  }

  // ---------------- O jogo somou? ----------------

  // O jogo soma as horas de 2 a 10 min depois do resgate (visto em 13/12/2026), não na hora. Depois de cada resgate, acompanha
  // o fim do bônus que o jogo informa e anota no registro quando as horas entraram, ou que não entraram em 20 min.
  const TIPO_JOGO = { xp: 'xp', captura: 'captura', lure: 'shiny' };
  const PRAZO_JOGO = 20 * 60000;
  const pendentes = new Map();   // conta:site:bônus -> { A, site, canal, k, base, horas, ate }
  function fimNoJogo(A, site, k) {
    const g = L.pokeidleDe(A), s = g && g[site === 'kick' ? 'kk' : 'tw'];
    return s && s.bonus ? { fim: Number(s.bonus[TIPO_JOGO[k]]) || 0, agora: Date.now() - (g.offset || 0) } : null;
  }
  function esperarJogo(A, site, canal, k, horas) {
    const j = fimNoJogo(A, site, k);
    if (!j) return;   // o app não sabe qual conta do jogo é esta (sem Twitch ligada): não dá para conferir
    const chave = `${A.i}:${site}:${k}`, p = pendentes.get(chave);
    if (p) { p.horas += horas; p.ate = Date.now() + PRAZO_JOGO; return; }
    pendentes.set(chave, { A, site, canal, k, base: Math.max(j.fim, j.agora), horas, desde: Date.now(), ate: Date.now() + PRAZO_JOGO });
  }
  /** Horas que o jogo já somou desde o primeiro resgate pendente. */
  const horasSomadas = (p, fim) => Math.max(0, fim - p.base) / 3600000;
  function conferirJogo() {
    for (const [chave, p] of pendentes) {
      const j = fimNoJogo(p.A, p.site, p.k);
      const somou = j ? horasSomadas(p, j.fim) : 0;
      const min = Math.max(1, Math.round((Date.now() - p.desde) / 60000));
      if (somou >= p.horas - 0.05) {
        registrar(p.A.i, p.site, p.canal, `o jogo somou ${p.horas === 1 ? "a" : "as"} ${p.horas} h de ${BONUS[p.k].nome} (${min} min depois)`);
        pendentes.delete(chave);
      } else if (Date.now() > p.ate) {
        registrar(p.A.i, p.site, p.canal, `o jogo somou ${Math.floor(somou)} de ${p.horas} h de ${BONUS[p.k].nome} em ${min} min; o resto não entrou`);
        L.avisoNaTela(`Lives · conta ${p.A.i + 1}: o jogo não somou tudo`, `Dos resgates de ${BONUS[p.k].nome}, entraram ${Math.floor(somou)} de ${p.horas} h. Veja Lives > Resgates.`);
        pendentes.delete(chave);
      }
    }
  }
  setInterval(() => { if (pendentes.size) conferirJogo(); }, 30000);
  // teste rápido do cálculo (base 10h, pedido 3 h, fim 13h -> 3 h)
  console.assert(horasSomadas({ base: 36e6 }, 36e6 + 3 * 3600000) === 3, 'horasSomadas');

  // ---------------- Resgate automático ----------------

  // a Kick vinculada na conta do PokeIdle desta conta das lives ('' se o jogo não informou): a página confere antes de gastar
  const kickVinculada = (A) => { const g = L.pokeidleDe(A); return (g && g.kk && g.kk.vinculado && g.kk.login) || ''; };

  // por conta das lives: em que site parou (pontos voltaram) e, por canal, a espera, o custo e o último resgate
  const EST = new Map();
  const estadoDe = (A) => { if (!EST.has(A.i)) EST.set(A.i, { parado: {}, canais: new Map(), varrido: {}, varrendo: {} }); return EST.get(A.i); };
  const canalDe = (est, site, canal) => {
    const k = `${site}:${canal}`;
    if (!est.canais.has(k)) est.canais.set(k, { retryAt: 0, custo: 0, ultimo: null, erro: '' });
    return est.canais.get(k);
  };

  /** Os pontos do último resgate neste canal voltaram? O streamer devolve quando a conta não está vinculada no jogo
   *  (a devolução traz o custo inteiro; a raid, o baú e o assistir dão bem menos em 2 min). Se sim, para o site da conta e devolve o motivo. */
  function devolveu(A, site, canal, c, pontos) {
    if (!c.ultimo || typeof pontos !== 'number' || Date.now() - c.ultimo.em >= JANELA_DEVOLUCAO || pontos < c.ultimo.depois + c.ultimo.custo * 0.9) return '';
    const motivo = `os pontos do resgate voltaram (a ${SITE[site]} está vinculada no jogo?); parei de resgatar na ${SITE[site]} desta conta`;
    estadoDe(A).parado[site] = motivo;
    c.ultimo = null;
    registrar(A.i, site, canal, `${motivo}. Saldo ${fmt(pontos)}. Use Retomar em Lives > Resgates para voltar.`);
    L.avisoNaTela(`Lives · conta ${A.i + 1}: resgate parado`, `Os pontos do resgate em ${canal} voltaram. Vincule a ${SITE[site]} no jogo e use Retomar em Lives > Resgates.`);
    return motivo;
  }

  /** Chamado depois de cada leitura do saldo (a cada 2 min). Devolve true se mudou o texto do bloco. */
  async function depoisDoSaldo(A, id, t, e) {
    const site = e.p, canal = e.i.channel;
    const b = BONUS[A.data.resgate[site]];
    if (!b) { const mudou = !!t.resgateTxt; t.resgateTxt = ''; return mudou; }
    const est = estadoDe(A), c = canalDe(est, site, canal);
    const texto = (s) => { const mudou = t.resgateTxt !== s; t.resgateTxt = s; if (mudou && abaVisivel()) pintarSituacao(); return mudou; };
    const min = A.data.resgateMin || 0;
    if (est.parado[site]) return texto(est.parado[site]);
    if (!L.comBonusNoJogo(site, canal)) return texto('este canal não está com as recompensas do PokeIdle ativas agora');
    // prioridade: primeiro os pontos que a conta já tem nos canais (varrer, abaixo), depois os novos desta live
    if (est.varrendo[site]) return texto(`gastando primeiro os pontos que a conta já tem nos canais (${est.varrendo[site]})`);
    if (!est.varrido[site]) return texto('esperando gastar primeiro os pontos que a conta já tem nos canais');
    if (site === 'twitch' && !t.account) return texto('a página da Twitch não está logada');
    if (t.pontos == null) return texto('esperando o saldo');
    // a conta do PokeIdle com a mesma Twitch não está vinculada: o resgate não viraria bônus
    if (site === 'twitch') { const g = L.pokeidleDe(A); if (g && g.tw && g.tw.vinculado === false) return texto('a Twitch desta conta não está vinculada no jogo'); }
    const devol = devolveu(A, site, canal, c, t.pontos);
    if (devol) return texto(devol);
    if (Date.now() < c.retryAt) return texto(`esperando para tentar de novo (${c.erro})`);
    // lê os pacotes do canal uma vez, sem gastar
    if (!c.opcoes) {
      const q = await chamar(t.chat, { canal, palavra: b.palavra, gastar: false });
      if (A.tiles.get(id) !== t) return false;
      const livres = (Array.isArray(q.opcoes) ? q.opcoes : []).filter((o) => !o.pausado && o.custo > 0);
      if (!livres.length) return texto(`não li os pacotes do ${b.nome} neste canal (${q.erro || 'nenhum disponível'})`);
      c.opcoes = livres;
    }
    // o maior pacote que o saldo paga agora (pedido de 13/12/2026: o maior, não o de 1 h). Esperar sempre pelo de 10 h travava
    // o resgate: 5.000 ou 10.000 pontos num canal leva dias (visto em 14/12/2026)
    const cabe = c.opcoes.filter((o) => t.pontos - o.custo >= min);
    if (!cabe.length) {
      const menor = c.opcoes.reduce((x, y) => (y.custo < x.custo ? y : x));
      return texto(`juntando pontos para o ${b.nome} de ${menor.horas} h (${fmt(t.pontos)} de ${fmt(menor.custo + min)}${min ? `, mantendo ${fmt(min)}` : ''})`);
    }
    const maior = cabe.reduce((x, y) => (y.horas > x.horas ? y : x));
    c.custo = maior.custo; c.horas = maior.horas;
    const r = await chamar(t.chat, { canal, palavra: b.palavra, horas: c.horas, gastar: true, vinculada: site === 'kick' ? kickVinculada(A) : '' });
    if (A.tiles.get(id) !== t) return false;
    if (r.outraConta) {
      const motivo = `${r.recusado}; parei de resgatar na Kick desta conta`;
      est.parado[site] = motivo;
      registrar(A.i, site, canal, `${motivo}. Entre na Kick certa em Lives > Contas e login e use Retomar.`);
      return texto(motivo);
    }
    if (r.custo) c.custo = r.custo;
    if (r.horas) c.horas = r.horas;
    if (!r.resgatou && !r.recusado && !r.pausado && typeof r.pontos === 'number' && r.custo && r.pontos < r.custo) {
      return texto(`juntando pontos para o ${b.nome} de ${r.horas || 1} h (${fmt(r.pontos)} de ${fmt(r.custo)})`);
    }
    if (r.resgatou) {
      c.horas = r.horas || 0;
      c.ultimo = { em: Date.now(), depois: r.pontos, custo: r.custo };
      c.erro = '';
      t.pontos = r.pontos;
      registrar(A.i, site, canal, `resgatou ${r.titulo} (${fmt(r.custo)} pontos; sobraram ${fmt(r.pontos)}); o jogo soma em alguns minutos`);
      esperarJogo(A, site, canal, A.data.resgate[site], r.horas || 1);
      L.toast(`Conta ${A.i + 1}: resgatou ${b.nome}${r.horas ? ` (${r.horas} h)` : ''} em ${canal}`);
      const hora = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      return texto(`resgatou ${b.nome}${r.horas ? ` de ${r.horas} h` : ''} às ${hora}`);
    }
    // recusa, pausa ou erro: espera 30 min naquele canal (o registro anota só quando o motivo muda)
    const motivo = r.recusado || (r.pausado ? 'o bônus está pausado no canal' : r.erro) || 'sem resposta';
    c.retryAt = Date.now() + ESPERA_RECUSA;
    c.opcoes = null;   // relê os pacotes na próxima (o canal pode ter mudado)
    if (motivo !== c.erro) registrar(A.i, site, canal, `o resgate de ${r.titulo || b.nome} não passou (${motivo}); tento de novo em 30 min`);
    c.erro = motivo;
    return texto(`não passou (${motivo}); tento de novo em 30 min`);
  }

  // Pontos que a conta já tem: antes de gastar os novos das lives abertas, passa por todos os canais com os bônus do PokeIdle
  // (no ar ou offline, pela mesma página do lote) e gasta o saldo de cada um, o maior pacote que cabe, até não caber mais.
  const REVARRER = 60 * 60000;   // shortcut: repassa a cada 1 h (canal fechado quase não ganha pontos); diminuir se pedirem
  let varrendo = false;
  async function varrer(A, site) {
    const est = estadoDe(A), k = A.data.resgate[site], b = BONUS[k], min = A.data.resgateMin || 0;
    const g = L.pokeidleDe(A);
    const canais = site === 'twitch' && g && g.tw && g.tw.vinculado === false ? []
      : L.canaisComBonus().filter((c) => c.p === site && L.comBonusNoJogo(site, c.canal));
    const vinculada = site === 'kick' ? kickVinculada(A) : '';
    try {
      for (const [n, { canal }] of canais.entries()) {
        est.varrendo[site] = `${n + 1} de ${canais.length}: ${canal}`;
        if (abaVisivel()) pintarSituacao();
        const c = canalDe(est, site, canal);
        for (let vez = 0; vez < 30; vez++) {
          if (A.data.resgate[site] !== k || est.parado[site] || mLote.dataset.ocupado) return;
          const q = await chamar(paginaDe(A, site, canal, true), { canal, palavra: b.palavra, gastar: false, vinculada });
          if (devolveu(A, site, canal, c, q.pontos)) return;
          const cabe = typeof q.pontos === 'number' ? (Array.isArray(q.opcoes) ? q.opcoes : []).filter((o) => !o.pausado && o.custo > 0 && q.pontos - o.custo >= min) : [];
          if (!cabe.length) break;
          const maior = cabe.reduce((x, y) => (y.horas > x.horas ? y : x));
          const r = await chamar(paginaDe(A, site, canal, true), { canal, palavra: b.palavra, horas: maior.horas, gastar: true, vinculada });
          if (r.outraConta) {
            est.parado[site] = `${r.recusado}; parei de resgatar na Kick desta conta`;
            registrar(A.i, site, canal, `${est.parado[site]}. Entre na Kick certa em Lives > Contas e login e use Retomar.`);
            return;
          }
          if (!r.resgatou) {
            registrar(A.i, site, canal, `pontos guardados: o resgate de ${r.titulo || b.nome} não passou (${r.recusado || (r.pausado ? 'o bônus está pausado no canal' : r.erro) || 'sem resposta'})`);
            break;
          }
          c.ultimo = { em: Date.now(), depois: r.pontos, custo: r.custo };   // a conferência abaixo (ou o bloco, se aberto) vê se voltaram
          registrar(A.i, site, canal, `pontos guardados: resgatou ${r.titulo} (${fmt(r.custo)} pontos; sobraram ${fmt(r.pontos)}); o jogo soma em alguns minutos`);
          esperarJogo(A, site, canal, k, r.horas || maior.horas);
          L.toast(`Conta ${A.i + 1}: resgatou ${b.nome}${r.horas ? ` (${r.horas} h)` : ''} em ${canal} com os pontos guardados`);
          await dorme(5000);   // como no lote: resgates seguidos entram todos no jogo
        }
      }
    } finally {
      delete est.varrendo[site];
      est.varrido[site] = Date.now();
      if (abaVisivel()) pintarSituacao();
    }
  }
  // um site de uma conta por vez, para não abrir páginas escondidas demais
  setInterval(async () => {
    if (varrendo || mLote.dataset.ocupado) return;
    for (const A of contasAtivas()) {
      for (const site of ['twitch', 'kick']) {
        const est = estadoDe(A);
        if (!BONUS[A.data.resgate[site]] || est.parado[site] || Date.now() - (est.varrido[site] || 0) < REVARRER) continue;
        varrendo = true;
        try { await varrer(A, site); } finally { varrendo = false; }
        return;
      }
    }
  }, 30000);

  // Depois da passada, os canais que não estão abertos em bloco não passam por depoisDoSaldo: a cada 2 min relê (só leitura)
  // o saldo de cada um com resgate recente e confere se os pontos voltaram, até fechar a janela de 30 min.
  let conferindo = false;
  setInterval(async () => {
    if (conferindo) return;
    conferindo = true;
    try {
      for (const A of contasAtivas()) {
        const est = EST.get(A.i);
        if (!est) continue;
        for (const [chave, c] of est.canais) {
          const [site, canal] = chave.split(':');
          if (!c.ultimo || est.parado[site] || Date.now() - c.ultimo.em >= JANELA_DEVOLUCAO) continue;
          const aberta = [...A.tiles.keys()].some((id) => { const e = L.findItem(A, id); return e && e.p === site && e.i.channel === canal; });
          if (aberta) continue;   // o bloco confere a cada leitura do saldo
          const r = await chamar(paginaDe(A, site, canal, false), { canal, palavra: BONUS.xp.palavra, gastar: false });
          devolveu(A, site, canal, c, r.pontos);
        }
      }
    } finally { conferindo = false; }
  }, 2 * 60000);

  /** Baú, raid e momento que a página clicou. */
  function evento(A, wv, ev) {
    const nomes = { bau: 'pegou o baú', raid: 'entrou na raid', momento: 'pegou o momento' };
    if (!ev || !nomes[ev.tipo]) return;
    for (const [id, t] of A.tiles) {
      if (t.chat !== wv && t.player !== wv) continue;
      const e = L.findItem(A, id);
      if (e) registrar(A.i, e.p, e.i.channel, nomes[ev.tipo]);
      return;
    }
  }

  // ---------------- Aba Resgates: bônus por conta e por site, saldo mínimo, situação e registro ----------------

  async function escolher(A, site, sel) {
    const novo = sel.value, antes = A.data.resgate[site];
    if (novo !== 'off' && antes === 'off') {
      const b = BONUS[novo];
      const ok = await window.pimConfirmar({
        titulo: `Resgatar sozinho na ${SITE[site]} da conta ${A.i + 1}?`,
        texto: `O app gasta os pontos do canal desta conta no ${b.nome} (${custoTxt(b)} pontos por hora), o maior pacote que o saldo paga na hora (10 h, 5 h, 3 h ou 1 h). Primeiro gasta os pontos que a conta já tem em cada canal com os bônus (no ar ou offline); depois, os novos das lives abertas, um por live a cada 2 min enquanto o saldo der; as horas somam no jogo. ` +
          'Só nos canais oficiais com as recompensas do PokeIdle ativas, com a live tocando. Se os pontos voltarem (site não vinculado no jogo), para e avisa. ' +
          (site === 'twitch' ? 'Na Twitch o resgate é feito clicando no chat; se não der certo, o motivo vai para o registro abaixo.' : ''),
        ok: 'Ligar o resgate', cancelar: 'Cancelar',
      });
      if (!ok) { sel.value = antes; return; }
    }
    A.data.resgate[site] = novo;
    retomar(A, site);   // escolher de novo volta a resgatar (inclusive depois de parar por devolução)
    L.persist();
    L.toast(novo === 'off' ? `Conta ${A.i + 1}: resgate na ${SITE[site]} desligado` : `Conta ${A.i + 1}: resgata ${BONUS[novo].nome} na ${SITE[site]}`);
  }
  function retomar(A, site) {
    const est = EST.get(A.i);
    if (!est) return;
    delete est.parado[site];
    delete est.varrido[site];   // ligar ou retomar passa de novo pelos pontos guardados antes dos novos
    for (const [k, c] of est.canais) if (k.startsWith(`${site}:`)) { c.ultimo = null; c.retryAt = 0; }
    pintarSituacao();
  }

  const linhas = new Map();   // conta -> célula da situação
  function pintarAba(tudo) {
    const contas = contasAtivas();
    if (tudo || linhas.size !== contas.length) {
      linhas.clear();
      $('#lv-res-linhas').replaceChildren(...contas.map((A) => {
        const sels = ['twitch', 'kick'].map((site) => {
          const sel = el('select', { 'aria-label': `Resgate automático na ${SITE[site]}, conta ${A.i + 1}` },
            el('option', { value: 'off', text: 'Desligado' }),
            ...Object.entries(BONUS).map(([k, b]) => el('option', { value: k, text: `${b.nome} (${fmt(site === 'kick' && b.custoKick ? b.custoKick : b.custo)}/h)` })));
          sel.value = A.data.resgate[site];
          sel.addEventListener('change', () => escolher(A, site, sel));
          return el('td', {}, sel);
        });
        const min = el('input', { type: 'number', min: '0', step: '100', class: 'lv-input lv-qtd', value: String(A.data.resgateMin || 0), 'aria-label': `Pontos a manter em cada canal, conta ${A.i + 1}` });
        min.addEventListener('change', () => {
          const v = Math.max(0, Math.min(1e7, Math.floor(Number(min.value) || 0)));
          min.value = String(v);
          A.data.resgateMin = v;
          L.persist();
        });
        const sit = el('td', { class: 'lv-res-sit' });
        linhas.set(A.i, sit);
        return el('tr', {}, el('th', { scope: 'row', text: `Conta ${A.i + 1}` }), ...sels, el('td', {}, min, el('span', { class: 'lv-muted', text: ' pontos' })), sit);
      }));
      pintarRegistro();
    }
    pintarSituacao();
    pintarCanais();
  }
  /** Por site ligado: parado (com Retomar) ou o que o bloco mais recente disse. */
  function pintarSituacao() {
    const ligados = [contasAtivas().some((A) => A.data.resgate.twitch !== 'off' || A.data.resgate.kick !== 'off') && 'resgate', $('#lv-bau').checked && 'baú da Twitch'].filter(Boolean);
    $('#lv-autom-titulo').textContent = `Automático: ${ligados.length ? `ligado (${ligados.join(' e ')})` : 'desligado'}`;
    for (const A of contasAtivas()) {
      const cel = linhas.get(A.i);
      if (!cel) continue;
      const est = EST.get(A.i);
      const partes = ['twitch', 'kick'].filter((site) => A.data.resgate[site] !== 'off').map((site) => {
        const parado = est && est.parado[site];
        if (parado) return el('div', { class: 'lv-erro' }, `${SITE[site]}: parado. `, el('button', { class: 'btn', type: 'button', text: 'Retomar', title: parado, onclick: () => retomar(A, site) }));
        const txt = [...A.tiles].map(([id, t]) => (L.findItem(A, id)?.p === site ? t.resgateTxt : '')).filter(Boolean);
        return el('div', { text: `${SITE[site]}: ${txt.length ? txt.join(' · ') : 'nenhuma live aberta deste site'}` });
      });
      const novo = partes.length ? partes : [el('span', { class: 'lv-muted', text: 'desligado' })];
      // mesmo motivo da lista de streamers: não troca o botão Retomar no meio do clique se nada mudou
      const assinatura = novo.map((n) => n.outerHTML).join('');
      if (cel.dataset.assinatura === assinatura) continue;
      cel.dataset.assinatura = assinatura;
      cel.replaceChildren(...novo);
    }
  }

  const contasAtivas = () => L.activeAccounts();

  // ---------------- Registro e lote, na aba Resgates ----------------

  // registro
  const regConta = el('select', { 'aria-label': 'Conta' });
  const regLista = el('div', { class: 'lv-reg-lista', role: 'log' });
  const regLimpar = el('button', { class: 'btn', type: 'button', text: 'Limpar' });
  $('#lv-reg').append(
    el('p', { class: 'lv-muted', text: `Cada resgate, baú, raid e momento, com a hora, a conta e o canal. O mais novo em cima; fica ${DIAS} dias, só neste computador.` }),
    el('div', { class: 'lv-acc-line' }, el('span', { text: 'Conta' }), regConta, el('span', { class: 'lv-spacer' }), regLimpar),
    regLista);
  function pintarRegistro() {
    const sel = regConta.value;
    regConta.replaceChildren(el('option', { value: 'todas', text: 'Todas as contas' }), ...contasAtivas().map((A) => el('option', { value: String(A.i), text: `Conta ${A.i + 1}` })));
    regConta.value = [...regConta.options].some((o) => o.value === sel) ? sel : 'todas';
    const linhas = reg.filter((x) => regConta.value === 'todas' || String(x.conta) === regConta.value);
    regLista.replaceChildren(...(linhas.length ? linhas.slice(0, 300).map((x) => {
      const d = new Date(x.em);
      const quando = `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
      return el('div', { class: 'lv-reg-item' }, el('b', { text: quando }), el('span', { text: `Conta ${x.conta + 1} · ${SITE[x.site] || x.site} · ${x.canal}: ${x.texto}` }));
    }) : [el('p', { class: 'lv-muted', text: 'Nada ainda. Os resgates, baús, raids e momentos aparecem aqui.' })]));
  }
  regConta.addEventListener('change', pintarRegistro);
  regLimpar.addEventListener('click', async () => {
    const qual = regConta.value === 'todas' ? 'todas as contas' : `a conta ${Number(regConta.value) + 1}`;
    if (!await window.pimConfirmar({ titulo: `Limpar o registro de ${qual}?`, texto: 'As linhas somem deste computador. Os resgates e o bônus no jogo não mudam.', ok: 'Limpar', cancelar: 'Cancelar', perigo: true })) return;
    reg = regConta.value === 'todas' ? [] : reg.filter((x) => String(x.conta) !== regConta.value);
    salvarReg(); pintarRegistro();
  });

  // lote: você escolhe as HORAS de cada bônus, e o app monta com o pacote que o jogo credita (ver opcoesDe)
  const MAX_HORAS = 300;
  /** O menor número de pacotes (não pausados) que soma exatamente as horas pedidas, do maior para o menor; null se não dá. */
  function montar(horas, opcoes) {
    const ok = (opcoes || []).filter((o) => !o.pausado && o.horas > 0 && o.custo > 0);
    if (!horas || !ok.length) return null;
    const melhor = Array(horas + 1).fill(null);
    melhor[0] = [];
    for (let h = 1; h <= horas; h++) {
      for (const o of ok) {
        const antes = o.horas <= h ? melhor[h - o.horas] : null;
        if (antes && (!melhor[h] || antes.length + 1 < melhor[h].length)) melhor[h] = [...antes, o];
      }
    }
    return melhor[horas] ? [...melhor[horas]].sort((a, b) => b.horas - a.horas) : null;
  }
  const custoDe = (plano) => (plano || []).reduce((s, o) => s + o.custo, 0);
  // as horas mais perto que os pacotes fecham (num canal só com o de 10 h: 10, 20, 30…)
  function sugestao(k, horas) {
    const ops = opcoesDe(k);
    let abaixo = 0, acima = 0;
    for (let h = horas - 1; h > 0; h--) if (montar(h, ops)) { abaixo = h; break; }
    for (let h = horas + 1; h <= Math.min(MAX_HORAS, horas + 20); h++) if (montar(h, ops)) { acima = h; break; }
    const opcoes = [abaixo, acima].filter(Boolean).map((h) => `${h} h`);
    return opcoes.length ? `: use ${opcoes.join(' ou ')}` : '';
  }
  const textoPlano = (plano) => [...new Set(plano.map((o) => o.horas))].map((h) => `${plano.filter((o) => o.horas === h).length} × ${h} h`).join(' + ');

  const loteConta = el('select', { 'aria-label': 'Conta das lives' });
  const loteSite = el('select', { 'aria-label': 'Site' }, ...Object.entries(SITE).map(([p, nome]) => el('option', { value: p, text: nome })));
  const loteCanal = el('select', { 'aria-label': 'Canal' });
  const loteSaldo = el('b', { class: 'lv-num', text: '–' });
  const loteAviso = el('p', { class: 'lv-erro', role: 'status', hidden: true });
  const loteLer = el('button', { class: 'btn lv-icone', type: 'button', title: 'Ler o saldo de novo', 'aria-label': 'Ler o saldo de novo', onclick: () => lerLote() }, el('i', { class: 'ic ic-refresh', 'aria-hidden': 'true' }));
  const loteHoras = {};
  const loteInfo = {};
  const passo = (k) => opcoesDe(k).find((o) => !o.pausado)?.horas || 1;
  function somar(k, d) {
    loteHoras[k].value = String(Math.max(0, Math.min(MAX_HORAS, (Math.floor(Number(loteHoras[k].value)) || 0) + d * passo(k))));
    pintarTotal();
  }
  const loteLinhas = Object.entries(BONUS).map(([k, b]) => {
    loteHoras[k] = el('input', { type: 'number', min: '0', max: String(MAX_HORAS), step: '1', value: '0', class: 'lv-num', 'aria-label': `Horas de ${b.nome}` });
    loteHoras[k].addEventListener('input', pintarTotal);
    const pacotesEl = el('small', { text: '' });
    const custoEl = el('b', { class: 'lv-num', text: '' });
    const planoEl = el('small', { text: '' });
    const menos = el('button', { type: 'button', text: '−', 'aria-label': `Menos horas de ${b.nome}`, onclick: () => somar(k, -1) });
    const mais = el('button', { type: 'button', text: '+', 'aria-label': `Mais horas de ${b.nome}`, onclick: () => somar(k, 1) });
    const max = el('button', { class: 'btn', type: 'button', text: 'máx.', title: `O máximo de horas de ${b.nome} que o saldo paga, depois dos outros bônus escolhidos`, onclick: () => maximo(k) });
    loteInfo[k] = { pacotesEl, custoEl, planoEl, max, menos, mais, info: null };
    return el('div', { class: 'lv-lote-linha' },
      el('div', { class: 'lv-lote-nome' }, el('b', { text: b.nome }), pacotesEl),
      el('span', { class: 'lv-passo' }, menos, loteHoras[k], mais), max,
      el('div', { class: 'lv-lote-custo' }, custoEl, planoEl));
  });
  const loteBarra = el('i', {});
  const loteTotal = el('p', { text: '' });
  const loteStatus = el('p', { class: 'lv-muted', role: 'status', text: '' });
  const loteIr = el('button', { class: 'btn pr', type: 'button', text: 'Resgatar' });
  const mLote = $('#lv-lote');
  mLote.append(
    el('h2', { text: 'Resgatar horas de bônus' }),
    el('div', { class: 'lv-lote-topo' }, el('label', {}, 'Conta', loteConta), el('label', {}, 'Site', loteSite), el('label', {}, 'Canal', loteCanal),
      el('span', { class: 'lv-lote-saldo' }, loteSaldo, 'pontos neste canal'), loteLer),
    loteAviso,
    el('div', { class: 'lv-lote-caixa' }, ...loteLinhas,
      el('div', { class: 'lv-lote-total' }, el('div', { class: 'lv-lote-barra', 'aria-hidden': 'true' }, loteBarra),
        el('div', { class: 'lv-lote-acao' }, loteTotal, loteIr), loteStatus)),
    el('p', { class: 'lv-muted', text: 'Um resgate por vez, com 5 s entre eles; para no primeiro que não passar. Usa os maiores pacotes primeiro (10, 5, 3 h) e completa com os menores. Resgate não tem volta.' }));
  let saldoLote = null, parar = false;
  // canal sem bloco aberto ("of:site:canal"): o mesmo formato de um bloco, com a página escolhida na hora de cada chamada
  const FORA = new Map();
  function fora(A, p, channel) {
    const k = `${A.i}:${p}:${channel}`;
    if (!FORA.has(k)) FORA.set(k, { A, e: { p, i: { channel, id: `of:${p}:${channel}` } }, t: { get chat() { return paginaDe(A, p, channel, true); } } });
    return FORA.get(k);
  }
  const tileDoLote = () => {
    const A = L.AC[Number(loteConta.value)];
    if (!A) return null;
    const v = loteCanal.value;
    if (v.startsWith('of:')) { const [, p, channel] = v.split(':'); return SITE[p] && channel ? fora(A, p, channel) : null; }
    const t = A.tiles.get(v);
    const e = t && L.findItem(A, v);
    return t && e ? { A, t, e } : null;
  };
  let lidas = '';      // as contas e lives que estão nas listas: só refaz quando mudam
  let abrirCom = null; // { conta, site, id, pac }: o "Resgatar" de um bloco ou de uma linha dos pontos
  function pintarCanais() {
    if (mLote.dataset.ocupado || !abaVisivel()) return;
    const contas = contasAtivas();
    if (abrirCom) loteConta.value = '';
    const conta = String(abrirCom ? abrirCom.conta : contas.some((A) => String(A.i) === loteConta.value) ? loteConta.value : L.current().i);
    const A = L.AC[Number(conta)];
    if (abrirCom) loteSite.value = abrirCom.site;
    const site = loteSite.value;   // só os canais de um site por vez
    const abertas = [...A.tiles.keys()].map((id) => L.findItem(A, id)).filter((e) => e && e.p === site)
      .sort((x, y) => Number(L.comBonusNoJogo(y.p, y.i.channel)) - Number(L.comBonusNoJogo(x.p, x.i.channel)));
    // os outros canais com os bônus do PokeIdle, no ar ou offline, que não estão abertos nesta conta
    const outros = L.canaisComBonus().filter((c) => c.p === site && !abertas.some((e) => e.p === c.p && e.i.channel === c.canal))
      .sort((x, y) => Number(y.aoVivo) - Number(x.aoVivo) || x.canal.localeCompare(y.canal));
    const chave = JSON.stringify([contas.map((c) => c.i), conta, site, abertas.map((e) => [e.i.id, L.comBonusNoJogo(e.p, e.i.channel)]), outros]);
    pintarTodos(conta);
    if (chave === lidas && !abrirCom) return;
    lidas = chave;
    const live = abrirCom ? abrirCom.id : loteCanal.value;
    loteConta.replaceChildren(...contas.map((c) => el('option', { value: String(c.i), text: `Conta ${c.i + 1}` })));
    loteConta.value = conta;
    loteCanal.replaceChildren(
      el('optgroup', { label: 'Lives abertas' }, ...(abertas.length ? abertas.map((e) => el('option', { value: e.i.id,
        text: `${e.i.channel}${L.comBonusNoJogo(e.p, e.i.channel) ? '' : ' · sem bônus'}` })) : [el('option', { value: '', disabled: true, text: 'nenhuma live aberta' })])),
      ...(outros.length ? [el('optgroup', { label: 'Outros canais com bônus' }, ...outros.map((c) => el('option', { value: `of:${c.p}:${c.canal}`,
        text: `${c.canal} · ${c.aoVivo ? 'no ar' : 'offline'}` })))] : []));
    if ([...loteCanal.options].some((o) => o.value === live && !o.disabled)) loteCanal.value = live;
    else if (loteCanal.selectedOptions[0]?.disabled) loteCanal.value = loteCanal.querySelector('option:not([disabled])')?.value || '';
    lerLote();
  }
  /** O "Resgatar" de um bloco: abre a aba já com a conta, a live e o bônus que o saldo paga. Quem gasta é o botão daqui. */
  function abrirLote(A, id, pac) {
    const e = L.findItem(A, id);
    if (e && !mLote.dataset.ocupado) abrirCom = { conta: A.i, site: e.p, id, pac };
    L.abrirAbaLives('resgates');
    pintarCanais();
  }
  // as mesmas travas do resgate automático: sem elas os pontos saem da live e o jogo não dá as horas
  function semBonus(x) {
    if (!L.comBonusNoJogo(x.e.p, x.e.i.channel)) return 'o jogo não está contando este canal agora (recompensas do PokeIdle não ativas)';
    if (x.e.p === 'twitch') { const g = L.pokeidleDe(x.A); if (g && g.tw && g.tw.vinculado === false) return 'a Twitch desta conta não está vinculada no jogo'; }
    return '';
  }
  // todos os pacotes do canal: montar() usa os maiores primeiro (pedido do usuário em 13/12/2026)
  const opcoesDe = (k) => { const i = loteInfo[k].info; return i && Array.isArray(i.opcoes) ? i.opcoes : []; };
  const disponivel = (k) => opcoesDe(k).some((o) => !o.pausado);
  let leitura = 0;
  const avisar = (txt, erro) => { loteAviso.hidden = !txt; loteAviso.textContent = txt; loteAviso.className = erro ? 'lv-erro' : 'lv-muted'; };
  function travar(k, sim) { for (const x of [loteHoras[k], loteInfo[k].max, loteInfo[k].menos, loteInfo[k].mais]) x.disabled = sim; }
  async function lerLote() {
    if (mLote.dataset.ocupado) return;
    const vez = ++leitura;
    const escolha = abrirCom;
    abrirCom = null;
    saldoLote = null;
    loteSaldo.textContent = '–';
    for (const k of Object.keys(BONUS)) { loteInfo[k].info = null; loteInfo[k].pacotesEl.textContent = ''; loteHoras[k].value = '0'; travar(k, true); }
    const x = tileDoLote();
    pintarTotal();
    if (!x) { avisar('Escolha um canal.', true); return; }
    avisar('Lendo o saldo e os bônus do canal…');
    let erro = '';
    for (const [k, b] of Object.entries(BONUS)) {
      const r = await chamar(x.t.chat, { canal: x.e.i.channel, palavra: b.palavra, gastar: false, vinculada: x.e.p === 'kick' ? kickVinculada(x.A) : '' });
      if (vez !== leitura || tileDoLote()?.t !== x.t) return;
      loteInfo[k].info = r;
      if (r.outraConta) erro = `a Kick logada nesta conta das lives é ${r.outraConta}, mas a vinculada no jogo é ${kickVinculada(x.A)}`;
      if (r.erro && !Array.isArray(r.opcoes)) erro = r.erro;
      if (typeof r.pontos === 'number') saldoLote = r.pontos;
      const ops = opcoesDe(k);
      const livres = ops.filter((o) => !o.pausado);
      loteInfo[k].pacotesEl.textContent = livres.length ? `${fmt(livres[0].custo / livres[0].horas)} pontos por hora · pacotes de ${livres.map((o) => o.horas).join(', ')} h`
        : ops.length ? 'pausado no canal' : 'não tem neste canal';
      travar(k, !livres.length);
      loteHoras[k].step = String(passo(k));
    }
    loteSaldo.textContent = saldoLote == null ? '–' : fmt(saldoLote);
    const motivo = semBonus(x) || (/vinculada no jogo é/.test(erro) ? erro : '');
    if (motivo) avisar(`Resgate bloqueado: ${motivo}.`, true);
    else if (saldoLote == null) avisar(`Não consegui ler o saldo desta conta${erro ? ` (${erro})` : ''}. Ela entrou no site?`, true);
    else avisar('');
    const alvo = escolha && escolha.pac && Object.keys(BONUS).find((k) => BONUS[k].nome === escolha.pac.nome);
    if (alvo && disponivel(alvo)) loteHoras[alvo].value = String(passo(alvo));
    pintarTotal();
  }
  /** Cada bônus escolhido, com o plano de pacotes (ou o motivo de não dar). */
  function pedido() {
    return Object.keys(BONUS).map((k) => {
      const horas = Math.max(0, Math.min(MAX_HORAS, Math.floor(Number(loteHoras[k].value) || 0)));
      const plano = horas && disponivel(k) ? montar(horas, opcoesDe(k)) : null;
      return { k, horas, plano, custo: custoDe(plano) };
    }).filter((p) => p.horas > 0 && !loteHoras[p.k].disabled);
  }
  // o máximo de horas deste bônus que o saldo paga, depois dos outros já escolhidos
  function maximo(k) {
    if (saldoLote == null || !disponivel(k)) return;
    const outros = pedido().filter((p) => p.k !== k).reduce((s, p) => s + p.custo, 0);
    const livres = opcoesDe(k).filter((o) => !o.pausado);
    const porHora = Math.min(...livres.map((o) => o.custo / o.horas));
    let h = Math.min(MAX_HORAS, Math.floor(Math.max(0, saldoLote - outros) / porHora));
    while (h > 0 && (!montar(h, livres) || custoDe(montar(h, livres)) > saldoLote - outros)) h--;
    loteHoras[k].value = String(h);
    pintarTotal();
  }
  function pintarTotal() {
    if (mLote.dataset.ocupado) return;
    const p = pedido();
    for (const k of Object.keys(BONUS)) {
      const y = p.find((x) => x.k === k);
      const i = loteInfo[k];
      i.custoEl.textContent = y && y.plano ? fmt(y.custo) : '';
      i.planoEl.textContent = !y ? '' : y.plano ? textoPlano(y.plano) : `não fecha ${y.horas} h${sugestao(y.k, y.horas)}`;
      i.planoEl.classList.toggle('lv-erro', !!y && !y.plano);
    }
    const ok = p.filter((y) => y.plano);
    const n = ok.reduce((s, y) => s + y.plano.length, 0), custo = ok.reduce((s, y) => s + y.custo, 0), horas = ok.reduce((s, y) => s + y.horas, 0);
    const falta = saldoLote != null && custo > saldoLote;
    const impossivel = p.some((y) => !y.plano);
    loteBarra.style.width = saldoLote ? `${Math.min(100, (custo / saldoLote) * 100)}%` : '0';
    loteBarra.classList.toggle('demais', falta);
    loteTotal.classList.toggle('demais', falta);
    loteTotal.textContent = !n ? 'Escolha as horas de cada bônus.' : falta ? `Custa ${fmt(custo)} pontos. Faltam ${fmt(custo - saldoLote)}.`
      : `${n} ${n === 1 ? 'resgate' : 'resgates'}, ${fmt(custo)} pontos. Sobram ${fmt(saldoLote - custo)}.`;
    loteIr.textContent = n ? `Resgatar ${horas} h` : 'Resgatar';
    const x = tileDoLote();
    loteIr.disabled = !n || falta || impossivel || saldoLote == null || !x || !!semBonus(x);
  }
  /** Resgatando: tudo travado, e o botão vira "Parar". */
  function ocupar(sim) {
    if (sim) mLote.dataset.ocupado = '1'; else delete mLote.dataset.ocupado;
    for (const x of [loteConta, loteSite, loteCanal, loteLer]) x.disabled = sim;
    if (sim) for (const k of Object.keys(BONUS)) travar(k, true);
    loteIr.classList.toggle('pr', !sim);
    loteIr.classList.toggle('perigo', sim);
    loteIr.disabled = false;
    if (sim) loteIr.textContent = 'Parar';
  }
  loteConta.addEventListener('change', pintarCanais);
  loteSite.addEventListener('change', pintarCanais);
  loteCanal.addEventListener('change', () => lerLote());
  loteIr.addEventListener('click', async () => {
    if (mLote.dataset.ocupado) { parar = true; loteIr.disabled = true; loteIr.textContent = 'Parando…'; return; }
    const x = tileDoLote();
    const p = pedido();
    if (!x || !p.length || p.some((y) => !y.plano) || semBonus(x)) return;
    const n = p.reduce((s, y) => s + y.plano.length, 0), custo = p.reduce((s, y) => s + y.custo, 0);
    const lista = p.map((y) => `${BONUS[y.k].nome}: ${y.horas} h (${textoPlano(y.plano)})`).join('; ');
    if (!await window.pimConfirmar({ titulo: `Gastar ${fmt(custo)} pontos da conta ${x.A.i + 1}?`, texto: `${lista}, em ${x.e.i.channel} (${SITE[x.e.p]}). ${n === 1 ? 'É 1 resgate' : `São ${n} resgates, um por vez`}. Não tem volta.`, ok: `Resgatar ${n}`, cancelar: 'Cancelar', perigo: true })) return;
    if (mLote.dataset.ocupado) return;
    parar = false;
    ocupar(true);
    let feitos = 0, horasFeitas = 0, falha = '';
    fora: for (const y of p) {
      for (const pac of y.plano) {
        if (parar) { falha = 'parado por você'; break fora; }
        if (semBonus(x)) { falha = semBonus(x); break fora; }
        loteStatus.textContent = `Resgatando ${feitos + 1} de ${n} (${BONUS[y.k].nome}, ${pac.horas} h)…`;
        const r = await chamar(x.t.chat, { canal: x.e.i.channel, palavra: BONUS[y.k].palavra, horas: pac.horas, gastar: true, vinculada: x.e.p === 'kick' ? kickVinculada(x.A) : '' });
        if (!r.resgatou) {
          falha = r.recusado || (r.pausado ? 'o pacote está pausado no canal' : r.erro) || (typeof r.pontos === 'number' && r.custo && r.pontos < r.custo ? 'o saldo acabou' : 'sem resposta');
          registrar(x.A.i, x.e.p, x.e.i.channel, `lote: o resgate de ${r.titulo || `${BONUS[y.k].nome} (${pac.horas} h)`} não passou (${falha})`);
          break fora;
        }
        feitos++;
        horasFeitas += pac.horas;
        registrar(x.A.i, x.e.p, x.e.i.channel, `lote: resgatou ${r.titulo} (${fmt(r.custo)} pontos; sobraram ${fmt(r.pontos)})`);
        esperarJogo(x.A, x.e.p, x.e.i.channel, y.k, r.horas || pac.horas);
        await dorme(5000);   // resgates seguidos entram todos no jogo, um a um (2 resgates 6 s apartados em 13/12/2026: ambos somaram)
      }
    }
    ocupar(false);
    loteStatus.textContent = falha ? `Resgatou ${feitos} de ${n} (${horasFeitas} h). Parou: ${falha}.` : `Pronto: ${feitos} ${feitos === 1 ? 'resgate' : 'resgates'}, ${horasFeitas} h. O jogo soma as horas em 2 a 10 min; o registro avisa quando entrarem.`;
    await lerLote();
  });

  // ---------------- Pontos em todos os canais (no ar ou offline) ----------------

  // Lê o saldo da conta em cada canal oficial com os bônus ativos, um por vez, só leitura, com a Twitch e a Kick em quadros separados. "Resgatar" leva o canal para o lote, acima.
  const todos = new Map();   // "conta:site:canal" -> { pontos, erro }
  const todosLer = el('button', { class: 'btn', type: 'button', text: 'Ler todos os pontos', onclick: () => lerTodos() });
  const todosStatus = el('span', { class: 'lv-muted', role: 'status', text: '' });
  const grupos = Object.entries(SITE).map(([p, nome]) => {
    const total = el('span', { class: 'lv-muted', text: '' });
    const ler = el('button', { class: 'btn', type: 'button', text: `Ler só a ${nome}`, onclick: () => lerTodos(p) });
    const corpo = el('tbody', {});
    const caixa = el('section', { class: 'lv-cfg-card', 'aria-label': `Pontos na ${nome}` },
      el('div', { class: 'lv-acc-line' }, el('h3', { text: nome }), total, el('span', { class: 'lv-spacer' }), ler),
      el('table', { class: 'lv-res-tab' }, el('thead', {}, el('tr', {}, ...['Canal', 'Agora', 'Pontos', ''].map((t) => el('th', { scope: 'col', text: t })))), corpo));
    return { p, total, ler, corpo, caixa };
  });
  $('#lv-todos').append(
    el('p', { class: 'lv-muted', text: 'O saldo desta conta (a escolhida no resgate, acima) em cada canal com os bônus do PokeIdle, inclusive os offline. Só lê; o resgate é no botão de cada linha.' }),
    el('div', { class: 'lv-acc-line' }, todosLer, todosStatus),
    el('div', { class: 'lv-cfg-cols lv-pontos' }, ...grupos.map((g) => g.caixa)));
  let lendoTodos = false;
  function pintarTodos(conta = loteConta.value) {
    const A = L.AC[Number(conta)];
    if (!A) return;
    const lista = L.canaisComBonus().map((c) => ({ ...c, r: todos.get(`${A.i}:${c.p}:${c.canal}`) }))
      .sort((x, y) => ((y.r && y.r.pontos) || -1) - ((x.r && x.r.pontos) || -1) || Number(y.aoVivo) - Number(x.aoVivo) || x.canal.localeCompare(y.canal));
    if (!lendoTodos) todosStatus.textContent = '';
    for (const g of grupos) pintarGrupo(A, g, lista.filter((x) => x.p === g.p), lista.length > 0);
  }
  function pintarGrupo(A, { p, total, corpo }, linhas, informou) {
    const lidos = linhas.filter((x) => x.r && typeof x.r.pontos === 'number');
    total.textContent = lidos.length ? `${fmt(lidos.reduce((s, x) => s + x.r.pontos, 0))} pontos` : '';
    trocar(corpo, String(A.i), linhas.length ? linhas.map((x) => el('tr', {},
      el('th', { scope: 'row', text: x.canal }), el('td', { text: x.aoVivo ? 'no ar' : 'offline' }),
      el('td', { class: 'lv-num', text: !x.r ? '–' : typeof x.r.pontos === 'number' ? fmt(x.r.pontos) : '', title: x.r && x.r.erro ? x.r.erro : null },
        x.r && typeof x.r.pontos !== 'number' ? el('span', { class: 'lv-erro', text: 'não li' }) : null),
      el('td', {}, el('button', { class: 'btn', type: 'button', text: 'Resgatar', disabled: !!mLote.dataset.ocupado, onclick: () => levarAoLote(A, x) }))))
      : [el('tr', {}, el('td', { colspan: '4', class: 'lv-muted', text: informou ? `Nenhum canal da ${SITE[p]} com os bônus agora.` : 'O jogo ainda não informou os canais oficiais. Abra uma conta do PokeIdle.' }))]);
  }
  // não troca a tabela à toa (o clique no botão no meio da troca se perde)
  function trocar(box, chave, nos) { const s = chave + nos.map((n) => n.outerHTML).join(''); if (box.dataset.assinatura === s) return; box.dataset.assinatura = s; box.replaceChildren(...nos); }
  function levarAoLote(A, x) {
    if (mLote.dataset.ocupado) return;
    const aberta = [...A.tiles.keys()].find((id) => { const e = L.findItem(A, id); return e && e.p === x.p && e.i.channel === x.canal; });
    abrirCom = { conta: A.i, site: x.p, id: aberta || `of:${x.p}:${x.canal}`, pac: null };
    pintarCanais();
    mLote.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  /** Lê os saldos da conta escolhida: de um site só, ou dos dois. */
  async function lerTodos(site) {
    const A = L.AC[Number(loteConta.value)];
    if (!A || lendoTodos) return;
    const botoes = [todosLer, ...grupos.map((g) => g.ler)];
    lendoTodos = true; for (const b of botoes) b.disabled = true;
    const lista = L.canaisComBonus().filter((c) => !site || c.p === site);
    for (const [n, c] of lista.entries()) {
      todosStatus.textContent = `Lendo ${n + 1} de ${lista.length} (${c.canal}, ${SITE[c.p]})…`;
      const r = await chamar(paginaDe(A, c.p, c.canal, false), { canal: c.canal, palavra: BONUS.xp.palavra, gastar: false });
      todos.set(`${A.i}:${c.p}:${c.canal}`, typeof r.pontos === 'number' ? { pontos: r.pontos } : { erro: r.erro || 'sem resposta' });
      pintarTodos();
    }
    lendoTodos = false; for (const b of botoes) b.disabled = false;
    pintarTodos();
  }

  // O pacote mais barato do canal entre os três bônus do PokeIdle (para o selo "· resgate" do bloco): lido na página da live, só leitura,
  // e guardado por canal por 30 min. { custo, horas, nome } ou { custo: 0 } quando o canal não tem os bônus do PokeIdle; null sem leitura.
  const PACOTE_MIN_MS = 30 * 60000;
  const pacoteMin = new Map();   // "site:canal" -> { em, valor }
  async function pacoteMaisBarato(t, e) {
    const k = `${e.p}:${e.i.channel}`;
    const guardado = pacoteMin.get(k);
    if (guardado && Date.now() - guardado.em < PACOTE_MIN_MS) return guardado.valor;
    let melhor = null, leu = false;
    for (const b of Object.values(BONUS)) {
      const r = await chamar(t.chat, { canal: e.i.channel, palavra: b.palavra, gastar: false });
      if (!Array.isArray(r.opcoes) && !/não tem/.test(r.erro || '')) continue;   // a página não respondeu: tenta na próxima leitura
      leu = true;
      for (const o of r.opcoes || []) if (!o.pausado && (!melhor || o.custo < melhor.custo)) melhor = { custo: o.custo, horas: o.horas, nome: b.nome };
    }
    if (!leu) return guardado ? guardado.valor : null;
    const valor = melhor || { custo: 0 };
    pacoteMin.set(k, { em: Date.now(), valor });
    return valor;
  }

  window.livesResgate = { depoisDoSaldo, evento, registrar, pacoteMaisBarato, pintarAba, abrirLote };
  L.renderLoginRows();
})();
