// PvP > Meta da semana: as contas da Tier list, do Em alta e das Promessas, sobre os números do tracker do jogo (window.api.pvpMeta). Só contas:
// a tela está em pvp.js. Cada linha: { id, nome, tipos, partidas, wr, dano, rec, sob, abates }.
(function (root) {
  'use strict';
  // o que pesa na nota. A vitória pesa mais porque é o que se repete: de uma semana para a outra a ordem das vitórias quase não muda (correlação de
  // 0,93 a 0,98 em 3 semanas, nas faixas Todas, Ouro e Mestre+), e o uso sozinho não diz nada sobre ela (−0,07 a 0,12). O uso entra porque é quem você enfrenta
  const PESOS = { vitoria: 0.5, uso: 0.2, combate: 0.15, abates: 0.15 };
  const TIERS = [['S+', 0.03], ['S', 0.1], ['A', 0.25], ['B', 0.5], ['C', 0.75], ['D', 1]];
  const FREIO = 2000;   // partidas "de 50%" somadas a cada espécie: com pouca amostra, a vitória fica perto do normal em vez de disparar
  const comConta = (linhas, amostra) => {
    const times = amostra / 5;   // a amostra conta entradas em campo, 5 por time
    return linhas.map((m) => ({ ...m, uso: times > 0 ? Math.min(1, m.partidas / times) : 0, forca: (m.wr * m.partidas + 0.5 * FREIO) / (m.partidas + FREIO) }));
  };
  // a posição de cada um no grupo, de 0 (o menor) a 1 (o maior); empatados ficam iguais
  function posicoes(lista, valor) {
    const v = lista.map(valor), ord = [...v].sort((a, b) => a - b), n = Math.max(1, ord.length - 1), pos = new Map();
    ord.forEach((x, i) => { const p = pos.get(x) || [i, i]; p[1] = i; pos.set(x, p); });
    return v.map((x) => { const [a, b] = pos.get(x); return (a + b) / 2 / n; });
  }
  const mediana = (l) => { const v = l.map((m) => m.forca).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : 0.5; };
  const porNota = (a, b) => b.nota - a.nota || b.partidas - a.partidas;
  function tierList(linhas, amostra) {
    const l = comConta(linhas, amostra);
    const vit = posicoes(l, (m) => m.forca), uso = posicoes(l, (m) => m.uso), com = posicoes(l, (m) => m.dano + m.rec), ab = posicoes(l, (m) => m.abates);
    const r = l.map((m, i) => ({ ...m, nota: 100 * (PESOS.vitoria * vit[i] + PESOS.uso * uso[i] + PESOS.combate * com[i] + PESOS.abates * ab[i]) })).sort(porNota);
    return r.map((m, i) => ({ ...m, lugar: i + 1, tier: TIERS.find(([, ate]) => (i + 0.5) / r.length <= ate)[0] }));
  }
  // quem cresceu em uso da semana anterior para esta, vencendo pelo menos como a espécie do meio da faixa (nas faixas baixas
  // quase todas as mais usadas passam de 50%). Quem não estava entre as lidas: 'novo', com o crescimento mínimo possível
  function emAlta(linhas, amostra, antes, amostraAntes) {
    if (!antes.length) return [];
    const a = new Map(comConta(antes, amostraAntes).map((m) => [m.id, m])), piso = Math.min(...[...a.values()].map((m) => m.uso));
    const l = comConta(linhas, amostra), meio = mediana(l);
    return l.filter((m) => m.uso >= 0.002 && m.forca >= meio).map((m) => {
      const x = a.get(m.id);
      return { ...m, novo: !x, usoAntes: x ? x.uso : piso, sobe: piso > 0 ? m.uso / (x ? x.uso : piso) - 1 : 0 };
    }).filter((m) => m.sobe >= 0.05).sort((x, y) => y.sobe - x.sobe).slice(0, 40);
  }
  // pouca gente usa (até 1% dos times), ainda não está em S+ nem S, e vence mais que a espécie do meio: a vitória vale 70% e o que faz na luta, 30%
  function promessas(linhas, amostra, jaNoTopo) {
    const l = comConta(linhas, amostra).filter((m) => m.partidas >= 1000), meio = mediana(l);
    const vit = posicoes(l, (m) => m.forca), com = posicoes(l, (m) => m.dano + m.rec), ab = posicoes(l, (m) => m.abates);
    return l.map((m, i) => ({ ...m, nota: 100 * (0.7 * vit[i] + 0.15 * com[i] + 0.15 * ab[i]) }))
      .filter((m) => m.uso <= 0.01 && m.forca > meio && !jaNoTopo.has(m.id)).sort(porNota).slice(0, 40);
  }
  // a semana anterior à que está na tela; a lista do tracker vem da mais nova para a mais velha
  const anterior = (temporadas, atual) => (temporadas || []).map((t) => t.temporada).filter((t) => t < atual).sort().pop() || '';
  // adversários prontos: times de 5 tirados do meta. conhece(id): a espécie existe no catálogo do app; temPassiva(nome): tem passiva no PvP.
  // Duas formas da mesma espécie (Mega X e Mega Y, comum e Mega) não entram no mesmo time
  const familia = (nome) => String(nome || '').replace(/^mega\s+/i, '').replace(/\s+[xyz]$/i, '').toLowerCase();
  function prontos(linhas, amostra, { conhece = () => true, temPassiva = () => false } = {}) {
    const porUso = [...linhas].sort((a, b) => b.partidas - a.partidas).filter((m) => conhece(m.id)), porTier = tierList(linhas, amostra).filter((m) => conhece(m.id));
    const cinco = (l) => { const vistas = new Set(); return l.filter((m) => { const f = familia(m.nome); return !vistas.has(f) && vistas.add(f); }).slice(0, 5); };
    return [
      { id: 'usados', nome: '5 mais usados', pks: cinco(porUso) },
      { id: 'topo', nome: 'Topo sem Megas', pks: cinco(porTier.filter((m) => !/^mega\s/i.test(m.nome))) },
      { id: 'megas', nome: '5 Megas do topo', pks: cinco(porTier.filter((m) => /^mega\s/i.test(m.nome))) },
      { id: 'passivas', nome: '5 com passiva', pks: cinco(porTier.filter((m) => temPassiva(m.nome))) },
    ].filter((t) => t.pks.length === 5).map((t) => ({ ...t, pks: t.pks.map((m) => ({ id: m.id, nome: m.nome })) }));
  }
  const API = { PESOS, TIERS: TIERS.map((t) => t[0]), comConta, tierList, emAlta, promessas, anterior, prontos };
  if (typeof module === 'object' && module.exports) module.exports = API;
  root.PvpMeta = API;
})(typeof window !== 'undefined' ? window : globalThis);
