// PvP > Automático: entre uma luta e outra, procura as melhores casas para a equipe que está no PvP do jogo, contra os adversários prováveis
// (pvp-provaveis.js), e guarda no jogo. Só mexe nas casas, nunca em quem está na equipe nem na fila. Desligado de fábrica, conta por conta.
// Também o botão "Aplicar no jogo" do tabuleiro. Quem fala com o jogo é a página da conta (window.__pimPvpCasas, webview-preload.js).
(() => {
  'use strict';
  const PL = window.PvpLuta, ES = window.PvpEstrategia, SIM = window.PvpSimular, PR = window.PvpProvaveis, M = window.Mercado;
  const alvo = document.getElementById('pv-auto');
  if (!PL || !ES || !SIM || !PR || !M || !alvo) return;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pc = (x) => `${Math.round(x * 100)}%`;
  const hora = (t) => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const ler = (k, p) => { try { return JSON.parse(localStorage.getItem(k) || 'null') ?? p; } catch (_) { return p; } };
  const gravar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) { /* fica na memória */ } };
  const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));

  // a conta cabe na espera de 20 s entre as partidas; o ganho mínimo evita trocar por quase nada
  const TEMPO = 8000, GANHO_MIN = 0.01, VALE_MS = 20 * 60000, MAX_VISTOS = 80;
  const CHAVE = 'pim-pvp-auto-v1', CHAVE_VISTOS = 'pim-pvp-vistos-v1';
  const config = [0, 1, 2, 3].map((i) => { const s = (ler(CHAVE, []) || [])[i] || {}; return { ligado: s.ligado === true, modo: s.modo === 'ultimas' ? 'ultimas' : 'provaveis', antes: s.antes && Array.isArray(s.antes.time) ? s.antes : null }; });
  const salvar = () => gravar(CHAVE, config);
  // de cada conta: o que se leu do tracker, as lutas desde que o app abriu, a última conta feita e as casas calculadas que não deu para guardar
  const novo = () => ({ jogo: null, lido: null, lendo: null, lutas: [], res: null, pronta: null, situacao: '', falhas: 0, pausaAte: 0, vez: 0 });
  const st = [novo(), novo(), novo(), novo()];
  let vistos = ler(CHAVE_VISTOS, {});   // nick -> { em, pks com casa }: os times que as fitas das suas lutas mostraram
  if (!vistos || typeof vistos !== 'object' || Array.isArray(vistos)) vistos = {};
  const chaveNick = (n) => String(n || '').toLowerCase();
  let mostrada = -1;

  // ---------- a página da conta ----------
  const chamar = async (i, cmd) => {
    const ref = M.refConta(i);
    if (!ref || !ref.wv) return null;
    try { const t = await Promise.race([ref.wv.executeJavaScript(`window.__pimPvpCasas ? window.__pimPvpCasas.${cmd} : ""`), esperar(20000).then(() => '')]); return t ? JSON.parse(t) : null; } catch (_) { return null; }
  };
  const lerJogo = async (i) => { const d = await chamar(i, 'estado()'); if (d) st[i].jogo = d; return d; };
  const aplicar = (i, pedido) => chamar(i, `aplicar(${JSON.stringify(pedido)})`);

  // ---------- o tracker: as suas últimas lutas e os vizinhos de ranking ----------
  async function pedir(tipo, valor) {
    const r = await window.api.pvpTracker(tipo, valor);
    if (r.erro) throw new Error(r.erro);
    return r;
  }
  const timeDaLuta = async (nick, em) => (await pedir('partida', `${nick}|${em}`));
  // jaServe: entre as partidas não há tempo para ler tudo de novo; a leitura velha serve, e a nova é feita depois (cuidar)
  async function lerTracker(i, nick, jaServe) {
    const s = st[i];
    if (s.lido && s.lido.nick === nick && (jaServe || Date.now() - s.lido.em < VALE_MS)) return s.lido;
    if (s.lendo) return s.lendo;
    s.lendo = (async () => {
      const lido = { nick, em: Date.now(), nicks: [], doRanking: [], times: {} };
      const j = await pedir('jogador', nick);
      lido.nicks = j.partidas.map((p) => ({ nick: p.op, em: Date.parse(p.em) || 0 })).filter((x) => x.nick);
      const feitos = new Set();
      for (const p of j.partidas.slice(0, 10)) {
        const k = chaveNick(p.op);
        if (!k || feitos.has(k)) continue;
        feitos.add(k);
        try { const l = await timeDaLuta(j.nick, p.em); if (l.ele.length) lido.times[k] = { em: Date.parse(p.em) || 0, pks: l.ele }; } catch (_) { /* sem esta */ }
        await esperar(200);
      }
      const pos = j.rank.posicao;
      if (pos > 0 && pos <= 2000) {
        const linhas = [];
        const de = Math.max(0, Math.floor((pos - 101) / 100)), ate = Math.min(19, Math.floor((pos + 99) / 100));
        for (let p = de; p <= ate; p++) { try { linhas.push(...(await pedir('ranking', String(p))).linhas); } catch (_) { /* sem esta página */ } await esperar(200); }
        const viz = PR.vizinhos(linhas, pos, lido.nicks.map((x) => x.nick), 6, [j.nick, ...feitos]);
        for (const n of viz) {
          try {
            const v = await pedir('jogador', n), luta = v.partidas.find((x) => x.eu.length);
            await esperar(200);
            if (luta) { const l = await timeDaLuta(v.nick, luta.em); if (l.eu.length) { lido.times[chaveNick(n)] = { em: Date.parse(luta.em) || 0, pks: l.eu }; lido.doRanking.push(n); } }
          } catch (_) { /* sem este vizinho */ }
          await esperar(200);
        }
      }
      s.lido = lido;
      return lido;
    })();
    try { return await s.lendo; } finally { s.lendo = null; }
  }

  // ---------- a conta ----------
  // o time de um adversário: o mais novo entre a fita da luta (com as casas) e o tracker (sem elas)
  function timeDe(i, nick) {
    const k = chaveNick(nick), v = vistos[k], t = st[i].lido && st[i].lido.times[k];
    if (v && v.pks.length && v.pks.every((p) => p.casa != null) && (!t || v.em >= t.em - 60000 || mesmasEspecies(v.pks, t.pks))) return { pks: v.pks, comCasas: true };
    return t ? { pks: t.pks, comCasas: false } : v ? { pks: v.pks, comCasas: false } : null;
  }
  const mesmasEspecies = (a, b) => a.map((p) => p.id).sort().join() === b.map((p) => p.id).sort().join();
  function adversarios(i) {
    const s = st[i], modo = config[i].modo;
    const daqui = s.lutas.map((l) => ({ nick: l.nick, em: l.em }));
    const maisVelha = daqui.length ? Math.min(...daqui.map((x) => x.em)) : Infinity;
    // as lutas desta sessão vêm do jogo; do tracker, só as de antes delas
    const recentes = [...daqui, ...((s.lido && s.lido.nicks) || []).filter((x) => x.em < maisVelha - 60000)].map((x) => x.nick).slice(0, 30);
    return PR.escolher({ modo, recentes, doRanking: (s.lido && s.lido.doRanking) || [] }).map((a) => ({ ...a, ...(timeDe(i, a.nick) || {}) })).filter((a) => a.pks && a.pks.length);
  }
  const passivas = () => ler('pim-pvp-sim-pas', true);
  async function calcular(i, aindaVale, comPressa) {
    const s = st[i], jogo = await lerJogo(i);
    if (!jogo || !jogo.conectada) throw new Error('a conta não está no jogo');
    if (!jogo.sabe) throw new Error('o jogo não respondeu como está a sua equipe');
    if (!jogo.time.length) throw new Error('monte a sua equipe no PvP do jogo primeiro');
    if (jogo.pks.some((p) => !p)) throw new Error('um pokémon da equipe não está mais na conta');
    let aviso = '';
    if (jogo.nick) { try { await lerTracker(i, jogo.nick, comPressa); } catch (_) { aviso = 'O tracker não respondeu: contaram só as lutas vistas pelo app.'; } }
    if (!aindaVale()) return null;
    const advs = adversarios(i);
    if (!advs.length) throw new Error('ainda não há adversários para testar: jogue uma luta do Ranqueado');
    const f = await SIM.lerFichas({ conta: i, meus: jogo.pks, adv: advs.flatMap((a) => a.pks.map((p) => ({ id: p.id }))) });
    if (!aindaVale()) return null;
    const alcs = f.meus.map((m) => m.alc), pedidas = jogo.time.map((u) => jogo.casas[u]);
    const casas = PL.casasDoJogo(alcs, pedidas);
    const meu = SIM.montarEntrada({ meus: jogo.pks.map((p, k) => ({ ...p, casa: casas[k] })), adv: [] }, f, 300, false).entrada[0];
    if (meu.length !== jogo.time.length) throw new Error('a conta não mandou a ficha da equipe toda');
    const times = advs.map((a) => {
      const time = SIM.montarEntrada({ meus: [], adv: a.pks.map((p, k) => ({ ...p, nivel: p.nivelReal ? PL.nivelDeArena(p.nivel) : p.nivel, nvPvp: true, casa: a.comCasas ? p.casa : k })) }, f, 300, false).entrada[1];
      return { nick: a.nick, peso: a.peso, comCasas: a.comCasas, origem: a.origem, time };
    }).filter((a) => a.time.length);
    if (!times.length) throw new Error('a conta não conhece os pokémon desses adversários');
    const { cenarios, pesos } = PR.cenarios(times, (t) => { const c = PL.casasDoJogo(t.map((u) => u.alc)); return ES.cenariosDe(t.map((u, k) => ({ ...u, casa: c[k] }))); });
    const g = SIM.criarGrupo();
    try {
      const r = await ES.buscarPosicao({ time: meu, cenarios, pesos, estrategia: { tipo: 'maior' }, passivas: passivas(), limiteMs: TEMPO, avaliar: g.avaliar, semente: 1 + s.vez });
      if (!r || !aindaVale()) return null;
      const ganho = r.depois.r.chance - r.antes.r.chance;
      return { em: Date.now(), time: jogo.time, pks: jogo.pks, antes: r.antes, depois: r.depois, ganho, muda: ganho >= GANHO_MIN && ganho > ES.margemDif(r.depois.r, r.antes.r), advs: times.slice().sort((a, b) => b.peso - a.peso).map(({ nick, peso, comCasas, origem }) => ({ nick, peso, comCasas, origem })), aviso };
    } finally { g.fechar(); }
  }
  const mapaDe = (time, casas) => Object.fromEntries(time.map((u, k) => [u, casas[k]]));

  // uma conta por vez, para não disputar o processador; a que acabou de lutar passa na frente
  const fila = [];
  let rodando = false;
  function agendar(i, luta) {
    if (!config[i].ligado) return;
    const ja = fila.findIndex((x) => x.i === i);
    if (ja >= 0) fila.splice(ja, 1);
    fila[luta ? 'unshift' : 'push']({ i, luta });
    if (!rodando) andar();
  }
  async function andar() {
    rodando = true;
    while (fila.length) { const { i, luta } = fila.shift(); try { await cuidar(i, luta); } catch (_) { /* cuidar já diz o que houve */ } }
    rodando = false;
  }
  const dizer = (i, txt) => { st[i].situacao = txt; if (i === mostrada) desenhar(); };
  async function cuidar(i, luta) {
    const s = st[i], v = ++s.vez, vale = () => s.vez === v && config[i].ligado;
    if (!config[i].ligado || Date.now() < s.pausaAte) return;
    // a conta que ficou pronta tarde demais na vez passada entra agora, enquanto a nova é feita
    if (luta && s.pronta) { const p = s.pronta; s.pronta = null; await guardar(i, p, luta); if (!vale()) return; }
    dizer(i, 'Testando posições…');
    let r;
    try { r = await calcular(i, vale, !!luta); } catch (e) { if (vale()) { if (luta) luta.acao = `não deu para calcular: ${e.message}`; dizer(i, `Parado: ${e.message}.`); } return; }
    if (!r || !vale()) return;
    s.res = r;
    if (r.muda) await guardar(i, r, luta);
    else {
      if (luta && !luta.acao) luta.acao = 'casas mantidas';
      const c = r.antes.r.chance;
      dizer(i, c < 0.05 ? 'Casas mantidas: contra estes adversários a sua equipe perde quase todas as lutas, e a posição não muda isso.'
        : c > 0.95 ? 'Casas mantidas: a sua equipe já vence quase todas as lutas contra estes adversários.' : 'Casas mantidas: nenhuma outra posição foi melhor com certeza.');
    }
    if (vale() && s.lido && Date.now() - s.lido.em > VALE_MS) lerTracker(i, s.lido.nick).catch(() => {});
  }
  async function guardar(i, r, luta) {
    const s = st[i];
    const d = (await aplicar(i, { time: r.time, casas: mapaDe(r.time, r.depois.casas), esperado: r.time })) || { ok: false, motivo: 'a conta não respondeu', codigo: 'fora' };
    if (d.ok) {
      s.falhas = 0; s.pronta = null; r.guardada = true;
      if (luta) luta.acao = `casas trocadas: ${pc(r.antes.r.chance)} → ${pc(r.depois.r.chance)}`;
      dizer(i, `Casas trocadas às ${hora(Date.now())}.`);
      return;
    }
    if (d.codigo === 'fila' || d.codigo === 'aberto') {
      s.pronta = r;
      if (luta) luta.acao = d.codigo === 'fila' ? 'a fila recomeçou antes: as casas novas entram depois da próxima luta' : 'o tabuleiro do jogo estava aberto: as casas novas entram depois da próxima luta';
      dizer(i, d.codigo === 'fila' ? 'Casas prontas. A conta está na fila, e o jogo fecha a equipe antes dela: entram depois da próxima luta.' : 'Casas prontas. O tabuleiro do jogo está aberto: entram depois da próxima luta.');
      return;
    }
    if (luta) luta.acao = `não trocou: ${d.motivo}`;
    // equipe mudada por você ou conta fora do jogo não são falha: a próxima luta refaz a conta
    if (d.codigo !== 'time' && d.codigo !== 'fora' && ++s.falhas >= 3) { s.falhas = 0; s.pausaAte = Date.now() + 10 * 60000; dizer(i, `Pausado por 10 minutos depois de 3 recusas: ${d.motivo}.`); return; }
    dizer(i, `Não trocou: ${d.motivo}.`);
  }

  // ---------- o que o jogo avisa ----------
  // o seu desafio num ginásio mostra as casas do líder: valem para o Montar time, naquele ginásio
  M.ouvir('gin-desafio', (_i, d) => {
    if (!d || !d.nick || !d.ginasio || !Array.isArray(d.ele) || !d.ele.length) return;
    guardarVisto(`gin:${d.ginasio}:${chaveNick(d.nick)}`, { em: Date.now(), pks: d.ele.map((p) => ({ id: p.id, nome: p.nome, nivel: p.nivel, nivelReal: true, shiny: p.shiny, hp: p.hp, casa: p.casa })) });
  });
  function guardarVisto(chave, v) {
    vistos[chave] = v;
    const ks = Object.keys(vistos);
    if (ks.length > MAX_VISTOS) for (const k of ks.sort((a, b) => vistos[a].em - vistos[b].em).slice(0, ks.length - MAX_VISTOS)) delete vistos[k];
    gravar(CHAVE_VISTOS, vistos);
  }
  M.ouvir('pvp-partida', (i, d) => {
    if (!d || !d.nick || !st[i]) return;
    const s = st[i];
    if (s.lutas.some((l) => l.id === d.id)) return;
    const luta = { id: d.id, nick: String(d.nick).slice(0, 30), venci: !!d.venci, delta: Number(d.delta) || 0, em: Date.now(), acao: '', auto: config[i].ligado };
    s.lutas.unshift(luta); s.lutas.length = Math.min(s.lutas.length, 60);
    if (Array.isArray(d.ele) && d.ele.length) {
      guardarVisto(chaveNick(d.nick), { em: luta.em, pks: d.ele.map((p) => ({ id: p.id, nome: p.nome, nivel: p.nivel, nivelReal: d.nvReal === true, shiny: p.shiny, hp: p.hp, casa: p.casa })) });
    }
    if (i === mostrada) desenhar();
    agendar(i, luta);
  });
  M.ouvir('sessao', (i, d) => { if (d.estado === 'ativa' && config[i] && config[i].ligado) setTimeout(() => agendar(i, null), 15000); });

  // ---------- a tela ----------
  const visivel = () => { const v = document.getElementById('views'); return !!v && v.dataset.view === 'pvp' && !alvo.closest('.pv-aba').hidden; };
  const sprite = (id, sh) => (window.PvpTela ? window.PvpTela.sprite(id, sh) : '');
  const tabuleiro = (pks, casas) => `<div class="pv-mel-tab" role="img" aria-label="${esc(pks.map((u, k) => `${u.nome}: fileira ${PL.CASAS[casas[k]].fileira + 1}, coluna ${PL.CASAS[casas[k]].cx - 10}`).join('; '))}">${PL.CASAS.map((c) => { const k = casas.indexOf(c.casa); return `<span style="grid-column:${c.cx - 10};grid-row:${c.fileira + 1}">${k >= 0 ? `<img src="${sprite(pks[k].id, pks[k].shiny)}" alt="" title="${esc(pks[k].nome)}" />` : ''}</span>`; }).join('')}</div>`;
  function desenhar() {
    const i = mostrada;
    if (i < 0 || !visivel()) return;
    const foco = document.activeElement && alvo.contains(document.activeElement) ? document.activeElement.dataset.x : '';
    const c = config[i], s = st[i], r = s.res, nome = esc(M.nomeConta(i));
    const comAuto = s.lutas.filter((l) => l.auto), v = comAuto.filter((l) => l.venci).length;
    const situacao = !c.ligado ? 'Desligado.' : s.situacao || 'Ligado. As casas são revistas depois de cada luta do Ranqueado.';
    alvo.innerHTML = `
      <section class="pv-card pv-auto-cx">
        <div class="pv-auto-topo"><h2>Posição automática · ${nome}</h2><label class="pv-auto-liga">${c.ligado ? 'Ligada' : 'Desligada'}<input type="checkbox" class="sw" data-x="ligar" aria-label="Posição automática em ${nome}"${c.ligado ? ' checked' : ''} /></label></div>
        <p class="pv-auto-txt">Depois de cada luta, o app testa outras casas para a equipe que está no PvP do jogo e guarda a melhor antes da próxima. Só muda as casas: não troca pokémon nem entra na fila por você.</p>
        <div class="pv-auto-contra"><span id="pv-auto-rot">Testar contra</span><div class="seg" role="group" aria-labelledby="pv-auto-rot">
          <button type="button" data-x="provaveis" class="${c.modo === 'provaveis' ? 'on' : ''}" aria-pressed="${c.modo === 'provaveis'}" title="Os das suas últimas lutas e os vizinhos de posição no ranking">Prováveis</button>
          <button type="button" data-x="ultimas" class="${c.modo === 'ultimas' ? 'on' : ''}" aria-pressed="${c.modo === 'ultimas'}" title="Só quem você enfrentou nas últimas 10 lutas">Últimas 10</button></div></div>
        <p class="pv-auto-sit" role="status">${esc(situacao)}</p>
        ${c.antes && !c.ligado ? '<div class="pv-mel-acoes"><button type="button" class="btn" data-x="voltar">Voltar às casas de antes</button></div>' : ''}
      </section>
      ${r ? `<section class="pv-card pv-auto-cx"><h2>Última análise, às ${hora(r.em)}</h2>
        ${r.muda ? `<div class="pv-mel-ad"><figure><figcaption>Antes: <b>${pc(r.antes.r.chance)}</b></figcaption>${tabuleiro(r.pks, r.antes.casas)}</figure><i class="ic ic-chevron-right" aria-hidden="true"></i><figure class="novo"><figcaption>${r.guardada ? 'Agora' : 'Nova'}: <b>${pc(r.depois.r.chance)}</b></figcaption>${tabuleiro(r.pks, r.depois.casas)}</figure></div>`
    : `<div class="pv-auto-um"><figure><figcaption>Mantida: <b>${pc(r.antes.r.chance)}</b></figcaption>${tabuleiro(r.pks, r.antes.casas)}</figure></div>`}
        <ul class="pv-auto-advs">${r.advs.map((a) => `<li><b>${esc(a.nick)}</b> ${a.origem === 'luta' ? 'últimas lutas' : 'vizinho no ranking'}${a.comCasas ? ' · casas vistas na luta' : ''}<span>${pc(a.peso)}</span></li>`).join('')}</ul>
        <p class="pv-mel-nota">A porcentagem de cada um é o peso dele no teste. Sem ter visto as casas, o app usa formações prováveis. A chance é do motor, que acerta cerca de 71 de cada 100 lutas reais: ela serve para comparar posições.${r.aviso ? ` ${esc(r.aviso)}` : ''}</p></section>` : ''}
      <section class="pv-card pv-auto-cx"><h2>Lutas desde que o app abriu${comAuto.length ? `<small> · com a posição automática: ${v} V e ${comAuto.length - v} D</small>` : ''}</h2>
        ${s.lutas.length ? `<ul class="pv-auto-hist">${s.lutas.slice(0, 20).map((l) => `<li><b class="${l.venci ? 'v' : 'd'}" title="${l.venci ? 'Vitória' : 'Derrota'}">${l.venci ? 'V' : 'D'}</b><span>${esc(l.nick)}${l.acao ? `<small>${esc(l.acao)}</small>` : ''}</span><b class="${l.delta >= 0 ? 'v' : 'd'}">${l.delta >= 0 ? '+' : '−'}${Math.abs(l.delta)}</b><time>${hora(l.em)}</time></li>`).join('')}</ul>` : '<p class="pv-auto-txt">Nenhuma ainda.</p>'}</section>`;
    if (foco) { const e = alvo.querySelector(`[data-x="${foco}"]`); if (e) e.focus({ preventScroll: true }); }
  }
  async function ligar(i, sim) {
    const c = config[i];
    if (sim) {
      const ok = await window.pimConfirmar({ titulo: `Ligar a posição automática em "${M.nomeConta(i)}"?`, texto: 'O app vai mudar sozinho as casas da sua equipe no PvP do jogo, entre uma luta e outra. As casas de agora ficam guardadas: ao desligar, dá para voltar a elas.', ok: 'Ligar' });
      if (!ok) { desenhar(); return; }
      const j = await lerJogo(i);
      if (!j || !j.sabe || !j.time.length) { st[i].situacao = ''; desenhar(); window.pimAvisar({ titulo: 'Não deu para ligar', texto: !j || !j.conectada ? 'Abra a conta no Jogo e espere ela entrar. Se ela já está aberta, recarregue a página dela (F5).' : !j.sabe ? 'O jogo não respondeu como está a sua equipe de PvP. Tente de novo em um minuto.' : 'Monte a sua equipe no PvP do jogo primeiro.' }); return; }
      c.antes = { time: j.time, casas: j.casas };
    }
    c.ligado = sim; st[i].vez++; st[i].pronta = null; st[i].falhas = 0; st[i].pausaAte = 0; st[i].situacao = '';
    salvar(); desenhar();
    if (sim) agendar(i, null);
  }
  async function voltar(i) {
    const a = config[i].antes, j = await lerJogo(i);
    if (!a) return;
    const f = j && j.sabe && j.time.join() === a.time.join() ? await fichasDe(i, j) : null;
    if (!f) { window.pimAvisar({ titulo: 'As casas não voltaram', texto: j && j.sabe ? 'A equipe do jogo não é mais a mesma de quando você ligou.' : 'A conta não respondeu. Abra ela no Jogo e tente de novo.' }); return; }
    const d = await aplicar(i, { time: a.time, casas: mapaDe(a.time, PL.casasDoJogo(f, a.time.map((u) => a.casas[u]))), esperado: a.time });
    if (d && d.ok) { config[i].antes = null; salvar(); desenhar(); window.pimAviso('As casas de antes voltaram ao PvP do jogo.'); } else window.pimAvisar({ titulo: 'As casas não voltaram', texto: `Motivo: ${(d && d.motivo) || 'a conta não respondeu'}.` });
  }
  // o alcance de cada um: quem não tinha casa pedida vai para onde o jogo punha
  async function fichasDe(i, j) { try { return (await SIM.lerFichas({ conta: i, meus: j.pks, adv: [] })).meus.map((m) => m.alc); } catch (_) { return null; } }
  alvo.addEventListener('change', (e) => { if (e.target.dataset.x === 'ligar') ligar(mostrada, e.target.checked); });
  alvo.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-x]'); if (!b) return;
    if (b.dataset.x === 'voltar') { voltar(mostrada); return; }
    if (config[mostrada].modo === b.dataset.x) return;
    config[mostrada].modo = b.dataset.x; salvar(); desenhar(); agendar(mostrada, null);
  });
  function abrir(i) {
    mostrada = i;
    if (i < 0) { alvo.innerHTML = '<p class="pv-auto-txt">Abra uma conta no Jogo para usar a posição automática.</p>'; return; }
    desenhar();
  }
  // trocar a conta no alto da tela PvP troca a deste painel
  document.getElementById('pv-contas').addEventListener('click', () => setTimeout(() => { if (visivel()) abrir(window.PvpTela.luta().conta); }, 0));

  // ---------- Aplicar no jogo: o time do tabuleiro, por um clique ----------
  document.getElementById('pv-aplicar').addEventListener('click', async () => {
    const d = window.PvpTela.luta(), nome = M.nomeConta(d.conta);
    const nao = (texto) => window.pimAvisar({ titulo: 'O time não foi para o jogo', texto });
    if (d.gin) { window.PvpTela.salvarNoGinasio(nao); return; }
    if (d.conta < 0) { nao('Escolha a conta da caixa no alto da tela PvP.'); return; }
    if (d.visita) { nao(`O seu lado está com o time de ${d.visita}. Clique em Voltar ao meu time antes de aplicar.`); return; }
    if (!d.meus.length) { nao('Ponha pelo menos um pokémon do seu lado no tabuleiro.'); return; }
    if (d.meus.some((m) => !(m.uid > 0))) { nao('Há um pokémon de fora no tabuleiro. Só dá para guardar no jogo os que são da conta.'); return; }
    const ok = await window.pimConfirmar({ titulo: `Aplicar este time no PvP de "${nome}"?`, texto: `${d.meus.map((m) => m.nome).join(', ')}. A equipe que está salva no PvP do jogo é trocada por esta, com as casas do tabuleiro.${d.meus.length < 5 ? ` São só ${d.meus.length} de 5.` : ''}`, ok: 'Aplicar no jogo' });
    if (!ok) return;
    const r = await aplicar(d.conta, { time: d.meus.map((m) => m.uid), casas: Object.fromEntries(d.meus.map((m) => [m.uid, m.casa])) });
    if (r && r.ok) window.pimAviso(r.igual ? 'O PvP do jogo já estava com este time e estas casas.' : `Time guardado no PvP de ${nome}.`);
    else nao(r ? `Motivo: ${r.motivo}.${r.codigo === 'fila' ? ' Cancele a busca no jogo e tente de novo.' : r.codigo === 'aberto' ? ' Feche ele e tente de novo.' : ''}` : 'A conta não respondeu. Abra ela no Jogo e, se já está aberta, recarregue a página dela (F5).');
  });

  // para o Montar time: o time que as suas lutas mostraram de um jogador, com as casas de verdade; null se faltar alguma
  function vistoDe(nick) {
    const v = vistos[chaveNick(nick)];
    if (!v || !Array.isArray(v.pks) || !v.pks.length || !v.pks.every((p) => p && Number.isInteger(p.casa) && p.casa >= 0 && p.casa < 30)) return null;
    return { em: Number(v.em) || 0, pks: v.pks.map((p) => ({ id: p.id, nome: p.nome, nivel: p.nivelReal ? PL.nivelDeArena(p.nivel) : p.nivel, nvPvp: true, shiny: !!p.shiny, hp: p.hp, casa: p.casa })) };
  }
  window.PvpAuto = { abrir, vistoDe };
})();
