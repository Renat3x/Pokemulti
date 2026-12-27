// Os times que as fitas das suas lutas mostraram, com as casas de verdade: servem ao Montar time, quando você põe aquele jogador de adversário.
// Só leitura: guarda o que o jogo já mandou à conta (webview-preload.js) e nunca manda nada a ele.
(() => {
  'use strict';
  const PL = window.PvpLuta, M = window.Mercado;
  if (!PL || !M) return;
  const CHAVE_VISTOS = 'pim-pvp-vistos-v1', MAX_VISTOS = 80;
  // as automações saíram em 27/12/2026 (Termos do jogo): as escolhas guardadas delas não servem mais
  try { ['pim-pvp-auto-v1', 'pim-recompra-v1', 'pim-automacao-v1', 'pim-casa-auto-v1'].forEach((k) => localStorage.removeItem(k)); } catch (_) { /* sem armazenamento */ }
  let vistos = null;   // nick -> { em, pks com casa }
  try { vistos = JSON.parse(localStorage.getItem(CHAVE_VISTOS) || 'null'); } catch (_) { /* começa vazio */ }
  if (!vistos || typeof vistos !== 'object' || Array.isArray(vistos)) vistos = {};
  const chaveNick = (n) => String(n || '').toLowerCase();
  function guardarVisto(chave, v) {
    vistos[chave] = v;
    const ks = Object.keys(vistos);
    if (ks.length > MAX_VISTOS) for (const k of ks.sort((a, b) => vistos[a].em - vistos[b].em).slice(0, ks.length - MAX_VISTOS)) delete vistos[k];
    try { localStorage.setItem(CHAVE_VISTOS, JSON.stringify(vistos)); } catch (_) { /* fica na memória */ }
  }
  const pecas = (ele, nivelReal) => ele.map((p) => ({ id: p.id, nome: p.nome, nivel: p.nivel, nivelReal, shiny: p.shiny, hp: p.hp, casa: p.casa }));
  // o seu desafio num ginásio mostra as casas do líder: valem para o Montar time, naquele ginásio
  M.ouvir('gin-desafio', (_i, d) => {
    if (d && d.nick && d.ginasio && Array.isArray(d.ele) && d.ele.length) guardarVisto(`gin:${d.ginasio}:${chaveNick(d.nick)}`, { em: Date.now(), pks: pecas(d.ele, true) });
  });
  M.ouvir('pvp-partida', (_i, d) => {
    if (d && d.nick && Array.isArray(d.ele) && d.ele.length) guardarVisto(chaveNick(d.nick), { em: Date.now(), pks: pecas(d.ele, d.nvReal === true) });
  });
  // o time que as suas lutas mostraram de um jogador; null se faltar a casa de algum
  function vistoDe(nick) {
    const v = vistos[chaveNick(nick)];
    if (!v || !Array.isArray(v.pks) || !v.pks.length || !v.pks.every((p) => p && Number.isInteger(p.casa) && p.casa >= 0 && p.casa < 30)) return null;
    return { em: Number(v.em) || 0, pks: v.pks.map((p) => ({ id: p.id, nome: p.nome, nivel: p.nivelReal ? PL.nivelDeArena(p.nivel) : p.nivel, nvPvp: true, shiny: !!p.shiny, hp: p.hp, casa: p.casa })) };
  }
  window.PvpVistos = { vistoDe };
})();
