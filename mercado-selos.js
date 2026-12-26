// Selo de preço no Mercado do jogo: responde à página da conta (webview-preload.js, selosDoMercado) com o veredito de cada anúncio que
// está à vista e com a faixa de preço do pokémon que você vai anunciar. As contas são as da aba Preços (mercado-precos.js).
// O app só escreve o selo e a sugestão na tela: nunca compra, anuncia nem muda preço sozinho.
(() => {
  'use strict';
  const M = window.Mercado, P = window.MercadoPrecos;
  if (!M || !P) return;
  const { MOEDA, fmt } = M;
  const CHAVE = 'pim-mercado-selos';
  let ligado = true;
  try { ligado = localStorage.getItem(CHAVE) !== '0'; } catch (_) { /* sem armazenamento: ligado */ }
  const mandar = (conta, funcao, dados) => {
    const r = M.refConta(conta);
    if (r) { try { r.wv.executeJavaScript(`window.__pimSelos && window.__pimSelos.${funcao}(${JSON.stringify(dados)})`).catch(() => {}); } catch (_) { /* conta carregando: a página pede de novo */ } }
  };
  const respiro = () => new Promise((r) => setTimeout(r, 0));

  M.ouvir('selos-pedir', async (conta, d) => {
    if (!ligado) { mandar(conta, 'ligar', false); return; }
    await P.pronto;
    const respostas = [];
    const responder = () => { if (respostas.length) mandar(conta, 'receber', respostas.splice(0)); };
    const ofertas = (Array.isArray(d.ofertas) ? d.ofertas : []).slice(0, 100);
    await P.preparar(ofertas);
    for (const o of ofertas) {
      if (!o || !Number.isFinite(o.id)) continue;
      const v = P.avaliarOferta(o);
      respostas.push({ id: o.id, preco: o.preco, moeda: o.moeda, tipo: v.tipo, rotulo: v.rotulo, pct: v.pct, dica: M.explicarVeredito(v, o.moeda) });
      if (respostas.length >= 10) responder();
      await respiro();   // solta a tela do app entre uma conta e outra
    }
    responder();
  });

  // Anunciar, editar ou abrir a ficha de um pokémon: responde na hora com as vendas guardadas e, se der para atualizar a espécie, de novo com as novas
  M.ouvir('selos-ficha', async (conta, d) => {
    const f = d.ficha;
    if (!ligado) { mandar(conta, 'ligar', false); return; }
    if (!f || !(f.especie > 0) || typeof f.nome !== 'string' || !MOEDA[d.moeda]) return;
    await P.preparar([f]);
    const responder = (buscando) => mandar(conta, 'preco', { chave: d.chave, buscando, ...P.sugerir(f, d.moeda) });
    if (!M.algumaJogando()) { responder(false); return; }
    responder(true);
    let deu = false;
    try { await P.sincronizar(f.nome, d.moeda, !!f.shiny); deu = true; } catch (_) { /* fica com as vendas guardadas */ }
    await P.preparar([f]);
    await P.poderNasVendas();
    responder(false);
    if (deu) P.buscarMercado(d.moeda);   // as outras espécies, em segundo plano e no mesmo ritmo lento: a próxima conta sai melhor
  });

  const chave = document.querySelector('#mc-selos');
  if (chave) {
    chave.checked = ligado;
    chave.addEventListener('change', () => {
      ligado = chave.checked;
      try { localStorage.setItem(CHAVE, ligado ? '1' : '0'); } catch (_) { /* vale só até fechar */ }
      for (let i = 0; i < 4; i++) mandar(i, 'ligar', ligado);
    });
  }
})();
