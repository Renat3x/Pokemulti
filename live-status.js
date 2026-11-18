'use strict';

// Baseado no live-status.js do PokeFarm (MIT, © PokeFarm contributors) — ver PokeFarm-LICENSE.txt.
// Modificado: consulta sem cookies, identificador público da Twitch de reserva, diagnóstico do último erro e, quando o
// GraphQL da Twitch não responde, leitura da página pública de cada canal (marca "isLiveBroadcast").
// Consultas de leitura aos sites, sem guardar tokens de login ou carregar players.
// Estes endpoints do frontend podem mudar; respostas inesperadas são "unknown".
function createLiveStatusService(fetch) {
  const pending = new Map();
  let twitchClient = null;
  let clientExpires = 0;
  let clientRequest = null;
  // último resultado de cada site (para a interface mostrar por que algo ficou "sem confirmação")
  const diag = { twitch: null, kick: null };
  const marcar = (site, erro, via) => { diag[site] = { erro: erro ? String(erro.message || erro).slice(0, 140) : null, via: via || null, em: Date.now() }; };

  async function request(url, options = {}) {
    // sem cookies: a consulta é pública e não deve depender de quem está logado na sessão das lives
    const response = await fetch(url, {
      ...options, signal: AbortSignal.timeout(15000), cache: 'no-store', credentials: 'omit',
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response;
  }

  async function getTwitchClient() {
    if (twitchClient && Date.now() < clientExpires) return twitchClient;
    if (!clientRequest) {
      clientRequest = (async () => {
        let id = null;
        try {
          const html = await (await request('https://www.twitch.tv/')).text();
          // Identificador público servido pelo próprio site, não uma credencial do usuário. O formato da página muda.
          const match = html.match(/\bclientId\s*=\s*["']([a-z0-9]{20,40})["']/i) || html.match(/["']clientId["']\s*:\s*["']([a-z0-9]{20,40})["']/i);
          if (match) id = match[1];
        } catch (_) { /* usa o identificador público conhecido abaixo */ }
        // Reserva: o identificador público do site web da Twitch (o mesmo que a página inicial serve a quem não está logado).
        twitchClient = id || 'kimne78kx3ncx6brgo4mv6wki5h1ko';
        clientExpires = Date.now() + (id ? 6 * 60 * 60 * 1000 : 10 * 60 * 1000);
        return twitchClient;
      })().finally(() => { clientRequest = null; });
    }
    return clientRequest;
  }

  async function lookupKick(channel) {
    const body = await (await request(`https://kick.com/api/v2/channels/${channel}`)).json();
    if (body?.slug?.toLowerCase() !== channel) return 'unknown';
    if (body.livestream === null) return 'offline';
    if (body.livestream?.is_live === true) return 'online';
    if (body.livestream?.is_live === false) return 'offline';
    return 'unknown';
  }

  async function lookupTwitch(channels) {
    const out = Object.fromEntries(channels.map(channel => [channel, 'unknown']));
    const client = await getTwitchClient();
    const variables = Object.fromEntries(channels.map((channel, index) => [`login${index}`, channel]));
    const declarations = channels.map((_, index) => `$login${index}: String!`).join(', ');
    const fields = channels.map((_, index) => `u${index}: user(login: $login${index}) { login stream { id type } }`).join(' ');
    const body = await (await request('https://gql.twitch.tv/gql', {
      method: 'POST',
      headers: { 'Client-ID': client, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `query(${declarations}) { ${fields} }`, variables,
      }),
    })).json();
    if (body?.errors?.length) { clientExpires = 0; throw new Error(`GraphQL: ${body.errors[0]?.message || 'erro'}`); }
    channels.forEach((channel, index) => {
      const user = body?.data?.[`u${index}`];
      if (user?.login?.toLowerCase() !== channel) return;
      if (user.stream === null) out[channel] = 'offline';
      else if (user.stream?.id && user.stream.type === 'live') out[channel] = 'online';
    });
    return out;
  }

  // Reserva: a página pública do canal traz um JSON-LD com "isLiveBroadcast". Canal inexistente não tem esse bloco.
  async function lookupTwitchPage(channel) {
    const html = await (await request(`https://www.twitch.tv/${channel}`, { headers: { 'Accept-Language': 'pt-BR' } })).text();
    if (/"isLiveBroadcast"\s*:\s*true/.test(html)) return 'online';
    if (/<script type="application\/ld\+json">/.test(html)) return 'offline';
    return 'unknown';
  }

  return {
    /** Último resultado de cada site: { twitch: { erro, via, em }, kick: { erro, via, em } }. */
    diag: () => JSON.parse(JSON.stringify(diag)),
    async check(platform, channels) {
      if (!['kick', 'twitch'].includes(platform) || !Array.isArray(channels)) return {};
      const names = [...new Set(channels.slice(0, 200).filter(channel => typeof channel === 'string' &&
        /^[a-z0-9_-]{2,40}$/.test(channel)))].sort();
      if (!names.length) return {};
      const key = `${platform}:${names.join(',')}`;
      if (!pending.has(key)) {
        const work = (async () => {
          const out = Object.fromEntries(names.map(channel => [channel, 'unknown']));
          const size = platform === 'twitch' ? 30 : 4;
          for (let offset = 0; offset < names.length; offset += size) {
            const batch = names.slice(offset, offset + size);
            if (platform === 'twitch') {
              let falhaGql = null;
              try {
                Object.assign(out, await lookupTwitch(batch));
              } catch (erro) { falhaGql = erro; }
              // O GraphQL falhou (erro de rede/HTTP) ou respondeu sem reconhecer a maioria dos canais (acontece quando a
              // Twitch exige verificação): lê a página pública de cada canal que ficou sem resposta (4 por vez).
              const semResposta = batch.filter(channel => out[channel] === 'unknown');
              if (falhaGql || (semResposta.length && semResposta.length >= Math.ceil(batch.length / 2))) {
                let acertos = 0;
                for (let i = 0; i < semResposta.length; i += 4) {
                  await Promise.all(semResposta.slice(i, i + 4).map(async channel => {
                    try { out[channel] = await lookupTwitchPage(channel); if (out[channel] !== 'unknown') acertos++; } catch (_) { /* mantém unknown */ }
                  }));
                }
                const motivo = falhaGql ? `GraphQL: ${String(falhaGql.message || falhaGql).slice(0, 60)}` : 'GraphQL sem resposta para os canais';
                marcar('twitch', acertos ? null : (falhaGql || new Error('a Twitch não reconheceu os canais')), acertos ? `página do canal (${motivo})` : null);
              } else marcar('twitch', null, 'graphql');
            } else {
              let falhas = 0; let ultimoErro = null;
              await Promise.all(batch.map(async channel => {
                try { out[channel] = await lookupKick(channel); } catch (erro) { falhas++; ultimoErro = erro; /* mantém unknown */ }
              }));
              marcar('kick', falhas === batch.length ? ultimoErro : null, 'api');
            }
          }
          return out;
        })().finally(() => pending.delete(key));
        pending.set(key, work);
      }
      return pending.get(key);
    },
  };
}

module.exports = { createLiveStatusService };
