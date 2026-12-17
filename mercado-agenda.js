// Guia > Agenda: os próximos eventos fixos do jogo (horários da Wiki do PokeIdle, em Brasília) e os lembretes pelo Windows. Tudo é conta
// feita aqui, sem rede.
(() => {
  'use strict';
  const M = window.Mercado;
  if (!M) return;
  const $ = (s) => document.querySelector(s);

  // ---- Agenda: próximas ocorrências (Brasília = UTC−3, sem horário de verão) ----
  const BRT = 3 * 3600 * 1000;
  const brt = (ano, mes, dia, h = 0, m = 0) => Date.UTC(ano, mes, dia, h, m) + BRT;   // instante em que são h:m em Brasília
  function proximos(agora) {
    const u = new Date(agora);
    const local = new Date(agora - BRT);   // "relógio de Brasília" lido com os getUTC*
    const a = local.getUTCFullYear(), m = local.getUTCMonth(), d = local.getUTCDate(), dow = local.getUTCDay();
    const prox = (...instantes) => instantes.filter((x) => x > agora).sort((x, y) => x - y)[0];
    const semanal = (diaSemana, h, min) => {
      const alvo = brt(a, m, d + ((diaSemana - dow + 7) % 7), h, min);
      return alvo > agora ? alvo : alvo + 7 * 86400000;
    };
    const lista = [
      ['Virada do dia: Passe de Batalha, alvo dos Atrasados e placar do Mini Games', prox(brt(a, m, d + 1), brt(a, m, d + 2))],
      ['Tipo do dia, cartelas do Prey, prêmio dos chefes e entrada da Torre Eterna: virada das 18:00', prox(brt(a, m, d, 18), brt(a, m, d + 1, 18))],
      ['Raid Gigantamax: fim das inscrições (segunda, 16:00)', semanal(1, 16, 0)],
      ['Raid Gigantamax: batalha (segunda, 20:00)', semanal(1, 20, 0)],
      ['Guerra de Guilds (diária, 19:00 de Brasília, simulada no servidor)', prox(Date.UTC(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate(), 22), Date.UTC(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate() + 1, 22))],
      ['Showdown: inscrições e equipe fecham (quarta, 20:00)', semanal(3, 20, 0)],
      ['Showdown: primeira rodada (quarta, 21:00)', semanal(3, 21, 0)],
      ['Virada semanal: PvP Ranqueado, Top Catch e Torre Eterna (sábado, 23:59)', semanal(6, 23, 59)],
      ['Top PvP Mensal: fecha (último sábado do mês, 23:59)', prox(...[0, 1].map((k) => { const fim = new Date(Date.UTC(a, m + 1 + k, 0)); return brt(a, m + k, fim.getUTCDate() - ((fim.getUTCDay() + 1) % 7), 23, 59); }))],
      ['Prêmios do mês: Guild Global, Top Treinadores, Coins, Bosses e Gemas (dia 1, 00:00)', prox(brt(a, m + 1, 1), brt(a, m + 2, 1))],
      ['Campeonato Amador: fim das inscrições (fim do dia 13)', prox(brt(a, m, 14), brt(a, m + 1, 14))],
      ['Campeonato Amador: lutas (dia 15, 00:00)', prox(brt(a, m, 15), brt(a, m + 1, 15))],
      ['Campeonato Mundial: fim das inscrições (fim do dia 29)', prox(brt(a, m, 30), brt(a, m + 1, 30))],
      ['Campeonato Mundial: lutas (último dia do mês, 00:00)', prox(brt(a, m + 1, 0), brt(a, m + 2, 0))],
    ];
    return lista.sort((x, y) => x[1] - y[1]);
  }
  // lembretes da agenda: o grupo de cada evento, a antecedência e quais grupos avisar (guardado só neste computador)
  const grupoDe = (nome) => (/^(Virada do dia|Tipo do dia)/.test(nome) ? 'dia' : /^Guerra/.test(nome) ? 'guerra' : /^Showdown/.test(nome) ? 'showdown' : /^(Virada semanal|Raid)/.test(nome) ? 'semana' : 'mes');
  const CHAVE_AGENDA = 'pim-agenda-v1';
  const agendaPref = (() => {
    try {
      const s = JSON.parse(localStorage.getItem(CHAVE_AGENDA)) || {};
      const g = s.grupos && typeof s.grupos === 'object' ? s.grupos : {};
      return { antes: [0, 5, 10, 15, 30, 60].includes(s.antes) ? s.antes : 0, grupos: { guerra: g.guerra !== false, showdown: !!g.showdown, semana: !!g.semana, dia: !!g.dia, mes: !!g.mes } };
    } catch (_) { return { antes: 0, grupos: { guerra: true, showdown: false, semana: false, dia: false, mes: false } }; }
  })();
  const agendaAvisados = new Set();
  function verificarAgenda() {
    if (!agendaPref.antes) return;
    const agora = Date.now();
    for (const [nome, quando] of proximos(agora)) {
      const falta = quando - agora;
      const chave = `${nome}@${quando}`;
      if (!agendaPref.grupos[grupoDe(nome)] || falta <= 0 || falta > agendaPref.antes * 60000 || agendaAvisados.has(chave)) continue;
      agendaAvisados.add(chave);
      const min = Math.max(1, Math.round(falta / 60000));
      if (window.api && window.api.buffAviso) window.api.buffAviso('Agenda do PokeIdle', `${nome.replace(/ \(.*\)$/, '')} em ${min} min.`).catch(() => {});
    }
  }
  function desenhar() {
    const agora = Date.now();
    $('#ag-lista').innerHTML = proximos(agora).map(([nome, quando]) => {
      const falta = quando - agora;
      const dias = Math.floor(falta / 86400000), hs = Math.floor((falta % 86400000) / 3600000), mins = Math.floor((falta % 3600000) / 60000);
      const resto = dias > 0 ? `${dias} d ${hs} h` : hs > 0 ? `${hs} h ${mins} min` : `${mins} min`;
      const quandoTxt = new Date(quando).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
      return `<div class="ag-l"><span class="lv-muted">${nome}</span><span class="ag-quando"><b>${resto}</b><small class="lv-muted">${quandoTxt}</small></span></div>`;
    }).join('');
  }

  function iniciar() {
    // lembretes: mostra o que está salvo e grava a cada mudança
    $('#ag-antes').value = String(agendaPref.antes);
    for (const g of Object.keys(agendaPref.grupos)) $(`#ag-g-${g}`).checked = agendaPref.grupos[g];
    // com os lembretes desligados, a escolha dos eventos fica guardada mas inativa
    const travarGrupos = () => { for (const g of Object.keys(agendaPref.grupos)) $(`#ag-g-${g}`).disabled = agendaPref.antes === 0; };
    travarGrupos();
    $('#ag-lembretes').addEventListener('change', () => {
      agendaPref.antes = Number($('#ag-antes').value) || 0;
      for (const g of Object.keys(agendaPref.grupos)) agendaPref.grupos[g] = $(`#ag-g-${g}`).checked;
      travarGrupos();
      try { localStorage.setItem(CHAVE_AGENDA, JSON.stringify(agendaPref)); } catch (_) { /* sem espaço */ }
      verificarAgenda();
    });
    desenhar();
  }
  M.aoAbrir('agenda', desenhar);
  setInterval(() => { if (document.getElementById('views').dataset.view === 'mercado' && !document.querySelector('.mc-aba[data-aba="agenda"]').hidden) desenhar(); }, 30000);
  setInterval(verificarAgenda, 30000);   // os lembretes valem mesmo com a aba fechada
  iniciar();
})();
