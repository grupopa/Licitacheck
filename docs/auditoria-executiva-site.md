# Auditoria Executiva de UX do Licitacheck

Data: 14/04/2026

Objetivo:
Reduzir excesso de informação nas jornadas do cliente e deixar a plataforma mais executiva, orientada a decisão e menos “barulhenta”.

Critério usado nesta auditoria:
- Pensar como cliente que abre a plataforma para decidir rápido.
- Priorizar clareza, hierarquia visual e ação.
- Remover o que aumenta esforço mental sem aumentar valor percebido.

## Diagnóstico Geral

Hoje a plataforma já tem muita capacidade, mas em alguns pontos ela ainda apresenta essa capacidade cedo demais na tela.

O padrão mais recorrente é:
- muitos blocos competindo ao mesmo tempo
- múltiplos filtros, métricas e CTAs na mesma área
- abas demais nas páginas de detalhe
- explicações úteis, mas longas demais para quem quer agir rápido

Em linguagem simples:
o produto está ficando forte, mas algumas telas ainda explicam mais do que priorizam.

## O que manter como princípio

Para o cliente final, eu manteria estas regras globais:

1. Cada tela deve responder primeiro: “o que eu faço agora?”
2. Cada tela deve ter no máximo 1 CTA principal.
3. Métricas no topo só devem existir se mudarem decisão.
4. Conteúdo técnico deve ficar progressivo, nunca disputar com a decisão principal.
5. Abas devem ser poucas e sem nomes internos demais.

## Prioridade Alta

### 1. Radar
Arquivos:
- [app/radar/page.tsx](/d:/buscacnpj/app/radar/page.tsx:1)
- [components/radar/radar-opportunities-panel.tsx](/d:/buscacnpj/components/radar/radar-opportunities-panel.tsx:1233)

Problema:
- É hoje a tela com maior chance de sobrecarga.
- Junta muitas camadas de decisão ao mesmo tempo: busca, modo de filtro, preferências, CNPJ mágico, scope tabs, quick presets, ordenação, troca de visualização, cards densos e ações por item.

Sinais concretos no código:
- tabs de escopo `Todas / Salvas / Rejeitadas`
- quick presets com múltiplas opções
- seletor de ordenação com muitos critérios
- troca de visualização
- formulário grande com modos diferentes de filtro
- fluxo de preferências e CNAE/CNPJ no mesmo painel

Recomendação:
- criar um `Radar Essencial` como padrão
- deixar visível só:
  - busca principal
  - 3 filtros rápidos
  - ordenação essencial
  - lista/cards
- mover o restante para `Filtros avançados`
- tirar `Salvas / Rejeitadas` da camada principal e colocar como visualização secundária
- manter `CNPJ/CNAE automático` dentro de um bloco separado chamado `Personalização automática`

O que eu tiraria da primeira dobra:
- quick presets demais
- múltiplos estados de escopo
- mensagens auxiliares simultâneas
- configuração avançada junto com busca principal

### 2. Ferramentas
Arquivo:
- [app/ferramentas/page.tsx](/d:/buscacnpj/app/ferramentas/page.tsx:1)

Problema:
- A tela faz funções demais ao mesmo tempo:
  - mostra acesso por plano
  - mostra catálogo
  - embute ferramentas completas
  - mostra módulos premium e upsell

Isso transforma a página numa mistura de catálogo, comparativo de plano e área operacional.

Recomendação:
- transformar `Ferramentas` em página índice
- manter só:
  - título
  - busca ou agrupamento por objetivo
  - cards das ferramentas
- cada ferramenta pesada deve abrir em página própria

O que eu tiraria da página principal:
- ferramentas completas embutidas na mesma tela
- excesso de texto de plano em vários pontos
- blocos longos de recurso bloqueado dentro da experiência principal

Estrutura ideal:
- `Ferramentas essenciais`
- `Ferramentas avançadas`
- `Bloqueadas no seu plano`

### 3. Páginas de detalhe com abas demais
Arquivos:
- [components/opportunities/opportunity-detail-tabs.tsx](/d:/buscacnpj/components/opportunities/opportunity-detail-tabs.tsx:64)
- [components/analyses/analysis-detail-tabs.tsx](/d:/buscacnpj/components/analyses/analysis-detail-tabs.tsx:58)

Problema:
- 7 a 8 abas é muito para leitura operacional rápida.
- Além disso, a ordem atual ainda privilegia “Assistente” antes da visão executiva.

No detalhe de oportunidade, hoje existem:
- Assistente
- Visão geral
- Documentos
- Requisitos
- Habilitação
- Estratégia
- Lances

No detalhe de análise de concorrente, hoje existem:
- Assistente
- Visão geral
- Dossiê
- Fontes/Consulta CNPJ
- Documentos
- Requisitos
- Conformidade
- Relatório

Recomendação:
- reduzir para no máximo 4 abas principais

Sugestão para oportunidade:
- `Resumo`
- `Checklist`
- `Estratégia`
- `Execução`

Sugestão para análise:
- `Resumo`
- `Dossiê`
- `Checklist`
- `Relatório`

O que iria para área secundária:
- assistente IA
- documentos brutos
- fontes detalhadas
- painéis técnicos repetidos

