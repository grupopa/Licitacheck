# Análise do `rsystem` e Comparação com o Módulo Atual de Lances

## Resumo executivo

O conteúdo de `rsystem/` não é um projeto C# com fonte disponível. É um aplicativo Windows já publicado, centrado no executável `LANCER.exe`, com dependências `.NET Framework 4.7.2`, `CefSharp`, `SQL Server CE`, geração de proposta/documento e múltiplos adaptadores de portal.

A evidência coletada aponta que o lance automático do `rsystem` funciona como um **cliente desktop stateful**, com navegador embutido e perfis persistidos por empresa/CNPJ. No caso do ecossistema ComprasGov, ele depende de:

- sessão real de navegador;
- autenticação Gov.br;
- seleção de empresa;
- navegação até telas de disputa;
- leitura de mensagens/estado do lote;
- decisão local de estratégia;
- tentativa de envio/atualização de lance;
- repetição/polling enquanto a disputa estiver aberta.

No seu sistema atual, o que já existe é um **motor de estratégia e simulação**, mais um **módulo separado de captura/sincronização de sessão ComprasGov para monitoramento**. O que **não** existe hoje é a camada que transforma essa estratégia em operação live de portal com envio real de lance. Esse é o maior gap.

## Escopo e nível de confiança

Legenda usada neste relatório:

- **Confirmado**: sustentado diretamente por arquivo, log, HAR ou código presente no workspace.
- **Inferido**: conclusão forte derivada de múltiplos sinais, mas sem fonte C# original ou schema do banco aberto.
- **Não confirmado**: hipótese plausível, mas sem evidência suficiente para afirmar.

## Inventário do `rsystem`

### Estrutura principal observada

Arquivos e diretórios relevantes em `rsystem/`:

- `rsystem/Lancer/LANCER.exe`
- `rsystem/Lancer/LANCER.exe.config`
- `rsystem/DB/DB_DISPUTA.sdf`
- `rsystem/Lancer/DB_DISPUTA_MODELO.sdf`
- `rsystem/Lancer/debug.log`
- `rsystem/Lancer/2B-19814481000105/`
- `rsystem/Lancer/2B-27044495000107/`
- `rsystem/Lancer/.playwright/`

### Runtime e dependências

**Confirmado**

- `LANCER.exe.config` declara `.NETFramework,Version=v4.7.2`.
- O pacote distribuído inclui:
  - `CefSharp`, `CefSharp.WinForms`, `libcef.dll`
  - `System.Data.SqlServerCe.dll`
  - `Newtonsoft.Json.dll`
  - `HtmlAgilityPack.dll`
  - `System.IdentityModel.Tokens.Jwt.dll`
  - `NPOI`, `DocumentFormat.OpenXml`, `Xceed.Words.NET`, `Select.HtmlToPdf`, `OpenHtmlToPdf`

Isso mostra que o aplicativo combina:

- interface desktop WinForms;
- navegador Chromium embutido;
- persistência local;
- parsing HTML/JSON;
- leitura de JWT;
- exportação de proposta/documentos Word/Excel/PDF.

### Perfis por empresa

**Confirmado**

Existem diretórios com padrão de empresa/CNPJ:

- `rsystem/Lancer/2B-19814481000105/`
- `rsystem/Lancer/2B-27044495000107/`

Esses diretórios contêm estrutura típica de perfil Chromium/Cef:

- `Network/Cookies`
- `Local Storage/leveldb`
- `Session Storage`
- `WebStorage`
- `Cache`
- `GPUCache`
- `LocalPrefs.json`

Isso confirma que a sessão é persistida por empresa em um perfil isolado. Na prática, o app não trabalha como requisições HTTP soltas; ele trabalha com **estado de navegador reaproveitável**.

## O que o binário revela sobre o produto

### Multiportal

**Confirmado**

As strings do executável exibem classes/módulos por portal:

- `LANCER.PORTAIS.MG`
- `LANCER.PORTAIS.LICITARDIGITAL_AMM`
- `LANCER.PORTAIS.LICITANET`
- `LANCER.PORTAIS.CP`
- `LANCER.PORTAIS.CN`
- `LANCER.PORTAIS.BLL_BNC`
- `LANCER.PORTAIS.BB`
- `LANCER.PORTAIS.BANRISUL`

