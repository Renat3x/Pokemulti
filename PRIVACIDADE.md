# Privacidade e dados

**Uso pessoal.** O app não coleta nem envia nenhuma informação a ninguém e não tem servidor próprio: tudo o que ele guarda fica só neste computador, na pasta abaixo, e você pode apagar quando quiser.

**Resumo: o app não coleta, não envia e não vende dados. Não tem telemetria, analytics, relatório de erros,
atualização automática nem conta própria.**

## O que o app guarda (somente no seu computador)

Pasta de dados: `%APPDATA%\pokeidle-multi\`

| O quê | Onde | Para quê |
| --- | --- | --- |
| Login e cookies de cada conta do jogo | partições `persist:conta0..3` (isoladas entre si) | manter você logado |
| Nome de cada conta, som, zoom, quantidade de contas, conta ampliada, calculadora aberta e largura do painel da calculadora | `localStorage` da interface (`pokeidle-multi-state-v1`) | lembrar suas preferências |
| **Histórico de fichas = acervo da calibração.** Por registro: data, conta (nome que você deu), origem (ficha, experimento, migrada, embutida), espécie, stats-base já com o refino, os 6 IVs, qualidade, potência, shiny, se é Lendário/Mítico, nível, nota estimada, nota oficial (separada, só quando existe), veredito e um identificador (nº de identidade do pokémon no jogo, quando a ficha traz, ou uma chave calculada do nascimento, para o mesmo pokémon virar um registro só) | `localStorage` da calculadora (`pk_hist3`) | consultar, comparar, exportar e calibrar a nota |
| Modelo da nota ativo (parâmetros e erros da validação "deixa um de fora") | `localStorage` da calculadora (`pk_modelo`) | usar a mesma calibração entre aberturas |
| Cópia da versão anterior do histórico e da calibração (só se você já usava) | `localStorage` da calculadora (`pk_hist2`, `pk_calib2`), mantidas após migrar | não perder nada; somem com "Apagar histórico e calibração" |
| Ajustes do app (fechar para a bandeja, iniciar com o Windows, iniciar na bandeja, limpeza do cache) | `settings.json` na pasta de dados | lembrar as opções |
| Tela Ajustes > Memória e cache: uso de memória do app (métricas dos próprios processos, com um PowerShell do Windows só de leitura para separar o que eles dividem, e RAM do PC) e tamanho do cache; limite de alerta de memória | **nada de memória é gravado**: só fica na memória enquanto o app está aberto; o limite de alerta fica em `localStorage` (`pim-sistema-v1`); o aviso de memória alta é uma notificação local do Windows | mostrar o uso e avisar quando passar do limite |
| Limpeza automática do cache (3, 6 ou 12 horas; 6 h por padrão; "Não" desliga) | `settings.json` (`limpezaHoras`) | limpar os caches do app sozinho; "Otimizar agora" faz a mesma limpeza na hora. Só apaga cache (rede, código, shaders): logins, cookies e dados dos sites ficam |
| Tamanho do texto da calculadora (A− / A+) | `localStorage` da calculadora (`pk_zoom`) | lembrar o zoom |
| **Aba Lives:** canais da Twitch e da Kick (os que você adicionou e os oficiais que o jogo informa), posição e tamanho de cada bloco, qualidade, colunas, intervalo de verificação, limites de lives por conta, as chaves (automático, Twitch e Kick econômicas, bloquear imagens, esconder fora de tela, faixa de pontos) e se você já escolheu abrir as lives sem entrar em todas as contas | `localStorage` da interface (`pim-lives-v1`) | lembrar os canais e o layout das lives |
| Login da Twitch e da Kick de cada conta das lives (de 1 a 4; vale para todos os blocos e janelas de login daquela conta) | partições `persist:lives`, `persist:lives-b`, `-c` e `-d`, separadas entre si e das contas do jogo | manter você logado nas lives |
| **Aba Mercado:** suas metas (item ou pokémon, moeda, preço máximo, filtros), a conta que vigia, o intervalo, o som, a lista dos últimos 60 avisos (texto da oferta, vendedor, hora) e os números das últimas 400 ofertas já avisadas, para não avisar duas vezes | `localStorage` da interface (`pim-mercado-v1`) | lembrar as metas e mostrar o que foi encontrado |
| **Guia, Farm:** totais da sessão e rendimento por hunt de cada conta (abates, capturas, shinies, XP, Coins, tempo, drops) | `localStorage` da interface (`pim-mercado-farm-v1`) | mostrar o farm e o ranking de hunts; "Zerar sessão" e "Zerar hunts" apagam |
| **Tela PvP, times guardados:** nome, ids dos pokémon, casas e formação de até 20 times por conta | `localStorage` da interface (`pim-pvp-salvos`) | trocar de time |
| **Tela PvP:** o time montado de cada conta (ids dos pokémon, casas e formação), o time adversário (espécies, nível e nome do jogador da luta colada), as espécies já lidas numa conta (nome, tipos, alcance e a hunt onde aparece), o catálogo de espécies do jogo (nome, tipos e alcance; relido a cada 3 dias) e o meta da semana baixado do tracker (as 200 espécies mais usadas por temporada e faixa, com os números públicos do tracker) | `localStorage` da interface (`pim-pvp-times`, `pim-pvp-especies`, `pim-pvp-adv`, `pim-pvp-catalogo`) e `pvp-meta.json` na pasta de dados | lembrar o time e mostrar o meta sem baixar de novo (12 h) |
| Extensão /hunt: posição e tamanho da janela, preferências (ordem, filtros), pokémon escolhido à mão e geometria das hunts já medidas (`pokeidle-hunt:flutuante:v1`, `:prefs:v1`, `:alvo:v1`, `:geo:v3`) | `localStorage` do pokeidle.io, dentro da partição de cada conta | lembrar a janela e melhorar a estimativa de abates |

Nada disso sai do computador. Para apagar:
- **Login de uma conta (e os dados do /hunt dela):** menu "⋯" da conta > "Sair desta conta".
- **Login da Twitch/Kick e canais das lives:** tela Lives → "Contas das lives" → "Sair desta conta" apaga o login (Twitch e Kick) daquela conta; "Limpar lista" apaga os canais (Kick, Twitch ou tudo) e o ✕ do bloco remove um canal (ele não volta a ser importado do jogo). Apagar o canal também apaga o tamanho e a posição dele.
- **Histórico e calibração (apagam juntos):** aba "Critérios" → "Apagar histórico e calibração" remove o histórico, o modelo salvo e as cópias antigas. As 7 fichas reais que já vinham no app continuam como reserva do modelo (elas não saem do código). O zoom da calculadora (A− / A+) é guardado à parte e volta ao normal clicando em A− ou A+ até chegar a 100% (ou apagando a pasta de dados).
- **Registros do histórico:** aba "Histórico" → "Limpar histórico" (todos) ou o ✕ de cada linha. Apagar uma ficha com nota oficial tira esse ponto da calibração; o modelo é refeito na hora.
- **Exportar e importar:** "CSV" e "JSON" salvam um arquivo onde você escolher; "Importar JSON" só lê o arquivo que você apontar. Nada é enviado pela rede. O JSON contém todos os campos do histórico acima, inclusive os nomes de conta que você deu. Antes de compartilhar um arquivo exportado, confira se pode mostrar esses nomes.
- **Limpeza do cache:** Ajustes > Memória e cache > "Otimizar agora".
- **Tudo:** feche o app e apague a pasta `%APPDATA%\pokeidle-multi\`.

## O que o app envia pela rede

- **A interface do app (janela principal, tela de abertura e calculadora): nada.** Todas as requisições
  http(s)/ws da interface são bloqueadas por código (`main.js`) e a calculadora tem uma política de
  segurança (CSP) que proíbe conexões (`connect-src 'none'`).
- A calculadora usa dados de espécies e sprites **embutidos** (PokeAPI, baixados uma vez durante o desenvolvimento).
  Não consulta nenhum serviço em tempo de uso.
- A extensão /hunt só lê o que o próprio jogo já recebe e os arquivos do próprio pokeidle.io. Não envia nada a terceiros. Só quando alguém abre a **Shiny WishList** no painel dela, o app busca a lista pública em pokeidleguide.io (ou no endereço reserva pokeidle-gg.pages.dev), sem cookie e sem nenhum dado da conta, e guarda por 5 min. "Fechar para a bandeja" só esconde a janela: nada é enviado.
- **Mercado > Preços de pokémon > Vale a pena?:** a conta é feita na própria conta do jogo, com a /hunt e os módulos públicos do pokeidle.io. As fichas dos pokémon anunciados ficam só na memória da página (até 400). "Buscar no Mercado" faz a mesma consulta de leitura da tela do mercado do jogo. Nada é gravado nem enviado a terceiros.
- **Guia > Bestiário e Shiny WishList:** o Bestiário lê a Pokédex que o jogo já manda a cada conta (abates por espécie) e faz a conta na própria conta, com os módulos públicos do pokeidle.io. A Shiny WishList busca a lista pública do pokeidleguide.io só quando você abre a aba ou clica em Atualizar, sem cookie e sem nenhum dado das contas; o cruzamento com os seus shinies é feito neste computador.
- **Tela PvP:** a caixa e o poder na luta são calculados dentro da própria conta, com os módulos públicos do pokeidle.io e os dados que o jogo já manda (da mensagem do PvP, só o time salvo: ids e casas). O meta da semana vem do tracker público do jogo (pokeidle.io/tracker/api/meta): o app pede só quando você abre a tela PvP ou troca a faixa ou a temporada, sem cookie e sem nenhum dado das contas, e guarda por 12 h. O **Simular luta** lê na própria conta a ficha de combate dos pokémon do seu time (stats, golpes, Z-Move, IV de Speed e passiva) e a das espécies do adversário, e faz as 200 lutas neste computador; só a opção "Com passivas" e o nível do adversário ficam guardados (`pim-pvp-sim-pas`, `pim-pvp-sim-nivel`). Nada é enviado.
- **As contas do jogo** carregam pokeidle.io (e, no login, o Google), como em qualquer navegador. Esses sites têm
  suas próprias políticas de privacidade; o app não intermedia nem registra essa comunicação.
- **A aba Lives** abre as páginas da Twitch e da Kick (vídeo e chat), como um navegador. Para saber quais canais estão
  no ar, o processo principal do app consulta, deste computador, a API pública da Kick (`kick.com/api/v2/channels/<canal>`)
  e o GraphQL da Twitch (`gql.twitch.tv`) — e, se o GraphQL não responder, a página pública de cada canal (`twitch.tv/<canal>`) —, só para **ler** online/offline dos canais da sua lista, sem enviar cookies. Não envia login, token
  nem dados seus a ninguém além desses dois sites. A lista de canais oficiais é lida das mensagens que o próprio jogo já
  recebe (campos "oficiais" dos bônus Twitch e Kick). A faixa de pontos do chat só reduz o que aparece na tela e clica no
  bônus de pontos do canal. O app **não** verifica atualizações nem consulta o GitHub.
- **Bônus de stream (aba Lives):** o app lê, das mensagens de **estado** que o jogo já recebe (só "welcome" e "estado": o tipo é conferido no começo da mensagem, então o **chat do jogo e as demais mensagens nunca são lidos**), a Twitch e a Kick vinculadas a cada conta do PokeIdle (usuário), o % de bônus e até quando cada bônus resgatado vale. Serve para mostrar o bônus, casar cada conta das lives com a conta do PokeIdle e avisar quando um bônus acabar. Fica só na memória; nada é gravado nem enviado. Não há mais leitura da tela do jogo nem clique em botões para isso.
- **Mercado (aba Mercado):** o app lê as mensagens "market" (listas de ofertas e seus anúncios; o histórico de vendas nunca é lido), os eventos de batalha e de mercado (abates, capturas, drops, XP, Coins, compras e vendas suas), o seu saldo (Coins, Gemas, Diamantes) e a hunt atual, que o jogo já envia à conta. O chat nunca é lido. De tempos em tempos, pede ao próprio jogo, pela conexão que a conta já tem, consultas de **leitura** da tela do mercado (resumo de itens, vendedores de um item, lista de pokémon, diamantes, seus anúncios e um anúncio avulso). No Mercado da Comunidade o app só aceita esses pedidos: não existe compra, venda, cancelamento nem oferta. Metas, avisos e os números do farm ficam só neste computador (`localStorage`); nada é enviado a terceiros. O aviso é uma notificação local do Windows.
- **Recompra (Automação > Recompra, desligada de fábrica):** com ela ligada numa conta, o app usa o estoque e o ouro que o jogo já envia e, abaixo do limite que você definiu, manda ao jogo o mesmo pedido do botão Comprar do Market do NPC, pela conexão que a conta já tem. Lê a lista pública de itens do próprio jogo (`/assets/items.json`). Os valores ficam só neste computador (`pim-recompra-v1`), e o registro das compras fica só na memória.
- **Automação (Automação > Caça, as duas desligadas de fábrica):** com uma delas ligada numa conta, o app usa o estado que o jogo já envia (hunt atual, Centro e combate, a barra da poção) e a conta do /hunt, feita neste computador, e manda ao jogo, pela conexão que a conta já tem, o mesmo pedido do botão dele: entrar numa hunt (caça automática) ou mexer na barra da poção (poção pelo risco). O chat não é lido. As escolhas ficam só neste computador (`pim-automacao-v1`), e o registro fica só na memória. Nada é enviado a terceiros.
- **Twitch econômica** só reduz o peso do vídeo (160p, mudo, blocos compactos); os pontos do canal continuam vindo e nenhuma página entra em salas de chat extras. Nas páginas da Twitch/Kick, o app sempre bloqueia domínios conhecidos de propaganda e rastreamento; "Bloquear imagens" impede também o carregamento de imagens.
- **Menos animações** só faz a página ver o "reduzir movimento" do sistema (no jogo, opção em Ajustes; nas lives, sempre). Nada é enviado.
- **Saldo de pontos das lives:** na Twitch o app lê o número que o rodapé do chat já mostra; na Kick, faz de dentro da página do chat a mesma consulta de saldo que o botão de pontos dela faz, com o login daquela conta das lives. O número só aparece no bloco; não é guardado nem enviado.
- **Resgate dos pontos das lives** (desligado de fábrica; ligado por conta em Contas das lives, e o Resgate em lote só na mão, com confirmação): roda na página da live aberta, com o login daquela conta das lives. Na Kick, a página faz as mesmas chamadas do botão de pontos do chat (saldo, bônus do canal e o resgate). Na Twitch, a página lê a lista dos bônus do canal pela API do site (só leitura) e resgata clicando no botão dos pontos, no bônus e no "Resgatar". O baú, a raid e o momento também são clicados na página. Nada disso usa o login fora da página, simula audiência ou passa pela checagem anti-robô. O **registro dos resgates** (hora, conta, site, canal e o que houve) fica só neste computador (`localStorage`), por 7 dias, e pode ser limpo na própria janela.
- **Voto no TopIdle:** o app lê a resposta que o jogo já recebe do servidor dele quando a conta entra e depois de cada voto (se o voto liberou, quando libera e o link de votar com o nick). Não faz pedido nenhum. O botão Votar abre esse link no navegador escolhido.
- A tela "Contas das lives" só confere, neste computador, se existem os cookies de login da Twitch e da Kick (e o nome de usuário da
  Twitch) para mostrar "conectada"; os valores dos tokens não saem do processo principal do app.
- Para o login do Google funcionar, o navegador embutido das contas se apresenta aos sites como um Chrome comum (cabeçalhos
  `Sec-CH-UA`). Isso não envia nenhum dado a mais.
- "Abrir no Edge" só abre, no navegador do Windows, endereços de kick.com, twitch.tv e pokeidle.io (a sessão do Edge é a dele).

## Compartilhando o app

O executável (`dist/`) e o código-fonte não incluem logins, cookies nem preferências: esses ficam na pasta de
dados de quem usa. Antes de compartilhar o código-fonte, não inclua `node_modules/` nem `dist/`.
Se a opção "Iniciar com o Windows" estiver ligada, o app registra uma entrada de inicialização do Windows para o próprio usuário (nada mais é instalado); desligar a opção remove a entrada.
Confira também a observação sobre a pasta `hunt/` (extensão de terceiros) no README.