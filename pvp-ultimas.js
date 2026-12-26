// PvP > Melhorar meu time > Últimas lutas: o que as lutas recentes do tracker mostram (quem mais derruba o seu time, quem cai primeiro) e os
// adversários que servem de teste para a posição e as trocas. Só contas; a janela é a de pvp-melhorar.js. O tracker não guarda as casas.
(function (root) {
  'use strict';
  // lutas: [{ venci, eu: [{ id, nome, shiny, hp }], ele: [...], golpes: [[ms, lado, quem, alvo, nome, tipo, dano, vida que sobrou, efetividade]] }]
  function diagnostico(lutas) {
    const meus = new Map(), deles = new Map();
    const de = (m, p) => { let x = m.get(p.id); if (!x) { x = { id: p.id, nome: p.nome, shiny: p.shiny, lutas: 0, derrotas: 0, primeiro: 0, caiu: 0, dano: 0 }; m.set(p.id, x); } return x; };
    let danoMeu = 0, danoDele = 0;
    for (const l of lutas) {
      const perdeu = l.venci ? 0 : 1, caiu = new Set();
      for (const id of new Set(l.eu.map((p) => p.id))) { const x = de(meus, l.eu.find((p) => p.id === id)); x.lutas++; x.derrotas += perdeu; }
      for (const id of new Set(l.ele.map((p) => p.id))) { const x = de(deles, l.ele.find((p) => p.id === id)); x.lutas++; x.derrotas += perdeu; }
      for (const [, lado, i, al, , , dano, hp] of l.golpes) {
        const a = (lado ? l.ele : l.eu)[i], v = (lado ? l.eu : l.ele)[al];
        if (!a || !v) continue;
        if (!lado) { de(meus, a).dano += dano; danoMeu += dano; continue; }
        // o dano que ele causou só conta nas derrotas: é o que precisa mudar
        if (perdeu) { de(deles, a).dano += dano; danoDele += dano; }
        if (hp <= 0 && !caiu.has(al)) { const m = de(meus, v); m.caiu++; if (perdeu && !caiu.size) m.primeiro++; caiu.add(al); }
      }
    }
    const lista = (m, total) => [...m.values()].map((x) => ({ ...x, parte: total ? x.dano / total : 0 }));
    const derrotas = lutas.filter((l) => !l.venci).length;
    return {
      total: lutas.length, vitorias: lutas.length - derrotas, derrotas,
      meus: lista(meus, danoMeu).sort((a, b) => b.lutas - a.lutas || b.dano - a.dano),
      ameacas: lista(deles, danoDele).filter((x) => x.derrotas && x.dano).sort((a, b) => b.dano - a.dano),
      primeiro: lista(meus, danoMeu).filter((x) => x.primeiro).sort((a, b) => b.primeiro - a.primeiro)[0] || null,
    };
  }
  // o time que mais aparece nas lutas (o mais recente ganha o empate) e em quantas
  function timeUsado(lutas) {
    const c = new Map();
    for (const l of lutas) { const k = l.eu.map((p) => p.id).sort((a, b) => a - b).join(); const x = c.get(k) || { pks: l.eu, n: 0 }; x.n++; c.set(k, x); }
    return [...c.values()].sort((a, b) => b.n - a.n)[0] || null;
  }
  // os adversários de tipo fraco contra o golpe: quem a espécie acerta com ×2 (vantagem) entre as ameaças
  const acerta = (golpes, tipos, ameacas, tiposDe, efet) => {
    const fortes = [...new Set((golpes || []).filter((g) => g.power > 0 && tipos.includes(g.tipo)).map((g) => g.tipo))];
    return ameacas.filter((a) => { const t = tiposDe(a.id); return t && fortes.some((f) => efet(f, t) >= 2); });
  };
  // XP total de um nível (a curva do jogo) e até que nível um pokémon vai com mais tanto de XP
  const xpDe = (L) => (50 / 3) * (L ** 3 - 6 * L ** 2 + 17 * L - 12);
  function nivelComXp(nivel, xp) {
    const alvo = xpDe(nivel) + xp;
    let a = nivel, b = nivel + 1;
    while (xpDe(b) <= alvo) { a = b; b *= 2; }
    while (b - a > 1) { const m = Math.floor((a + b) / 2); if (xpDe(m) <= alvo) a = m; else b = m; }
    return a;
  }
  // cada um do time com o MESMO XP a mais: o que leva o pokémon do meio do time a subir "passo" níveis. No jogo os stats de combate são
  // proporcionais ao nível de arena; o nível de verdade diz os golpes já aprendidos
  function subindo(time, nivelDeArena, passo = 500) {
    if (!time.length) return { xp: 0, deReferencia: 0, opcoes: [] };
    const ns = time.map((u) => u.nivelReal).sort((x, y) => x - y), meio = ns[Math.floor(ns.length / 2)], xp = xpDe(meio + passo) - xpDe(meio);
    return { xp, deReferencia: meio, opcoes: time.map((u, i) => {
      const para = nivelComXp(u.nivelReal, xp), nivel = nivelDeArena(para), k = nivel / u.nivel;
      return { i, de: u.nivelReal, para, unidade: { ...u, nivel, nivelReal: para, stats: Object.fromEntries(Object.entries(u.stats).map(([n, v]) => [n, Math.round(v * k)])) } };
    }) };
  }
  const API = { diagnostico, timeUsado, acerta, xpDe, nivelComXp, subindo };
  if (typeof module === 'object' && module.exports) module.exports = API;
  root.PvpUltimas = API;
})(typeof window !== 'undefined' ? window : globalThis);
