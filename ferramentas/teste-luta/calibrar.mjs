// A força típica do Ranqueado (FORCA do pvp-simular.js): HP de combate ÷ ((HP-base + 56) × nível de arena / 100), pela vida que o tracker
// mostra (18 × o HP de combate). Uso: node calibrar.mjs [lutas.json ...]
import fs from 'node:fs';
const dados = new URL('./dados/', import.meta.url);
const ler = (a) => JSON.parse(fs.readFileSync(new URL(a, dados), 'utf8'));
const E = new Map(ler('catalogo.json').especies.map((e) => [e[0], e]));
const med = (l) => { const o = [...l].sort((a, b) => a - b); return o[o.length >> 1]; };
const arqs = process.argv.slice(2).length ? process.argv.slice(2) : ['lutas-dez.json'];
const g = {};
const vistos = new Set();   // cada pokémon conta uma vez, não uma por luta
for (const a of arqs) for (const { d } of ler(a)) for (const t of [d.eu, d.ele]) for (const p of t.pks) {
  const e = E.get(p.id); const k = `${t.nick}|${p.id}|${p.nivel}|${p.hp}`;
  if (!e || !(p.hp > 0) || vistos.has(k)) continue;
  vistos.add(k);
  (g[`${p.shiny ? 'shiny' : 'comum'}${e[5] ? ' lendário' : ''}`] ??= []).push(p.hp / 18 / (((e[3][0] + 56) * p.nivel) / 100));
}
for (const [k, l] of Object.entries(g)) console.log(k.padEnd(15), `${l.length} pokémon`, `força ${med(l).toFixed(3)}`, `(metade entre ${med(l.filter((x) => x <= med(l))).toFixed(2)} e ${med(l.filter((x) => x >= med(l))).toFixed(2)})`);
