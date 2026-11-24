'use strict';
// Endereço do sprite de um pokémon em assets/sprites (PokeAPI, CC0; imagens © The Pokémon Company), a partir do número do jogo:
// Pokédex nacional (1–1025), formas da PokeAPI (10001+), e os números próprios do jogo para formas regionais, Megas, formas especiais,
// Outland (data/sprite-formas.js) e Orre (13xxx = número % 1000). Os sprites estão aparados: só o pokémon, sem a borda transparente.
window.pimSprite = (id, shiny) => {
  const n = Number(id);
  const formas = window.PIM_SPRITE_FORMAS || {};
  const s = formas[n] || (n >= 13000 && n < 14000 ? n % 1000 : n);
  return `assets/sprites/${shiny ? 'shiny/' : ''}${s}.png`;
};
