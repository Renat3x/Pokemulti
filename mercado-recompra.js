// Recompra (Automação > Recompra): os valores de cada conta, o estoque e o registro das compras. Quem compra é a página do jogo (recompra, em
// webview-preload.js): aqui só se escolhe o que manter e se liga ou desliga, conta por conta. A configuração fica neste computador.
(() => {
  'use strict';
  const M = window.Mercado;
  if (!M) return;
  const { el, limpar, fmt } = M;
  const CHAVE = 'pim-recompra-v1';
  const ULTRA_BALL = 4, ULTIMATE_POTION = 204, MAX_ESTOQUE = 10000000;
  const padrao = () => ({
    ligada: false,
    bolas: { liga: true, id: ULTRA_BALL, manter: 30000, abaixo: 5000 },
    revives: { liga: true, id: 0, manter: 500, abaixo: 100 },   // contados juntos; compra sempre o mais barato
    pocoes: { liga: true, id: ULTIMATE_POTION, manter: 5000, abaixo: 2000 },   // id 0: a de melhor custo-benefício no pokémon ativo
    ouroMinimo: 1000000,
  });
  const inteiro = (v, max) => Math.min(max, Math.max(0, Math.trunc(Number(v)) || 0));
  const limparRegra = (r, base) => ({ liga: r && typeof r.liga === 'boolean' ? r.liga : base.liga, id: r ? inteiro(r.id, 1e9) : base.id,
    manter: r ? inteiro(r.manter, MAX_ESTOQUE) : base.manter, abaixo: r ? inteiro(r.abaixo, MAX_ESTOQUE) : base.abaixo });
  // configuração guardada, relida campo a campo (dado antigo ou estragado não deixa regra vazia)
  const lerConfig = () => {
    let salvo = [];
    try { salvo = JSON.parse(localStorage.getItem(CHAVE)) || []; } catch (_) { /* padrão */ }
    return [0, 1, 2, 3].map((i) => {
      const s = salvo[i], p = padrao();
      if (!s || typeof s !== 'object') return p;
      return { ligada: s.ligada === true, bolas: limparRegra(s.bolas, p.bolas), revives: limparRegra(s.revives, p.revives), pocoes: limparRegra(s.pocoes, p.pocoes),
        ouroMinimo: inteiro(s.ouroMinimo ?? p.ouroMinimo, 1e12) };
    });
  };
  const config = lerConfig();
  const salvar = () => { try { localStorage.setItem(CHAVE, JSON.stringify(config)); } catch (_) { /* sem espaço */ } };
  const registro = [[], [], [], []];   // as últimas linhas de cada conta (a página do jogo perde as dela ao recarregar)
  let conta = 0;
  let resumo = null;
  const alertou = [0, 0, 0, 0];

  const nome = (i) => (typeof state !== 'undefined' && state.cells[i] ? state.cells[i].name : `Conta ${i + 1}`);
  const webviewDe = (i) => (typeof cells !== 'undefined' && cells[i] && i < state.layout ? cells[i].wv : null);
  async function enviar(i) {
    const wv = webviewDe(i);
    if (!wv) return;
    try { await wv.executeJavaScript(`window.__pimRecompra ? window.__pimRecompra.configurar(${JSON.stringify(config[i])}) : false`); } catch (_) { /* conta carregando: entra no próximo "ativa" */ }
  }
  async function lerResumo() {
    const wv = webviewDe(conta);
    if (!wv) return null;
    try {
      const txt = await wv.executeJavaScript('window.__pimRecompra ? window.__pimRecompra.resumo() : ""');
      return txt ? JSON.parse(txt) : null;
    } catch (_) { return null; }
  }

  // a página nova do jogo começa sem configuração: cada vez que a conta entra, recebe a dela
  M.ouvir('sessao', (i, d) => { if (d.estado === 'ativa') enviar(i); });
  M.ouvir('recompra', (i, d) => {
    registro[i].unshift(String(d.texto || '').slice(0, 160));
    registro[i].length = Math.min(registro[i].length, 100);
    if (d.alerta && Date.now() - alertou[i] > 1800000 && window.api && window.api.buffAviso) {
      alertou[i] = Date.now();
      window.api.buffAviso('Recompra pausada', `${nome(i)}: 3 compras seguidas não deram certo. A recompra tenta de novo em 2 min; o motivo está em Automação > Recompra.`).catch(() => {});
    }
    if (visivel() && i === conta) desenharRegistro();
  });

  const visivel = () => {
    const p = document.querySelector('.mc-aba[data-aba="recompra"]');
    return !!p && !p.hidden && document.getElementById('views').dataset.view === 'mercado';
  };

  function campoNumero(rotulo, valor, aoMudar) {
    const l = el('label', 'mc-campo', rotulo);
    const i = document.createElement('input');
    i.type = 'text'; i.inputMode = 'numeric'; i.value = fmt(valor);
    i.addEventListener('change', () => {
      const n = Number(i.value.replace(/\D/g, '')) || 0;
      aoMudar(n);
      i.value = fmt(n);
    });
    l.appendChild(i);
    return l;
  }
  function selecao(rotulo, opcoes, valor, aoMudar) {
    const l = el('label', 'mc-campo', rotulo);
    const s = document.createElement('select');
    for (const [v, t] of opcoes) { const o = document.createElement('option'); o.value = String(v); o.textContent = t; s.appendChild(o); }
    s.value = String(valor);
    s.addEventListener('change', () => aoMudar(Number(s.value)));
    l.appendChild(s);
    return l;
  }
  function interruptor(rotulo, ligado, aoMudar) {
    const l = el('label', 'mc-campo mc-sw', `${rotulo} `);
    const i = document.createElement('input');
    i.type = 'checkbox'; i.className = 'sw'; i.checked = ligado;
    i.addEventListener('change', () => aoMudar(i.checked, i));
    l.appendChild(i);
    return l;
  }
  const mudou = () => { salvar(); enviar(conta); };

  function grupo(titulo, estoque, regra, extra) {
    const c = el('div', 'card mc-form');
    c.appendChild(el('h3', 'rc-titulo', titulo));
    const campos = el('div', 'mc-campos');
    campos.appendChild(interruptor('Comprar', regra.liga, (v) => { regra.liga = v; mudou(); }));
    if (extra) campos.appendChild(extra);
    campos.append(
      campoNumero('Recomprar abaixo de', regra.abaixo, (n) => { regra.abaixo = Math.min(n, MAX_ESTOQUE); mudou(); }),
      campoNumero('Manter', regra.manter, (n) => { regra.manter = Math.min(n, MAX_ESTOQUE); mudou(); }));
    c.append(campos, el('p', 'lv-muted rc-estoque', estoque));
    return c;
  }

  function desenharRegistro() {
    const alvo = document.getElementById('rc-registro');
    if (!alvo) return;
    limpar(alvo);
    if (!registro[conta].length) { alvo.appendChild(el('div', 'lv-muted mc-vazio', 'Nenhuma compra desde que o app abriu.')); return; }
    for (const linha of registro[conta].slice(0, 30)) {
      const l = el('div', 'mc-linha'); const i = el('div', 'mc-info');
      i.appendChild(el('small', '', linha));
      l.appendChild(i); alvo.appendChild(l);
    }
  }

  function desenhar() {
    const alvo = document.getElementById('rc-corpo');
    if (!alvo) return;
    limpar(alvo);
    const abertas = [0, 1, 2, 3].filter((i) => webviewDe(i));
    if (!abertas.length) { alvo.appendChild(el('div', 'lv-muted mc-vazio', 'Abra uma conta para configurar a recompra.')); return; }
    if (!abertas.includes(conta)) conta = abertas[0];
    const c = config[conta], r = resumo || {};

    // matriz do layout novo: o que comprar nas linhas, contas nas colunas; o nome da conta abre o detalhe dela embaixo
    const matriz = el('div', 'card au-matriz');
    matriz.style.setProperty('--au-n', String(abertas.length));
    matriz.appendChild(el('span', 'au-canto', 'Liga e desliga por conta'));
    for (const i of abertas) {
      const b = el('button', 'au-conta', nome(i));
      b.type = 'button';
      b.setAttribute('aria-pressed', String(i === conta));
      b.title = `Ver e ajustar a recompra de ${nome(i)}`;
      b.addEventListener('click', () => { conta = i; resumo = null; atualizar(); });
      matriz.appendChild(b);
    }
    for (const [k, titulo, ajuda] of [['ligada', 'Recompra', 'liga a compra no Market do NPC'], ['pocoes', 'Poções', 'mantém o estoque de poções'], ['revives', 'Revives', 'compra sempre o mais barato'], ['bolas', 'Pokébolas', 'a pokébola escolhida no detalhe']]) {
      const cab = el('div', 'au-linha-cab');
      cab.append(el('b', '', titulo), el('small', '', ajuda));
      matriz.appendChild(cab);
      for (const i of abertas) {
        const ligado = k === 'ligada' ? config[i].ligada : config[i][k].liga;
        const celula = el('label', 'au-cel');
        const sw = document.createElement('input');
        sw.type = 'checkbox'; sw.className = 'sw'; sw.checked = ligado;
        sw.setAttribute('aria-label', `${titulo} em ${nome(i)}`);
        sw.addEventListener('change', async () => {
          if (k === 'ligada' && sw.checked) {
            const ok = await window.pimConfirmar({ titulo: `Ligar a recompra em "${nome(i)}"?`,
              texto: `O app vai gastar ouro de verdade nesta conta, no Market do NPC, seguindo os valores desta tela. Ele nunca deixa o ouro abaixo de ${fmt(config[i].ouroMinimo)}.`, ok: 'Ligar a recompra' });
            if (!ok) { sw.checked = false; return; }
          }
          if (k === 'ligada') config[i].ligada = sw.checked; else config[i][k].liga = sw.checked;
          salvar(); enviar(i); atualizar();
        });
        celula.append(sw, el('small', '', ligado ? 'ligada' : 'desligada'));
        matriz.appendChild(celula);
      }
    }

    const topo = el('div', 'card mc-form');
    topo.appendChild(el('h3', 'rc-titulo', `Detalhe · ${nome(conta)}`));
    const linhaTopo = el('div', 'mc-campos');
    linhaTopo.appendChild(interruptor('Recompra ligada nesta conta', c.ligada, async (v, caixa) => {
      if (v) {
        const ok = await window.pimConfirmar({ titulo: `Ligar a recompra em "${nome(conta)}"?`,
          texto: `O app vai gastar ouro de verdade nesta conta, no Market do NPC, seguindo os valores desta tela. Ele nunca deixa o ouro abaixo de ${fmt(c.ouroMinimo)}. Você pode desligar quando quiser.`,
          ok: 'Ligar a recompra' });
        if (!ok) { caixa.checked = false; return; }
      }
      c.ligada = v;
      mudou();
      atualizar();
    }));
    linhaTopo.appendChild(campoNumero('Ouro mínimo', c.ouroMinimo, (n) => { c.ouroMinimo = n; mudou(); }));
    topo.append(linhaTopo, el('p', 'lv-muted rc-estoque', !r.conectada ? 'Esperando a conta entrar no jogo.' : `${fmt(r.ouro || 0)} ouro${r.pausada ? ' · pausada por 2 min depois de 3 falhas' : ''}`));

    const bolas = r.bolas && r.bolas.length ? r.bolas : [{ id: ULTRA_BALL, nome: 'Ultra Ball', tem: 0 }];
    const bola = bolas.find((b) => b.id === c.bolas.id);
    const seletorBola = selecao('Pokébola', bolas.map((b) => [b.id, b.preco ? `${b.nome} (${fmt(b.preco)} ouro)` : b.nome]), c.bolas.id, (id) => { c.bolas.id = id; mudou(); atualizar(); });

    const pocoes = r.pocoes || [];
    // antes de a conta entrar a lista ainda não veio: a escolha guardada continua aparecendo
    const opcoesPocao = pocoes.length ? pocoes.map((p) => [p.id, `${p.nome} (${fmt(p.preco)} ouro)`]) : c.pocoes.id ? [[c.pocoes.id, c.pocoes.id === ULTIMATE_POTION ? 'Ultimate Potion' : `Poção #${c.pocoes.id}`]] : [];
    const seletorPocao = selecao('Poção', [[0, 'Melhor custo-benefício'], ...opcoesPocao], c.pocoes.id, (id) => { c.pocoes.id = id; mudou(); atualizar(); });
    const somar = (l) => (l || []).reduce((s, x) => s + (x.tem || 0), 0);
    const escolhida = pocoes.find((p) => p.id === r.pocaoEscolhida);
    const notaPocao = c.pocoes.id === 0 ? (escolhida ? ` · a melhor agora é ${escolhida.nome}${escolhida.custo != null ? ` (${escolhida.custo.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} ouro por HP útil)` : ''}` : ' · espera o pokémon ativo') : '';

    const registroBox = el('div', 'card mc-lista');
    registroBox.id = 'rc-registro';
    alvo.append(matriz, topo,
      grupo('Poções', `Tem ${fmt(somar(pocoes))} no total${notaPocao}`, c.pocoes, seletorPocao),
      grupo('Revives', `Tem ${fmt(somar(r.revives))} no total · compra sempre o mais barato`, c.revives),
      grupo('Pokébolas', `Tem ${fmt(bola ? bola.tem || 0 : 0)}`, c.bolas, seletorBola),
      el('h2', 'aj-sec', `Registro · ${nome(conta)}`), registroBox);
    desenharRegistro();
  }

  // repinta só quando o que aparece mudou: repintar a toda hora tiraria o foco do campo em que a pessoa está digitando
  let assinatura = '';
  async function atualizar(sempre = true) {
    resumo = await lerResumo();
    const nova = JSON.stringify([conta, resumo]);
    const digitando = document.activeElement && document.activeElement.closest && document.activeElement.closest('#rc-corpo input, #rc-corpo select');
    if (!sempre && (nova === assinatura || digitando)) return;
    assinatura = nova;
    desenhar();
  }
  M.aoAbrir('recompra', () => atualizar());
  setInterval(() => { if (visivel()) atualizar(false); }, 3000);

  // o atalho do menu da conta: abre direto nesta conta
  window.abrirRecompra = (i) => {
    conta = i;
    if (typeof window.livesSetView === 'function') window.livesSetView('automacao');
    document.querySelector('#mc-abas button[data-aba="recompra"]')?.click();
  };
})();
