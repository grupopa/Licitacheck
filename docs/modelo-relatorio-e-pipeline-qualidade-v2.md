# Modelo de Relatorio e Pipeline de Qualidade V2 (Licitacoes)

## Objetivo
Elevar a qualidade da analise para decisao empresarial, reduzindo contradicoes entre PNCP, edital e anexos, com foco em confiabilidade antes de velocidade.

## Referencias externas usadas
1. Compras.gov.br - Central de Manuais (planejamento, ETP, gestao de riscos, padronizacao, dados abertos):
https://www.gov.br/compras/pt-br/acesso-a-informacao/manuais

2. Manuais e boas praticas citadas nessa central:
- ETP (Estudo Tecnico Preliminar)
- Gestao de Riscos (inclui orientacao de matriz de riscos)
- Pesquisa de Precos
- Padronizacao dos Procedimentos de Contratacao
- Governanca nas contratacoes

3. Lei 14.133/2021 (base normativa para decisao e compliance):
https://www.gov.br/compras/pt-br/acesso-a-informacao/legislacao/lei-no-14-133-de-1o-de-abril-de-2021

Nota: o portal do TCU bloqueou coleta automatica no ambiente atual. Recomenda-se incluir manualmente referencias de acordaos e guias de fiscalizacao quando disponiveis.

## Problemas de qualidade observados no estado atual
1. Divergencia entre card e relatorio em campos criticos (valor, sessao, orgao).
2. Campos marcados como ambiguos mesmo quando o edital esta explicito.
3. Mistura de sinal AI narrativo com score heuristico sem indicar claramente origem e confianca.
4. Falta de trilha de evidencia curta e auditavel por campo critico.

## Modelo de relatorio recomendado (orientado a decisao)
1. Decisao final (obrigatoria)
- PARTICIPAR
- PARTICIPAR COM ATENCAO
- NAO PARTICIPAR
- PEDIR ESCLARECIMENTO
- IMPUGNAR
- ANALISE INSUFICIENTE

2. Quadro de confianca por campo critico
- campo
- valor no edital
- valor no PNCP
- status (coerente, divergente, pendente)
- confianca (alta, media, baixa)
- evidencias (pagina, trecho)

3. Timeline operacional
- inicio de propostas
- fim de propostas
- sessao publica
- observacao de fallback quando sessao nao for identificada

4. Habilitacao em duas camadas
- comuns
- incomuns/restritivas

5. Riscos e impacto operacional
- risco
- impacto no negocio
- urgencia
- acao recomendada

6. Checklist acionavel
- itens priorizados por criticidade e prazo

## Novo pipeline recomendado (qualidade primeiro)
### Etapa A - Ingestao e normalizacao
- baixar PNCP + anexos + edital em paralelo
- normalizar texto (NFKC, ligaduras, OCR seletivo)
- gerar mapa de paginas e secoes

### Etapa B - Extracao estruturada deterministica
- extratores por campo critico (modalidade, criterio, datas, valor, orgao)
- cada extracao precisa de:
  - valor
  - pagina
  - trecho
  - score de confianca

### Etapa C - Validacao cruzada
- comparar edital x PNCP x metadata interna
- classificar campo em coerente/divergente/pendente
- bloquear decisao automatica quando houver divergencia critica

### Etapa D - Camada AI consultiva
- IA interpreta contexto de risco e estrategia
- IA NAO sobrescreve fatos estruturados sem justificativa
- toda conclusao textual deve referenciar fatos validados

### Etapa E - Motor de decisao
- aplica regras de negocio com pesos transparentes
- gera decisao e resumo executivo
- exige saidas obrigatorias para evitar relatorio vago

### Etapa F - QA automatico antes de publicar
- gate 1: campos criticos presentes
- gate 2: sem contradicao entre secoes
- gate 3: sem placeholders genericos
- gate 4: sem troca de data de sessao por inicio de proposta

## Regras de qualidade sugeridas (SLO de analise)
1. Coerencia de campos criticos >= 95%.
2. Cobertura de campos criticos >= 90% por edital.
3. Divergencias sem tratamento explicito = 0.
4. Decisoes com frase vaga (talvez/pode ser) < 3%.
5. Tempo de analise inicial <= 30s quando houver PNCP completo.

## Plano de rollout
1. Fase 1 (imediata)
- exibir painel de coerencia e timeline operacional na UI
- sanear valor estimado por reconciliacao de fontes

2. Fase 2
- registrar evidencia por campo no snapshot (pagina + trecho)
- incluir gate de QA automatico na geracao do relatorio

3. Fase 3
- metricas de qualidade por analise no painel admin
- feedback loop de correcoes para ajuste de heuristicas e prompts

## Indicadores para acompanhamento
- percentual de relatorios com divergencia critica
- percentual de relatorios com decisao revisada manualmente
- tempo medio entre reprocessamentos
- taxa de aprovacao humana da analise
