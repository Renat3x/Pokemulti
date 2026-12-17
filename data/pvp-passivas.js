// Passivas do PvP (Wiki do PokeIdle, 12/12/2026, e shared/pvp-passivas.mjs do jogo): 18 passivas, uma por tipo, numa lista fixa de
// espécies de BST até 500. Valem no Treinamento e no Amistoso desde o lançamento e no Ranqueado, nos torneios e no Ginásio a partir de
// 29/11/2026, 00:00 de Brasília (o Mundial de 30/11 fica sem passiva).
// A lista daqui é a reserva, com os nomes como a Wiki escreve. Quando uma conta lê o catálogo do jogo (window.__pimPvpCatalogo), vale a
// passiva que o jogo dá a cada espécie (usarJogo): o jogo muda a lista quando muda o moveset, e o app acompanha sem atualizar.
window.PVP_PASSIVAS = (() => {
  const P = {
    rocky: { ic: '⛰️', nome: 'Rocky Helmet', tipo: 'rock', quando: 'reforço', efeito: 'Devolve a quem bate nele 20% do dano de cada ataque (golpe, Z-Move e Investida), a luta toda. Não devolve dano de passiva nem o golpe de um aliado confuso.' },
    rain: { ic: '🌧️', nome: 'Rain Dance', tipo: 'water', quando: 'reforço', efeito: '+20% de dano e recarga 10% mais rápida para ele e os aliados de BST até 500 que não sejam nem tenham mega, a luta toda, mesmo depois de ele cair. Duas não somam.' },
    swarm: { ic: '🐝', nome: 'Swarm', tipo: 'bug', quando: 'reforço', efeito: '+35% de dano, mais 5% por outro Inseto no time (contados no começo), até +50%, a luta toda. Só nele.' },
    intim: { ic: '🐉', nome: 'Intimidate', tipo: 'dragon', quando: 'reforço', efeito: 'O time inteiro toma 10% menos dano dos ataques inimigos (golpe, Z-Move e Investida), a luta toda, mesmo depois de ele cair. Só vale se ele for o único Dragão do time (megas contam).' },
    iron: { ic: '🔩', nome: 'Iron Defense', tipo: 'steel', quando: 'reforço', efeito: '+35% de DEF e SP.DEF, a luta toda.' },
    burn: { ic: '🔥', nome: 'Burn', tipo: 'fire', quando: 'ciclo', efeito: 'O alvo perde 4% do HP máximo por segundo durante 5 s (20%). Pega em qualquer tipo; outro Burn só renova o prazo.' },
    poison: { ic: '☠️', nome: 'Poison', tipo: 'poison', quando: 'ciclo', efeito: 'O alvo perde 1,5% do HP máximo por segundo durante 12 s (18%). Pega em qualquer tipo, até Veneno e Aço; outro Poison só renova o prazo.' },
    freeze: { ic: '❄️', nome: 'Freeze', tipo: 'ice', quando: 'ciclo', efeito: 'Por 2,5 s o alvo não ataca nem anda, as recargas dele param e ele toma 20% a mais de dano de todo ataque.' },
    para: { ic: '🌩️', nome: 'Paralyze', tipo: 'electric', quando: 'ciclo', efeito: 'Recargas do alvo atrasam 3 s; por 12 s ficam 30% mais lentas e cada ataque (Z-Move e Investida inclusive) tem 25% de chance de falhar. Já paralisado, só renova os 12 s.' },
    leech: { ic: '🌱', nome: 'Leech Seed', tipo: 'grass', quando: 'ciclo', efeito: 'Drena 1,5% do HP máximo do alvo por segundo por 10 s e cura quem plantou no mesmo tanto, até 15% do HP dele por semente.' },
    dig: { ic: '🕳️', nome: 'Dig', tipo: 'ground', quando: 'ciclo', efeito: 'Desvia do próximo golpe de 600 que receber (o Z-Move não; golpe menor acerta).' },
    conf: { ic: '💫', nome: 'Confusion', tipo: 'psychic', quando: 'ciclo', efeito: 'O próximo golpe de até 600 do alvo acerta o aliado mais perto dele (sozinho, ele mesmo); o dano e o abate contam para quem confundiu.' },
    fear: { ic: '👻', nome: 'Fear', tipo: 'ghost', quando: 'ciclo', efeito: 'Por 4 s o alvo recua uma casa por vez, sem atacar, com as recargas paradas.' },
    smash: { ic: '👊', nome: 'Rock Smash', tipo: 'fighting', quando: 'ciclo', efeito: 'O alvo perde 20% da DEF e da SP.DEF por 15 s — o time inteiro aproveita.' },
    whirl: { ic: '🌪️', nome: 'Whirlwind', tipo: 'flying', quando: 'ciclo', efeito: 'Empurra o alvo para o fundo do lado dele, na mesma coluna, e causa 15% do HP máximo.' },
    assur: { ic: '🌑', nome: 'Assurance', tipo: 'dark', quando: 'ciclo', efeito: 'Causa 25% do HP máximo do alvo mais 25% do HP que falta a ele.' },
    charm: { ic: '💗', nome: 'Charm', tipo: 'fairy', quando: 'ciclo', efeito: 'Puxa o inimigo mais longe para a casa livre mais à frente do lado dele (a mais perto de quem usou) e causa 10% do HP máximo.' },
    recover: { ic: '💚', nome: 'Recover', tipo: 'normal', quando: 'cura', efeito: 'Quando alguém do time de BST até 500 (sem ser nem ter mega) chega a 50% do HP, cura 20% do HP máximo do mais ferido de BST até 500 sem mega (ele incluso). Volta depois de um ciclo; dois Recover curam duas vezes.' },
  };
  const LISTA = {
    rocky: 'Alolan Golem, Armaldo, Bastiodon, Carbink, Cradily, Garganacl, Golem, Hard Golem, Kabutops, Klawf, Lunatone, Lycanroc, Lycanroc Dusk, Lycanroc Midnight, Minior, Minior Core, Omastar, Rampardos, Solrock, Stonjourner, Sudowoodo',
    rain: 'Alomomola, Araquanid, Azumarill, Barraskewda, Brave Mantine, Bruxish, Carracosta, Castform Rainy, Clawitzer, Corsola, Crawdaunt, Dewgong, Drednaw, Floatzel, Freezing Dewgong, Gastrodon, Golduck, Gorebyss, Huntail, Jellicent, Kingler, Lanturn, Ludicolo, Lumineon, Luvdisc, Mantine, Octillery, Palafin, Pelipper, Politoed, Pyukumuku, Quagsire, Qwilfish, Relicanth, Seaking, Simipour, Slowking, Swanna, Veluza, Wailord, Whiscash, Wishiwashi, Wugtrio',
    swarm: 'Accelgor, Ariados, Beautifly, Butterfree, Crustle, Durant, Dustox, Escavalier, Forretress, Galvantula, Illumise, Kleavor, Kricketune, Leavanny, Ledian, Lokix, Masquerain, Mothim, Ninjask, Parasect, Rabsca, Ribombee, Shedinja, Spidops, Venomoth, Vespiquen, Vikavolt, Vivillon, Volbeat, Wormadam, Wormadam Sandy, Wormadam Trash',
    intim: 'Druddigon',
    iron: 'Aegislash, Aegislash Blade, Bronzong, Copperajah, Klefki, Orthworm, Perrserker, Revavroom',
    burn: 'Alolan Marowak, Castform Sunny, Darmanitan, Heatmor, Magcargo, Magma Magcargo, Oricorio, Rapidash, Simisear, Torkoal, Turtonator',
    poison: 'Alolan Muk, Arbok, Clodsire, Drapion, Galarian Slowbro, Galarian Slowking, Galarian Weezing, Garbodor, Grafaiai, Muk, Salazzle, Seviper, Skuntank, Swalot, Toxapex, Toxic Toxicroak, Toxicroak, Weezing',
    freeze: 'Alolan Sandslash, Castform Snowy, Delibird, Eiscue, Frosmoth, Galarian Darmanitan, Jynx, Psy Jynx',
    para: 'Alolan Raichu, Bellibolt, Boltund, Dedenne, Electrode, Emolga, Heliolisk, Hisuian Electrode, Kilowattrel, Minun, Morpeko, Oricorio Pom-Pom, Pachirisu, Pawmot, Pincurchin, Plusle, Rotom, Togedemaru, Zebstrika',
    leech: 'Amoonguss, Appletun, Bellossom, Brambleghast, Breloom, Cacturne, Carnivine, Cherrim, Eldegoss, Ferrothorn, Flapple, Furious Whimsicott, Hisuian Lilligant, Jumpluff, Lilligant, Lurantis, Maractus, Shiftry, Shiinotic, Simisage, Sunflora, Tropius, Vileplume, Whimsicott',
    dig: 'Alolan Dugtrio, Ancient Marowak, Claydol, Donphan, Dugtrio, Furious Sandslash, Galarian Stunfisk, Marowak, Mudsdale, Roll Donphan, Runerigus, Sandslash, Stunfisk',
    conf: 'Ancient Hypno, Ancient Xatu, Beheeyem, Espathra, Galarian Rapidash, Gothitelle, Grumpig, Hypno, Indeedee, Mr. Mime, Musharna, Oricorio Pa\'u, Reuniclus, Sigilyph, Swoobat, Unown, Wobbuffet, Xatu',
    fear: 'Banshee Mismagius, Cofagrigus, Drifblim, Gourgeist, Houndstone, Mimikyu, Mismagius, Oricorio Sensu, Palossand, Spiritomb, Trevenant',
    smash: 'Grapploct, Hariyama, Hitmonchan, Hitmonlee, Hitmontop, Paldean Tauros, Paldean Tauros Aqua, Paldean Tauros Blaze, Pangoro, Passimian, Sawk, Taekwondo Hitmonchan, Taekwondo Hitmonlee, Taekwondo Hitmontop, Throh',
    whirl: 'Bombirdier, Brave Noctowl, Chatot, Corviknight, Cramorant, Dodrio, Farfetchd, Fearow, Flamigo, Noctowl, Squawkabilly, Swellow, Talonflame, Toucannon, Unfezant',
    assur: 'Alolan Persian, Alolan Raticate, Liepard, Mightyena, Thievul',
    charm: 'Alcremie, Ancient Granbull, Aromatisse, Comfey, Dachsbun, Granbull, Slurpuff',
    recover: 'Ambipom, Bewear, Bibarel, Bouffalant, Castform, Cinccino, Delcatty, Diggersby, Ditto, Dubwool, Exploud, Furfrou, Furious Wigglytuff, Furret, Greedent, Gumshoos, Kecleon, Komala, Linoone, Maushold, Milch-Miltank, Miltank, Oinkologne, Oranguru, Persian, Purugly, Raticate, Sawsbuck, Smeargle, Spinda, Stoutland, Tauros, Watchog, Wigglytuff, Zangoose',
  };
  // os ids do jogo (shared/pvp-passivas.mjs) -> os do app
  const DO_JOGO = { rocky_helmet: 'rocky', rain_dance: 'rain', swarm: 'swarm', intimidate: 'intim', iron_defense: 'iron', burn: 'burn', poison: 'poison', freeze: 'freeze', paralyze: 'para', leech_seed: 'leech', dig: 'dig', confusion: 'conf', fear: 'fear', rock_smash: 'smash', whirlwind: 'whirl', assurance: 'assur', charm: 'charm', recover: 'recover' };
  const chave = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const POR_NOME = new Map();
  for (const [k, txt] of Object.entries(LISTA)) for (const n of txt.split(', ')) POR_NOME.set(chave(n), k);
  // a lista do jogo, quando uma conta já leu o catálogo: nome -> id do app, ou '' (a espécie não tem passiva)
  const JOGO = new Map();
  const usarJogo = (pares) => {
    JOGO.clear();
    for (const [nome, id] of pares || []) { const k = chave(nome); if (k) JOGO.set(k, DO_JOGO[id] || ''); }
  };
  const VALE_DESDE = Date.UTC(2026, 10, 29, 3, 0);   // 29/11/2026 00:00 de Brasília
  const de = (nome) => {
    const c = chave(nome);
    const k = JOGO.size && JOGO.has(c) ? JOGO.get(c) : POR_NOME.get(c);
    return k ? { id: k, ...P[k] } : null;
  };
  return { P, POR_NOME, VALE_DESDE, chave, de, usarJogo, DO_JOGO, doJogo: () => JOGO.size > 0 };
})();