Regra importante:
- `Resumo` deve ser sempre a primeira aba
- `Assistente` não deve ser a primeira tela de uma jornada executiva

## Prioridade Média

### 4. Onboarding
Arquivo:
- [app/onboarding/page.tsx](/d:/buscacnpj/app/onboarding/page.tsx:1)

Problema:
- Para um primeiro acesso, a tela ainda carrega muita informação:
  - promessa da plataforma
  - wizard de ativação
  - plano de ativação com métricas
  - próximos passos
  - próximo nível / upgrade

Para quem acabou de entrar, isso pode parecer “muita coisa para configurar”.

Recomendação:
- manter só 3 blocos no onboarding:
  - `Você está a 3 passos de começar`
  - wizard
  - próximo passo recomendado

O que eu moveria para depois:
- comparações de plano
- blocos de upgrade
- métricas operacionais
- alertas de documentos antes do usuário sentir valor principal

### 5. Dashboard
Arquivo:
- [app/dashboard/page.tsx](/d:/buscacnpj/app/dashboard/page.tsx:1)

Problema:
- O dashboard está bem melhor que outras áreas, mas ainda pode ficar mais executivo.
- A fila de decisão já é o centro real da tela, então o restante precisa apoiar isso e não competir.

Recomendação:
- manter o dashboard como centro de priorização
- deixar só:
  - 3 ou 4 métricas
  - fila de decisão
  - uma área secundária simples

O que eu reduziria:
- remover redundância entre métricas do topo e listas abaixo
- tornar `Última atividade` colapsável ou secundária
- evitar chips e alertas duplicados se o mesmo caso já está na fila principal

### 6. Reports
Arquivo:
- [app/reports/page.tsx](/d:/buscacnpj/app/reports/page.tsx:1)

Problema:
- A página já é relativamente limpa, mas ainda repete informação demais por card.
- Em cada item aparecem título, caso, edital, alvo, subtítulo e data.

Recomendação:
- manter a tela como biblioteca executiva
- cada card deveria mostrar só:
  - título útil
  - tipo
  - risco
  - data
  - um subtítulo realmente importante

O que eu cortaria:
- textos duplicados entre `caseName`, `title` e `targetLabel`
- subtítulo redundante quando já existe tag/tipo

## Prioridade Média para revisão dedicada

### 7. Monitoramento
Arquivos:
- [app/monitoring/page.tsx](/d:/buscacnpj/app/monitoring/page.tsx:1)
- [components/monitoring/monitoring-v2-dashboard.tsx](/d:/buscacnpj/components/monitoring/monitoring-v2-dashboard.tsx:1607)

Problema:
- É uma área naturalmente mais técnica.
- Mesmo assim, para cliente final o risco é virar “painel de operação” em vez de “painel de ação”.

Recomendação:
- separar em 3 vistas principais:
  - `Resumo`
  - `Eventos`
  - `Configuração`

O que evitar:
- métricas demais no topo
- tabelas técnicas como primeira coisa visível
- linguagem interna demais para o cliente comum

## O que já está no caminho certo

### Pipeline de oportunidades
Arquivo:
- [app/opportunities/page.tsx](/d:/buscacnpj/app/opportunities/page.tsx:1)

Ponto positivo:
- o Kanban agora já caminha para uma leitura mais executiva
- a lista executiva complementar melhora bastante a comparação
- a limpeza de títulos genéricos diminui ruído

Próximo passo sugerido:
- seleção múltipla para decisão em lote
- manter a página como referência visual para simplificação das demais

## Regras práticas que eu aplicaria no site inteiro

### Regra 1. Máximo de blocos “fortes” por tela
- 1 header
- 1 bloco principal
- 1 bloco secundário
- 1 bloco opcional

### Regra 2. Máximo de métricas no topo
- ideal: 3
- aceitável: 4
- acima disso: só se forem decisivas

### Regra 3. Máximo de abas principais
- ideal: 4
- aceitável: 5
- acima disso: fragmenta atenção

### Regra 4. Um CTA principal por tela
- evitar duas ações principais competindo no mesmo cabeçalho

### Regra 5. Explicação técnica só depois da decisão
- primeiro: “o que fazer”
- depois: “por quê”
- por último: “como foi calculado”

## Ordem sugerida de simplificação

1. Radar
2. Ferramentas
3. Detalhe de oportunidade
4. Detalhe de análise
5. Onboarding
6. Dashboard
7. Reports
8. Monitoramento

## Próxima execução recomendada

Se a ideia for realmente deixar o produto mais executivo, eu seguiria nesta ordem prática:

1. Criar um `modo essencial` do Radar
2. Transformar `Ferramentas` em índice e tirar ferramentas pesadas da mesma página
3. Reduzir as abas das páginas de detalhe
4. Enxugar o onboarding para 3 passos reais
5. Revisar textos e CTAs duplicados nas telas restantes

## Conclusão

O Licitacheck não está “fraco” de UX.
O problema principal hoje não é falta de informação; é excesso de exposição simultânea.

Ou seja:
- o conteúdo existe
- o valor existe
- mas em algumas telas o cliente precisa filtrar demais com a própria cabeça

O ganho mais importante agora não é adicionar mais módulos na interface.
É esconder melhor, agrupar melhor e mostrar só o que muda decisão.
