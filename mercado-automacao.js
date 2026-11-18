// Automação (aba Mercado): caça automática, poção pelo risco e Auto Captura, conta por conta. Quem age é a página do jogo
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
    captura: { ligada: false, soShiny: false, guardar: 0 },
  });
  const inteiro = (v, min, max, base) => { const n = Math.trunc(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : base; };
  // configuração guardada, relida campo a campo (dado antigo ou estragado não liga nada sozinho)
  const lerConfig = () => {
    let salvo = [];
    try { salvo = JSON.parse(localStorage.getItem(CHAVE)) || []; } catch (_) { /* padrão */ }
    return [0, 1, 2, 3].map((i) => {
      const s = salvo[i] || {}, p = padrao();
      const k = s.caca || {}, po = s.pocao || {}, b = s.captura || {};
      return {
        caca: { ligada: k.ligada === true, ordem: k.ordem === 'ouro' ? 'ouro' : 'xp', regiao: typeof k.regiao === 'string' ? k.regiao.slice(0, 40) : '',
          minutos: inteiro(k.minutos, 2, 60, p.caca.minutos), evitarAlerta: k.evitarAlerta === true },
        pocao: { ligada: po.ligada === true },
        captura: { ligada: b.ligada === true, soShiny: b.soShiny === true, guardar: inteiro(b.guardar, 0, 1e6, 0) },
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
  async function enviar(i) {
    const wv = webviewDe(i);
    if (!wv) return;
    try { await wv.executeJavaScript(`window.__pimAuto ? window.__pimAuto.configurar(${JSON.stringify(config[i])}) : false`); } catch (_) { /* conta carregando: entra no próximo "ativa" */ }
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
      window.api.buffAviso('Automação pausada', `${nome(i)}: ${String(d.texto || '').replace(/^\S+\s/, '')}. Veja em Mercado > Automação.`).catch(() => {});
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
  function campoNumero(rotulo, valor, aoMudar) {
    const l = el('label', 'mc-campo', rotulo);
    const i = document.createElement('input');
    i.type = 'text'; i.inputMode = 'numeric'; i.value = fmt(valor);
    i.addEventListener('change', () => { const n = Number(i.value.replace(/\D/g, '')) || 0; i.value = fmt(aoMudar(n)); });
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
  const linhaHunt = (rotulo, l, unidade) => (l ? `${rotulo}: ${l.nome}${l.regiao ? ` (${l.regiao})` : ''} · ${curto(l.valor)} ${unidade}/h · risco ${riscoTxt(l.risco)}` : `${rotulo}: —`);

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
    const ligadas = (i) => ['caca', 'pocao', 'captura'].filter((k) => config[i][k].ligada).length;

    const topo = el('div', 'card mc-form');
    const linhaTopo = el('div', 'mc-campos');
    if (abertas.length > 1) linhaTopo.appendChild(selecao('Conta', abertas.map((i) => [i, `${nome(i)}${ligadas(i) ? ` (${ligadas(i)} ligada${ligadas(i) > 1 ? 's' : ''})` : ''}`]), conta, (v) => { conta = Number(v); resumo = null; atualizar(); }));
    topo.appendChild(linhaTopo);
    topo.appendChild(el('p', 'lv-muted rc-estoque', !r.conectada ? 'Esperando a conta entrar no jogo.'
      : `${r.onde ? `A conta está ${r.onde}.` : 'A conta está caçando.'}${r.temHunt ? '' : ' A extensão /hunt não carregou nesta conta: a caça automática e a poção pelo risco ficam paradas.'}`));
    if (!linhaTopo.childNodes.length) linhaTopo.remove();

    // caça automática
    const k = c.caca, rk = r.caca || {};
    const unidade = k.ordem === 'ouro' ? 'ouro' : 'XP';
    const regioes = [['', 'Todas (a melhor)'], ...(rk.regioes || []).map((x) => [x, x])];
    if (k.regiao && !regioes.some(([v]) => v === k.regiao)) regioes.push([k.regiao, k.regiao]);
    const cartaoCaca = cartao('Caça automática',
      'Faz a conta do /hunt para o pokémon em campo e entra na hunt segura que mais rende, pelo mesmo pedido do mapa do jogo. Só troca quando a melhor rende 10% a mais que a atual, nunca para hunt que mata com um golpe (☠) e nunca no Centro, no Safari, no boss ou na Arena Mística. Espera o fim do combate e a porta de troca do jogo.',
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

    // Auto Captura
    const b = c.captura, rb = r.captura || {};
    const cartaoCaptura = cartao('Auto Captura',
      'Joga uma bola em cada pokémon caído, o mesmo clique da lista "Proximidade para Capturar": uma vez só por pokémon, shiny primeiro, no máximo uma a cada 1,3 s. Usa a bola ligada na automação do jogo (só as compradas com ouro). Com VIP ativo fica parada, porque o jogo já lança. Funciona também no Modo Economia: enquanto ela estiver ligada, o servidor continua mandando os pokémon em campo (um pouco mais de internet), e a cena continua desligada.',
      [chaveComConfirmacao('Ligada nesta conta', b, { titulo: `Ligar a Auto Captura em "${nome(conta)}"?`,
        texto: 'O app vai gastar pokébolas desta conta sozinho. No jogo, o lançamento automático é um benefício do VIP: usar isto sem VIP é decisão sua.', ok: 'Ligar a Auto Captura' }),
      interruptor('Só shiny', b.soShiny, (v) => { b.soShiny = v; mudou(); }),
      campoNumero('Guardar bolas', b.guardar, (n) => { b.guardar = Math.min(n, 1e6); mudou(); return b.guardar; })],
      [`Situação: ${rb.motivo || 'desligada'}${rb.lancadas ? ` · ${fmt(rb.lancadas)} bola${rb.lancadas > 1 ? 's' : ''} desde que a conta entrou` : ''}${rb.ultima ? ` · última: ${rb.ultima.nome || 'pokémon'}${rb.ultima.shiny ? ' (shiny)' : ''}` : ''}`]);

    const registroBox = el('div', 'card mc-lista');
    registroBox.id = 'au-registro';
    alvo.append(topo, cartaoCaca, cartaoPocao, cartaoCaptura, el('h2', 'aj-sec', 'Registro'), registroBox);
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
    if (typeof window.livesSetView === 'function') window.livesSetView('mercado');
    document.querySelector('#mc-abas button[data-aba="automacao"]')?.click();
  };
})();
