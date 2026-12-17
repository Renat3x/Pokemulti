// Ajustes > Contas e jogo: a versão do jogo que cada conta carregou, se a sessão do app foi tomada por outro aparelho e o Modo Economia por conta.
// Só lê o que a própria página do jogo já tem (o endereço do app.js e o fechamento 4001 do socket) e usa o botão que o jogo já oferece.
(() => {
  'use strict';
  const M = window.Mercado;
  const alvo = document.getElementById('aj-contas');
  if (!alvo || !M) return;
  const CHAVE_VERSAO = 'pim-jogo-versao';
  const NOMES_ESTADO = { redecheia: 'a rede já tem 4 contas conectadas (limite do jogo); o jogo tenta de novo a cada 30 s', banida: 'o jogo diz que a conta está banida', excluida: 'o jogo diz que a conta foi excluída', nick: 'o jogo pede o nick de treinador', ativa: 'sessão ativa', tomada: 'conta aberta em outro lugar: o jogo pausou esta sessão', recusada: 'o servidor recusou a conexão desta rede ou provedor (o motivo está no aviso do jogo)', caiu: 'conexão caiu, reconectando', fila: 'esperando o servidor do jogo deixar entrar', login: 'na tela de entrada: entre nela ou feche a conta', '': 'aguardando o jogo' };
  // o botão "Jogar aqui" do aviso do próprio jogo: reconecta sem recarregar a página (nada a perder no boss, na Arena Mística ou no Safari)
  const JOGAR_AQUI = "(() => { const b = document.querySelector('#sessao-tomada-jogar'); if (b && b.offsetParent !== null) { b.click(); return true; } return false; })()";
  const sessao = ['', '', '', ''];
  const versao = ['', '', '', ''];
  const avisou = [false, false, false, false];
  const quedaTimer = [];
  const ultimaRecarga = [];
  let mudou = null;   // { de, para }: o jogo trocou de versão desde a última vez
  try { mudou = JSON.parse(sessionStorage.getItem('pim-versao-mudou')) || null; } catch (_) { mudou = null; }

  const nome = (i) => (typeof state !== 'undefined' && state.cells[i] ? state.cells[i].name : `Conta ${i + 1}`);
  const aberta = (i) => typeof cells !== 'undefined' && cells[i] && cells[i].wv && i < state.layout;

  // sessão tomada: marca a barra da conta, avisa uma vez (Windows) e deixa o botão "Jogar aqui"
  M.ouvir('sessao', (conta, d) => {
    sessao[conta] = d.estado || '';
    if (window.marcarEstadoConta) window.marcarEstadoConta(conta, sessao[conta]);
    // conexão caída que não volta em 45 s (ex.: o jogo foi atualizado e a página aberta ficou na versão velha, que o servidor
    // recusa): recarrega a conta para baixar a versão nova. No máximo uma vez a cada 5 min por conta, para nunca virar laço.
    clearTimeout(quedaTimer[conta]);
    if (sessao[conta] === 'caiu') {
      quedaTimer[conta] = setTimeout(() => {
        // só com a janela à vista: no boss o jogo pede confirmação, e essa pergunta trava o app até alguém responder
        if (sessao[conta] !== 'caiu' || !aberta(conta) || document.visibilityState !== 'visible' || Date.now() - (ultimaRecarga[conta] || 0) < 5 * 60 * 1000) return;
        ultimaRecarga[conta] = Date.now();
        if (cells[conta].recarregar) cells[conta].recarregar(); else cells[conta].wv.reload();
      }, 45000);
    }
    if (cells[conta]) {
      cells[conta].el.dataset.sessao = sessao[conta];
      const campo = cells[conta].el.querySelector('.name');
      if (campo) campo.title = sessao[conta] === 'tomada' ? 'Esta conta foi aberta em outro lugar: o jogo pausou a sessão aqui. Use "Jogar aqui" no aviso do jogo, no quadro da conta. Clique para renomear'
        : sessao[conta] === 'recusada' ? 'O servidor do jogo recusou a conexão desta rede ou provedor: o motivo está no aviso do jogo, no quadro da conta. Clique para renomear' : 'Clique para renomear';
    }
    if (['tomada', 'recusada', 'redecheia', 'banida'].includes(sessao[conta]) && !avisou[conta]) {
      avisou[conta] = true;
      if (window.api && window.api.buffAviso && sessao[conta] === 'redecheia') {
        window.api.buffAviso('Rede no limite de contas', `${nome(conta)} não entrou: esta rede já tem 4 contas conectadas, o limite do jogo. Ele tenta de novo sozinho a cada 30 s; desconecte uma conta aberta em outro aparelho desta rede.`).catch(() => {});
      } else if (window.api && window.api.buffAviso && sessao[conta] === 'banida') {
        window.api.buffAviso('Conta banida', `${nome(conta)}: o jogo diz que esta conta está banida. O motivo está no aviso do jogo, no quadro da conta.`).catch(() => {});
      } else if (window.api && window.api.buffAviso) {
        if (sessao[conta] === 'tomada') window.api.buffAviso('Conta aberta em outro lugar', `${nome(conta)}: o jogo pausou esta sessão porque a conta foi aberta em outro aparelho ou aba. Para voltar a jogar aqui, use "Jogar aqui" no aviso do jogo, no quadro da conta.`).catch(() => {});
        else window.api.buffAviso('Conexão recusada pelo jogo', `${nome(conta)}: o servidor recusou a conexão desta rede ou provedor e a conta parou de jogar. O motivo está no aviso do jogo, no quadro da conta.`).catch(() => {});
      }
    }
    if (sessao[conta] === 'ativa') avisou[conta] = false;
    desenhar();
  });

  // Modo Economia ligado ou desligado dentro do jogo: o botão da barra e o interruptor daqui acompanham
  M.ouvir('economia', (conta, d) => { if (window.sincronizarEconomia) window.sincronizarEconomia(conta, d.liga === true); });
  M.ouvir('ultra', (conta, d) => { if (window.sincronizarUltra) window.sincronizarUltra(conta, d.liga === true); });

  // Vote & Ganhe no IdleHub.io: o que o jogo respondeu da última vez (pela sessão da conta). O botão da barra mostra se o voto está liberado
  // ou quanto falta para o próximo (atualiza a cada 30 s); sem login no jogo ou com o Vote & Ganhe desligado no servidor, some.
  const voto = [null, null, null, null];
  const n = (x) => Number(x) || 0;
  const votoAtivo = (i) => !!(voto[i] && voto[i].ativo && voto[i].url);
  const votoLivre = (i) => votoAtivo(i) && Date.now() >= voto[i].livreEm;
  const pintarVotos = () => { for (let i = 0; i < 4; i++) if (window.mostrarVoto) window.mostrarVoto(i, votoAtivo(i) ? voto[i] : null); };
  M.ouvir('voto', (conta, d) => {
    voto[conta] = d.ativo === true
      ? { ativo: true, livreEm: n(d.livreEm), url: typeof d.url === 'string' ? d.url : '', faltam: n(d.faltam), votos: n(d.votos), porDiamante: n(d.porDiamante) }
      : null;
    pintarVotos(); desenhar();
  });
  M.ouvir('sessao', (conta, d) => { if (d.estado !== 'ativa' && d.estado !== 'caiu') { voto[conta] = null; pintarVotos(); } });
  setInterval(pintarVotos, 30000);
  // fechou a janela de voto: pede ao jogo daquela conta o estado do voto (o IdleHub avisa o servidor do jogo em alguns segundos, por isso
  // confere de novo depois de 20 s e de 1 min enquanto o voto ainda aparece liberado)
  const ATUALIZAR_VOTO = 'window.__pimVotoAtualizar ? window.__pimVotoAtualizar() : false';
  if (window.api && window.api.onVotoFechou) window.api.onVotoFechou((i) => {
    if (!aberta(i)) return;
    const pedir = () => { if (aberta(i) && (!voto[i] || votoLivre(i))) cells[i].wv.executeJavaScript(ATUALIZAR_VOTO).catch(() => {}); };
    pedir(); setTimeout(pedir, 20000); setTimeout(pedir, 60000);
  });
  const textoVoto = (i) => {
    if (!votoAtivo(i)) return '';
    if (votoLivre(i)) return ' · voto no IdleHub liberado';
    const min = Math.ceil((voto[i].livreEm - Date.now()) / 60000);
    return ` · próximo voto em ${min >= 60 ? `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min` : `${min} min`}`;
  };

  // versão do jogo: o endereço do app.js que a página carregou traz ?v=1.x.y
  const LER_VERSAO = "(() => { const s = [...document.scripts].map((x) => x.src).find((u) => /\\/app\\.js/.test(u)); const m = s && s.match(/[?&]v=([^&]+)/); return m ? m[1] : ''; })()";
  async function lerVersoes() {
    for (let i = 0; i < 4; i++) {
      if (!aberta(i)) continue;
      try {
        const v = await cells[i].wv.executeJavaScript(LER_VERSAO);
        if (typeof v === 'string' && /^[\w.-]{1,20}$/.test(v)) versao[i] = v;
      } catch (_) { /* a conta ainda está carregando */ }
    }
    const atual = versao.find(Boolean);
    if (atual) {
      let guardada = '';
      try { guardada = localStorage.getItem(CHAVE_VERSAO) || ''; } catch (_) { /* sem armazenamento */ }
      if (guardada && guardada !== atual) {
        mudou = { de: guardada, para: atual };
        try { sessionStorage.setItem('pim-versao-mudou', JSON.stringify(mudou)); } catch (_) { /* sem armazenamento */ }
      }
      try { localStorage.setItem(CHAVE_VERSAO, atual); } catch (_) { /* sem armazenamento */ }
    }
    desenhar();
  }

  function linha(titulo, detalhe, extra) {
    const l = document.createElement('div');
    l.className = 'aj-linha';
    const s = document.createElement('span');
    const b = document.createElement('b');
    b.textContent = titulo;
    const sm = document.createElement('small');
    sm.textContent = detalhe;
    s.append(b, sm);
    l.append(s);
    if (extra) l.append(extra);
    return l;
  }
  function desenhar() {
    alvo.replaceChildren();
    const atual = versao.find(Boolean);
    alvo.append(linha(`Versão do jogo: ${atual ? 'v' + atual : 'ainda não lida'}`,
      mudou ? `O jogo mudou de v${mudou.de} para v${mudou.para}. As Novidades do jogo (o "!" ao lado das bandeiras) dizem o que mudou. Se o Mercado, o Farm ou os bônus de live pararem de funcionar, o app pode precisar de um ajuste.` : 'Lida da própria página do jogo, sem rede. O app avisa aqui quando o jogo mudar de versão.'));
    const abertas = [0, 1, 2, 3].filter(aberta);
    if (abertas.length && window.zoomTodas) {
      const caixa = document.createElement('span');
      caixa.className = 'aj-zoom';
      const valor = document.createElement('b');
      const pintar = () => { valor.textContent = `${Math.round(window.zoomDe(0) * 100)}%`; };
      const botao = (txt, d, rotulo) => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'btn'; b.textContent = txt; b.title = rotulo; b.setAttribute('aria-label', rotulo);
        b.addEventListener('click', () => { window.zoomTodas(d); pintar(); });
        return b;
      };
      pintar();
      caixa.append(botao('−', -0.1, 'Diminuir o zoom de todas as contas'), valor, botao('+', 0.1, 'Aumentar o zoom de todas as contas'));
      alvo.append(linha('Zoom do jogo em todas as contas', 'Menor para as contas caberem lado a lado. A conta ampliada fica sempre em pelo menos 100%; ao voltar, volta este zoom. Cada conta também tem o seu no menu ⋯.', caixa));
    }
    if (abertas.length > 1) {
      const todas = abertas.every((i) => window.ultraDe && window.ultraDe(i));
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'btn'; b.textContent = todas ? 'Desligar em todas' : 'Ligar em todas';
      b.addEventListener('click', () => abertas.forEach((i) => window.definirUltra(i, !todas)));
      alvo.append(linha('Modo ULTRA Economia em todas as contas', 'O jogo inteiro sai da tela e fica só uma caixa de números; a caça continua. Para voltar, use o interruptor ou o "Voltar ao jogo" da caixa.', b));
    }
    for (let i = 0; i < 4; i++) {
      if (!aberta(i)) continue;
      const sw = document.createElement('input');
      sw.type = 'checkbox'; sw.className = 'sw'; sw.checked = window.economiaDe ? window.economiaDe(i) : false;
      sw.title = 'Modo Economia: a cena do jogo sai do ar e a caça continua no servidor (gasta bem menos CPU e memória)';
      sw.addEventListener('change', () => window.alternarEconomia(i));
      // o interruptor com o nome ao lado (a explicação do modo fica acima da lista)
      const rot = document.createElement('label');
      rot.className = 'aj-sw';
      rot.append('Economia', sw);
      const swU = document.createElement('input');
      swU.type = 'checkbox'; swU.className = 'sw'; swU.checked = window.ultraDe ? window.ultraDe(i) : false;
      swU.title = 'Modo ULTRA Economia: o jogo inteiro sai da tela e fica só uma caixa com XP, Coins, drops e shinies da sessão; a caça continua';
      swU.addEventListener('change', () => window.definirUltra(i, swU.checked));
      const rotU = document.createElement('label');
      rotU.className = 'aj-sw';
      rotU.append('ULTRA', swU);
      const rodando = window.tempoRodandoDe ? window.tempoRodandoDe(i) : '';
      const l = linha(nome(i), `${versao[i] ? 'Jogo v' + versao[i] + ' · ' : ''}${NOMES_ESTADO[sessao[i]] || sessao[i]}${rodando ? ` · rodando há ${rodando}` : ''}${textoVoto(i)}`);
      l.append(rot, rotU);
      alvo.append(l);
      if (sessao[i] === 'tomada') {
        const jogar = document.createElement('button');
        jogar.type = 'button'; jogar.className = 'btn pr'; jogar.textContent = 'Jogar aqui';
        jogar.title = 'Usa o "Jogar aqui" do próprio jogo nesta conta: ela volta a jogar aqui e a sessão do outro lugar é que fica pausada';
        jogar.addEventListener('click', async () => {
          let clicou = false;
          try { clicou = await cells[i].wv.executeJavaScript(JOGAR_AQUI); } catch (_) { /* página trocando */ }
          if (!clicou) cells[i].wv.reload();   // sem o aviso à vista (página antiga do jogo): recarregar também toma a sessão de volta
        });
        alvo.append(linha(`${nome(i)} foi aberta em outro lugar`, 'Enquanto isso esta sessão fica parada; nada se perde, a hunt segue onde a conta estiver jogando. Só volte se for você mesmo que quer jogar por aqui.', jogar));
      }
    }
  }
  window.addEventListener('economia-mudou', desenhar);
  const original = window.ajustesAbriu;
  window.ajustesAbriu = () => { if (original) original(); lerVersoes(); };
  setTimeout(lerVersoes, 15000);        // depois de as contas carregarem
  setInterval(lerVersoes, 10 * 60000);  // e a cada 10 min, para pegar uma versão nova do jogo
  desenhar();
})();
