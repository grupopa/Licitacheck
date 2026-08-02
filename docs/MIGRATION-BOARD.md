# MIGRATION-BOARD.md — LicitaCheck Core V2

> **Data**: 2026-07-31
> **Status**: INICIAL — Aguardando aprovação para iniciar Módulo 1

---

## Status dos Módulos

| # | Módulo | Status | PR | Testes | Linhas Diff |
|---|---|---|---|---|---|
| 1 | Shared Utilities | NOT STARTED | — | — | — |
| 2 | Scoring Engine (consolidação) | NOT STARTED | — | — | — |
| 3 | Validators (split por domínio) | NOT STARTED | — | — | — |
| 4 | Bidding Identity | NOT STARTED | — | — | — |
| 5 | Radar (rotas → services + tenders) | NOT STARTED | — | — | — |
| 6 | Analysis (god object split) | NOT STARTED | — | — | — |
| 7 | AI Lab Report (consolidação) | NOT STARTED | — | — | — |
| 8 | Monitoring V2 | NOT STARTED | — | — | — |
| 9 | Proposals (PDF split) | NOT STARTED | — | — | — |
| 10 | Billing / Notifications / Admin | NOT STARTED | — | — | — |
| 11 | Cleanup Final | NOT STARTED | — | — | — |

---

## Legenda de Status

- **NOT STARTED** — Aguardando vez
- **PLAN READY** — Plano de migração documentado
- **IN PROGRESS** — Migração em andamento
- **TESTS PASSING** — Código migrado, testes passando
- **READY FOR REVIEW** — PR aberto, aguardando review
- **MIGRATED** — Código antigo removido, validado
- **REMOVED** — Arquivo antigo deletado

---

## Módulo 1 — Shared Utilities

### Status: NOT STARTED

### Arquivos a migrar

| De | Para | Linhas | Razão |
|---|---|---|---|
| `lib/text.ts` | `server/shared/text.ts` | 102 | 43 consumers server/ |
| `lib/prisma-json.ts` | `server/shared/prisma-json.ts` | 53 | 9 consumers server/ |
| `lib/final-decision.ts` | `server/shared/final-decision.ts` | 227 | 2 consumers server/ |
| `lib/municipality-coordinates.ts` | `server/shared/municipality-coordinates.ts` | 150 | 2 consumers server/ |
| `lib/tool-suite-access.ts` | `server/shared/tool-suite-access.ts` | 199 | 2 consumers server/ |
| `lib/brazil-geo.ts` | `server/shared/brazil-geo.ts` | 42 | 5 consumers api/ |
| `lib/brazil-state-centers.ts` | `server/shared/brazil-state-centers.ts` | 73 | 2 consumers server/ |
| `lib/security/html-sanitizer.ts` | `server/shared/html-sanitizer.ts` | 42 | 1 consumer server/ |
| `lib/ai-lab/assistant-prompt.ts` | `server/ai/assistant-prompt.ts` | 92 | Verificar |
| `lib/ai-lab/report-cache.ts` | `server/ai/report-cache.ts` | 35 | Verificar |
| `lib/ai-lab/page-context.ts` | `components/ai-lab/page-context.ts` | 168 | Client-side, mover para components |

### Imports afetados

- ~70 arquivos em server/ precisam atualizar paths de import
- ~15 arquivos em app/api/ precisam atualizar paths
- Nenhum componente frontend afetado (módulos são server-only)

### Rotas afetadas

Nenhuma rota deixa de funcionar — apenas paths de import mudam.

### Banco afetado

Nenhum.

### Risco

**BAIXO** — refatoração mecânica de paths de import.

### Rollback

`git revert` do PR. Paths de import voltam ao original.

### Testes necessários

- Typecheck completo (`npm run typecheck`)
- Build completo (`npm run build`)
- Todos os testes existentes passam (`npm test`)

### Critérios de aceite

- [ ] Todos os arquivos migrados para `server/shared/`
- [ ] Arquivos antigos removidos de `lib/`
- [ ] Nenhum import quebrado
- [ ] `npm run validate` passa
- [ ] Zero consumers de `@/lib/text` em server/ (após migração)
- [ ] Zero consumers de `@/lib/prisma-json` em server/

---

## Módulo 2 — Scoring Engine (consolidação)

### Status: NOT STARTED

### Arquivos a consolidar

