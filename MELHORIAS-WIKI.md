# Melhorias possíveis a partir da Wiki do PokeIdle

Leitura completa da Wiki (números do servidor em 17/10/2026) cruzada com o que o app calcula e mostra. Legenda:
✅ feito agora · 🔎 conferido, já estava certo · 💡 sugestão (ainda não feita) · ⛔ bloqueado/decisão do usuário.

## 1. Cálculos conferidos contra a Wiki

| Item | Wiki | App | Resultado |
| --- | --- | --- | --- |
| Stat | `(base + 2·IV) × nível/100 × q^expoente × bônus`; expoente 0,95 (HP, Speed) e 0,8 (os outros) | `calcStats` | 🔎 igual |
| Potência | P1 ×1 · P2 ×1,05 · P3 ×1,10 · P4 ×1,25 · P5 ×2; chances 74,5 / 20 / 5 / 0,5 / 0,005% | `POT` e a tabela de chances | 🔎 igual |
| Shiny / lendário | ×3 / ×4, multiplicam com a potência | `calcStats` | 🔎 igual |
| Qualidade | 10 faixas (buraco entre 1,6 e 1,7, teto 1,8 com 0,29%) e rótulos Fraca … Lendária | `QBANDS`, `qualTier` | 🔎 igual |
| HP de combate | `máx(24, arred(hp × 12))` | chip "HP de combate" | 🔎 igual |
| Refino | `500 × N³` pedras no total | chip de refino | 🔎 igual |
| Nota | 0 = pior nascimento da espécie, 10 = P5 + shiny + IV máximo; evoluir sobe ≥ 0,1 | modelo calibrado (`calculator-acervo.js`) | 🔎 estrutura igual. A "linear" que a Wiki descreve erraria ~3 pontos nas 7 fichas oficiais embutidas; o modelo calibrado erra 0,05. Mantido |
| Curva de XP | `arred(50/3 × (L³ − 6L² + 17L − 12))` | Ferramentas | ✅ igual em todos os níveis da tabela, até 16.665.666.694.999.802 (a conta tem de ser em ponto flutuante, como no jogo) |
| Boost dos Atrasados | `1000 × (XP alvo − seu XP) ÷ XP alvo`, mínimo 50; alvo nv 950 em 25/10 | Ferramentas | ✅ 712 → 580 💎, como a tabela |
| Taxa do Mercado | 15% em Ouro e em item/diamante; pokémon em Gema 13% até 500, 10% até 5.000, 7,5% acima, por faixa | Ferramentas e "Meus anúncios" | ✅ 10.000 Gemas → recebe 9.110 |
| Captura | `0,0075 × (bola ÷ fator do estágio) × (1,4 − HP)`, fator 2,87 / 3,57 / 4,47, entre 0,30% e 10% (Wiki de 25/10) | Ferramentas, Hunts e calculadora | ✅ Beast 2,93 / 2,35 / 1,88%; Ultra 1,46 / 1,18 / 0,94% (a Wiki arredonda o meio para 1,17) |
| Ovo Shiny | 0,00375% + 0,00015% por degrau das 30 hunts de Unova em diante | Ferramentas | ✅ bate com a tabela (0,00375% a 0,0081%) |
| Nível nas arenas | inteiro até 150, comprimido acima | Ferramentas e calculadora | ✅ expoente 0,45 reproduz 352 / 578 / 993 (ginásio) e 171 / 205 (campeonatos); 0,2 reproduz 219 / 273 / 347 (guerra) |
| Tabela de tipos e amplificação da hunt | ×2 → ×2,5; ×4 → ×5,5; ×0,5 → ×0,33; ×0,25 → ×0,167 | Ferramentas (Tipos e dano) | ✅ as 324 células da Wiki |
| Recarga de golpes | Speed base + IV de SPD (até 7%), Investida −0,01 s/IV | calculadora | ✅ Jolteon IV 24 → 57,2 s, como na Wiki |

## 2. Ajustes feitos nesta rodada

**Calculadora "Nasceu bom?"**
- ✅ "Top %" do IV agora é medido **entre shinies** (que rerolam até soma > 110) e **entre lendários da arena** (soma ≥ 120). Antes comparava com todos os pokémon e exagerava a raridade.
- ✅ Aviso de **dados impossíveis**: qualidade entre 1,6 e 1,7, shiny com soma de IV ≤ 110, lendário abaixo do piso da arena.
- ✅ Linha **🛒 Mercado**: passa na faixa mínima (nível 50+ e nota 3,5+)? Shiny, P5 e lendário entram em qualquer nível; shiny só se vende em Gemas.
- ✅ Acima do Nv 150: com que nível ele luta no **ginásio/PvP/campeonatos**, na **Guerra de Guilds** e no **Showdown**, com a soma de stats em cada um.
- ✅ **Recarga do golpe de 600**, da **Investida** e do **intervalo entre golpes** pelo Speed base e pelo IV de SPD.

**Mercado**
- ✅ Meta de **pokémon shiny em Coins** é recusada (shiny só se vende em Gemas: nunca haveria oferta).
- ✅ Alerta de oferta **retida** mostra "libera em X s" e avisa de novo quando a compra abre (anúncio novo fica 2 min retido; quem pede nos 3 s da liberação entra num sorteio igual para todos, então velocidade não ajuda).
- ✅ O monitor passa a pedir ao servidor os **filtros** das metas (espécie, só shiny, só P5), para a oferta não ficar numa página que a consulta não lê.
- ✅ Recusas do servidor ("Devagar!" etc.) aparecem no estado do monitor.
- ✅ **Catálogo** mostra itens novos do jogo (ex.: tickets, fragmentos de Mega) pelo nome que o próprio jogo informa; categoria "Outros".
- ✅ **Diamantes**: o preço é por diamante e dá para comprar uma fatia do lote (texto corrigido).
- ✅ **Meus anúncios**: quanto você recebe depois da comissão e aviso de oferta mais barata.
- ✅ **Hunts**: campo "Meu nível de treinador", cadeado nas hunts bloqueadas (nível da hunt e mínimo da região), filtro "Só liberadas".
- ✅ **Chefes**: cinco drops (peça de TM, Mega Stone, Mega Shiny, Mystic Ticket, Safari Ticket) com a chance certa de cada par, margem com Wilson-Hilferty, tokens necessários e abates na Outland escolhida (com Loot Boost).
- ✅ **Ferramentas** (nova seção, 14 calculadoras): agenda do jogo, nível e XP, bônus de XP, Boost dos Atrasados, taxas, refino, captura, shiny, Ovo Shiny, raridades da Outland, pontos da Kick, oferenda, tipos e dano, nível nas arenas.

## 3. Situações de melhoria ainda abertas

**Calculadora**
1. ✅ **Nível de captura e de evolução** por espécie (cadeia de 3: 20/40/100; de 2: 40/100; Eevee Nv 80; bebês; Outland não evolui). Os dados de evolução já estão no app (`data/evolution.js`).
2. ✅ **Starter**: piso de qualidade ≥ 1,30, soma de IV > 140 e nenhum IV < 16. Avisar "parece starter" evita avaliar com régua errada.
3. ⛔ **Poder ⚔** (`nível × 10 × score`) e **Poder no PvE/PvP**: precisam da normalização exata do score; falta ficha oficial com ⚔ para calibrar.
4. ✅ **Onde refinar**: comparar o ganho de stat por pedra (HP usa expoente 0,95; ATK/DEF/Sp. 0,8) dentro da própria ficha.
5. ⛔ **Valor de venda ao NPC**: `valorBase × (1 + nível/50) × qualidade × (10 se shiny)`; falta o valorBase por espécie.
6. ⛔ **Comparar com duelo 1×1**: tabela de tipos, fórmula de dano e recarga já existem nas Ferramentas; falta a lista de golpes por espécie.
7. ✅ **Mega e Z-Move/TM AoE**: a nota ignora os dois; a calculadora poderia dizer isso na linha de nota.

