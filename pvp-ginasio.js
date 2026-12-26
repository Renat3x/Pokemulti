// Ginásio no Montar time do PvP: as contas (lugar no pódio, os mais fortes do tipo, quem pode entrar) e a conversa com a página da conta
// (window.__pimGinasio, webview-preload.js). Não desenha: a faixa e o tabuleiro são do pvp.js. O desafio ao líder continua sendo feito no jogo.
(function (root) {
  'use strict';
  const TIME_MAX = 5, BONUS = { 1: 25, 2: 10, 3: 5 };
  const TIPOS = ['normal', 'fire', 'water', 'grass', 'electric', 'ice', 'fighting', 'poison', 'ground', 'flying', 'psychic', 'bug', 'rock', 'ghost', 'dragon', 'dark', 'steel', 'fairy'];

  // por que um pokémon da caixa não entra no time ('' = entra). As regras do jogo: do tipo, um por espécie, e cada um defende um ginásio só
  function motivo(p, tipo, time, emGinasio) {
    if (!p || !(p.uid > 0)) return 'fora';
    if (!(p.tipos || []).includes(tipo)) return 'tipo';
    const outro = emGinasio && emGinasio[p.uid];
    if (outro && outro !== tipo) return 'outro';
    if ((time || []).some((x) => x && x.uid !== p.uid && x.id === p.id)) return 'especie';
    return '';
  }
  // os de mais poder, um por espécie, como o Melhor time do jogo
  function maisFortes(lista, tipo, emGinasio) {
    const time = [];
    for (const p of [...lista].sort((a, b) => b.poder - a.poder)) { if (time.length >= TIME_MAX) break; if (!motivo(p, tipo, time, emGinasio)) time.push(p); }
    return time;
  }
  // o lugar que um time com este poder teria. O líder só cai num desafio; o 2º e o 3º são os mais fortes depois dele.
  // null: abaixo de todos os que o jogo mostra, num pódio com mais gente que isso
  function lugar(painel, poder, souLider) {
    if (souLider) return 1;
    const outros = painel.ranking.filter((l) => !l.eu);
    if (!outros.length) return 1;
    const lider = outros.find((l) => l.nick === painel.lider) || outros[0];
    const acima = outros.filter((l) => l !== lider && l.poder >= poder).length;
    return acima === outros.length - 1 && painel.total - (painel.meu ? 1 : 0) > outros.length ? null : acima + 2;
  }
  const bonus = (pos) => BONUS[pos] || 0;
  const espera = (ms) => { if (!(ms > 0)) return ''; const h = Math.ceil(ms / 36e5); return h >= 2 ? `${h} h` : `${Math.max(1, Math.ceil(ms / 6e4))} min`; };

  async function chamar(ref, cmd) {
    if (!ref || !ref.wv) return { ok: false, motivo: 'A conta não está aberta no Jogo.' };
    try {
      const t = await Promise.race([ref.wv.executeJavaScript(`window.__pimGinasio ? window.__pimGinasio.${cmd} : ""`), new Promise((ok) => setTimeout(() => ok('tempo'), 25000))]);
      if (t === 'tempo') return { ok: false, motivo: 'A conta demorou para responder.' };
      return t ? JSON.parse(t) : { ok: false, motivo: 'Esta conta ainda não tem o leitor do Ginásio: recarregue a página dela (F5).' };
    } catch (_) { return { ok: false, motivo: 'A conta não respondeu.' }; }
  }
  const info = (ref, forcar) => chamar(ref, `info(${!!forcar})`);
  const painel = (ref, tipo, forcar) => chamar(ref, `painel(${JSON.stringify(tipo)}, ${!!forcar})`);
  const aplicar = (ref, pedido) => chamar(ref, `aplicar(${JSON.stringify(pedido)})`);

  const API = { TIPOS, TIME_MAX, motivo, maisFortes, lugar, bonus, espera, info, painel, aplicar };
  if (typeof module === 'object' && module.exports) module.exports = API;
  root.PvpGinasio = API;
})(typeof window !== 'undefined' ? window : globalThis);
