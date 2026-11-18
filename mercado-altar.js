// Altar de oferendas (aba Mercado): SÓ LEITURA. Mostra quem o "Auto Selecionar" do próprio jogo pegaria no seu Depot, como ficariam as roletas de 5
// e quais pedras de evolução devem sair, pelas regras da Wiki. O app não oferece nada: o giro é feito por você, em Mochila → Oferenda no jogo,
// onde ele pede a sua confirmação (os pokémon oferecidos somem para sempre).
(() => {
  'use strict';
  const M = window.Mercado;
  if (!M) return;
  const { el, limpar, fmt } = M;
  const $ = (s) => document.querySelector(s);
  // pedra de cada tipo (tabela de pedras da Wiki); DARK e GHOST usam a mesma Darkness Stone
  const PEDRA = {
    normal: 'Sun Stone', fire: 'Fire Stone', water: 'Water Stone', grass: 'Leaf Stone', electric: 'Thunder Stone', ice: 'Ice Stone', fighting: 'Punch Stone',
    poison: 'Venom Stone', ground: 'Earth Stone', flying: 'Feather Stone', psychic: 'Enigma Stone', bug: 'Cocoon Stone', rock: 'Rock Stone',
    ghost: 'Darkness Stone', dragon: 'Ancient Stone', dark: 'Darkness Stone', steel: 'Metal Stone', fairy: 'Heart Stone',
  };
  const TIPOS = new Map((window.POKE_DATA || []).map((r) => [r[0], r[3]]));
  const W = window.PokeWiki;
  const MAX_GIROS = 50;   // o "Oferendar tudo" do jogo gira no máximo 50 vezes por clique
  let dados = null;
  let lido = 0;
  const SEM_CONTA = 'sem-conta';

  async function ler() {
    const c = M.contaAtiva();
    const ref = c >= 0 ? M.refConta(c) : null;
    if (!ref || !M.algumaJogando()) { dados = null; return SEM_CONTA; }
    try {
      const txt = await ref.wv.executeJavaScript('window.__pimMercadoDados ? window.__pimMercadoDados() : ""');
      const d = txt ? JSON.parse(txt) : null;
      if (!d || !d.ok) return 'A conta ainda está carregando: tente de novo em instantes.';
      dados = d; lido = Date.now();
      return '';
    } catch (_) { return 'Não consegui ler a conta agora.'; }
  }

  // cada pokémon vale uma casa (20% do círculo); com dois tipos a casa se parte ao meio, e a divisão é pela pedra (DARK/GHOST = a mesma)
  function fatiasDe(p) {
    const tipos = TIPOS.get(p.speciesId) || [];
    const parte = tipos.length ? 0.2 / tipos.length : 0;
    const out = new Map();
    for (const t of tipos) { const pedra = PEDRA[t]; if (pedra) out.set(pedra, (out.get(pedra) || 0) + parte); }
    return out;
  }
  const pct = (x) => `${(x * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;

  function candidatos(minNota) {
    const vitrine = new Set(dados.vitrine || []);
    const travados = new Set(dados.travados || []);
    const todos = dados.pokemons || [];
    const depot = todos.filter((p) => p.slot == null && p.id !== dados.ativo);
    const ok = depot.filter((p) => !p.shiny && p.potencia < 5 && !p.held && !vitrine.has(p.id) && !travados.has(p.id) && p.nota != null && p.nota < minNota);
    // pior nota primeiro; empate: nível menor, depois a captura mais recente (id maior)
    ok.sort((a, b) => a.nota - b.nota || a.level - b.level || b.id - a.id);
    return { depot, ok, escondidos: depot.length - ok.length };
  }

  function desenhar(msg) {
    const alvo = $('#mc-altar-corpo');
    limpar(alvo);
    if (msg === SEM_CONTA) { M.semConta(alvo, 'O Altar lê o seu Depot pela conta conectada ao jogo para mostrar o que o Auto Selecionar pegaria. Entre em uma conta no Jogo e volte aqui.', 250); return; }
    if (msg) { alvo.appendChild(el('div', 'mc-vazio lv-muted', msg)); return; }
    if (!dados) { alvo.appendChild(el('div', 'mc-vazio lv-muted', 'Clique em "Ler o Depot".')); return; }
    const campo = $('#mc-altar-nota');
    if (!campo.value) campo.value = String(dados.autoLock || 3.5).replace('.', ',');
    const minNota = Number(String(campo.value).replace(',', '.')) || 3.5;
    const { depot, ok, escondidos } = candidatos(minNota);
    const giros = [];
    for (let i = 0; i < ok.length && giros.length < MAX_GIROS; i += 5) giros.push(ok.slice(i, i + 5));
    const nOfertados = giros.reduce((t, g) => t + g.length, 0);
    // pedras esperadas: cada giro dá UMA pedra com chance n/5; a pedra de cada tipo sai com a fatia que os pokémon dele pintaram
    const esperado = new Map();
    for (const g of giros) for (const p of g) for (const [pedra, parte] of fatiasDe(p)) esperado.set(pedra, (esperado.get(pedra) || 0) + parte);
    const totalPedras = [...esperado.values()].reduce((t, x) => t + x, 0);

    // Wiki: fora da Coleção, o lendário pode ser escolhido pela Oferenda automática (a nota dele não leva o ×4, então costuma ficar baixa)
    const lendarios = W ? giros.flat().filter((p) => W.ehLendario(p.speciesId)) : [];
    if (lendarios.length) {
      const aviso = el('div', 'card mc-vazio mc-altar-alerta');
      aviso.append(el('b', '', `${lendarios.length > 1 ? `${fmt(lendarios.length)} lendários ou míticos entram` : 'Um lendário ou mítico entra'} nas roletas: ${lendarios.map((p) => p.nome).join(', ')}`),
        el('span', 'lv-muted', 'Fora da Coleção, o Auto Selecionar e o "Oferendar tudo" do jogo podem pegá-lo, e ele some para sempre. Guarde na Coleção (★) antes de girar.'));
      alvo.appendChild(aviso);
    }
    alvo.appendChild(el('div', 'mc-estado',
      `${fmt(depot.length)} pokémon no Depot · ${fmt(ok.length)} abaixo da nota ${minNota.toLocaleString('pt-BR')} que o Auto Selecionar pegaria · ${fmt(escondidos)} protegidos ou acima da nota (shiny, P5, Coleção, vitrine, com item, equipe, nota alta). `
      + `${giros.length ? `Em ${fmt(giros.length)} giro${giros.length > 1 ? 's' : ''} (${fmt(nOfertados)} pokémon) devem sair ≈ ${totalPedras.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} pedras.` : 'Nada a oferecer com esse corte.'}`));
    if (esperado.size) {
      const caixa = el('div', 'card mc-lista');
      for (const [pedra, q] of [...esperado.entries()].sort((a, b) => b[1] - a[1])) {
        const l = el('div', 'mc-linha'); const i = el('div', 'mc-info'); i.appendChild(el('b', '', pedra)); l.append(i, el('b', '', `≈ ${q.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}`)); caixa.appendChild(l);
      }
      alvo.append(el('h2', 'aj-sec', 'Pedras esperadas'), caixa);
    }
    const lista = el('div', 'card mc-lista');
    giros.slice(0, 20).forEach((g, k) => {
      const fat = new Map();
      for (const p of g) for (const [pedra, parte] of fatiasDe(p)) fat.set(pedra, (fat.get(pedra) || 0) + parte);
      const nomes = g.map((p) => `${W && W.ehLendario(p.speciesId) ? '⚠ ' : ''}${p.nome} Nv ${fmt(p.level)} (nota ${String(p.nota).replace('.', ',')})`).join(' · ');
      const sai = [...fat.entries()].sort((a, b) => b[1] - a[1]).map(([s, x]) => `${s} ${pct(x)}`).join(', ');
      const l = el('div', 'mc-linha'); const i = el('div', 'mc-info');
      i.appendChild(el('b', '', `Giro ${k + 1}: ${g.length} pokémon · chance de pedra ${pct(g.length / 5)}`));
      i.appendChild(el('small', 'lv-muted', `${nomes}`));
      i.appendChild(el('small', 'lv-muted', `Pode sair: ${sai || '—'}${g.length < 5 ? ` · Nada ${pct(1 - g.length / 5)}` : ''}`));
      l.appendChild(i); lista.appendChild(l);
    });
    if (giros.length) alvo.append(el('h2', 'aj-sec', `Roletas${giros.length > 20 ? ' (os 20 primeiros giros)' : ''}`), lista);
    alvo.appendChild(el('p', 'lv-muted mc-nota', 'Só leitura: nada é oferecido por aqui. Para girar, abra Mochila → Oferenda no jogo e use "Auto Selecionar" ou "Oferendar tudo do Depot": o jogo pede a sua confirmação e os pokémon oferecidos somem para sempre. O app não enxerga refino, TM, o starter nem as suas equipes de PvP, Campeonato e Showdown (o jogo as protege); confira a lista de "quem ficou de fora" que ele mostra antes de confirmar.'));
  }

  // "Ir para a Oferenda": só NAVEGA, como se você clicasse na Mochila e no bolso Oferenda do próprio jogo. Não escolhe pokémon, não gira e não confirma nada.
  function irParaOferenda() {
    const c = M.contaAtiva();
    const ref = c >= 0 ? M.refConta(c) : null;
    if (!ref || !M.algumaJogando()) { desenhar(SEM_CONTA); return; }
    if (typeof window.livesSetView === 'function') window.livesSetView('pokeidle');
    if (typeof setFocus === 'function') setFocus(c);
    ref.wv.executeJavaScript(`(async () => {
      const mochila = document.querySelector('#btn-bolsa');
      if (!mochila) return 'sem-mochila';
      mochila.click();
      for (let i = 0; i < 25; i++) {
        await new Promise((r) => setTimeout(r, 150));
        const bolso = document.querySelector('.mochila-bolso[data-aba="oferenda"]');
        if (bolso) { bolso.click(); return 'ok'; }
      }
      return 'sem-bolso';
    })()`).then((r) => {
      $('#mc-altar-estado').textContent = r === 'ok' ? 'Abri Mochila → Oferenda no jogo. Escolha os pokémon (ou use "Auto Selecionar") e confirme lá.' : 'Não achei a Oferenda na tela do jogo: abra Mochila → Oferenda à mão.';
    }).catch(() => { $('#mc-altar-estado').textContent = 'A conta ainda está carregando: tente de novo em instantes.'; });
  }
  $('#mc-altar-ir').addEventListener('click', irParaOferenda);

  async function atualizar() {
    $('#mc-altar-corpo').textContent = 'Lendo o Depot…';
    desenhar(await ler());
  }
  $('#mc-altar-atualizar').addEventListener('click', atualizar);
  $('#mc-altar-nota').addEventListener('input', () => { if (dados) desenhar(''); });
  M.aoAbrir('altar', () => { if (!dados || Date.now() - lido > 60000) atualizar(); else desenhar(''); });
})();