**Mercado e monitor**
8. ⛔ **Auto-compra, compra, venda, cancelamento e oferenda em lote**: o sistema bloqueou esse código e o usuário decide. Pontos novos da Wiki: os Termos **permitem** automação; o servidor segura rajadas por conta; o sorteio da liberação torna a velocidade irrelevante (menos motivo para auto-compra). A oferenda automática do jogo ("Auto Selecionar", "Oferendar tudo") já protege time de PvP, Coleção, vitrine, shiny, P5 e quem segura item.
9. ✅ **Histórico de menor preço** por item (guardado localmente a cada consulta): mínimo de 7 dias, mediana, gráfico e marca de queda forte no Catálogo.
10. ✅ **Preço sugerido** ao anunciar: rápido (1% abaixo do menor) e de mercado (mediana de 7 dias do histórico local), com valor líquido. Não usa a média vendida do jogo (não lida).
11. ✅ **Pensão da feira**: lembrete antes de o pokémon voltar ao Depot (100.000 Coins por dia, até 30).
12. ✅ **Mega Stones e fragmentos** no Catálogo, lidos da lista do jogo (`mega.pedras` no welcome), em categoria própria. Não há lista fixa embutida: o servidor é quem define os ids.

**Farm**
13. ✅ **Nocautes** e o custo de XP (10% do XP do nível; zero com o Boost dos Atrasados).
14. ✅ **Custos e lucro líquido** (bolas, poções e revives gastos, ao preço do Market): dá para medir pela variação da bolsa do estado do jogo.
15. ✅ **Drops raros por hora** (token, fragmentos, tickets) cruzados com as Ferramentas: "quanto falta para o ovo/casa/bike".
16. ✅ **Normalizar XP/h pelos bônus ativos** (VIP, boosts, Twitch, Kick, guild) para comparar sessões.
17. ✅ **Hunt Analyser local**: XP/h e Coins/h de cada hunt com os seus bônus e o seu ritmo de abates.

**App em geral**
18. ✅ **Modo Economia do jogo** ligado nas contas em segundo plano: desliga a cena e reduz CPU/RAM de cada webview (a opção é por navegador/partição; falta achar onde o jogo guarda a escolha).
19. ✅ **Sessão única**: abrir a conta em outro lugar pausa a sessão do app ("Conta aberta em outro lugar"). Detectar e avisar.
20. ✅ **Versão do jogo** (lida do próprio `app.js?v=` da página, sem rede) em Ajustes, para saber quando o jogo mudou e as consultas podem ter parado.
21. ✅ **Base de hunts defasada**: a foto da extensão tem só 5 hunts de Hoenn e Kalos a partir do nível 1.000 (a Wiki diz 10.000). Trocar por dados lidos do próprio jogo ou da extensão /hunt de Liang.
22. ✅ **Tabelas de referência** embutidas (casas, bicicletas, ovos, bolas, potências, outlands).
23. ✅ **Lembretes** da agenda (notificação do Windows minutos antes da guerra, do Showdown e da virada semanal).
24. ✅ **Lives**: o bônus da Twitch soma 2,5% por live aberta e a lista oficial é conferida a cada minuto; o painel poderia dizer há quanto tempo a conta aparece na lista.

## 4. Regras do jogo úteis para quem usa o app
- Shiny só se vende em **Gemas**; pokémon à venda precisa de nível 50+ e nota 3,5+ (exceto shiny, P5, lendário).
- Um anúncio por item; 30 min de espera para anunciar o mesmo item de novo; até 20 anúncios.
- Anúncio novo fica 2 min retido; nos 3 s da liberação todos os pedidos entram num sorteio igual.
- Comissão sai do vendedor; "enviar Coins" queima 15% (mínimo 1.000).
- Desmaiar custa 10% do XP do nível (não custa nada com o Boost dos Atrasados).
- A Gema nunca é dada de graça; diamante de brinde não se vende no Mercado.

## 5. Rodada de implementação (todas as sugestões possíveis)
- ✅ 1, 2, 4 e 7 na calculadora (reformulada: critérios por prioridade, grupos "Em combate", captura/evolução, onde refinar, ícones iguais aos da barra principal).
- ✅ 11, 13 a 17 no Mercado/Farm; 18 a 20 em Ajustes > Contas e jogo; 21 (nível e região lidos do jogo; a base de XP, drops e tipos continua a da extensão); 22 e 23 em Ferramentas; 24 no painel de bônus das Lives.
- ⛔ 3 (poder ⚔) e 5 (valor de venda ao NPC): faltam a normalização do score (0–1) e o valor base de cada espécie; sem esses números qualquer conta seria inventada. 6 (duelo 1×1): falta a lista de golpes de cada espécie. 8 continua bloqueado por decisão do usuário.
## 6. Rodada de 25/10/2026 (Wiki nova)

Context7 não tem documentação do PokeIdle (é um jogo, não uma biblioteca); a fonte foi a Wiki colada pelo usuário.

**O que mudou na Wiki e foi ajustado no app** (regras comuns em `wiki-regras.js`, usado pelo Guia e pela calculadora):
- ✅ **Captura** passou a depender do estágio na cadeia de evolução (fator 2,87 / 3,57 / 4,47), não do preço da espécie. Ferramentas, tabela de pokébolas, Hunts (captura com Beast Ball em cada hunt) e calculadora.
- ✅ **Loot saiu do jogo (15/10)**: o ouro do abate é curva + bônus de loot. A curva `36 × nível^0,600666` reproduz os cinco pontos da tabela; entre os Nv 25.000 e 160.300 o bônus é interpolado (a Wiki só dá as pontas). O Loot Boost multiplica só o bônus. As Hunts usam esse ouro no lugar do da base antiga e mostram as **pedras** que caem (0,2% / 0,35% / 0,5% pelo estágio) no lugar dos drops antigos. Nova calculadora "Ouro por abate".
- ✅ **Outlands**: níveis 150 / 1.000 / 2.000 / 4.000 / 8.000 / 16.000 / 24.000 / 36.000.
- ✅ **Regiões**: Kanto 1, Outland 150, Johto 200, Hoenn 500, Sinnoh 1.000, Unova 5.000, Kalos 10.000, Alola 25.000, Galar 40.000, Paldea 75.000 (cadeado das Hunts e tabela).
- ✅ **Mystery Eggs**: 20M / 120M / 250M Coins, 6 / 12 / 24 h (4,5 / 9 / 18 h aquecido).
- ✅ **Dias Sazonais**: o tipo do dia bate ×2, apanha ×¼, ×½ entre dois do tipo; só na hunt. Na calculadora de dano e numa tabela nova.
- ✅ Tabelas novas: ouro por abate, pedras que caem, recarga dos golpes por poder, Dias Sazonais.
- ✅ Lendário/Mítico marcado sozinho na calculadora pela lista dos 110 da Arena Mística.
- 🔎 Conferidos e iguais: chefes (25, com as chances por par), stats, potência, qualidade, nota, refino, curva de XP, taxas, Ovo Shiny, Kick, Twitch, nível nas arenas, Speed e recarga.

**Calculadora: PvE × PvP** (`calculator-uso.js`)
- PvE (hunt e boss): derrubar rápido pesa mais (ataque^0,9 × resistência^0,1 × ritmo dos golpes); o nível conta inteiro; tipos em que o STAB bate super efetivo (×2,5 na hunt), lado do ataque, líder de ginásio e Dias Sazonais.
- PvP (ranqueado, ginásio, campeonatos, Showdown): dano por segundo × HP efetivo, como a Wiki diz que o pódio do ginásio mede; nível comprimido acima de 150; defesa por tipo sem amplificação; recarga pelo Speed e IV de SPD; onde pode entrar (Amador e Showdown barram shiny, P5 e lendário; Showdown também Outland, Z-Move e TM AoE).
- A régua: percentil contra os pokémon em forma final como a captura os entrega (16 nascimentos sorteados por espécie pelas chances da Wiki, semente fixa). Ótimo ≥ 97% · Bom ≥ 85% · Serve ≥ 55%.
- ⛔ Continua de fora: golpes reais de cada espécie, Z-Move, TM AoE e o ⚔ exato (falta a normalização do score).

## 7. Rodada de 30/10/2026 (Wiki nova)