Também aparecem classes com nomes funcionais:

- `clsPregao`
- `clsDisputa`
- `clsOffer`
- `clsLanceFechado`
- `LanceLogRepository`
- `frmConfiguracaoPregao`
- `frmPrincipal`
- `frmEmpresaSelecao`
- `frmPropostaEnvioNovaLei`

Conclusão:

- o `rsystem` não é um integrador pontual de ComprasGov;
- ele aparenta ser um motor multiportal com telas/adaptadores dedicados por ambiente;
- a abstração interna parece ser “portal -> home -> disputa/lance -> mensagens -> proposta”.

### Dados e entidades de negócio visíveis nas strings

**Confirmado**

O executável expõe nomes de campos e entidades ligados a disputa:

- `melhor_lance`
- `meu_lance`
- `valorMinimoVariacaoLance`
- `tempoEntreLancesDiferentes`
- `tempoEntreLancesIguais`
- `situacaoDisputaItem`
- `dataHoraFimDisputa`
- `quantidadeParticipantesPresentes`
- `mensagens`
- `messageList`
- `bidList`
- `lance_registrado`
- `randomico`
- `prorrogacao`
- `negociacao`
- `encerrado`
- `adjudicado`
- `homologado`

Isso é compatível com um fluxo que:

- coleta estado do lote;
- acompanha mudanças de fase;
- mantém histórico de mensagens/eventos;
- possui noção de limites e timing entre lances.

### Captcha e autenticação

**Confirmado**

No binário aparecem estruturas de resposta ligadas a resolução de captcha:

- `ErrorId`
- `ErrorCode`
- `taskid`
- `Solution`
- `Balance`
- `answer`
- `processing_time`

**Inferido**

Há forte indício de integração com algum resolvedor externo de captcha, mas eu **não confirmei o provedor exato** apenas pelas strings do executável. O binário mostra o modelo de resposta, não o endpoint do serviço.

Também aparecem tokens e dados de autenticação:

- `JwtSecurityTokenHandler`
- `ReadJwtToken`
- `autenticacao`
- `origem_sessao`
- `iat`
- `exp`

Isso indica leitura de dados de sessão/token além de cookies tradicionais.

## Fluxo reconstruído do lance automático

### 1. Login e entrada na área autenticada

**Confirmado** pelo arquivo `www.comprasnet.gov.br.har`

Fluxo observado:

1. `https://sso.acesso.gov.br/login?client_id=comprasnet.gov.br&authorization_id=...`
2. `https://sso.acesso.gov.br/authorize?...&redirect_uri=https://www.comprasnet.gov.br/seguro/landing_sso.asp`
3. `https://www.comprasnet.gov.br/seguro/landing_sso.asp?code=...`
4. `https://www.comprasnet.gov.br/seguro/loginFornecedorSelecEmpresa.asp`
5. `https://www.comprasnet.gov.br/seguro/loginPortalAssocEmpresa.asp`
6. `https://www.comprasnet.gov.br/seguro/loginPortalFornecedor.asp?envia=1&compras-id=...`
7. `https://www.comprasnet.gov.br/intro.htm`

Esse HAR também mostra que a área logada do fornecedor expõe menu com:

- `pregao.asp`
- `dispensa_eletronica.asp`
- `cotacao.asp?filtro=participando`
- `cotacao.asp?filtro=perfil`

### 2. Seleção de empresa

**Confirmado** no HAR e **confirmado** por evidência dos perfis por CNPJ.

Há uma etapa explícita de seleção/associação de empresa no login do ComprasGov. O `rsystem` resolve isso persistindo um perfil por CNPJ e reutilizando a sessão.

### 3. Abertura da área de disputa

**Confirmado** pelos logs e strings do binário.

Os logs mostram tentativas de acesso a:

- `https://www.comprasnet.gov.br/assinadas/pregao.asp`
- `https://www.comprasnet.gov.br/pregao/fornec/Lance.asp`
- `https://www.comprasnet.gov.br/assinadas/dispensa_eletronica.asp`
- `https://cnetmobile.estaleiro.serpro.gov.br/comprasnet-web/...`

As strings do binário mostram também:

