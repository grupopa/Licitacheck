# MODULE 5 — RADAR ARCHITECTURE

> **Data**: 2026-07-31
> **Status**: AGUARDANDO APROVAÇÃO
> **Objetivo**: Reduzir acoplamento, não apenas reorganizar arquivos.

---

## 1. Resumo Executivo

O Radar é o maior módulo do sistema: **93 arquivos, 36.526 linhas** (36% do
backend total). Contém 5 God Services acima de 1.000 linhas e 9 serviços entre
500-1.000 linhas.

O módulo mistura **orquestração de casos de uso** (busca, sync, email) com
**regras de negócio** (scoring, fit, personalização) e **infraestrutura**
(connectors, HTTP clients, cache). Isso cria acoplamento desnecessário e
dificulta teste unitário.

**Decisão**: O Radar será reestruturado como um **orquestrador de casos de uso**.
Regras de negócio serão movidas para o domínio. Infraestrutura será isolada em
adapters.

---

## 2. Mapa Atual do Módulo

### 2.1 Estrutura (93 arquivos)

```
server/services/radar/
├── 5 God Services (>1.000 linhas)     → 36% do módulo
├── 9 Large Services (500-1.000)       → 25% do módulo
├── 79 Services regulares (<500)       → 39% do módulo
```

### 2.2 God Services Identificados

| # | Serviço | Linhas | Exports | Responsabilidades Misturadas |
|---|---|---|---|---|
| 1 | `radar-opportunity-email-service.ts` | 2.676 | 8 | Email dispatch + personalização + fit + WhatsApp + queue + digest |
| 2 | `radar-opportunity-service.ts` | 2.267 | 37 | Busca + sync + cache + import + detail + prefetch + constants |
| 3 | `radar-analysis-pipeline.ts` | 1.824 | 5 | Import + analysis + card mapping + detail + attachments + AI |
| 4 | `price-intelligence-service.ts` | 1.503 | 15 | Normalização + matching + histórico + budget + summary |
| 5 | `organ-consolidated-score-service.ts` | 1.376 | 20+ | Scoring + histórico + badges + signals + trends |

### 2.3 Large Services (500-1.000 linhas)

| # | Serviço | Linhas | Responsabilidades |
|---|---|---|---|
| 6 | `radar-detail-service.ts` | 1.331 | Detail + PNCP client + items + attachments |
| 7 | `radar-ai-search-service.ts` | 1.147 | AI search + LLM + embeddings |
| 8 | `radar-personalization-service.ts` | 1.004 | Personalização + preferências + scoring |
| 9 | `opportunity-item-normalization.ts` | 889 | Normalização de itens |
| 10 | `dou-inlabs-ingestion-service.ts` | 875 | DOU ingestion |
| 11 | `radar-ai-lab-proxy.ts` | 711 | AI Lab proxy + normalization |
| 12 | `radar-index-sync.ts` | 708 | Index sync |
| 13 | `radar-opportunity-fit-service.ts` | 595 | Fit scoring |
| 14 | `querido-diario-connector.ts` | 595 | Gazette connector |

---

## 3. Responsabilidades Atuais (Antes)

### 3.1 Radar como ORQUESTRADOR (deve ser)

| Caso de Uso | Serviço | Entrada | Saída |
|---|---|---|---|
| Buscar oportunidades | `searchRadarOpportunities` | filtros, query, user | lista de cards |
| Sincronizar PNCP | `syncRadarOpportunityIndex` | cron trigger | upsert no banco |
| Importar oportunidade | `importRadarOpportunity` | numeroControlePncp | analysis criada |
| Enviar emails | `dispatchOpportunityEmails` | scheduler | email delivery |
| Personalizar busca | `applyRadarPersonalization` | user profile, results | re-rankeado |

### 3.2 Regras de Negócio (devem ser movidas para domínio)

| Regra | Local Atual | Local Alvo |
|---|---|---|
| Fit scoring | `radar-opportunity-fit-service.ts` | `server/domain/radar/` |
| Personalização | `radar-personalization-service.ts` | `server/domain/radar/` |
| Card mapping | `radar-card-mapping.ts` | `server/domain/radar/` |
| Item normalization | `opportunity-item-normalization.ts` | `server/domain/radar/` |
| Price intelligence | `price-intelligence-service.ts` | `server/domain/radar/` |
| Search relevance | `radar-ai-search-service.ts` | `server/domain/radar/` |
| Opportunity normalization | `opportunity-normalization.ts` | `server/domain/radar/` |

### 3.3 Infraestrutura (devem ser isoladas em adapters)

| Infraestrutura | Local Atual | Local Alvo |
|---|---|---|
| PNCP HTTP client | `radar-pncp-client.ts` | `server/infra/providers/pncp/` |
| Portal connectors | `portal-connectors/` (17 files) | `server/infra/providers/portals/` |
| DOU ingestion | `dou-inlabs-ingestion-service.ts` | `server/infra/providers/dou/` |
| LicitNet ingestion | `licitanet-discovery-service.ts` | `server/infra/providers/licitanet/` |
| Email queue | `radar-opportunity-email-service.ts` | `server/infra/queues/` |
| Persistent cache | `radar-persistent-cache.ts` | `server/infra/cache/` |
| File download | `radar-file-download.ts` | `server/infra/storage/` |