**O que mudou na Wiki e foi ajustado no app:**
- ✅ **Diamante não se vende mais** no Mercado da Comunidade (desde 27/10): saíram a aba Diamantes, a categoria e o item "Diamantes" do Catálogo e a consulta de ofertas de diamante. Nas Taxas, "Item ou diamante em Gemas" virou "Item em Gemas".
- ✅ **Ovo Shiny**: escada de 32 hunts (as de Alola, Galar e Paldea mudaram de nível), 0,00125% na porta e +0,00005% por degrau (antes 0,00375% e +0,00015%); choca em **2 dias** (36 h aquecido), não mais 7.
- ✅ **Boost dos Atrasados**: alvo de exemplo nv 975 (731 → 580 💎, como a tabela).
- ✅ **Starter**: não é mais sorteado com piso; todo inicial nasce com qualidade 1,6 e IV 27 nos seis stats. A calculadora reconhece por esses números.
- ✅ **Golpes**: o golpe de Mega de 30 s saiu; a Mega fica com dois golpes de 600 (três na Mega de lendário) e os lendários com três, não quatro.
- ✅ **Dias Sazonais**: sorteio às 18:00 de Brasília (era 00:00). Entrou na Agenda.
- ✅ **Boost do Sacrifício** (+20%) no cálculo de bônus de XP; **Top Gemas** e **Mini Games** na Agenda.
- ✅ **Hunts e chefes**: filtro por região no lugar do de nível (520 das 744 hunts caíam em "Mais de 100"); Mystic Ticket com as casas certas (0,0005% em vez de 0,001%); aviso da penalidade de equipe (×3 / ×9 / ×81) e de que o Loot Boost não vale nos drops do chefe; "bosses diários" e "Entradas diárias" saíram (o jogo não tem limite diário).
- ✅ **Farm**: o cartão "Nocautes" contava cada pokémon desmaiado e dizia que cada um custa 10% do XP; pela Wiki só o time inteiro caído custa. Virou "Pokémon desmaiados", com o XP perdido de verdade. Peças de TM (Z-Move e AoE) entram nos drops raros com o "faltam X para…"; nomes dos fragmentos em português, como na Wiki.
- ✅ **Altar de oferendas**: aviso quando um lendário ou mítico fora da Coleção entraria nas roletas (a Wiki avisa que a Oferenda automática pode pegá-lo). Conferidos e iguais: corte pela nota do Auto Coleção, proteções (shiny, P5, Coleção, vitrine, item segurado, equipe), desempate, 5 por giro até 50 giros, 20% por pokémon com tipo duplo dividido pela pedra.
- ✅ **Fórmulas**: o Bônus de XP separa o XP Boost (só treinador) do XP Boost Pokemon (só pokémon) e mostra os dois multiplicadores; listas em cima e interruptores agrupados embaixo. Exemplos da Wiki conferidos em todos os cartões (XP 2.900 e 475.400, taxa 9.110, refino 62.500 e 45.500, ouro 38.043 no Nv 160.300, arenas 171 / 205 / 352 / 578 / 993 e 219 / 273 / 347, Outland 8 ~250 abates por token). Única diferença: a Ultra Ball no meio da cadeia dá 1,18% pela fórmula; a Wiki mostra 1,17%.
- ✅ **Catálogo**: saíram 40 itens que o Mercado da Comunidade não aceita (18 Shiny Stones prontas, 19 discos de Z-Move e AoE prontos, Beast Ball e as duas Caixas de Fundador) e entraram os fragmentos de Mega Stone, Mega Shiny Stone e Ovo Shiny. Dos nomes que o jogo envia, só entram fragmentos, tokens e tickets (Mega Stone pronta fica de fora). Categorias: Pedras, Peças de TM, Fragmentos/tokens/tickets, Casas, Bicicletas, Outros.
- ✅ **Meus anúncios**: contador dos limites da Wiki (20 anúncios abertos, 10 de pokémon); "retido, libera em" nos 2 minutos de retenção; anúncio vendido ou encerrado não aparece nem dispara aviso de pensão; nota sobre a mudança de preço a cada 30 minutos. Comissão conferida: 10.000 Gemas → 9.110; 1.500 → 1.335; item em Coins, 85%.
- ✅ **Metas e avisos**: meta antiga de item que não vai mais à vitrine (Diamantes, Beast Ball, Shiny Stone e discos prontos, Caixas de Fundador) aparece com o nome, apagada, sem interruptor e com o aviso de que nunca vai bater; criar uma meta nova dessas é recusado. Rodapé explica a retenção de 2 min e o sorteio dos 3 s. Conferidos e iguais: shiny só em Gemas, aviso de novo quando a retenção acaba, Outland #2001–#2999 separada das Megas (#3000+).
- ✅ **Lives**: a Wiki não publica limite de lives da Twitch (+15% e +2,5% por live a mais). O app deixou de travar a contagem em 4 e de dizer "o bônus vale só até 4": mostra as lives que o jogo conta e o % que ele informa; o alvo do cartão é o limite escolhido em Otimização. O cartão da Kick mostra os três bônus resgatáveis (XP, captura e shiny), cada um com o seu prazo, e o aviso de "acabou" vale para os três.
- ✅ **Jogo (contas abertas)**: no boss, na Arena Mística e no Safari o jogo pede confirmação antes de sair da página, e o Electron cancelava calado o Recarregar, a Tela inicial, o Sair e a troca do Modo Economia. Agora aparece a pergunta, com o prazo da Wiki (Arena Mística 10 min; Safari até o tempo acabar). "Conta aberta em outro lugar": os textos apontam para o "Jogar aqui" do próprio jogo, e o botão de Ajustes usa esse mesmo botão em vez de recarregar. O fechamento 4003 (rede ou provedor recusado) deixou de aparecer como "Reconectando" e virou "Conexão recusada", com aviso. Conferidos no código do jogo (v1.389.1): botões do Modo Economia (`#hunt-eco`, `#arena-eco`, `#eco-sair`, chave `cfg-economia`), ficha com "Stats-base" e "IV somado" para o Avaliar.
- ✅ **Ajustes**: "Lives desligadas" dizia que os bônus de stream continuam; pela Wiki o da Twitch só conta com a live aberta e logada no chat (o painel continua, o bônus não). Agora diz isso, e que o da Kick já resgatado segue até o prazo. Modo Economia: a Wiki garante que o servidor caça, captura e paga igual com qualquer opção, e que ela vale só no aparelho; a descrição diz as duas coisas, e a dica de memória alta sugere o modo quando há conta com a cena ligada. Janela: avisa que o app impede a suspensão do Windows (a caça só roda com a página aberta). Versão do jogo nova aponta para as Novidades do jogo (o "!").
- ✅ **Calculadora**: o "top %" do lendário comparava com a captura livre; agora compara com o piso da Arena Mística (qualidade 1,2+, potência P2+ com 94,5% / 5% / 0,5% / 0,005%), como já fazia com o IV 120+. Megas: a Wiki diz que só Charizard, Raichu, Mewtwo, Garchomp e Lucario têm duas; as formas extras dos dados (Absol Z, Meowstic fêmea, Magearna original, Tatsugiri) saíram do Potencial na Mega, e Outland não megaevolui. Shiny: o painel de evolução avisa que ele pede Shiny Stone do tipo primário (e Shiny Mega Stone para a Mega), e que a evolução sem arte shiny é recusada. Escada de captura ganhou o Safari (o dobro, até o Nv 200). Critérios: o IV de SPD vale pela recarga (até 7%) e pelo intervalo (até −0,32 s), o stat SPD não acelera nada. Conferidos e iguais: fórmula dos stats, expoentes 0,95/0,8, faixas e chances de qualidade (buraco 1,6–1,7), potências, shiny 1/24.000 com IV 110+, ×3/×4/×24, HP de combate, 10 faixas de nota, recarga pelo Speed base, refino 500·N³ (SPD não refina), faixa do Mercado (Nv 50+, nota 3,5+, livre para shiny/P5/lendário), torneios (Amador e Showdown), escada 20·40·100, Eevee Nv 80, bebês, captura 2,93% / 2,35% / 1,88% com a Beast Ball. Ainda sem dados: a Wiki fala em 93 megas; os dados embutidos ficam com 92.
- ✅ **Diálogos**: fechar uma conta tira o quadro da tela sem passar pela confirmação de saída do jogo. Agora o "Fechar a conta" lê do próprio estado do jogo se ela está na Arena Mística, no Safari ou na arena do boss e avisa com a regra da Wiki (Mística: volta do mesmo ponto em até 10 min; Safari: o tempo corre); nesse caso o botão vira de perigo e o foco começa em Cancelar. Entrada nas lives: lembra que as contas da Twitch e da Kick têm de ser as vinculadas no painel do treinador, como cada bônus conta e que o vínculo da Kick é um por treinador, para sempre. "Sair da conta das lives" diz que o bônus da Twitch para e que o vínculo com o jogo não muda. Conferidos e iguais: sair da conta do jogo, ficha não encontrada (a ficha tem "Stats-base" e "IV somado"), privacidade, apagar histórico e calibração.
- ✅ **Janela estreita** (900, 800, 700, 640 e 520 px, todas as telas): nada passa da borda nem cria rolagem lateral. Duas correções: abaixo de ~1.180 px de área do Jogo, os chips do topo escondiam o estado escrito, e "Aberta em outro lugar" e "Conexão recusada" viravam só um quadrado vermelho (a barra da conta não mostra o estado na tela); esses dois agora continuam escritos, em vermelho, encurtando com "…" se faltar espaço. Com 4 contas numa janela de ~520 px, o "⋯" de cada conta saía do quadro e o menu (Recarregar, Sair…) ficava inalcançável; a barra agora encolhe o nome e os botões e o "⋯" cabe a partir de ~200 px por conta.
- ✅ **Menu da conta (⋯)**: "Sair desta conta" apagava o login antes de sair da página; numa luta, quem escolhia "Ficar na luta" continuava jogando com o login já apagado. Agora sai da página primeiro e só apaga se a saída aconteceu. O apagar leva junto as opções do jogo, que a Wiki diz ficarem no navegador (Modo Economia, sons, cookies, números da Sessão): o diálogo avisa, e a Economia escolhida no app é aplicada de novo (antes o botão do app ficava ligado e o jogo voltava com a cena). O diálogo também avisa se a conta está numa luta. O nome do menu para leitor de tela acompanha a troca de nome da conta.
- ✅ **Barra das contas**: a Wiki diz que a Economia também liga e desliga dentro do jogo (a bateria ao lado da Escape Rope, o "Ligar a cena" do painel e as Configurações); o botão Economia do app não via isso e ficava aceso com a cena no ar, ou apagado com ela fora. Agora o app percebe a troca (só quando o modo muda de fato; ao carregar, o jogo regrava a chave) e acende ou apaga o botão, o interruptor dos Ajustes e a dica de memória. Nome: vazio volta a "Conta N", espaços nas pontas saem, até 24 letras, Enter confirma e Esc desfaz. Som e Ampliar dizem ao leitor de tela se estão ligados, e o título diz o que o próximo clique faz (o Ampliar mostra o Ctrl+N). O campo do nome também explica a conexão recusada, como já explicava a conta aberta em outro lugar. Conferidos e iguais: Avaliar (a ficha tem "Stats-base" e "IV somado"), som só da primeira conta de início, menu ⋯ e a barra estreita.
- ✅ **Barra do topo (Jogo)**: a dica de entrada ganhou o aviso da Wiki para quem cria contas novas: o e-mail não aceita "+" (nome+1@…), então cada conta precisa de um e-mail próprio; o texto inteiro fica no título. A dica sumia já abaixo de 1180 px mesmo com espaço sobrando; agora encurta com reticências antes de apertar os chips e só sai abaixo de 900 px (com 3 ou 4 contas, abaixo de 1400 px, para os nomes dos chips não sumirem). Os números de "Contas abertas" dizem no título quais contas abrem ou fecham. Com uma conta só, o Ampliar some da barra e o chip não oferece ampliar. Conferidos e iguais: chips com estado e Ctrl+N, confirmação ao fechar conta (com a luta), botão Calculadora; os topos de Lives, Mercado, Guia e Ajustes.
- ✅ **Barra lateral**: o aviso vermelho do Mercado (meta encontrada) sumia ao abrir o Guia, que usa a mesma área, e não acendia com o Guia aberto; agora só a aba do Mercado apaga. O aviso das Lives acendia sempre que nenhuma conta tinha bônus, até sem live oficial no ar; pela Wiki o bônus da Twitch só conta com a live aberta e o da Kick pede resgate com os pontos do canal, então agora ele acende só quando há o que pegar (live oficial da Twitch no ar sem nenhuma contando, ou live da Kick no ar sem resgate, numa conta vinculada) e fica apagado com as lives desligadas. Os dois avisos têm texto para o leitor de tela e no título. O brilho do logo respeita o "reduzir movimento" do Windows. A janela tem tamanho mínimo (520 × 500), para a barra não cortar o Ajustes. O título do Guia diz "fórmulas", como a aba. Conferidos e iguais: tela atual marcada (também para o leitor de tela), telas de trás fora do Tab, Ctrl+1 a Ctrl+4 voltam ao Jogo.
- ✅ **Tela de abertura**: fica por cima de tudo e fora da barra de tarefas, então se a janela principal travasse antes de ficar pronta ela ficava presa na tela; agora, depois de 20 s, a janela principal aparece assim mesmo (e não aparece de novo se já tiver ido para a bandeja). Com "reduzir movimento", a barra de carregamento ficava parada e cheia (parecia terminada); agora fica inteira e só pulsa. A barra é anunciada ao leitor de tela ("Abrindo o Pokemulti"). Já certos: créditos legíveis (12 px, contraste alto), tudo cabe na janela, sem erros no console, brilho e entrada desligados com "reduzir movimento", nada da abertura acessa a internet.
- ✅ **Ícone da bandeja**: a versão de 16 px do ícone (a que a bandeja usa com a tela em 100%) tinha sido reduzida perdendo a faixa preta e o botão da Ultra Ball; foi refeita a partir da de 256 px, e entrou a de 20 px (tela em 125%). Clicar no aviso "O Pokemulti continua aberto" e nas notificações do app agora abre a janela (antes não fazia nada, mesmo com ela escondida na bandeja). Clicar no ícone antes de a janela estar pronta não abre mais uma janela vazia por baixo da abertura. Já certos: menu (Abrir / Sair, avisando que as contas param), o aviso aparece só na primeira ida para a bandeja, o ícone some ao desligar a opção e ao sair.
- 🔎 Conferidos e iguais: 25 chefes (níveis e chances), captura, ouro por abate, pedras, Outlands, regiões, ovos da loja, taxas, refino, curva de XP, tipos, nível nas arenas, Kick, Twitch, lista dos 110 lendários e míticos.

