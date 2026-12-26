// abre um Edge headless com perfil temporário, vai ao pokeidle.io e roda um script na página; devolve o valor
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import net from 'node:net'; import os from 'node:os'; import path from 'node:path';
// porta livre: com uma fixa, um Edge esquecido de outra vez respondia no lugar deste
const portaLivre = () => new Promise((ok) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
// o Windows marca a janela do Edge como escondida quando algo a cobre, e aí todo setTimeout/setInterval da página passa a rodar 1 vez por segundo
const SEM_FREIO = ['--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'];
export async function naPagina(codigo, { url = 'https://pokeidle.io/', limiteMs = 60000 } = {}) {
  const porta = await portaLivre();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pim-edge-'));
  const p = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', `--remote-debugging-port=${porta}`, `--user-data-dir=${dir}`, '--no-first-run', ...SEM_FREIO, 'about:blank'], { stdio: 'ignore' });
  try {
    let alvo = null;
    for (let i = 0; i < 60 && !alvo; i++) { await new Promise((r) => setTimeout(r, 500)); try { const l = await (await fetch(`http://127.0.0.1:${porta}/json`)).json(); alvo = l.find((x) => x.type === 'page'); } catch (_) {} }
    const ws = new WebSocket(alvo.webSocketDebuggerUrl);
    await new Promise((r) => ws.addEventListener('open', r));
    let id = 0; const pend = new Map();
    ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } });
    const cmd = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
    await cmd('Page.enable'); await cmd('Page.navigate', { url });
    await new Promise((r) => setTimeout(r, 6000));
    const res = await Promise.race([new Promise((_, r) => setTimeout(() => r(new Error('a página não respondeu a tempo')), limiteMs).unref()), cmd('Runtime.evaluate', { expression: `(async()=>{${codigo}})()`, awaitPromise: true, returnByValue: true, timeout: limiteMs })]);
    ws.close();
    if (res.result.exceptionDetails) throw new Error(JSON.stringify(res.result.exceptionDetails).slice(0, 800));
    return res.result.result.value;
  } finally { p.kill(); await new Promise((r) => setTimeout(r, 800)); try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {} }
}
