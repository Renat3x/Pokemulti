// Guia > Bestiário: o bônus de dano por tipagem de cada conta e quanto falta para o próximo degrau de cada espécie. SÓ LEITURA.
// A conta é a do próprio jogo (Mochila → Bestiário): a lista de espécies e os degraus vêm dos módulos públicos do pokeidle.io, lidos dentro
// da página da conta (window.__pimBestiario no webview-preload.js); os abates são os "derrotados" da Pokédex da conta.
(() => {
  'use strict';
  const M = window.Mercado;
  if (!M) return;
  const { el, limpar, fmt } = M;
  const $ = (s) => document.querySelector(s);
  const TIPO_PT = {
    NORMAL: 'Normal', FIRE: 'Fogo', WATER: 'Água', GRASS: 'Planta', ELECTRIC: 'Elétrico', ICE: 'Gelo', FIGHTING: 'Lutador', POISON: 'Veneno', GROUND: 'Terra',
    FLYING: 'Voador', PSYCHIC: 'Psíquico', BUG: 'Inseto', ROCK: 'Pedra', GHOST: 'Fantasma', DRAGON: 'Dragão', DARK: 'Sombrio', STEEL: 'Aço', FAIRY: 'Fada',
  };
  const TIPOS = Object.keys(TIPO_PT);
  const MAX_LINHAS = 150;
  // bp (pontos-base: 5 = +0,05%) em porcentagem legível
  const pctBp = (bp) => `+${(bp / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;

  let conta = -1;
  const porConta = new Map();   // conta -> { em, nivel, degraus, especies: [{ id, nome, tipos, nivel, k }] } ou { erro }
  const filtro = { tipo: '', ordem: 'perto', soAbertas: true, busca: '' };

  const degrauDe = (d, k) => d.degraus.filter(([ab]) => k >= ab).length;
  const bpDe = (d, k) => { const g = degrauDe(d, k); return g ? d.degraus[g - 1][1] : 0; };
  const proximo = (d, k) => d.degraus.find(([ab]) => k < ab) || null;

  async function ler(c) {
    const ref = M.refConta(c);
    if (!ref || !M.jogando(c)) { porConta.set(c, { erro: 'Esta conta não está jogando agora.' }); return; }
    try {
      const txt = await ref.wv.executeJavaScript('window.__pimBestiario ? window.__pimBestiario() : ""');
      const d = txt ? JSON.parse(txt) : null;
      if (!d) { porConta.set(c, { erro: 'Esta conta ainda não tem o leitor do Bestiário: recarregue a conta.' }); return; }
      if (!d.ok) { porConta.set(c, { erro: d.motivo || 'Não deu para ler o Bestiário agora.' }); return; }
      porConta.set(c, {
        em: Date.now(), nivel: Number(d.nivel) || 0, degraus: d.degraus,
        especies: d.especies.map(([id, nome, tipos, nivel, k]) => ({ id, nome: nome || `#${id}`, tipos, nivel, k })),
      });
    } catch (_) { porConta.set(c, { erro: 'Não deu para ler o Bestiário desta conta agora.' }); }
  }

  function contasVisiveis() { return [0, 1, 2, 3].filter((i) => M.refConta(i) && (M.jogando(i) || porConta.has(i))); }

  function desenharContas() {
    const alvo = $('#mc-bst-contas');
    limpar(alvo);
    const lista = contasVisiveis();
    alvo.hidden = lista.length < 2;
    for (const i of lista) {
      const b = el('button', i === conta ? 'on' : '', M.nomeConta(i)); b.type = 'button';
      b.setAttribute('aria-pressed', String(i === conta));
      b.addEventListener('click', () => { conta = i; atualizar(); });
      alvo.appendChild(b);
    }
  }

  // os 18 tipos: o bônus de agora e quantas espécies dele já passaram do 1º degrau
  function desenharTipos(d) {
    const alvo = $('#mc-bst-tipos');
    limpar(alvo);
    for (const t of TIPOS) {
      const esp = d.especies.filter((e) => e.tipos.includes(t));
      const bp = esp.reduce((s, e) => s + bpDe(d, e.k), 0);
      const com = esp.filter((e) => bpDe(d, e.k) > 0).length;
      const b = el('button', `card mc-bst-tipo${filtro.tipo === t ? ' on' : ''}${bp ? '' : ' zero'}`); b.type = 'button';
      b.setAttribute('aria-pressed', String(filtro.tipo === t));
      b.title = `${TIPO_PT[t]}: ${com} de ${esp.length} espécies já dão bônus. Clique para ver só este tipo`;
      b.append(el('span', 'mc-bst-tipo-nome', TIPO_PT[t]), el('b', '', bp ? pctBp(bp) : '+0%'), el('small', 'lv-muted', `${com} de ${esp.length} espécies`));
      b.addEventListener('click', () => { filtro.tipo = filtro.tipo === t ? '' : t; $('#mc-bst-tipo').value = filtro.tipo; desenhar(); });
      alvo.appendChild(b);
    }
  }

  function linhaEspecie(d, e) {
    const l = el('div', 'mc-linha mc-bst-linha');
    const img = el('img', 'mc-sprite'); img.alt = ''; img.loading = 'lazy'; img.src = window.pimSprite(e.id);
    img.addEventListener('error', () => { img.style.visibility = 'hidden'; });
    const info = el('div', 'mc-info');
    const bp = bpDe(d, e.k);
    const nome = el('b', '', e.nome);
    info.append(nome, el('small', 'lv-muted', `${e.tipos.map((t) => TIPO_PT[t] || t).join(' · ')} · hunt Nv ${fmt(e.nivel)}${e.nivel > d.nivel ? ' (ainda fechada para esta conta)' : ''}`));
    const prox = proximo(d, e.k);
    const lado = el('div', 'mc-bst-prog');
    lado.append(el('span', 'mc-metricas', `${fmt(e.k)} abates · ${bp ? pctBp(bp) : 'sem bônus'}`));
    if (prox) {
      const anterior = d.degraus[degrauDe(d, e.k) - 1];
      const de = anterior ? anterior[0] : 0;
      const barra = el('div', 'mc-bst-barra'); barra.setAttribute('role', 'progressbar');
      const frac = Math.max(0, Math.min(1, (e.k - de) / (prox[0] - de)));
      barra.setAttribute('aria-valuenow', String(Math.round(frac * 100))); barra.setAttribute('aria-valuemin', '0'); barra.setAttribute('aria-valuemax', '100');
      barra.setAttribute('aria-label', `${e.nome}: ${Math.round(frac * 100)}% do caminho até ${pctBp(prox[1])}`);
      const cheio = el('i'); cheio.style.width = `${(frac * 100).toFixed(1)}%`; barra.appendChild(cheio);
      lado.append(barra, el('small', 'lv-muted', `faltam ${fmt(prox[0] - e.k)} para ${pctBp(prox[1])}`));
    } else lado.append(el('small', 'mc-bst-max', 'no degrau máximo'));
    l.append(img, info, lado);
    return l;
  }

  function desenhar() {
    desenharContas();
    const estado = $('#mc-bst-estado');
    const lista = $('#mc-bst-lista');
    if (!M.algumaJogando() && !porConta.size) {
      limpar($('#mc-bst-tipos')); estado.textContent = '';
      M.semConta(lista, 'O Bestiário é lido na Pokédex de cada conta. Entre no jogo em pelo menos uma conta e volte aqui.', 132);
      return;
    }
    const d = porConta.get(conta);
    if (!d) { estado.textContent = `Lendo o Bestiário de ${M.nomeConta(conta)}…`; limpar(lista); limpar($('#mc-bst-tipos')); return; }
    if (d.erro) { estado.textContent = d.erro; limpar(lista); limpar($('#mc-bst-tipos')); return; }
    const total = d.especies.length, com = d.especies.filter((e) => bpDe(d, e.k) > 0).length, max = d.especies.filter((e) => !proximo(d, e.k)).length;
    estado.textContent = `${M.nomeConta(conta)} · treinador Nv ${fmt(d.nivel)} · ${com} de ${total} espécies com bônus, ${max} no degrau máximo · lido às ${new Date(d.em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
    desenharTipos(d);

    const q = filtro.busca.trim().toLowerCase();
    let esp = d.especies.filter((e) => (!filtro.tipo || e.tipos.includes(filtro.tipo)) && (!filtro.soAbertas || e.nivel <= d.nivel) && (!q || e.nome.toLowerCase().includes(q)));
    if (filtro.ordem === 'perto') {
      // quem está mais perto do próximo degrau, em abates que faltam (os que já estão no máximo saem)
      esp = esp.filter((e) => proximo(d, e.k)).sort((a, b) => (proximo(d, a.k)[0] - a.k) - (proximo(d, b.k)[0] - b.k));
    } else if (filtro.ordem === 'abates') esp.sort((a, b) => b.k - a.k);
    else esp = esp.filter((e) => bpDe(d, e.k) === 0).sort((a, b) => b.k - a.k || a.nivel - b.nivel);
    limpar(lista);
    if (!esp.length) {
      lista.appendChild(el('div', 'mc-vazio lv-muted', filtro.ordem === 'perto' ? 'Nenhuma espécie com degrau pela frente neste filtro.' : 'Nenhuma espécie neste filtro.'));
      return;
    }
    for (const e of esp.slice(0, MAX_LINHAS)) lista.appendChild(linhaEspecie(d, e));
    if (esp.length > MAX_LINHAS) lista.appendChild(el('div', 'mc-vazio lv-muted', `e mais ${fmt(esp.length - MAX_LINHAS)} espécies: use a busca ou o filtro de tipo.`));
  }

  async function atualizar() {
    if (conta < 0 || !M.refConta(conta)) conta = M.contaAtiva();
    desenhar();
    if (conta < 0) return;
    await ler(conta);
    desenhar();
  }

  function iniciar() {
    const sel = $('#mc-bst-tipo');
    sel.appendChild(Object.assign(el('option', '', 'Todos os tipos'), { value: '' }));
    for (const t of TIPOS) sel.appendChild(Object.assign(el('option', '', TIPO_PT[t]), { value: t }));
    sel.addEventListener('change', () => { filtro.tipo = sel.value; desenhar(); });
    const ordens = $('#mc-bst-ordem');
    ordens.querySelectorAll('button').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.o === filtro.ordem));
      b.addEventListener('click', () => {
        filtro.ordem = b.dataset.o;
        ordens.querySelectorAll('button').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
        desenhar();
      });
    });
    $('#mc-bst-abertas').checked = filtro.soAbertas;
    $('#mc-bst-abertas').addEventListener('change', (e) => { filtro.soAbertas = e.target.checked; desenhar(); });
    $('#mc-bst-busca').addEventListener('input', (e) => { filtro.busca = e.target.value; desenhar(); });
    $('#mc-bst-atualizar').addEventListener('click', atualizar);
    M.aoAbrir('bestiario', atualizar);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
