// PvP > Melhorar meu time: a melhor posição (cinco estratégias), as trocas com a sua caixa e o que vale caçar. Tudo sai de lutas simuladas
// (pvp-estrategia.js), rodadas em segundo plano. Só sugere: nada muda no tabuleiro sem o seu clique, e todo clique tem Desfazer.
(() => {
  'use strict';
  const PL = window.PvpLuta, ES = window.PvpEstrategia, SIM = window.PvpSimular, M = window.Mercado;
  const botao = document.getElementById('pv-melhorar');
  if (!PL || !ES || !SIM || !M || !botao) return;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => Math.round(Number(n) || 0).toLocaleString('pt-BR');
  const pc = (x) => `${Math.round(x * 100)}%`;
  const pts = (x) => { const n = Math.round(x * 100); return `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)} ${Math.abs(n) === 1 ? 'ponto' : 'pontos'}`; };
  const ler = (k, p) => { try { return JSON.parse(localStorage.getItem(k) || 'null') ?? p; } catch (_) { return p; } };
  const gravar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) { /* fica na memória */ } };
  const T = () => window.PvpTela;

  const ESTRATEGIAS = [
    { id: 'maior', nome: 'Maior chance', desc: 'A que mais vence este adversário, na média das formações que ele pode usar.' },
    { id: 'segura', nome: 'Mais segura', desc: 'A que menos sofre se ele mudar de posição.' },
    { id: 'ranking', nome: 'Contra o ranking', desc: 'A que mais vence vários times do Ranqueado, um pouco de cada.' },
    { id: 'alvo', nome: 'Focar um alvo', desc: 'Derruba primeiro o adversário que você escolher.' },
    { id: 'proteger', nome: 'Proteger um aliado', desc: 'Mantém de pé o seu pokémon que você escolher.' },
  ];
  const TEMPO = 10000, TEMPO_MAIS = 40000, FAIXA_MS = 6 * 3600 * 1000;
  const CUSTO_ALTO = 0.05;   // acima de 5 pontos a menos, avisa e destaca a de maior chance

  // ---------- os times de uma faixa do ranking (cada um com a vida e o Z-Move da última luta), guardados por 6 h ----------
  const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));
  async function pedir(tipo, valor) {
    const api = window.api && window.api.pvpTracker;
    if (!api) throw new Error('Esta versão do app não lê o ranking: reinicie o app.');
    const r = await api(tipo, valor);
    if (r.erro) throw new Error(r.erro);
    return r;
  }
  // o time da última luta de um treinador, com a vida e o Z-Move dela; null se o tracker não tem
  async function timeDe(nick) {
    const j = await pedir('jogador', nick), luta = j.partidas.find((x) => x.eu.length);
    if (!luta) return null;
    await esperar(250);
    const pks = (await pedir('partida', `${nick}|${luta.em}`)).eu.filter((x) => x.id && x.hp > 0);
    return pks.length ? { nick, pks } : null;
  }
  // um time real sorteado entre os primeiros "ate" do ranking
  async function sortear(ate) {
    const pagina = Math.floor(Math.random() * Math.ceil(ate / 100));
    const linhas = (await pedir('ranking', String(pagina))).linhas.filter((l) => l.posicao <= ate);
    for (let k = 0; k < 4 && linhas.length; k++) {
      const [l] = linhas.splice(Math.floor(Math.random() * linhas.length), 1);
      await esperar(250);
      const t = await timeDe(l.nick).catch(() => null);
      if (t) return { ...t, posicao: l.posicao };
    }
    throw new Error('o tracker não mandou nenhum time');
  }
  async function timesDaFaixa(de, quantos, aoAndar, parou) {
    const chave = `${de}-${quantos}`;
    const guardado = ler('pim-pvp-faixa', null);
    if (guardado && guardado.chave === chave && Date.now() - guardado.em < FAIXA_MS) return guardado.times;
    const linhas = [];
    for (let p = Math.floor((de - 1) / 100); p <= Math.floor((de + quantos - 2) / 100); p++) linhas.push(...(await pedir('ranking', String(p))).linhas);
    const nicks = linhas.filter((l) => l.posicao >= de && l.posicao < de + quantos).map((l) => l.nick);
    const times = [];
    for (const [k, nick] of nicks.entries()) {
      if (parou()) return null;
      aoAndar(k, nicks.length);
      try {
        const t = await timeDe(nick);
        if (t) times.push(t);
      } catch (_) { /* sem este: segue com os outros */ }
      await esperar(250);
    }
    if (times.length < Math.min(5, quantos)) throw new Error('o tracker respondeu com poucos times');
    gravar('pim-pvp-faixa', { chave, em: Date.now(), times });
    return times;
  }

  // ---------- por que funciona: a maior mudança entre antes e depois ----------
  const RUMO = (a, b) => { const fa = PL.CASAS[a].fileira, fb = PL.CASAS[b].fileira; return fb > fa ? 'mais atrás' : fb < fa ? 'mais à frente' : a !== b ? 'de lado' : 'na mesma casa'; };
  function motivo(time, antes, depois) {
    let m = null;
    time.forEach((u, i) => {
      const onde = RUMO(antes.casas[i], depois.casas[i]);
      const cai = antes.r.caiu[i] - depois.r.caiu[i];
      const dano = antes.r.dano[i] > 0 ? depois.r.dano[i] / antes.r.dano[i] - 1 : 0;
      const op = [{ peso: cai, txt: `${u.nome}, ${onde}, cai em ${pc(depois.r.caiu[i])} das lutas em vez de ${pc(antes.r.caiu[i])}.` }, { peso: Math.min(0.9, dano * 0.6), txt: `${u.nome}, ${onde}, causa ${dano >= 1 ? `${(dano + 1).toFixed(1).replace('.', ',')} vezes o dano de antes` : `${Math.round(dano * 100)}% a mais de dano`}.` }];
      for (const o of op) if (o.peso > 0.03 && (!m || o.peso > m.peso)) m = o;
    });
    return m ? m.txt : 'O ganho vem do conjunto: nenhum pokémon sozinho muda muito.';
  }
  // virado: o lado de cima da arena, com a frente embaixo, como no tabuleiro grande
  const tabuleiro = (time, casas, virado) => `<div class="pv-mel-tab" role="img" aria-label="${esc(time.map((u, i) => `${u.nome}: fileira ${PL.CASAS[casas[i]].fileira + 1}, coluna ${PL.CASAS[casas[i]].cx - 10}`).join('; '))}">${PL.CASAS.map((c) => { const i = casas.indexOf(c.casa); return `<span style="grid-column:${virado ? 19 - c.cx : c.cx - 10};grid-row:${virado ? 5 - c.fileira : c.fileira + 1}">${i >= 0 ? `<img src="${T().sprite(time[i].id, time[i].shiny)}" alt="" title="${esc(time[i].nome)}" />` : ''}</span>`; }).join('')}</div>`;

  // a luta do tabuleiro com as fichas exatas; extras: quem mais entra na conta (trocas e caça)
  async function montarDe(d, extras) {
    const f = await SIM.lerFichas(d, extras);
    const n = d.meus.length;
    const nivelMeu = SIM.nivelMedio(d);
    const m = SIM.montarEntrada(d, f, ler('pim-pvp-sim-nivel', 0) || nivelMeu, d.balanco === 'nivelado');
    if (m.entrada[0].length < n) throw new Error('A conta não mandou a ficha de todo o seu time. Clique em Ler de novo na tela PvP e tente outra vez.');
    return { f, nivelMeu, time: m.entrada[0], adv: m.entrada[1] };
  }
  // com as casas dele vistas numa luta, valem elas; sem isso, as várias formações que ele pode usar
  const cenariosDele = (d, adv) => (d.vistas ? [adv] : ES.cenariosDe(adv));
  const daCaixa = (f) => (f && !f.erro && f.stats ? { nome: f.nome, id: f.id, shiny: f.shiny, tipos: f.tipos, nivel: PL.nivelDeArena(f.nivel), nivelReal: f.nivel, stats: f.stats, golpes: SIM.golpes(f.golpes), z: f.z, alc: f.alc, baseSpeed: f.baseSpeed, ivSpeed: f.ivSpeed, passiva: f.passiva, bst: f.bst } : null);
  const opcoesDe = (time, unidades, cands) => unidades.flatMap((unidade, k) => (unidade ? time.map((_, i) => ({ i, unidade, cand: cands[k] })) : []));

  // ---------- as sugestões embaixo da barra de chance: uma busca curta, com metade dos núcleos, quando o tabuleiro fica parado ----------
  const deOndeDele = (d, cenarios) => (cenarios.length === 1 && d.vistas ? 'o adversário nas casas vistas na luta' : `${cenarios.length} formações do adversário`);
  const RAPIDO = 4000, PARADO = 2500;
  const linhaSug = document.getElementById('pv-sugs');
  let rapida = null, espera = 0, prontas = {};
  const passivasLigadas = () => ler('pim-pvp-sim-pas', true);
  const rotulo = (qual, txt, bom) => { const b = linhaSug.querySelector(`[data-sug="${qual}"]`); b.innerHTML = txt; b.classList.toggle('bom', !!bom); };
  function pararRapida() { clearTimeout(espera); if (rapida) { rapida.fechar(); rapida = null; } }
  function esquecer() { pararRapida(); prontas = {}; if (linhaSug) linhaSug.hidden = true; }
  function sugerir(d) {
    esquecer();
    linhaSug.hidden = false;
    for (const b of linhaSug.querySelectorAll('[data-sug]')) b.hidden = (!!d.visita && b.dataset.sug !== 'posicao') || (!!d.gin && b.dataset.sug === 'ultimas');   // com outro jogador, o resto é com a sua caixa; as últimas lutas são do Ranqueado
    rotulo('posicao', 'Posição'); rotulo('trocar', 'Troca');
    espera = setTimeout(async () => {
      if (aberta) return;
      const g = rapida = SIM.criarGrupo(Math.max(1, Math.floor(SIM.NUCLEOS / 2)));
      try {
        const cands = T().paraTrocar(24), m = await montarDe(d, { uids: cands.map((c) => c.uid) });
        if (rapida !== g) return;
        const cenarios = cenariosDele(d, m.adv), op = { time: m.time, cenarios, passivas: passivasLigadas(), limiteMs: RAPIDO, avaliar: g.avaliar };
        rotulo('posicao', 'Posição…');
        const r = await ES.buscarPosicao({ ...op, estrategia: { tipo: 'maior' } });
        if (!r || rapida !== g) return;
        const ganho = r.depois.r.chance - r.antes.r.chance, bom = ganho > ES.margemDif(r.depois.r, r.antes.r);
        prontas.posicao = { r, time: m.time, estrategia: { tipo: 'maior' }, deOnde: deOndeDele(d, cenarios), mais: false };
        rotulo('posicao', bom ? `Posição <b>+${Math.round(ganho * 100)}</b>` : 'Posição: já é boa', bom);
        const opcoes = opcoesDe(m.time, cands.map((_, i) => daCaixa(m.f.meus[d.meus.length + i])), cands);
        if (!opcoes.length) { rotulo('trocar', 'Troca: nenhuma na caixa'); return; }
        rotulo('trocar', 'Troca…');
        const q = await ES.buscarTrocas({ ...op, opcoes });
        if (!q || rapida !== g) return;
        const t = q.trocas[0], g2 = t ? t.r.chance - q.base.r.chance : 0, boa = t && g2 > ES.margemDif(t.r, q.base.r);
        prontas.trocar = { r: q, time: m.time };
        rotulo('trocar', boa ? `Troca <b>+${Math.round(g2 * 100)}</b> com ${esc(t.opcao.unidade.nome)}` : 'Troca: nenhuma melhor', boa);
      } catch (_) { /* a barra de chance já diz o que houve; aqui as sugestões só ficam sem número */
        rotulo('posicao', 'Posição'); rotulo('trocar', 'Troca');
      } finally { g.fechar(); if (rapida === g) rapida = null; }
    }, PARADO);
  }

  let aberta = null;
  function abrir(aba, est) {
    if (aberta || !T()) return;
    pararRapida();
    const antesFoco = document.activeElement;
    const d = T().luta();
    const st = { aba: aba || 'posicao', est: ler('pim-pvp-estrategia', 'maior') === 'ranking' && d.gin ? 'maior' : ler('pim-pvp-estrategia', 'maior'), alvo: 0, aliado: 0, faixa: ler('pim-pvp-faixa-de', {})[d.conta] || null, nick: ler('pim-pvp-nick', {})[d.conta] || '', fichas: null, grupo: null, vez: 0, res: null, contra: 'meta', casasDe: 'meu', dele: null };
    const ja = est === 'ja';   // já começa a procurar
    if (est && !ja) { st.est = est; gravar('pim-pvp-estrategia', est); }
    if (!ESTRATEGIAS.some((e) => e.id === st.est) || !d.adv.length) st.est = d.adv.length ? 'maior' : 'ranking';
    const dlg = document.createElement('dialog');
    dlg.className = 'pim-dialogo pv-mel';
    dlg.setAttribute('aria-labelledby', 'pv-mel-tit');
    dlg.innerHTML = `<div class="pv-sim-cab"><h3 id="pv-mel-tit">Melhorar meu time</h3><span class="pv-sim-vs"></span>
        <button type="button" class="pv-sim-x" data-x="fechar" aria-label="Fechar"><i class="ic ic-x" aria-hidden="true"></i></button></div>
      <div class="seg pv-mel-abas" role="group" aria-label="O que melhorar">${[['posicao', 'Posição'], ['trocar', 'Trocar'], ['cacar', 'Caçar'], ['varios', 'Contra vários'], ['ultimas', 'Últimas lutas']].filter(([k]) => (d.gin ? ['posicao', 'trocar', 'cacar'].includes(k) : !d.visita || k === 'posicao' || k === 'varios')).map(([k, n]) => `<button type="button" data-aba="${k}">${n}</button>`).join('')}</div>
      <div class="pv-mel-op"></div><div class="pv-mel-res" aria-live="polite"></div>`;
    document.body.appendChild(dlg);
    aberta = dlg;
    const op = dlg.querySelector('.pv-mel-op'), res = dlg.querySelector('.pv-mel-res');
    const parar = () => { st.vez++; if (st.grupo) { st.grupo.fechar(); st.grupo = null; } };
    dlg.addEventListener('close', () => { parar(); dlg.remove(); aberta = null; if (antesFoco && antesFoco.isConnected) antesFoco.focus(); });

    function desenharOpcoes() {
      dlg.querySelectorAll('[data-aba]').forEach((b) => { const on = b.dataset.aba === st.aba; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
      dlg.querySelector('.pv-sim-vs').textContent = st.aba === 'ultimas' ? 'contra quem você enfrentou' : st.aba === 'varios' ? 'contra adversários prontos' : `contra ${d.adv.length ? d.nomeAdv || 'o adversário do tabuleiro' : 'o ranking'}`;
      if (st.aba === 'ultimas') {
        op.innerHTML = `<p class="pv-mel-desc">Lê as suas últimas 20 lutas do Ranqueado e testa o time do tabuleiro contra esses mesmos adversários: a melhor posição, as trocas com a sua caixa, quem vale subir de nível e quem falta caçar.</p>
          <label class="pv-mel-campo">Seu nick <input class="pv-campo" data-c="nick" maxlength="30" value="${esc(st.nick)}" placeholder="Igual ao do jogo" autocomplete="off" /></label>
          <div class="pv-mel-acoes"><button type="button" class="btn pr" data-x="procurar">Analisar as minhas lutas</button></div><p class="pv-mel-nota">Leva até 45 segundos.</p>`;
        return;
      }
      const camposFaixa = `<div class="pv-mel-faixa"><label class="pv-mel-campo">Seu nick <input class="pv-campo" data-c="nick" maxlength="30" value="${esc(st.nick)}" placeholder="Para achar a sua posição" autocomplete="off" /></label>
          <label class="pv-mel-campo">ou a partir da posição <input class="pv-campo" type="number" min="1" max="1976" data-c="faixa" value="${st.faixa || ''}" placeholder="Ex.: 500" /></label></div><p class="pv-mel-nota">Usa 25 times. Na primeira vez a leitura leva uns 20 segundos; depois eles ficam guardados por 6 horas.</p>`;
      if (st.aba === 'varios') {
        op.innerHTML = `<div class="pv-mel-ests" role="group" aria-label="Contra quem">${[['meta', 'Times do meta'], ['ranking', '25 times do ranking']].map(([k, n]) => `<button type="button" class="pv-mel-est${k === st.contra ? ' on' : ''}" data-contra="${k}" aria-pressed="${k === st.contra}">${n}</button>`).join('')}</div>
          <p class="pv-mel-desc">${st.contra === 'meta' ? 'Testa o seu time, nas casas de agora, contra times montados com o meta da semana, no nível médio do seu time.' : 'Testa o seu time, nas casas de agora, contra times reais do Ranqueado, com a vida e o Z-Move da última luta de cada um.'}</p>
          ${st.contra === 'ranking' ? camposFaixa : ''}<div class="pv-mel-acoes"><button type="button" class="btn pr" data-x="procurar">Testar o meu time</button></div>`;
        return;
      }
      if (st.aba !== 'posicao') {
        op.innerHTML = `<p class="pv-mel-desc">${st.aba === 'trocar' ? 'Testa no lugar de cada membro os 24 pokémon mais fortes da sua caixa, com a ficha exata, contra este adversário.' : 'Testa no seu time espécies que você ainda não tem e que aparecem em hunts, com o mesmo nível e a mesma força média do seu time.'}</p>
          <div class="pv-mel-acoes"><button type="button" class="btn pr" data-x="procurar">Procurar</button></div>`;
        return;
      }
      const deQuem = d.adv.length ? `<div class="pv-auto-contra pv-mel-quem"><span id="pv-mel-quem">Melhores casas para</span><div class="seg" role="group" aria-labelledby="pv-mel-quem">${[['meu', d.visita ? 'O seu lado' : 'Seu time'], ['ele', 'Adversário']].map(([k, n]) => `<button type="button" data-de="${k}" class="${k === st.casasDe ? 'on' : ''}" aria-pressed="${k === st.casasDe}">${n}</button>`).join('')}</div></div>` : '';
      if (st.casasDe === 'ele') {
        op.innerHTML = `${deQuem}<p class="pv-mel-desc">Procura as casas com que o adversário mais venceria o seu lado, do jeito que ele está no tabuleiro. Mostra o seu pior caso, para você se preparar.</p>
          <div class="pv-mel-acoes"><button type="button" class="btn pr" data-x="procurar">Procurar as melhores casas dele</button></div>`;
        return;
      }
      const e = ESTRATEGIAS.find((x) => x.id === st.est);
      const lista = (l, nome, atual, rot) => `<label class="pv-mel-campo">${rot} <select class="pv-campo" data-c="${nome}">${l.map((p, i) => `<option value="${i}"${i === atual ? ' selected' : ''}>${esc(p.nome)}</option>`).join('')}</select></label>`;
      op.innerHTML = `${deQuem}<div class="pv-mel-ests" role="group" aria-label="Estratégia">${ESTRATEGIAS.filter((x) => !d.gin || x.id !== 'ranking').map((x) => { const sem = !d.adv.length && x.id !== 'ranking'; return `<button type="button" class="pv-mel-est${x.id === st.est ? ' on' : ''}" data-est="${x.id}" aria-pressed="${x.id === st.est}"${sem ? ' disabled title="Ponha um adversário no tabuleiro"' : ''}>${x.nome}</button>`; }).join('')}</div>
        <p class="pv-mel-desc">${e.desc}</p>
        ${st.est === 'alvo' ? lista(d.adv, 'alvo', st.alvo, 'Alvo') : st.est === 'proteger' ? lista(d.meus, 'aliado', st.aliado, 'Aliado') : ''}
        ${st.est === 'ranking' ? camposFaixa : ''}
        <div class="pv-mel-acoes"><button type="button" class="btn pr" data-x="procurar">Procurar a melhor posição</button></div>`;
    }
    const erro = (t) => { res.innerHTML = `<p class="pv-sim-erro">${esc(t)}</p>`; };
    // a barra anda sozinha e o melhor até agora aparece embaixo; Parar cancela
    const andando = (t) => { res.innerHTML = `<div class="pv-mel-anda"><p><span data-t>${esc(t)}</span> <button type="button" class="btn pv-mini" data-x="parar">Parar</button></p><progress max="1" value="0" aria-label="Andamento"></progress><p class="pv-mel-parcial"></p></div>`; };
    const passo = (f, t) => { const b = res.querySelector('progress'); if (b) b.value = f; const x = res.querySelector('[data-t]'); if (t && x) x.textContent = t; };

    const montar = async (extras) => { const m = await montarDe(d, extras); if (!st.nick && m.f.nick) st.nick = m.f.nick; return m; };
    const passivas = passivasLigadas;
    const nova = () => { parar(); st.grupo = SIM.criarGrupo(); return { vez: st.vez, grupo: st.grupo }; };
    const vale = (v) => v.vez === st.vez;

    async function cenariosDoRanking(v) {
      let de = st.faixa;
      if (st.nick && !de) {
        const j = await pedir('jogador', st.nick).catch((e) => { throw new Error(e.message === 'sem jogador' ? `O tracker não tem o treinador "${st.nick}". Confira o nick ou escolha a posição.` : `Não deu para ler o tracker agora (${e.message}).`); });
        if (!j.rank.posicao) throw new Error(`${j.nick} não está no ranking desta temporada. Escolha a partir de que posição testar.`);
        de = Math.max(1, Math.min(1976, j.rank.posicao - 12));
      }
      if (!de) throw new Error('Diga o seu nick ou a posição a partir da qual testar.');
      const times = await timesDaFaixa(de, 25, (k, n) => { if (vale(v)) passo((k / n) * 0.5, `Lendo os times do ranking: ${k + 1} de ${n}…`); }, () => !vale(v)).catch((e) => { throw new Error(`Não deu para ler os times do ranking agora (${e.message}).`); });
      if (!times) return null;
      const ids = [...new Set(times.flatMap((t) => t.pks.map((p) => p.id)))];
      const f = await SIM.lerFichas({ ...d, adv: [] }, { especies: ids });
      const saida = [], quem = [];
      for (const t of times) {
        const e = SIM.montarEntrada({ meus: [], adv: t.pks.map((p) => ({ ...p, nome: '', nvPvp: true, casa: 0 })) }, { meus: [], especies: f.especies }, 300, false).entrada[1];
        if (e.length) { saida.push(e.map((u, i, l) => ({ ...u, casa: PL.casasDoJogo(l.map((y) => y.alc))[i] }))); quem.push(t); }
      }
      if (!saida.length) throw new Error('A conta não conhece os pokémon desses times.');
      return { cenarios: saida, quem, de };
    }

    async function procurarPosicao(limite) {
      const v = nova();
      andando('Lendo o seu time…');
      try {
        const m = await montar();
        if (!vale(v)) return;
        let cenarios, deOnde = '';
        if (st.est === 'ranking') { const r = await cenariosDoRanking(v); if (!r || !vale(v)) return; cenarios = r.cenarios; deOnde = `${cenarios.length} times, a partir da ${fmt(r.de)}ª posição`; }
        else { if (!m.adv.length) throw new Error('Ponha um adversário no tabuleiro.'); cenarios = st.est === 'segura' ? ES.cenariosDe(m.adv, 6) : cenariosDele(d, m.adv); deOnde = deOndeDele(d, cenarios); }
        const estrategia = { tipo: st.est, i: st.est === 'alvo' ? st.alvo : st.aliado };
        const antes = st.est === 'ranking' ? 0.5 : 0;
        passo(antes, 'Testando posições…');
        const r = await ES.buscarPosicao({ time: m.time, cenarios, estrategia, passivas: passivas(), limiteMs: limite, avaliar: v.grupo.avaliar, quantas: 5, semente: 1 + v.vez, aoAndar: (f, melhor) => {
          if (!vale(v)) return;
          passo(antes + f * (1 - antes));
          const p = res.querySelector('.pv-mel-parcial');
          if (p && melhor) p.textContent = `Melhor até agora: perto de ${pc(melhor.r.chance)} de vitória.`;
        } });
        if (!r || !vale(v)) return;
        st.sel = 0; st.escolheu = false;
        st.res = { r, time: m.time, estrategia, deOnde, mais: limite >= TEMPO_MAIS };
        desenharPosicao();
      } catch (e) { if (vale(v)) erro(e.message || String(e)); }
      finally { if (vale(v)) parar(); else v.grupo.fechar(); }
    }
    // as melhores casas do adversário contra o seu lado como está: a mesma busca, com os lados trocados. O seu lado não muda nem varia
    async function procurarDele(limite) {
      const v = nova();
      andando('Lendo os dois times…');
      try {
        const m = await montar();
        if (!vale(v)) return;
        if (!m.adv.length) throw new Error('A conta não conhece os pokémon do adversário.');
        passo(0, 'Testando as casas do adversário…');
        const r = await ES.buscarPosicao({ time: m.adv.map((u) => ({ ...u, incerto: true })), cenarios: [m.time.map((u) => ({ ...u, exato: !u.incerto }))], estrategia: { tipo: 'maior' }, passivas: passivas(), limiteMs: limite, avaliar: v.grupo.avaliar, semente: 1 + v.vez, aoAndar: (f) => { if (vale(v)) passo(f); } });
        if (!r || !vale(v)) return;
        st.dele = { r, time: m.adv, todos: m.adv.length === d.adv.length, mais: limite >= TEMPO_MAIS };
        desenharDele();
      } catch (e) { if (vale(v)) erro(e.message || String(e)); }
      finally { if (vale(v)) parar(); else v.grupo.fechar(); }
    }
    function desenharDele() {
      const { r, time, todos, mais } = st.dele, { antes, depois } = r;
      const voce = (o) => 1 - o.r.chance, dif = ES.margemDif(depois.r, antes.r), piorou = depois.r.chance - antes.r.chance > dif;
      const maisBtn = mais ? '' : '<button type="button" class="btn" data-x="mais">Procurar mais (até 40 s)</button>';
      const nota = `<p class="pv-mel-nota">${fmt(r.lutas)} lutas simuladas contra o seu lado nas casas de agora. O jogador não sabe onde você está antes da luta: é o pior caso, não o mais provável.</p>`;
      if (!piorou) { res.innerHTML = `<div class="pv-mel-cx"><p class="pv-mel-frase"><b>Ele já está numa das melhores casas.</b> Nenhuma das testadas foi pior para você com certeza. Você vence ${pc(voce(antes))} (±${Math.max(1, Math.round(dif * 100))}).</p><div class="pv-mel-acoes">${maisBtn}</div>${nota}</div>`; return; }
      res.innerHTML = `<div class="pv-mel-cx"><div class="pv-mel-ad">
          <figure><figcaption>Agora você vence <b>${pc(voce(antes))}</b></figcaption>${tabuleiro(time, antes.casas, true)}</figure>
          <i class="ic ic-chevron-right" aria-hidden="true"></i>
          <figure class="novo"><figcaption>Melhores casas dele: você vence <b>${pc(voce(depois))}</b></figcaption>${tabuleiro(time, depois.casas, true)}</figure></div>
        <p class="pv-mel-frase">${esc(motivo(time, antes, depois))}</p>
        <div class="pv-mel-acoes">${todos ? '<button type="button" class="btn pr" data-x="usar-dele">Pôr o adversário nessas casas</button>' : ''}${maisBtn}</div>
        <p class="pv-mel-nota">Com ele nessas casas, volte aqui e procure as melhores casas para o seu time.</p>${nota}</div>`;
    }
    // das posições testadas, as que vencem a de agora ou empatam com ela dentro da margem
    const folga = (a, b, est) => ES.margemDif(a, b) * (est.tipo === 'segura' ? Math.sqrt(3) : 1);   // a pior parte usa 1/3 das lutas
    const posicoesBoas = (r, est) => (r.opcoes || []).filter((o) => ES.nota(o.r, est) > ES.nota(r.antes.r, est) - folga(o.r, r.antes.r, est));
    const queAgora = (x) => { const n = Math.round(x * 100), a = Math.abs(n); return n ? `${a} ${a === 1 ? 'ponto' : 'pontos'} a ${n > 0 ? 'mais' : 'menos'} que agora` : 'Igual a agora'; };
    // lado a lado: clicar numa troca a comparação de cima
    function ladoHTML(r, time, est, mostrada) {
      const boas = posicoesBoas(r, est);
      if (boas.length < 2 && mostrada !== r.antes) return r.opcoes ? '<p class="pv-mel-nota">Nenhuma outra posição, com pelo menos 2 pokémon em casas diferentes, chegou perto desta.</p>' : '';
      if (!boas.length) return '';
      const prim = boas[0], empata = (o) => ES.nota(prim.r, est) - ES.nota(o.r, est) <= folga(prim.r, o.r, est);
      const outra = est.tipo === 'alvo' ? (o) => `Alvo cai primeiro: ${pc(o.r.alvo[est.i] || 0)}` : est.tipo === 'proteger' ? (o) => `Aliado de pé: ${pc(1 - o.r.caiu[est.i])}` : (o) => `${est.tipo === 'ranking' ? 'Piores times' : 'Pior caso'}: ${pc(o.r.pior)}`;
      return `<h4 class="pv-pos-tit">${mostrada === r.antes ? 'Posições que rendem parecido' : 'As melhores posições'}</h4><div class="pv-pos" role="group" aria-label="Posições testadas">${boas.map((o, i) => `<button type="button" class="pv-pos-op${o === mostrada ? ' on' : ''}" data-pos="${i}" aria-pressed="${o === mostrada}"><span class="pv-pos-cab"><b>${pc(o.r.chance)}</b><small>${i + 1}ª${i && empata(o) ? ', empatada' : ''}</small></span>${tabuleiro(time, o.casas)}<small>${outra(o)}</small><small>${queAgora(o.r.chance - r.antes.r.chance)}</small></button>`).join('')}</div>
        <p class="pv-mel-nota">Clique numa para comparar com a de agora. As empatadas ficam dentro da margem da 1ª: na prática, rendem o mesmo. ${est.tipo === 'ranking' ? 'Piores times: a chance contra o terço dos times em que ela vai pior.' : est.tipo === 'alvo' || est.tipo === 'proteger' ? '' : 'Pior caso: a chance no terço das formações dele em que ela vai pior.'}</p>`;
    }
    function desenharPosicao(res_ = res) {
      const { r, time, estrategia: est, deOnde, mais } = st.res;
      const { antes, maior } = r, sel = st.sel || 0;
      const boas = posicoesBoas(r, est), depois = sel > 0 || (r.opcoes && st.escolheu) ? boas[sel] : r.depois;
      const ganho = depois.r.chance - antes.r.chance, dif = ES.margemDif(depois.r, antes.r);
      const custo = maior.r.chance - depois.r.chance;
      const especial = est.tipo === 'alvo' || est.tipo === 'proteger';
      const quem = est.tipo === 'alvo' ? d.adv[est.i].nome : est.tipo === 'proteger' ? time[est.i].nome : '';
      const feito = est.tipo === 'alvo' ? [antes.r.alvo[est.i], depois.r.alvo[est.i], `${quem} é o primeiro dele a cair em`] : est.tipo === 'proteger' ? [1 - antes.r.caiu[est.i], 1 - depois.r.caiu[est.i], `${quem} termina de pé em`] : est.tipo === 'segura' ? [antes.r.pior, depois.r.pior, 'Nas formações piores para você, vence'] : null;
      const melhorou = especial ? feito[1] - feito[0] > 0.03 : est.tipo === 'segura' ? feito[1] > feito[0] + dif * Math.sqrt(3) : ganho > dif;   // a pior parte usa 1/3 das lutas: margem maior
      const maisBtn = mais ? '' : r.opcoes ? '<button type="button" class="btn" data-x="mais">Procurar mais (até 40 s)</button>' : '<button type="button" class="btn" data-x="procurar">Comparar 5 posições (10 s)</button>';
      if (depois === antes || (!melhorou && !st.escolheu)) {
        res_.innerHTML = `<div class="pv-mel-cx"><p class="pv-mel-frase"><b>${antes.r.chance < 0.15 ? 'Só mudar de posição não resolve aqui.' : 'A sua posição de agora já é boa.'}</b> ${antes.r.chance < 0.15 ? 'Nenhuma das testadas melhora com certeza: veja Trocar e Caçar.' : 'Nenhuma das testadas foi melhor com certeza.'} A de agora vence ${pc(antes.r.chance)} (±${(PL.margem(antes.r.chance, antes.r.n) * 100).toFixed(1).replace('.', ',')}).</p><div class="pv-mel-acoes">${maisBtn}</div><p class="pv-mel-nota">${fmt(r.lutas)} lutas simuladas contra ${esc(deOnde)}.</p></div>${ladoHTML(r, time, est, antes)}`;
        return;
      }
      const caro = especial && maior !== depois && custo > Math.max(CUSTO_ALTO, 0);
      res_.innerHTML = `<div class="pv-mel-cx"><div class="pv-mel-ad">
          <figure><figcaption>Agora <b>${pc(antes.r.chance)}</b></figcaption>${tabuleiro(time, antes.casas)}</figure>
          <i class="ic ic-chevron-right" aria-hidden="true"></i>
          <figure class="novo"><figcaption>${sel ? `${sel + 1}ª posição` : 'Sugerida'} <b>${pc(depois.r.chance)}</b> <span>${pts(ganho)} (±${Math.max(1, Math.round(dif * 100))})</span></figcaption>${tabuleiro(time, depois.casas)}</figure></div>
        ${feito ? `<p class="pv-mel-frase"><b>${esc(feito[2])} ${pc(feito[1])}</b> das lutas; na posição de agora, ${pc(feito[0])}.</p>` : ''}
        <p class="pv-mel-frase">${melhorou ? esc(motivo(time, antes, depois)) : 'Está dentro da margem: na prática, rende o mesmo que a de agora.'}</p>
        ${especial && maior !== depois && custo > 0.01 ? `<p class="${caro ? 'pv-mel-caro' : 'pv-mel-frase'}">Custa ${pts(custo).replace('+', '')} de chance em relação à posição que mais vence (${pc(maior.r.chance)}).</p>` : ''}
        <div class="pv-mel-acoes"><button type="button" class="btn${caro ? '' : ' pr'}" data-x="usar">Usar esta posição</button>${caro ? '<button type="button" class="btn pr" data-x="usar-maior">Usar a de maior chance</button>' : ''}${maisBtn}</div>
        <p class="pv-mel-nota">${fmt(r.lutas)} lutas simuladas contra ${esc(deOnde)}. ${d.vistas && est.tipo !== 'ranking' && est.tipo !== 'segura' ? 'Supõe que ele repita as casas vistas na luta, e' : `As casas dele não aparecem ${d.gin ? 'no jogo' : 'no tracker'}, e`} o motor acerta 71 de cada 100 lutas reais: no jogo o ganho pode ser menor.</p></div>${ladoHTML(r, time, est, depois)}`;
    }

    // ---------- contra vários: o time como está, contra adversários prontos ----------
    async function testarVarios() {
      const v = nova(), ranking = st.contra === 'ranking';
      andando('Lendo o seu time…');
      try {
        const times = ranking ? [] : T().prontos();
        if (!ranking && !times.length) throw new Error('O meta da semana ainda não foi baixado. Abra Meta da semana, espere carregar e tente de novo.');
        const m = await montar({ especies: [...new Set(times.flatMap((t) => t.pks.map((p) => p.id)))] });
        if (!vale(v)) return;
        let adversarios, deOnde;
        if (ranking) {
          const r = await cenariosDoRanking(v); if (!r || !vale(v)) return;
          adversarios = r.cenarios.map((time, i) => ({ nome: r.quem[i].nick, pks: r.quem[i].pks, time }));
          deOnde = `${adversarios.length} times, a partir da ${fmt(r.de)}ª posição`;
        } else {
          const nivel = ler('pim-pvp-sim-nivel', 0) || m.nivelMeu;
          adversarios = times.map((t) => {
            const e = SIM.montarEntrada({ meus: [], adv: t.pks.map((p) => ({ ...p, nivel: 0, casa: 0 })) }, { meus: [], especies: m.f.especies }, nivel, false).entrada[1], casas = PL.casasDoJogo(e.map((u) => u.alc));
            return { nome: t.nome, pks: t.pks, time: e.map((u, i) => ({ ...u, casa: casas[i] })) };
          }).filter((a) => a.time.length);
          if (!adversarios.length) throw new Error('A conta não conhece os pokémon desses times.');
          deOnde = `${adversarios.length} times do meta, no nível ${fmt(nivel)} e com a força típica do Ranqueado`;
        }
        const antes = ranking ? 0.5 : 0;
        passo(antes, 'Simulando as lutas…');
        const r = await ES.enfrentar({ time: m.time, adversarios, passivas: passivas(), avaliar: v.grupo.avaliar, aoAndar: (f) => { if (vale(v)) passo(antes + f * (1 - antes)); } });
        if (!r || !vale(v)) return;
        st.varios = { r, time: m.time, deOnde, ranking, ver: -1 };
        desenharVarios();
      } catch (e) { if (vale(v)) erro(e.message || String(e)); }
      finally { if (vale(v)) parar(); else v.grupo.fechar(); }
    }
    function desenharVarios() {
      const { r, time, deOnde, ver, ranking } = st.varios;
      const um = r.contra[ver] || null, x = um ? um.r : r.geral, total = x.unidades.reduce((s, u) => s + u.dano, 0) || 1;
      const vence = r.contra.filter((c) => c.r.chance > 0.5).length;
      const linhas = time.map((u, i) => { const n = x.unidades[i];
        return `<tr><th scope="row"><span class="pv-sim-pk"><img src="${T().sprite(u.id, u.shiny)}" alt="" /><b>${esc(u.nome)}</b></span></th><td>${fmt(n.dano)}</td><td>${pc(n.dano / total)}</td><td>${fmt(n.recebido)}</td><td>${n.abates.toFixed(1).replace('.', ',')}</td><td>${pc(1 - n.caiu)}</td><td>${pc(n.primeiro)}</td></tr>`; }).join('');
      res.innerHTML = `<div class="pv-mel-cx"><p class="pv-mel-frase">Vence em média <b>${pc(r.geral.chance)}</b> das lutas e é favorito contra <b>${vence} de ${r.contra.length}</b> times.</p>
        <div class="pv-var-tab"><table class="pv-sim-tab"><caption>${um ? `Seu time contra ${esc(um.nome)}` : 'Seu time, na média de todos'} ${um ? '<button type="button" class="btn pv-mini" data-ver="-1">Ver a média</button>' : ''}</caption><thead><tr><th scope="col">Pokémon</th><th scope="col" title="Dano médio por luta, de golpe e de passiva">Dano</th><th scope="col" title="Quanto do dano do seu time é dele">Parte</th><th scope="col" title="Dano médio recebido por luta">Recebe</th><th scope="col" title="Quantos adversários ele derruba por luta, em média">Abates</th><th scope="col" title="Em quantas das lutas ele termina de pé">Sobrevive</th><th scope="col" title="Em quantas das lutas ele é o primeiro do seu time a cair">1º a cair</th></tr></thead><tbody>${linhas}</tbody></table></div>
        <h4 class="pv-pos-tit">Do mais difícil para o mais fácil</h4><ul class="pv-var">${r.contra.map((c, i) => `<li class="${i === ver ? 'on' : ''}"><button type="button" class="pv-var-ver" data-ver="${i}" aria-pressed="${i === ver}"><b class="${c.r.chance < 0.5 ? 'ruim' : ''}">${pc(c.r.chance)}</b><span>${esc(c.nome)}</span><span class="pv-var-pks">${c.pks.map((p) => `<img src="${T().sprite(p.id, p.shiny)}" alt="${esc(p.nome)}" title="${esc(p.nome)}" />`).join('')}</span></button><button type="button" class="btn pv-mini" data-por="${i}" aria-label="Pôr ${esc(c.nome)} como adversário no tabuleiro">Pôr no tabuleiro</button></li>`).join('')}</ul>
        <p class="pv-mel-nota">Clique num time para ver a tabela só contra ele. ${fmt(r.lutas)} lutas simuladas contra ${esc(deOnde)}, cada um em várias formações, porque as casas não aparecem no tracker. A margem de cada chance é de até ${Math.ceil(PL.margem(0.5, Math.min(...r.contra.map((c) => c.n))) * 100)} pontos.${ranking ? '' : ' São times montados pelo app, não de jogadores.'} O motor acerta 71 de cada 100 lutas reais.</p></div>`;
    }

    // ---------- pelas últimas lutas: o que elas mostram, e posição, trocas e quem falta, testados contra os adversários que você enfrentou ----------
    async function lerUltimas(v) {
      if (!st.nick) throw new Error('Escreva o seu nick no jogo para o app achar as suas lutas.');
      const j = await pedir('jogador', st.nick).catch((e) => { throw new Error(e.message === 'sem jogador' ? `O tracker não tem o treinador "${st.nick}". Confira o nick: ele precisa estar igual ao do jogo.` : `Não deu para ler o tracker agora (${e.message}).`); });
      const lutas = [], ps = j.partidas.slice(0, 20);
      for (const [k, p] of ps.entries()) {
        if (!vale(v)) return null;
        passo((k / ps.length) * 0.2, `Lendo as suas lutas: ${k + 1} de ${ps.length}…`);
        const t0 = Date.now();
        try { const l = await pedir('partida', `${j.nick}|${p.em}`); if (l.eu.length && l.ele.length && l.golpes.length) lutas.push({ ...l, venci: p.venci }); } catch (_) { /* sem esta: segue com as outras */ }
        if (Date.now() - t0 > 30) await esperar(250);   // a que já está guardada responde na hora
      }
      if (lutas.length < 3) throw new Error(`O tracker tem só ${lutas.length} ${lutas.length === 1 ? 'luta recente' : 'lutas recentes'} de ${j.nick} com os detalhes. São precisas pelo menos 3.`);
      return { nick: j.nick, lutas };
    }
    function diagnosticoHTML(g, uso, igual) {
      const parte = (x) => `<li><img src="${T().sprite(x.id, x.shiny)}" alt="" /><span><b>${esc(x.nome)}</b><small>em ${x.derrotas} de ${g.derrotas} ${g.derrotas === 1 ? 'derrota' : 'derrotas'}</small></span><b class="pv-mel-ganho ruim">${pc(x.parte)}<small>do dano que você levou</small></b></li>`;
      return `<section class="pv-ult"><h4>O que as lutas mostram</h4><p class="pv-mel-frase">Você venceu <b>${g.vitorias} de ${g.total}</b>.${g.primeiro ? ` Nas derrotas, quem mais cai primeiro é <b>${esc(g.primeiro.nome)}</b>: ${g.primeiro.primeiro} de ${g.primeiro.derrotas}.` : ''}</p>
        ${g.ameacas.length ? `<p class="pv-mel-nota">Quem mais machucou o seu time nas derrotas:</p><ul class="pv-mel-trocas pv-ult-am">${g.ameacas.slice(0, 3).map(parte).join('')}</ul>` : ''}
        ${igual ? '' : `<p class="pv-mel-caro">O time do tabuleiro não é o que você mais usou nessas lutas (${esc(uso.pks.map((p) => p.nome).join(', '))}, em ${uso.n} de ${g.total}). As sugestões abaixo são para o do tabuleiro. <button type="button" class="btn pv-mini" data-x="time-lutas">Usar o time das lutas</button></p>`}</section>`;
    }
    function niveisHTML(n, sobe, time, deOnde) {
      const linhas = n.opcoes.map((o) => ({ ...o, ganho: o.r.chance - n.base.r.chance, certo: o.r.chance - n.base.r.chance > ES.margemDif(o.r, n.base.r) }));
      const um = linhas[0], outro = linhas[1];
      const frase = !um || !um.certo ? 'Com esse XP, nenhum deles muda a chance com certeza.'
        : outro && um.r.chance - outro.r.chance <= ES.margemDif(um.r, outro.r) ? `<b>${esc(time[um.opcao.i].nome)}</b> e <b>${esc(time[outro.opcao.i].nome)}</b> rendem quase o mesmo: comece pelo que for mais fácil de treinar.`
          : `Comece por <b>${esc(time[um.opcao.i].nome)}</b>: é quem mais aumenta a sua chance.`;
      return `<h4>Quem vale subir de nível</h4><p class="pv-mel-frase">${frase}</p><ul class="pv-mel-trocas pv-ult-am">${linhas.map(({ opcao: o, r, ganho, certo }) => { const u = time[o.i];
        return `<li><img src="${T().sprite(u.id, u.shiny)}" alt="" /><span><b>${esc(u.nome)}</b><small>Nv ${fmt(o.de)} → ${fmt(o.para)} (+${fmt(o.para - o.de)})</small></span><b class="pv-mel-ganho${certo ? '' : ' fraco'}">${certo ? pts(ganho) : 'sem ganho certo'}<small>${certo ? `vai a ${pc(r.chance)}` : 'dentro da margem'}</small></b></li>`; }).join('')}</ul>
        <p class="pv-mel-nota">Todos recebem o mesmo XP: o que leva um pokémon do Nv ${fmt(sobe.deReferencia)} ao ${fmt(sobe.deReferencia + 500)}. Os de nível baixo sobem mais com ele. ${fmt(n.lutas)} lutas simuladas contra ${esc(deOnde)}.</p>`;
    }
    async function procurarUltimas() {
      const v = nova();
      andando('Lendo as suas lutas…');
      try {
        const u = await lerUltimas(v);
        if (!u || !vale(v)) return;
        const D = window.PvpUltimas, g = D.diagnostico(u.lutas), uso = D.timeUsado(u.lutas);
        st.uso = uso;
        const igual = !d.meus.length || T().mesmoTime(d.meus, uso.pks);
        const barra = res.innerHTML;
        res.innerHTML = `${diagnosticoHTML(g, uso, igual)}<div data-p="posicao"></div><div data-p="trocar"></div><div data-p="nivel"></div><div data-p="cacar"></div><div data-p="anda">${barra}</div>`;
        const parteDe = (k) => res.querySelector(`[data-p="${k}"]`);
        if (!d.meus.length) { parteDe('anda').innerHTML = '<div class="pv-mel-acoes"><button type="button" class="btn pr" data-x="time-lutas">Pôr o time destas lutas no tabuleiro</button></div><p class="pv-mel-nota">As sugestões precisam do seu time no tabuleiro.</p>'; return; }
        passo(0.22, 'Lendo o seu time e a sua caixa…');
        const daCx = T().paraTrocar(24), falta = T().paraCacar(30);
        const m = await montar({ uids: daCx.map((c) => c.uid), especies: [...new Set([...falta.map((c) => c.id), ...u.lutas.flatMap((l) => l.ele.map((p) => p.id))])] });
        if (!vale(v)) return;
        // cada adversário entra uma vez, com a vida e o Z-Move daquela luta; as casas dele não vêm: as formações prováveis se revezam
        const cenarios = u.lutas.map((l) => SIM.montarEntrada({ meus: [], adv: l.ele.filter((p) => p.id && p.hp > 0).map((p) => ({ ...p, nvPvp: true, casa: 0 })) }, { meus: [], especies: m.f.especies }, 300, false).entrada[1]).filter((l) => l.length)
          .map((l, k) => { const base = PL.casasDoJogo(l.map((x) => x.alc)), c = ES.cenariosDe(l.map((x, i) => ({ ...x, casa: base[i] }))); return c[k % c.length]; });
        if (!cenarios.length) throw new Error('A conta não conhece os pokémon desses adversários.');
        const esp = new Map(m.f.especies.map((e) => [e.id, e])), efet = window.PokeWiki.efetividade;
        const porque = (un) => { const l = D.acerta(un.golpes, un.tipos, g.ameacas.slice(0, 6), (id) => (esp.get(id) || {}).tipos, efet); return l.length ? `acerta ${l.slice(0, 3).map((x) => x.nome).join(', ')} com ×2` : ''; };
        const op = { time: m.time, cenarios, passivas: passivas(), limiteMs: TEMPO, avaliar: v.grupo.avaliar, semente: 1 + v.vez };
        const deOnde = `${cenarios.length} adversários das suas últimas lutas`;
        passo(0.25, 'Testando posições…');
        const r = await ES.buscarPosicao({ ...op, estrategia: { tipo: 'ranking' }, aoAndar: (f) => { if (vale(v)) passo(0.25 + f * 0.2); } });
        if (!r || !vale(v)) return;
        st.res = { r, time: m.time, estrategia: { tipo: 'ranking' }, deOnde, mais: true };
        desenharPosicao(parteDe('posicao')); parteDe('posicao').insertAdjacentHTML('afterbegin', '<h4>Posição</h4>');
        // o motor e a vida real discordam muito: diz antes dos números, para ninguém ler a chance como promessa
        const real = g.vitorias / g.total, motor = r.antes.r.chance;
        if (igual && Math.abs(real - motor) > 0.2) parteDe('posicao').querySelector('h4').insertAdjacentHTML('afterend', `<p class="pv-mel-caro">O motor dá ${pc(motor)} para este time e você venceu ${pc(real)} dessas lutas. Use os números para comparar uma opção com outra, não como a chance real.</p>`);
        const trocas = async (cands, unidades, caca, de) => {
          const alvo = parteDe(caca ? 'cacar' : 'trocar'), opcoes = opcoesDe(m.time, unidades, cands);
          let q = null;
          if (opcoes.length) { q = await ES.buscarTrocas({ ...op, opcoes, aoAndar: (f) => { if (vale(v)) passo(de + f * 0.2); } }); if (!q || !vale(v)) return false; desenharTrocas(q, m.time, caca, TEMPO_MAIS, alvo, { deOnde, porque, max: 3 }); }
          else alvo.innerHTML = `<p class="pv-mel-frase">${caca ? 'Nenhuma espécie do meta com hunt conhecida falta na sua caixa.' : 'A caixa não tem outros pokémon para testar.'}</p>`;
          alvo.insertAdjacentHTML('afterbegin', `<h4>${caca ? 'Quem falta na composição' : 'Trocas com a sua caixa'}</h4>`);
          return true;
        };
        passo(0.45, 'Testando trocas com a sua caixa…');
        if (!(await trocas(daCx, daCx.map((_, i) => daCaixa(m.f.meus[d.meus.length + i])), false, 0.45))) return;
        passo(0.65, 'Testando quem vale subir de nível…');
        const sobe = D.subindo(m.time, PL.nivelDeArena);
        const n = await ES.compararFichas({ ...op, opcoes: sobe.opcoes, limiteMs: TEMPO / 2, aoAndar: (f) => { if (vale(v)) passo(0.65 + f * 0.13); } });
        if (!n || !vale(v)) return;
        parteDe('nivel').innerHTML = niveisHTML(n, sobe, m.time, deOnde);
        passo(0.78, 'Testando pokémon que você ainda não tem…');
        if (!(await trocas(falta, unidadesDeCaca(m, falta), true, 0.78))) return;
        parteDe('anda').innerHTML = '<p class="pv-mel-nota">Os ganhos não se somam: depois de usar uma sugestão, analise de novo. O motor acerta cerca de 71 de cada 100 lutas reais, e o próximo adversário será outro.</p>';
      } catch (e) {
        if (!vale(v)) return;
        const a = res.querySelector('[data-p="anda"]'); if (a) a.innerHTML = `<p class="pv-sim-erro">${esc(e.message || String(e))}</p>`; else erro(e.message || String(e));
      } finally { if (vale(v)) parar(); else v.grupo.fechar(); }
    }

    // de quem ainda não tem: a espécie no nível e na força média do seu time
    function unidadesDeCaca(m, cands) {
      const esp = new Map(m.f.especies.map((e) => [e.id, e]));
      const nivel = Math.round(m.time.reduce((s, u) => s + u.nivel, 0) / m.time.length);
      const fs = m.time.map((u) => { const e = esp.get(u.id); return e ? u.stats.hp / (((e.bases[0] + 56) * u.nivel) / 100) : 0; }).filter((x) => x > 0);
      const forca = fs.length ? fs.reduce((s, x) => s + x, 0) / fs.length : SIM.FORCA.comum;
      return cands.map((c) => { const e = esp.get(c.id); return e ? { nome: e.nome, id: e.id, shiny: false, tipos: e.tipos, nivel, nivelReal: PL.nivelReal(nivel), stats: SIM.statsEstimados(e, nivel, false, forca), golpes: SIM.golpes(e.golpes), z: null, alc: e.alc, baseSpeed: e.bases[5], ivSpeed: 28, passiva: e.passiva, bst: e.bst } : null; });
    }

    // trocas: da caixa (ficha exata) ou de quem ainda não tem (espécie, no nível e na força média do time)
    async function procurarTrocas(limite) {
      const v = nova(), caca = st.aba === 'cacar';
      if (!d.adv.length) { erro('Ponha um adversário no tabuleiro: a troca é testada contra ele.'); parar(); return; }
      andando(caca ? 'Lendo as espécies…' : 'Lendo a sua caixa…');
      try {
        const cands = caca ? T().paraCacar(60) : T().paraTrocar(24);
        if (!cands.length) throw new Error(caca ? 'Não há espécie do meta com hunt conhecida que falte na sua caixa. Clique em Ler de novo na tela PvP para o app aprender as hunts.' : 'A caixa não tem outros pokémon para testar.');
        const m = await montar(caca ? { especies: cands.map((c) => c.id) } : { uids: cands.map((c) => c.uid) });
        if (!vale(v)) return;
        const unidades = caca ? unidadesDeCaca(m, cands) : cands.map((_, i) => daCaixa(m.f.meus[d.meus.length + i]));
        const opcoes = opcoesDe(m.time, unidades, cands);
        if (!opcoes.length) throw new Error('A conta não mandou a ficha desses pokémon. Recarregue a conta (F5 dentro dela) e tente de novo.');
        passo(0.05, `Testando ${fmt(opcoes.length)} trocas…`);
        const r = await ES.buscarTrocas({ time: m.time, cenarios: cenariosDele(d, m.adv), opcoes, passivas: passivas(), limiteMs: limite, avaliar: v.grupo.avaliar, semente: 1 + v.vez, aoAndar: (f) => { if (vale(v)) passo(f); } });
        if (!r || !vale(v)) return;
        desenharTrocas(r, m.time, caca, limite);
      } catch (e) { if (vale(v)) erro(e.message || String(e)); }
      finally { if (vale(v)) parar(); else v.grupo.fechar(); }
    }
    function desenharTrocas(r, time, caca, limite, res_ = res, { deOnde = d.vistas ? 'este adversário, nas casas vistas na luta' : 'este adversário, em várias formações dele', porque = null, max = 5 } = {}) {
      const boas = r.trocas.filter((t) => t.r.chance - r.base.r.chance > ES.margemDif(t.r, r.base.r)).slice(0, max);
      if (caca) st.cacas = boas; else st.trocas = boas;
      const mais = limite >= TEMPO_MAIS ? '' : '<button type="button" class="btn" data-x="mais">Procurar mais (até 40 s)</button>';
      res_.innerHTML = `<div class="pv-mel-cx"><p class="pv-mel-frase">Com o time de agora: <b>${pc(r.base.r.chance)}</b> de vitória.</p>${boas.length ? `<ul class="pv-mel-trocas">${boas.map((t, k) => {
        const u = t.opcao.unidade, sai = time[t.opcao.i], c = t.opcao.cand;
        return `<li><img src="${T().sprite(u.id, u.shiny)}" alt="" /><span><b>${esc(u.nome)}</b> no lugar de ${esc(sai.nome)}<small>${caca ? esc(c.onde) : `Nv ${fmt(u.nivelReal)} · poder ${fmt(c.poder)}`}${porque && porque(u) ? `<br />${esc(porque(u))}` : ''}</small></span><b class="pv-mel-ganho">${pts(t.r.chance - r.base.r.chance)}<small>vai a ${pc(t.r.chance)}</small></b>${caca ? `<button type="button" class="btn pv-mini" data-hunt="${k}">Ver hunts</button>` : `<button type="button" class="btn pv-mini pr" data-troca="${k}">Trocar</button>`}</li>`;
      }).join('')}</ul>` : `<p class="pv-mel-frase">${caca ? 'Nenhuma espécie testada melhora o time com certeza.' : 'Nenhuma troca com a sua caixa melhora o time com certeza.'}</p>`}
        <div class="pv-mel-acoes">${mais}</div>
        <p class="pv-mel-nota">${fmt(r.lutas)} lutas simuladas contra ${esc(deOnde)}.${caca ? ' Supõe o mesmo nível e a força média do seu time, sem shiny e sem Z-Move.' : ' Quem entra fica na casa de quem saiu ou na melhor livre do alcance dele.'}</p></div>`;
    }

    const procurar = (limite) => (st.aba === 'ultimas' ? procurarUltimas() : st.aba === 'varios' ? testarVarios() : st.aba === 'posicao' ? (st.casasDe === 'ele' ? procurarDele(limite) : procurarPosicao(limite)) : procurarTrocas(limite));
    dlg.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.aba) { if (b.dataset.aba === st.aba) return; parar(); st.aba = b.dataset.aba; res.innerHTML = ''; desenharOpcoes(); return; }
      if (b.dataset.de) { if (b.dataset.de === st.casasDe) return; parar(); st.casasDe = b.dataset.de; res.innerHTML = ''; desenharOpcoes(); op.querySelector('[data-de].on').focus(); return; }
      if (b.dataset.est) { if (b.dataset.est === st.est) return; parar(); st.est = b.dataset.est; gravar('pim-pvp-estrategia', st.est); res.innerHTML = ''; desenharOpcoes(); op.querySelector('.pv-mel-est.on').focus(); return; }
      if (b.dataset.contra) { if (b.dataset.contra === st.contra) return; parar(); st.contra = b.dataset.contra; res.innerHTML = ''; desenharOpcoes(); op.querySelector('.pv-mel-est.on').focus(); return; }
      if (b.dataset.ver) { const k = Number(b.dataset.ver), foco = k < 0 ? st.varios.ver : k; st.varios.ver = k === st.varios.ver ? -1 : k; desenharVarios(); const n = res.querySelector(`.pv-var [data-ver="${foco}"]`); if (n) n.focus({ preventScroll: true }); return; }
      if (b.dataset.por) { const c = st.varios.r.contra[Number(b.dataset.por)]; dlg.close(); T().adversario(c.nome, c.pks); return; }
      if (b.dataset.troca) { const t = st.trocas[Number(b.dataset.troca)]; dlg.close(); T().trocar(d.meus[t.opcao.i].uid, t.opcao.cand.uid, t.casa); return; }
      if (b.dataset.hunt) { const t = st.cacas[Number(b.dataset.hunt)]; dlg.close(); T().verHunts(t.opcao.cand.busca); return; }
      if (b.dataset.pos) { st.sel = Number(b.dataset.pos); st.escolheu = true; desenharPosicao(); const n = res.querySelector(`[data-pos="${st.sel}"]`); if (n) n.focus({ preventScroll: true }); return; }
      const x = b.dataset.x;
      if (x === 'fechar') dlg.close();
      if (x === 'time-lutas') { const pks = st.uso.pks; dlg.addEventListener('close', () => { if (T().meuTime(pks)) abrir('ultimas', 'ja'); }); dlg.close(); return; }
      if (x === 'parar') { parar(); res.innerHTML = '<p class="pv-mel-frase">Busca cancelada. O tabuleiro não mudou.</p>'; }
      if (x === 'procurar') procurar(TEMPO);
      if (x === 'mais') procurar(TEMPO_MAIS);
      if (x === 'usar-dele') { const c = st.dele.r.depois.casas; dlg.close(); T().porCasasAdv(c); return; }
      if (x === 'usar' || x === 'usar-maior') { const o = x === 'usar-maior' ? st.res.r.maior : st.escolheu ? posicoesBoas(st.res.r, st.res.estrategia)[st.sel] : st.res.r.depois; dlg.close(); T().porCasas(Object.fromEntries(d.meus.map((m, i) => [m.uid, o.casas[i]]))); }
    });
    dlg.addEventListener('change', (e) => {
      const c = e.target.dataset.c; if (!c) return;
      if (c === 'alvo') st.alvo = Number(e.target.value);
      if (c === 'aliado') st.aliado = Number(e.target.value);
      if (c === 'nick') { st.nick = e.target.value.trim(); gravar('pim-pvp-nick', { ...ler('pim-pvp-nick', {}), [d.conta]: st.nick }); }
      if (c === 'faixa') { const n = Math.round(Number(e.target.value)); st.faixa = n >= 1 ? Math.min(1976, n) : null; gravar('pim-pvp-faixa-de', { ...ler('pim-pvp-faixa-de', {}), [d.conta]: st.faixa }); }
    });
    desenharOpcoes();
    dlg.showModal();
    if (d.conta < 0) { op.innerHTML = ''; erro('Escolha a conta da caixa no alto da tela PvP.'); return; }
    if (st.aba === 'ultimas') { if (ja && st.nick) procurar(TEMPO); else op.querySelector('input').focus(); return; }
    if (!d.meus.length) { op.innerHTML = ''; erro('Ponha pelo menos um pokémon do seu lado no tabuleiro.'); return; }
    // vindo de uma sugestão pronta: mostra na hora, sem procurar de novo
    if (st.aba === 'posicao' && st.est === 'maior' && prontas.posicao) { st.res = prontas.posicao; desenharPosicao(); }
    if (st.aba === 'trocar' && prontas.trocar) desenharTrocas(prontas.trocar.r, prontas.trocar.time, false, RAPIDO);
  }
  botao.addEventListener('click', () => abrir());
  if (linhaSug) linhaSug.addEventListener('click', (e) => { const b = e.target.closest('[data-sug]'); if (b) abrir(b.dataset.sug, b.dataset.sug === 'posicao' ? 'maior' : ''); });
  window.PvpMelhorar = { ESTRATEGIAS, abrir, sugerir, esquecer, sortear };
})();
