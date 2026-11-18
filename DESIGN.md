---
name: Pokemulti
description: Várias contas do PokeIdle numa janela só, jogando sobre a paisagem 16-bit do pôr do sol.
colors:
  chao: "#0c1233"
  trilho: "#142673"
  sup-1: "#131b45"
  sup-2: "#1b2558"
  sup-3: "#24306a"
  sup-campo: "#0a0f2b"
  filete: "rgba(150, 172, 255, .16)"
  filete-forte: "rgba(150, 172, 255, .3)"
  tinta: "#eef2ff"
  tinta-2: "#aeb8de"
  tinta-3: "#8591c2"
  sol: "#ffc24d"
  sol-hover: "#ffd47a"
  sol-tinta: "#2a1605"
  mar: "#5cc8ff"
  poente: "#ff9a4d"
  ok: "#4ad991"
  perigo: "#ff5f6d"
  perigo-fundo: "#c42f3d"
  twitch: "#6b3fd6"
  kick: "#2d7d12"
typography:
  display:
    fontFamily: "Segoe UI, system-ui, -apple-system, Roboto, sans-serif"
    fontSize: "28px"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-.01em"
    fontFeature: "tnum"
  headline:
    fontFamily: "Segoe UI, system-ui, -apple-system, Roboto, sans-serif"
    fontSize: "20px"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-.01em"
  title:
    fontFamily: "Segoe UI, system-ui, -apple-system, Roboto, sans-serif"
    fontSize: "16px"
    fontWeight: 700
    lineHeight: 1.3
  body:
    fontFamily: "Segoe UI, system-ui, -apple-system, Roboto, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
  body-sm:
    fontFamily: "Segoe UI, system-ui, -apple-system, Roboto, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "Segoe UI, system-ui, -apple-system, Roboto, sans-serif"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: 1.4
rounded:
  pixel: "1px"
  r-1: "6px"
  r-2: "8px"
  r-3: "12px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "28px"
components:
  button:
    backgroundColor: "{colors.sup-2}"
    textColor: "{colors.tinta}"
    typography: "{typography.label}"
    rounded: "{rounded.r-2}"
    padding: "7px 12px"
  button-hover:
    backgroundColor: "{colors.sup-3}"
  button-primary:
    backgroundColor: "{colors.sol}"
    textColor: "{colors.sol-tinta}"
    rounded: "{rounded.r-2}"
    padding: "7px 12px"
  button-primary-hover:
    backgroundColor: "{colors.sol-hover}"
  button-danger:
    backgroundColor: "{colors.perigo-fundo}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.r-2}"
    padding: "7px 12px"
  seg:
    backgroundColor: "{colors.sup-campo}"
    rounded: "{rounded.r-2}"
    padding: "2px"
  seg-option:
    textColor: "{colors.tinta-2}"
    rounded: "{rounded.r-1}"
    padding: "5px 11px"
  seg-option-selected:
    backgroundColor: "{colors.sol}"
    textColor: "{colors.sol-tinta}"
  tab:
    textColor: "{colors.tinta-2}"
    typography: "{typography.body}"
    padding: "8px 10px 12px"
  tab-selected:
    textColor: "{colors.tinta}"
  filter-chip:
    textColor: "{colors.tinta-2}"
    rounded: "{rounded.r-1}"
    padding: "5px 11px"
  filter-chip-selected:
    textColor: "{colors.sol}"
  switch:
    backgroundColor: "#27326b"
    rounded: "999px"
    width: "40px"
    height: "22px"
  switch-on:
    backgroundColor: "{colors.sol}"
  card:
    backgroundColor: "{colors.sup-1}"
    rounded: "{rounded.r-3}"
    padding: "14px 16px"
  chip:
    typography: "{typography.label}"
    rounded: "{rounded.r-1}"
    padding: "2px 8px"
  input:
    backgroundColor: "{colors.sup-campo}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.r-2}"
    padding: "7px 10px"
  rail:
    backgroundColor: "{colors.trilho}"
    width: "72px"
  rail-item-selected:
    backgroundColor: "{colors.sol}"
    textColor: "{colors.sol-tinta}"
    rounded: "{rounded.r-2}"
    width: "60px"
  status-dot:
    backgroundColor: "{colors.ok}"
    rounded: "{rounded.pixel}"
    size: "8px"
