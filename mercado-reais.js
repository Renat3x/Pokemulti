// Gemas em reais (Mercado > Preços de pokémon): o quanto as Gemas valem no saque do jogo, convertido pelo dólar do Banco Central.
// O jogo cota a Gema em USDT (US$ 0,01 cada; quando a conta abre o Depósito ou o Saque, vale o preço de saque que ele mostrar ali).
// É só uma referência na tela: o app não saca, não deposita e não lê endereço nem saldo da carteira.
(function (raiz) {
  'use strict';
  const PADRAO_USD = 0.01;
  const formato = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  // R$ de uma quantia em Gemas: o valor digitado por 1.000 Gemas manda; sem ele, preço da Gema em dólar × dólar do dia. null = sem base.
  function emReais(gemas, { manual = 0, usd = PADRAO_USD, dolar = 0 } = {}) {
    const n = Number(gemas);
    if (!Number.isFinite(n) || n < 0) return null;
    if (manual > 0) return (n * manual) / 1000;
    return usd > 0 && dolar > 0 ? n * usd * dolar : null;
  }
  // "56,57", "1.234,50" ou "56.57" -> número; vazio ou inválido -> 0
  function lerValor(s) {
    let t = String(s || '').replace(/[^\d.,]/g, '');
    if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
    const n = Number(t);
    return Number.isFinite(n) && n > 0 && n < 1e6 ? n : 0;
  }
  if (raiz.__PIM_TESTE__) { raiz.__PIM_REAIS__ = { emReais, lerValor }; return; }

  const M = raiz.Mercado;
  if (!M) return;
  const $ = (s) => document.querySelector(s);
  const CHAVE = 'pim-gemas-reais-v1';
  const VALE_MS = 12 * 3600000;
  const g = { ligado: true, manual: 0, usd: PADRAO_USD, dolar: 0, data: '', em: 0 };
  try {
    const s = JSON.parse(localStorage.getItem(CHAVE)) || {};
    if (s.ligado === false) g.ligado = false;
    for (const k of ['manual', 'dolar', 'em']) if (Number(s[k]) > 0) g[k] = Number(s[k]);
    if (s.usd > 0 && s.usd < 1) g.usd = s.usd;
    if (typeof s.data === 'string') g.data = s.data.slice(0, 10);
  } catch (_) { /* começa do padrão */ }
  const salvar = () => { try { localStorage.setItem(CHAVE, JSON.stringify(g)); } catch (_) { /* vale até fechar */ } };
  const ouvintes = [];
  let erro = '';
  const texto = (gemas) => { const v = g.ligado ? emReais(gemas, g) : null; return v == null ? '' : formato.format(v); };

  function pintar() {
    const alvo = $('#pr-reais-estado');
    if (!alvo) return;
    $('#pr-reais-campo').hidden = !g.ligado;
    const mil = emReais(1000, g);
    const usd = g.usd.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
    alvo.textContent = !g.ligado ? '' : g.manual > 0 ? `1.000 Gemas = ${formato.format(mil)}, o valor que você digitou.`
      : mil != null ? `1.000 Gemas ≈ ${formato.format(mil)}: US$ ${usd} por Gema e dólar a ${formato.format(g.dolar)} (Banco Central, ${g.data}).${erro ? ' Não deu para atualizar o dólar agora.' : ''}`
        : erro ? 'Não deu para buscar o dólar agora. Digite quanto valem 1.000 Gemas ou tente mais tarde.' : 'Buscando o dólar…';
  }
  const mudou = () => { pintar(); for (const f of ouvintes) f(); };
  let buscando = false;
  async function atualizar() {
    if (!g.ligado || g.manual > 0 || buscando || (g.dolar > 0 && Date.now() - g.em < VALE_MS) || !raiz.api || !raiz.api.dolar) return;
    buscando = true;
    try {
      const r = await raiz.api.dolar();
      if (r && r.valor > 0) { g.dolar = r.valor; g.data = r.data; g.em = Date.now(); erro = ''; salvar(); } else erro = (r && r.erro) || 'sem resposta';
    } catch (_) { erro = 'sem resposta'; } finally { buscando = false; }
    mudou();
  }
  // o preço de saque que o próprio jogo mostra à conta (só chega quando você abre o Depósito ou o Saque)
  M.ouvir('preco-gema', (_conta, d) => {
    const v = Number(d.saque);
    if (!(v > 0 && v < 1) || v === g.usd) return;
    g.usd = v; salvar(); mudou();
  });
  const chave = $('#pr-reais'), campo = $('#pr-reais-mil');
  if (chave && campo) {
    chave.checked = g.ligado;
    campo.value = g.manual > 0 ? g.manual.toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : '';
    chave.addEventListener('change', () => { g.ligado = chave.checked; salvar(); mudou(); atualizar(); });
    campo.addEventListener('change', () => { g.manual = lerValor(campo.value); if (!g.manual) campo.value = ''; salvar(); mudou(); atualizar(); });
    M.aoAbrir('precos', atualizar);
    pintar();
  }
  raiz.GemasReais = { texto, aoMudar: (f) => ouvintes.push(f) };
})(typeof window !== 'undefined' ? window : globalThis);
