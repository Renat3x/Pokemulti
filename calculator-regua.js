/* Régua de PvP da calculadora (faixas definidas pelo usuário em 22/12/2026) e o papel do pokémon pelos golpes da Pokedex do jogo.
   O número é UM stat de nascimento, o do painel "Peso de cada stat na nota" do jogo, na última evolução: não depende do nível.
   Só contas, sem tela: usado por calculator.js e calculator-uso.js, testado em ferramentas/testes/regua-pvp.test.mjs. */
(function () {
  'use strict';
  const GOLPES = window.GOLPES_LADO || {};
  // n = nível para o veredito: 2 bom para PvP, 1 reserva, 0 fraco. Cores da nota do jogo (as mesmas de BANDS, em calculator.js): as faixas de
  // mesmo nome usam a mesma cor, Aceitável usa a de Razoável e Excelente a de Forte, o degrau acima de Bom.
  // O PvE (calculator-uso.js) usa as mesmas: Ótimo como Excelente e Serve como Razoável.
  const COR = { excelente: '#42ff9a', bom: '#8ee4a8', razoavel: '#3a9a5c', fraco: '#c94444' };
  const FAIXAS = {
    comum: [[550, 'Excelente', 2, COR.excelente], [500, 'Bom', 2, COR.bom], [450, 'Aceitável', 1, COR.razoavel], [0, 'Fraco', 0, COR.fraco]],
    shiny: [[850, 'Excelente', 2, COR.excelente], [800, 'Bom', 2, COR.bom], [750, 'Razoável', 1, COR.razoavel], [0, 'Fraco', 0, COR.fraco]],
  };
  const faixas = (shiny) => (shiny ? FAIXAS.shiny : FAIXAS.comum);
  const faixa = (valor, shiny) => {
    const [min, faixa, n, cor] = faixas(shiny).find(([m]) => valor >= m);
    return { min, faixa, n, cor };
  };

  // lado do ataque: o que causa mais dano somando os golpes da espécie (dano por segundo × stat-base daquele lado). Sem os golpes, o maior ataque-base.
  function ladoDe(base, id) {
    const g = GOLPES[id];
    const fis = g ? g[2] * base.atk : base.atk, esp = g ? g[3] * base.spatk : base.spatk;
    return { lado: fis >= esp ? 'fisico' : 'elemental', golpes: g ? { fisicos: g[0], especiais: g[1] } : null,
      ambiguo: Math.min(fis, esp) / Math.max(fis, esp, 1) > 0.9 };
  }
  // papel: defesa quando o maior stat-base (sem o SPD) é HP, DEF ou Sp.DEF; no empate com o ataque vale o ataque
  const ehDefesa = (base) => Math.max(base.hp, base.def, base.spdef) > Math.max(base.atk, base.spatk);
  // o stat que conta: o do ataque ou, na defesa, o maior dos três
  const statDoPapel = (papel, stats) => (papel === 'elemental' ? 'spatk' : papel === 'fisico' ? 'atk'
    : ['hp', 'def', 'spdef'].reduce((a, k) => (stats[k] > stats[a] ? k : a)));

  window.PvpRegua = { COR, faixas, faixa, ladoDe, ehDefesa, statDoPapel };
})();
