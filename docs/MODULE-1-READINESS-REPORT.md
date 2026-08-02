# MODULE 1 — MIGRATION READINESS REPORT
# Shared Utilities

> **Data**: 2026-07-31
> **Status**: PRONTO PARA APROVAÇÃO

---

## Achado Importante

O plano original listava 11 arquivos. Após análise profunda de consumers,
o plano foi corrigido para:

- **6 arquivos** → mover para `server/shared/`
- **4 arquivos** → remover (código morto, zero consumers)
- **2 arquivos** → permanecer em `lib/` (shared puro entre server + frontend)
- **1 arquivo de dados** → mover junto (`br-municipios.csv`)

---

## Arquivo 1 — `lib/text.ts`

**Caminho atual**: `lib/text.ts`
**Destino**: `server/shared/text.ts`
**Linhas**: 102
**Funções exportadas**: `decodeHtmlEntities`, `stripHtmlToText`, `normalizeSearchText`, `splitSearchTokens`, `uniqueTokens`, `countSignalHits`, `extractMeaningfulTokens`, `extractHighlightTokens`

### Dependências

- Nenhuma dependência de `lib/` ou `@/` — módulo puro, sem imports

### Consumers

| # | Arquivo | Import | Camada |
|---|---|---|---|
| 1 | `server/services/analysis-service.ts` | `normalizeSearchText` | server |
| 2 | `server/services/analysis/analysis-document-service.ts` | `normalizeSearchText` | server |
| 3 | `server/services/bid-intelligence-service.ts` | `normalizeSearchText` | server |
| 4 | `server/services/business-intelligence/adaptive-intelligence.ts` | `normalizeSearchText` | server |
| 5 | `server/services/business-intelligence/commercial-decision-engine.ts` | `normalizeSearchText` | server |
| 6 | `server/services/chat/document-chunk-service.ts` | `normalizeSearchText` | server |
| 7 | `server/services/chat/document-retrieval-service.ts` | `extractMeaningfulTokens, normalizeSearchText` | server |
| 8 | `server/services/classification/document-classifier.ts` | `countSignalHits, normalizeSearchText` | server |
| 9 | `server/services/compliance/compliance-engine.ts` | `countSignalHits, extractMeaningfulTokens, normalizeSearchText` | server |
| 10 | `server/services/compliance/qualification-center-service.ts` | `normalizeSearchText` | server |
| 11 | `server/services/compliance/qualification-readiness-service.ts` | `normalizeSearchText` | server |
| 12 | `server/services/decision/procurement-decision-engine.ts` | `normalizeSearchText` | server |
| 13 | `server/services/document-intelligence/document-role.ts` | `normalizeSearchText` | server |
| 14 | `server/services/document-intelligence/sections.ts` | `normalizeSearchText` | server |
| 15 | `server/services/extraction/requirement-extractor.ts` | `countSignalHits, normalizeSearchText` | server |
| 16 | `server/services/opportunity/opportunity-assessment-service.ts` | `normalizeSearchText` | server |
| 17 | `server/services/opportunity/opportunity-document-intelligence.ts` | `normalizeSearchText` | server |
| 18 | `server/services/opportunity/opportunity-intake-metadata.ts` | `normalizeSearchText` | server |
| 19 | `server/services/opportunity/opportunity-market-normalizer.ts` | `extractMeaningfulTokens, normalizeSearchText` | server |
| 20 | `server/services/parser/extract-items.ts` | `normalizeSearchText` | server |
| 21 | `server/services/parser/extract-requirements.ts` | `normalizeSearchText` | server |
| 22 | `server/services/pricing/matching-engine.ts` | `splitSearchTokens` | server |
| 23 | `server/services/pricing/normalization.ts` | `normalizeSearchText, splitSearchTokens` | server |
| 24 | `server/services/proposal-item-validation.ts` | `normalizeSearchText` | server |
| 25 | `server/services/radar/opportunity-item-normalization.ts` | `stripHtmlToText` | server |
| 26 | `server/services/radar/portal-connectors/connectors/dfComprasConnector.ts` | `stripHtmlToText` | server |
| 27 | `server/services/radar/portal-connectors/connectors/piCentralComprasConnector.ts` | `stripHtmlToText` | server |
| 28 | `server/services/radar/portal-connectors/connectors/seComprasNetConnector.ts` | `stripHtmlToText` | server |
| 29 | `server/services/radar/portal-connectors/connectors/toComprasConnector.ts` | `stripHtmlToText` | server |
| 30 | `server/services/radar/radar-detail-service.ts` | `stripHtmlToText` | server |
| 31 | `server/services/radar/radar-opportunity-enrichment-service.ts` | `normalizeSearchText` | server |
| 32 | `server/services/radar/radar-pncp-client.ts` | `normalizeSearchText` | server |
| 33 | `server/services/radar/radar-search-helpers.ts` | `stripHtmlToText` | server |
| 34 | `server/services/structured-extraction/aliases.ts` | `normalizeSearchText` | server |
| 35 | `server/services/structured-extraction/boolean-parser.ts` | `normalizeSearchText` | server |
| 36 | `server/services/structured-extraction/date-parser.ts` | `normalizeSearchText` | server |
| 37 | `server/services/structured-extraction/extractor.ts` | `normalizeSearchText` | server |
| 38 | `server/services/structured-extraction/money-parser.ts` | `normalizeSearchText` | server |
| 39 | `server/services/structured-extraction/output.ts` | `normalizeSearchText` | server |
| 40 | `server/services/structured-extraction/segmenter.ts` | `normalizeSearchText` | server |
| 41 | `server/providers/mock/mock-opportunity-intelligence-provider.ts` | `countSignalHits, normalizeSearchText` | server |
| 42 | `server/providers/real/real-opportunity-intelligence-provider.ts` | `normalizeSearchText` | server |
| 43 | `server/providers/real/real-opportunity-structured-items-provider.ts` | `normalizeSearchText` | server |
| 44 | `components/radar/radar-opportunity-card.tsx` | `extractHighlightTokens` | **frontend** |
| 45 | `components/radar/radar-opportunity-detail-page.tsx` | `stripHtmlToText` | **frontend** |