- `acompanhar`
- `atualizarDisputas`
- `atualizarListaLicitacoes`
- `mensagens`
- `bidList`
- `messageList`

### 4. Captura de contexto da disputa

**Confirmado** pelas strings.

O binário trabalha com atributos típicos de lote/disputa:

- número do pregão/lote/item;
- melhor lance;
- meu lance;
- orçamento/valor estimado;
- fase;
- situação da disputa;
- intervalo mínimo;
- tempo;
- mensagens;
- total de páginas/elementos;
- lote e participantes.

**Inferido**

O app provavelmente monta um snapshot local do lote e recalcula continuamente:

- posição atual;
- melhor valor do mercado naquele momento;
- valor elegível para o próximo lance;
- situação de bloqueio/invalidação/prorrogação/randomização.

### 5. Decisão local

**Confirmado** pelas strings do binário e pela própria natureza do app.

Há vocabulário de estratégia e regras operacionais:

- `ValorMinimo`
- `IntervaloMinimo`
- `Tempo`
- `bidTimeGap`
- `bidTimeGapSameCompany`
- `sameCompany`
- `repeatTimeCloseBid`

**Inferido**

A decisão do “próximo lance” é calculada localmente com base em:

- estado atual do lote;
- melhor lance visto;
- regras da plataforma;
- limites configurados pelo operador;
- janelas de tempo e fase da disputa.

### 6. Tentativa de envio do lance

**Confirmado** por nomes de rotas/strings; **não confirmado** o método exato.

O uso de `Lance.asp`, `sendProposalMessage`, `lance_registrado`, `ExecuteScriptAsync`, `EvaluateScriptAsync` e `EvaluateScriptAsPromiseAsync` mostra que o app consegue:

- interagir com DOM;
- executar JavaScript;
- fazer requisições via navegador;
- registrar mensagens/resultado.

**Inferido**

O envio do lance provavelmente é híbrido:

- parte por navegação/DOM do Chromium embutido;
- parte por leitura de payloads JSON e respostas;
- eventualmente com chamadas auxiliares por HTTP client.

Eu **não confirmei** se o lance é sempre enviado por POST direto, por clique automatizado em DOM, ou por uma combinação dos dois.

### 7. Repetição e monitoramento contínuo

**Confirmado**

Os logs e strings mostram sinais claros de polling/ciclo:

- `atualizarDisputas`
- `atualizarListaLicitacoes`
- `messageList`
- `ultimaDataHora`
- `paginas`
- `paginacao`

**Inferido**

O loop operacional do `rsystem` deve ser:

1. atualizar contexto do pregão/lote;
2. ler mensagens/eventos;
3. recalcular posição e ação;
4. tentar registrar lance quando elegível;
5. persistir logs/estado;
6. repetir até mudança de fase ou encerramento.

## Sessão, captcha e fragilidade operacional

### O que os logs mostram

**Confirmado** em `rsystem/Lancer/debug.log`

Os logs registram:

- `hCaptcha is ready`
- `challenge expired`
- `missing-captcha`
- `No available adapters`
- falhas CORS ao tentar `pregao.asp`, `Lance.asp` e `dispensa_eletronica.asp`
- referências a `TSPD/...` no `sso.acesso.gov.br`
- mensagens ligadas a `AudioContext` e fingerprint-like scripts do SSO

### Leitura técnica

**Confirmado**

O fluxo de ComprasGov no `rsystem` depende de uma sessão viva em páginas protegidas por:

- Gov.br SSO;
- hCaptcha;
- mecanismos adicionais do navegador/portal.

**Inferido**

Quando captcha/sessão expira, a operação quebra antes da camada de “lógica de lance”. O ponto crítico não é apenas a estratégia; é a **continuidade da sessão validada pelo portal**.

## Modelo de persistência local

### Banco local

**Confirmado**

Existe banco `SQL Server CE`:

- `rsystem/DB/DB_DISPUTA.sdf`
- `rsystem/Lancer/DB_DISPUTA_MODELO.sdf`

O executável referencia:

- `System.Data.SqlServerCe`
- `SqlCeConnection`
- `SqlCeCommand`
- `SqlCeDataAdapter`
- `LanceLogRepository`

Os logs de perfil também mostram criação/uso de base local:

- `Creating DB C:\rsystem\LANCER\2B-27044495000107 since it was missing.`

### O que eu consegui e o que não consegui confirmar

**Confirmado**

- o app usa banco local;
- o banco é parte do runtime;
- há um repositório explícito de log de lance;
- há um modelo de banco distribuído com o app.

**Não confirmado**

- schema exato das tabelas;
- nomes reais das tabelas;
- mapeamento preciso entre disputa, lote, lance e empresa no banco.

### Inferência sobre o papel do banco

**Inferido**

O banco local provavelmente guarda uma combinação de:

- configuração do portal/empresa;
- parâmetros de estratégia;
- fila ou contexto de disputa;
- histórico de lances e eventos;
- logs operacionais;
- cache da última situação conhecida.

O motivo da inferência é a coexistência de:

- `LanceLogRepository`;
- perfis persistidos por CNPJ;
- tipos de disputa/lote/lance visíveis no binário;
- arquivo de modelo `DB_DISPUTA_MODELO.sdf`.

## A pasta `.playwright`

**Confirmado**

Existe `rsystem/Lancer/.playwright/`, com pacote Node/Playwright empacotado.

**Inferido**

Isso pode significar uma destas opções:

- ferramenta auxiliar usada em alguma etapa secundária;
- artefato de build/distribuição;
- componente opcional não necessariamente ativo em runtime principal.

Como o resto do pacote e dos logs aponta fortemente para `CefSharp`, eu **não considero confirmado** que Playwright seja o motor principal do lance automático nesse app.

## Comparação com o sistema atual

## 1. O que o seu sistema atual já faz bem

### Estratégia e simulação de lances

**Confirmado** em `server/services/opportunity/opportunity-bid-service.ts`

O seu sistema já possui:

- sugestão de faixa de lance a partir de referência de preço;
- sugestão de lance inicial, piso, teto e decremento;
- perfil de competição;
- simulação por rodadas;
- guardrails para modo live;
- persistência de perfil de estratégia por oportunidade.

Ou seja, a camada de **inteligência de estratégia** já existe.

### Orquestração automática

**Confirmado** em `server/services/opportunity/opportunity-bid-automation-service.ts`

Já existe:

- seleção de perfis ativos;
- trava por assinatura/plano;
- modo `AUTO_DRY_RUN` e `AUTO_LIVE`;
- execução periódica;
- auto-disable por guardrail;
- resumo/notificação ao usuário.

### Monitoramento ComprasGov

**Confirmado** em `src/modules/monitoring-v2/strategies/comprasgov/comprasgov.strategy.ts`

Já existe:

- polling de chat e participações;
- leitura de processos monitorados e participações;
- captura e reaproveitamento de `captchaToken`, `cookie`, `referer`, `xVersionNumber`, `xDevicePlatform`;
- tratamento de sessão expirada (`400/401/403/412`);
- cursor de eventos e paginação.

Isso cobre bem a parte de **leitura de contexto e monitoramento**.

## 2. O que o seu sistema atual não faz

### Não executa lance real no portal

**Confirmado**

O trecho central da automação atual faz isto:

- escolhe modo;
- chama `simulateOpportunityBidding(...)`;
- guarda snapshot/resultados;
- notifica usuário.

No ciclo automático atual, inclusive quando o perfil está em `AUTO_LIVE`, a execução observada continua sendo uma simulação. Não há integração confirmada com envio de lance a portal externo nesse fluxo.

### Não possui cliente desktop stateful por empresa

**Confirmado**

O seu sistema atual é arquitetado como aplicação web/cloud com apoio de captura de sessão. Ele não replica hoje:

- perfil completo Chromium persistido por CNPJ dentro de um cliente thick;
- runtime WinForms + CefSharp local;
- banco local por estação para logs/estado de disputa.

### Não possui adaptadores multiportal equivalentes

**Confirmado**

O `rsystem` mostra adaptadores dedicados para vários portais. No seu projeto atual, a trilha madura que apareceu durante a análise é a de ComprasGov/monitoramento. O escopo multiportal de disputa/lance ainda não aparece nesse mesmo nível.

## 3. Diferença arquitetural mais importante

### `rsystem`

**Confirmado / Inferido**

