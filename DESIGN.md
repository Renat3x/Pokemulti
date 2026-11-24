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

<!-- impeccable:design-map -->
Name: Pokemulti
Colors: primary: sol #ffc24d; secondary: mar #5cc8ff; tertiary: poente #ff9a4d; neutral: chao #0c1233; primary: sol-hover #ffd47a; primary: sol-tinta #2a1605; tertiary: ok #4ad991 (+14 more in the sidecar)
Fonts: Segoe UI (display, headline, title, body, body-sm, label)
Spacing: xs 4px, sm 8px, md 12px, lg 16px, xl 28px
Radius: pixel 1px, r-1 6px, r-2 8px, r-3 12px
North Star: "A janela para a região"
Rules:
- The Sol Reservado Rule. O ouro do sol marca uma coisa só: o que está escolhido ou a ação principal.
- The Cor Com Função Rule. Mar, poente, ok e perigo nunca decoram: cada aparição corresponde a um estado (foco, alerta, ativo, erro).
- The Nomes Antigos Rule. Os apelidos no fim de `tokens.css` (`--vinho`, `--salmao`, `--hl`, `--mut`, `--line`...) existem só por compatibilidade.
- The Escala Curta Rule. Só existem 12/13/14/16/20/28 (`--fs-1`..`--fs-6`).
- The Caixa de Frase Rule. Títulos, abas, seções e rótulos em caixa de frase.
- The Número Tabular Rule. Todo número que muda ou se compara (preços, memória, notas, métricas) usa `font-variant-numeric: tabular-nums`.
- The Plano Sobre a Arte Rule. Nada na interface é elevado em repouso, exceto o que fica sobre a paisagem ou sobre outra camada.
Elevation:
- Menu: 0 16px 40px -12px rgba(2, 4, 20, .8)
- Janela sobre a paisagem: 0 14px 32px -16px rgba(2, 4, 20, .85)
Don't:
- Don't use o ouro em números, títulos ou blocos de destaque que não são escolha nem ação.
- Don't use borda de cor num lado só como acento de cartão, linha ou aviso.
- Don't ponha sobretítulo em maiúsculas acima de títulos ou seções.
- Don't crie no Mercado botões de comprar, vender, cancelar ou oferecer.
- Don't use fonte pixel ou arte pixel em texto e números; a pixel art é só ilustração.
- Don't recorte sprites ao centro (`object-fit: none`) nem os estique: cortava a cabeça dos pokémon grandes.
- Don't use pontos de estado redondos nem pílulas totalmente arredondadas fora do interruptor.
- Don't use os apelidos antigos (`--vinho`, `--salmao`, `--hl`, `--mut`, `--line`...) em código novo.
- Don't troque o seletor por chips de filtro (ou o contrário) para a mesma ideia em telas diferentes.
Map: assets/arte/paisagem.webp
Map: tokens.css
Map: assets/sprites/
Map: assets/sprites/shiny/
Full: .impeccable/design-full.md (read a section when you need its detail)