---

## 4. Dependências Atuais

### 4.1 Dependências Externas (fora do radar)

```
Radar importa:
├── @/server/db                        (Prisma)
├── @/server/config/env                (config)
├── @/server/auth/email-address        (auth)
├── @/server/auth/unsubscribe-token    (auth)
├── @/server/domain/bidding/           (bidding identity)
├── @/server/integrations/ai-lab/      (AI Lab)
├── @/server/notifications/email/      (email)
├── @/server/providers/shared/         (HTTP client)
├── @/server/services/ai/              (AI gateway)
├── @/server/services/analysis-service (ANALYSIS SERVICE — circular risk!)
├── @/server/services/catalog/         (catalog)
├── @/server/services/embeddings/      (embeddings)
├── @/server/services/notifications/   (notifications)
├── @/server/services/account/         (user profile)
├── @/lib/text                         (shared)
├── @/lib/prisma-json                  (shared)
├── @/lib/brazil-state-centers         (shared)
├── @/lib/municipality-coordinates     (shared)
└── @/lib/security/url                 (shared)
```

### 4.2 Dependência Circular Crítica

```
server/services/radar/radar-analysis-pipeline.ts
    ↓ imports
server/services/analysis-service.ts
    ↓ imports
server/services/radar/radar-analysis-pipeline.ts
```

**Radar ↔ Analysis formam um ciclo.** Isso é o maior risco do módulo.

### 4.3 Dependências Internas (radar → radar)

| Dependência | Files que usam |
|---|---|
| `radar-utils.ts` | 35 arquivos |
| `radar-constants.ts` | 20 arquivos |
| `radar-server-types.ts` | 15 arquivos |
| `radar-opportunity-service.ts` | 10 arquivos |
| `radar-detail-service.ts` | 8 arquivos |
| `radar-search-helpers.ts` | 7 arquivos |
| `radar-card-mapping.ts` | 6 arquivos |

---

## 5. Eventos de Entrada e Saída

### 5.1 Entrada (Triggers)

| Evento | Fonte | Dispara |
|---|---|---|
| Busca Radar | API `GET /api/radar/opportunities` | `searchRadarOpportunities` |
| Detalhe | API `GET /api/radar/opportunity` | `getRadarOpportunityByControl` |
| Sync PNCP | Cron `POST /api/cron/radar-sync` | `syncRadarOpportunityIndex` |
| Precarga PNCP | Cron `POST /api/cron/precarga-pncp` | `precargaPncp` |
| Import manual | API `POST /api/radar/import` | `importRadarOpportunity` |
| Email digest | Cron externo | `dispatchOpportunityEmails` |
| Enrichment | API `POST /api/radar/opportunity/enrich` | `enrichRadarOpportunity` |
| Preferences | API `GET/PUT /api/radar/preferences` | `getRadarPreferences` |
| Price intelligence | API `GET /api/radar/prices` | `searchHistoricalPrices` |
| Map | API `GET /api/radar/map` | `searchRadarOpportunities` + geo |

### 5.2 Saída (Efeitos)

| Evento | Destino | Causa |
|---|---|---|
| Opportunity criada | `RadarOpportunityIndex` | sync/import |
| Analysis criada | `Analysis` | import |
| Email enviado | `OpportunityEmailDelivery` | digest scheduler |
| Notificação in-app | `UserNotification` | opportunity match |
| WhatsApp enviado | WhatsApp API | opportunity match |
| Cache preenchido | Redis/LRU | busca |
| Card re-rankeado | Frontend | personalização |

---

## 6. Consumers do Radar

| Consumer | Arquivo | Tipo |
|---|---|---|
| 34 rotas API | `app/api/radar/**` | API |
| 2 rotas cron | `app/api/cron/radar-sync`, `precarga-pncp` | Cron |
| 14 scripts | `scripts/` (radar-prewarm, run-radar-sync, etc.) | Script |
| 10+ componentes | `components/radar/**` | Frontend |
| 5+ services | `server/services/analysis-service`, `chat`, `agenda`, `notifications` | Server |
| Restate workflows | `server/restate/workflows/radar-sync.ts`, `incremental-sync.ts` | Workflow |

---

## 7. Decomposição Proposta

### 7.1 Fase 1 — Quebrar God Services