## 8. Rodada de 06/11/2026 (Twitch pelos pontos do canal e PokeIdle Deck)

Conferido no cliente público do jogo (v1.408.7) e no código do PokeIdle Deck (MIT, Artur Bruno, com permissão do autor).

- ✅ **Twitch**: desde 04/11/2026 o bônus deixou de ser automático pelo chat e virou horas resgatadas com os pontos do canal, como na Kick (cada resgate vale 1 h de +15%, as horas se somam, só canal `ativo` conta e o vínculo é permanente). O cartão de bônus, o aviso de bônus que acabou, o ponto vermelho das Lives e a fórmula de Bônus de XP seguem a regra nova. Saíram "Twitch sem vídeo", o selo "✓ contando" e os +2,5% por live. A Wiki salva ainda traz a regra antiga.
- ✅ **Conta que cai**: a página de uma conta que morria ficava parada sem aviso. Agora volta sozinha num quadro novo; depois de 3 quedas em 10 min, para e avisa. Página travada recarrega depois de 90 s, e o jogo que não abre tenta de novo em 15 s, 30 s, 1 min, até 5 min.
- ✅ **Queda das lives derrubava o app**: recarregar uma página morta fecha o app inteiro, com as contas (Electron 33). O bloco agora é refeito do zero.
- ✅ **Consumo das lives**: propaganda e rastreadores sempre bloqueados (29 domínios), `process-per-site` e "reduzir movimento". Medido com 6 lives e 2 contas na tela de entrada: de ~4,6 GB para ~3,3 GB, de 16 para 8 processos de página.
- ✅ **Menos animações no jogo** (Ajustes, ligado de fábrica), **Modo ULTRA Economia** por conta e em todas (menu da conta e Ajustes), **conta na tela de entrada** e **tempo rodando** na barra e em Ajustes.
- ✅ **Lives por conta**: 2 da Twitch e 2 da Kick de fábrica. Quem estava sem limite na Kick passa a 2 uma vez.
- ✅ **Recompra** (Mercado > Recompra): poções, revives e pokébola no Market do NPC, conta por conta, desligada de fábrica, com ouro mínimo. Os Termos permitem automação; o Mercado da Comunidade continua só consulta.
- ✅ **Voto no TopIdle** (09/11): o botão Votar aparece na barra da conta quando o voto libera, lido da resposta que o jogo já recebe; Ajustes diz quanto falta.
- ✅ **Vote & Ganhe no IdleHub.io** (28/11): o jogo trocou o TopIdle pelo IdleHub; o botão mostra liberado ou o tempo até o próximo, abre a página de voto numa janela com a sessão da conta e confere o voto quando ela fecha.
- ✅ **Saldo de pontos** em cada bloco das lives, **zoom em todas as contas** (a ampliada fica em pelo menos 100%) e escolha do navegador (Edge, Chrome ou padrão) para o 🌐 e o voto.
- ✅ **Aba Lives** (09/11): os oficiais com as recompensas do PokeIdle ativas (o jogo informa) abrem antes dos outros e ganham o selo "PokeIdle" na lista, já que só neles o resgate vira bônus; o jogo dizer que a live está no ar agora vale também para a Kick; três textos ainda falavam do bônus da Twitch pelo chat; em janela estreita a lista de canais vai para cima e as lives ganham a largura toda (antes sobravam ~170 px para os blocos); bloco estreito esconde os selos para os botões não sumirem.
- ✅ **Aba Mercado** (09/11): o Mystic Ticket e o Safari Ticket (aba Tickets do Mercado da Comunidade, Wiki) faltavam no catálogo e na escolha de meta; entraram com os ids do jogo (70090 e 70095). O monitor tinha a opção de 8 s: como todo anúncio novo (e o de preço mudado) fica 2 min retido, 30 s já vê cada um bem antes de liberar; saiu o 8 s (quem usava passa a 15 s) e o padrão virou 30 s. Conferidos e iguais à Wiki e ao jogo: limites de 20 anúncios e 10 pokémon, retenção e sorteio, shiny só em Gemas, diamante fora do Mercado, comissão (15% e as faixas do pokémon em Gema), pensão de 100.000 Coins por dia e os pedidos de leitura (`market.itens`, `market.item`, `market.listar`, `market.meus`, `market.anuncio`) da versão 1.412.3.
- ✅ **Aba Guia** (09/11): em 06/11 o jogo trocou os chefes (27 lendários, três por região, nível fixo por região, um prêmio para cada posição da trinca e 16 chefes antigos fora). A lista de chefes e o simulador de tokens passam a usar a lista que o próprio jogo manda à conta (arenas, nível, entrada e a chance de cada drop, a mesma com que o servidor sorteia), guardada para a próxima vez; sem ela, a lista antiga aparece com aviso. Fórmulas: Captura e Shiny ganharam o Bônus da Twitch (+15%, multiplica com o da Kick) e o Shiny o do Safari (+15%, de 05/11): Lure, Kick, Twitch e Safari dão ×3,04, a mesma conta do jogo. O cartão de pontos virou Kick e Twitch (Twitch: 10 a cada 5 min mais o baú de 50 a cada ~15 min, ~320/h).
- ✅ **Aba Ajustes** (09/11): a dica de memória alta mandava ligar o Modo Economia também nas contas que já estão no ULTRA (sem cena); agora conta só as que estão com a cena ligada. A escolha do navegador (canais das lives e voto) entrou também em Ajustes > Lives, andando junto com a da tela Lives. "Sobre" e o resumo do que fica guardado citam o PokeIdle Deck, a recompra e a lista de chefes lida do jogo. Os dois cartões de Contas e jogo ficavam colados.
- ✅ **PokeIdle Deck 2026.11.04.3 e 2026.11.05.2** (11/11): **Quadros do mapa** (15/s de fábrica) e **Sprites animados** (660 ms de fábrica) em Ajustes > Contas e jogo; o mapa da caça (requestAnimationFrame) e os sprites (relógio de 220 ms do sprites.mjs) pintam menos vezes, os outros relógios do jogo não mudam e a troca vale na hora. **CPU** de cada parte no Desempenho, como no Gerenciador de Tarefas. Nos blocos das lives, **+N/h** (o que a live rendeu na última hora, sem contar resgate) e **"sem pontos"** quando o saldo não sobe há 20 min. O painel de Otimização das lives cabe na tela em janela estreita. Já tinha: aceitar o aviso de conteúdo da Twitch, baú pego na página, bônus mais barato de 1 h (300/500/1000). Não se aplica: "lives sem DRM" (o Electron já recusa Widevine e PlayReady, não há processo de DRM) e a janela das lives fora da tela (aqui elas ficam na própria tela do app).
- ✅ **Resgate dos pontos** (11/11, pedido do usuário, ideia do PokeIdle Deck): resgate automático por conta em Contas das lives (desligado de fábrica, pede confirmação), um por live a cada leitura do saldo (2 min) enquanto der, sempre o bônus mais barato (1 h) com "PokeIdle" no nome ou na descrição, só nos canais oficiais com as recompensas ativas; se o saldo sobe quase o custo inteiro até 30 min depois, é devolução (conta não vinculada no jogo) e para naquela conta com aviso; recusa espera 30 min. **Resgate em lote… (CUIDADO)** e **Registro dos resgates…** no menu Otimização. Baú (já era pego), raid e momento clicados no chat da Twitch e anotados no registro. Kick: as chamadas do botão de pontos, de dentro da página. Twitch: a lista dos bônus pela API do site (só leitura) e o resgate clicando no botão dos pontos, no bônus e no botão que aparece depois (texto "Resgatar"/"Redeem" ou o custo); nenhuma mutação na API.
- ✅ **Aba Jogo** (11/11, jogo v1.416.0): os avisos do jogo que param a conexão (o `ALERTAS_DO_SOCKET` do cliente) apareciam como "Reconectando", porque o próprio jogo fecha o socket depois do aviso; agora a barra mostra **Rede no limite** (os Termos, em Multicontas, deixam até 4 contas por pessoa e 4 conectadas ao mesmo tempo por rede; o jogo tenta de novo a cada 30 s), **Conta banida**, **Conta excluída**, **Escolha o nick** e, na sessão inválida, a tela de entrada; rede no limite e conta banida também avisam pelo Windows. O botão Votar diz quantos votos faltam para o próximo diamante (o jogo dá 1 diamante a cada N votos, um voto por dia). A regra das 4 contas está no título de "Contas abertas". Em janela bem estreita a Calculadora fica só com o ícone e o chip com aviso mostra o aviso. Conferidos e iguais ao jogo: Modo Economia (#hunt-eco, #arena-eco, #eco-sair, cfg-economia), ULTRA (#cfg-ultra, #ultra-sair, modo-ultra), "Jogar aqui" (#sessao-tomada-jogar), fechamentos 4001 e 4003, a pergunta antes de fechar conta em luta (a mesma regra do aviso de sair da página do jogo), os quatro sons e a ficha do Avaliar ("Stats-base da espécie" e "IV somado").
- ✅ **Resgate em lote por horas** (12/11): os canais têm cada bônus em pacotes de 1, 3, 5 e 10 h, pelo mesmo preço por hora (XP 300/h, Capture Boost 500/h, Secret Lure 1.000/h; o de 1 h vem sem o número no nome). O lote agora pede as **horas** de cada bônus e monta com o menor número de pacotes (13 h = 10 h + 3 h), com o plano e o custo de cada linha, o total e o que sobra, e um botão **máx.** que preenche o que o saldo paga. Na Twitch o pacote é achado pelo nome e pelo custo (o nome do de 1 h está dentro do de 3 h); pacote pausado ou que não existe não é resgatado. O resgate automático continua no de 1 h.
- ✅ **Canais só com o pacote de 10 h** (12/11, ex.: dersin): XP 3.000, Capture Boost 5.000, Secret Lure 10.000. As horas de um pacote sem o número no nome saem do custo pelo preço por hora do bônus (antes, o único pacote viraria "1 h"). O resgate automático usa o pacote mais barato do canal (o de 10 h nesses) e, com saldo abaixo do custo, só junta pontos (antes registrava falha e esperava 30 min). No lote, horas que os pacotes não fecham sugerem as mais perto (13 h -> 10 h ou 20 h).
- ✅ **Selo "💰 · resgate" segue o custo do canal** (12/11): o bloco lê os pacotes do canal na própria página (só leitura, guardado por canal por 30 min) e acende quando o saldo paga o pacote mais barato daquele canal (300 com o de 1 h; 3.000 nos canais só com o de 10 h). Canal sem os bônus do PokeIdle não acende; pacote pausado não conta; sem a leitura, vale o 300. A dica do selo diz qual é o pacote e o custo.
- ✅ **Resgate na Twitch achava nada** (13/11, visto pelo usuário no dersin2k: "não achei o bônus na lista de recompensas"): na lista atual da Twitch cada bônus é um card de `<div>`, com um `<button>` só com a imagem e o custo (`[data-test-selector="cost"]`) e o nome num `<p>` fora dele; o app procurava um botão com o nome dentro. Agora acha o nome exato, sobe até o card, confere o custo e clica no botão do card (conferido na página pública do canal, sem login: achou os 6 pacotes do dersin2k, 5 e 10 h, e recusou custo errado). Se o painel abre com a apresentação "Comece agora mesmo!", clica nela antes. Quando não acha, o registro diz o que a lista mostrou.
- 🔎 Falta testar com conta real: Modo ULTRA, recompra de verdade, os campos novos do bloco `twitch`, o saldo de pontos, o +N/h, o botão Votar e o resgate na Twitch (os botões do chat logado; se falhar, o passo aparece no registro).
- ⛔ De propósito fora: "Kick leve" e "Twitch leve" (simulam audiência sem vídeo, e o jogo diz "só vale assistindo de verdade") e passar pela checagem anti-robô da Twitch (pedir o token de integridade para mandar mutações).

## 9. Rodada de 15/11/2026 (ideias do Pokeidle Bot Manager)

Ideias da extensão paga Pokeidle Bot Manager (samufelassis-bit, v2.3.1, sem licença no repositório): só as ideias, o código é deste app. Os nomes das mensagens do jogo (`hunt.select`, `auto.set`, `ball.throw`, `campo`, `trocaLivreEm`, `centroLivreEm`) foram conferidos em projetos públicos de automação do PokeIdle, sem copiar código.

- ✅ **Caça automática** (Mercado > Automação, desligada de fábrica, por conta): a conta do /hunt (Liang) para o pokémon em campo, refeita a cada 2 min a 1 h e quando ele muda, e `hunt.select` na melhor hunt segura (XP/h ou Ouro/h, região opcional com volta para todas quando a melhor da região é ☠). Margem de 10%, uma troca por minuto, pausa de 10 min depois de 3 falhas, nunca no Centro, Safari, boss ou Arena Mística, espera o fim do combate (`centroLivreEm`) e a porta de troca (`trocaLivreEm`).
- ✅ **Poção pelo risco**: `auto.set` com a automação inteira e só o `hpLimiar` trocado: 100% − risco arredondado para cima de 10 em 10; 50%+ vira 95%. Confere se o jogo aceitou; duas recusas, para.
- ✅ **Auto Captura**: `ball.throw {ballId, slot}` nos corpos da mensagem `campo` (`x` caído, `xr` ms até sumir), um por corpo, shiny primeiro, 1,3 s ou mais entre bolas, só bola de ouro, parada com VIP. A mensagem `campo` só é lida com ela ligada.
- ✅ **Preços de pokémon de todas as contas** (15/11): "Ler meus pokémon" lê as contas abertas (até 4), com o filtro **Conta** e a lista separada por conta; escolher um pokémon preenche com o da conta certa, mesmo com a mesma espécie em duas contas.
- ✅ **Estimar todos** (15/11): estima de uma vez todos os pokémon lidos, primeiro com as vendas guardadas e depois atualizando cada espécie (as com mais pokémon primeiro, até 3 páginas cada, na mesma fila lenta: 1,5 s entre consultas, no máximo 12 por minuto; espécie atualizada há menos de 30 min não é consultada de novo). Normais na moeda escolhida, shiny em Gemas. Mostra a soma pelo preço justo por moeda (e quanto se recebe depois da taxa), a soma por conta e a lista do mais caro ao mais barato, com rápido, esperar, confiança e **Detalhes**. O mesmo botão vira **Parar**; se o jogo pedir calma, para e mantém o que já leu. Só consulta.
- ✅ **Botão /hunt sempre acima do pokémon em campo** (16/11, visto pelo usuário na Alt): quando a extensão não achava o card "Em campo" a tempo, oferecia "Apontar" outro ponto e o guardava por conta; esse ponto passava a valer sempre, mesmo com o card de volta, e o botão flutuava fora do lugar (em cima do personagem). O float.js apaga o ponto guardado antes do ui.js ler, e o theme.css esconde o aviso "Apontar" e o botão flutuante. O botão fica sempre na aba "Em campo", logo acima do pokémon (o src/ da extensão segue intacto).
- ✅ **Preços: só o que dá para vender** (16/11, pedido do usuário): "Ler meus pokémon" lê só quem o Mercado aceita pela regra do jogo (`MERCADO_POKEMON_MIN` em `shared/nota-pokemon.mjs`, v1.424.2: nota 3,5 ou mais e Nv 50; a pedido do usuário só a nota decide: shiny, P5 e lendário/mítico abaixo de 3,5 ficam de fora, embora o jogo aceite) e quem chega a 3,5 na última evolução (a mesma conta do "Potencial" da calculadora do jogo: mesmos IVs, qualidade, potência e refino na forma final, com o piso de +0,1 por evolução). Esses aparecem como "Pikachu → Raichu" e são estimados já evoluídos; abaixo do Nv 50 aparece "vende do Nv 50". A nota é calculada na página de cada conta com os módulos e o catálogo do próprio jogo (montado como o cliente monta), conferida com a função do jogo em 7 pokémon de exemplo. Se a página não tiver a função (conta não recarregada), aquela conta mostra todos e o aviso diz qual.
- ✅ **Meus anúncios por conta** (16/11, pedido do usuário): o jogo responde só pelos anúncios da conta que pergunta, e a aba lia só uma. Agora "Atualizar" pede a cada conta conectada e mostra uma seção por conta (limite de 20 anúncios e 10 de pokémon de cada uma, "Ver no jogo" pela conta certa), com o total e o líquido somados no topo. O aviso da pensão e a releitura de 30 min também são por conta.
- ✅ **Resgate em lote no topo das Lives** (16/11, pedido do usuário): saiu do menu Otimização para um botão ao lado dele, sem o "(CUIDADO)" (o aviso de que gasta na hora continua no título do botão e no texto da janela).
- ✅ **Catálogo: Histórico e Ofertas visíveis** (16/11, pedido do usuário): os dois painéis eram desenhados abaixo da lista de ~40 itens e ninguém os via. Agora abrem acima da lista, um de cada vez, e a tela rola até eles. As Ofertas mostram "Consultando…" até o jogo responder, "Ninguém está vendendo este item agora" quando a resposta vem vazia (o preload passou a repassar a lista vazia do item) e um aviso se o jogo não responder em 15 s. O Histórico com um só ponto não desenha mais o gráfico vazio.
- ✅ **Paisagem do Jogo parada** (16/11, pedido do usuário): o fundo atrás das contas não desliza mais (saiu a animação `panorama` de styles.css).
- ✅ **Auto Captura no Modo Economia** (17/11, relato do usuário): sem cena, o jogo avisa o servidor (`cliente.economia`) e ele para de mandar as mensagens "campo", onde estão os pokémon caídos; a captura ficava esperando para sempre. Com a Auto Captura ligada, o aviso sai como "com cena" (o jogo continua sem desenhar nada); desligando a captura ou voltando a cena, o servidor recebe o que o jogo pediu. Testado contra jogo simulado (12 de 12).
- ✅ **Metas de casa e bicicleta** (20/11, pedido do usuário): as 10 entradas (ids 70040 a 70044 e 70080 a 70084, conferidos no cliente v1.459) estavam com nome em inglês ("Common House"), e o campo Item não achava "Casa Comum". Agora têm o nome do mercado do jogo (Casa/Bicicleta Comum, Incomum, Rara, Mítica, Lendária), e a busca do item ignora acento e maiúscula. Testado no perfil de teste com mercado simulado: Casa Comum a 900 Gemas avisou a meta de até 1.000.
- ✅ **/hunt 1.0.23** (21/11, pedido do usuário): src/ trocado pelo pacote oficial do Firefox Add-ons (sha256 conferido), sem mexer no código. Novidades da extensão: Prey e Bestiário na conta, ritmo medido, Shiny WishList. A loja traz os módulos do jogo embutidos (jogo-bundle.js, retrato do jogo v1.459.5); o app importa os mesmos 17 módulos ao vivo do pokeidle.io (hunt/jogo-vivo.js) e só usa o embutido se falhar. A WishList passa pelo preload e pelo main (a página do jogo barra a busca direta). Testado no perfil de teste: módulos ao vivo, 1.421 espécies, WishList com 6 pedidos abertos, embutido com as mesmas 17 chaves.
- 🔎 Falta testar com conta real: se o jogo aceita o `hpLimiar` pelo `auto.set` (a barra do jogo pode ter outro teto que 95%), e o ritmo das trocas com a porta de troca de verdade. Testado com um jogo falso: troca para a melhor segura de outra região quando a da região é ☠, não troca por menos de 10%, não troca no Centro, barra em 70% com risco de 23%, shiny primeiro, uma bola por corpo, nada com VIP e nada com tudo desligado.
- ⛔ Não se aplica: Auto Potion/Ball/Revive (a Recompra já faz, com ouro mínimo e a poção pelo custo por HP), relógio em Web Worker (o app já desliga o freio de timers do Electron), janela PiP (a do /hunt já é solta), licença, login e pagamento.

## 10. Rodada de 21/11/2026 (Wiki nova)

O que a Wiki de 21/11 mudou em relação ao que o app tinha, e o que foi feito:

| Item | Wiki de 21/11 | App antes | Resultado |
| --- | --- | --- | --- |
| Outlands | 40 degraus (Nv 150 a 65.000, ×1 a ×20), cinco drops raros com o Osso do Sacrifício; token 1 em 10.000 e cada fragmento/Osso 1 em 250.000 na Outland 1 | 8 degraus (até ×8), token 0,05% e fragmentos 0,0005%, quatro drops | ✅ Ferramentas (cálculo e tabela) e a calculadora de tokens dos chefes usam as 40 (`PokeWiki.OUTLANDS`) |
| Ovo Shiny | 1 em 150.000 na porta de Unova, +0,0000267% por degrau, 1 em 66.964 no Nv 160.300 | 0,00125% + 0,00005% por degrau | ✅ `(25 + degrau) ÷ 3.750.000`, bate com a tabela inteira |
| Prêmio dos chefes | gira dentro da trinca todo dia às 18:00 (dia zero 17/11) | lista lida do jogo guardada como estava na leitura | ✅ o card mostra o prêmio de hoje (pela mesma conta do jogo, `shared/bosses-lendarios.mjs`) e o que vem depois da virada; a lista guardada é girada sozinha |
| Bicicletas | +100% a +250% (passo 50% a 29%) | +15% a +100% | ✅ tabela |
| Dias Sazonais | o tipo nunca repete os 3 dias anteriores; Shield do Novato abaixo do alvo dos Atrasados | "o tipo pode repetir" | ✅ nota da tabela |
| Lendários | 88 + 23 = 111 | 87 + 23 (faltava o Enamorus) | ✅ `wiki-regras.js` |
| Lives | XP custa 300 na Twitch e 200 na Kick; pacotes de 3/5/10 h sem desconto; Twitch só com o vídeo tocando | 300 nas duas | ✅ Ferramentas (pontos do canal e tabela) e o resgate automático mostram 200 na Kick |
| Prey | cartelas do dia: Dano, Defensivo, Capture Boost (+2 a +10%) e Spawn | não existia | ✅ Capture Boost do Prey na Captura; Prey de Dano na calculadora de dano; tabela |
| Bestiário | +0,05/0,15/0,50% de dano por espécie, somando por tipagem | não existia | ✅ campo na calculadora de dano; tabela |
| Raid Gigantamax e Boss Raid | até +20% de XP por 12 h; Boss Raid até +5% somado ao bônus do ranking da guild | não existiam | ✅ Bônus de XP; agenda (segunda 16:00 e 20:00) |
| Sacrifício | pontos por nota, cinco níveis, Osso +100 | só o ×1,2 no Bônus de XP | ✅ tabela; Osso do Sacrifício (id 70018) entrou na lista de itens do Mercado |
| Campeonato Mundial | inscrições até o fim do dia 28 | fim do dia 29 | ✅ agenda |
| Boost dos Atrasados | alvo nv 1.207 | 975 | ✅ valor inicial do campo |
| Chefes por região | Nv 300 a 179.500; TM 0,5% × região; Mega 0,65% e Mega Shiny 0,5% × região; Mystic 0,0005% e Safari 0,25% × região | só na lista lida do jogo | ✅ tabela de referência |

🔎 Conferido e igual: curva de XP, stats, qualidade, potência, captura, ouro por abate, recarga, tabela de tipos, taxas do Mercado e pensão, Market do NPC, casas, ovos, poções.

Sugestões que a Wiki nova abre (💡, ainda não feitas):
- ✅ **Bestiário por conta** (21/11): aba Guia > Bestiário. A lista de espécies, os degraus e a chave da Pokédex vêm dos módulos públicos do jogo (shared/bestiario.mjs e shared/pokedex.mjs), lidos na conta; os tipos, do catálogo da /hunt. Conferido com os módulos reais: 150.000 Charmanders + 500.000 Charmeleons + 25.000 Charizards = Fogo +0,70%, Voador +0,05%, golpe num Charizard ×1,0075 (o exemplo da Wiki).
- ✅ **Prey no app** (25/11; aba Guia > Prey): ler a cartela do dia de cada conta e apontar a hunt da espécie escolhida (e se o nível da conta abre essa hunt).
- 💡 **Showdown**: marcar, na coleção, quem pode lutar (sem shiny, P5, lendário/mítico, Outland, Z-Move ou TM AoE) e o nível com que luta (teto 150).
- 💡 **Metas de item**: a Wiki diz que pedra e Boss Token comprados no Mercado ficam presos à conta (não voltam à vitrine); vale um aviso na meta de quem compra para revender.
- ✅ **Top PvP Mensal** (25/11): um relógio do fechamento (último sábado do mês, 23:59) na agenda.

## 11. Rodada de 21/11/2026 (o que o pokeidleguide.io tem e o app pode ter)

| Seção do site | No app | Resultado |
| --- | --- | --- |
| /hunt | a extensão inteira, dentro de cada conta | 🔎 já estava (1.0.23) |
| Shiny WishList | não existia | ✅ aba Guia > Shiny WishList: os pedidos com a recompensa (50% do valor) e os shinies das contas que servem ou chegam perto; a nota é a régua do jogo, calculada na conta (agora e em cada evolução final) |
| Calculadora de XP (rota otimizada, hunt fixa, ouro por hora, Prey de Spawn) | Fórmulas > Nível e XP e o XP/h medido no Farm | 💡 a rota (trocar de hunt conforme o nível sobe) pode usar o motor da /hunt na conta |
| Vale a pena? (comparar o seu pokémon com um anúncio, em XP/h) | aba Mercado > Vale a pena? | ✅ (25/11) anúncios que a conta já viu, busca no Mercado ou números digitados, com o motor da /hunt e os stats da fórmula do jogo |
| Precificar (preço sugerido; shiny pela tabela da staff) | Preços de pokémon (pelas vendas guardadas) | 💡 a tabela de shiny da staff não é pública no site; o resto já existe |
| Mercado (1,7 mi de vendas: tendências, inflação, Top 50) | Catálogo e histórico de cada item, a partir do que o app leu | 💡 dá para abrir a página do site pelo Guia; os números dele vêm do servidor deles |
| Pokédex (captura %, abates por captura e por shiny, por bola e boost) | Hunts e chefes e Fórmulas > Captura | 💡 colunas de captura e de shiny na lista de hunts |
| Guias, Ideias, Tier List | não existem | 💡 só links: são conteúdo e votação da comunidade, com login pelo Discord |

- ✅ **Verificação da Cloudflare travada em "Verificando…"** (21/11, relato do usuário): o app trocava a marca do navegador (cabeçalho Sec-CH-UA, navigator.userAgentData com um getter que não é do navegador, window.chrome falso) em todas as páginas das contas, para o login do Google. A Cloudflare compara a marca dos cabeçalhos, a da página e a do quadro dela (onde nada era trocado) e trava. Agora os ajustes valem só nas páginas do Google; no jogo, na Cloudflare e nas lives o navegador se apresenta como ele é (conferido no perfil de teste: a página do jogo e o quadro da Cloudflare dizem "Chromium", com o getter nativo). O clique no "Confirme que é humano" é sempre do usuário.

## 12. Limpeza de 25/11/2026 (o que saiu do app)

- Guia > Fórmulas e as tabelas de referência: ficou só a **Agenda** (as linhas acima que citam "Ferramentas" ou "Fórmulas" são históricas). As regras que as outras telas usam continuam em `wiki-regras.js`.
- Guia > Prey (o /hunt já mostra), PvP > Simulação e as formações Canto, Espalhada, Escolta e Isca, Auto Captura, o modo experimento da calculadora e o resto do tema Pixel art.
- Mudaram de lugar: Vale a pena? (Mercado > Preços de pokémon) e Caça e Recompra (nova tela **Automação**).

## 13. Rodada de 26/11/2026 (Wiki nova: o PvP das passivas)

| O que a Wiki mudou | No app |
| --- | --- |
| **Passivas do PvP**: 18 passivas, uma por tipo, numa lista fixa de 345 espécies (BST até 500, última evolução, sem lendário, mítico nem mega); valem no Treinamento e no Amistoso já, e no Ranqueado, torneios e Ginásio a partir de 29/11 (o Mundial de 30/11 fica sem) | ✅ `data/pvp-passivas.js` com a lista e o efeito de cada uma; selo na caixa, no time e no adversário; quadro **Passivas do time** com Swarm, Intimidate e Rain Dance |
| Bestiário: degraus 25.000 / **50.000** / **100.000** (antes 150.000 / 500.000) | ✅ os degraus já vinham do jogo; textos corrigidos |
| Tabuleiro: HP ×1,5 para todos, 30 casas, alcance pela folga do SP.ATK | 🔎 já estava (alcance e casas são os do `shared/pvp-tabuleiro.mjs`) |
| Formações salvas do jogo (até 5, com placar) e tabuleiro secreto na ficha pública | 🔎 o app guarda os times dele à parte; "Time do jogo" continua trazendo o time salvo |
| Top PvP Mensal, Mini Games sem diamante, Prey por regiões, Auto Venda DEPOT, Pastas da Coleção | 💡 só consulta; nada no app depende disso |

## 14. Rodada de 27/11/2026 (Wiki nova: as passivas do PvP por dentro)

O jogo mudou a lista de passivas no mesmo dia (`shared/pvp-passivas.mjs`), porque a passiva segue o tipo com mais golpes no moveset.

| O que a Wiki mudou | No app |
| --- | --- |
| **Lista nova**: Carracosta vai para Rain Dance; Crustle e Leavanny, para Swarm; Aegislash (as duas formas), para Iron Defense; Toxic Toxicroak, para Poison; Stunfisk, para Dig; Sigilyph, para Confusion; Brave Noctowl, Dodrio, Farfetchd, Noctowl, Squawkabilly, Toucannon e Unfezant saem do Recover para o Whirlwind | ✅ `data/pvp-passivas.js` com a lista nova, e o app passa a usar **a lista do próprio jogo** quando uma conta lê o catálogo (`__pimPvpCatalogo` traz a passiva de cada espécie; relido a cada 12 h). O Simular luta já lia a passiva direto do jogo |
| **Intimidate**: o time inteiro toma 20% menos dano de todo ataque inimigo (Z-Move e Investida inclusive), mesmo depois de ele cair; não reduz o golpe de um aliado confuso | ✅ motor e texto do quadro **Passivas do time** |
| **Rocky Helmet** não devolve o golpe de um aliado confuso; **Confusion** não aciona o Rocky Helmet nem sofre o Intimidate | ✅ motor (`pvp-luta.js`) |
| **Burn, Poison, Leech Seed, Rock Smash**: a mesma passiva no mesmo alvo **não soma**, só renova o prazo (venha de quem vier) | ✅ motor (antes somava quando eram donos diferentes) |
| **Paralyze**: já paralisado, outro só renova os 12 s, sem o atraso de 3 s; a falha vale também para Z-Move e Investida | ✅ motor |
| **As contas**: o que mexe no mesmo número soma (Paralyze + Rain Dance = recarga 20% mais lenta), com piso de 50% em dano, DEF e recarga | ✅ motor (a recarga multiplicava; agora soma) |
| **Recover**: dois Recover curam duas vezes; só sai se houver alguém ferido; Rain Dance e Recover só valem para BST até 500 | ✅ motor; o quadro do time avisa quem fica de fora (BST acima de 500, megas inclusive) e quando há dois Recover |
| **Alvo da passiva**: no começo, o inimigo mais perto e, no empate, o mais à frente; o **Charm** puxa o mais longe (empate: o mais ao fundo) para a casa livre da frente **mais perto de quem usou** | ✅ motor |
| **Ritmo**: o intervalo entre ataques (0,9 s) e a Investida (2 s) perdem 10 ms por ponto de IV de Speed | ✅ era o que o motor não explicava (750 ms ou 1 s; Investida 1,75 s ou 2 s, nos passos de 250 ms do PvP). O seu lado do Simular luta usa o IV de Speed da conta; o adversário segue sorteado como no tracker |
| Mundial de 30/11 sem passiva; torneio vale a regra do dia em que começou | 🔎 os textos do app já diziam |

O teste de acerto sem passivas continua igual (69,6% / 73,3% / 75,8% nas 395 lutas). As passivas só dá para conferir em lutas reais depois de 29/11, quando o Ranqueado as ganha.


## 15. Rodada de 12/12/2026 (Wiki nova)

| O que a Wiki mudou | No app |
| --- | --- |
| **Intimidate**: o time toma **10%** menos dano (era 20%) | ✅ motor (`pvp-luta.js`, igual ao `shared/pvp-passivas.mjs` do jogo: `dano: -0.10`), texto da passiva e aviso do quadro **Passivas do time** |
| **Rain Dance e Recover**: além de BST até 500, quem **é ou tem mega** não recebe nem dispara (Gengar, Alakazam, Scizor, Absol…) | ✅ motor: a ficha lida da conta usa o `ehOuTemMega` do jogo e conta como acima de 500; avisos do quadro usam a lista de megas da PokeAPI (sem as megas novas do jogo) |
| Lista de passivas: 304 espécies | 🔎 já era a mesma |
| Chefes: Mega Stone 0,65%, Mega Shiny e Safari Ticket **0,5%** × região (Safari era 0,25%) | ✅ valores de reserva (`DROPS_CHEFE`); com a lista do jogo lida, a chance já vinha do jogo |
| Campeonato Mundial: inscrições até o **fim do dia 29** | ✅ agenda |
| **Torre Eterna** (entrada renova às 18:00; ranking vira domingo 00:00) | ✅ citada nas viradas da agenda |
| Boost dos Atrasados ×500 até nv 3.000 e ×10 depois; alvo = nível do 1.000º; Shield do Novato pela mediana; Osso do Sacrifício +10 e pontos dobrados; Sacrifício Shiny vira fragmento; Prey com 2ª cartela; Leilão dos Banidos; Top PvP Mensal | 💡 só consulta; nada no app depende disso (as Ferramentas que usavam saíram em 25/11) |

O teste de acerto do motor sem passivas continua igual (69,6% / 73,3% / 75,8% nas 395 lutas).

**Complemento (13/12/2026):** a lista de "quem tem mega" dos avisos do quadro (`pvp.js`) passou a ser a do jogo (`/shared/megas.mjs`: 89 espécies, incluindo as megas novas como Raichu, Clefable, Victreebel, Dragonite…), mais as segundas megas (#9006, #9026, #9150, #9359, #9445, #9448). Lista fixa: refazer quando sair mega nova.

**Complemento 2 (13/12/2026):** o app passou a ler sozinho quem é ou tem mega. O catálogo de espécies lido na conta (`__pimPvpCatalogo`, `webview-preload.js`) traz `ehOuTemMega` do jogo (`/shared/pvp-passivas.mjs`), e o quadro (`pvp.js`, `montarCat`) usa essa lista. A lista fixa ficou só como reserva até a primeira leitura. O catálogo é relido a cada 12 h, e o salvo sem esse campo é relido na hora.