- cliente desktop;
- navegador embutido persistente;
- estado local forte;
- operação centrada na máquina do usuário;
- acoplamento direto com telas/fluxos reais do portal.

### Sistema atual

**Confirmado**

- estratégia e governança no backend;
- monitoramento de sessão/processo em arquitetura web;
- captura de sessão por extensão e por trilha em nuvem;
- sem camada final confirmada de “submit bid to portal”.

Conclusão:

- o gap não é só “falta uma função”;
- o gap principal é **arquitetural**: falta o agente operacional que fica acoplado ao portal e transforma estratégia em ação live.

## Matriz de gap

| Capacidade | `rsystem` | Sistema atual | Diagnóstico |
| --- | --- | --- | --- |
| Estratégia de lance | Sim | Sim | Coberto |
| Simulação por rodadas | Sim | Sim | Coberto |
| Guardrails e governança por plano | Não confirmado | Sim | Coberto / superior no sistema atual |
| Sessão persistida por empresa | Sim | Parcial | Parcialmente coberto |
| Monitoramento de chat/eventos do ComprasGov | Sim | Sim | Coberto |
| Descoberta de participações/processos ativos | Sim | Sim | Coberto |
| Execução real de lance no portal | Sim | Não confirmado no fluxo atual | Não coberto |
| Cliente thick local com perfil Chromium | Sim | Não | Não coberto |
| Banco local de disputa/log operacional | Sim | Não equivalente | Não coberto |
| Multiportal de disputa/lance | Sim | Não no mesmo nível | Não coberto |

## Pontos de atenção sobre o código atual

### Sessão ComprasGov em nuvem

**Confirmado** em `src/modules/monitoring-v2/services/comprasgov-cloud-session.service.ts`

O projeto atual inclui uma trilha de captura de sessão ComprasGov com:

- `puppeteer-extra`;
- plugin `stealth`;
- navegação direta ao authorize do Gov.br.

Isso indica que o projeto já vem tentando resolver parte do problema operacional de sessão. Porém, isso ainda é diferente de um módulo completo de lance live.

### Extensão/session bridge

**Confirmado** em `app/extensao-comprasgov/page.tsx` e `app/api/monitoring-v2/comprasgov/session-capture/route.ts`

Também existe uma abordagem de extensão/bridge para:

- instalar extensão no navegador;
- validar extensão;
- capturar sessão automática;
- iniciar monitoramento depois da captura.

Essa abordagem aproxima o sistema atual do modelo do `rsystem` no ponto “sessão real do usuário”, mas ainda para monitoramento, não para lance live.

## Conclusão final

### Como o `rsystem` parece fazer o lance automático

**Conclusão consolidada**

O `rsystem` opera o lance automático como um **agente desktop multiportal**, com navegador embutido, sessão persistida por empresa, leitura contínua do estado da disputa e tentativa de ação no portal durante a janela operacional. O coração dele não é só “cálculo de preço”; é a combinação de:

- sessão viva;
- navegador controlado;
- modelo local de estado;
- adaptador por portal;
- loop contínuo de leitura/decisão/ação.

### O que isso significa para o seu sistema

O seu sistema atual já cobre:

- estratégia;
- simulação;
- governança;
- monitoramento ComprasGov;
- captura de sessão.

O que falta para equivaler ao `rsystem` nessa frente é:

- um agente operacional live;
- submissão real de lance;
- persistência operacional equivalente;
- adaptador de disputa no nível de portal/tela/fluxo.

### Diagnóstico objetivo

Se a meta for “fazer o seu módulo atual operar como o `rsystem` no live bidding”, isso **não é uma continuação pequena do que já existe**. É uma nova camada de execução operacional, provavelmente com arquitetura separada do motor de estratégia.

## Limitações desta análise

- Não havia código-fonte C# original do `rsystem`.
- O schema do `DB_DISPUTA.sdf` não pôde ser aberto durante esta análise.
- O método exato de envio do lance não pôde ser confirmado no nível de POST/DOM/click script.
- A presença de `.playwright` foi observada, mas o uso efetivo em runtime principal não foi confirmado.

Apesar disso, a evidência combinada de binário, logs, HAR, perfis e código atual é suficiente para concluir o desenho operacional em alto grau de confiança.