| God Service | Decompõe em | Linhas estimadas |
|---|---|---|
| `radar-opportunity-email-service.ts` (2.676) | `email/digest-dispatch.ts`, `email/queue-processor.ts`, `email/email-renderer.ts`, `email/whatsapp-alert.ts`, `email/opportunity-matcher.ts` | 5 × ~500 |
| `radar-opportunity-service.ts` (2.267) | `search/search-orchestrator.ts`, `search/cache-layer.ts`, `sync/sync-orchestrator.ts`, `detail/opportunity-detail.ts`, `import/import-handler.ts`, `prefetch/prefetch-handler.ts` | 6 × ~380 |
| `radar-analysis-pipeline.ts` (1.824) | `analysis/import-pipeline.ts`, `analysis/analysis-trigger.ts`, `analysis/card-mapper.ts`, `analysis/attachment-resolver.ts` | 4 × ~450 |
| `price-intelligence-service.ts` (1.503) | `pricing/normalization.ts`, `pricing/matching.ts`, `pricing/historical-search.ts`, `pricing/budget-calculator.ts`, `pricing/summary.ts` | 5 × ~300 |
| `organ-consolidated-score-service.ts` (1.376) | `scoring/signal-extractor.ts`, `scoring/score-aggregator.ts`, `scoring/badge-builder.ts`, `scoring/trend-builder.ts` | 4 × ~350 |

**Total**: 24 novos arquivos, ~11.800 linhas decompostas.

### 7.2 Fase 2 — Extrair Domínio

| Domínio | Movido de | Para |
|---|---|---|
| Fit scoring | `radar-opportunity-fit-service.ts` | `server/domain/radar/fit-scoring.ts` |
| Personalização | `radar-personalization-service.ts` | `server/domain/radar/personalization.ts` |
| Card mapping | `radar-card-mapping.ts` | `server/domain/radar/card-mapping.ts` |
| Item normalization | `opportunity-item-normalization.ts` | `server/domain/radar/items.ts` |
| Search relevance | `radar-ai-search-service.ts` | `server/domain/radar/search-relevance.ts` |
| Price intelligence | `price-intelligence-service.ts` | `server/domain/radar/pricing.ts` |

**Resultado**: Regras de negócio puras, testáveis sem Prisma/HTTP.

### 7.3 Fase 3 — Isolar Infraestrutura

| Infra | Movido de | Para |
|---|---|---|
| PNCP client | `radar-pncp-client.ts` | `server/infra/providers/pncp/` |
| Portal connectors | `portal-connectors/` | `server/infra/providers/portals/` |
| DOU | `dou-inlabs-ingestion-service.ts` | `server/infra/providers/dou/` |
| LicitNet | `licitanet-discovery-service.ts` | `server/infra/providers/licitanet/` |
| Cache | `radar-persistent-cache.ts` | `server/infra/cache/` |
| File download | `radar-file-download.ts` | `server/infra/storage/` |

### 7.4 Fase 4 — Quebrar Ciclo Radar ↔ Analysis

**Estratégia**:
1. Extrair `analysis-trigger` (import pipeline) para `server/domain/analysis/`
2. `radar-analysis-pipeline.ts` passa a importar apenas o trigger
3. `analysis-service.ts` passa a importar `server/domain/analysis/` (não radar)
4. Ciclo quebrado: `radar → domain/analysis` e `analysis → domain/analysis`

---

## 8. Risco e Mitigação

| Risco | Severidade | Mitigação |
|---|---|---|
| Ciclo Radar ↔ Analysis | ALTO | Extrair domínio primeiro, quebrar ciclo em commit isolado |
| God Services (36% do módulo) | ALTO | 24 arquivos novos, cada um com teste |
| 34 rotas API dependem do radar | MÉDIO | Manter re-exports até consumers migrarem |
| Connectors estaduais (17 files) | MÉDIO | Não mudar comportamento, apenas mover |
| Cache depende de infraestrutura | BAIXO | Isolar em adapter primeiro |

---

## 9. Estratégia de Migração

| Passo | Ação | Commits |
|---|---|---|
| 1 | Extrair domínio radar (fit, card, items, personalização) | 4 commits |
| 2 | Quebrar ciclo Radar ↔ Analysis | 2 commits |
| 3 | Decompor `radar-opportunity-service.ts` | 6 commits |
| 4 | Decompor `radar-opportunity-email-service.ts` | 5 commits |
| 5 | Decompor `radar-analysis-pipeline.ts` | 4 commits |
| 6 | Decompor `price-intelligence-service.ts` | 5 commits |
| 7 | Decompor `organ-consolidated-score-service.ts` | 4 commits |
| 8 | Mover infraestrutura (PNCP, portals, DOU, cache) | 6 commits |
| 9 | Limpar rotas gordas (radar/opportunities 1.787 linhas) | 2 commits |
| 10 | Limpar rotas gordas (radar/map 656 linhas) | 2 commits |

**Total estimado**: 40 commits atômicos, ~4 semanas.

---

## 10. Critérios de Aceite

- [ ] Zero God Services >1.000 linhas no radar
- [ ] Zero serviços >500 linhas no radar (exceto connectors)
- [ ] Ciclo Radar ↔ Analysis eliminado
- [ ] Domínio radar em `server/domain/radar/`
- [ ] Infraestrutura em `server/infra/providers/`
- [ ] 34 rotas API continuam funcionando
- [ ] 14 scripts continuam funcionando
- [ ] Testes existentes passam (regressão zero)
- [ ] `npm run typecheck` PASS
- [ ] `npm run build` PASS
- [ ] Sem duplicação de código

---

**Fim do Module 5 — Radar Architecture.**
