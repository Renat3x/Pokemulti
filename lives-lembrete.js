// Lembrete de falar no chat (aba Lives; desligado de fábrica): de tempos em tempos o bloco avisa que você não fala naquele chat e
// mostra os seus emojis. Só na Kick: a Twitch trata mensagem vinda do app como robô. O app NUNCA manda mensagem sozinho: cada mensagem é um clique seu, num chat só, com a conta daquele bloco.
// O relógio de cada chat fica só na memória; os ajustes ficam em 'pim-lives-v1' (S.lembrete, em lives.js).
// Aqui fica também o botão Seguir dos blocos (Twitch e Kick), que aparece quando a conta não segue o canal.
(function () {
  'use strict';
  const L = window.__livesInterno;
  const { el } = L;
  const cfg = L.lembrete;
  const falouEm = new Map();   // conta:site:canal -> { desde, avisado }; sobrevive ao bloco ser refeito
  const chave = (A, e) => `${A.i}:${e.p}:${e.i.channel}`;
  const zerar = (A, e) => falouEm.set(chave(A, e), { desde: Date.now(), avisado: false });

  const semLogin = (A, t, e) => (e.p === 'twitch' ? t.account === null : !L.loginOf(A.i).kick);

  // Imagens dos emotes: a própria página da live procura pelo nome e devolve a imagem pronta (a interface não acessa a internet).
  // Ficam só na memória. Sem imagem (nome errado, emote de outro canal), o botão mostra o nome.
  const imagens = new Map();    // site:nome -> imagem (o emote é o mesmo em todos os canais do site)
  const tentarEm = new Map();   // site:canal:nome -> quando procurar de novo o que não veio
  const chaveImg = (e, nome) => `${e.p}:${nome}`;
  const chaveBusca = (e, nome) => `${e.p}:${e.i.channel}:${nome}`;
  const ehEmote = (x) => !/\p{Extended_Pictographic}/u.test(x);
  const imagemDe = (e, nome) => imagens.get(chaveImg(e, nome));
  async function buscarImagens(A, id, t, e, nomes) {
    const agora = Date.now(), wv = t.chat;
    const faltam = nomes.filter((x) => ehEmote(x) && !imagemDe(e, x) && !(tentarEm.get(chaveBusca(e, x)) > agora));
    if (!faltam.length || !wv || !wv.__ready || wv.__morta) return;
    for (const x of faltam) tentarEm.set(chaveBusca(e, x), agora + 5 * 60000);
    let r = null;
    try { r = await wv.executeJavaScript(`window.__pimImagens ? window.__pimImagens(${JSON.stringify(e.i.channel)}, ${JSON.stringify(faltam)}) : null`); } catch (_) { /* tenta de novo depois */ }
    let veio = false;
    for (const x of faltam) {
      const src = r && r[x];
      if (typeof src === 'string' && /^data:image\/(png|gif|webp|jpeg|avif);base64,[A-Za-z0-9+/=]+$/.test(src)) { imagens.set(chaveImg(e, x), src); veio = true; }
    }
    if (veio) for (const B of L.activeAccounts()) for (const k of B.tiles.keys()) pintar(B, k);
  }

  // Quem pode falar no chat (só seguidores, só inscritos) e se a conta segue o canal: conferido a cada 5 min e antes de cada envio
  async function lerRegras(A, id, t, e, agora) {
    const wv = t.chat;
    if (!wv || !wv.__ready || wv.__morta || (!agora && t.regrasEm > Date.now() - 5 * 60000)) return;
    t.regrasEm = Date.now();
    let r = null;
    try { r = await wv.executeJavaScript(`window.__pimRegrasChat ? window.__pimRegrasChat(${JSON.stringify(e.i.channel)}) : null`); } catch (_) { /* página trocando */ }
    if (r) t.regras = r; else if (!agora) t.regrasEm = Date.now() - 4 * 60000;   // sem resposta: tenta de novo em 1 min
    pintar(A, id);
  }
  // Na Twitch nada é perguntado ao site: a página do canal já mostra o botão de seguir ou o de deixar de seguir
  const SEGUE_TWITCH = (canal) => `(() => { if (location.pathname.toLowerCase().split('/')[1] !== ${JSON.stringify(canal.toLowerCase())}) return null;
    return document.querySelector('[data-a-target="unfollow-button"]') ? true : document.querySelector('[data-a-target="follow-button"]') ? false : null; })()`;
  async function verTwitch(A, id, t, e) {
    const wv = t.player;
    if (t.segue || !wv.__ready || wv.__morta || t.segueEm > Date.now() - 10000) return;
    t.segueEm = Date.now();
    let r = null;
    try { r = await wv.executeJavaScript(SEGUE_TWITCH(e.i.channel)); } catch (_) { /* página trocando */ }
    t.segue = r;
    botaoSeguir(A, t, e);
  }
  function botaoSeguir(A, t, e) {
    const nao = !semLogin(A, t, e) && (e.p === 'twitch' ? t.segue === false : !!t.regras && t.regras.segue === false);
    t.seguirBtn.hidden = !nao;
    t.seguirBtn.disabled = !!t.seguindo;
  }
  /** Clique no Seguir. Kick: segue na hora. Twitch (ou se a Kick recusar): abre o canal numa janela com esta conta, e você segue lá. */
  async function seguir(A, id) {
    const t = A.tiles.get(id), e = L.findItem(A, id);
    if (!t || !e || t.seguindo) return;
    t.seguindo = true;
    botaoSeguir(A, t, e);
    const canal = e.i.channel;
    let ok = false;
    const conferirKick = async () => { await lerRegras(A, id, t, e, true); return !!t.regras && t.regras.segue === true; };
    if (e.p === 'kick' && t.chat.__ready && !t.chat.__morta) {
      try { await t.chat.executeJavaScript(`window.__pimSeguir ? window.__pimSeguir(${JSON.stringify(canal)}) : false`, true); } catch (_) { /* página trocando */ }
      ok = await conferirKick();
    }
    if (!ok) {
      L.toast(`Clique em Seguir na janela de ${canal} que abriu`);
      const viu = await window.api.livesAbrirCanal(e.p, canal, A.i);
      ok = e.p === 'kick' ? await conferirKick() : viu === true;
      if (e.p === 'twitch' && ok) t.segue = true;
    }
    t.seguindo = false;
    botaoSeguir(A, t, e);
    if (ok) L.toast(`Conta ${A.i + 1} segue ${canal}`);
  }

  /** O que impede esta conta de falar: { curto, texto, barra }. barra: com certeza não passa, nem adianta mandar. */
  function impedimento(t) {
    const r = t.regras;
    if (!r) return null;
    if (r.seguidores) {
      const tempo = r.min >= 1440 ? `${Math.round(r.min / 1440)} dia(s)` : r.min >= 60 ? `${Math.round(r.min / 60)} h` : `${r.min} min`;
      const quem = r.min ? `só para quem segue há ${tempo} ou mais` : 'só para seguidores';
      if (r.segue === false) return { curto: 'Siga para falar', texto: `O chat é ${quem}, e esta conta não segue o canal`, barra: true };
      if (r.segue && r.ha != null && r.ha < r.min) return { curto: 'Segue há pouco', texto: `O chat é ${quem}, e esta conta segue há menos tempo`, barra: true };
      if (r.segue === null) return { curto: 'Só seguidores', texto: `O chat é ${quem}. Não deu para ver se esta conta segue o canal`, barra: false };
    }
    if (r.inscritos) return { curto: 'Só inscritos', texto: 'O chat é só para inscritos', barra: false };
    return null;
  }

  async function enviar(A, id, texto) {
    const t = A.tiles.get(id), e = L.findItem(A, id);
    if (!t || !e || t.enviando) return;
    const wv = t.chat;
    if (!wv || !wv.__ready || wv.__morta) { L.toast('O chat ainda está carregando'); return; }
    t.enviando = true;
    t.falha = '';
    pintar(A, id);
    await lerRegras(A, id, t, e, true);
    const imp = impedimento(t);
    if (imp && imp.barra) { t.enviando = false; pintar(A, id); L.toast(`Não enviado em ${e.i.channel}: ${imp.texto[0].toLowerCase()}${imp.texto.slice(1)}`); return; }
    let r = null;
    try { r = await wv.executeJavaScript(`window.__pimFalar ? window.__pimFalar(${JSON.stringify(texto)}) : { erro: 'recarregue este bloco' }`, true); } catch (_) { /* página trocando */ }
    t.enviando = false;
    if (r && r.ok) { zerar(A, e); L.toast(r.semResposta ? `${texto}: saiu do campo em ${e.i.channel}, mas o site não confirmou` : `${texto} enviado para ${e.i.channel}`); } else {
      L.toast(`Não enviado em ${e.i.channel}: ${t.falha = (r && r.erro) || 'a página não respondeu'}`);
      if (r && r.abrir) L.expandChat(A, id);   // regras para aceitar: abre o chat para você ver
    }
    pintar(A, id);
  }

  function pintar(A, id) {
    const t = A.tiles.get(id), e = L.findItem(A, id);
    if (!t || !e || !t.falarEl) return;
    botaoSeguir(A, t, e);
    t.falarEl.hidden = !cfg.on || e.p !== 'kick';
    if (e.p === 'twitch') { verTwitch(A, id, t, e); return; }
    if (!semLogin(A, t, e)) lerRegras(A, id, t, e);
    if (!cfg.on) return;
    if (!falouEm.has(chave(A, e))) zerar(A, e);
    const min = Math.floor((Date.now() - falouEm.get(chave(A, e)).desde) / 60000);
    const fora = semLogin(A, t, e), hora = !fora && min >= cfg.min;
    const lista = cfg.contas[A.i][e.p];
    buscarImagens(A, id, t, e, lista);
    // o motivo da última recusa fica no bloco até o próximo envio (o aviso na tela some em 3 s)
    const imp = fora ? null : impedimento(t) || (t.falha ? { curto: 'Não enviado', texto: t.falha, barra: false } : null);
    const seguidores = !!(t.regras && t.regras.seguidores);
    const assinatura = [hora, hora && min, fora, !!t.enviando, cfg.min, imp && imp.texto, seguidores, ...lista.map((x) => x + (imagemDe(e, x) ? '*' : ''))].join('|');
    if (t.falarEl.dataset.assinatura === assinatura) return;
    t.falarEl.dataset.assinatura = assinatura;
    t.falarEl.classList.toggle('hora', hora);
    t.falarEl.replaceChildren(
      el('span', { class: `txt${imp ? ' aviso' : ''}`, text: fora ? 'Entre na conta' : imp ? imp.curto : hora ? `${min} min` : seguidores ? 'Só seguidores ✓' : 'Falar',
        title: `${imp ? `${imp.texto}. ` : seguidores ? 'O chat é só para seguidores, e esta conta segue. ' : ''}${hora ? `Você não fala aqui há ${min} min. ` : ''}Lembrete a cada ${cfg.min} min. Só vai quando você clica.` }),
      ...lista.map((x) => el('button', { type: 'button', class: imagemDe(e, x) ? 'img' : /^\w{3,}$/.test(x) ? 'nome' : '', disabled: fora || t.enviando, title: `Enviar ${x} no chat de ${e.i.channel}`, 'aria-label': `Enviar ${x} no chat de ${e.i.channel}`, onclick: () => enviar(A, id, x) }, imagemDe(e, x) ? el('img', { src: imagemDe(e, x), alt: '' }) : x)),
      el('button', { type: 'button', class: 'mais', text: '+', title: `Escolher entre os emotes do chat de ${e.i.channel}`, 'aria-label': `Escolher emotes do chat de ${e.i.channel}`, onclick: () => escolher(A, id) }),
      hora && !imp ? el('button', { type: 'button', class: 'pular', text: 'Pular', title: 'Esconde o aviso até o próximo intervalo, sem enviar nada', onclick: () => { zerar(A, e); pintar(A, id); } }) : '');
  }

  // ---- Escolher pela imagem, entre os emotes que o próprio chat oferece ----
  const MAX = 5;
  let dlg = null, rodada = 0;
  async function escolher(A, id) {
    const t = A.tiles.get(id), e = L.findItem(A, id);
    if (!t || !e) return;
    if (!t.chat || !t.chat.__ready || t.chat.__morta) { L.toast('O chat ainda está carregando'); return; }
    if (!dlg) {
      dlg = el('dialog', { class: 'lv-escolher', 'aria-label': 'Escolher emotes' });
      dlg.addEventListener('click', (ev) => { if (ev.target === dlg) dlg.close(); });
      dlg.addEventListener('close', () => { rodada++; dlg.replaceChildren(); });
      document.body.append(dlg);
    }
    const minha = ++rodada, site = 'Kick';
    const conta = el('p', {}), corpo = el('div', { class: 'corpo' }, el('p', { text: 'Buscando os emotes do chat…' }));
    const busca = el('input', { class: 'lv-input', type: 'search', placeholder: 'Procurar pelo nome', 'aria-label': 'Procurar emote' });
    const contar = () => { conta.textContent = `Clique para pôr ou tirar dos botões da conta ${A.i + 1} na ${site}: ${cfg.contas[A.i][e.p].length} de ${MAX}. Emote do canal costuma valer só nele.`; };
    contar();
    dlg.replaceChildren(el('header', {}, el('h2', { text: `Emotes da ${site}: ${e.i.channel}` }), el('button', { class: 'btn', type: 'button', text: 'Fechar', onclick: () => dlg.close() })), conta, busca, corpo);
    dlg.showModal();
    let lista = null;
    try { lista = await t.chat.executeJavaScript(`window.__pimListaEmotes ? window.__pimListaEmotes(${JSON.stringify(e.i.channel)}) : null`); } catch (_) { /* página trocando */ }
    if (minha !== rodada) return;
    lista = (Array.isArray(lista) ? lista : []).filter((x) => x && typeof x.nome === 'string' && x.nome && x.nome.length <= 40 && !/^[/!.]|\s/.test(x.nome));
    if (!lista.length) { corpo.replaceChildren(el('p', { text: 'Não deu para ler os emotes deste chat. Recarregue o bloco e tente de novo.' })); return; }
    const botoes = new Map(), grupos = new Map();
    for (const x of lista) {
      if (botoes.has(x.nome)) continue;
      const alvo = el('i', {});
      const b = el('button', { type: 'button', title: `${x.nome}${x.sub ? ' (só inscritos)' : ''}`, 'aria-pressed': String(cfg.contas[A.i][e.p].includes(x.nome)), onclick: () => alternar(x.nome) }, alvo, el('span', { text: x.sub ? `🔒 ${x.nome}` : x.nome }));
      botoes.set(x.nome, { b, alvo });
      const g = String(x.grupo || 'Outros');
      if (!grupos.has(g)) grupos.set(g, []);
      grupos.get(g).push(b);
    }
    function alternar(nome) {
      const atual = cfg.contas[A.i][e.p], tem = atual.includes(nome);
      if (tem && atual.length === 1) { L.toast('Deixe pelo menos um emote'); return; }
      if (!tem && atual.length >= MAX) { L.toast(`Já são ${MAX}: tire um antes`); return; }
      const nova = tem ? atual.filter((y) => y !== nome) : [...atual, nome];
      mudar({ contas: cfg.contas.map((c, i) => (i === A.i ? { ...c, [e.p]: nova } : c)) });
      botoes.get(nome).b.setAttribute('aria-pressed', String(!tem));
      contar();
    }
    // os que já estão nos botões e não são deste chat (emoji, emote de outro canal) também aparecem, para dar para tirar
    const meus = cfg.contas[A.i][e.p].filter((x) => !botoes.has(x)).map((nome) => {
      const alvo = el('i', { text: ehEmote(nome) ? '' : nome });
      const b = el('button', { type: 'button', 'aria-pressed': 'true', title: nome, onclick: () => alternar(nome) }, alvo, el('span', { text: nome }));
      botoes.set(nome, { b, alvo });
      return b;
    });
    const secoes = [...(meus.length ? [['Já nos botões', meus]] : []), ...grupos].map(([g, bs]) => el('section', {}, el('h3', { text: g }), el('div', { class: 'grade' }, bs)));
    corpo.replaceChildren(...secoes);
    busca.addEventListener('input', () => {
      const q = busca.value.trim().toLowerCase();
      for (const [nome, { b }] of botoes) b.style.display = nome.toLowerCase().includes(q) ? '' : 'none';
      for (const s of secoes) s.hidden = ![...s.querySelectorAll('.grade button')].some((b) => b.style.display !== 'none');
    });
    // as imagens chegam aos poucos, de 10 em 10, enquanto a janela está aberta
    const nomes = [...botoes.keys()].filter(ehEmote);
    for (let k = 0; k < nomes.length && minha === rodada; k += 10) {
      const parte = nomes.slice(k, k + 10);
      await buscarImagens(A, id, t, e, parte);
      if (minha !== rodada) return;
      for (const n of parte) if (imagemDe(e, n)) botoes.get(n).alvo.replaceWith(el('img', { src: imagemDe(e, n), alt: '' }));
    }
  }

  /** Repinta os blocos e junta num aviso só os chats que passaram do intervalo (uma vez por intervalo). */
  function conferir() {
    const nomes = [];
    for (const A of L.activeAccounts()) {
      for (const [id, t] of A.tiles) {
        pintar(A, id);
        const e = L.findItem(A, id), f = e && falouEm.get(chave(A, e));
        if (!cfg.on || e.p !== 'kick' || !f || f.avisado || semLogin(A, t, e) || impedimento(t)?.barra || Date.now() - f.desde < cfg.min * 60000) continue;
        f.avisado = true;
        nomes.push(`${e.i.channel} (conta ${A.i + 1})`);
      }
    }
    if (nomes.length) L.avisoNaTela('Lembrete: falar no chat das lives', `Faz ${cfg.min} min ou mais em ${nomes.slice(0, 4).join(', ')}${nomes.length > 4 ? ` e mais ${nomes.length - 4}` : ''}.`);
  }

  window.livesLembrete = {
    pintar, seguir, mostrar: () => mostrar(),
    /** Você mandou uma mensagem digitando no próprio chat: o relógio daquele chat recomeça. */
    falou(A, wv) {
      for (const [id, t] of A.tiles) {
        if (t.chat !== wv || t.enviando) continue;
        const e = L.findItem(A, id);
        if (e) { zerar(A, e); pintar(A, id); }
      }
    },
  };

  const SITES = ['kick'];
  const $ = (s) => document.querySelector(s);
  // uma linha por conta das lives
  function mostrar() {
    $('#lv-falar').checked = cfg.on;
    $('#lv-falar-min').value = String(cfg.min);
    $('#lv-falar-contas').replaceChildren(...L.activeAccounts().flatMap((A) => [
      el('span', { text: `Conta ${A.i + 1}` }),
      ...SITES.map((p) => {
        const campo = el('input', { class: 'lv-input', type: 'text', autocomplete: 'off', spellcheck: 'false', 'data-conta': A.i, 'data-site': p, 'aria-label': `Emotes da Kick na conta ${A.i + 1}` });
        campo.value = cfg.contas[A.i][p].join(' ');
        campo.title = campo.value;
        return campo;
      }),
    ]));
  }
  function mudar(novo) {
    Object.assign(cfg, L.limparLembrete({ ...cfg, ...novo }));
    L.persist();
    const f = document.activeElement && document.activeElement.dataset.site ? document.activeElement.dataset : null;
    mostrar();
    if (f) $(`#lv-falar-contas [data-conta="${f.conta}"][data-site="${f.site}"]`)?.focus();
    L.arrumar();   // a fileira muda a altura dos blocos
    conferir();
  }
  $('#lv-falar').addEventListener('change', (ev) => { if (ev.target.checked) falouEm.clear(); mudar({ on: ev.target.checked }); });
  $('#lv-falar-min').addEventListener('change', (ev) => mudar({ min: Number(ev.target.value) }));
  $('#lv-falar-contas').addEventListener('change', (ev) => {
    const { conta, site } = ev.target.dataset;
    if (!SITES.includes(site)) return;
    mudar({ contas: cfg.contas.map((c, i) => (i === Number(conta) ? { ...c, [site]: ev.target.value.split(/\s+/) } : c)) });
  });
  mostrar();
  conferir();
  setInterval(conferir, 15000);
})();
