// Pontos do canal (Twitch e Kick): resgate automático por conta, resgate em lote e o registro dos resgates.
// - O resgate roda na própria página da live aberta, com o vídeo tocando (window.__pimResgatar, em lives-preload.js): na Kick com as
//   mesmas chamadas do botão de pontos do chat; na Twitch clicando no botão dos pontos, no bônus e no "Resgatar", como uma pessoa.
//   Nada de audiência sem vídeo nem de passar pela checagem anti-robô.
// - Só nos canais oficiais com as recompensas do PokeIdle ativas (o jogo informa) e sempre o bônus mais barato (o de 1 h).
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
    if (!$('#lv-reg').hidden) pintarRegistro();
  }

  // ---------------- Chamada na página da live ----------------

  /** Roda window.__pimResgatar na página do chat do bloco (no máximo 40 s). */
  function chamar(wv, pedido) {
    if (!wv || !wv.__ready || wv.__morta) return Promise.resolve({ erro: 'a live ainda não carregou' });
    const js = `window.__pimResgatar ? window.__pimResgatar(${JSON.stringify(pedido)}) : ({ erro: 'a página ainda não está pronta' })`;
    return Promise.race([
      wv.executeJavaScript(js, true).catch((e) => ({ erro: `a página não respondeu (${String((e && e.message) || e).slice(0, 60)})` })),
      dorme(40000).then(() => ({ erro: 'a página não respondeu em 40 s' })),
    ]).then((r) => (r && typeof r === 'object' ? r : { erro: 'resposta estranha da página' }));
  }

  // ---------------- Resgate automático ----------------

  // por conta das lives: em que site parou (pontos voltaram) e, por canal, a espera, o custo e o último resgate
  const EST = new Map();
  const estadoDe = (A) => { if (!EST.has(A.i)) EST.set(A.i, { parado: {}, canais: new Map() }); return EST.get(A.i); };
  const canalDe = (est, site, canal) => {
    const k = `${site}:${canal}`;
    if (!est.canais.has(k)) est.canais.set(k, { retryAt: 0, custo: 0, ultimo: null, erro: '' });
    return est.canais.get(k);
  };

  /** Chamado depois de cada leitura do saldo (a cada 2 min). Devolve true se mudou o texto do bloco. */
  async function depoisDoSaldo(A, id, t, e) {
    const b = BONUS[A.data.resgate];
    if (!b) { const mudou = !!t.resgateTxt; t.resgateTxt = ''; return mudou; }
    const site = e.p, canal = e.i.channel;
    const est = estadoDe(A), c = canalDe(est, site, canal);
    const texto = (s) => { const mudou = t.resgateTxt !== s; t.resgateTxt = s; return mudou; };
    if (est.parado[site]) return texto(est.parado[site]);
    if (!L.comBonusNoJogo(site, canal)) return texto('este canal não está com as recompensas do PokeIdle ativas agora');
    if (site === 'twitch' && !t.account) return texto('a página da Twitch não está logada');
    if (t.pontos == null) return texto('esperando o saldo');
    // a conta do PokeIdle com a mesma Twitch não está vinculada: o resgate não viraria bônus
    if (site === 'twitch') { const g = L.pokeidleDe(A); if (g && g.tw && g.tw.vinculado === false) return texto('a Twitch desta conta não está vinculada no jogo'); }
    // os pontos do último resgate voltaram: o streamer devolve quando a conta não está vinculada no jogo
    // (a devolução traz o custo inteiro; a raid, o baú e o assistir dão bem menos em 2 min)
    if (c.ultimo && Date.now() - c.ultimo.em < JANELA_DEVOLUCAO && t.pontos >= c.ultimo.depois + c.ultimo.custo * 0.9) {
      const motivo = `os pontos do resgate voltaram (a ${SITE[site]} está vinculada no jogo?); parei de resgatar na ${SITE[site]} desta conta`;
      est.parado[site] = motivo;
      c.ultimo = null;
      registrar(A.i, site, canal, `${motivo}. Saldo ${fmt(t.pontos)}. Escolha o bônus de novo em Contas das lives para voltar.`);
      L.avisoNaTela(`Lives · conta ${A.i + 1}: resgate parado`, `Os pontos do resgate em ${canal} voltaram. Vincule a ${SITE[site]} no jogo e escolha o bônus de novo em Contas das lives.`);
      return texto(motivo);
    }
    if (Date.now() < c.retryAt) return texto(`esperando para tentar de novo (${c.erro})`);
    const custo = c.custo || (site === 'kick' && b.custoKick) || b.custo;
    if (t.pontos < custo) return texto(`juntando pontos para o ${b.nome}${c.horas ? ` de ${c.horas} h` : ''} (${fmt(t.pontos)} de ${fmt(custo)})`);
    const r = await chamar(t.chat, { canal, palavra: b.palavra, gastar: true });
    if (A.tiles.get(id) !== t) return false;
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
      registrar(A.i, site, canal, `resgatou ${r.titulo} (${fmt(r.custo)} pontos; sobraram ${fmt(r.pontos)})`);
      L.toast(`Conta ${A.i + 1}: resgatou ${b.nome}${r.horas ? ` (${r.horas} h)` : ''} em ${canal}`);
      const hora = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      return texto(`resgatou ${b.nome}${r.horas ? ` de ${r.horas} h` : ''} às ${hora}`);
    }
    // recusa, pausa ou erro: espera 30 min naquele canal (o registro anota só quando o motivo muda)
    const motivo = r.recusado || (r.pausado ? 'o bônus está pausado no canal' : r.erro) || 'sem resposta';
    c.retryAt = Date.now() + ESPERA_RECUSA;
    if (motivo !== c.erro) registrar(A.i, site, canal, `o resgate de ${r.titulo || b.nome} não passou (${motivo}); tento de novo em 30 min`);
    c.erro = motivo;
    return texto(`não passou (${motivo}); tento de novo em 30 min`);
  }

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

  /** A escolha do resgate na linha da conta, em Contas das lives. */
  function linhaConta(A) {
    const sel = el('select', { 'aria-label': `Resgate automático da conta ${A.i + 1}` },
      el('option', { value: 'off', text: 'Desligado' }),
      ...Object.entries(BONUS).map(([k, b]) => el('option', { value: k, text: `${b.nome} (${custoTxt(b)} pontos por hora)` })));
    sel.value = A.data.resgate;
    sel.addEventListener('change', async () => {
      const novo = sel.value, antes = A.data.resgate;
      if (novo !== 'off' && antes === 'off') {
        const b = BONUS[novo];
        const ok = await window.pimConfirmar({
          titulo: `Resgatar sozinho na conta ${A.i + 1}?`,
          texto: `O app gasta os pontos do canal desta conta no ${b.nome} (${custoTxt(b)} pontos por hora), sempre o pacote mais barato do canal: o de 1 h, ou o de 10 h nos canais que só têm esse (${fmt(b.custo * 10)} pontos). Um por live a cada 2 min enquanto o saldo der; as horas somam no jogo. ` +
            'Só nos canais oficiais com as recompensas do PokeIdle ativas, com a live tocando. Se os pontos voltarem (Twitch ou Kick não vinculada no jogo), para e avisa. ' +
            'Na Twitch o resgate é feito clicando no chat; se não der certo, o motivo vai para o Registro dos resgates.',
          ok: 'Ligar o resgate', cancelar: 'Cancelar',
        });
        if (!ok) { sel.value = antes; return; }
      }
      A.data.resgate = novo;
      EST.delete(A.i);   // escolher de novo volta a resgatar (inclusive depois de parar por devolução)
      L.persist();
      L.toast(novo === 'off' ? `Conta ${A.i + 1}: resgate automático desligado` : `Conta ${A.i + 1}: resgata ${BONUS[novo].nome}`);
    });
    return el('div', { class: 'lv-acc-line' },
      el('span', { class: 'lv-site', text: 'Resgate', title: 'Resgate automático dos pontos do canal' }),
      el('span', { class: 'lv-muted', text: 'automático, nos canais oficiais' }),
      el('span', { class: 'lv-spacer' }),
      sel);
  }

  // ---------------- Janelas: registro e lote ----------------

  function modal(id, titulo, ...corpo) {
    const m = el('div', { id, class: 'lv-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': titulo, hidden: true },
      el('div', { class: 'lv-modal-box' }, el('h3', { text: titulo }), ...corpo));
    m.addEventListener('pointerdown', (e) => { if (e.target === m) fechar(m); });
    m.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); fechar(m); } });
    document.body.append(m);
    return m;
  }
  let origem = null;
  function abrir(m) { origem = document.activeElement; m.hidden = false; requestAnimationFrame(() => (m.querySelector('select, input, button') || m).focus()); }
  function fechar(m) { if (m.dataset.ocupado) return; m.hidden = true; if (origem && origem.isConnected) origem.focus(); origem = null; }
  const contasAtivas = () => L.activeAccounts();

  // registro
  const regConta = el('select', { 'aria-label': 'Conta' });
  const regLista = el('div', { class: 'lv-reg-lista', role: 'log' });
  const regLimpar = el('button', { class: 'btn', type: 'button', text: 'Limpar' });
  const mReg = modal('lv-reg', 'Registro dos resgates',
    el('p', { text: `Cada resgate, baú, raid e momento, com a hora, a conta e o canal. O mais novo em cima; fica ${DIAS} dias, só neste computador.` }),
    el('div', { class: 'lv-acc-line' }, el('span', { text: 'Conta' }), regConta, el('span', { class: 'lv-spacer' }), regLimpar),
    regLista,
    el('div', { class: 'lv-modal-actions' }, el('button', { class: 'btn pr', type: 'button', text: 'Fechar', onclick: () => fechar(mReg) })));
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

  // lote: você escolhe as HORAS de cada bônus, e o app monta com os maiores pacotes do canal (1, 3, 5 e 10 h, o mesmo preço por hora):
  // 13 h viram 10 h + 3 h, em 2 resgates em vez de 13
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
  const textoPlano = (plano) => plano.map((o) => `${o.horas} h`).join(' + ');

  const loteConta = el('select', { 'aria-label': 'Conta das lives' });
  const loteCanal = el('select', { 'aria-label': 'Live aberta' });
  const loteSaldo = el('p', { class: 'lv-muted', text: '' });
  const loteHoras = {};
  const loteInfo = {};
  const loteLinhas = Object.entries(BONUS).map(([k, b]) => {
    loteHoras[k] = el('input', { type: 'number', min: '0', max: String(MAX_HORAS), step: '1', value: '0', class: 'lv-input lv-qtd', 'aria-label': `Horas de ${b.nome}` });
    loteHoras[k].addEventListener('input', pintarTotal);
    const pacotesEl = el('span', { class: 'lv-muted', text: '' });
    const planoEl = el('small', { class: 'lv-muted lv-plano', text: '' });
    const max = el('button', { class: 'btn', type: 'button', text: 'máx.', title: `O máximo de horas de ${b.nome} que o saldo paga, depois dos outros bônus escolhidos`, onclick: () => maximo(k) });
    loteInfo[k] = { pacotesEl, planoEl, max, info: null };
    return el('div', { class: 'lv-lote-linha' },
      el('div', { class: 'lv-acc-line' }, el('b', { text: b.nome }), pacotesEl, el('span', { class: 'lv-spacer' }), loteHoras[k], el('span', { text: 'h' }), max),
      planoEl);
  });
  const loteTotal = el('p', { text: '' });
  const loteStatus = el('p', { class: 'lv-muted', role: 'status', text: '' });
  const loteIr = el('button', { class: 'btn perigo', type: 'button', text: 'Resgatar' });
  const loteFechar = el('button', { class: 'btn', type: 'button', text: 'Fechar', onclick: () => { if (mLote.dataset.ocupado) parar = true; else fechar(mLote); } });
  const mLote = modal('lv-lote-modal', 'Resgate em lote',
    el('p', { text: 'Escolha quantas horas de cada bônus. O app monta com os maiores pacotes do canal (10, 5, 3 e 1 h custam o mesmo por hora), então sai em poucos resgates. Gasta os pontos na hora e não tem volta: confira a conta, o canal e as horas. Um resgate por vez, com 1,5 s entre eles; para no primeiro que não passar.' }),
    el('div', { class: 'lv-acc-line' }, el('span', { text: 'Conta' }), loteConta, el('span', { text: 'Live' }), loteCanal),
    loteSaldo, ...loteLinhas, loteTotal, loteStatus,
    el('div', { class: 'lv-modal-actions' }, loteFechar, loteIr));
  let saldoLote = null, parar = false;
  const tileDoLote = () => {
    const A = L.AC[Number(loteConta.value)];
    const t = A && A.tiles.get(loteCanal.value);
    const e = t && L.findItem(A, loteCanal.value);
    return t && e ? { A, t, e } : null;
  };
  function pintarCanais() {
    const A = L.AC[Number(loteConta.value)];
    const abertas = A ? [...A.tiles.keys()].map((id) => L.findItem(A, id)).filter(Boolean) : [];
    loteCanal.replaceChildren(...(abertas.length ? abertas.map((e) => el('option', { value: e.i.id,
      text: `${e.i.channel} (${SITE[e.p]})${L.comBonusNoJogo(e.p, e.i.channel) ? ' · PokeIdle' : ''}` })) : [el('option', { value: '', text: 'nenhuma live aberta' })]));
    lerLote();
  }
  const opcoesDe = (k) => { const i = loteInfo[k].info; return i && Array.isArray(i.opcoes) ? i.opcoes : []; };
  const disponivel = (k) => opcoesDe(k).some((o) => !o.pausado);
  async function lerLote() {
    saldoLote = null;
    for (const k of Object.keys(BONUS)) { loteInfo[k].info = null; loteInfo[k].pacotesEl.textContent = ''; loteHoras[k].disabled = true; loteInfo[k].max.disabled = true; }
    const x = tileDoLote();
    if (!x) { loteSaldo.textContent = 'Abra a live do canal na tela Lives primeiro.'; pintarTotal(); return; }
    loteSaldo.textContent = 'Lendo o saldo e os pacotes do canal…';
    for (const [k, b] of Object.entries(BONUS)) {
      const r = await chamar(x.t.chat, { canal: x.e.i.channel, palavra: b.palavra, gastar: false });
      if (tileDoLote()?.t !== x.t) return;
      loteInfo[k].info = r;
      if (typeof r.pontos === 'number') saldoLote = r.pontos;
      const ops = opcoesDe(k);
      const livres = ops.filter((o) => !o.pausado);
      const porHora = livres.length ? Math.min(...livres.map((o) => o.custo / o.horas)) : 0;
      loteInfo[k].pacotesEl.textContent = livres.length
        ? `pacotes de ${livres.map((o) => o.horas).sort((a, c) => a - c).join(', ')} h · ${fmt(Math.round(porHora))} por hora${ops.length > livres.length ? ' · algum pausado no canal' : ''}`
        : ops.length ? 'pausado no canal' : (r.erro || 'não tem neste canal');
      loteHoras[k].disabled = !livres.length;
      loteInfo[k].max.disabled = !livres.length;
    }
    loteSaldo.textContent = saldoLote == null ? 'Não consegui ler o saldo desta conta (ela entrou no site?).' : `Saldo: ${fmt(saldoLote)} pontos em ${x.e.i.channel}.`;
    if (!L.comBonusNoJogo(x.e.p, x.e.i.channel)) loteSaldo.textContent += ' Este canal não está com as recompensas do PokeIdle ativas agora: o resgate pode não virar bônus.';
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
    const p = pedido();
    for (const k of Object.keys(BONUS)) {
      const y = p.find((x) => x.k === k);
      loteInfo[k].planoEl.textContent = !y ? '' : y.plano ? `${y.horas} h = ${textoPlano(y.plano)} · ${y.plano.length} ${y.plano.length === 1 ? 'resgate' : 'resgates'} · ${fmt(y.custo)} pontos`
        : `não dá para montar ${y.horas} h com os pacotes deste canal${sugestao(y.k, y.horas)}`;
      loteInfo[k].planoEl.classList.toggle('lv-erro', !!y && !y.plano);
    }
    const ok = p.filter((y) => y.plano);
    const n = ok.reduce((s, y) => s + y.plano.length, 0), custo = ok.reduce((s, y) => s + y.custo, 0);
    const falta = saldoLote != null && custo > saldoLote;
    const impossivel = p.some((y) => !y.plano);
    loteTotal.textContent = n ? `Total: ${n} ${n === 1 ? 'resgate' : 'resgates'}, ${fmt(custo)} pontos${falta ? ` (o saldo é ${fmt(saldoLote)}: não dá)` : ` (sobram ${fmt(saldoLote - custo)})`}.` : 'Escolha as horas de cada bônus.';
    loteIr.disabled = !n || falta || impossivel || saldoLote == null || !!mLote.dataset.ocupado;
  }
  loteConta.addEventListener('change', pintarCanais);
  loteCanal.addEventListener('change', lerLote);
  loteIr.addEventListener('click', async () => {
    const x = tileDoLote();
    const p = pedido();
    if (!x || !p.length || p.some((y) => !y.plano)) return;
    const n = p.reduce((s, y) => s + y.plano.length, 0), custo = p.reduce((s, y) => s + y.custo, 0);
    const lista = p.map((y) => `${BONUS[y.k].nome}: ${y.horas} h (${textoPlano(y.plano)})`).join('; ');
    if (!await window.pimConfirmar({ titulo: `Gastar ${fmt(custo)} pontos da conta ${x.A.i + 1}?`, texto: `${lista}, em ${x.e.i.channel} (${SITE[x.e.p]}). São ${n} resgates, um por vez. Não tem volta.`, ok: `Resgatar ${n}`, cancelar: 'Cancelar', perigo: true })) return;
    mLote.dataset.ocupado = '1';
    parar = false;
    loteFechar.textContent = 'Parar';
    pintarTotal();
    let feitos = 0, horasFeitas = 0, falha = '';
    fora: for (const y of p) {
      for (const pac of y.plano) {
        if (parar) { falha = 'parado por você'; break fora; }
        loteStatus.textContent = `Resgatando ${feitos + 1} de ${n} (${BONUS[y.k].nome}, ${pac.horas} h)…`;
        const r = await chamar(x.t.chat, { canal: x.e.i.channel, palavra: BONUS[y.k].palavra, horas: pac.horas, gastar: true });
        if (!r.resgatou) {
          falha = r.recusado || (r.pausado ? 'o pacote está pausado no canal' : r.erro) || (typeof r.pontos === 'number' && r.custo && r.pontos < r.custo ? 'o saldo acabou' : 'sem resposta');
          registrar(x.A.i, x.e.p, x.e.i.channel, `lote: o resgate de ${r.titulo || `${BONUS[y.k].nome} (${pac.horas} h)`} não passou (${falha})`);
          break fora;
        }
        feitos++;
        horasFeitas += pac.horas;
        registrar(x.A.i, x.e.p, x.e.i.channel, `lote: resgatou ${r.titulo} (${fmt(r.custo)} pontos; sobraram ${fmt(r.pontos)})`);
        await dorme(1500);
      }
    }
    delete mLote.dataset.ocupado;
    loteFechar.textContent = 'Fechar';
    loteStatus.textContent = falha ? `Resgatou ${feitos} de ${n} (${horasFeitas} h). Parou: ${falha}.` : `Pronto: ${feitos} ${feitos === 1 ? 'resgate' : 'resgates'}, ${horasFeitas} h. As horas somam no jogo.`;
    for (const k of Object.keys(BONUS)) loteHoras[k].value = '0';
    await lerLote();
  });

  $('#lv-registro').addEventListener('click', () => { document.querySelectorAll('.lv-menu').forEach((m) => m.classList.remove('open')); pintarRegistro(); abrir(mReg); });
  $('#lv-lote').addEventListener('click', () => {
    document.querySelectorAll('.lv-menu').forEach((m) => m.classList.remove('open'));
    const sel = loteConta.value;
    loteConta.replaceChildren(...contasAtivas().map((A) => el('option', { value: String(A.i), text: `Conta ${A.i + 1}` })));
    if ([...loteConta.options].some((o) => o.value === sel)) loteConta.value = sel;
    loteStatus.textContent = '';
    pintarCanais();
    abrir(mLote);
  });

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

  window.livesResgate = { depoisDoSaldo, evento, linhaConta, registrar, pacoteMaisBarato };
  L.renderLoginRows();
})();
