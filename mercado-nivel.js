// Guia > Farm > Tempo para o nível: quanto falta para um pokémon (ou o treinador) chegar ao nível escolhido, no ritmo de XP medido agora.
// A curva de XP é a do jogo (shared/boost-atrasados.mjs, xpTotalDoNivel), a mesma do pokémon e do treinador. Só leitura.
(function (raiz) {
  'use strict';
  const FOLGA = 5;            // o pokémon só é usado até 5 níveis acima do treinador (shared/pokemon-nivel-treinador.mjs)
  const NIVEL_MAX = 1000000;
  const xpDe = (L) => (L <= 1 ? 0 : Math.round((50 / 3) * (L ** 3 - 6 * L ** 2 + 17 * L - 12)));
  function nivelDe(xp) {
    let a = 1, b = NIVEL_MAX;
    while (b - a > 1) { const m = Math.floor((a + b) / 2); if (xpDe(m) <= xp) a = m; else b = m; }
    return a;
  }
  // xp de agora (nunca menos que o começo do nível) -> quanto falta e em quantas horas; horas = null sem ritmo
  function calcular({ level, xp }, alvo, porHora) {
    const tem = Math.max(Number(xp) || 0, xpDe(level));
    const falta = Math.max(0, xpDe(alvo) - tem);
    return { falta, horas: porHora > 0 ? falta / porHora : null, em24h: porHora > 0 ? nivelDe(tem + porHora * 24) : null };
  }
  function tempo(horas) {
    if (horas == null || !Number.isFinite(horas)) return '—';
    const m = Math.ceil(horas * 60 - 1e-9);
    if (m < 60) return `${m} min`;
    if (m < 48 * 60) return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
    const h = Math.round(m / 60), d = Math.floor(h / 24);
    return d >= 60 ? `${d.toLocaleString('pt-BR')} dias` : `${d} dias${h % 24 ? ` ${h % 24} h` : ''}`;
  }
  if (raiz.__PIM_TESTE__) { raiz.__PIM_NIVEL__ = { xpDe, nivelDe, calcular, tempo, FOLGA }; return; }

  const M = raiz.Mercado;
  const $ = (s) => document.querySelector(s);
  if (!M || !M.farmRitmo || !$('#nv-quem')) return;
  const { el, limpar, fmt } = M;
  const CHAVE = 'pim-nivel-alvo-v1';
  let alvos = {};             // "conta" -> { quem, alvo }: o que você escolheu em cada conta
  try { alvos = JSON.parse(localStorage.getItem(CHAVE)) || {}; } catch (_) { alvos = {}; }
  const lidos = new Map();    // conta -> { treinador, pokemons, ativo }
  let conta = -1, lendo = false, ultimaLeitura = 0;
  const compacto = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });
  const estado = (t) => { $('#nv-estado').textContent = t || ''; };

  async function ler() {
    const c = conta, ref = c >= 0 && M.refConta(c);
    if (!ref || lendo) return;
    lendo = true; ultimaLeitura = Date.now();
    try {
      const d = JSON.parse(await ref.wv.executeJavaScript('window.__pimMercadoDados ? window.__pimMercadoDados() : ""') || 'null');
      if (d && d.ok && d.treinador) lidos.set(c, { treinador: d.treinador, pokemons: d.pokemons || [], ativo: d.ativo });
    } catch (_) { /* conta carregando: tenta de novo na próxima volta */ } finally { lendo = false; }
    if (c === conta) { pintarLista(); pintar(); }
  }
  let assinatura = '';
  function pintarLista() {
    const d = lidos.get(conta), sel = $('#nv-quem');
    const equipe = d ? d.pokemons.filter((p) => p.slot != null || p.id === d.ativo).sort((a, b) => (b.id === d.ativo) - (a.id === d.ativo) || a.slot - b.slot) : [];
    const naEquipe = new Set(equipe.map((p) => p.id));
    const outros = d ? d.pokemons.filter((p) => !naEquipe.has(p.id)).sort((a, b) => b.level - a.level).slice(0, 300) : [];
    const nova = JSON.stringify([conta, d && [d.ativo, d.treinador.level], equipe.map((p) => [p.id, p.level]), outros.map((p) => [p.id, p.level])]);
    if (nova === assinatura || document.activeElement === sel) return;   // não refaz a lista enquanto ela está aberta
    assinatura = nova;
    const quem = (alvos[conta] && alvos[conta].quem) || 'ativo';
    limpar(sel);
    if (!d) { sel.appendChild(new Option('Entre nesta conta no Jogo', '')); return; }
    const rot = (p) => `${p.shiny ? '✨ ' : ''}${p.nome} · Nv ${fmt(p.level)}`;
    const ativo = equipe.find((p) => p.id === d.ativo);
    if (ativo) sel.appendChild(new Option(`Em campo: ${rot(ativo)}`, 'ativo'));
    sel.appendChild(new Option(`Treinador · Nv ${fmt(d.treinador.level)}`, 'treinador'));
    const grupo = (nome, lista) => { if (!lista.length) return; const g = document.createElement('optgroup'); g.label = nome; for (const p of lista) g.appendChild(new Option(rot(p), String(p.id))); sel.appendChild(g); };
    grupo('Equipe', equipe.filter((p) => p.id !== d.ativo));
    grupo('Guardados (os de maior nível)', outros);
    sel.value = [...sel.options].some((o) => o.value === quem) ? quem : sel.options[0].value;
  }
  const escolhido = () => {
    const d = lidos.get(conta), v = $('#nv-quem').value;
    if (!d || !v) return null;
    if (v === 'treinador') return { treinador: true, nome: 'Treinador', ...d.treinador };
    const id = v === 'ativo' ? d.ativo : Number(v);
    return d.pokemons.find((p) => p.id === id) || null;
  };
  const cartao = (rotulo, valor, sub) => { const c = el('div', 'card mc-cartao'); c.append(el('small', 'lv-muted', rotulo), el('b', '', valor)); if (sub) c.appendChild(el('small', 'lv-muted', sub)); return c; };
  function pintar() {
    const grade = $('#nv-cartoes');
    limpar(grade);
    const p = escolhido();
    if (!p) { estado(conta >= 0 && M.refConta(conta) ? 'Lendo os pokémon da conta…' : 'Entre nesta conta no Jogo para ler os níveis.'); return; }
    const r = M.farmRitmo(conta), porHora = p.treinador ? r.xpT : r.xpP, semBonus = p.treinador ? r.xpTBase : r.xpPBase;
    const digitado = Math.floor(Number(String($('#nv-alvo').value).replace(/\D/g, '')) || 0);
    const alvo = Math.min(NIVEL_MAX, digitado);
    if (alvo && alvo <= p.level) { estado(`${p.nome} já está no Nv ${fmt(p.level)}. Escolha um nível maior.`); return; }
    const prox = calcular(p, p.level + 1, porHora);
    if (alvo) {
      const a = calcular(p, alvo, porHora);
      const chega = a.horas != null && a.horas < 24 * 60 ? new Date(Date.now() + a.horas * 3600000).toLocaleString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
      const c = cartao(`Até o Nv ${fmt(alvo)}`, tempo(a.horas), `faltam ${compacto.format(a.falta)} de XP${chega ? ` · ${chega} se não parar` : ''}`);
      c.classList.add('pr-destaque');
      grade.appendChild(c);
      if (semBonus > 0 && porHora / semBonus > 1.02) grade.appendChild(cartao('Sem nenhum bônus de XP', tempo(a.falta / semBonus), `agora o bônus é ×${(porHora / semBonus).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}`));
    }
    grade.appendChild(cartao(`Próximo nível (${fmt(p.level + 1)})`, tempo(prox.horas), `faltam ${compacto.format(prox.falta)} de XP`));
    if (prox.em24h) grade.appendChild(cartao('Em 24 h de caça', `Nv ${fmt(prox.em24h)}`, `+${fmt(prox.em24h - p.level)} ${prox.em24h - p.level === 1 ? 'nível' : 'níveis'}`));
    const linhas = [];
    linhas.push(porHora > 0 ? `Ritmo: ${fmt(porHora)} XP/h, ${r.fonte}.` : 'Ainda sem ritmo: deixe a conta caçando alguns minutos com o app aberto.');
    const d = lidos.get(conta), t = d.treinador;
    if (alvo && !p.treinador && !p.starter && alvo > t.level + FOLGA) {
      const precisa = calcular(t, alvo - FOLGA, r.xpT);
      linhas.push(`O jogo só deixa usar um pokémon até ${FOLGA} níveis acima do treinador: para ele seguir em campo até lá, o treinador (Nv ${fmt(t.level)}) precisa chegar ao Nv ${fmt(alvo - FOLGA)}${precisa.horas != null ? `, em cerca de ${tempo(precisa.horas)}` : ''}.`);
    }
    if (!p.treinador && p.id !== d.ativo) linhas.push('A conta supõe que ele fique em campo rendendo o mesmo que o pokémon de agora.');
    estado(linhas.join(' '));
  }
  function guardar() {
    if (conta < 0) return;
    alvos[conta] = { quem: $('#nv-quem').value || 'ativo', alvo: $('#nv-alvo').value };
    try { localStorage.setItem(CHAVE, JSON.stringify(alvos)); } catch (_) { /* vale até fechar */ }
    pintar();
  }
  // o Farm chama a cada desenho (2 s com a aba à vista): troca de conta na hora, relê os níveis a cada 15 s
  let ultimoDesenho = 0;
  M.aoDesenharFarm((c) => {
    if (c !== conta) {
      conta = c; assinatura = ''; $('#nv-alvo').value = (alvos[c] && alvos[c].alvo) || '';
      pintarLista(); pintar(); ultimoDesenho = Date.now(); ler();
      return;
    }
    if (Date.now() - ultimaLeitura > (lidos.has(c) ? 15000 : 4000)) ler();
    else if (Date.now() - ultimoDesenho > 10000) { ultimoDesenho = Date.now(); pintar(); }
  });
  $('#nv-quem').addEventListener('change', guardar);
  $('#nv-alvo').addEventListener('input', guardar);
})(typeof window !== 'undefined' ? window : globalThis);
