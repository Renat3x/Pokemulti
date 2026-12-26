// Automação > Caça: caça automática e poção pelo risco, conta por conta. Quem age é a página do jogo
// (automacao, em webview-preload.js); aqui só se liga, desliga e escolhe. A configuração fica neste computador.
// Ideia da extensão "Pokeidle Bot Manager" (samufelassis-bit); o código é deste app.
(() => {
  'use strict';
  const M = window.Mercado;
  if (!M) return;
  const { el, limpar, fmt } = M;
  const CHAVE = 'pim-automacao-v1';
  const padrao = () => ({
    caca: { ligada: false, ordem: 'xp', regiao: '', minutos: 5, evitarAlerta: false },
    pocao: { ligada: false },
    rota: { ligada: false, minutos: 10 },
  });
  const inteiro = (v, min, max, base) => { const n = Math.trunc(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : base; };
  // configuração guardada, relida campo a campo (dado antigo ou estragado não liga nada sozinho)
  const lerConfig = () => {
    let salvo = [];
    try { salvo = JSON.parse(localStorage.getItem(CHAVE)) || []; } catch (_) { /* padrão */ }
    return [0, 1, 2, 3].map((i) => {
      const s = salvo[i] || {}, p = padrao();
      const k = s.caca || {}, po = s.pocao || {}, ro = s.rota || {};
      return {
        caca: { ligada: k.ligada === true, ordem: k.ordem === 'ouro' ? 'ouro' : 'xp', regiao: typeof k.regiao === 'string' ? k.regiao.slice(0, 40) : '',
          minutos: inteiro(k.minutos, 2, 60, p.caca.minutos), evitarAlerta: k.evitarAlerta === true },
        pocao: { ligada: po.ligada === true },
        rota: { ligada: ro.ligada === true, minutos: inteiro(ro.minutos, 3, 30, p.rota.minutos) },
      };
    });
  };
  const config = lerConfig();
  const salvar = () => { try { localStorage.setItem(CHAVE, JSON.stringify(config)); } catch (_) { /* sem espaço */ } };
  const registro = [[], [], [], []];
  const alertou = [0, 0, 0, 0];
  let conta = 0;
  let resumo = null;

  const nome = (i) => (typeof state !== 'undefined' && state.cells[i] ? state.cells[i].name : `Conta ${i + 1}`);
  const webviewDe = (i) => (typeof cells !== 'undefined' && cells[i] && i < state.layout ? cells[i].wv : null);
  async function enviar(i, extra) {
    const wv = webviewDe(i);
    if (!wv) return;
    try { await wv.executeJavaScript(`window.__pimAuto ? window.__pimAuto.configurar(${JSON.stringify({ ...config[i], ...extra })}) : false`); } catch (_) { /* conta carregando: entra no próximo "ativa" */ }
  }
  async function lerResumo() {
    const wv = webviewDe(conta);
    if (!wv) return null;
    try {
      const txt = await wv.executeJavaScript('window.__pimAuto ? window.__pimAuto.resumo() : ""');
      return txt ? JSON.parse(txt) : null;
    } catch (_) { return null; }
  }

  // a página nova do jogo começa sem configuração: cada vez que a conta entra, recebe a dela
  M.ouvir('sessao', (i, d) => { if (d.estado === 'ativa') enviar(i); });
  M.ouvir('automacao', (i, d) => {
    registro[i].unshift(String(d.texto || '').slice(0, 180));
    registro[i].length = Math.min(registro[i].length, 100);
    if (d.alerta && Date.now() - alertou[i] > 1800000 && window.api && window.api.buffAviso) {
      alertou[i] = Date.now();
      window.api.buffAviso('Automação pausada', `${nome(i)}: ${String(d.texto || '').replace(/^\S+\s/, '')}. Veja em Automação > Caça.`).catch(() => {});
    }
    if (visivel() && i === conta) desenharRegistro();
  });

  const visivel = () => {
    const p = document.querySelector('.mc-aba[data-aba="automacao"]');
    return !!p && !p.hidden && document.getElementById('views').dataset.view === 'mercado';
  };
  const mudou = () => { salvar(); enviar(conta); };

  function selecao(rotulo, opcoes, valor, aoMudar) {
    const l = el('label', 'mc-campo', rotulo);
    const s = document.createElement('select');
    for (const [v, t] of opcoes) { const o = document.createElement('option'); o.value = String(v); o.textContent = t; s.appendChild(o); }
    s.value = String(valor);
    s.addEventListener('change', () => aoMudar(s.value));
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
  // ligar pede confirmação (a automação mexe na conta de verdade); desligar é na hora
  const chaveComConfirmacao = (rotulo, regra, pergunta) => interruptor(rotulo, regra.ligada, async (v, caixa) => {
    if (v && pergunta) {
      const ok = await window.pimConfirmar({ titulo: pergunta.titulo, texto: pergunta.texto, ok: pergunta.ok });
      if (!ok) { caixa.checked = false; return; }
    }
    regra.ligada = v;
    mudou();
    atualizar();
  });
  const pct = (x) => (x == null ? '—' : `${Math.round(x * 100)}%`);
  const curto = (n) => {
    const v = Number(n) || 0;
    if (v >= 1e9) return `${(v / 1e9).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} bi`;
    if (v >= 1e6) return `${(v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi`;
    if (v >= 1e3) return `${(v / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`;
    return fmt(v);
  };
  const riscoTxt = (r) => (r == null ? '' : r >= 100 ? '☠' : r >= 50 ? `⚠ ${r}%` : `${r}%`);
  const linhaHunt = (rotulo, l, unidade) => (l ? `${rotulo}: ${l.nome}${l.prey ? ' · Prey do dia' : ''}${l.regiao ? ` (${l.regiao})` : ''} · ${curto(l.valor)} ${unidade}/h · risco ${riscoTxt(l.risco)}` : `${rotulo}: —`);

  const perguntaRota = (i) => ({ titulo: `Ligar a rota de captura em "${nome(i)}"?`,
    texto: 'Uma vez por semana o app vai levar esta conta por todas as hunts seguras liberadas, uma a uma, até capturar 1 pokémon em cada. Leva horas e passa por hunts que rendem pouco: acompanhe o registro na primeira vez.', ok: 'Ligar a rota' });
  const confirmarRota = (i) => window.pimConfirmar(perguntaRota(i));

  function cartao(titulo, ajuda, campos, estado) {
    const c = el('div', 'card mc-form');
    c.appendChild(el('h3', 'rc-titulo', titulo));
    c.appendChild(el('p', 'lv-muted rc-estoque', ajuda));
    const linha = el('div', 'mc-campos');
    for (const x of campos) if (x) linha.appendChild(x);
    c.appendChild(linha);
    for (const t of estado) if (t) c.appendChild(el('p', 'lv-muted rc-estoque', t));
    return c;
  }

  function desenharRegistro() {
    const alvo = document.getElementById('au-registro');
    if (!alvo) return;
    limpar(alvo);
    if (!registro[conta].length) { alvo.appendChild(el('div', 'lv-muted mc-vazio', 'Nada aconteceu desde que o app abriu.')); return; }
    for (const linha of registro[conta].slice(0, 30)) {
      const l = el('div', 'mc-linha'); const i = el('div', 'mc-info');
      i.appendChild(el('small', '', linha));
      l.appendChild(i); alvo.appendChild(l);
    }
  }

  function desenhar() {
    const alvo = document.getElementById('au-corpo');
    if (!alvo) return;
    limpar(alvo);
    const abertas = [0, 1, 2, 3].filter((i) => webviewDe(i));
    if (!abertas.length) { alvo.appendChild(el('div', 'lv-muted mc-vazio', 'Abra uma conta para configurar a automação.')); return; }
    if (!abertas.includes(conta)) conta = abertas[0];
    const c = config[conta], r = resumo || {};
    const ligadas = (i) => ['caca', 'pocao', 'rota'].filter((k) => config[i][k].ligada).length;

    // matriz do layout novo: automações nas linhas, contas nas colunas; clicar no nome da conta abre o detalhe dela embaixo
    const matriz = el('div', 'card au-matriz');
    matriz.style.setProperty('--au-n', String(abertas.length));
    matriz.appendChild(el('span', 'au-canto', 'Liga e desliga por conta'));
    for (const i of abertas) {
      const b = el('button', 'au-conta', `${nome(i)}${ligadas(i) ? ` · ${ligadas(i)}` : ''}`);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(i === conta));
      b.title = `Ver e ajustar a automação de ${nome(i)}`;
      b.addEventListener('click', () => { conta = i; resumo = null; atualizar(); });
      matriz.appendChild(b);
    }
    for (const [k, titulo, ajuda] of [['caca', 'Caça automática', 'troca para a hunt segura que mais rende'], ['pocao', 'Poção pelo risco', 'a barra de poção acompanha o risco da hunt'], ['rota', 'Rota de captura', '1 captura por hunt a cada semana do Top Catch']]) {
      const cab = el('div', 'au-linha-cab');
      cab.append(el('b', '', titulo), el('small', '', ajuda));
      matriz.appendChild(cab);
      for (const i of abertas) {
        const celula = el('label', 'au-cel');
        const sw = document.createElement('input');
        sw.type = 'checkbox'; sw.className = 'sw'; sw.checked = config[i][k].ligada;
        sw.setAttribute('aria-label', `${titulo} em ${nome(i)}`);
        sw.addEventListener('change', async () => {
          if (sw.checked && k === 'rota' && !(await confirmarRota(i))) { sw.checked = false; return; }
          if (sw.checked && k === 'caca') {
            const ok = await window.pimConfirmar({ titulo: `Ligar a caça automática em "${nome(i)}"?`,
              texto: 'O app vai trocar a hunt desta conta sozinho, seguindo a conta do /hunt (uma estimativa). Pode cair numa hunt pior do que parece se a estimativa errar: acompanhe o registro nas primeiras horas.', ok: 'Ligar a caça automática' });
            if (!ok) { sw.checked = false; return; }
          }
          config[i][k].ligada = sw.checked;
          salvar(); enviar(i); atualizar();
        });
        celula.appendChild(sw);
        celula.appendChild(el('small', '', config[i][k].ligada ? 'ligada' : 'desligada'));
        matriz.appendChild(celula);
      }
    }

    const topo = el('div', 'card mc-form');
    topo.appendChild(el('h3', 'rc-titulo', `Detalhe · ${nome(conta)}`));
    topo.appendChild(el('p', 'lv-muted rc-estoque', !r.conectada ? 'Esperando a conta entrar no jogo.'
      : `${r.onde ? `A conta está ${r.onde}.` : 'A conta está caçando.'}${r.temHunt ? '' : ' A extensão /hunt não carregou nesta conta: a caça automática e a poção pelo risco ficam paradas.'}`));

    // caça automática
    const k = c.caca, rk = r.caca || {};
    const unidade = k.ordem === 'ouro' ? 'ouro' : 'XP';
    const regioes = [['', 'Todas (a melhor)'], ...(rk.regioes || []).map((x) => [x, x])];
    if (k.regiao && !regioes.some(([v]) => v === k.regiao)) regioes.push([k.regiao, k.regiao]);
    const cartaoCaca = cartao('Caça automática',
      'Faz a conta do /hunt para o pokémon em campo e entra na hunt segura que mais rende, pelo mesmo pedido do mapa do jogo. A hunt com o Prey do dia entra assim que rende mais que a atual; as outras, só quando rendem 10% a mais. Nunca vai para hunt que mata com um golpe (☠) e nunca troca no Centro, no Safari, no boss ou na Arena Mística. Espera o fim do combate e a porta de troca do jogo.',
      [chaveComConfirmacao('Ligada nesta conta', k, { titulo: `Ligar a caça automática em "${nome(conta)}"?`,
        texto: 'O app vai trocar a hunt desta conta sozinho, seguindo a conta do /hunt (uma estimativa). Pode cair numa hunt pior do que parece se a estimativa errar: acompanhe o registro nas primeiras horas.', ok: 'Ligar a caça automática' }),
      selecao('Render mais', [['xp', 'XP/h do pokémon'], ['ouro', 'Ouro/h']], k.ordem, (v) => { k.ordem = v === 'ouro' ? 'ouro' : 'xp'; mudou(); }),
      selecao('Região', regioes, k.regiao, (v) => { k.regiao = v; mudou(); }),
      selecao('Refazer a conta a cada', [[2, '2 min'], [5, '5 min'], [10, '10 min'], [15, '15 min'], [30, '30 min'], [60, '1 h']], k.minutos, (v) => { k.minutos = inteiro(v, 2, 60, 5); mudou(); }),
      interruptor('Evitar ⚠ (50%+ de risco)', k.evitarAlerta, (v) => { k.evitarAlerta = v; mudou(); })],
      [k.ligada || rk.atual ? linhaHunt('Agora', rk.atual, unidade) : '',
        k.ligada || rk.melhor ? linhaHunt('Melhor segura', rk.melhor, unidade) : '',
        `Situação: ${rk.motivo || 'desligada'}${rk.trocas ? ` · ${rk.trocas} troca${rk.trocas > 1 ? 's' : ''} desde que a conta entrou` : ''}`]);

    // poção pelo risco
    const rp = r.pocao || {};
    const cartaoPocao = cartao('Poção pelo risco',
      'Ajusta a barra "usar poção abaixo de" da automação do jogo ao risco da hunt atual: 100% menos o risco, arredondado para cima de 10 em 10 (risco de 20% usa a poção abaixo de 80%). De 50% de risco para cima, deixa a vida quase sempre cheia (95%). Precisa da poção automática ligada no jogo.',
      [chaveComConfirmacao('Ligada nesta conta', c.pocao, null)],
      [`Barra no jogo agora: ${pct(rp.limiar)}${rp.alvo != null ? ` · alvo ${pct(rp.alvo)} (risco ${rp.risco}%)` : ''}`, `Situação: ${rp.motivo || 'desligada'}`]);

    // rota de captura
    const ro = c.rota, rr = r.rota || {};
    const recomecar = el('button', 'btn', 'Recomeçar esta semana');
    recomecar.type = 'button';
    recomecar.title = 'Apaga o progresso da semana: a rota monta a fila de novo e passa por todas as hunts outra vez';
    recomecar.addEventListener('click', async () => {
      if (!(await window.pimConfirmar({ titulo: 'Recomeçar a rota desta semana?', texto: 'A rota volta para a primeira hunt e passa por todas de novo.', ok: 'Recomeçar' }))) return;
      await enviar(conta, { recomecarRota: true });
      atualizar();
    });
    const cartaoRota = cartao('Rota de captura (Top Catch)',
      'A cada virada semanal do Top Catch (sábado, 23:59) passa por todas as hunts seguras liberadas para o pokémon em campo, da de nível mais baixo para a mais alta: entra, espera 1 captura e vai para a próxima. Sem captura no tempo máximo, ou se o jogo não deixar entrar, pula. Enquanto a rota roda, a caça automática por XP/Ouro espera; no fim ela volta sozinha. Ligar no meio da semana faz a rota desta semana na hora. Deixe a captura automática e a Recompra de pokébolas ligadas.',
      [chaveComConfirmacao('Ligada nesta conta', ro, perguntaRota(conta)),
        selecao('Tempo máximo por hunt', [[3, '3 min'], [5, '5 min'], [10, '10 min'], [15, '15 min'], [20, '20 min'], [30, '30 min']], ro.minutos, (v) => { ro.minutos = inteiro(v, 3, 30, 10); mudou(); }),
        rr.daSemana ? recomecar : null],
      [rr.daSemana ? `Esta semana: ${rr.feitas}/${rr.total} hunts · ${rr.capturas} captura${rr.capturas === 1 ? '' : 's'} · ${rr.pulados} pulada${rr.pulados === 1 ? '' : 's'}${rr.atual ? ` · agora: ${rr.atual}` : rr.total ? ' · concluída' : ''}` : (ro.ligada ? 'Montando a fila da semana…' : ''),
        ro.ligada && !c.caca.ligada && !rr.atual ? 'Fora da rota a conta fica onde está (a caça automática está desligada).' : '']);

    const registroBox = el('div', 'card mc-lista');
    registroBox.id = 'au-registro';
    alvo.append(matriz, topo, cartaoCaca, cartaoPocao, cartaoRota, el('h2', 'aj-sec', `Registro · ${nome(conta)}`), registroBox);
    desenharRegistro();
  }

  // repinta só quando o que aparece mudou (repintar a toda hora tiraria o foco do campo em que a pessoa está digitando)
  let assinatura = '';
  async function atualizar(sempre = true) {
    resumo = await lerResumo();
    const nova = JSON.stringify([conta, config[conta], resumo]);
    const digitando = document.activeElement && document.activeElement.closest && document.activeElement.closest('#au-corpo input, #au-corpo select');
    if (!sempre && (nova === assinatura || digitando)) return;
    assinatura = nova;
    desenhar();
  }
  M.aoAbrir('automacao', () => atualizar());
  setInterval(() => { if (visivel()) atualizar(false); }, 3000);

  // o atalho do menu da conta: abre direto nesta conta
  window.abrirAutomacao = (i) => {
    conta = i;
    if (typeof window.livesSetView === 'function') window.livesSetView('automacao');
    document.querySelector('#mc-abas button[data-aba="automacao"]')?.click();
  };
})();
