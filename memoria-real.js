// Memória que cada processo do app usa de verdade, sem contar várias vezes o que eles dividem (o código do navegador e as
// imagens que as páginas passam para a placa de vídeo). O Electron só informa o "working set", que soma essa parte em todo
// processo; o Windows sabe separar, e quem pergunta a ele é um PowerShell do próprio sistema, só de leitura e só sobre os
// processos do app. Ele fica aberto apenas enquanto o Desempenho está na tela; fora dela roda de vez em quando e fecha.
const path = require('path');
const { spawn: spawnPadrao } = require('child_process');

const ESPERA_MS = 8000;            // abrir o PowerShell leva cerca de 1 s
const OCIOSO_MS = 12000;           // saiu da tela: fecha o ajudante
const RENOVAR_MS = 5 * 60 * 1000;  // fora da tela, de quanto em quanto tempo mede de novo
const NOVOS_MS = 60 * 1000;        // ou antes, se apareceram processos que ainda não foram medidos
const FALHAS_MAX = 3;

// GetProcessMemoryInfo com PROCESS_MEMORY_COUNTERS_EX2 (Windows 10 22H2 em diante). Lê uma linha de números de processo por
// vez e responde "=pid:working set:parte privada,..."; sai sozinho quando o app fecha a entrada.
const SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class PimMem {
  [StructLayout(LayoutKind.Sequential)] public struct C { public uint cb, pf; public UIntPtr pws, ws, qpp, qp, qnp, qn, pfu, ppf, priv, privWs; public ulong sc; }
  [DllImport("psapi.dll", SetLastError = true)] static extern bool GetProcessMemoryInfo(IntPtr h, out C c, uint cb);
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint a, bool i, int p);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  public static string Ler(int pid) {
    IntPtr h = OpenProcess(0x1000, false, pid); if (h == IntPtr.Zero) return null;
    C c; bool ok = GetProcessMemoryInfo(h, out c, (uint)Marshal.SizeOf(typeof(C))); CloseHandle(h);
    return ok ? pid + ":" + c.ws + ":" + c.privWs : null;
  }
}
'@
while ($null -ne ($l = [Console]::In.ReadLine())) {
  $r = foreach ($p in $l.Split(',')) { [PimMem]::Ler([int]$p) }
  [Console]::Out.WriteLine('=' + (($r | Where-Object { $_ }) -join ','))
}`;

const mediana = (v) => { const o = [...v].sort((a, b) => a - b); return o.length ? o[Math.floor(o.length / 2)] : 0; };

/** "=12:300:200,13:…" -> Map pid -> { ws, priv } (só números coerentes). */
function lerResposta(linha) {
  const r = new Map();
  for (const item of String(linha).replace(/^=/, '').split(',')) {
    const m = /^(\d+):(\d+):(\d+)$/.exec(item.trim());
    if (m && Number(m[3]) <= Number(m[2])) r.set(Number(m[1]), { ws: Number(m[2]), priv: Number(m[3]) });
  }
  return r;
}

/** Parte própria de cada processo e a parte dividida, contada uma vez. Sem leitura exata, vale o working set menos o que aquele processo dividia. */
function separar(wsPorPid, exatos, divididaPorPid) {
  const tipica = mediana(divididaPorPid.values());
  const porPid = new Map();
  let dividida = 0;
  for (const [pid, ws] of wsPorPid) {
    const e = exatos && exatos.get(pid);
    const div = e ? e.ws - e.priv : Math.min(ws, divididaPorPid.has(pid) ? divididaPorPid.get(pid) : tipica);
    porPid.set(pid, e ? e.priv : ws - div);
    // o maior pedaço dividido de um só processo ocupa, inteiro, memória uma vez no PC; os outros repetem quase tudo dele
    dividida = Math.max(dividida, div);
  }
  return { porPid, dividida };
}

function createMemoriaReal({ spawn = spawnPadrao, plataforma = process.platform, agora = Date.now } = {}) {
  let filho = null, resto = '', espera = null, ocioso = null, falhas = 0, medidoEm = 0, emCurso = null;
  let divididaPorPid = new Map();

  function encerrar() {
    clearTimeout(ocioso); ocioso = null;
    const f = filho; filho = null; resto = '';
    if (espera) espera(null);
    if (f) { try { f.stdin.end(); } catch (_) { /* já fechou */ } try { f.kill(); } catch (_) { /* já fechou */ } }
  }
  function abrir() {
    if (filho) return true;
    const exe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    let f;
    try { f = spawn(exe, ['-NoProfile', '-NonInteractive', '-Command', SCRIPT], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }); } catch (_) { return false; }
    filho = f; resto = '';
    const caiu = () => { if (filho === f) encerrar(); };
    f.on('error', caiu); f.on('exit', caiu); f.stdin.on('error', caiu);
    f.stdout.setEncoding('utf8');
    f.stdout.on('data', (d) => {
      if (filho !== f) return;
      resto += d;
      const linhas = resto.split(/\r?\n/); resto = linhas.pop();
      for (const l of linhas) if (l.startsWith('=') && espera) espera(lerResposta(l));
    });
    return true;
  }
  function perguntar(pids) {
    if (!abrir()) return Promise.resolve(null);
    return new Promise((ok) => {
      const t = setTimeout(encerrar, ESPERA_MS);
      espera = (r) => { clearTimeout(t); espera = null; ok(r); };
      try { filho.stdin.write(pids.join(',') + '\n'); } catch (_) { encerrar(); }
    });
  }
  async function medir(wsPorPid, naTela) {
    clearTimeout(ocioso);
    const r = await perguntar([...wsPorPid.keys()]);
    medidoEm = agora();
    const ok = !!r && r.size > 0;
    if (ok) { falhas = 0; divididaPorPid = new Map([...r].map(([pid, x]) => [pid, x.ws - x.priv])); } else falhas++;
    if (naTela && filho) ocioso = setTimeout(encerrar, OCIOSO_MS); else encerrar();
    return ok ? r : null;
  }

  /** wsPorPid: Map pid -> bytes do working set. Devolve { porPid, dividida }, ou null quando não deu para separar (vale o working set). */
  async function ler(wsPorPid, naTela) {
    if (plataforma !== 'win32' || !wsPorPid.size) return null;
    const passou = agora() - medidoEm;
    const novos = [...wsPorPid.keys()].some((p) => !divididaPorPid.has(p));
    const medirAgora = falhas < FALHAS_MAX && (naTela || !medidoEm || passou > RENOVAR_MS || (novos && passou > NOVOS_MS));
    let exatos = null;
    if (medirAgora) {
      if (!emCurso) emCurso = medir(wsPorPid, naTela).finally(() => { emCurso = null; });
      exatos = await emCurso;
    }
    return divididaPorPid.size ? separar(wsPorPid, exatos, divididaPorPid) : null;
  }
  return { ler, encerrar };
}

module.exports = { createMemoriaReal, lerResposta, separar };
