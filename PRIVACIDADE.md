# Privacidade e dados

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
| Opções do app (fechar para a bandeja, iniciar com o Windows, iniciar na bandeja) e o tema visual escolhido (Moderno ou Pixel art) | `settings.json` na pasta de dados; o tema também fica no `localStorage` da interface e da calculadora (`pk_tema`) | lembrar as opções e o visual |
| Botões "Status" e "Streams": uso de memória do app (métricas dos próprios processos e RAM do PC) e buffs de stream (Twitch/Kick), lidos só dos elementos de bônus de XP do jogo em cada conta (o chat não é lido) | **nada é gravado**: só fica na memória enquanto o app está aberto; avisos de queda de buff são notificações locais do Windows | mostrar o status e avisar quando um buff cair |
| Tamanho do texto da calculadora (A− / A+) | `localStorage` da calculadora (`pk_zoom`) | lembrar o zoom |
| Extensão /hunt: posição e tamanho da janela, preferências (ordem, filtros), pokémon escolhido à mão e geometria das hunts já medidas (`pokeidle-hunt:flutuante:v1`, `:prefs:v1`, `:alvo:v1`, `:geo:v3`) | `localStorage` do pokeidle.io, dentro da partição de cada conta | lembrar a janela e melhorar a estimativa de abates |

Nada disso sai do computador. Para apagar:
- **Login de uma conta (e os dados do /hunt dela):** botão "Sair" na barra da conta.
- **Histórico e calibração (apagam juntos):** aba "Critérios" → "Apagar histórico e calibração" remove o histórico, o modelo salvo e as cópias antigas. As 7 fichas reais que já vinham no app continuam como reserva do modelo (elas não saem do código). O zoom da calculadora (A− / A+) é guardado à parte e volta ao normal clicando em A− ou A+ até chegar a 100% (ou apagando a pasta de dados).
- **Registros do histórico:** aba "Histórico" → "Limpar histórico" (todos) ou o ✕ de cada linha. Apagar uma ficha com nota oficial tira esse ponto da calibração; o modelo é refeito na hora.
- **Exportar e importar:** "CSV" e "JSON" salvam um arquivo onde você escolher; "Importar JSON" só lê o arquivo que você apontar. Nada é enviado pela rede. O JSON contém todos os campos do histórico acima, inclusive os nomes de conta que você deu. Antes de compartilhar um arquivo exportado, confira se pode mostrar esses nomes.
- **Modo experimento:** os pontos que você registra (espécie, IVs, qualidade, potência, shiny e a nota oficial digitada) entram no mesmo histórico, com origem "experimento", e se apagam do mesmo jeito.
- **Tudo:** feche o app e apague a pasta `%APPDATA%\pokeidle-multi\`.

## O que o app envia pela rede

- **A interface do app (janela principal, tela de abertura e calculadora): nada.** Todas as requisições
  http(s)/ws da interface são bloqueadas por código (`main.js`) e a calculadora tem uma política de
  segurança (CSP) que proíbe conexões (`connect-src 'none'`).
- A calculadora usa dados de espécies e sprites **embutidos** (PokeAPI, baixados uma vez durante o desenvolvimento).
  Não consulta nenhum serviço em tempo de uso.
- A extensão /hunt só lê o que o próprio jogo já recebe e os arquivos do próprio pokeidle.io. Não envia nada a terceiros. "Fechar para a bandeja" só esconde a janela: nada é enviado.
- **As contas do jogo** carregam pokeidle.io (e, no login, o Google), como em qualquer navegador. Esses sites têm
  suas próprias políticas de privacidade; o app não intermedia nem registra essa comunicação.

## Compartilhando o app

O executável (`dist/`) e o código-fonte não incluem logins, cookies nem preferências: esses ficam na pasta de
dados de quem usa. Antes de compartilhar o código-fonte, não inclua `node_modules/` nem `dist/`.
Se a opção "Iniciar com o Windows" estiver ligada, o app registra uma entrada de inicialização do Windows para o próprio usuário (nada mais é instalado); desligar a opção remove a entrada.
Confira também a observação sobre a pasta `hunt/` (extensão de terceiros) no README.