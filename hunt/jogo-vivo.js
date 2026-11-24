// Módulos do jogo ao vivo (acréscimo do Pokemulti; src/ da extensão fica intacto).
//
// A extensão da loja traz os módulos do jogo embutidos (src/jogo-bundle.js), porque o Manifest V3 não deixa importar código
// de fora. Aqui não há essa regra: o app importa os mesmos módulos direto do pokeidle.io, como a /hunt fazia até a 1.0.2,
// e a conta acompanha o jogo no próximo F5 quando ele muda uma fórmula. A lista é a da própria extensão (MODULOS_DO_JOGO,
// em src/game.js). Se algum módulo não vier (mudou de nome, saiu do ar), usa o pacote embutido, que é o da versão da loja.
// Roda logo depois do src/boot.js; o trabalho fica para depois do script inteiro, quando o game.js já publicou a lista.
(function (root) {
  'use strict';
  const PIH = (root.__pokeidleHunt ??= {});
  const embutido = () => {
    PIH.origemDosModulos = 'embutido';
    if (typeof PIH.__jogoEmbutido === 'function') PIH.__jogoEmbutido();
  };
  queueMicrotask(async () => {
    try {
      const lista = PIH.MODULOS_DO_JOGO;
      if (!lista || typeof lista !== 'object') throw new Error('lista de módulos ausente');
      const url = (caminho) => `${location.origin}/${caminho}`;
      const nomes = Object.keys(lista);
      const [mods, delta] = await Promise.all([
        Promise.all(nomes.map((n) => import(url(lista[n])))),
        import(url('shared/estado-delta.mjs')),
      ]);
      if (typeof delta.criarMescladorDeEstado !== 'function') throw new Error('estado-delta sem criarMescladorDeEstado');
      PIH.origemDosModulos = 'jogo';
      PIH.definirModulosDoJogo(Object.fromEntries(nomes.map((n, i) => [n, mods[i]])), delta.criarMescladorDeEstado);
    } catch (err) {
      console.warn('[pokeidle-hunt] módulos do jogo ao vivo indisponíveis; usando os embutidos da extensão', err);
      embutido();
    }
  });
})(globalThis);