### Nível de Risco

**BAIXO** — módulo puro sem dependências. 43 consumers server-side atualizam path mecanicamente. 2 consumers frontend recebem re-export temporário em `lib/text.ts`.

### Estratégia

**MOVER**. Copiar conteúdo para `server/shared/text.ts`. Atualizar 43 imports server. Criar re-export em `lib/text.ts` para os 2 componentes frontend. Remover re-export no Módulo 11 (cleanup).

### Rollback

`git revert`. Paths voltam ao original.

### Testes

- `npm run typecheck` — zero erros
- `npm test` — todos passam
- `grep -r "@/lib/text" server/` — zero resultados após migração

---

## Arquivo 2 — `lib/prisma-json.ts`

**Caminho atual**: `lib/prisma-json.ts`
**Destino**: `server/shared/prisma-json.ts`
**Linhas**: 53
**Funções exportadas**: `toPrismaJsonValue`

### Dependências

- `@prisma/client` — importa `Prisma` para tipagem

### Consumers

| # | Arquivo | Camada |
|---|---|---|
| 1 | `server/services/analysis-service.ts` | server |
| 2 | `server/services/analysis/analysis-edital-service.ts` | server |
| 3 | `server/services/billing/providers/asaas-provider.ts` | server |
| 4 | `server/services/billing/stripe-billing-service.ts` | server |
| 5 | `server/services/manual-edital-debug/service.ts` | server |
| 6 | `server/services/pdf-text/persistence.ts` | server |
| 7 | `server/services/pricing/pricing-engine.ts` | server |
| 8 | `server/services/privacy/privacy-service.ts` | server |
| 9 | `server/services/radar/pncp-attachments-store.ts` | server |

### Nível de Risco

**BAIXO** — 9 consumers, todos server-side, zero frontend.

### Estratégia

**MOVER**. Atualizar 9 imports. Arquivo antigo deletado.

### Rollback

`git revert`.

### Testes

- `npm run typecheck`
- `grep -r "@/lib/prisma-json" server/` — zero resultados

---

## Arquivo 3 — `lib/final-decision.ts`

