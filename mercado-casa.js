// Automação > Casa: os postos de XP Share das casas em uso, conta por conta. Quem age é a página do jogo (casa, em webview-preload.js);
// aqui só se escolhe em quais casas o app mexe, quando o pokémon sai e o que fazer com ele. A configuração fica neste computador.
(() => {
  'use strict';
  const M = window.Mercado;
  if (!M) return;
  const { el, limpar, fmt } = M;
  const CHAVE = 'pim-casa-auto-v1';
  const RARIDADE = { comum: ['Comum', 25], incomum: ['Incomum', 40], rara: ['Rara', 75], mitica: ['Mítica', 100], lendaria: ['Lendária', 100] };   // shared/casas.mjs
  const inteiro = (v, min, max, base) => { const n = Math.trunc(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : base; };
  // configuração guardada, relida campo a campo (dado antigo ou estragado não liga nada sozinho)
  const lerConfig = () => {
    let salvo = [];
    try { salvo = JSON.parse(localStorage.getItem(CHAVE)) || []; } catch (_) { /* padrão */ }
    return [0, 1, 2, 3].map((i) => {
      const s = salvo[i] || {};
      const casas = (Array.isArray(s.casas) ? s.casas : []).map(Number).filter((n) => Number.isSafeInteger(n) && n > 0).slice(0, 50);
      return { ligada: s.ligada === true && casas.length > 0, casas, modo: s.modo === 'fixo' ? 'fixo' : 'evolucao', nivel: inteiro(s.nivel, 2, 1000000, 100), soNota: s.soNota !== false, vender: s.vender === true };
    });
  };
  const config = lerConfig();
  const salvar = () => { try { localStorage.setItem(CHAVE, JSON.stringify(config)); } catch (_) { /* sem espaço */ } };
  const registro = [[], [], [], []];
  const alertou = [0, 0, 0, 0];
  let conta = 0, resumo = null;

  const nome = (i) => (typeof state !== 'undefined' && state.cells[i] ? state.cells[i].name : `Conta ${i + 1}`);
  const webviewDe = (i) => (typeof cells !== 'undefined' && cells[i] && i < state.layout ? cells[i].wv : null);
  async function enviar(i) {
    const wv = webviewDe(i);
    if (!wv) return;
    try { await wv.executeJavaScript(`window.__pimCasa ? window.__pimCasa.configurar(${JSON.stringify(config[i])}) : false`); } catch (_) { /* conta carregando: entra no próximo "ativa" */ }
  }
  async function lerResumo(i) {
    const wv = webviewDe(i);
    if (!wv) return null;
    try { const t = await wv.executeJavaScript('window.__pimCasa ? window.__pimCasa.resumo() : ""'); return t ? JSON.parse(t) : null; } catch (_) { return null; }
  }
  // a página nova do jogo começa sem configuração: cada vez que a conta entra, recebe a dela
  M.ouvir('sessao', (i, d) => { if (d.estado === 'ativa') enviar(i); });
  M.ouvir('casa', (i, d) => {
    registro[i].unshift(String(d.texto || '').slice(0, 220));
    registro[i].length = Math.min(registro[i].length, 100);
    if (d.alerta && Date.now() - alertou[i] > 1800000 && window.api && window.api.buffAviso) {
      alertou[i] = Date.now();
      window.api.buffAviso('Casa automática', `${nome(i)}: ${String(d.texto || '').replace(/^\S+\s/, '')}. Veja em Automação > Casa.`).catch(() => {});
    }
    if (visivel() && i === conta) desenharRegistro();
  });
  const visivel = () => {
    const p = document.querySelector('.mc-aba[data-aba="casa"]');
    return !!p && !p.hidden && document.getElementById('views').dataset.view === 'mercado';
  };
  const mudou = async () => { salvar(); await enviar(conta); atualizar(); };
  const icone = (n) => { const i = el('i', `ic ic-${n}`); i.setAttribute('aria-hidden', 'true'); return i; };

  function interruptor(titulo, extra, ligado, aoMudar) {
    const l = el('label', 'cs-opcao');
    const i = document.createElement('input');
    i.type = 'checkbox'; i.className = 'sw'; i.checked = ligado;
    i.addEventListener('change', () => aoMudar(i.checked));
    const t = el('span', '', titulo);
    if (extra) t.append(' ', el('small', '', extra));
    l.append(i, t);
    return l;
  }

  async function ligar(v) {
    const c = config[conta], i = conta;
    if (v) {
      const ok = await window.pimConfirmar({ titulo: `Ligar a casa automática em "${nome(i)}"?`,
        texto: `O app vai trocar sozinho os pokémon ${c.casas.length === 1 ? 'da casa escolhida' : `das ${c.casas.length} casas escolhidas`}, inclusive os que estão nelas agora. Quem vem do Depot passa para a Coleção.${c.modo === 'evolucao' ? ' Evoluir gasta 1 pedra da mochila por evolução (Shiny Stone nos shiny) e não tem volta.' : ''}${c.vender ? ' A venda no NPC está ligada e também não tem volta.' : ''}`,
        ok: 'Ligar a casa automática' });
      if (!ok) { atualizar(); return; }
    }
    config[i].ligada = v && config[i].casas.length > 0;
    salvar(); await enviar(i); atualizar();
  }

  function cartaoCasa(k, rotulo, c) {
    const [, pct] = RARIDADE[k.rar] || RARIDADE.comum;
    const troca = c.casas.includes(k.id);
    const b = el('button', `cs-casa rar-${RARIDADE[k.rar] ? k.rar : 'comum'}`);
    b.type = 'button';
    b.dataset.casa = String(k.id);
    b.setAttribute('aria-pressed', String(troca));
    b.title = `Casa #${String(k.id).padStart(6, '0')}: ${troca ? 'o app troca o pokémon. Clique para deixar fixa' : 'fixa, o app não mexe. Clique para o app trocar'}`;
    b.append(icone('home'), el('b', '', rotulo), el('small', '', `${pct}% XP`));
    const linha = el('span', 'cs-pks');
    const motivos = [];
    for (const p of k.postos) {
      const um = el('span', 'cs-pk');
      if (p.pk) {
        const img = el('img', ''); img.alt = ''; img.src = window.pimSprite(p.pk.especie, p.pk.shiny);
        um.append(img, el('small', '', `${p.pk.shiny ? '★ ' : ''}${p.pk.nome}`), el('small', '', `Nv ${fmt(p.pk.nivel)}${troca && p.alvo > p.pk.nivel ? ` → ${fmt(p.alvo)}` : ''}`));
      } else um.append(el('small', '', 'vazia'));
      linha.appendChild(um);
      if (troca && p.situacao && !/^até o Nv/.test(p.situacao)) motivos.push(p.situacao);
    }
    b.appendChild(linha);
    const estado = el('span', 'cs-estado');
    estado.append(icone(troca ? 'refresh' : 'lock'), troca ? 'troca' : 'fixa');
    b.appendChild(estado);
    if (motivos.length) b.appendChild(el('small', 'cs-motivo', motivos.join(' · ')));
    b.addEventListener('click', () => {
      c.casas = troca ? c.casas.filter((x) => x !== k.id) : [...c.casas, k.id];
      if (!c.casas.length) c.ligada = false;
      mudou();
    });
    return b;
  }

  function desenharRegistro() {
    const alvo = document.getElementById('cs-registro');
    if (!alvo) return;
    limpar(alvo);
    if (!registro[conta].length) { alvo.appendChild(el('div', 'lv-muted mc-vazio', 'Nada aconteceu desde que o app abriu.')); return; }
    for (const linha of registro[conta].slice(0, 30)) {
      const l = el('div', 'mc-linha'), i = el('div', 'mc-info');
      i.appendChild(el('small', '', linha)); l.appendChild(i); alvo.appendChild(l);
    }
  }

  function desenhar() {
    const alvo = document.getElementById('cs-corpo');
    if (!alvo) return;
    // repintar não pode tirar o foco de quem usa o teclado
    const f = document.activeElement && alvo.contains(document.activeElement) ? document.activeElement : null;
    const foco = f && [...alvo.querySelectorAll('button, input')].indexOf(f);
    limpar(alvo);
    const abertas = [0, 1, 2, 3].filter((i) => webviewDe(i));
    if (!abertas.length) { alvo.appendChild(el('div', 'lv-muted mc-vazio', 'Abra uma conta para configurar a casa.')); return; }
    if (!abertas.includes(conta)) conta = abertas[0];
    const c = config[conta], r = resumo || {};
    if (abertas.length > 1) {
      const seg = el('div', 'seg cs-contas');
      seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Conta');
      for (const i of abertas) {
        const b = el('button', i === conta ? 'on' : '', `${nome(i)}${config[i].ligada ? ' · ligada' : ''}`);
        b.type = 'button'; b.setAttribute('aria-pressed', String(i === conta));
        b.addEventListener('click', () => { conta = i; resumo = null; atualizar(); });
        seg.appendChild(b);
      }
      alvo.appendChild(seg);
    }

    const card = el('div', 'card cs-card');
    const topo = el('div', 'cs-topo');
    const selo = el('span', 'cs-selo'); selo.appendChild(icone('home'));
    const chave = el('label', 'cs-liga', c.ligada ? 'Ligado' : 'Desligado');
    const sw = document.createElement('input');
    sw.type = 'checkbox'; sw.className = 'sw'; sw.checked = c.ligada; sw.disabled = !c.casas.length;
    sw.setAttribute('aria-label', `Casa automática em ${nome(conta)}`);
    sw.addEventListener('change', () => ligar(sw.checked));
    chave.appendChild(sw);
    topo.append(selo, el('h3', '', 'Casa automática'), chave);
    card.appendChild(topo);

    const cab = el('div', 'cs-cab');
    cab.append(el('b', '', 'Em qual casa trocar'), el('small', '', 'nas fixas o app não mexe'));
    card.appendChild(cab);
    const casas = Array.isArray(r.casas) ? r.casas : [];
    if (casas.length) {
      const grade = el('div', 'cs-grade');
      const total = {}, vez = {};
      for (const k of casas) total[k.rar] = (total[k.rar] || 0) + 1;
      for (const k of casas) {
        vez[k.rar] = (vez[k.rar] || 0) + 1;
        const n = (RARIDADE[k.rar] || ['Casa'])[0];
        grade.appendChild(cartaoCasa(k, total[k.rar] > 1 ? `${n} ${vez[k.rar]}` : n, c));
      }
      card.appendChild(grade);
    } else card.appendChild(el('p', 'lv-muted cs-nota', !r.conectada ? 'Esperando a conta entrar no jogo.' : r.casas ? 'Esta conta não tem casa em uso. Ponha uma em uso no botão Casa do jogo.' : 'O jogo ainda não mandou as casas desta conta. Abra o botão Casa no jogo.'));

    card.appendChild(el('b', 'cs-rotulo', 'Sai da casa no'));
    const linha = el('div', 'cs-sai');
    const seg = el('div', 'seg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Sai da casa no');
    for (const [v, t] of [['evolucao', 'Nível da evolução'], ['fixo', 'Nível fixo']]) {
      const b = el('button', c.modo === v ? 'on' : '', t);
      b.type = 'button'; b.setAttribute('aria-pressed', String(c.modo === v));
      b.addEventListener('click', () => { c.modo = v; mudou(); });
      seg.appendChild(b);
    }
    linha.appendChild(seg);
    if (c.modo === 'fixo') {
      const l = el('label', 'mc-campo cs-nivel', 'Nível');
      const i = document.createElement('input');
      i.type = 'text'; i.inputMode = 'numeric'; i.value = fmt(c.nivel);
      i.addEventListener('change', () => { c.nivel = inteiro(i.value.replace(/\D/g, ''), 2, 1000000, c.nivel); i.value = fmt(c.nivel); mudou(); });
      l.appendChild(i); linha.appendChild(l);
    }
    card.append(linha, el('p', 'lv-muted cs-nota', c.modo === 'fixo' ? 'Sobe até o nível escolhido e sai, sem evoluir.'
      : 'Sobe e evolui sozinho até a última evolução, sem Mega. Sem a pedra, só sobe. Espécie com mais de um caminho sobe, mas quem escolhe a evolução é você.'));

    card.appendChild(interruptor('Somente nota final 3,5+', '(sem Mega)', c.soNota, (v) => { c.soNota = v; mudou(); }));
    card.appendChild(interruptor('Vender no NPC ao terminar: nota final abaixo de 3,5', '(sem Mega)', c.vender, async (v) => {
      if (v) {
        const ok = await window.pimConfirmar({ titulo: `Vender no NPC em "${nome(conta)}"?`,
          texto: 'A venda não tem volta. Só entra quem o app tirou do Depot, levou até o fim e tem nota final abaixo de 3,5. Nunca vende shiny, P5, lendário, mítico, inicial, com item, com TM ou refino, da vitrine, da equipe nem do time de PvP que o app já leu.', ok: 'Ligar a venda' });
        if (!ok) { atualizar(); return; }
      }
      c.vender = v; mudou();
    }));
    if (c.vender && c.soNota) card.appendChild(el('p', 'lv-muted cs-nota', 'Com "Somente nota final 3,5+" ligado, nenhum pokémon abaixo de 3,5 entra na casa: a venda só age com ele desligado.'));
    if (r.vendaParada) card.appendChild(el('p', 'cs-aviso', `Venda: ${r.vendaParada}.`));
    const st = el('p', c.ligada ? 'lv-muted cs-nota' : 'cs-aviso', !c.casas.length ? 'Escolha uma casa para começar.' : !c.ligada ? 'Pronto: ligue a chave no alto para começar.' : `Situação: ${r.motivo || 'esperando a conta entrar no jogo'}`);
    st.setAttribute('role', 'status');
    card.appendChild(st);

    const reg = el('div', 'card mc-lista'); reg.id = 'cs-registro';
    alvo.append(card, el('h2', 'aj-sec', `Registro · ${nome(conta)}`), reg);
    desenharRegistro();
    if (foco != null && foco >= 0) { const n = alvo.querySelectorAll('button, input')[foco]; if (n) n.focus({ preventScroll: true }); }
  }

  let assinatura = '';
  async function atualizar(sempre = true) {
    const i = conta, lido = await lerResumo(i);
    if (i !== conta) return;   // trocou de conta no meio da leitura
    resumo = lido;
    const nova = JSON.stringify([conta, config, resumo, [0, 1, 2, 3].map((x) => !!webviewDe(x) && nome(x))]);
    const digitando = document.activeElement && document.activeElement.closest && document.activeElement.closest('#cs-corpo .cs-nivel input');
    if (!sempre && (nova === assinatura || digitando)) return;
    assinatura = nova;
    desenhar();
  }
  M.aoAbrir('casa', () => atualizar());
  setInterval(() => { if (visivel()) atualizar(false); }, 3000);
})();
