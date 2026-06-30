# Relatorio de Auditoria Tecnica - LicitaCheck

Data: 2026-06-29
Escopo: Auditoria arquitetural, seguranca, performance, banco de dados e padroes de integracao
Status: Diagnostico concluido, sem alteracoes de codigo

## 1) Estrutura do Projeto

### Modulos principais
- app/: App Router do Next.js, paginas e API routes.
- components/: componentes de UI e componentes de dominio.
- server/: regras de negocio, integracoes, auth, providers, servicos e jobs.
- src/: modulos paralelos (monitoring-v2 e tenders).
- prisma/: schema, seed e migrations.
- scripts/: bootstrap, startup, jobs e operacoes.

### Como os modulos conversam
- app/api chama server/services e server/integrations.
- server/integrations concentra integrações externas (ex.: AI Lab gateway).
- Prisma centraliza persistencia e consulta ao Postgres.

### Dependencias e operacao
- Scripts operacionais extensos em package.json.
- Dois scripts de startup com alto overlap: cloud-run-start e railway-start.

## 2) Codigo Morto (candidatos)

### Confianca alta
- Servicos desabilitados e duplicados:
  - server/services/contract/contract-service.ts
  - server/services/contract/invoice-service.ts
  - server/services/contract/post-sale-service.ts
  Evidencia: retornos nulos/estruturas placeholder, sem uso funcional real.

- Arquivos backup expostos em app/api:
  - app/api/workspace/members/route.ts.backup
  - app/api/workspace/invite/route.ts.backup
  - app/api/contracts/[opportunityId]/route.ts.backup
  - app/api/v1/contracts/[id]/route.ts.backup
  - app/api/api-keys/route.ts.backup
  - app/api/marketplace/quotes/route.ts.backup
  - app/api/marketplace/suppliers/route.ts.backup
  - app/api/radar/agency-score/route.ts.backup

### Confianca media
- Estrutura paralela de conectores em src/tenders e server/services/radar/portal-connectors.
  Nao e codigo morto hoje, mas e area de sombra arquitetural.

## 3) Codigo Duplicado

### Duplicacao confirmada
- Configuracao de tenders em dois lugares:
  - src/tenders/config.ts
  - server/services/radar/portal-connectors/config.ts

- Startup scripts com logica muito similar:
  - scripts/cloud-run-start.mjs
  - scripts/railway-start.mjs

- Triplicacao de servicos de contrato desabilitados:
  - contract-service.ts
  - invoice-service.ts
  - post-sale-service.ts

## 4) Codigo Obsoleto

- Adaptadores legados ativos:
  - server/services/structured-extraction/legacy-adapter.ts
  - server/services/radar/portal-connectors/legacy-registry.ts

- Inconsistencia historica importante:
  - MASTER_PLAN.md registra epicos E5/E10 como concluidos, mas os servicos atuais de contrato estao em estado desabilitado.

## 5) Divida Tecnica

- Fronteira entre integracao externa e rotas HTTP nao totalmente padronizada.
- Duplicacao estrutural de conectores eleva custo de manutencao.
- Scripts de boot grandes e duplicados elevam risco operacional.
- Controle de autorizacao admin heterogeneo em rotas legadas.

## 6) Seguranca

### Achados criticos
- Rotas AI Lab fora do gateway padrao e sem auth padronizada:
  - app/api/ai-lab/ddi/route.ts
  - app/api/ai-lab/audit-edital/route.ts

- Endpoint admin com regra fragil e hardcoded:
  - app/api/admin/fix-radar-snapshots/route.ts

### Achados moderados
- Cron com segredo estatico no header Authorization:
  - app/api/cron/catalog-sync/route.ts

### Pontos positivos
- Rotas admin mais novas adotam requireAdminPermissionForApi de forma consistente.

## 7) Performance

- pricing-engine executa persistencia com muitos creates em loops por item (alto custo em lotes grandes).
- state-portal-ingestion processa conectores principalmente em serie.
- startup scripts concentram tarefas pesadas de inicializacao e podem aumentar cold start.

## 8) Banco de Dados (Prisma)

- Boa cobertura de indices no schema principal.
- Migrations presentes e organizadas.
- Nao ha modelos Contract/Invoice/PostSale no schema atual, apesar de referencias historicas no plano.

## 9) Providers e Integracoes

### Padrao correto encontrado
- Billing provider factory centralizada.
- AI Lab gateway consolidado em server/integrations/ai-lab.

### Quebra de padrao encontrada
- DDI e Audit-Edital fazem fetch direto nas rotas, fora do provider/gateway.

## 10) Plano de Migracao (ciclos)

### Ciclo 1 - Seguranca e padronizacao AI Lab
- Migrar ddi/audit-edital para server/integrations/ai-lab.
- Exigir auth padrao nas duas rotas.
- Adicionar testes de contrato das rotas.
- Resultado esperado: eliminacao de bypass de provider e reducao de risco de acesso indevido.

### Ciclo 2 - Governanca de admin e cron
- Corrigir endpoint fix-radar-snapshots para permissionamento central.
- Endurecer cron catalog-sync com camada adicional (allowlist interna, timestamp/nonce, rate-limit).
- Resultado esperado: superficie admin/cron mais robusta.

### Ciclo 3 - Consolidacao de conectores
- Definir fonte unica de config (src/tenders ou portal-connectors).
- Migrar importadores gradualmente e remover duplicacao.
- Resultado esperado: menor custo de manutencao e menos divergencia funcional.

### Ciclo 4 - Limpeza tecnica controlada
- Tratar stubs de contract: remover com deprecation plan ou reimplementar de forma consistente com schema.
- Eliminar arquivos .backup de app/api e ajustar processo para evitar reincidencia.
- Resultado esperado: reducao de ruido, risco operacional e ambiguidade arquitetural.

## 11) Checklist de Decisao Obrigatoria (antes de alterar funcionalidade)

### Item A - AI Lab DDI/Audit
- Existe implementacao semelhante? SIM
- Arquivos encontrados:
  - server/integrations/ai-lab/index.ts
  - app/api/ai-lab/ddi/route.ts
  - app/api/ai-lab/audit-edital/route.ts
- Pode reutilizar? SIM
- Esta obsoleta? PARCIAL
- Decisao: atualizar

### Item B - Config de conectores
- Existe implementacao semelhante? SIM
- Arquivos encontrados:
  - src/tenders/config.ts
  - server/services/radar/portal-connectors/config.ts
- Pode reutilizar? SIM
- Esta obsoleta? PARCIAL
- Decisao: substituir por fonte unica

### Item C - Servicos de contrato
- Existe implementacao semelhante? SIM (tripla)
- Arquivos encontrados:
  - server/services/contract/contract-service.ts
  - server/services/contract/invoice-service.ts
  - server/services/contract/post-sale-service.ts
- Pode reutilizar? NAO
- Esta obsoleta? SIM
- Decisao: remover ou recriar com base em schema real

## 12) Priorizacao executiva

1. Alta: AI Lab ddi/audit + auth padrao
2. Alta: fix-radar-snapshots com permissao central
3. Alta: limpeza de .backup em app/api
4. Media: consolidacao de config dos conectores
5. Media: consolidacao de scripts de startup
6. Media: estrategia definitiva para modulo contract

---

Documento de continuidade tecnica para execucao em ciclos curtos, com validacao por testes e mitigacao de risco por etapa.