**Caminho atual**: `lib/final-decision.ts`
**Destino**: `server/shared/final-decision.ts`
**Linhas**: 227
**Funções exportadas**: `FinalDecisionV2` (type), `finalDecisionV2Schema` (Zod), `executiveStatusToFinalDecision`, `buildCanonicalFinalDecisionFromAssessment`, `uniqueDecisionItems`

### Dependências

- `zod` — schema de validação
- Nenhuma dependência de `lib/` ou `@/`

### Consumers

| # | Arquivo | Import | Camada |
|---|---|---|---|
| 1 | `server/services/ai/analysis-ai-service.ts` | `FinalDecisionV2` (type) | server |
| 2 | `server/services/analysis-snapshot-service.ts` | `FinalDecisionV2`, `finalDecisionV2Schema`, `buildCanonicalFinalDecisionFromAssessment` | server |
| 3 | `app/api/opportunities/[id]/intelligence/route.ts` | `buildCanonicalFinalDecisionFromAssessment` | api |

### Nível de Risco

**BAIXO** — 3 consumers, todos server/api, zero frontend.

### Estratégia

**MOVER**. Atualizar 3 imports. Arquivo antigo deletado.

### Rollback

`git revert`.

### Testes

- `npm run typecheck`
- `grep -r "@/lib/final-decision" server/ app/` — zero resultados

---

## Arquivo 4 — `lib/municipality-coordinates.ts`

**Caminho atual**: `lib/municipality-coordinates.ts`
**Destino**: `server/shared/municipality-coordinates.ts`
**Linhas**: 150
**Funções exportadas**: `findMunicipalitiesWithinRadiusKm`, `resolveMunicipalityCoordinates`

### Dependências

- `node:fs` — lê arquivo CSV do disco
- `node:path` — resolve caminho do CSV
- `@/lib/brazil-geo` — `normalizeGeoText` (função pura, permanece em lib/)
- `@/lib/brazil-state-centers` — `haversineDistanceKm` (função pura, permanece em lib/)
- **`lib/data/br-municipios.csv`** — 5.571 linhas, lido em runtime via `fs.readFileSync`

### Consumers

| # | Arquivo | Import | Camada |
|---|---|---|---|
| 1 | `server/services/radar/radar-opportunity-service.ts` | `findMunicipalitiesWithinRadiusKm`, `resolveMunicipalityCoordinates` | server |
| 2 | `server/services/radar/radar-personalization-service.ts` | `resolveMunicipalityCoordinates` | server |
| 3 | `app/api/radar/map/route.ts` | `resolveMunicipalityCoordinates` | api |

### Nível de Risco

**MÉDIO** — dependência de filesystem (`fs.readFileSync`) e arquivo de dados CSV. Path hardcoded: `path.join(process.cwd(), "lib", "data", "br-municipios.csv")`. Ao mover o .ts, o path do CSV quebra.

### Estratégia

**MOVER + atualizar path do CSV**. Duas opções:

**Opção A (recomendada)**: Mover `lib/data/br-municipios.csv` para `server/shared/data/br-municipios.csv` e atualizar o path no código.

**Opção B (alternativa)**: Manter CSV em `lib/data/` e atualizar path para apontar para lá de `server/shared/`.

Vou com Opção A: manter dados junto do módulo.

### Rollback

`git revert`. Path volta ao original.

### Testes

- `npm run typecheck`
- Teste manual: chamar `resolveMunicipalityCoordinates` em dev — deve retornar coordenadas

---

## Arquivo 5 — `lib/tool-suite-access.ts`

**Caminho atual**: `lib/tool-suite-access.ts`
**Destino**: `server/shared/tool-suite-access.ts`
**Linhas**: 199
**Funções exportadas**: `TOOL_SUITE_FEATURE_CATALOG`, `canAccessToolSuiteFeature`, `getToolSuiteFeatureRequirement`, `canAccessWorkspaceModule`, `getWorkspaceModuleRequirement`, `normalizeAppPlanKey`

### Dependências

- `@/lib/constants` — `PLAN_KEY_LABELS`, `AppPlanKey`, `getPlanKeyLabel` (permanece em lib/)

### Consumers

