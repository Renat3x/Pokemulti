// Guia > Shiny WishList: os pedidos abertos da lista pública do pokeidleguide.io (a mesma do botão da /hunt) cruzados com os shinies das
// contas abertas. SÓ LEITURA: o app não vende nem combina nada; a venda é no Mercado do jogo, para quem pediu, como o site explica.
// A nota de cada shiny (agora e em cada evolução final) é a régua do próprio jogo, lida na conta (window.__pimShinies no webview-preload.js).
(() => {
  'use strict';
  const M = window.Mercado;
  if (!M) return;
  const { el, limpar, fmt } = M;
  const $ = (s) => document.querySelector(s);
  const URL_SITE = 'https://pokeidleguide.io/#wishlist';
  const reais = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const nota1 = (n) => Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
  // nome da espécie (como a lista escreve) -> número da Pokédex, para a arte
  const ID_POR_NOME = new Map((window.POKE_DATA || []).map((r) => [String(r[1]).toLowerCase(), r[0]]));
  const idDe = (nome) => ID_POR_NOME.get(String(nome || '').toLowerCase().replace(/\s+/g, '-')) || ID_POR_NOME.get(String(nome || '').toLowerCase()) || 0;
  const norm = (s) => String(s || '').trim().toLowerCase().replace(/[.'’]/g, '').replace(/\s+/g, '-');
  const mesmo = (a, b) => norm(a) === norm(b);
  // quem vem depois de cada espécie na cadeia (data/evolution.js: [id, de quem evolui, megas]), para saber se um shiny ainda vira a espécie pedida
  const NOME = new Map((window.POKE_DATA || []).map((r) => [r[0], norm(r[1])]));
  const FILHOS = new Map();
  for (const [id, de] of (window.POKE_EVO || [])) if (de) { if (!FILHOS.has(de)) FILHOS.set(de, []); FILHOS.get(de).push(id); }
  function viraEm(id) {
    const out = new Set();
    const ir = (x, n) => { for (const f of FILHOS.get(x) || []) if (n < 6 && !out.has(NOME.get(f))) { out.add(NOME.get(f)); ir(f, n + 1); } };
    ir(id, 0);
    return out;
  }

  let lista = null;   // { dados, em } ou { erro }
  const shinies = new Map();   // conta -> { em, lista } ou { erro }
  let lendo = false;

  async function lerShinies(c) {
    const ref = M.refConta(c);
    if (!ref || !M.jogando(c)) return;
    try {
      const txt = await ref.wv.executeJavaScript('window.__pimShinies ? window.__pimShinies() : ""');
      const d = txt ? JSON.parse(txt) : null;
      shinies.set(c, d && d.ok ? { em: Date.now(), lista: d.shinies } : { erro: (d && d.erro) || 'Recarregue a conta para ler os shinies dela.' });
    } catch (_) { shinies.set(c, { erro: 'Não deu para ler os shinies desta conta agora.' }); }
  }

  async function atualizar(forcar = false) {
    if (lendo) return;
    lendo = true;
    $('#mc-wl-estado').textContent = 'Buscando a lista e os shinies das contas…';
    try {
      const [r] = await Promise.all([window.api && window.api.wishlist ? window.api.wishlist(forcar) : Promise.resolve({ erro: 'indisponível' }),
        ...[0, 1, 2, 3].filter((i) => M.jogando(i)).map(lerShinies)]);
      lista = r && r.dados ? { dados: r.dados, em: r.em || Date.now() } : { erro: (r && r.erro) || 'sem resposta' };
    } finally { lendo = false; }
    desenhar();
  }

  // o que um shiny da conta faz por um pedido: serve (nota alcançada), quase (mesma linha, nota abaixo) ou nada
  function avaliar(pin, s) {
    const min = Number(pin.notaMinima) || 0;
    if (pin.etapa === 'especie') {
      if (!mesmo(s.nome, pin.especie)) return null;
      return { serve: s.nota != null && s.nota >= min - 1e-9, nota: s.nota, como: s.nome };
    }
    // "na última evolução": o shiny é a espécie pedida ou ainda vira ela (o pedido de Rampardos aceita um Cranidos), e a nota é a da
    // última evolução: a da própria espécie pedida, se ela já for final; senão, a melhor das finais dele (o Clefairy medido como Clefable)
    if (!mesmo(s.nome, pin.especie) && !viraEm(s.especie).has(norm(pin.especie))) return null;
    const finais = (s.finais || []).filter(([, n]) => n != null);
    const alvo = finais.find(([n]) => mesmo(n, pin.especie)) || finais.sort((a, b) => b[1] - a[1])[0] || [s.nome, s.nota];
    return { serve: alvo[1] != null && alvo[1] >= min - 1e-9, nota: alvo[1], como: alvo[0] };
  }

  function linhaPin(pin, recompensaPct) {
    const l = el('div', 'mc-linha mc-wl-linha');
    const img = el('img', 'mc-sprite'); img.alt = ''; img.loading = 'lazy';
    const id = idDe(pin.especie);
    if (id) img.src = window.pimSprite(id); else img.style.visibility = 'hidden';
    img.addEventListener('error', () => { img.style.visibility = 'hidden'; });
    const info = el('div', 'mc-info');
    info.append(el('b', '', `${pin.posicao ? `${pin.posicao}º · ` : ''}✨ ${pin.especie}`),
      el('small', 'lv-muted', `Nota mínima ${nota1(pin.notaMinima)} ${pin.etapa === 'ultima' ? 'na última evolução' : 'na própria espécie'}${pin.observacao ? ` · "${String(pin.observacao).replace(/^["“”']+|["“”']+$/g, '')}"` : ''} · pedido por ${pin.nick || '—'}`));
    // os shinies das contas que servem ou chegam perto
    const achados = [];
    for (const [c, d] of shinies) {
      if (!d.lista) continue;
      for (const s of d.lista) { const a = avaliar(pin, s); if (a) achados.push({ c, s, a }); }
    }
    achados.sort((x, y) => (y.a.serve - x.a.serve) || ((y.a.nota || 0) - (x.a.nota || 0)));
    for (const { c, s, a } of achados.slice(0, 4)) {
      const t = `${M.nomeConta(c)}: ✨ ${s.apelido ? `${s.apelido} (${s.nome})` : s.nome} Nv ${fmt(s.nivel)}${s.potencia > 1 ? ` P${s.potencia}` : ''} · ${a.nota == null ? 'sem nota' : `nota ${nota1(a.nota)}`}${mesmo(a.como, s.nome) ? '' : ` como ${a.como}`}${a.serve ? ' · serve para este pedido' : ` · precisa de ${nota1(pin.notaMinima)}`}`;
      info.appendChild(el('small', a.serve ? 'mc-wl-serve' : 'lv-muted', t));
    }
    const valor = (Number(pin.valorCentavos) || 0) / 100;
    const lado = el('div', 'mc-wl-valor');
    lado.append(el('b', '', reais.format(valor * (recompensaPct / 100))), el('small', 'lv-muted', `para quem pegar e vender · pago ${reais.format(valor)}`));
    l.append(img, info, lado);
    if (achados.some((x) => x.a.serve)) l.classList.add('tem');
    return l;
  }

  function desenhar() {
    const alvo = $('#mc-wl-lista');
    const estado = $('#mc-wl-estado');
    limpar(alvo);
    if (!lista) { estado.textContent = ''; return; }
    if (lista.erro) { estado.textContent = `Não deu para buscar a lista agora (${lista.erro}). Tente de novo em instantes.`; return; }
    const d = lista.dados;
    const pct = Number(d.limites && d.limites.recompensaPct) || 50;
    const abertos = Array.isArray(d.abertos) ? d.abertos : [];
    const contas = [...shinies].filter(([, v]) => v.lista);
    const nShinies = contas.reduce((s, [, v]) => s + v.lista.length, 0);
    const erros = [...shinies].filter(([, v]) => v.erro).map(([c, v]) => `${M.nomeConta(c)}: ${v.erro}`);
    const servem = abertos.filter((p) => contas.some(([, v]) => v.lista.some((s) => { const a = avaliar(p, s); return a && a.serve; }))).length;
    estado.textContent = `${fmt(abertos.length)} pedido${abertos.length === 1 ? '' : 's'} em aberto · ${contas.length ? `${fmt(nShinies)} shinies em ${contas.length} conta${contas.length > 1 ? 's' : ''} conferidos${servem ? ` · ${servem} pedido${servem > 1 ? 's' : ''} com shiny seu que serve` : ''}` : 'nenhuma conta jogando: os pedidos aparecem sem o cruzamento'} · lista de ${new Date(lista.em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}${erros.length ? ` · ${erros.join(' · ')}` : ''}`;
    if (!abertos.length) { alvo.appendChild(el('div', 'mc-vazio lv-muted', 'Nenhum pedido em aberto agora.')); return; }
    for (const pin of abertos.slice().sort((a, b) => (a.posicao || 99) - (b.posicao || 99))) alvo.appendChild(linhaPin(pin, pct));
  }

  function iniciar() {
    $('#mc-wl-atualizar').addEventListener('click', () => atualizar(true));
    $('#mc-wl-site').addEventListener('click', () => { if (window.api && window.api.abrirNoNavegador) window.api.abrirNoNavegador(URL_SITE); });
    M.aoAbrir('wishlist', () => atualizar(false));
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