---

# Design System: Pokemulti

## Overview

**Creative North Star: "A janela para a região"**

O Pokemulti é uma janela para uma região de pixel art: as contas jogam sobre a paisagem 16-bit do pôr do sol (`assets/arte/paisagem.webp`, enviada pelo autor em 25/10/2026, origem em `paisagem.webp.json`) e cada outra tela abre com um trecho da mesma paisagem. Toda a paleta sai dessa arte: o chão é o céu já escuro, o trilho é o cobalto do céu, o ouro é o sol, o azul claro é o mar, o laranja é o poente.

A interface em volta da arte é plana e quieta: superfícies azul-noite com filete frio, uma família de texto só (Segoe UI) numa escala curta, e um único destaque quente reservado ao que está escolhido ou é a ação principal. A pixel art aparece só como ilustração (paisagem e sprites em tamanho natural); texto e números são sempre da fonte do sistema. Há um tema só: os antigos Moderno e Pixel deixaram de existir.

A densidade é de ferramenta que fica aberta o dia todo: controles de 13px, linhas de lista de 9 a 12px de respiro, nada que puxe o olho enquanto as contas jogam. O que chama atenção é estado: pontos quadrados como pixels, chips de cor por função e o ouro do selecionado.

**Key Characteristics:**
- Uma paisagem, vários recortes: fundo do Jogo e faixa panorama no topo de cada outra tela.
- Superfícies planas em azul-noite, separadas por filetes frios, sem gradientes decorativos.
- Ouro do sol só para selecionado e ação principal; mar para foco e informação; poente para alerta.
- Um controle por ideia: aba sublinhada, seletor de um valor, chips de filtro, interruptor.
- Pontos de estado quadrados, como pixels; sprites 96×96 sempre nítidos.

## Colors

Paleta noturna tirada da própria arte: azul-noite e cobalto como base, com quatro cores quentes e frias que só aparecem quando têm função.

### Primary
- **Ouro do sol** (`sol`): o item escolhido (aba do trilho, opção do seletor, sublinhado da aba, filtro ativo, interruptor ligado, contorno do chip de conta ampliada) e a ação principal de cada tela (`.btn.pr`). Texto por cima é sempre `sol-tinta`, nunca branco. O hover clareia para `sol-hover`.

### Secondary
- **Azul do mar** (`mar`): foco do teclado (contorno de 2px, afastado 2px) e foco de campo (borda mar com halo de 3px a 20%); também cor de informação e de gráficos (linha de preço no Mercado).

### Tertiary
- **Laranja do poente** (`poente`): alerta. Conta que caiu, live sem confirmação, aviso de bônus de stream caindo, seção que precisa de uma conta jogando.
- **Verde ok** (`ok`): conta ativa, live no ar, veredito bom.
- **Vermelho perigo** (`perigo`): sessão tomada, erro, ação destrutiva em texto; `perigo-fundo` é o preenchimento do botão destrutivo (texto branco).
- **Twitch** (`twitch`) e **Kick** (`kick`): cores das plataformas, só para identificar a origem de um canal.

### Neutral
- **Chão de céu noturno** (`chao`): fundo de toda tela e das barras de cada conta.
- **Trilho cobalto** (`trilho`): só a barra lateral de 72px.
- **Superfícies** (`sup-1` painel e cartão, `sup-2` controle em repouso, `sup-3` hover): três degraus planos do mesmo azul.
- **Fundo de campo** (`sup-campo`): o mais escuro; campos de texto, listas internas, trilho do seletor.
- **Filete** (`filete`) e **filete forte** (`filete-forte`): divisórias e bordas de cartão; o forte em controles, campos e menus.
- **Tinta** (`tinta`, `tinta-2`, `tinta-3`): texto principal; texto secundário (mais de 7:1 sobre `sup-1`); `tinta-3` só para ícones, marcas e placeholder, nunca texto corrido.

### Named Rules
**The Sol Reservado Rule.** O ouro do sol marca uma coisa só: o que está escolhido ou a ação principal. Números importantes, títulos e destaques de leitura ficam em `tinta`; se um bloco usa ouro sem ser escolhido nem ação, está errado.

