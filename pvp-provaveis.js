// PvP > Automático: contra quem testar as casas. O jogo não diz quem é o próximo adversário; os prováveis são os das suas últimas lutas (no
// alto do ranking eles se repetem) e os vizinhos de posição (nas lutas do tracker, o adversário vem de perto no ranking). Só contas.
(function (root) {
  'use strict';
  const minusculo = (s) => String(s || '').toLowerCase();
  // em quantas das lutas o adversário já estava entre os 10 anteriores. nicks: do mais novo para o mais velho; null = história curta demais
  function repeticao(nicks) {
    const l = nicks.map(minusculo);
    let n = 0, k = 0;
    for (let i = 0; i + 10 < l.length; i++) { n++; if (l.slice(i + 1, i + 11).includes(l[i])) k++; }
    return n >= 5 ? k / n : null;
  }
  // os vizinhos no ranking: até onde os seus adversários costumam estar (a distância mediana, no mínimo 6), espalhados para cima e para baixo
  function vizinhos(linhas, posicao, nicks, quantos, fora) {
    if (!(posicao > 0)) return [];
    const onde = new Map(linhas.map((l) => [minusculo(l.nick), l.posicao]));
    const d = nicks.map((x) => onde.get(minusculo(x))).filter(Boolean).map((p) => Math.abs(p - posicao)).sort((a, b) => a - b);
    const ate = Math.max(6, d.length ? d[Math.floor(d.length / 2)] : 20), nao = new Set(fora.map(minusculo));
    const perto = linhas.filter((l) => l.posicao !== posicao && Math.abs(l.posicao - posicao) <= ate && !nao.has(minusculo(l.nick)));
    if (perto.length <= quantos) return perto.map((l) => l.nick);
    return Array.from({ length: quantos }, (_, i) => perto[Math.floor(((i + 0.5) * perto.length) / quantos)].nick);
  }
  // os adversários do teste e o peso de cada um (somam 1). modo 'ultimas': só os das últimas 10 lutas, cada um pelas vezes que apareceu
  function escolher({ modo, recentes, doRanking }) {
    const conta = new Map();
    for (const n of recentes.slice(0, 10)) { const k = minusculo(n), x = conta.get(k) || { nick: n, vezes: 0 }; x.vezes++; conta.set(k, x); }
    const vistos = [...conta.values()].map((x) => ({ ...x, origem: 'luta' }));
    const viz = modo === 'ultimas' ? [] : doRanking.filter((n) => !conta.has(minusculo(n))).map((nick) => ({ nick, vezes: 1, origem: 'ranking' }));
    const rep = repeticao(recentes);
    // quanto valem as últimas lutas: o que se mediu na sua história. Mesmo sem repetir, elas mostram o tipo de time da sua faixa
    const w = !viz.length ? 1 : !vistos.length ? 0 : Math.min(0.85, Math.max(0.3, rep == null ? 0.5 : rep));
    const soma = vistos.reduce((s, x) => s + x.vezes, 0);
    return [...vistos.map((x) => ({ nick: x.nick, origem: x.origem, peso: (w * x.vezes) / soma })), ...viz.map((x) => ({ nick: x.nick, origem: x.origem, peso: (1 - w) / viz.length }))];
  }
  // as formações de cada adversário: a que se viu na fita da luta ou, sem ela, duas das prováveis (elas se revezam entre os adversários)
  function cenarios(times, formacoesDe) {
    const saida = [], pesos = [];
    let vez = 0;
    for (const { time, peso, comCasas } of times) {
      if (comCasas) { saida.push(time); pesos.push(peso); continue; }
      const f = formacoesDe(time), n = Math.min(2, f.length);
      for (let i = 0; i < n; i++) { saida.push(f[(vez + i) % f.length]); pesos.push(peso / n); }
      vez += n;
    }
    const total = pesos.reduce((s, x) => s + x, 0) || 1;
    return { cenarios: saida, pesos: pesos.map((x) => x / total) };
  }
  const API = { repeticao, vizinhos, escolher, cenarios };
  if (typeof module === 'object' && module.exports) module.exports = API;
  root.PvpProvaveis = API;
})(typeof window !== 'undefined' ? window : globalThis);