| Ação | Arquivo | Linhas |
|---|---|---|
| MANTER (base) | `src/lib/opportunities/scoring/` (5 arquivos) | ~1.500 |
| REMOVER | `server/domain/scoring/scoring-engine.ts` | ~70 |
| REMOVER | `server/services/scoring/` (4 arquivos) | ~718 |
| MIGRAR base para | `server/radar/scoring/` | — |
| ATUALIZAR consumers | `app/api/scoring/route.ts` + 8 componentes | — |

### Imports afetados

- `app/api/scoring/route.ts` — muda de `server/services/scoring` para `server/radar/scoring`
- 8 componentes frontend — atualizam de `@/src/lib/opportunities/scoring` para novo path

### Risco

**MÉDIO** — mudança de comportamento de scoring visível ao usuário.

### Rollback

Feature flag: `SCORING_ENGINE_V2=true|false`. Se behavioral issue → revert flag.

### Critérios de aceite

- [ ] Uma única scoring engine em `server/radar/scoring/`
- [ ] `server/domain/scoring/` removido
- [ ] `server/services/scoring/` removido
- [ ] `src/lib/opportunities/scoring/` removido
- [ ] `app/api/scoring/route.ts` usa nova engine
- [ ] Todos os componentes radar usam nova engine
- [ ] Testes de scoring passam

---

## Módulo 3 — Validators (split por domínio)

### Status: NOT STARTED

### Arquivos a migrar

| De | Para | Consumers |
|---|---|---|
| `lib/validators.ts` schemas auth | `server/auth/auth.schema.ts` | 8 rotas auth |
| `lib/validators.ts` schemas analysis | `server/analysis/analysis.schema.ts` | 10 rotas analysis |
| `lib/validators.ts` schemas proposal | `server/proposals/proposal.schema.ts` | 5 rotas proposals |
| `lib/validators.ts` schemas radar | `server/radar/radar.schema.ts` | 15 rotas radar |
| `lib/validators.ts` schemas admin | `server/admin/admin.schema.ts` | 12 rotas admin |
| `lib/validators.ts` schemas billing | `server/billing/billing.schema.ts` | 5 rotas billing |
| `lib/validators.ts` schemas shared | `lib/validators.ts` (mantém só shared) | — |

### Risco

**BAIXO** — refatoração mecânica.

### Critérios de aceite

- [ ] `lib/validators.ts` contém apenas schemas compartilhados (se houver)
- [ ] Cada módulo tem seu schema local
- [ ] 57 rotas atualizadas
- [ ] `npm run validate` passa

---

## Módulo 4 — Bidding Identity

### Status: NOT STARTED

### Arquivos a migrar

| De | Para | Consumers |
|---|---|---|
| `src/lib/bidding/resolve-public-bidding-identity.ts` | `server/shared/bidding-identity.ts` | 16 arquivos |

### Risco

**BAIXO** — refatoração mecânica.

---

## Módulo 5 — Radar (rotas → services + tenders)

### Status: NOT STARTED

### Arquivos a refatorar

| Rota | Linhas | Extrair para |
|---|---|---|
| `app/api/radar/opportunities/route.ts` | 1.787 | `server/radar/search/radar-search.service.ts` |
| `app/api/radar/map/route.ts` | 656 | `server/radar/search/map.service.ts` |
| `app/api/radar/preferences/magic/route.ts` | 183 | `server/radar/personalization/magic.service.ts` |
| `src/tenders/` | 15 arquivos | `server/radar/tenders/` |

### Risco

**MÉDIO** — Radar é o maior módulo.

---

## Módulo 6 — Analysis (God Object Split)

### Status: NOT STARTED

### Arquivos a criar (split de analysis-service.ts 5.037 linhas)

| Novo Arquivo | Exports | Linhas estimadas |
|---|---|---|
| `server/analysis/creation/analysis-creation.service.ts` | create, intake, delete | ~600 |
| `server/analysis/document-ingestion/document-ingestion.service.ts` | upload, process queue | ~800 |
| `server/analysis/requirements/requirements.service.ts` | update requirement, pipeline stage | ~300 |
| `server/analysis/decision/analysis-decision.service.ts` | rerun, generate report, refresh | ~700 |
| `server/analysis/query/analysis-query.service.ts` | dashboard, detail, list | ~800 |
| `server/analysis/cleanup/analysis-cleanup.service.ts` | cleanup, feedback | ~300 |
| `server/analysis/company-check/analysis-company.service.ts` | refresh company check | ~200 |
| `server/analysis/reextract/analysis-reextract.service.ts` | reextract document | ~300 |

