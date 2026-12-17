// Layout novo das abas internas: controles numa coluna (.lx-a) e o resultado na outra (.lx-b).
// Só move os blocos que já existem para dentro de duas colunas; nenhum id muda, então os scripts das abas seguem iguais.
(() => {
  'use strict';
  // seletor do conteúdo da aba · quantos blocos do começo vão para a coluna de controles · se ela fica à direita
  const ABAS = [
    ['.mc-aba[data-aba="precos"] > [data-sub="preco"]', 2, false],
    ['.mc-aba[data-aba="altar"]', 3, false],
    ['.mc-aba[data-aba="agenda"]', 2, true],
    ['.mc-aba[data-aba="hunts"] > [data-sub="criaturas"]', 2, false],
    ['.mc-aba[data-aba="hunts"] > [data-sub="chefes"]', 2, false],
  ];
  for (const [sel, n, direita] of ABAS) {
    const alvo = document.querySelector(sel);
    if (!alvo || alvo.querySelector(':scope > .lx')) continue;
    const filhos = [...alvo.children];
    const lx = document.createElement('div');
    lx.className = `lx${direita ? ' lx-dir' : ''}`;
    const a = document.createElement('div'); a.className = 'lx-a';
    const b = document.createElement('div'); b.className = 'lx-b';
    a.append(...filhos.slice(0, n));
    b.append(...filhos.slice(n));
    if (direita) lx.append(b, a); else lx.append(a, b);
    alvo.appendChild(lx);
  }
})();
