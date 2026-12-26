// As lutas simuladas do PvP rodam aqui, fora da tela, para a janela não travar. Recebe um pedaço das lutas e devolve o resumo dele; quem
// divide e junta é o pvp-simular.js. Só conta: sem rede e sem acesso ao jogo.
'use strict';
importScripts('pvp-luta.js');
const PL = self.PvpLuta;
self.onmessage = (e) => {
  const { id, tabela, entrada, opcoes } = e.data;
  try {
    PL.usarTabela(PL.tabelaDe(tabela));
    self.postMessage({ id, parte: PL.estimar(entrada, opcoes) });
  } catch (erro) { self.postMessage({ id, erro: String((erro && erro.message) || erro) }); }
};
