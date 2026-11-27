// Mercado > Preços de pokémon > Vale a pena?: um pokémon anunciado contra um seu, em XP por hora na melhor hunt de cada um. SÓ CONSULTA: não compra nem reserva.
// A conta é a da /hunt, feita na página da conta (window.__pimValeConta no webview-preload.js) com os stats da fórmula do jogo. Os anúncios
// são os que a conta já recebeu; "Buscar no Mercado" faz a mesma consulta da tela do jogo (a mesma que o monitor das metas usa).
(() => {
  'use strict';
  const M = window.Mercado;
  if (!M) return;
  const { el, limpar, fmt, MOEDA } = M;
  const $ = (s) => document.querySelector(s);
  const compacto = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });
  const xph = (v) => `${compacto.format(v)} XP/h`;
  const aMais = (x) => `${Math.abs(x * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% a ${x >= 0 ? 'mais' : 'menos'}`;
  const dec = (n, c = 2) => Number(n).toLocaleString('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c });
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const MAX = 40;

  let conta = -1;
  let dados = null;      // { nivel, ativo, meus, anuncios } ou { erro }
  let meu = 0, anuncio = 0, modo = 'anuncio';
  let calculando = false;
  let vez = 0;

  const rodar = (codigo, ms = 60000) => {
    const ref = M.refConta(conta);
    if (!ref || !M.jogando(conta)) return Promise.resolve(null);
    return Promise.race([ref.wv.executeJavaScript(codigo), new Promise((ok) => setTimeout(() => ok('{"ok":false,"motivo":"A conta demorou a responder. Tente de novo."}'), ms))])
      .then((t) => (t ? JSON.parse(t) : { ok: false, motivo: 'Esta conta ainda não tem esta leitura: recarregue a conta.' }))
      .catch(() => ({ ok: false, motivo: 'Não deu para ler esta conta agora.' }));
  };

  async function ler() {
    const minha = ++vez;
    const d = await rodar('window.__pimValeLista ? window.__pimValeLista() : ""', 20000);
    if (minha !== vez) return;
    dados = d && d.ok ? d : { erro: (d && d.motivo) || 'Esta conta não está jogando agora.' };
    if (!dados.erro) {
      dados.meus.sort((a, b) => (b.id === dados.ativo) - (a.id === dados.ativo) || b.level - a.level);
      if (!dados.meus.some((k) => k.id === meu)) meu = dados.meus.some((k) => k.id === dados.ativo) ? dados.ativo : 0;
      if (!dados.anuncios.some((k) => k.id === anuncio)) anuncio = 0;
    }
    desenhar();
  }

  function linha(k, on, extra, aoClicar) {
    const b = el('button', `vl-item${on ? ' on' : ''}`); b.type = 'button';
    b.setAttribute('aria-pressed', String(on));
    const img = el('img'); img.alt = ''; img.loading = 'lazy'; img.src = window.pimSprite(k.especie, k.shiny);
    img.addEventListener('error', () => { img.style.visibility = 'hidden'; });
    const info = el('span', 'vl-item-info');
    info.append(el('b', '', `${k.nome}${k.shiny ? ' ✨' : ''}${k.apelido ? ` · ${k.apelido}` : ''}`),
      el('small', 'lv-muted', [`Nv ${fmt(k.level)}`, `P${k.pot}`, k.q ? `q ${dec(k.q)}` : '', k.iv ? `IV ${fmt(k.iv)}` : '', k.nota != null ? `nota ${dec(k.nota, 1)}` : ''].filter(Boolean).join(' · ')));
    b.append(img, info);
    if (extra) b.append(el('span', 'vl-item-extra', extra));
    b.addEventListener('click', aoClicar);
    return b;
  }
  function preencher(alvo, lista, busca, vazio, montar) {
    const rola = alvo.scrollTop;
    limpar(alvo);
    const q = norm(busca).trim();
    const f = q ? lista.filter((k) => norm(k.nome).includes(q) || norm(k.apelido).includes(q)) : lista;
    f.slice(0, MAX).forEach((k) => alvo.append(montar(k)));
    if (!f.length) alvo.append(el('p', 'lv-muted vl-vazio', lista.length ? 'Nenhum com este nome.' : vazio));
    if (f.length > MAX) alvo.append(el('p', 'lv-muted vl-vazio', `e mais ${fmt(f.length - MAX)}: use a busca.`));
    alvo.scrollTop = rola;
  }

  function desenharContas() {
    const alvo = $('#vl-contas');
    limpar(alvo);
    const l = [0, 1, 2, 3].filter((i) => M.jogando(i));
    alvo.hidden = l.length < 2;
    for (const i of l) {
      const b = el('button', i === conta ? 'on' : '', M.nomeConta(i)); b.type = 'button';
      b.setAttribute('aria-pressed', String(i === conta));
      b.addEventListener('click', () => { if (i === conta) return; conta = i; dados = null; meu = 0; anuncio = 0; limpar($('#vl-resultado')); desenhar(); ler(); });
      alvo.append(b);
    }
  }
  function desenhar() {
    desenharContas();
    const estado = $('#vl-estado');
    const lados = $('#vl-lados');
    const res = $('#vl-resultado');
    const tem = M.algumaJogando();
    lados.hidden = !tem; $('.vl-acao').hidden = !tem;
    if (!tem) { estado.textContent = ''; M.semConta(res, 'A comparação usa os seus pokémon e as hunts que a sua conta abre. Entre no jogo em pelo menos uma conta e volte aqui.', 137); return; }
    if (res.querySelector('.vazio-cena')) limpar(res);
    estado.textContent = !dados ? `Lendo os pokémon de ${M.nomeConta(conta)}…` : dados.erro || '';
    const meus = dados && !dados.erro ? dados.meus : [];
    const ans = dados && !dados.erro ? dados.anuncios : [];
    preencher($('#vl-meus'), meus, $('#vl-meu-busca').value, 'Nenhum pokémon lido ainda.', (k) => linha(k, k.id === meu, k.id === dados.ativo ? 'em campo' : '', () => { meu = k.id; desenhar(); }));
    preencher($('#vl-anuncios'), ans, $('#vl-an-busca').value, 'Nenhum anúncio visto ainda: busque uma espécie acima, ou abra o Mercado da Comunidade no jogo desta conta.',
      (k) => linha(k, k.id === anuncio, `${compacto.format(k.preco)} ${MOEDA[k.moeda] || ''}`, () => { anuncio = k.id; desenhar(); }));
    botao();
  }
  function especieDigitada() {
    const v = norm($('#vl-m-esp').value).replace(/[^a-z0-9]/g, '');
    if (!v) return 0;
    let cat = null;
    try { cat = JSON.parse(localStorage.getItem('pim-pvp-catalogo') || 'null'); } catch (_) { /* sem catálogo */ }
    const igual = (n) => norm(n).replace(/[^a-z0-9]/g, '') === v;
    const doJogo = cat && Array.isArray(cat.lista) ? cat.lista.find(([, n]) => igual(n)) : null;
    if (doJogo) return Number(doJogo[0]);
    const r = (window.POKE_DATA || []).find((x) => igual(x[1]));
    return r ? Number(r[0]) : 0;
  }
  function falta() {
    if (!dados || dados.erro) return 'Esperando a leitura da conta.';
    if (!meu) return 'Escolha um pokémon seu.';
    if (modo === 'anuncio') return anuncio ? '' : 'Escolha um anúncio.';
    if (!especieDigitada()) return $('#vl-m-esp').value.trim() ? 'Não achei esta espécie: escolha um nome da lista.' : 'Digite a espécie do anunciado.';
    const q = Number($('#vl-m-q').value.replace(',', '.'));
    if (!(q >= 0.8 && q <= 1.8)) return 'A qualidade vai de 0,80 a 1,80.';
    const iv = Number($('#vl-m-iv').value);
    if (!(iv >= 6 && iv <= 192)) return 'O IV total vai de 6 a 192.';
    return Number($('#vl-m-nivel').value) >= 1 ? '' : 'Diga o nível do anunciado.';
  }
  function botao() {
    const f = falta();
    $('#vl-comparar').disabled = calculando || !!f || !M.jogando(conta);
    $('#vl-comparar').textContent = calculando ? 'Calculando…' : 'Comparar';
    $('#vl-falta').textContent = calculando ? 'Testando os dois em todas as hunts que a conta abre.' : f;
  }

  function coluna(titulo, k, r, melhor) {
    const c = el('div', `card vl-col${melhor ? ' melhor' : ''}`);
    c.append(el('small', 'lv-muted', titulo));
    const cab = el('div', 'vl-col-cab');
    const img = el('img'); img.alt = ''; img.src = window.pimSprite(k.especie, k.shiny);
    img.addEventListener('error', () => { img.style.visibility = 'hidden'; });
    const inf = el('div');
    inf.append(el('b', '', `${k.nome}${k.shiny ? ' ✨' : ''}`), el('small', 'lv-muted', `Nv ${fmt(r.level)} · soma dos stats ${fmt(r.soma)}${k.aoe ? ' · com TM em área' : ''}`));
    cab.append(img, inf);
    c.append(cab, el('div', 'vl-xp', r.top.length ? xph(r.top[0].xp) : 'nenhuma hunt segura'));
    for (const h of r.top) {
      const l = el('div', 'vl-hunt');
      l.append(el('span', '', `${h.nome}`), el('small', 'lv-muted', `${xph(h.xp)} · ${fmt(Math.round(h.kph))} abates/h · risco ${h.risco}%`));
      c.append(l);
    }
    return c;
  }
  function mostrar(r) {
    const alvo = $('#vl-resultado');
    limpar(alvo);
    const x = (z) => (z.top.length ? z.top[0].xp : 0);
    const eu = x(r.meu.hoje), hoje = x(r.dele.hoje), igual = x(r.dele.igual);
    const dif = (a) => (eu > 0 ? a / eu - 1 : null);
    const mesmoNivel = r.dele.hoje.level === r.meu.hoje.level;
    let cls, tit;
    if (!eu && !hoje && !igual) { cls = 'warn'; tit = 'Nenhum dos dois caça com segurança nas hunts que a conta abre.'; }
    else if (hoje > eu * 1.01) { cls = 'ok'; tit = eu > 0 ? `Sim, em XP: já rende ${aMais(dif(hoje))} que o seu.` : 'Sim, em XP: o seu não tem hunt segura e ele tem.'; }
    else if (!mesmoNivel && igual > eu * 1.01) { cls = 'warn'; tit = eu > 0 ? `Só depois de subir de nível: no nível do seu, renderia ${aMais(dif(igual))}. Hoje rende ${aMais(dif(hoje))}.` : 'Só depois de subir de nível.'; }
    else if (Math.abs(hoje - eu) <= eu * 0.01) { cls = 'warn'; tit = 'Empate em XP: a diferença é menor que 1%.'; }
    else { cls = 'bad'; tit = `Não em XP: rende ${aMais(dif(hoje))} que o seu${mesmoNivel ? '' : `; no mesmo nível, ${aMais(dif(igual))}`}.`; }
    alvo.append(el('p', `vl-resumo vl-veredito ${cls}`, tit));
    const g = el('div', 'vl-grade');
    const topo = Math.max(eu, hoje, mesmoNivel ? 0 : igual);
    g.append(coluna('O seu, hoje', r.meu, r.meu.hoje, eu > 0 && eu === topo), coluna('O anunciado, hoje', r.dele, r.dele.hoje, hoje > 0 && hoje === topo));
    if (!mesmoNivel) g.append(coluna('O anunciado, no nível do seu', r.dele, r.dele.igual, igual > 0 && igual === topo));
    alvo.append(g);
    const notas = [];
    if (r.ivEstimado) notas.push('Os IVs foram repartidos por igual a partir do total: com os IVs de cada stat o número muda um pouco.');
    if (r.foge > 0.01) notas.push(`O jogo mostra o seu até ${(r.foge * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% diferente da fórmula (item segurado, Mega ou bônus): a comparação não conta isso.`);
    if (r.meu.aoe !== r.dele.aoe) notas.push(`${r.meu.aoe ? 'O seu' : 'O anunciado'} está com TM em área, que entra na conta dele.`);
    for (const n of notas) alvo.append(el('p', 'lv-muted vl-nota', n));
  }

  async function comparar() {
    if (calculando || falta()) return;
    calculando = true; botao();
    const pedido = { meu };
    if (modo === 'anuncio') pedido.anuncio = anuncio;
    else pedido.manual = { especie: especieDigitada(), level: Number($('#vl-m-nivel').value), q: Number($('#vl-m-q').value.replace(',', '.')), pot: Number($('#vl-m-pot').value), iv: Number($('#vl-m-iv').value), shiny: $('#vl-m-shiny').checked };
    const daConta = conta;
    const r = await rodar(`window.__pimValeConta ? window.__pimValeConta(${JSON.stringify(pedido)}) : ""`);
    calculando = false;
    if (conta === daConta) {
      if (r && r.ok) mostrar(r);
      else { limpar($('#vl-resultado')); $('#vl-resultado').append(el('p', 'vl-resumo warn', (r && r.motivo) || 'Esta conta não está jogando agora.')); }
    }
    botao();
  }

  const painel = $('#pr-sub-vale');
  const aberta = () => !painel.hidden && !painel.parentElement.hidden && document.getElementById('views').dataset.view === 'mercado';
  function abrir() {
    if (conta < 0 || !M.jogando(conta)) { conta = M.contaAtiva(); dados = null; }
    desenhar();
    if (M.jogando(conta)) ler();
  }

  let espera = 0;
  function buscar(e) {
    e.preventDefault();
    const q = $('#vl-an-busca').value.trim();
    if (!q || !M.jogando(conta)) { $('#vl-an-busca').focus(); return; }
    for (const moeda of ['gold', 'orb']) M.pedir(conta, { tipo: 'pokemon', ordem: 'menor_preco', moeda, busca: q });
    $('#vl-estado').textContent = 'Buscando no Mercado…';
    clearTimeout(espera);
    espera = setTimeout(ler, 6000);
  }

  function iniciar() {
    $('#vl-atualizar').addEventListener('click', ler);
    $('#vl-comparar').addEventListener('click', comparar);
    $('#vl-form-busca').addEventListener('submit', buscar);
    $('#vl-meu-busca').addEventListener('input', desenhar);
    $('#vl-an-busca').addEventListener('input', desenhar);
    document.querySelectorAll('#pr-sub-vale .vl-campos input, #pr-sub-vale .vl-campos select').forEach((c) => c.addEventListener('input', botao));
    $('#vl-modo').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-m]'); if (!b) return;
      modo = b.dataset.m;
      $('#vl-modo').querySelectorAll('button').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
      document.querySelectorAll('.vl-lado [data-modo]').forEach((x) => { x.hidden = x.dataset.modo !== modo; });
      botao();
    });
    M.ouvir('ofertas', (c, d) => {
      if (aberta() && c === conta && d && d.ofertas && d.ofertas.some((o) => o.especie)) { clearTimeout(espera); espera = setTimeout(ler, 400); }
    });
    // as duas seções da aba Preços: quanto vale (mercado-precos.js) e esta
    $('#pr-sub').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-sub]'); if (!b) return;
      $('#pr-sub').querySelectorAll('button').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
      document.querySelectorAll('.mc-aba[data-aba="precos"] > [data-sub]').forEach((s) => { s.hidden = s.dataset.sub !== b.dataset.sub; });
      if (b.dataset.sub === 'vale') abrir();
    });
    M.aoAbrir('precos', () => { if (!painel.hidden) abrir(); });
    // a conta entrou com esta seção à vista: lê sem precisar clicar
    M.ouvir('sessao', (c, d) => { if (d.estado === 'ativa') setTimeout(() => { if (aberta() && !M.jogando(conta)) abrir(); }, 1500); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