**The Cor Com Função Rule.** Mar, poente, ok e perigo nunca decoram: cada aparição corresponde a um estado (foco, alerta, ativo, erro). Fundos de estado são a própria cor a 8–16% de opacidade, com o texto na cor cheia.

**The Nomes Antigos Rule.** Os apelidos no fim de `tokens.css` (`--vinho`, `--salmao`, `--hl`, `--mut`, `--line`...) existem só por compatibilidade. Tela nova usa apenas os nomes da base.

## Typography

**Display Font:** Segoe UI (com system-ui, -apple-system, Roboto, sans-serif)
**Body Font:** Segoe UI (mesma pilha)

**Character:** uma família só, a do Windows, para o app parecer nativo e leve. A hierarquia vem de tamanho e peso (600 para controles, 700 para títulos), nunca de uma segunda fonte ou de fonte pixel.

### Hierarchy
- **Display** (700, 28px, 1.1, números tabulares): o número que responde a tela, como a memória em uso nos Ajustes e a nota de nascimento na calculadora.
- **Headline** (700, 20px, 1.2, -.01em): título de cada tela na faixa panorama, nome da calculadora, título do veredito.
- **Title** (700, 16px): título de seção dos Ajustes e do Mercado, título de janela de diálogo; o título do estado vazio usa 600.
- **Body** (400, 14px, 1.5): linhas de ajuste, texto de diálogo, abas sublinhadas (600). Texto explicativo limitado a 72–75ch.
- **Body-sm** (13px): o tamanho de trabalho dos controles: botões, seletor, filtros, chips de conta, listas, a linha de "para que serve" (1.35).
- **Label** (600, 12px): legendas, chips de estado, eixos de gráfico, nomes do trilho. Em caixa normal.

### Named Rules
**The Escala Curta Rule.** Só existem 12/13/14/16/20/28 (`--fs-1`..`--fs-6`). Um tamanho fora da escala é um valor a corrigir, não um passo novo.

**The Caixa de Frase Rule.** Títulos, abas, seções e rótulos em caixa de frase. Não há sobretítulo em maiúsculas acima dos títulos.

**The Número Tabular Rule.** Todo número que muda ou se compara (preços, memória, notas, métricas) usa `font-variant-numeric: tabular-nums`.

## Layout

O app é um trilho fixo de 72px à esquerda e uma área de telas empilhadas: as que não estão à vista ficam transparentes e sem clique, mas continuam rodando (jogo, vídeos e chats não recarregam).

- **Jogo:** faixa de topo com os chips das contas, o seletor 1–4 e o botão Calculadora; abaixo, a grade de 1 a 4 contas com 14px entre elas e 16px de margem, deixando a paisagem aparecer em volta. A calculadora abre como painel lateral redimensionável (480px por padrão). A faixa encolhe por container query: abaixo de 1180px some a dica e o estado escrito; abaixo de 760px some o rótulo.
- **Telas de rolar (Mercado, Guia, Ajustes):** coluna de no máximo 1040px, 28px de margem lateral, e a faixa panorama presa no topo ao rolar, com o título alinhado à coluna.
- **Lives:** lateral de canais com 296px e área livre de blocos de vídeo arrastáveis e redimensionáveis.
- **Ritmo:** passos de 4/8/12/16/28px; listas com divisórias de filete e 9–12px de respiro por linha; cartões com 14×16px de padding interno.
- **Grades de cartões:** `auto-fill` com mínimos de 150px (métricas), 270px (chefes) e 420px (fórmulas).

## Elevation & Depth

Plano por padrão. A profundidade vem dos degraus de superfície (`chao` → `sup-1` → `sup-2` → `sup-3`) e dos filetes. Sombras existem em dois casos: o que flutua sobre a interface (menus, diálogos, avisos, toasts) e as janelas das contas, que flutuam sobre a paisagem.

### Shadow Vocabulary
- **Menu** (`box-shadow: 0 16px 40px -12px rgba(2, 4, 20, .8)`, token `--sombra-menu`): menus suspensos, diálogos, aviso de bônus, toast, "Desfazer".
- **Janela sobre a paisagem** (`box-shadow: 0 14px 32px -16px rgba(2, 4, 20, .85)`): só as janelas das contas no Jogo.