| # | Arquivo | Import | Camada |
|---|---|---|---|
| 1 | `server/services/analysis-service.ts` | `canAccessWorkspaceModule` | server |
| 2 | `server/services/analysis/analysis-utils.ts` | `canAccessWorkspaceModule` | server |
| 3 | `app/api/tools/homologated-processes/route.ts` | `canAccessToolSuiteFeature, normalizeAppPlanKey` | api |
| 4 | `app/api/tools/pca-items/route.ts` | `canAccessToolSuiteFeature, normalizeAppPlanKey` | api |
| 5 | `app/api/tools/pca-link-job/route.ts` | `canAccessToolSuiteFeature, normalizeAppPlanKey` | api |
| 6 | `app/api/tools/pca-orgao/[orgaoId]/anos/[ano]/sequenciais/route.ts` | `canAccessToolSuiteFeature, normalizeAppPlanKey` | api |
| 7 | `app/api/tools/pca-sync/route.ts` | `canAccessToolSuiteFeature, normalizeAppPlanKey` | api |
| 8 | `app/account/page.tsx` | múltiplos | **frontend** |
| 9 | `app/analyses/new/page.tsx` | `canAccessWorkspaceModule, getWorkspaceModuleRequirement` | **frontend** |
| 10 | `app/analyses/page.tsx` | `getWorkspaceModuleRequirement` | **frontend** |
| 11 | `app/ferramentas/homologados/page.tsx` | `getToolSuiteFeatureRequirement, normalizeAppPlanKey` | **frontend** |
| 12 | `app/ferramentas/page.tsx` | múltiplos | **frontend** |
| 13 | `app/ferramentas/precificacao/page.tsx` | `getToolSuiteFeatureRequirement, normalizeAppPlanKey` | **frontend** |
| 14 | `app/ferramentas/recebimento/page.tsx` | `getToolSuiteFeatureRequirement, normalizeAppPlanKey` | **frontend** |
| 15 | `app/mapa/page.tsx` | `getWorkspaceModuleRequirement` | **frontend** |
| 16 | `app/monitoring/page.tsx` | `getToolSuiteFeatureRequirement` | **frontend** |
| 17 | `app/opportunities/bidding/page.tsx` | `getToolSuiteFeatureRequirement` | **frontend** |
| 18 | `components/public/pricing-grid.tsx` | múltiplos | **frontend** |

### Nível de Risco

**MÉDIO** — 2 consumers server-side (fácil mover), mas 13 consumers frontend precisam de re-export. `lib/tool-suite-access.ts` importa de `@/lib/constants` que permanece em lib/.

### Estratégia

**MOVER + re-export**. Mover conteúdo para `server/shared/tool-suite-access.ts`. Criar re-export em `lib/tool-suite-access.ts` que importa de `server/shared/` e re-exporta tudo. Assim os 13 consumers frontend não precisam mudar. Remover re-export no Módulo 11.

**Nota**: como `tool-suite-access.ts` importa `@/lib/constants`, o arquivo em `server/shared/` pode importar de `@/lib/constants` sem problema (constants permanece em lib/).

### Rollback

`git revert`.

### Testes

- `npm run typecheck`
- `npm test`
- `grep -r "@/lib/tool-suite-access" server/` — zero resultados (após migração)

---

## Arquivo 6 — `lib/security/html-sanitizer.ts`

**Caminho atual**: `lib/security/html-sanitizer.ts`
**Destino**: `server/shared/html-sanitizer.ts`
**Linhas**: 42
**Funções exportadas**: `sanitizeManagedHtml`

### Dependências

- `isomorphic-dompurify` — sanitização HTML

### Consumers

| # | Arquivo | Import | Camada |
|---|---|---|---|
| 1 | `server/admin/managed-page-service.ts` | `sanitizeManagedHtml` | server |

### Nível de Risco

**BAIXO** — 1 consumer, server-side, zero frontend.

### Estratégia

**MOVER**. Atualizar 1 import. Arquivo antigo deletado.

### Rollback

`git revert`.

### Testes

- `npm run typecheck`

---

## Arquivo 7 — `lib/ai-lab/assistant-prompt.ts` (DEAD CODE)

**Caminho atual**: `lib/ai-lab/assistant-prompt.ts`
**Destino**: REMOVER
**Linhas**: 92
**Consumers**: **0** — nenhum import encontrado no projeto

