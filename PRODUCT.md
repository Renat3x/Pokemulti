# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

App desktop para Windows feito em Electron (interface em HTML/CSS/JS), distribuído como `.exe` portátil.

## Users

Jogadores de [PokeIdle](https://pokeidle.io) que mantêm várias contas (1 a 4) abertas ao mesmo tempo. O app começou como ferramenta pessoal do autor (Renatex) e está indo para uso público: quem baixa o exe pelo GitHub, muitas vezes sem saber programar, e deixa o app rodando por horas enquanto as contas caçam sozinhas.

## Product Purpose

Rodar de 1 a 4 contas do PokeIdle numa janela só, cada uma com login e cookies isolados, gastando o mínimo de CPU, memória e rede. Esse é o trabalho central: as demais funções (lives, mercado, calculadora) existem em volta dele. Sucesso é o jogador deixar as contas jogando o dia todo num PC comum sem a máquina pesar.

## Positioning

Um único app que junta as várias contas, os bônus de stream e as ferramentas do jogador, desenhado para consumo baixo (Modo Economia e ULTRA por conta, otimização de cache, lives leves) e sem enviar nenhum dado para fora do computador.

## Operating Context

- O app fica aberto por longos períodos, muitas vezes minimizado na bandeja, com as contas caçando em modo idle.
- O jogador alterna entre a grade de contas (tela Jogo), a tela Lives (vídeos e chats da Twitch e da Kick para o bônus de stream), o Mercado e a calculadora em painel lateral.
- Avisos chegam por notificação do Windows (bônus de stream caindo, ofertas dentro da meta, quedas de preço, pensão, agenda do jogo).
- Barra lateral só com lugares: Jogo, Lives, Mercado, Guia e Ajustes; a calculadora abre pelo botão na faixa do Jogo.

## Capabilities and Constraints

- 1 a 4 contas do jogo em `<webview>` com partições isoladas; Modo Economia e ULTRA por conta; menos animações; conta que cai volta sozinha; Memória e cache com "Otimizar agora"; uma instância só; bandeja.
- Lives: bônus de stream lido das mensagens do próprio jogo; lives desligadas (consumo zero), lives automáticas, contas das lives casadas com as contas do jogo; 2 lives da Twitch e 2 da Kick por conta de fábrica; propaganda e rastreadores sempre bloqueados.
- Mercado: metas de item e de pokémon, catálogo com histórico de 7 dias, aviso de queda forte, preço sugerido, farm, hunts, chefes e agenda do jogo. Sem automação: o app só lê e calcula, e consulta o jogo quando a pessoa clica (Termos do PokeIdle de 27/12/2026). No Mercado da Comunidade é só leitura: o app não compra, vende, cancela nem oferece nada; o jogador faz à mão no jogo.
- Calculadora "Nasceu bom?": funciona offline, com abas Avaliar, Comparar, Histórico e Critérios.
- Interface em português do Brasil, com os termos do próprio jogo (Coins, Gemas, Outland, hunts, Boss Tokens).
- Aparência única (desde 25/10/2026): paisagem 16-bit ao pôr do sol como fundo do Jogo e faixa de cada tela; tokens em `tokens.css`.
- Dados do jogo vêm do próprio jogo (mensagens de estado, código público) e da Wiki; o formato não foi validado com todas as contas reais.

## Brand Commitments

- Nome: **Pokemulti** (antes "Pokemon Idle IO - Multi"). Autor: Renatex.
- Licença AGPL-3.0 para o código do autor; partes de terceiros (/hunt de Liang, dados Rotom, ícones Tabler, PokeFarm, PokeAPI, arte de Pokémon/PokeIdle) mantêm as próprias licenças.
- Mascote em uso: Squirtle de óculos escuros em pixel art (`assets/turtle.png`, `assets/head.png`).

## Evidence on Hand

- Documentação: `README.md`, `PRIVACIDADE.md`, `MELHORIAS-WIKI.md`, `LICENSE`.
- Prints do app e um vídeo de divulgação em `Downloads/pokemulti-video` (cenas e `out/pokemulti-reel.mp4`).
- Não há depoimentos, número de usuários, métricas de consumo medidas ou avaliações: não inventar.

## Product Principles

1. **Leve antes de bonito.** Toda tela e todo efeito precisam caber num PC comum com 4 contas e lives abertas; consumo baixo é requisito, não otimização opcional.
2. **Nada sai do computador.** O app não coleta nem envia dados; logins, metas, histórico e preferências ficam só locais.
3. **As contas são o centro.** Lives, mercado e calculadora apoiam as contas jogando; não podem atrapalhar nem competir com elas.
4. **Feito para quem não programa.** Baixar, abrir e usar sem configurar nada; o padrão já tem que funcionar bem.
5. **Fala a língua do jogo.** Termos, números e regras seguem o PokeIdle e a Wiki.
