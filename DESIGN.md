---
name: Pokemulti
description: Várias contas do PokeIdle numa janela só, numa base preta e cinza com o laranja do sol para o que importa.
colors:
  chao: "#0e0f11"
  trilho: "#0e0f11"
  sup-1: "#16171a"
  sup-2: "#1d1e22"
  sup-3: "#26272c"
  sup-campo: "#121316"
  filete: "rgba(255, 255, 255, .06)"
  filete-forte: "rgba(255, 255, 255, .1)"
  tinta: "#ececee"
  tinta-2: "#a1a1a8"
  tinta-3: "#8d8d95"
  sol: "#ff7a1a"
  sol-hover: "#ff9447"
  sol-tinta: "#140802"
  sel: "#241a12"
  mar: "#d9d9de"
  poente: "#ffb27a"
  ok: "#4ad991"
  perigo: "#ff5f6d"
  perigo-fundo: "#c42f3d"
  twitch: "#6b3fd6"
  kick: "#2d7d12"
typography:
  display:
    fontFamily: "Google Sans, Segoe UI, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-.01em"
    fontFeature: "tnum"
  headline:
    fontFamily: "Google Sans, Segoe UI, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-.01em"
  title:
    fontFamily: "Google Sans, Segoe UI, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: 1.3
  body:
    fontFamily: "Google Sans, Segoe UI, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
  body-sm:
    fontFamily: "Google Sans, Segoe UI, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "Google Sans, Segoe UI, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: 1.4
rounded:
  reto: "0px"
  tag: "3px"
  r-1: "6px"
  r-2: "8px"
  r-3: "12px"
  interruptor: "11px"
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
    backgroundColor: "{colors.sel}"
    textColor: "{colors.sol}"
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
    backgroundColor: "#2a2a2e"
    rounded: "{rounded.interruptor}"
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
  tag:
    typography: "{typography.label}"
    rounded: "{rounded.tag}"
    padding: "1px 6px"
  input:
    backgroundColor: "{colors.sup-campo}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.r-2}"
    padding: "7px 10px"
  rail:
    backgroundColor: "{colors.trilho}"
    width: "64px"
  rail-item-selected:
    backgroundColor: "{colors.sel}"
    textColor: "{colors.sol}"
    rounded: "{rounded.r-2}"
    width: "44px"
  status-dot:
    backgroundColor: "{colors.ok}"
    rounded: "{rounded.reto}"
    size: "8px"
---

# Design System: Pokemulti

<!-- impeccable:design-map -->
Name: Pokemulti
Colors: primary: sol #ff7a1a; secondary: mar #d9d9de; tertiary: poente #ffb27a; neutral: chao #0e0f11; primary: sol-hover #ff9447; primary: sol-tinta #140802; primary: sel #241a12 (+15 more in the sidecar)
Fonts: Google Sans, fallback Segoe UI (display, headline, title, body, body-sm, label); peso até 600
Spacing: xs 4px, sm 8px, md 12px, lg 16px, xl 28px
Radius: reto 0px (estado), tag 3px, r-1 6px, r-2 8px, r-3 12px, interruptor 11px; trilho só com ícones (64 px), topo de 56 px, nada chanfrado
North Star: "A bancada da noite"
Rules:
- The Sol Reservado Rule. O laranja do sol marca três coisas: o que está escolhido, a ação principal e a conta que pede uma ação sua.
- The Seleção Tonal Rule. Escolhido em navegação e seletores é fundo `sel` com texto `sol` e filete ou traço laranja; laranja cheio fica para a ação.
- The Cor Com Função Rule. Mar, poente, ok e perigo nunca decoram: cada aparição corresponde a um estado (foco, informação, alerta, ativo, erro).
- The Nomes Antigos Rule. Os apelidos no fim de `tokens.css` (`--vinho`, `--salmao`, `--ouro`, `--hl`, `--mut`, `--line`...) existem só por compatibilidade.
- The Escala Curta Rule. Só existem 12/13/14/16/20/28 (`--fs-1`..`--fs-6`).
- The Peso 600 Rule. Na interface o peso vai até 600.
- The Caixa de Frase Rule. Títulos, abas, seções e rótulos em caixa de frase.
- The Número Tabular Rule. Todo número que muda ou se compara (preços, memória, notas, métricas) usa `font-variant-numeric: tabular-nums`.
- The Plano Por Padrão Rule. Nada na interface é elevado em repouso; só o que fica sobre outra camada (menus, avisos) tem sombra.
Elevation:
- Menu: 0 16px 40px -12px rgba(2, 4, 20, .8)
Don't:
- Don't use o laranja do sol em números, títulos ou blocos de destaque que não são escolha, ação principal nem "precisa de você".
- Don't preencha de laranja cheio o item escolhido do trilho, do seletor ou da navegação; o cheio é da ação.
- Don't use borda de cor num lado só como acento de cartão, linha, aviso ou item ativo.
- Don't ponha sobretítulo em maiúsculas acima de títulos ou seções, nem rótulos em maiúsculas.
- Don't ponha barra ou traço colorido antes do título das telas.
- Don't crie no Mercado botões de comprar, vender, cancelar ou oferecer.
- Don't use fonte pixel ou arte pixel em texto e números; a pixel art é só ilustração.
- Don't use a paisagem na interface: nem fundo de tela, nem cabeçalho, nem estado vazio.
- Don't recorte sprites ao centro (`object-fit: none`) nem os estique: cortava a cabeça dos pokémon grandes.
- Don't use pontos de estado redondos nem pílulas totalmente arredondadas fora do interruptor.
- Don't use peso 700 ou mais na interface.
- Don't use os apelidos antigos (`--vinho`, `--salmao`, `--ouro`, `--hl`, `--mut`, `--line`...) em código novo.
- Don't troque o seletor por chips de filtro (ou o contrário) para a mesma ideia em telas diferentes.
Map: tokens.css
Map: assets/arte/paisagem.webp (só estados vazios)
Map: assets/ui/ (ícones pixel do trilho)
Map: assets/sprites/
Map: assets/sprites/shiny/
Full: .impeccable/design-full.md (read a section when you need its detail)
