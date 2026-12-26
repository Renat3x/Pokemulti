// PvP > Últimas lutas: as lutas recentes de um treinador no tracker do jogo, cada uma numa linha do tempo com a vida dos 10 pokémon. O tracker
// não guarda as casas do tabuleiro: por isso é uma linha do tempo, e não a arena. Só leitura.
(() => {
  'use strict';
  const botao = document.getElementById('pv-historico');
  if (!botao) return;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => Math.round(Number(n) || 0).toLocaleString('pt-BR');
  const mil = (n) => (n >= 1e6 ? `${(n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi` : n >= 1e4 ? `${Math.round(n / 1e3).toLocaleString('pt-BR')} mil` : fmt(n));
  const seg = (ms) => `${(ms / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s`;
  const quando = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); };
  const ler = (k, p) => { try { return JSON.parse(localStorage.getItem(k) || 'null') ?? p; } catch (_) { return p; } };
  const gravar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) { /* fica na memória */ } };
  const T = () => window.PvpTela;
  const golpe = (n) => (T() && T().nomeGolpe ? T().nomeGolpe(n) : n);
  const pedir = async (tipo, valor) => { const api = window.api && window.api.pvpTracker; if (!api) return { erro: 'reinicie o app' }; try { return await api(tipo, valor); } catch (e) { return { erro: String((e && e.message) || e) }; } };

  // a luta em linhas: a vida de cada um ao longo do tempo, o dano que causou, quando caiu e os momentos que decidiram
  function linhaDoTempo(d) {
    const times = [d.eu, d.ele];
    const U = times.map((t, l) => t.map((p, i) => ({ lado: l, i, ...p, dano: 0, caiu: null, pontos: [[0, p.hp]] })));
    const fim = Math.max(d.ms || 0, ...d.golpes.map((g) => g[0]), 1);
    const momentos = [];
    for (const [t, l, i, al, nome, tipo, dano, hp, ef] of d.golpes) {
      const a = U[l] && U[l][i], v = U[1 - l] && U[1 - l][al];
      if (!a || !v) continue;
      a.dano += dano; v.pontos.push([t, hp]);
      const z = /^(Z-|TM )/.test(nome);
      if (z) momentos.push({ t, lado: l, z: true, tipo, alvo: v, txt: `${a.nome} usou ${golpe(nome)} em ${v.nome}: ${fmt(dano)}` });
      if (hp <= 0 && v.caiu == null) { v.caiu = t; momentos.push({ t, lado: l, cai: true, txt: `${v.nome} caiu para ${a.nome} (${golpe(nome)}${ef >= 250 ? ', super efetivo' : ''})` }); }
    }
    return { U, fim, momentos: momentos.sort((x, y) => x.t - y.t) };
  }

  let aberta = null;
  function abrir() {
    if (aberta || !T()) return;
    const foco = document.activeElement, conta = T().luta().conta;
    const dlg = document.createElement('dialog');
    dlg.className = 'pim-dialogo pv-hist';
    dlg.setAttribute('aria-labelledby', 'pv-hist-tit');
    dlg.innerHTML = `<div class="pv-sim-cab"><h3 id="pv-hist-tit">Últimas lutas</h3><button type="button" class="pv-sim-x" data-x="fechar" aria-label="Fechar"><i class="ic ic-x" aria-hidden="true"></i></button></div>
      <form class="pv-jog-form"><input class="pv-campo" maxlength="30" placeholder="Seu nick no jogo" aria-label="Nick do treinador" autocomplete="off" value="${esc(ler('pim-pvp-nick', {})[conta] || '')}" /><button type="submit" class="btn pr">Ver lutas</button></form>
      <div class="pv-hist-corpo" aria-live="polite"><p class="pv-jog-msg">Escreva o seu nick para ver as suas lutas do Ranqueado. O app lembra dele nesta conta.</p></div>`;
    document.body.appendChild(dlg); aberta = dlg;
    const corpo = dlg.querySelector('.pv-hist-corpo'), campo = dlg.querySelector('input');
    let j = null, pedido = 0;
    dlg.addEventListener('close', () => { pedido++; dlg.remove(); aberta = null; if (foco && foco.isConnected) foco.focus(); });
    const msg = (t) => { corpo.innerHTML = `<p class="pv-jog-msg">${esc(t)}</p>`; };
    const falha = (r, nick) => (r.erro === 'sem jogador' ? `O tracker não tem o treinador "${nick}". Confira o nick: ele precisa estar igual ao do jogo.` : `Não deu para ler o tracker agora (${r.erro}).`);
    const minis = (l) => l.map(([id, nome, , sh]) => `<img src="${T().sprite(id, sh === 1)}" alt="${esc(nome)}" title="${esc(nome)}" />`).join('');

    async function lista(nick) {
      const meu = ++pedido;
      msg(`Lendo as lutas de ${nick}…`);
      const r = await pedir('jogador', nick);
      if (meu !== pedido) return;
      if (r.erro) { msg(falha(r, nick)); return; }
      j = r; gravar('pim-pvp-nick', { ...ler('pim-pvp-nick', {}), [conta]: r.nick });
      desenharLista();
    }
    function desenharLista() {
      if (!j.partidas.length) { msg(`O tracker não tem lutas recentes de ${j.nick}.`); return; }
      const v = j.partidas.filter((p) => p.venci).length;
      corpo.innerHTML = `<p class="pv-hist-res"><b>${esc(j.nick)}</b> ${j.rank.posicao ? `${fmt(j.rank.posicao)}º, ${fmt(j.rank.pontos)} pts. ` : ''}Venceu ${v} das últimas ${j.partidas.length}.${window.PvpMelhorar ? ' <button type="button" class="btn pv-mini pr" data-x="melhorar">Sugerir melhorias com estas lutas</button>' : ''}</p>
        <ul class="pv-hist-lista">${j.partidas.map((p, k) => `<li><button type="button" data-luta="${k}" class="${p.venci ? 'v' : 'd'}"><b>${p.venci ? 'Vitória' : 'Derrota'}</b><span class="pv-hist-op">contra ${esc(p.op || '?')}<small>${esc(quando(p.em))}${p.opPontos ? ` · ${fmt(p.opPontos)} pts` : ''}</small></span><span class="pv-hist-minis">${minis(p.eu)}</span><span class="pv-hist-minis">${minis(p.ele)}</span><i class="ic ic-chevron-right" aria-hidden="true"></i></button></li>`).join('')}</ul>`;
    }
    async function abrirLuta(k) {
      const p = j.partidas[k], meu = ++pedido;
      msg('Lendo a luta…');
      const d = await pedir('partida', `${j.nick}|${p.em}`);
      if (meu !== pedido) return;
      if (d.erro || !d.eu.length || !d.ele.length) { corpo.innerHTML = `<p class="pv-jog-msg">${esc(d.erro ? falha(d, j.nick) : 'O tracker não guardou os detalhes desta luta.')}</p><button type="button" class="btn" data-x="lista">Voltar às lutas</button>`; return; }
      const { U, fim, momentos } = linhaDoTempo(d);
      const L = 1000, A = 26, maior = Math.max(1, ...U.flat().map((u) => u.dano));
      // a vida de cada um: degraus que descem a cada golpe
      const area = (u) => { let s = `M0 ${A}`, y = 0; const Y = (hp) => (A - (Math.max(0, hp) / Math.max(1, u.hp)) * (A - 2)).toFixed(1); s += ` L0 ${Y(u.hp)}`; y = Y(u.hp); for (const [t, hp] of u.pontos) { const x = ((t / fim) * L).toFixed(1); s += ` L${x} ${y}`; y = Y(hp); s += ` L${x} ${y}`; } const f = (((u.caiu ?? fim) / fim) * L).toFixed(1); return `${s} L${f} ${y} L${f} ${A} Z`; };
      const linha = (u) => { const zs = momentos.filter((m) => m.z && m.alvo === u); return `<li><img src="${T().sprite(u.id, u.shiny)}" alt="" /><span class="pv-ht-nome"><b>${esc(u.nome)}</b><small>Nv ${fmt(u.nivel)}</small></span>
        <span class="pv-ht-vida"><svg viewBox="0 0 ${L} ${A}" preserveAspectRatio="none" role="img" aria-label="${esc(`${u.nome}: ${u.caiu == null ? 'ficou de pé' : `caiu aos ${seg(u.caiu)}`}`)}"><path d="${area(u)}" /></svg>${zs.map((m) => `<i class="z" style="left:${(m.t / fim) * 100}%" title="${esc(`${seg(m.t)}: ${m.txt}`)}"></i>`).join('')}${u.caiu == null ? '' : `<i class="cai" style="left:${(u.caiu / fim) * 100}%" title="Caiu aos ${seg(u.caiu)}">×</i>`}</span>
        <span class="pv-ht-dano" title="Dano causado na luta: ${fmt(u.dano)}"><i style="width:${(u.dano / maior) * 100}%"></i><b>${mil(u.dano)}</b></span></li>`; };
      corpo.innerHTML = `<div class="pv-hist-topo"><button type="button" class="btn pv-mini" data-x="lista">Voltar às lutas</button><p><b class="${p.venci ? 'v' : 'd'}">${p.venci ? 'Vitória' : 'Derrota'}</b> contra ${esc(p.op || '?')}, em ${seg(fim)} <small>${esc(quando(p.em))}</small></p><button type="button" class="btn pv-mini pr" data-x="adv">Pôr como adversário</button></div>
        <div class="pv-ht">${U.map((t, l) => `<section class="${l ? 'dele' : 'meu'}"><h4><span>${esc(l ? p.op || 'Adversário' : j.nick)}</span><span>Vida durante a luta</span><span>Dano</span></h4><ul>${t.map(linha).join('')}</ul></section>`).join('')}
          <div class="pv-ht-eixo" aria-hidden="true"><span>0 s</span><span>${seg(fim / 2)}</span><span>${seg(fim)}</span></div></div>
        <p class="pv-mel-nota"><i class="pv-ht-leg"></i> recebeu um Z-Move. A cura não vem no tracker: a vida só sobe no golpe seguinte.</p>
        <h4 class="pv-jog-sub">Momentos que decidiram</h4><ol class="pv-ht-mom">${momentos.map((m) => `<li class="${m.lado ? 'dele' : 'meu'}${m.cai ? ' cai' : ''}"><span>${seg(m.t)}</span>${esc(m.txt)}</li>`).join('') || '<li>Ninguém caiu nem usou Z-Move.</li>'}</ol>`;
      corpo.querySelector('[data-x="adv"]').addEventListener('click', () => { dlg.close(); T().adversario(p.op, d.ele); });
      corpo.scrollTop = 0; dlg.scrollTop = 0;
    }
    dlg.addEventListener('click', (e) => {
      const l = e.target.closest('[data-luta]'); if (l) { abrirLuta(Number(l.dataset.luta)); return; }
      const x = e.target.closest('[data-x]'); if (!x) return;
      if (x.dataset.x === 'fechar') dlg.close();
      if (x.dataset.x === 'melhorar') { dlg.close(); window.PvpMelhorar.abrir('ultimas', 'ja'); }
      if (x.dataset.x === 'lista') { pedido++; desenharLista(); }
    });
    dlg.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); const q = campo.value.trim(); if (q) lista(q); });
    dlg.showModal();
    if (campo.value) lista(campo.value.trim()); else campo.focus();
  }
  window.PvpHistorico = { linhaDoTempo };
  botao.addEventListener('click', abrir);
})();
