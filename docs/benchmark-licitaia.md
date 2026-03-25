# Benchmark rapido - licitaia

Data: 2026-03-24
Fonte analisada: https://github.com/titan-svg/licitaia

## Conclusao direta
O `licitaia` e um prototipo de frontend (Next.js) com dados mock, sem integracao real com PNCP, sem backend de processamento, sem pipeline de documentos e sem persistencia real.

## O que da para aproveitar no LicitaCheck

1. Linguagem comercial e UX de onboarding
- Hero, beneficios e CTA da landing estao claros e orientados a conversao.
- Boa organizacao de valor para cliente final (monitoramento, IA, propostas, alertas).

2. Fluxo visual de oportunidade
- Cards com score, status e acoes rapidas ajudam no entendimento rapido.
- Estrutura de detalhe por abas (Resumo, Analise IA, Documentos) e simples de usar.

3. Admin orientado a operacao
- Painel de operacao com metricas e estado de servicos e um bom padrao para suporte/comercial.

## O que NAO vale portar

1. Engine tecnica
- Nao existe integracao real com PNCP/CEIS/TCU nem rotas de API para isso.
- Nao existe pipeline de extracao de PDF, compliance ou reprocessamento.
- Nao existe autenticacao real, billing, persistencia de dados de producao ou agendamento robusto.

2. Codigo de dominio
- Dados hardcoded em `src/data/mockData.ts`.
- "Analise IA" simulada com estados locais e `setTimeout`.

## Sugestoes praticas para o nosso produto

1. Adotar rapidamente no frontend
- Incluir bloco "acoes rapidas" no dashboard (analisar edital, subir documento, configurar alerta).
- Reforcar copy da landing com beneficios concretos e prova social/metricas.
- Exibir score e risco de oportunidade com destaque visual no card/lista.

2. Adotar no produto (com backend real que ja temos)
- Criar modo "Gerar proposta" no assistente usando o contexto do edital ja extraido.
- Criar notificacoes internas por eventos (nova oportunidade aderente, prazo critico, analise concluida).
- Criar visao operacional de admin com saude de servicos e filas.

3. Prioridade recomendada
- P1: melhorias de copy e conversao na landing.
- P1: acoes rapidas + status visual no dashboard/radar.
- P2: modo geracao de proposta no assistente.
- P2: centro de notificacoes.

## Evidencias no repo analisado
- package minimo sem backend: `package.json` (repo licitaia)
- dados mock centrais: `src/data/mockData.ts` (repo licitaia)
- assistente apenas visual: `src/app/ai-assistant/page.tsx` (repo licitaia)
- proposta comercial do prototipo: `proposal.txt` (repo licitaia)

