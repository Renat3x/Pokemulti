// "oráculo": ajusta ATK/SP.ATK e DEF/SP.DEF de cada pokémon pelos golpes reais da luta (equivale a saber os stats de verdade)
// ref: os reforços das passivas do começo (PL.reforcosDe), que o motor soma de novo na luta e por isso saem da conta aqui
module.exports = function oraculo(d, ent, lados, ref) {
  const med = (a) => { a = a.slice().sort((x, y) => x - y); return a[Math.floor(a.length / 2)]; };
  const hits = [];
  for (const g of d.golpes) {
    const [, lado, a, al, gi, dano, , ef] = g;
    const nm = d.tabelaGolpes[gi].nome;
    const A = ent[lado][a], D = ent[1 - lado][al];
    let mv;
    if (nm === 'Investida') mv = { power: 30, cat: 0, tipo: d.tabelaGolpes[gi].tipo.toLowerCase() };
    else if (/^(Z-|TM )/.test(nm)) mv = { power: /^TM/.test(nm) ? 900 : 1800, cat: A.z && A.z.fisico ? 0 : 1, tipo: d.tabelaGolpes[gi].tipo.toLowerCase() };
    else { mv = A.golpes.find((x) => x.nome === nm); if (!mv) continue; }
    if (dano <= 0 || ef <= 0) continue;
    const atk = mv.cat ? A.stats.spAtk : A.stats.atk, def = mv.cat ? D.stats.spDef : D.stats.def;
    const pred = ((2 * A.nivel / 5 + 2) * mv.power * atk / def / 50) * (A.tipos.includes(mv.tipo) ? 1.5 : 1) * (ef / 100) * 0.925
      * (ref ? Math.max(0.5, 1 + ref[lado][a].dano - (ref[lado][a].intimidado ? 0.1 : 0)) / (1 + ref[1 - lado][al].def) : 1);
    hits.push({ la: lado, a, al, cat: mv.cat, lr: Math.log(dano / pred) });
  }
  const o = {}, f = {};
  const k = (l, i, c) => `${l}|${i}|${c}`;
  for (let it = 0; it < 8; it++) {
    const ao = {}, af = {};
    for (const h of hits) (ao[k(h.la, h.a, h.cat)] ??= []).push(h.lr + (f[k(1 - h.la, h.al, h.cat)] || 0));
    for (const x in ao) o[x] = med(ao[x]);
    for (const h of hits) (af[k(1 - h.la, h.al, h.cat)] ??= []).push((o[k(h.la, h.a, h.cat)] || 0) - h.lr);
    for (const x in af) f[x] = med(af[x]);
  }
  return ent.map((t, l) => t.map((u, i) => {
    if (!lados.includes(l)) return u;
    const st = { ...u.stats };
    const g = (m, c) => Math.exp(m[k(l, i, c)] || 0);
    st.atk *= g(o, 0); st.spAtk *= g(o, 1); st.def *= g(f, 0); st.spDef *= g(f, 1);
    return { ...u, stats: st };
  }));
};