### Nível de Risco

**BAIXO** — código morto.

### Estratégia

**REMOVER**. Nenhuma referência em nenhum arquivo.

### Rollback

`git revert`.

### Testes

- `npm run build` — deve continuar funcionando

---

## Arquivo 8 — `lib/ai-lab/report-cache.ts` (DEAD CODE)

**Caminho atual**: `lib/ai-lab/report-cache.ts`
**Destino**: REMOVER
**Linhas**: 35
**Consumers**: **0** — nenhum import encontrado no projeto

### Nível de Risco

**BAIXO** — código morto.

### Estratégia

**REMOVER**.

### Rollback

`git revert`.

---

## Arquivo 9 — `lib/ai-lab/page-context.ts` (DEAD CODE)

**Caminho atual**: `lib/ai-lab/page-context.ts`
**Destino**: REMOVER
**Linhas**: 168
**Consumers**: **0** — nenhum import encontrado no projeto

### Nível de Risco

**BAIXO** — código morto.

### Estratégia

**REMOVER**.

### Rollback

`git revert`.

---

## Arquivo 10 — `lib/document-parser.ts` (DEAD CODE)

**Caminho atual**: `lib/document-parser.ts`
**Destino**: REMOVER
**Linhas**: 401
**Consumers**: **0** — nenhum import encontrado no projeto

### Nível de Risco

**BAIXO** — código morto.

### Estratégia

**REMOVER**.

### Rollback

`git revert`.

---

## Arquivos que PERMANECEM em `lib/`

### `lib/brazil-geo.ts`

**Razão**: consumers em ambos os lados — 5 rotas API + 3 componentes + 1 page.
**Ação**: NENHUMA. Permanece em `lib/`.

### `lib/brazil-state-centers.ts`

**Razão**: consumers em ambos os lados — 1 rota API + 1 server service + 1 componente.
**Ação**: NENHUMA. Permanece em `lib/`.

### `lib/data/br-municipios.csv`

**Razão**: dados lidos por `municipality-coordinates.ts` via `fs.readFileSync`.
**Ação**: MOVER para `server/shared/data/` junto com Arquivo 4.

---

## Resumo Executivo

| Ação | Arquivos | Linhas | Risk |
|---|---|---|---|
| MOVER para server/shared/ | 6 | 773 | Baixo-Médio |
| REMOVER (dead code) | 4 | 696 | Baixo |
| PERMANECEM em lib/ | 2 | 128 | Nenhum |
| **Total** | **12** | **1.597** | |

### Impacto Total

- **Imports a atualizar**: ~62 (45 server + 5 api + 2 com re-export + 10 que ficam via re-export)
- **Re-exports a criar**: 2 (`lib/text.ts`, `lib/tool-suite-access.ts`)
- **Arquivos deletados**: 4 (dead code) + 1 original de cada arquivo movido
- **Banco afetado**: NENHUM
- **Rotas afetadas**: NENHUMA (comportamento inalterado)
- **Frontend impactado**: ZERO (via re-exports)

### Dependências do Módulo 1 com Outros Módulos

- Módulo 2 (Scoring): NÃO depende do Módulo 1
- Módulo 3 (Validators): NÃO depende do Módulo 1
- Módulo 6 (Analysis): depende — `analysis-service.ts` importa `text.ts`, `prisma-json.ts`, `tool-suite-access.ts`. Mas não conflita.

**Módulo 1 é independente. Pode ser executado primeiro.**

---

## Perguntas para Aprovação

1. **Re-exports temporários**: Aceita que `lib/text.ts` e `lib/tool-suite-access.ts` virem re-exports temporários (apontando para `server/shared/`)? Serão removidos no Módulo 11 (Cleanup Final).

2. **CSV data file**: Aceita mover `lib/data/br-municipios.csv` para `server/shared/data/`?

3. **Dead code**: Aceita remover os 4 arquivos mortos (`lib/ai-lab/` 3 arquivos + `lib/document-parser.ts`) neste mesmo módulo?

4. **brazil-geo e brazil-state-centers**: Concorda que devem permanecer em `lib/` como shared puro?

---

**Fim do Migration Readiness Report — Módulo 1.**