### Named Rules
**The Plano Sobre a Arte Rule.** Nada na interface é elevado em repouso, exceto o que fica sobre a paisagem ou sobre outra camada. Cartões, listas e controles nunca levam sombra.

## Shapes

Três raios (6/8/12px) por tamanho: 6px para o que é pequeno (opção do seletor, chip, filtro, botão de ícone), 8px para controles e campos, 12px para cartões, painéis, menus e diálogos. O seletor é um grupo de 8px com opções de 6px dentro.

O que representa estado é quase quadrado, como um pixel: pontos de estado de 8px com 1px de raio, barras e pips de progresso com 1–2px, o aviso pendente do trilho com 2px. O interruptor é a única forma totalmente arredondada.

Bordas são de 1px em filete; ninguém tem acento de cor num lado só. Sprites e a paisagem não são recortados em formas decorativas: sprites aparecem inteiros ou recortados ao centro em tamanho natural.

## Components

### Buttons
Superfície com filete; a ação principal é o ouro.
- **Shape:** cantos de 8px (`r-2`).
- **Padrão:** `sup-2` com borda `filete-forte`, texto `tinta`, 13px peso 600, padding 7×12px, ícone Tabler à esquerda com 7px de espaço.
- **Principal (`.pr`):** `sol` sem borda, texto `sol-tinta`; um por contexto.
- **Destrutivo (`.perigo`):** `perigo-fundo`, texto branco.
- **Hover / Focus:** hover sobe para `sup-3` (ou `sol-hover`) em .15s; foco com contorno mar de 2px. Desabilitado a 50% de opacidade.

### Seletor de um valor (seg)
Escolhe um valor entre poucos (1–4 contas, Kick/Twitch, ordem do Farm).
- **Style:** grupo com fundo `sup-campo`, borda `filete`, 2px de padding; opções sem borda em `tinta-2`, 13px/600.
- **State:** a escolhida preenchida em `sol` com texto `sol-tinta`; hover em `sup-2`.

### Abas sublinhadas
O lugar dentro de uma tela (Mercado, Guia, calculadora).
- **Style:** texto 14px/600 em `tinta-2`, sem fundo nem borda, padding 8×10×12px, rolagem horizontal sem barra.
- **State:** a ativa vai para `tinta` com sublinhado de 3px em `sol`, cantos de cima arredondados em 2px. Uma seção que depende de conta jogando ganha um quadrado de 6px em `poente` ao lado do nome.

### Chips de filtro
Vários valores à vista para filtrar uma lista (Mercado, lista de canais das Lives).
- **Style:** contorno `filete`, fundo transparente, 6px de raio, 13px/600 em `tinta-2`.
- **State:** o ativo fica contornado e escrito em `sol` com fundo de ouro a 10%.

### Interruptor
Liga e desliga uma opção (Ajustes, Mercado).
- **Style:** 40×22px, fundo `#27326b` com filete forte, bolinha de 16px em `tinta-2`.
- **State:** ligado em `sol` com a bolinha em `sol-tinta`, deslizando 18px em .15s.

### Chips de estado
- **Style:** 12px/600, 6px de raio, padding 2×8px, fundo branco a 7%.
- **State:** ok, alerta e ruim com a cor da função no texto e a mesma cor a 13–15% no fundo.

### Cards / Containers
- **Corner Style:** 12px (`r-3`).
- **Background:** `sup-1`.
- **Shadow Strategy:** nenhuma (ver Elevation & Depth).
- **Border:** 1px `filete`.
- **Internal Padding:** 14×16px; listas dentro de cartão usam 4×16px com linhas divididas por filete.
- **Fórmulas:** cartões de ferramenta com o cálculo da Wiki recolhido em "Como é calculado", em 12px `tinta-2`.

### Inputs / Fields
- **Style:** fundo `sup-campo`, borda `filete-forte`, 8px de raio, 13px, 38px de altura nos formulários do Mercado.
- **Focus:** borda `mar` com halo de 3px em mar a 20%.
- **Error / Disabled:** mensagem em `perigo` 12px abaixo do campo; desabilitado com texto `tinta-3`.

