// Baixa lutas ranqueadas recentes do tracker público do jogo (pokeidle.io/tracker/api, só leitura) para o teste de acerto do motor.
// Uso: node baixar.mjs [arquivo] [páginas do ranking separadas por vírgula] [qual jogador de cada 12]
//   node baixar.mjs lutas.json 0,3,10,40 0      (o conjunto usado para montar as regras)
//   node baixar.mjs lutas2.json 1,6,20,80 6     (o conjunto separado, para conferir)
import fs from 'node:fs';
const [arq = 'lutas.json', pags = '0,3,10,40', resto = '0'] = process.argv.slice(2);
const dados = new URL('./dados/', import.meta.url);
fs.mkdirSync(dados, { recursive: true });
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const api = async (rota) => {
  for (let t = 0; t < 3; t++) {
    try { const r = await fetch(`https://pokeidle.io/tracker/api/${rota}`, { headers: { 'User-Agent': 'Mozilla/5.0' } }); if (r.ok) return r.json(); } catch (_) { /* tenta de novo */ }
    await esperar(1500);
  }
  return null;
};
const nicks = [];
for (const p of pags.split(',').map(Number)) {
  const l = await api(`ladder?pagina=${p}&limite=50`);
  if (l) for (const [i, x] of l.linhas.entries()) if (i % 12 === Number(resto)) nicks.push(x.nick);
  await esperar(300);
}
const saida = [];
const vistas = new Set();
for (const n of nicks) {
  const p = await api(`partidas?nick=${encodeURIComponent(n)}`);
  await esperar(300);
  if (!p) continue;
  for (const m of p.partidas) {
    const k = `${m.em}|${[n, m.oponente.nick].sort().join()}`;
    if (vistas.has(k)) continue;
    vistas.add(k);
    const d = await api(`partida?nick=${encodeURIComponent(n)}&em=${encodeURIComponent(m.em)}`);
    await esperar(250);
    if (d) saida.push({ nick: n, resumo: m, d });
  }
  console.log(n, saida.length);
}
fs.writeFileSync(new URL(arq, dados), JSON.stringify(saida));
console.log(`${saida.length} lutas em dados/${arq}`);