### Risco

**ALTO** — é o service mais conectado do sistema.

---

## Módulo 7 — AI Lab Report

### Status: NOT STARTED

| De | Para |
|---|---|
| `lib/ai-lab-report.ts` (585 linhas) | `server/ai/report-transform.service.ts` + `components/analyses/ai-lab-report-helpers.ts` |
| `lib/ai-lab-report-transform.ts` (467 linhas) | `components/analyses/unified-report-transform.ts` |

---

## Módulo 8 — Monitoring V2

### Status: NOT STARTED

| De | Para | Consumers |
|---|---|---|
| `src/modules/monitoring-v2/` (40+ arquivos) | `server/monitoring/` | 18 arquivos |

---

## Módulo 9 — Proposals (PDF split)

### Status: NOT STARTED

| Ação | Detalhes |
|---|---|
| Separar PDF generation | `server/proposals/pdf/proposal-pdf.service.ts` |
| Extrair lógica de rota | `proposals/generate-pdf/route.ts` → thin controller |

---

## Módulo 10 — Billing / Notifications / Admin

### Status: NOT STARTED

- Migrar `lib/analysis-snapshot.ts` → `server/analysis/snapshot/`
- Consolidar API keys
- Limpar billing

---

## Módulo 11 — Cleanup Final

### Status: NOT STARTED

### Arquivos a remover

| Arquivo | Razão |
|---|---|
| `app/page-v3.tsx` | Duplicado |
| `components/analyses/deprecated/` (3 arquivos) | Obsoleto |
| `contexts/ai-lab-context.ts` | Stub deprecated |
| `lib/document-parser.ts` | Sem consumers |
| `server/data/mock-data.ts` | Mock em produção |
| `fix-ai-lab.sh` | Hotfix temporário |
| `fix-ai-lab-v2.sh` | Hotfix temporário |
| `licitacheck_dump.sql` | 0 bytes |
| `.gemini/`, `.trae/`, `.windsurf/`, `.codebuddy/`, `.roo/`, `.qoder/`, `.kiro/` | Skills de agentes AI |

---

## Progresso

| Data | Evento | Módulo |
|---|---|---|
| 2026-07-31 | Board criado | — |
| — | — | — |

---

**Fim do Migration Board.**

## Módulo 11 — Cleanup Final (atualização)

### Arquivos a remover

| Arquivo | Razão |
|---|---|
| `lib/text.ts` (re-export) | Remover re-export temporário |
| `lib/tool-suite-access.ts` (re-export) | Remover re-export temporário |
| `lib/ai-lab/` (pasta vazia) | Já removida |

### Pendências de módulos anteriores

| Módulo | Pendência |
|---|---|
| Módulo 1 | Remover re-exports de lib/text.ts e lib/tool-suite-access.ts |
| Módulo 2 | Remover Engine A (server/domain/scoring/ + server/services/scoring/) após cobertura equivalente |
| Módulo 3 | Nenhuma pendência |
| Módulo 4 | Domain model aprovado, implementação pendente |

## Módulo 4 — Bidding Identity

### Status: COMPLETO

### Arquivos criados

| Arquivo | Linhas | Descrição |
|---|---|---|
| `server/domain/bidding/bidding-identity.types.ts` | ~180 | Canonical model, sources, confidence, input/output |
| `server/domain/bidding/bidding-identity.patterns.ts` | ~90 | Regex patterns for identity extraction |
| `server/domain/bidding/bidding-identity.ts` | ~400 | Value Object with equality, presentation, resolution |
| `server/domain/bidding/resolve-bidding-identity.ts` | ~180 | TEMP-COMPAT shim for legacy consumers |
| `server/domain/bidding/index.ts` | ~15 | Barrel exports |

### Arquivos removidos

| Arquivo | Linhas |
|---|---|
| `src/lib/bidding/resolve-public-bidding-identity.ts` | 571 |

### Consumers migrados

| Consumer | Tipo |
|---|---|
| 11 server services | server-side |
| 4 frontend pages | frontend |
| 2 tests | tests |
| 1 script | scripts |
| 1 lib helper | shared |

### Testes

| Suite | Testes | Status |
|---|---|---|
| `bidding-identity-regression.test.ts` | 23 | PASS |
| `public-bidding-identity.test.ts` | 7 | PASS |

### Pendências para Módulo 11

- Remover `resolve-bidding-identity.ts` (shim) quando todos os consumidores usarem `BiddingIdentityVO` diretamente