### Navigation
- **Trilho:** 72px em `trilho`, mascote (Squirtle de óculos, pixel art 40px) no topo, lugares Jogo, Lives, Mercado, Guia e Ajustes embaixo. Cada item 60px de largura, ícone de 22px sobre rótulo de 12px/600.
- **States:** hover em branco a 9%; o lugar atual preenchido em `sol` com texto `sol-tinta` 700; aviso pendente como um pixel vermelho de 10px no canto do ícone.

### Faixa panorama (assinatura)
Cada tela fora do Jogo abre com uma faixa recortada da mesma paisagem, cada uma numa altura: Lives no céu dos lendários (6%), Guia nas montanhas (24%), Mercado na cidade (50%), Ajustes no litoral (64%). A arte ocupa a largura toda e um véu de `sup-campo` escurece da esquerda (90%) para a direita (28%) para o texto ler. Dentro: o título da tela (20px/700) e uma linha de "para que serve" (13px `tinta-2`). Nas telas de rolar a faixa fica presa no topo e as abas sublinhadas moram na base dela.

### Faixa do Jogo e pontos de estado
Chips de conta sobre a paisagem: fundo azul-noite a 78%, borda `filete-forte`, 8px de raio, nome em 600 e estado em 12px `tinta-2`. A conta ampliada ganha contorno `sol`; a tomada, contorno vermelho. O estado de cada conta é um quadrado de 8px com 1px de raio: `ok` ativa, `poente` caiu, `perigo` tomada, `tinta-3` parada. O mesmo quadrado marca canais nas Lives.

### Estado vazio com sprite
Um sprite 96×96 em tamanho natural, um título de 16px/600 em `tinta`, uma frase de até 52ch em `tinta-2` e, quando há, os botões do próximo passo. Em tela cheia fica centralizado; dentro de lista entra no fluxo com o mesmo desenho.

### Sprites
Pixel art 96×96 de `assets/sprites/{id}.png`, sempre com `image-rendering: pixelated`. Exibidos em 96px, ou recortados ao centro em tamanho natural (`object-fit: none`) em 56px nas linhas e 64px nas molduras; nunca reescalados para tamanhos fracionários.

## Do's and Don'ts

### Do:
- **Do** reserve o `sol` para o item escolhido e a ação principal; todo o resto em `tinta`, `tinta-2` e superfícies.
- **Do** use um controle por ideia: aba sublinhada para lugar dentro da tela, seletor (seg) para escolher um valor, chips de filtro para filtrar, interruptor para ligar/desligar.
- **Do** abra toda tela fora do Jogo com a faixa panorama, na altura própria da tela, com título e uma linha de "para que serve".
- **Do** marque estado com quadrados de 8px e 1px de raio, nas cores `ok`, `poente`, `perigo` e `tinta-3`.
- **Do** mostre sprites em 96px ou recortados em tamanho natural, sempre com `image-rendering: pixelated`.
- **Do** use só as variáveis de `tokens.css` e a escala 12/13/14/16/20/28 com raios 6/8/12.
- **Do** mantenha o Mercado só de leitura: mostre metas, preços, histórico e cálculos, e deixe comprar e vender para o jogador fazer no jogo.
- **Do** respeite `prefers-reduced-motion`: transições de .15s em cor e fundo, e nenhuma animação contínua quando o sistema pede menos movimento.

### Don't:
- **Don't** use o ouro em números, títulos ou blocos de destaque que não são escolha nem ação.
- **Don't** use borda de cor num lado só como acento de cartão, linha ou aviso.
- **Don't** ponha sobretítulo em maiúsculas acima de títulos ou seções.
- **Don't** crie no Mercado botões de comprar, vender, cancelar ou oferecer.
- **Don't** use fonte pixel ou arte pixel em texto e números; a pixel art é só ilustração.
- **Don't** reescale sprites para tamanhos fracionários nem os suavize.
- **Don't** use pontos de estado redondos nem pílulas totalmente arredondadas fora do interruptor.
- **Don't** use os apelidos antigos (`--vinho`, `--salmao`, `--hl`, `--mut`, `--line`...) em código novo.
- **Don't** troque o seletor por chips de filtro (ou o contrário) para a mesma ideia em telas diferentes.
