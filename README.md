# Pokemulti

![Pokemulti](docs/banner.webp)

**[Baixar o Pokemulti 1.0.0](https://github.com/Renat3x/Pokemulti/releases/latest)** (Windows, portátil: não precisa instalar)

App desktop (Electron) que mostra de 1 a 4 contas do [PokeIdle](https://pokeidle.io) ao mesmo tempo,
cada uma com login e cookies isolados. Inclui uma calculadora de pokémon ("Nasceu bom?") e a janela
"Onde caçar?" (extensão /hunt) dentro do jogo.

Por **Renatex**. **Uso pessoal.** O app não coleta nem envia nenhuma informação a ninguém: o que ele guarda (logins, preferências, histórico) fica só no seu computador. Veja [PRIVACIDADE.md](PRIVACIDADE.md).

Licença: [GNU AGPL-3.0](LICENSE).

## Rodar

Requer Node.js 18+.

    npm install
    npm start

## Gerar executável do Windows

    npm run dist

O arquivo portátil sai na pasta `dist/`.

## Uso

- **Barra lateral** à esquerda, só com os lugares do app: **Jogo**, **Lives**, **Mercado**, **Guia** e **Ajustes**.
- **Visual**: uma aparência só, tirada de uma paisagem em pixel art 16-bit ao pôr do sol (`assets/arte/paisagem.webp`): as contas ficam sobre a paisagem, cada tela tem no topo uma faixa da mesma paisagem com o título e para que serve, e os estados vazios trazem um sprite. Cores: céu cobalto à noite, ouro do sol no item em uso e na ação principal, azul do mar no foco do teclado. Tudo em `tokens.css`. O fundo é uma imagem parada (sem desfoque nem animação) para não pesar.
- **Atalhos** (com o foco na janela do app, fora do jogo): **Ctrl+1** a **Ctrl+4** ampliam/restauram aquela conta; **Ctrl+0** mostra todas. Nas abas, as setas trocam de aba; no menu **⋯**, as setas andam e **Esc** fecha.
- **Confirmações**: fechar contas e sair de uma conta pedem confirmação numa janela do próprio app; limpar listas (canais das lives, Encontrados, Farm) acontece na hora, com **Desfazer** por alguns segundos.
- **Jogo**: a faixa de cima mostra um chip por conta com o **estado da sessão** (Aguardando, Jogando, Reconectando ou Aberta em outro lugar; clique para ampliar a conta), a escolha de **1 / 2 / 3 / 4** contas abertas e o botão **Calculadora**. Contas fechadas param de jogar; o login continua salvo.
- Barra de cada conta: nome (clique para renomear), ⚡ **Economia** (Modo Economia, liga e desliga ali mesmo), **Avaliar** o pokémon da ficha aberta, som, ampliar e um menu **⋯** com tela inicial do jogo, recarregar, zoom do jogo (com o % atual), Recompra, Automação da caça e **Sair** (apaga o login daquela conta). Com a conta larga, Economia e Avaliar mostram o nome ao lado do ícone.
- **Calculadora**: botão **Calculadora** na faixa de cima do Jogo (abre e fecha o painel ao lado das contas). Funciona 100% offline. Abas: Avaliar (veredito, critérios com os que pedem atenção primeiro, stats e IVs, "Em combate" em grupos, **PvE × PvP** (se ele rende mais na hunt e no boss ou no PvP, comparado com as formas finais como a captura entrega, com a defesa por tipo e em quais torneios pode entrar), captura/evolução/Mega pela escada de níveis da Wiki, "Onde refinar" com orçamento de pedras, dicas, "E se?" e o modo experimento; os ícones são os mesmos da barra principal), Comparar (duas fichas lado a lado), Histórico e Critérios. O Histórico é o acervo da calibração da nota: cada ficha com nota oficial ajusta o modelo, há validação "deixa um de fora" e exportação/importação em CSV e JSON (tudo local).
- **Ajustes**: **Memória e cache** (uso de memória total e por origem, gráfico, cache acumulado, **Otimizar agora**, limpeza automática a cada 3, 6 ou 12 h e alerta de memória alta), **Aparência** (Moderno ou Pixel art), **Contas e jogo** (versão do jogo lida da página, aviso quando a conta é aberta em outro lugar e **Modo Economia** por conta: a cena do jogo sai do ar, a caça continua e a conta gasta bem menos CPU e memória; também no ⚡ da barra de cada conta), **Janela e inicialização** (fechar para a bandeja, iniciar com o Windows, iniciar na bandeja) e **Sobre**.
- **Otimizar agora** (em Ajustes): limpa os caches do app (rede, código compilado e shaders) de todas as contas e das lives, e mostra quanto foi limpo. Não apaga logins, cookies nem dados salvos pelos sites, então ninguém é deslogado.
- **Uma instância só**: abrir o app de novo traz a janela que já está aberta para a frente e não cria outro ícone na bandeja. O ícone da bandeja é removido ao sair.
- **Lives** (barra lateral): a tela tem os **bônus de stream** das contas do PokeIdle no topo, a lista de canais à esquerda (ao vivo, offline ou sem confirmação) e os vídeos e chats da Twitch e da Kick em blocos livres à direita. Nada para ao trocar de tela.
  - **Bônus de stream**: lido sozinho das mensagens de estado do próprio jogo, sem abrir janela nem clicar em nada e **sem ler o chat do jogo**. Mostra, por conta do PokeIdle, o bônus da Twitch e o da Kick resgatados, com o tempo restante de cada um. O ícone **Lives** ganha um ponto vermelho quando há live oficial no ar e uma conta vinculada está sem bônus, e o app avisa (na tela e pelo Windows) quando um bônus acaba.
  - **Lives desligadas**: em Otimização (ou em Ajustes > Lives) uma chave desliga tudo: nenhum bloco abre, nenhum canal é consultado e a janela de entrada nas contas não aparece. É consumo zero; os bônus de stream no topo continuam, porque vêm do jogo.
  - **Twitch e Kick pelos pontos do canal**: desde 04/11/2026 o bônus da Twitch funciona como o da Kick. Assistir logado com o vídeo tocando junta os pontos do canal, e cada resgate (feito no chat da live) vale 1 h de +15% de XP, Capture Boost ou Secret Lure; as horas se somam. Só chat não rende nada. O vínculo com o jogo é um por treinador, para sempre.
  - **Blocos livres**: arraste pelo título para mover; a borda direita muda a largura, a de baixo a altura e o canto as duas. Os tamanhos ficam salvos (Avançado > Reorganizar blocos volta tudo para a grade).
  - **Lives automáticas**: abre vídeo e chat quando o canal entra ao vivo e fecha ambos quando fica offline, sem apagar o canal nem a posição. Uma chave liga/desliga o monitoramento, o intervalo é configurável (30 s a 5 min) e "Verificar agora" faz uma checagem avulsa.
  - **Canais oficiais do jogo**: os canais dos bônus Twitch e Kick (inclusive os offline) são importados sozinhos assim que você entra no jogo. Links de live clicados no jogo também viram blocos.
  - **Carregamento gradual**: as páginas das lives iniciam com 1,5 s de intervalo; o jogo carrega na hora.
  - **Saldo de pontos**: cada bloco mostra quantos pontos do canal a conta das lives tem (💰), quanto rendeu na última hora (+N/h) e avisa quando o saldo não sobe há 20 min.
  - **Resgate dos pontos** (ideia do PokeIdle Deck): resgate automático por conta (desligado de fábrica; XP, Captura ou Secret Lure, sempre o de 1 h, só nos canais oficiais com as recompensas do PokeIdle ativas; para sozinho se os pontos voltarem), **Resgate em lote… (CUIDADO)** (você escolhe as horas de cada bônus e o app monta com os maiores pacotes, 10, 5, 3 e 1 h) e o **Registro dos resgates** (resgates, baús, raids e momentos, 7 dias). Tudo na página da live aberta: na Kick, as chamadas do botão de pontos; na Twitch, clicando no chat como uma pessoa.
  - **Abrir links no**: Edge, Chrome ou o navegador padrão, para o 🌐 de cada bloco e para o voto no TopIdle (Lives > Otimização).
  - **Faixa de pontos do chat**: cada bloco mostra só o rodapé do chat (os pontos); clicar nela abre o chat inteiro para resgatar. A Twitch resgata o bônus de pontos sozinha.
  - **Qualidade**: mínima (160p, padrão), 360p, 480p ou automática. **Kick econômica**: qualidade mínima e menos mensagens/animações nos chats recolhidos.
  - **Contas das lives**: nada aparece por cima do jogo na abertura do app. Enquanto as lives não foram abertas, a tela Lives mostra um aviso com **Entrar nas contas** (Twitch e Kick) e **Abrir sem entrar**; a escolha fica lembrada. "Contas das lives" reabre a tela de entrada a qualquer momento (Esc fecha). Dá para usar de 1 a 4 contas: cada uma tem login próprio e a sua tela de lives (abas "Conta 1", "Conta 2"…), por exemplo uma conta da Twitch para cada conta do PokeIdle. Todas continuam rodando. O login do jogo é feito em cada conta do PokeIdle. O app casa cada conta das lives com a conta do PokeIdle que usa a mesma Twitch ("↔ PokeIdle 1"), mostra qual conta da Twitch está em cada bloco e marca "✓ contando" nos canais que o próprio jogo confirma como assistidos. Há "Abrir no Edge" (🌐) em cada bloco.
  - **Otimização** (menu no cabeçalho): à vista ficam o que mais pesa no consumo (lives desligadas, lives automáticas e intervalo, qualidade do vídeo e lives da Twitch e da Kick por conta; 2 de cada por padrão). Propaganda e rastreadores das páginas das lives ficam sempre bloqueados, e as lives de uma conta dividem um processo. Em **Avançado**: Twitch econômica, Kick econômica, bloquear imagens, esconder o vídeo fora da tela Lives, faixa de pontos do chat, colunas e ações em massa.
- **Voto no TopIdle**: quando o voto de uma conta libera (o jogo informa), aparece **Votar** na barra dela, que abre a página de voto com o nick da conta. Ajustes mostra quanto falta para o próximo.
- **Zoom em todas as contas** (Ajustes): o mesmo zoom de uma vez. A conta ampliada fica sempre em pelo menos 100%; ao voltar, volta o zoom escolhido.
- **Mercado** (barra lateral): avisa quando aparece uma oferta dentro da sua **meta**. No Mercado da Comunidade é **só consulta**: o app nunca compra, vende, cancela nem oferece nada; você compra à mão no jogo.
  - **Automação** (Mercado > Automação, ou **Automação da caça** no menu ⋯ da conta; três chaves, todas desligadas de fábrica e conta por conta; ideia da extensão Pokeidle Bot Manager, código próprio):
    - **Caça automática**: refaz a conta do /hunt para o pokémon em campo (a cada 2 min a 1 h, e quando ele muda) e entra na hunt segura que mais rende em **XP/h** ou **Ouro/h**, pelo mesmo pedido do mapa do jogo. Com uma **região** escolhida, vale a melhor dela; se essa mata com um golpe (☠), vale a melhor segura de todas. Só troca quando a melhor rende 10% a mais que a atual, nunca no Centro, no Safari, no boss ou na Arena Mística, espera o fim do combate e a porta de troca do jogo, faz no máximo uma troca por minuto e pausa 10 min depois de 3 trocas sem dar certo. "Evitar ⚠" deixa de fora também as de 50%+ de risco.
    - **Poção pelo risco**: põe a barra "usar poção abaixo de" da automação do jogo em 100% − risco da hunt atual, com o risco arredondado para cima de 10 em 10 (risco 23% → 70%); de 50% de risco para cima, 95%. Ajusta na hora ao trocar de hunt e no máximo uma vez por minuto na mesma hunt. Se o jogo não aceitar a mudança duas vezes, para e avisa.
    - **Auto Captura**: uma bola em cada pokémon caído (o clique da lista "Proximidade para Capturar"), uma vez só por pokémon, shiny primeiro, no máximo uma a cada 1,3 s, com a bola ligada na automação do jogo (só bola comprada com ouro; Beast e Master nunca). **Só shiny** e **Guardar bolas** opcionais. Com VIP ativo fica parada, porque o jogo já lança. Funciona também no Modo Economia e no ULTRA: com ela ligada, o servidor continua mandando os pokémon em campo, e a cena continua desligada. No jogo, o lançamento automático é um benefício do VIP: ligar é escolha sua.
    - Tudo que a automação faz aparece no **Registro** da aba; pausas avisam pelo Windows.
  - **Recompra** (opcional, desligada de fábrica, conta por conta): quando poções, revives ou a pokébola escolhida ficam abaixo do que você definiu, o app compra no **Market do NPC** até chegar no valor de "Manter", pelo mesmo pedido do botão Comprar do jogo. Nunca deixa o ouro abaixo do mínimo, faz no máximo uma compra a cada 4 s e pausa depois de 3 falhas. Gasta ouro de verdade: confira os valores antes de ligar. Os Termos do jogo permitem automação.
  - **Metas de item**: escolha o item, a moeda (Coins ou Gemas), o preço máximo por unidade e, se quiser, a quantidade mínima. O preço aceita o número curto com a escala ao lado: **Unidade, Mil, Milhão, Bilhão ou Trilhão** (50 + Mil = 50.000; 1,5 + Milhão = 1.500.000), e o total aparece embaixo do campo.
  - **Metas de pokémon**: espécie (opcional), só shiny, potência mínima e nota mínima, com preço máximo. Precisa de pelo menos um filtro.
  - **Aviso**: notificação do Windows, som (dá para desligar), ponto no ícone **Mercado** e uma lista **Encontrados**, com o botão "Ir para a oferta". Cada oferta avisa uma vez só.
  - **Ir para a oferta**: abre a conta e pede ao próprio jogo para mostrar aquela oferta (o mesmo que clicar no link de um anúncio do alto-falante no chat dele), pronta para você comprar à mão. O monitor **pausa por 3 minutos** para as consultas dele não trocarem a tela do mercado enquanto você olha; volta sozinho, ao clicar em "Retomar agora" ou ao voltar para a aba Mercado.
  - **Como vigia**: uma conta aberta do jogo (você escolhe qual) faz, a cada 8 s a 1 min, as mesmas consultas de leitura que a tela do mercado do jogo faz, e o app compara com as metas. Metas, avisos e histórico ficam só neste computador. Por ser consulta de leitura, não muda nada na conta, mas consultas automáticas seguidas podem não agradar ao jogo: use intervalos maiores se quiser menos movimento.
  - **Mais seções do Mercado** (todas **só leitura**): **Catálogo** (menor preço de cada item em Coins e Gemas, por categoria, e os vendedores de um item, com "Ir para a oferta" e "Criar meta"), **Meus anúncios** (o que você tem à venda) e **Diamantes** (ofertas em Coins ou Gemas, do menor para o maior preço).
- **Guia** (barra lateral; mesma base de dados, só leitura): **Farm** (abates, capturas, shinies, XP, Coins e drops da sessão por conta aberta, e rendimento por hunt em XP/h, Coins/h e abates/h), **Hunts e chefes** (duas sub-abas: a enciclopédia de hunts, com filtros por nível, fraqueza e pedra; o ouro de cada abate, as pedras que caem e a chance de captura seguem as regras da Wiki de 25/10/2026, e **Chefes e bosses diários**, com a calculadora de drops e Boss Tokens em cartões — média esperada, com sorte, margem segura e dias — e um cartão por chefe com os drops oficiais e o botão "Simular tokens deste chefe").
  - **Histórico de menor preço**: cada leitura do catálogo grava o menor preço de cada item (Coins e Gemas) neste computador, por 7 dias. O botão **Histórico** do Catálogo mostra mínimo, máximo, mediana, variação e gráfico, e a linha marca "↓ queda" quando o preço está 25% ou mais abaixo da mediana. Só cresce enquanto o app consulta (meta de item ligada ou "Atualizar preços").
  - **Mega Stones no Catálogo**: categoria própria com as Mega Stones (comuns e shiny) e os fragmentos. Os nomes e ids vêm da lista que o próprio jogo envia ao entrar na conta, então a categoria aparece depois do login e acompanha as pedras novas que o jogo lançar.
  - **Aviso de queda forte**: nas metas de item ligadas, o app avisa (Windows, som e lista Encontrados) quando o menor preço fica 25% ou mais abaixo da mediana de 7 dias (precisa de 4 pontos de histórico). Repete só depois de 6 h ou se cair mais 10%.
  - **Preço sugerido ao anunciar**: no painel Histórico de cada item, "vender rápido" (1% abaixo do menor preço de agora) e "preço de mercado" (mediana de 7 dias), com quanto você recebe depois dos 15% de comissão. Em **Meus anúncios**, cada item mostra a faixa sugerida de hoje. É só uma referência; você anuncia à mão no jogo.
  - **Farm completo**: além de abates, capturas, XP e Coins, mostra **nocautes** (e o XP perdido), **custos** (bolas, poções, revives e tokens de boss; a preço de loja) e **lucro líquido**, **XP/h sem bônus** (para comparar sessões com bônus diferentes) e **drops raros por hora**, com quanto falta para fabricar a Casa, a Bicicleta, a Shiny Stone, a Mega Stone ou o Ovo Shiny (10 fragmentos).
  - **Hunts**: o nível e a região de cada hunt são lidos da lista que o próprio jogo manda à conta (hunts novas aparecem sem detalhes) e, em "Estimar XP/h e Coins/h com o meu ritmo", o campo **Meu ritmo** estima o XP/h e os Coins/h de cada hunt com o seu ritmo de abates e o multiplicador de XP que o servidor informa.
  - **Pensão da feira**: em **Meus anúncios**, o pokémon mostra quanto falta para a pensão acabar e voltar ao Depot, e o app avisa pelo Windows com a antecedência que você escolher (1 a 24 h).
  - **Lembretes da agenda** (na aba Fórmulas do Guia): aviso do Windows minutos antes da Guerra de Guilds, do Showdown, da virada semanal ou do dia e dos prêmios e campeonatos do mês. **Tabelas de referência**: casas, bicicletas, ovos, pokébolas (por estágio), ouro por abate, pedras que caem, recarga dos golpes, Dias Sazonais, potências, qualidade, remédios, regiões, escada de captura e Outlands.
  - **Fórmulas** (no Guia): fórmulas da Wiki — agenda do jogo (guerra, Showdown, viradas, campeonatos), nível e XP (com o XP/h do Farm), bônus de XP, Boost dos Atrasados, taxas do Mercado (e quanto anunciar para receber um valor), refino, captura por bola e estágio, ouro por abate, shiny, Ovo Shiny, raridades da Outland, pontos do canal da Kick, oferenda, tipos e dano (com o tipo do dia) e nível nas arenas. Na calculadora "Nasceu bom?" há também o Top % do IV entre shinies, avisos de dados impossíveis, a faixa do Mercado, a recarga dos golpes e o nível efetivo nas arenas. A lista completa de melhorias está em `MELHORIAS-WIKI.md`.
  - **Altar de oferendas** (só leitura): lê o seu Depot e mostra quem o Auto Selecionar do jogo pegaria (abaixo da nota mínima do seu Auto Coleção, nunca shiny, P5, Coleção, vitrine ou com item), como ficam as roletas de 5 (chance de pedra, `Nada` e fatia de cada pedra) e quantas pedras devem sair. **O app não oferece nada**: o botão **Ir para a Oferenda** só abre a conta e navega até Mochila → Oferenda; o giro é feito por você, no jogo, que pede confirmação (os pokémon oferecidos somem para sempre).
  - **Fora do app (de propósito)**: comprar automaticamente no Mercado da Comunidade, comprar, vender, cancelar anúncios e o ato de oferendar (sacrificar pokémon) da extensão Rotom Sniper não foram implementados; do Altar só existe a parte de leitura. Fazem o jogo gastar moeda ou apagar pokémon sem volta; o próprio jogo já tem essas telas, com as proteções dele.
- **/hunt**: botão acima do pokémon em campo. A janela é solta: arraste pelo cabeçalho e redimensione pelas bordas.

## Licença

O código deste app (de Renatex) é distribuído sob a **GNU Affero General Public License v3.0** (arquivo [LICENSE](LICENSE)): você pode usar, estudar, modificar e redistribuir, desde que mantenha a mesma licença, os créditos e o código-fonte disponível para quem receber o programa (inclusive por rede).

A licença cobre só o que é do autor. Estas partes têm donos e termos próprios e **não** passam a ser AGPL: a extensão /hunt (Liang, pasta hunt/), partes do PokeIdle Deck (Artur Bruno, MIT, ver PokeIdleDeck-LICENSE.txt), os dados de itens e hunts da Rotom Sniper (data/market-items.js e data/market-hunts.js), o código adaptado do PokeFarm (MIT, PokeFarm-LICENSE.txt), os ícones Tabler (MIT), a fonte Press Start 2P (OFL), os dados da PokeAPI, e o nome e a arte do Pokémon e do PokeIdle, que pertencem aos respectivos donos. O app é um projeto de fã, pensado para uso pessoal.

## Compartilhar com terceiros

- O executável e o código **não contêm dados pessoais**: logins e preferências ficam só na pasta de dados do
  usuário que usa o app (veja PRIVACIDADE.md).
- A pasta `hunt/` contém a extensão "/hunt for PokeIdle" de **Liang**, sem alterações. Para distribuir o app,
  peça autorização ao autor ou apague a pasta `hunt/` (o app funciona sem ela).
- Projeto de fã, sem vínculo oficial. Pokémon © Nintendo / Game Freak / Creatures / The Pokémon Company.

## Créditos

- Aplicação desenvolvida por Renatex
- Extensão /hunt desenvolvida por Liang
- Ideias da aba Automação (caça automática, poção pelo risco e Auto Captura): extensão Pokeidle Bot Manager (samufelassis-bit); o código é deste app
- Aba Mercado: código próprio. A lista de itens negociáveis e a base de hunts e chefes (`data/market-items.js`, `data/market-hunts.js`) vêm da extensão Rotom Sniper (terceiros, sem licença no pacote); para distribuir o app, peça autorização ao autor dela ou apague esses dois arquivos e a seção Hunts e chefes
- Modelo de calculadora desenvolvido pelo Guia PokeIdle da guild HardToCapture
- Jogo: PokeIdle.io
- Ícones da interface: [Tabler Icons](https://tabler.io/icons) (MIT, © Paweł Kuna; texto em `assets/ui/TABLER-LICENSE.txt`)
- Arte da paisagem (`assets/arte/paisagem.webp`): imagem em pixel art escolhida pelo autor do app como base do visual; os personagens Pokémon nela são © Nintendo / Game Freak / Creatures / The Pokémon Company
- Dados de espécies e sprites: PokeAPI (pokeapi.co), embutidos no app
- Fonte: Segoe UI © Microsoft, usada como fonte do sistema do Windows (não é distribuída com o app)
- Pokémon: Nintendo / Game Freak / Creatures / The Pokémon Company