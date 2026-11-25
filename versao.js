// Aviso de versão nova: lê o último release publicado num repositório PÚBLICO do GitHub e compara com a versão deste app.
// Só avisa: quem baixa e troca o programa é a pessoa, pela página do release. Sem login, sem cookie e sem nada das contas.
//
// Para ligar: ponha aqui "dono/repositorio" de um repositório público (só os releases bastam; o código pode ficar no privado),
// suba a "version" do package.json a cada release e publique com a etiqueta igual (v1.1.0). Ao ligar, atualize também o
// PRIVACIDADE.md, que hoje diz (certo, com isto vazio) que o app não consulta o GitHub.
// Vazio = desligado: nenhuma consulta e nada na tela além do número da versão.
const REPO = '';

const REPO_OK = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/(?!\.{1,2}$)[A-Za-z0-9._-]{1,100}$/;
const ESPERA_MIN = 60 * 1000;   // o GitHub aceita 60 consultas por hora de cada rede: o botão não passa de uma por minuto

/** "v1.10.0" vira [1, 10, 0]; o que não for número.número(.número) não vale como versão. */
function lerVersao(t) {
  const m = /^v?(\d{1,5})\.(\d{1,5})(?:\.(\d{1,5}))?$/i.exec(String(t || '').trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3] || 0)] : null;
}
/** a é mais nova que b? (se uma das duas não for uma versão, não) */
function maisNova(a, b) {
  const x = lerVersao(a);
  const y = lerVersao(b);
  if (!x || !y) return false;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

function createVersaoService({ atual, repo = REPO, buscar = (...a) => fetch(...a), agora = Date.now }) {
  const ligado = REPO_OK.test(repo);
  const estado = { atual, ligado, nova: null, em: 0, erro: null };
  let tentou = 0;
  let emCurso = null;
  async function consultar() {
    tentou = agora();
    try {
      const r = await buscar(`https://api.github.com/repos/${repo}/releases/latest`, {
        headers: { accept: 'application/vnd.github+json' }, credentials: 'omit', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15000),
      });
      if (r.status === 404) { Object.assign(estado, { nova: null, em: agora(), erro: 'sem-release' }); return; }
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const texto = await r.text();
      if (texto.length > 2 * 1024 * 1024) throw new Error('resposta grande demais');
      const j = JSON.parse(texto);
      const v = j && !j.draft && !j.prerelease ? lerVersao(j.tag_name) : null;
      if (!v) throw new Error('formato inesperado');
      // o texto mostrado é remontado dos números: nada do que veio da rede vai para a tela
      Object.assign(estado, { nova: maisNova(j.tag_name, atual) ? v.join('.') : null, em: agora(), erro: null });
    } catch (_) {
      estado.erro = 'rede';   // a última resposta boa continua valendo
    }
  }
  return {
    estado: () => ({ ...estado }),
    async verificar() {
      if (ligado && !emCurso && (!tentou || agora() - tentou >= ESPERA_MIN)) emCurso = consultar().finally(() => { emCurso = null; });
      if (emCurso) await emCurso;
      return { ...estado };
    },
    pagina: () => (ligado ? `https://github.com/${repo}/releases/latest` : null),
  };
}

module.exports = { createVersaoService, lerVersao, maisNova };
