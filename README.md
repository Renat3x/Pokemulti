# Pokemon Idle IO - Multi

App desktop (Electron) que mostra de 1 a 4 contas do [PokeIdle](https://pokeidle.io) ao mesmo tempo,
cada uma com login e cookies isolados. Inclui uma calculadora de pokémon ("Nasceu bom?") e a janela
"Onde caçar?" (extensão /hunt) dentro do jogo.

Por **Renatex**. Veja [PRIVACIDADE.md](PRIVACIDADE.md): o app não coleta nem envia dados.

## Rodar

Requer Node.js 18+.

    npm install
    npm start

## Gerar executável do Windows

    npm run dist

O arquivo portátil sai na pasta `dist/`.

## Uso

- Botões **1 / 2 / 3 / 4 contas** na barra superior. Contas fechadas param de jogar; o login continua salvo.
- Barra de cada conta: renomear, 🧮 (avaliar o pokémon da ficha aberta), som, zoom, início, recarregar,
  ampliar (⤢) e "Sair" (apaga o login daquela conta).
- **Calculadora**: botão "Calculadora" na barra superior. Funciona 100% offline. Abas: Avaliar (com "E se?", "Evolução e Mega" e o modo experimento), Comparar (duas fichas lado a lado), Histórico e Critérios. O Histórico é o acervo da calibração da nota: cada ficha com nota oficial ajusta o modelo, há validação "deixa um de fora" e exportação/importação em CSV e JSON (tudo local).
- **Opções**: fechar para a bandeja (as contas continuam jogando) e iniciar com o Windows.
- **Status**: uso de memória do app, com medidores e gráfico (total, por conta, interface e núcleo).
- **Streams**: buffs de XP de stream em cada conta, com abas Twitch (4 lives = +22,5%) e Kick (bônus resgatado com pontos, 1h por resgate). O botão fica vermelho só se nenhuma conta tiver XP de stream ativo, e o app avisa (na tela e pelo Windows) quando um buff cair. Os buffs são lidos só dos bônus de XP do jogo (barra lateral e janela "Bônus de XP"), nunca do chat.
- **/hunt**: botão acima do pokémon em campo. A janela é solta: arraste pelo cabeçalho e redimensione pelas bordas.

## Compartilhar com terceiros

- O executável e o código **não contêm dados pessoais**: logins e preferências ficam só na pasta de dados do
  usuário que usa o app (veja PRIVACIDADE.md).
- A pasta `hunt/` contém a extensão "/hunt for PokeIdle" de **Liang**, sem alterações. Para distribuir o app,
  peça autorização ao autor ou apague a pasta `hunt/` (o app funciona sem ela).
- Projeto de fã, sem vínculo oficial. Pokémon © Nintendo / Game Freak / Creatures / The Pokémon Company.

## Créditos

- Aplicação desenvolvida por Renatex
- Extensão /hunt desenvolvida por Liang
- Modelo de calculadora desenvolvido pelo Guia PokeIdle da guild HardToCapture
- Jogo: PokeIdle.io
- Dados de espécies e sprites: PokeAPI (pokeapi.co), embutidos no app
- Fonte: Segoe UI © Microsoft, usada como fonte do sistema do Windows (não é distribuída com o app)
- Pokémon: Nintendo / Game Freak / Creatures / The Pokémon Company