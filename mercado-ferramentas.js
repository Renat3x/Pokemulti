// Aba Mercado > Ferramentas: calculadoras com as fórmulas da Wiki do PokeIdle (nível e XP, bônus de XP, Boost dos Atrasados, taxas do
// Mercado, refino, captura, shiny, Ovo Shiny, raridades da Outland, oferenda e nível das arenas). Tudo é conta feita aqui, sem rede.
// Os números do jogo mudam: a Wiki é a fonte, e o que muda com frequência (alvo do Boost dos Atrasados, por exemplo) fica em campo editável.
(() => {
  'use strict';
  const M = window.Mercado;
  if (!M) return;
  const $ = (s) => document.querySelector(s);
  const fmt = (n, d = 0) => Number(n).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const pct = (x, d = 2) => `${fmt(x * 100, d)}%`;
  const NAN = Number.NaN;

  // número digitado em pt-BR ("1.500", "1,5", "2.500.000") -> Number
  function ler(sel) {
    let t = String($(sel).value).trim().replace(/\s/g, '');
    if (!t) return NAN;
    if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
    const n = Number(t);
    return Number.isFinite(n) ? n : NAN;
  }
  // tempo legível a partir de horas
  function horas(h) {
    if (!Number.isFinite(h) || h < 0) return '—';
    if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`;
    if (h < 48) return `${fmt(h, 1)} h`;
    return `${fmt(h / 24, 1)} dias`;
  }

  // ---------------- fórmulas da Wiki ----------------
  // XP total para ESTAR no nível L: arred(50/3 × (L³ − 6L² + 17L − 12)). A conta é feita em ponto flutuante, como no jogo: nos níveis
  // altíssimos (acima de 2^53) o último dígito sai igual ao que a Wiki publica (nv 100.000 = 16.665.666.694.999.802)
  function xpTotal(L) {
    const l = Math.max(1, Math.round(L));
    const x = Math.round((50 / 3) * (l ** 3 - 6 * l ** 2 + 17 * l - 12));
    return x <= 0 ? 0n : BigInt(x);
  }
  const big = (b) => b.toLocaleString('pt-BR');
  const bigNum = (b) => Number(b);
  // Boost dos Atrasados: 1000 × (XP do alvo − seu XP) ÷ XP do alvo, arredondado para cima, mínimo de 50
  function precoAtrasados(nivelAlvo, nivelSeu, xpSeuBig) {
    const alvo = xpTotal(nivelAlvo);
    const seu = xpSeuBig != null ? xpSeuBig : xpTotal(nivelSeu);
    if (seu >= alvo) return null;
    const falta = alvo - seu;
    const cima = (1000n * falta + alvo - 1n) / alvo;
    return { preco: cima < 50n ? 50n : cima, fracaoXp: Number(seu) / Number(alvo) };
  }
  // Taxa do Mercado da Comunidade (sai do vendedor)
  function taxaPokemonGema(preco) {
    const faixa1 = Math.min(preco, 500) * 0.13;
    const faixa2 = Math.min(Math.max(preco - 500, 0), 4500) * 0.10;
    const faixa3 = Math.max(preco - 5000, 0) * 0.075;
    return faixa1 + faixa2 + faixa3;
  }
  const liquidoPokemonGema = (p) => p - taxaPokemonGema(p);
  // quanto anunciar para receber `liq` (inverso da taxa por faixa, que é crescente)
  function anunciarParaReceber(liq) {
    if (liq <= 435) return liq / 0.87;                      // dentro da 1ª faixa (500 → 435 líquidos)
    if (liq <= 4485) return 500 + (liq - 435) / 0.90;       // 2ª faixa (5.000 → 4.485)
    return 5000 + (liq - 4485) / 0.925;
  }
  // Captura (por arremesso), ouro por abate e a tabela de tipos ficam em wiki-regras.js (também usados pelas Hunts e pela calculadora)
  const W = window.PokeWiki;
  const { chanceCaptura, ouroPorAbate } = W;
  // Ovo Shiny: níveis de hunt de Unova para frente (Wiki de 21/11/2026): 1 em 150.000 na porta (0,000667%) e +0,0000267% a cada degrau,
  // até 1 em 66.964 no Nv 160.300. Em frações exatas: (25 + degrau) ÷ 3.750.000.
  const NIVEIS_OVO = [5000, 5400, 5900, 6400, 6950, 8000, 8600, 10000, 11250, 12750, 14350, 16000, 20000, 21200, 25000, 26150, 27500, 28950, 30450, 35150,
    40000, 42800, 46150, 49650, 53350, 64950, 75000, 84650, 95950, 108000, 120550, 160300];
  const chanceOvo = (i) => (25 + i) / 3750000;
  // Outland: as 40 da Wiki de 21/11/2026 [número, nível do treinador, multiplicador dos cinco drops raros] (wiki-regras.js)
  const OUTLAND = W.OUTLANDS;
  // Prey (Wiki de 21/11/2026): estrelas, chance e o bônus de cada uma (Dano, Defensivo, Capture Boost, Spawn)
  const PREY = [[1, '55%', 10, 2, 1], [2, '30%', 20, 4, 2], [3, '10%', 30, 6, 3], [4, '4,5%', 40, 8, 4], [5, '0,5%', 50, 10, 5]];
  // Dias Sazonais: a tipagem do dia fica 2× mais forte (ataque, defesa e vida) nas hunts do Mapa, para os seus e para os selvagens
  const DIA_SAZONAL = { '': 1, atk: 2, def: 0.25, ambos: 0.5 };
  // Tabela de tipos da Wiki: golpe -> { defensor: multiplicador } (o que não aparece é neutro, ×1)
  const TIPOS = [['NOR', 'Normal'], ['FOG', 'Fogo'], ['AGU', 'Água'], ['PLA', 'Planta'], ['ELE', 'Elétrico'], ['GEL', 'Gelo'], ['LUT', 'Lutador'], ['VEN', 'Veneno'], ['TER', 'Terra'],
    ['VOO', 'Voador'], ['PSI', 'Psíquico'], ['INS', 'Inseto'], ['ROC', 'Pedra'], ['FAN', 'Fantasma'], ['DRA', 'Dragão'], ['SOM', 'Sombrio'], ['MET', 'Aço'], ['FAD', 'Fada']];
  const TABELA_TIPOS = {
    NOR: { ROC: 0.5, FAN: 0, MET: 0.5 },
    FOG: { FOG: 0.5, AGU: 0.5, PLA: 2, GEL: 2, INS: 2, ROC: 0.5, DRA: 0.5, MET: 2 },
    AGU: { FOG: 2, AGU: 0.5, PLA: 0.5, TER: 2, ROC: 2, DRA: 0.5 },
    PLA: { FOG: 0.5, AGU: 2, PLA: 0.5, VEN: 0.5, TER: 2, VOO: 0.5, INS: 0.5, ROC: 2, DRA: 0.5, MET: 0.5 },
    ELE: { AGU: 2, PLA: 0.5, ELE: 0.5, TER: 0, VOO: 2, DRA: 0.5 },
    GEL: { FOG: 0.5, AGU: 0.5, PLA: 2, GEL: 0.5, TER: 2, VOO: 2, DRA: 2, MET: 0.5 },
    LUT: { NOR: 2, GEL: 2, VEN: 0.5, VOO: 0.5, PSI: 0.5, INS: 0.5, ROC: 2, FAN: 0, SOM: 2, MET: 2, FAD: 0.5 },
    VEN: { PLA: 2, VEN: 0.5, TER: 0.5, ROC: 0.5, FAN: 0.5, MET: 0, FAD: 2 },
    TER: { FOG: 2, PLA: 0.5, ELE: 2, VEN: 2, VOO: 0, INS: 0.5, ROC: 2, MET: 2 },
    VOO: { PLA: 2, ELE: 0.5, LUT: 2, INS: 2, ROC: 0.5, MET: 0.5 },
    PSI: { LUT: 2, VEN: 2, PSI: 0.5, SOM: 0, MET: 0.5 },
    INS: { FOG: 0.5, PLA: 2, LUT: 0.5, VEN: 0.5, VOO: 0.5, PSI: 2, FAN: 0.5, SOM: 2, MET: 0.5, FAD: 0.5 },
    ROC: { FOG: 2, GEL: 2, LUT: 0.5, TER: 0.5, VOO: 2, INS: 2, MET: 0.5 },
    FAN: { NOR: 0, PSI: 2, FAN: 2, SOM: 0.5 },
    DRA: { DRA: 2, MET: 0.5, FAD: 0 },
    SOM: { LUT: 0.5, PSI: 2, FAN: 2, SOM: 0.5, FAD: 0.5 },
    MET: { FOG: 0.5, AGU: 0.5, ELE: 0.5, GEL: 2, ROC: 2, MET: 0.5, FAD: 2 },
    FAD: { FOG: 0.5, LUT: 2, VEN: 0.5, DRA: 2, SOM: 2, MET: 0.5 },
  };
  const efetividade = (golpe, d1, d2) => (TABELA_TIPOS[golpe][d1] ?? 1) * (d2 ? (TABELA_TIPOS[golpe][d2] ?? 1) : 1);
  // na hunt e no boss a vantagem é 1,5× mais forte, nos dois sentidos (imune e neutro não mudam)
  const AMPLIFICADA = { 0: 0, 0.25: 1 / 6, 0.5: 1 / 3, 1: 1, 2: 2.5, 4: 5.5 };
  const amplificar = (e) => (e in AMPLIFICADA ? AMPLIFICADA[e] : e);
  // dano de um golpe: ((2×nível/5 + 2) × poder × atk/def) / 50 + 2, depois STAB, efetividade e o sorteio de 0,85 a 1,00
  const danoBase = (nivel, poder, atk, def) => (((2 * nivel) / 5 + 2) * poder * (atk / def)) / 50 + 2;
  // régua de nível das arenas
  const nivelArena = (L, k) => (L <= 150 ? L : Math.round(150 * ((L / 150) ** k)));

  // ---------------- marcação ----------------
  // cada cartão: para que serve numa linha; a fórmula da Wiki fica recolhida em "Como é calculado"
  function cartao(titulo, dica, corpo, formula = '') {
    const como = formula ? `<details class="ft-formula"><summary><i class="ic ic-info-circle" aria-hidden="true"></i>Como é calculado</summary><p>${formula}</p></details>` : '';
    return `<section class="card ft-card"><h3>${titulo}</h3><p class="lv-muted ft-dica">${dica}</p>${corpo}${como}</section>`;
  }
  const campo = (rotulo, id, valor = '', extra = '') => `<label class="mc-campo">${rotulo}<input id="${id}" type="text" inputmode="decimal" value="${valor}" ${extra} /></label>`;
  const selecao = (rotulo, id, opcoes) => `<label class="mc-campo">${rotulo}<select id="${id}">${opcoes.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label>`;
  const marca = (rotulo, id, marcado = false) => `<label class="mc-campo mc-sw">${rotulo} <input id="${id}" class="sw" type="checkbox" ${marcado ? 'checked' : ''} /></label>`;
  const saida = (id) => `<div id="${id}" class="ft-saida"></div>`;
  const linhas = (itens) => itens.filter(Boolean).map(([k, v]) => `<div class="ft-l"><span class="lv-muted">${k}</span><b>${v}</b></div>`).join('');

  function montar() {
    const raiz = $('#mc-ferr');
    raiz.innerHTML = [
      cartao('Agenda do jogo', 'Próximos eventos fixos do PokeIdle, no horário de Brasília. Os lembretes avisam pelo Windows com o app aberto (pode ficar na bandeja).',
        `${saida('ft-ag-s')}<div class="mc-campos">${selecao('Avisar com antecedência de', 'ft-ag-antes', [['0', 'Lembretes desligados'], ['5', '5 minutos'], ['10', '10 minutos'], ['15', '15 minutos'], ['30', '30 minutos'], ['60', '1 hora']])}</div>
         <div class="ft-eventos" role="group" aria-label="Eventos com lembrete">${marca('Guerra de Guilds', 'ft-ag-g-guerra')}${marca('Showdown', 'ft-ag-g-showdown')}${marca('Virada semanal e Raid Gigantamax', 'ft-ag-g-semana')}${marca('Virada do dia', 'ft-ag-g-dia')}${marca('Prêmios e campeonatos do mês', 'ft-ag-g-mes')}</div>`,
        'A Wiki dá os horários; o contador é calculado aqui, sem rede.'),
      cartao('Nível e XP', 'Quanto XP falta entre dois níveis e quanto tempo isso leva no seu ritmo.',
        `<div class="mc-campos">${campo('Nível atual', 'ft-n1', '500')}${campo('Nível alvo', 'ft-n2', '600')}${campo('XP já ganho neste nível (opcional)', 'ft-xpn', '')}${campo('XP por hora', 'ft-xph', '')}
         <button id="ft-xph-farm" class="btn" type="button" title="Usa o XP/h medido na aba Farm (conta que vigia)">Usar o do Farm</button></div>${saida('ft-xp-s')}`,
        'Curva da Wiki: xpTotal(L) = 50/3 × (L³ − 6L² + 17L − 12).'),
      cartao('Bônus de XP', 'Os bônus se multiplicam, não se somam. Marque o que você tem ligado.',
        `<div class="mc-campos">${selecao('Ranking da guild (bônus do dia)', 'ft-b-rank', [['0', 'Nenhum'], ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => [String(n), `+${n}%`])])}</div>
         <div class="ft-eventos" role="group" aria-label="Bônus ligados">${marca('XP Boost (treinador, ×1,5)', 'ft-b-boost')}${marca('XP Boost Pokemon (×1,5)', 'ft-b-boostpk')}${marca('VIP (×1,5)', 'ft-b-vip')}
         ${marca('Boost da Guild (×1,1)', 'ft-b-guild')}${marca('Bônus da Twitch (+15%)', 'ft-b-tw')}${marca('Bônus da Kick (+15%)', 'ft-b-kick')}${marca('Boost do Sacrifício (×1,2)', 'ft-b-sac')}${marca('Boost dos Atrasados (×10)', 'ft-b-atr')}</div>
         <div class="mc-campos">${selecao('Boss Raid da guild (soma ao do ranking)', 'ft-b-raid', [0, 1, 2, 3, 4, 5].map((n) => [String(n), n ? `+${n}%` : 'Nenhum']))}${selecao('Raid Gigantamax (12 h depois da batalha)', 'ft-b-gmax', [0, 2, 5, 7, 10, 12, 14, 16, 18, 19, 20].map((n) => [String(n), n ? `+${n}%` : 'Nenhum']))}</div>${saida('ft-bx-s')}`),
      cartao('Boost dos Atrasados', 'Quanto custa o boost para o seu nível. O alvo é a mediana dos veteranos e muda todo dia (era o nv 1.207 em 21/11/2026): confira o de hoje no card da Loja. Abaixo dele você também joga com o Shield do Novato no Dia Sazonal.',
        `<div class="mc-campos">${campo('Nível-alvo (veteranos)', 'ft-a-alvo', '1.207')}${campo('Seu nível de treinador', 'ft-a-seu', '731')}${campo('Seu XP exato (opcional)', 'ft-a-xp', '')}</div>${saida('ft-a-s')}`,
        'Preço = 1000 × (XP do alvo − seu XP) ÷ XP do alvo, arredondado para cima (mínimo de 50 Diamantes).'),
      cartao('Taxas do Mercado', 'Quanto sobra de uma venda. A comissão sai do vendedor.',
        `<div class="mc-campos">${selecao('O que você vende', 'ft-t-tipo', [['pk-gema', 'Pokémon em Gemas'], ['item-gema', 'Item em Gemas'], ['coins', 'Qualquer coisa em Coins'], ['amigo', 'Enviar Coins a um amigo']])}
         ${campo('Preço do anúncio (total)', 'ft-t-preco', '10.000')}${campo('Quero receber (opcional)', 'ft-t-liq', '')}${campo('Dias na feira (só pokémon)', 'ft-t-dias', '7')}</div>${saida('ft-t-s')}`,
        'Pokémon em Gema paga por faixa: 13% até 500, 10% até 5.000, 7,5% acima.'),
      cartao('Refino', 'Quantas pedras custa refinar um stat e quanto ele ganha.',
        `<div class="mc-campos">${campo('Refino atual do stat', 'ft-r-n', '0')}${campo('Refino desejado', 'ft-r-m', '5')}${campo('Nível do pokémon', 'ft-r-lv', '100')}${campo('Qualidade', 'ft-r-q', '1,4')}
         ${selecao('Potência', 'ft-r-p', [['1', 'P1'], ['1.05', 'P2'], ['1.1', 'P3'], ['1.25', 'P4'], ['2', 'P5']])}${selecao('Stat', 'ft-r-s', [['0.8', 'ATK, DEF, Sp.ATK ou Sp.DEF'], ['0.95', 'HP']])}${marca('Shiny', 'ft-r-sh')}${marca('Lendário/Mítico', 'ft-r-lg')}</div>${saida('ft-r-s-o')}`,
        'Ter +N num stat custa 500 × N³ pedras no total; o degrau N custa 500 × (3N² − 3N + 1). O ganho entra na base, antes de nível, qualidade e bônus.'),
      cartao('Captura', 'A chance de cada arremesso pela bola, pelo estágio da espécie e pelo HP do alvo. Corpo caído tem HP 0, e é uma tentativa por corpo.',
        `<div class="mc-campos">${selecao('Estágio da espécie', 'ft-c-est', Object.entries(W.NOME_DEGRAU).map(([k, n]) => [k, n]))}${campo('HP restante do alvo (%)', 'ft-c-hp', '0')}${marca('Capture Boost da Loja (×2)', 'ft-c-boost')}${marca('Bônus da Kick (+15%)', 'ft-c-kick')}${marca('Bônus da Twitch (+15%)', 'ft-c-tw')}${marca('Dentro do Safari (+15%)', 'ft-c-safari')}
         ${selecao('Capture Boost do Prey (só na espécie da cartela, fora do Safari)', 'ft-c-prey', [['0', 'Nenhum'], ...PREY.map(([e, , , c]) => [String(c), `${'★'.repeat(e)} +${c}%`])])}</div>${saida('ft-c-s')}`,
        'chance = 0,0075 × (bola ÷ fator do estágio) × (1,4 − HP do alvo), entre 0,30% e 10%. O fator é o estágio na cadeia de evolução, igual em todas as regiões: 1º de três 2,87 · meio (ou 1º de dois) 3,57 · última (ou não evolui) 4,47.'),
      cartao('Ouro por abate', 'Quanto ouro cada abate rende pelo nível do selvagem. Desde 15/10/2026 o loot não existe mais; cada pokémon também solta a pedra de cada tipo dele.',
        `<div class="mc-campos">${campo('Nível do selvagem', 'ft-g-lv', '1.000')}${marca('Loot Boost (×1,4 no bônus)', 'ft-g-boost')}${campo('Outros bônus de loot (%)', 'ft-g-extra', '0', 'title="Bônus do ranking da guild e farm de evento somam com o Loot Boost"')}${campo('Abates por hora', 'ft-g-kh', '')}</div>${saida('ft-g-s')}`,
        'O ouro é a curva (para de crescer no Nv 25.000) mais o bônus de loot (15% da curva até o 25.000; acima, cresce até igualar a curva no Nv 160.300). O Loot Boost multiplica só o bônus. Pedras: 0,2% / 0,35% / 0,5% pelo estágio.'),
      cartao('Shiny', 'Chance fixa de 1 em 24.000 por arremesso (1 em 12.000 com Secret Lure). Os bônus da Kick e da Twitch e o do Safari multiplicam por cima (+15% cada).',
        `<div class="mc-campos">${marca('Shiny Secret Lure (×2)', 'ft-s-lure')}${marca('Bônus da Kick (+15%)', 'ft-s-kick')}${marca('Bônus da Twitch (+15%)', 'ft-s-tw')}${marca('Dentro do Safari (+15%)', 'ft-s-safari')}${campo('Arremessos de bola', 'ft-s-n', '24.000')}
         <button id="ft-s-farm" class="btn" type="button" title="Usa as bolas arremessadas na aba Farm (conta que vigia)">Usar as bolas do Farm</button></div>${saida('ft-s-s')}`),
      cartao('Fragmento de Ovo Shiny', 'Cai em toda hunt de Unova para frente (nível 5.000+). 10 fragmentos fabricam o ovo.',
        `<div class="mc-campos">${selecao('Nível da hunt', 'ft-o-lv', NIVEIS_OVO.map((n, i) => [String(i), `${fmt(n)}`]))}${campo('Multiplicador de loot', 'ft-o-mult', '1', 'title="Loot Boost ×1,4 e outros bônus de loot multiplicam"')}${campo('Abates por hora', 'ft-o-kh', '')}</div>${saida('ft-o-s')}`,
        'A chance depende da hunt: 1 em 150.000 (0,000667%) na porta de Unova e +0,0000267% a cada degrau da escada, até 1 em 66.964 no Nv 160.300 (32 hunts).'),
      cartao('Raridades da Outland', 'O degrau da Outland multiplica os cinco drops raros: Bronze Boss Token, fragmentos de Chave, de Shiny Stone e de Bicicleta e o Osso do Sacrifício.',
        `<div class="mc-campos">${selecao('Outland', 'ft-ou-n', OUTLAND.map(([n, lv, x]) => [String(n - 1), `Outland ${n} (Nv ${fmt(lv)}, ×${x.toLocaleString('pt-BR')})`]))}${campo('Multiplicador de loot', 'ft-ou-mult', '1', 'title="Loot Boost ×1,4; o bônus de ranking da guild, o farm de evento e o do Raid Gigantamax somam com ele"')}${campo('Abates por hora', 'ft-ou-kh', '')}</div>${saida('ft-ou-s')}`,
        'Na Outland 1: token 1 em 10.000 abates; cada fragmento e o Osso, 1 em 250.000. O degrau multiplica depois do Loot Boost, até ×20 na Outland 40.'),
      cartao('Pontos do canal (Kick e Twitch)', 'Assistindo logado com o vídeo tocando você ganha 10 pontos a cada 5 minutos (o chat destacado sozinho não ganha nada). Na Twitch, o baú de bônus dá mais 50 a cada ~15 min (o app pega sozinho na faixa do chat). Cada resgate dá 1 hora de bônus e as horas se somam; os pacotes de 3, 5 e 10 h custam o mesmo por hora.',
        `<div class="mc-campos">${selecao('Site', 'ft-k-site', [['kick', 'Kick'], ['twitch', 'Twitch (com o baú)'], ['twitch0', 'Twitch (sem o baú)']])}${marca('Assinante na Kick (pontos em dobro)', 'ft-k-sub')}${campo('Pontos que já tenho', 'ft-k-pts', '0')}</div>${saida('ft-k-s')}`,
        'Twitch: 10 pontos a cada 5 min assistindo e baú de 50 a cada ~15 min, os valores padrão dela; o assinante ganha um multiplicador que a conta não inclui.'),
      cartao('Oferenda', 'O que pode sair da roleta pelo número de pokémon. Shiny paga em Shiny Stone do tipo dele.',
        `<div class="mc-campos">${selecao('Pokémon na roleta', 'ft-f-n', [1, 2, 3, 4, 5].map((n) => [String(n), String(n)]))}</div>${saida('ft-f-s')}`,
        'Cada pokémon vale uma casa (20% do círculo). A chance de sair pedra é pokémon ÷ 5; o resto é "Nada".'),
      cartao('Tipos e dano', 'A efetividade de um golpe nos dois tipos do alvo e o dano estimado.',
        `<div class="mc-campos">${selecao('Tipo do golpe', 'ft-d-g', TIPOS.map(([c, n]) => [c, n]))}${selecao('1º tipo do alvo', 'ft-d-1', TIPOS.map(([c, n]) => [c, n]))}${selecao('2º tipo do alvo', 'ft-d-2', [['', '—'], ...TIPOS.map(([c, n]) => [c, n])])}${marca('STAB (golpe do tipo do pokémon)', 'ft-d-stab', true)}
         ${selecao('Tipo do dia (Dias Sazonais, só na hunt)', 'ft-d-dia', [['', 'Nenhum dos dois é do tipo do dia'], ['atk', 'Só quem bate é do tipo do dia (×2)'], ['def', 'Só quem apanha é do tipo do dia (×¼)'], ['ambos', 'Os dois são do tipo do dia (×½)']])}
         ${selecao('Prey de Dano (você bate na espécie da cartela)', 'ft-d-prey', [['0', 'Nenhum'], ...PREY.map(([e, , d]) => [String(d), `${'★'.repeat(e)} +${d}%`])])}${campo('Bestiário contra os tipos do alvo (%)', 'ft-d-best', '0', 'title="A soma do Bestiário contra as tipagens do alvo (ex.: 0,75). Só nas hunts do Mapa"')}
         ${campo('Nível do atacante', 'ft-d-lv', '100')}${campo('Poder do golpe', 'ft-d-po', '100')}${campo('Ataque (ATK ou Sp.ATK)', 'ft-d-atk', '1.000')}${campo('Defesa do alvo (DEF ou Sp.DEF)', 'ft-d-def', '800')}${campo('HP do alvo', 'ft-d-hp', '')}
         ${marca('Alvo é selvagem (HP ×5)', 'ft-d-sel', true)}</div>${saida('ft-d-s')}`,
        'Efetividade pela tabela da Wiki; na hunt e no boss a vantagem é amplificada: ×2 vira ×2,5 e ×4 vira ×5,5; ×0,5 vira ×0,33. Dano = ((2×nível/5 + 2) × poder × atk/def) / 50 + 2, × STAB × efetividade × sorteio (0,85 a 1,00).'),
      cartao('Nível nas arenas', 'Acima do Nv 150 o nível conta menos nas arenas; no Showdown vale no máximo 150.',
        `<div class="mc-campos">${campo('Nível do pokémon', 'ft-e-lv', '1000')}</div>${saida('ft-e-s')}`,
        'Ginásio, PvP e campeonatos ≈ 150 × (nível ÷ 150)^0,45; Guerra de Guilds ≈ 150 × (nível ÷ 150)^0,2.'),
      cartao('Tabelas de referência', 'Casas, bicicletas, ovos, pokébolas, potências, qualidade, remédios, Outlands, Prey, Bestiário, Sacrifício, chefes, recompensas das lives, regiões e a escada de captura, como a Wiki publica (21/11/2026).',
        `<div class="mc-campos">${selecao('Tabela', 'ft-ref-t', Object.entries(TABELAS).map(([k, t]) => [k, t.tit]))}</div>${saida('ft-ref-s')}`),
    ].join('');
  }

  // ---------------- cálculos ----------------
  const por = (id, fn) => { const el = document.getElementById(id); if (el) el.innerHTML = fn(); };
  // ---- Agenda: próximas ocorrências (Brasília = UTC−3, sem horário de verão) ----
  const BRT = 3 * 3600 * 1000;
  const brt = (ano, mes, dia, h = 0, m = 0) => Date.UTC(ano, mes, dia, h, m) + BRT;   // instante em que são h:m em Brasília
  function proximos(agora) {
    const u = new Date(agora);
    const local = new Date(agora - BRT);   // "relógio de Brasília" lido com os getUTC*
    const a = local.getUTCFullYear(), m = local.getUTCMonth(), d = local.getUTCDate(), dow = local.getUTCDay();
    const prox = (...instantes) => instantes.filter((x) => x > agora).sort((x, y) => x - y)[0];
    const semanal = (diaSemana, h, min) => {
      const alvo = brt(a, m, d + ((diaSemana - dow + 7) % 7), h, min);
      return alvo > agora ? alvo : alvo + 7 * 86400000;
    };
    const lista = [
      ['Virada do dia: Passe de Batalha, alvo dos Atrasados e placar do Mini Games', prox(brt(a, m, d + 1), brt(a, m, d + 2))],
      ['Tipo do dia, cartelas do Prey e prêmio dos chefes: virada das 18:00', prox(brt(a, m, d, 18), brt(a, m, d + 1, 18))],
      ['Raid Gigantamax: fim das inscrições (segunda, 16:00)', semanal(1, 16, 0)],
      ['Raid Gigantamax: batalha (segunda, 20:00)', semanal(1, 20, 0)],
      ['Guerra de Guilds (diária, 19:00 de Brasília, simulada no servidor)', prox(Date.UTC(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate(), 22), Date.UTC(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate() + 1, 22))],
      ['Showdown: inscrições e equipe fecham (quarta, 20:00)', semanal(3, 20, 0)],
      ['Showdown: primeira rodada (quarta, 21:00)', semanal(3, 21, 0)],
      ['Virada semanal: PvP Ranqueado e Top Catch (sábado, 23:59)', semanal(6, 23, 59)],
      ['Prêmios do mês: Guild Global, Top Treinadores, Coins, Bosses e Gemas (dia 1, 00:00)', prox(brt(a, m + 1, 1), brt(a, m + 2, 1))],
      ['Campeonato Amador: fim das inscrições (fim do dia 13)', prox(brt(a, m, 14), brt(a, m + 1, 14))],
      ['Campeonato Amador: lutas (dia 15, 00:00)', prox(brt(a, m, 15), brt(a, m + 1, 15))],
      ['Campeonato Mundial: fim das inscrições (fim do dia 28)', prox(brt(a, m, 29), brt(a, m + 1, 29))],
      ['Campeonato Mundial: lutas (último dia do mês, 00:00)', prox(brt(a, m + 1, 0), brt(a, m + 2, 0))],
    ];
    return lista.sort((x, y) => x[1] - y[1]);
  }
  // lembretes da agenda: o grupo de cada evento, a antecedência e quais grupos avisar (guardado só neste computador)
  const grupoDe = (nome) => (/^(Virada do dia|Tipo do dia)/.test(nome) ? 'dia' : /^Guerra/.test(nome) ? 'guerra' : /^Showdown/.test(nome) ? 'showdown' : /^(Virada semanal|Raid)/.test(nome) ? 'semana' : 'mes');
  const CHAVE_AGENDA = 'pim-agenda-v1';
  const agendaPref = (() => {
    try {
      const s = JSON.parse(localStorage.getItem(CHAVE_AGENDA)) || {};
      const g = s.grupos && typeof s.grupos === 'object' ? s.grupos : {};
      return { antes: [0, 5, 10, 15, 30, 60].includes(s.antes) ? s.antes : 0, grupos: { guerra: g.guerra !== false, showdown: !!g.showdown, semana: !!g.semana, dia: !!g.dia, mes: !!g.mes } };
    } catch (_) { return { antes: 0, grupos: { guerra: true, showdown: false, semana: false, dia: false, mes: false } }; }
  })();
  // tabelas de referência (Wiki do PokeIdle)
  const TABELAS = {
    casas: { tit: 'Casas (XP Share)', cab: ['Casa', 'XP Share', 'Pokémon', 'Chance no sorteio'], l: [['Comum', '25%', '1', '74,5%'], ['Incomum', '40%', '1', '20,0%'], ['Rara', '75%', '1', '5,00%'], ['Mítica', '100%', '1', '0,50%'], ['Lendária', '100%', '2', '0,0050%']],
      nota: '10 Fragmentos de Chave viram uma casa sorteada. Craft: 5 Comuns → 1 Incomum; 5 Incomuns → 1 Rara (só até a Rara). Até 5 casas em uso.' },
    bikes: { tit: 'Bicicletas', cab: ['Bicicleta', 'Velocidade', 'Tempo de cada passo', 'Chance no sorteio'], l: [['Comum', '+100%', '50%', '74,5%'], ['Incomum', '+120%', '45%', '20,0%'], ['Rara', '+160%', '38%', '5,00%'], ['Mítica', '+200%', '33%', '0,50%'], ['Lendária', '+250%', '29%', '0,0050%']],
      nota: '10 Fragmentos de Bicicleta fabricam uma bicicleta sorteada. Só a equipada vale, e trocar tem espera de 5 min. Mesmo craft da Casa (5 → 1 até a Rara). A bike encurta só a caminhada: o ganho em abates é menor que a velocidade da tabela. Não vale em PvP, ginásio, guerra nem boss.' },
    ovos: { tit: 'Ovos da Chocadeira', cab: ['Ovo', 'Potência', 'Preço (Coins)', 'Choca em', 'Aquecido (Absorb Bulb)'], l: [['Mystery Egg P2', 'P2', '20.000.000', '6 h', '4,5 h'], ['Mystery Egg P3', 'P3', '120.000.000', '12 h', '9 h'], ['Mystery Egg P4', 'P4', '250.000.000', '24 h', '18 h'], ['Ovo Shiny', 'gira na roleta (sempre shiny)', 'não se compra: 10 fragmentos', '2 dias', '36 h']],
      nota: 'Até 6 chocadeiras (toda conta tem 1; cada uma a mais custa 50 diamantes). A Absorb Bulb custa 3 diamantes, acelera 25% um ovo que já está chocando e quebra quando ele abre. Nunca nasce Outland, lendário, mítico nem Mega.' },
    bolas: { tit: 'Pokébolas', cab: ['Pokébola', 'Eficiência', '1º de três', 'Meio (ou 1º de dois)', 'Última (ou não evolui)', 'Preço'],
      l: W.BOLAS.map(([n, ef, preco]) => [n, `×${ef}`, ...['primeiro', 'meio', 'ultima'].map((d) => pct(chanceCaptura(d, ef), 2)), preco]),
      nota: 'Chance no corpo caído, pelo estágio da espécie (igual em todas as regiões). Limitada entre 0,30% e 10%. O Capture Boost dobra; o Bônus da Kick soma +15%.' },
    ouro: { tit: 'Ouro por abate', cab: ['Nível do selvagem', 'Curva', 'Bônus de loot', 'Total', 'Com Loot Boost'],
      l: [1, 100, 1000, 5000, 25000, 160300].map((L) => { const o = ouroPorAbate(L), b = ouroPorAbate(L, 1.4); return [fmt(L), fmt(o.curva), `+${fmt(o.bonus)}`, fmt(o.total), fmt(b.total)]; }),
      nota: 'O loot saiu do jogo em 15/10/2026: o que ele rendia virou o bônus de loot, pago em ouro em cada abate. O que cai agora é só pedra de evolução.' },
    pedras: { tit: 'Pedras que caem', cab: ['Estágio', 'Exemplo', 'Chance de cada pedra'], l: [['1ª evolução', 'Charmander', '0,2%'], ['2ª evolução', 'Charmeleon', '0,35%'], ['3ª evolução ou quem não evolui', 'Charizard · Tauros', '0,5%']],
      nota: 'Cada pokémon solta a pedra de cada tipo dele (o Pidgey, NORMAL/FLYING, solta Sun Stone e Feather Stone). Variantes de Outland contam como forma final.' },
    recarga: { tit: 'Recarga dos golpes', cab: ['Poder do golpe', 'Recarga'], l: [['15', '10 s'], ['40', '15,9 s'], ['60', '20,6 s'], ['80', '25,3 s'], ['100', '30 s'], ['120', '31,2 s'], ['150', '33 s'], ['300', '42 s'], ['600', '60 s']],
      nota: 'Toda última evolução tem dois golpes de 600, e a Mega também; lendários, míticos e a Mega de lendário têm três (13 golpes no total). O antigo golpe de Mega, com 30 s, saiu do jogo. O Speed base com o IV de SPD tira até 7% da recarga. Investida: poder 30 a cada 2 s, sempre física.' },
    sazonais: { tit: 'Dias Sazonais', cab: ['Quem bate', 'Quem apanha', 'Dano do golpe'], l: [['da tipagem do dia', 'de outra tipagem', '×2'], ['de outra tipagem', 'da tipagem do dia', '×¼'], ['da tipagem do dia', 'da tipagem do dia', '×½'], ['de outra tipagem', 'de outra tipagem', '×1']],
      nota: 'Sorteio todo dia às 18:00 de Brasília; o tipo nunca repete o de nenhum dos 3 dias anteriores. Quem está abaixo do alvo do Boost dos Atrasados joga com o Shield do Novato: os selvagens do tipo do dia não ficam mais fortes contra ele, e os pokémon dele ganham o 2× normalmente. Vale só nas hunts do Mapa (Outland inclusive), para os seus pokémon e para os selvagens; tipo duplo conta se qualquer um for o do dia. Não vale em PvP, guerra, campeonatos, Showdown, bosses, Safari, Arena Mística nem ginásios.' },
    potencia: { tit: 'Potência (P1 a P5)', cab: ['Potência', 'Multiplicador de stats', 'Chance de nascer'], l: [['P1', '×1', '74,5%'], ['P2', '×1,05', '20%'], ['P3', '×1,10', '5%'], ['P4', '×1,25', '0,5%'], ['P5', '×2', '0,005% (1 em 20.000)']],
      nota: 'Multiplica com o shiny (×3) e o lendário (×4).' },
    qualidade: { tit: 'Qualidade', cab: ['Faixa', 'Chance'], l: [['0,8 a 0,9', '5%'], ['0,9 a 1,0', '5%'], ['1,0 a 1,1', '34%'], ['1,1 a 1,2', '20%'], ['1,2 a 1,3', '10%'], ['1,3 a 1,4', '10%'], ['1,4 a 1,5', '10%'], ['1,5 a 1,6', '5%'], ['1,6 a 1,7', 'não existe (buraco proposital)'], ['1,7 a 1,8', '0,67%'], ['1,8 (teto)', '0,29%']],
      nota: 'Entra como expoente em cada stat (0,95 em HP e Speed; 0,8 nos outros).' },
    remedios: { tit: 'Poções e revives', cab: ['Item', 'Efeito', 'Preço (Coins)'], l: [['Small Potion', '+60 HP', '50'], ['Great Potion', '+150 HP', '150'], ['Ultra Potion', '+400 HP', '400'], ['Hyper Potion', '+1.000 HP', '800'], ['Ultimate Potion', '+3.000 HP', '1.500'], ['Golden Potion', 'cura 50% do HP máximo', '2.500'], ['Revive', 'levanta com 10% do HP', '600'], ['Max Revive', 'levanta com 100% do HP', '5.000']],
      nota: 'Poções e revives se compram no Market, em quantidade ilimitada e a preço fixo.' },
    regioes: { tit: 'Regiões e nível do treinador', cab: ['Região', 'Nível mínimo do treinador'], l: [['Kanto', '1'], ['Outland', '150'], ['Johto', '200'], ['Hoenn', '500'], ['Sinnoh', '1.000'], ['Unova', '5.000'], ['Kalos', '10.000'], ['Alola', '25.000'], ['Galar', '40.000'], ['Paldea', '75.000']],
      nota: 'Como o mapa do jogo lista as regiões. O nível mínimo é para entrar; cada hunt tem o nível dela (Johto sobe de 30 em 30, do 200 ao 470). A hunt mais alta hoje pede o Nv 160.300.' },
    escada: { tit: 'Escada de captura e evolução', cab: ['Cadeia', 'Níveis (capturado nasce no teto)'], l: [['3 formas (Treecko → Grovyle → Sceptile)', '20 · 40 · 100'], ['2 formas (Makuhita → Hariyama)', '40 · 100'], ['Sem evolução (Spinda, variantes de Outland)', '100'], ['Eevee', 'evolui no Nv 80 para qualquer um dos 8 destinos']],
      nota: 'Até o Nv 100 vale o nível em que o pokémon estava caído. Evoluir para uma espécie de Hoenn em diante pede o teto do destino. Variantes de Outland não evoluem.' },
    outlands: { tit: 'As 40 Outlands', cab: ['Outland', 'Nível do treinador', 'Bônus', 'Bronze Boss Token', 'Fragmentos e Osso (cada)'],
      l: OUTLAND.map(([n, lv, x]) => [`Outland ${n}`, fmt(lv), `×${x.toLocaleString('pt-BR')}`, `1 em ${fmt(1 / (W.TOKEN_OUTLAND * x))}`, `1 em ${fmt(1 / (W.RARO_OUTLAND * x))}`]),
      nota: 'Mesmo mapa, mesmos pokémon (nível 150) em todas. O degrau multiplica, depois do Loot Boost, os cinco drops raros: Bronze Boss Token e os fragmentos de Chave, Shiny Stone e Bicicleta e o Osso do Sacrifício. XP, ouro, captura e pedras não mudam. Shiny não rola na Outland. Tabela sem bônus de loot.' },
    prey: { tit: 'Prey (cartelas do dia)', cab: ['Estrelas', 'Chance', 'Dano', 'Defensivo', 'Capture Boost', 'Spawn'],
      l: PREY.map(([e, ch, d, c, s]) => ['★'.repeat(e), ch, `+${d}%`, `−${d}%`, `+${c}%`, `+${s}`]),
      nota: 'Mochila → Prey. Até 2 cartelas (a 1ª de graça, a 2ª por 100 diamantes, para sempre), cada uma com 9 espécies de hunt; você escolhe uma, e o bônus vale só nas hunts do Mapa, contra ela, até a virada das 18:00. Roletar de novo custa 1.000.000 Coins e dobra a cada vez, por categoria e por cartela (8ª: 128.000.000). O 5★ sai, em média, 1 vez a cada 200 roletadas.' },
    bestiario: { tit: 'Bestiário', cab: ['Abates da espécie', 'Dano a mais contra a tipagem dela'], l: [['25.000', '+0,05%'], ['150.000', '+0,15%'], ['500.000', '+0,50%']],
      nota: 'Mochila → Bestiário. Por espécie vale o maior degrau; as espécies da mesma tipagem somam; a espécie de dois tipos conta nos dois; contra um alvo de dois tipos, os dois bônus somam. Os abates são os "derrotados" da Pokédex. Só nas hunts do Mapa (Outland inclusive).' },
    sacrificio: { tit: 'Sacrifício', cab: ['Nota', 'Pontos', 'Nível da barra', 'Pontos para o nível', 'Boost (+20% de XP)'],
      l: [['3,5', '10', '1', '50', '8 h'], ['3,6', '12', '2', '125', '1 dia'], ['3,7', '14', '3', '250', '2 dias e 12 h'], ['3,8', '17', '4', '500', '6 dias'], ['3,9', '20', '5', '1.000', '14 dias'],
        ['4,0', '25', '', '', ''], ['4,5', '60', '', '', ''], ['5,0', '110', '', '', ''], ['5,5', '190', '', '', ''], ['6,0', '320', '', '', ''], ['6,5', '560', '', '', ''], ['7,0+', '1.000', '', '', '']],
      nota: 'Mochila → Sacrifício. Vale o décimo de baixo da nota (3,59 vale como 3,5). Resgatar paga o maior nível alcançado e zera a barra; esperar compensa (cada nível dá mais horas por ponto). O boost soma até 30 dias guardados. O Osso do Sacrifício (Outland) vale +100 pontos. Lendários e o inicial não vão ao altar.' },
    chefes: { tit: 'Chefes por região', cab: ['Região', 'Nível', 'Fragmentos de Z-Move e TM AoE', 'Mega Stone · Mega Shiny', 'Mystic Ticket', 'Safari Ticket'],
      l: [['Kanto', 300], ['Johto', 650], ['Hoenn', 3100], ['Sinnoh', 9750], ['Unova', 22700], ['Kalos', 44050], ['Alola', 75900], ['Galar', 120350], ['Paldea', 179500]]
        .map(([r, lv], i) => [r, fmt(lv), `${fmt(0.5 * (i + 1), 2)}%`, `${fmt(0.65 * (i + 1), 2)}% · ${fmt(0.5 * (i + 1), 2)}%`, `${fmt(0.0005 * (i + 1), 4)}%`, `${fmt(0.25 * (i + 1), 2)}%`]),
      nota: 'Três chefes por região, no mesmo nível. Cada um dá um dos três prêmios (fragmentos de TM, fragmentos de Mega ou os tickets), e o prêmio gira dentro da trinca todo dia às 18:00 de Brasília. O Loot Boost não vale nos drops do chefe. Leve 5 pokémon no nível dele: com 4 o dano que você recebe é ×3; com 3, ×9.' },
    lives: { tit: 'Recompensas das lives', cab: ['Recompensa', 'Twitch (pontos)', 'Kick (pontos)', 'Efeito'], l: [['+15% XP', '300', '200', '60 min de +15% de XP'], ['+15% Capture Boost', '500', '500', '60 min de +15% na captura'], ['+15% Secret Lure', '1.000', '1.000', '60 min de +15% no shiny']],
      nota: 'Por resgate. Pacotes de 3, 5 e 10 h pelo preço da hora × horas, sem desconto. Na Twitch os pontos só caem com o vídeo tocando (10 a cada 5 min e o baú de 50); o chat destacado sozinho não ganha nada. Na Kick, 10 a cada 5 min (assinante, o dobro). Resgate sem conta vinculada no jogo é recusado e os pontos voltam.' },
  };
  function calcRef() {
    const t = TABELAS[(document.getElementById('ft-ref-t') || {}).value] || TABELAS.casas;
    por('ft-ref-s', () => `<table class="ft-tab"><thead><tr>${t.cab.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${t.l.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table><div class="lv-muted ft-nota">${t.nota}</div>`);
  }
  const agendaAvisados = new Set();
  function verificarAgenda() {
    if (!agendaPref.antes) return;
    const agora = Date.now();
    for (const [nome, quando] of proximos(agora)) {
      const falta = quando - agora;
      const chave = `${nome}@${quando}`;
      if (!agendaPref.grupos[grupoDe(nome)] || falta <= 0 || falta > agendaPref.antes * 60000 || agendaAvisados.has(chave)) continue;
      agendaAvisados.add(chave);
      const min = Math.max(1, Math.round(falta / 60000));
      if (window.api && window.api.buffAviso) window.api.buffAviso('Agenda do PokeIdle', `${nome.replace(/ \(.*\)$/, '')} em ${min} min.`).catch(() => {});
    }
  }
  function calcAgenda() {
    const agora = Date.now();
    por('ft-ag-s', () => proximos(agora).map(([nome, quando]) => {
      const falta = quando - agora;
      const dias = Math.floor(falta / 86400000), hs = Math.floor((falta % 86400000) / 3600000), mins = Math.floor((falta % 3600000) / 60000);
      const resto = dias > 0 ? `${dias} d ${hs} h` : hs > 0 ? `${hs} h ${mins} min` : `${mins} min`;
      const quandoTxt = new Date(quando).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
      return `<div class="ft-l ft-ag"><span class="lv-muted">${nome}</span><span class="ft-quando"><b>${resto}</b><small class="lv-muted">${quandoTxt}</small></span></div>`;
    }).join(''));
  }
  function calcXp() {
    const a = ler('#ft-n1'), b = ler('#ft-n2');
    por('ft-xp-s', () => {
      if (!(a >= 1) || !(b > a)) return '<span class="lv-muted">Informe um nível atual e um alvo maior.</span>';
      const ganho = Math.max(0, ler('#ft-xpn') || 0);
      const falta = xpTotal(b) - xpTotal(a) - BigInt(Math.round(ganho));
      const proximo = xpTotal(a + 1) - xpTotal(a);
      const xph = ler('#ft-xph');
      const h = xph > 0 ? bigNum(falta) / xph : NAN;
      return linhas([['XP total no nível ' + fmt(a), big(xpTotal(a))], ['XP do nível ' + fmt(a) + ' para ' + fmt(a + 1), big(proximo)],
        ['XP que falta até o nível ' + fmt(b), big(falta > 0n ? falta : 0n)], xph > 0 ? ['Tempo neste ritmo', horas(h)] : null]);
    });
  }
  function calcBonus() {
    // o XP Boost vale só para o treinador e o XP Boost Pokemon só para o pokémon; o resto vale para os dois
    let m = 1;
    if ($('#ft-b-vip').checked) m *= 1.5;
    if ($('#ft-b-guild').checked) m *= 1.1;
    // o bônus da posição no Guild Diário e o do Boss Raid se somam (TOP 3 com o boss derrubado: +8% +5%); o Raid Gigantamax multiplica à parte
    m *= 1 + (Number($('#ft-b-rank').value) + Number($('#ft-b-raid').value)) / 100;
    m *= 1 + Number($('#ft-b-gmax').value) / 100;
    if ($('#ft-b-tw').checked) m *= 1.15;
    if ($('#ft-b-kick').checked) m *= 1.15;
    if ($('#ft-b-sac').checked) m *= 1.2;
    if ($('#ft-b-atr').checked) m *= 10;
    const tr = m * ($('#ft-b-boost').checked ? 1.5 : 1), pk = m * ($('#ft-b-boostpk').checked ? 1.5 : 1);
    por('ft-bx-s', () => linhas([['Multiplicador do treinador', `×${fmt(tr, 3)}`], ['Multiplicador do pokémon', `×${fmt(pk, 3)}`],
      ['Um abate de 1.000 XP base rende', tr === pk ? `${fmt(1000 * tr, 0)} a cada um` : `${fmt(1000 * tr, 0)} ao treinador · ${fmt(1000 * pk, 0)} ao pokémon`]]));
  }
  function calcAtrasados() {
    const alvo = ler('#ft-a-alvo'), seu = ler('#ft-a-seu'), xp = ler('#ft-a-xp');
    por('ft-a-s', () => {
      if (!(alvo >= 2)) return '<span class="lv-muted">Informe o nível-alvo.</span>';
      const r = precoAtrasados(alvo, seu, xp > 0 ? BigInt(Math.round(xp)) : null);
      if (!r) return '<span class="lv-muted">Você já alcançou o alvo: o boost não é vendido.</span>';
      const nivelFrac = seu / alvo;
      return linhas([['Preço', `${big(r.preco)} 💎`], ['Do caminho em níveis', pct(nivelFrac, 1)], ['Do caminho em XP', pct(r.fracaoXp, 1)],
        ['Caminho inteiro (nível 1 ao alvo)', '1.000 💎']]);
    });
  }
  function calcTaxas() {
    const tipo = $('#ft-t-tipo').value, p = ler('#ft-t-preco'), liq = ler('#ft-t-liq'), dias = Math.max(0, Math.min(30, Math.round(ler('#ft-t-dias') || 0)));
    por('ft-t-s', () => {
      if (!(p > 0) && !(liq > 0)) return '<span class="lv-muted">Informe o preço do anúncio.</span>';
      const taxa = (v) => (tipo === 'pk-gema' ? taxaPokemonGema(v) : v * 0.15);
      const mostrar = [];
      if (p > 0) {
        if (tipo === 'amigo' && p < 1000) mostrar.push(['Aviso', 'o mínimo por envio é 1.000 Coins']);
        const t = taxa(p);
        mostrar.push(['Comissão', `${fmt(t, 2)} (${pct(t / p, 2)})`], [tipo === 'amigo' ? 'Seu amigo recebe' : 'Você recebe', fmt(p - t, 2)]);
      }
      if (liq > 0 && tipo !== 'amigo') {
        const anunciar = tipo === 'pk-gema' ? anunciarParaReceber(liq) : liq / 0.85;
        mostrar.push(['Para receber ' + fmt(liq), `anuncie por ${fmt(Math.ceil(anunciar))}`]);
      } else if (liq > 0) mostrar.push(['Para o amigo receber ' + fmt(liq), `envie ${fmt(Math.ceil(liq / 0.85))}`]);
      if (tipo === 'pk-gema' || tipo === 'coins') mostrar.push(['Pensão na feira (só pokémon)', `${fmt(dias * 100000)} Coins por ${dias} dia${dias === 1 ? '' : 's'} (100.000 por dia)`]);
      return linhas(mostrar);
    });
  }
  function calcRefino() {
    const n = Math.max(0, Math.round(ler('#ft-r-n') || 0)), m = Math.max(0, Math.round(ler('#ft-r-m') || 0));
    const lv = ler('#ft-r-lv') || 100, q = Math.min(1.8, Math.max(0.8, ler('#ft-r-q') || 1));
    const mult = Number($('#ft-r-p').value) * ($('#ft-r-sh').checked ? 3 : 1) * ($('#ft-r-lg').checked ? 4 : 1);
    const exp = Number($('#ft-r-s').value);
    por('ft-r-s-o', () => {
      if (m <= n) return '<span class="lv-muted">O refino desejado precisa ser maior que o atual.</span>';
      const custo = 500 * (m ** 3 - n ** 3);
      const prox = 500 * (3 * (n + 1) ** 2 - 3 * (n + 1) + 1);
      const ganhoPorPonto = (lv / 100) * (q ** exp) * mult;
      return linhas([[`Pedras de +${n} até +${m}`, fmt(custo)], [`Próximo degrau (+${n + 1})`, `${fmt(prox)} pedras`],
        ['Ganho de stat por +1 neste pokémon', fmt(ganhoPorPonto, 2)], ['Pedras por ponto de stat no próximo degrau', fmt(prox / Math.max(ganhoPorPonto, 1e-9), 0)]]);
    });
  }
  function calcCaptura() {
    const est = $('#ft-c-est').value, hp = Math.min(1, Math.max(0, (ler('#ft-c-hp') || 0) / 100));
    // o Prey não vale no Safari: com os dois marcados, fica só o do Safari
    const safari = $('#ft-c-safari').checked;
    const prey = safari ? 0 : Number($('#ft-c-prey').value) || 0;
    $('#ft-c-prey').disabled = safari;
    const mult = ($('#ft-c-boost').checked ? 2 : 1) * ($('#ft-c-kick').checked ? 1.15 : 1) * ($('#ft-c-tw').checked ? 1.15 : 1) * (safari ? 1.15 : 1) * (1 + prey / 100);
    por('ft-c-s', () => W.BOLAS.map(([nome, ef]) => {
      const p = chanceCaptura(est, ef, hp, mult);
      const n50 = Math.ceil(Math.log(0.5) / Math.log(1 - p));
      return `<div class="ft-l"><span class="lv-muted">${nome}</span><b>${pct(p, 2)} · média ${fmt(1 / p, 0)} arremessos · 50% em ${fmt(n50)}</b></div>`;
    }).join('') + '<div class="lv-muted ft-nota">Lendário da Arena Mística: tabela fixa por bola (0,10% a 0,50%, dobra com o Capture Boost).</div>');
  }
  function calcOuro() {
    const L = ler('#ft-g-lv'), kh = ler('#ft-g-kh');
    const mult = ($('#ft-g-boost').checked ? 1.4 : 1) + Math.max(0, ler('#ft-g-extra') || 0) / 100;
    por('ft-g-s', () => {
      if (!(L >= 1)) return '<span class="lv-muted">Informe o nível do selvagem.</span>';
      const o = ouroPorAbate(L, mult);
      return linhas([['Curva', fmt(o.curva)], ['Bônus de loot', `+${fmt(o.bonus)}${mult !== 1 ? ` × ${fmt(mult, 2)} = ${fmt(Math.round(o.bonus * mult))}` : ''}`],
        ['Ouro por abate', fmt(o.total)], kh > 0 ? ['Ouro por hora neste ritmo', fmt(o.total * kh)] : null,
        o.estimado ? ['Aviso', 'entre os Nv 25.000 e 160.300 a Wiki só dá as pontas: o bônus é interpolado'] : null]);
    });
  }
  function calcShiny() {
    const p = (1 / 24000) * ($('#ft-s-lure').checked ? 2 : 1) * ($('#ft-s-kick').checked ? 1.15 : 1) * ($('#ft-s-tw').checked ? 1.15 : 1) * ($('#ft-s-safari').checked ? 1.15 : 1);
    const n = Math.max(0, ler('#ft-s-n') || 0);
    por('ft-s-s', () => linhas([['Chance por arremesso', `1 em ${fmt(1 / p, 0)} (${pct(p, 4)})`], [`Shinies esperados em ${fmt(n)} arremessos`, fmt(n * p, 2)],
      [`Chance de ≥ 1 shiny em ${fmt(n)}`, pct(1 - (1 - p) ** n, 1)], ['Arremessos para 50% de chance', fmt(Math.ceil(Math.log(0.5) / Math.log(1 - p)))],
      ['Arremessos para 90% de chance', fmt(Math.ceil(Math.log(0.1) / Math.log(1 - p)))]]));
  }
  function calcOvo() {
    const i = Number($('#ft-o-lv').value), mult = Math.max(0.01, ler('#ft-o-mult') || 1), kh = ler('#ft-o-kh');
    const p = Math.min(1, chanceOvo(i) * mult);
    por('ft-o-s', () => linhas([['Chance por abate', `${pct(p, 5)} (1 em ${fmt(1 / p, 0)})`], ['Abates por fragmento', fmt(1 / p, 0)], ['Abates por ovo (10 fragmentos)', fmt(10 / p, 0)],
      kh > 0 ? ['Tempo por ovo neste ritmo', horas(10 / p / kh)] : null, ['Choca em', '2 dias na chocadeira, 36 h com a Absorb Bulb (nasce sempre shiny)']]));
  }
  function calcOutland() {
    const [, , x] = OUTLAND[Number($('#ft-ou-n').value)];
    const mult = Math.max(0.01, ler('#ft-ou-mult') || 1), kh = ler('#ft-ou-kh');
    const token = Math.min(1, W.TOKEN_OUTLAND * x * mult), frag = Math.min(1, W.RARO_OUTLAND * x * mult);
    por('ft-ou-s', () => linhas([['Bronze Boss Token', `${pct(token, 4)} · ~${fmt(1 / token, 0)} abates${kh > 0 ? ` · ${horas(1 / token / kh)}` : ''}`],
      ['Cada fragmento (Chave, Shiny Stone ou Bicicleta)', `${pct(frag, 5)} · ~${fmt(1 / frag, 0)} abates${kh > 0 ? ` · ${horas(1 / frag / kh)}` : ''}`],
      ['Casa, Shiny Stone ou bicicleta (10 fragmentos)', `~${fmt(10 / frag, 0)} abates${kh > 0 ? ` · ${horas(10 / frag / kh)}` : ''}`],
      ['Osso do Sacrifício (+100 pontos na barra)', `${pct(frag, 5)} · ~${fmt(1 / frag, 0)} abates${kh > 0 ? ` · ${horas(1 / frag / kh)}` : ''}`]]));
  }
  function calcKick() {
    const site = $('#ft-k-site').value;
    const porHora = site === 'kick' ? ($('#ft-k-sub').checked ? 240 : 120) : 120 + (site === 'twitch' ? 200 : 0);
    $('#ft-k-sub').disabled = site !== 'kick';
    const tenho = Math.max(0, ler('#ft-k-pts') || 0);
    // custo por hora de bônus (Wiki de 21/11/2026): o XP custa 300 na Twitch e 200 na Kick; captura 500 e Secret Lure 1.000 nas duas
    const custos = [['+15% XP', site === 'kick' ? 200 : 300], ['+15% Capture Boost', 500], ['+15% Secret Lure', 1000]];
    const tres = custos.reduce((s, [, c]) => s + c, 0);
    por('ft-k-s', () => linhas([['Pontos por hora assistindo', fmt(porHora)],
      ...custos.map(([nome, custo]) => [`${nome} (${fmt(custo)} pontos, 60 min)`,
        tenho >= custo ? `já dá (${fmt(Math.floor(tenho / custo))} resgate${Math.floor(tenho / custo) > 1 ? 's' : ''})` : `faltam ${fmt(custo - tenho)} pontos · ${horas((custo - tenho) / porHora)}`]),
      [`Para resgatar os três (${fmt(tres)} pontos) são precisos`, horas(tres / porHora)]]));
  }
  function calcOferenda() {
    const n = Number($('#ft-f-n').value);
    por('ft-f-s', () => linhas([['Chance de sair pedra', `${n * 20}%`], ['Chance de "Nada"', `${(5 - n) * 20}%`], ['Cada pokémon pinta', '20% do círculo (10% + 10% em tipo duplo)']]));
  }
  function calcDano() {
    const g = $('#ft-d-g').value, d1 = $('#ft-d-1').value, d2 = $('#ft-d-2').value;
    const dia = DIA_SAZONAL[$('#ft-d-dia').value] || 1;
    // Prey (Dano) e Bestiário multiplicam o golpe na hunt, junto com o tipo do dia (Wiki de 21/11/2026)
    const extra = (1 + (Number($('#ft-d-prey').value) || 0) / 100) * (1 + Math.max(0, ler('#ft-d-best') || 0) / 100);
    const bruta = efetividade(g, d1, d2), amp = amplificar(bruta) * dia * extra;
    const nivel = ler('#ft-d-lv'), poder = ler('#ft-d-po'), atk = ler('#ft-d-atk'), def = ler('#ft-d-def'), hp = ler('#ft-d-hp');
    const stab = $('#ft-d-stab').checked ? 1.5 : 1;
    por('ft-d-s', () => {
      const comExtra = dia !== 1 || extra !== 1;
      const linhasTipo = [['Efetividade pela tabela', `×${fmt(bruta, 2)}`], [`Na hunt${comExtra ? `, com ${[dia !== 1 ? 'o tipo do dia' : '', extra !== 1 ? 'Prey e Bestiário' : ''].filter(Boolean).join(' e ')}` : ' e no boss'} (amplificada)`, `×${fmt(amp, comExtra ? 4 : 2)}`]];
      if (!(nivel >= 1) || !(poder > 0) || !(atk > 0) || !(def > 0)) return linhas(linhasTipo);
      const base = danoBase(nivel, poder, atk, def);
      const min = base * stab * amp * 0.85, max = base * stab * amp;
      const alvoHp = hp > 0 ? hp * ($('#ft-d-sel').checked ? 5 : 1) : NAN;
      return linhas([...linhasTipo, ['Dano por golpe (mín. a máx.)', `${fmt(min, 0)} a ${fmt(max, 0)}`],
        alvoHp > 0 ? [`Golpes para derrubar (HP ${fmt(alvoHp)}${$('#ft-d-sel').checked ? ', já com ×5' : ''})`, max > 0 ? `${fmt(Math.ceil(alvoHp / max))} a ${fmt(Math.ceil(alvoHp / Math.max(min, 1e-9)))}` : 'nunca (imune)'] : null,
        ['Sem amplificação (PvP e outros modos)', `${fmt(base * stab * bruta * 0.85, 0)} a ${fmt(base * stab * bruta, 0)}`]]);
    });
  }
  function calcArena() {
    const L = Math.round(ler('#ft-e-lv') || 0);
    por('ft-e-s', () => (L >= 1 ? linhas([['Ginásio, PvP Ranqueado e campeonatos', `conta como Nv ${fmt(nivelArena(L, 0.45))}`], ['Guerra de Guilds', `conta como Nv ${fmt(nivelArena(L, 0.2))}`], ['Showdown', `luta como Nv ${Math.min(L, 150)}`]])
      : '<span class="lv-muted">Informe o nível.</span>'));
  }
  const TODOS = [calcAgenda, calcRef, calcXp, calcBonus, calcAtrasados, calcTaxas, calcRefino, calcCaptura, calcOuro, calcShiny, calcOvo, calcOutland, calcKick, calcOferenda, calcDano, calcArena];

  function iniciar() {
    montar();
    // lembretes da agenda: mostra o que está salvo e grava a cada mudança
    $('#ft-ag-antes').value = String(agendaPref.antes);
    for (const g of Object.keys(agendaPref.grupos)) $(`#ft-ag-g-${g}`).checked = agendaPref.grupos[g];
    // com os lembretes desligados, a escolha dos eventos fica guardada mas inativa
    const travarGrupos = () => { for (const g of Object.keys(agendaPref.grupos)) $(`#ft-ag-g-${g}`).disabled = agendaPref.antes === 0; };
    travarGrupos();
    $('#mc-ferr').addEventListener('change', (e) => {
      if (!e.target.id || !e.target.id.startsWith('ft-ag-')) return;
      agendaPref.antes = Number($('#ft-ag-antes').value) || 0;
      for (const g of Object.keys(agendaPref.grupos)) agendaPref.grupos[g] = $(`#ft-ag-g-${g}`).checked;
      travarGrupos();
      try { localStorage.setItem(CHAVE_AGENDA, JSON.stringify(agendaPref)); } catch (_) { /* sem espaço */ }
      verificarAgenda();
    });
    $('#mc-ferr').addEventListener('input', () => TODOS.forEach((f) => f()));
    $('#mc-ferr').addEventListener('change', () => TODOS.forEach((f) => f()));
    $('#ft-xph-farm').addEventListener('click', () => {
      const c = M.contaAtiva();
      const t = c >= 0 && M.farmTaxas ? M.farmTaxas(c) : null;
      if (t && t.xpT > 0) { $('#ft-xph').value = String(t.xpT); calcXp(); } else $('#ft-xp-s').insertAdjacentHTML('beforeend', '<div class="lv-muted ft-nota">O Farm ainda não mediu XP desta conta (precisa de pelo menos 1 minuto caçando).</div>');
    });
    $('#ft-s-farm').addEventListener('click', () => {
      const c = M.contaAtiva();
      const t = c >= 0 && M.farmTaxas ? M.farmTaxas(c) : null;
      if (t && t.bolas > 0) { $('#ft-s-n').value = String(t.bolas); calcShiny(); }
    });
    TODOS.forEach((f) => f());
  }
  M.aoAbrir('ferr', () => TODOS.forEach((f) => f()));
  setInterval(() => { if (document.getElementById('views').dataset.view === 'mercado' && !document.querySelector('.mc-aba[data-aba="ferr"]').hidden) calcAgenda(); }, 30000);
  setInterval(verificarAgenda, 30000);   // os lembretes valem mesmo com a aba fechada
  // para os testes e para outras seções
  M.formulas = { xpTotal, precoAtrasados, taxaPokemonGema, anunciarParaReceber, chanceCaptura, chanceOvo, nivelArena, efetividade, amplificar, danoBase };
  iniciar();
})();
