# DEPENDENCY-MAP.md — LicitaCheck Core V2

> **Data**: 2026-07-31
> **Escopo**: Todos os módulos do projeto, incluindo `lib/`, `src/`, `server/`, `components/`, `app/`

---

## 1. Mapa de Imports — `lib/` (código legado compartilhado)

| módulo | server/ | api/ | components/ | pages/ | Destino |
|---|---|---|---|---|---|
| `text.ts` | 43 | 0 | 2 | 0 | **server/shared/** |
| `prisma-json.ts` | 9 | 0 | 0 | 0 | **server/shared/** |
| `analysis-snapshot.ts` | 8 | 1 | 0 | 1 | **server/analysis/snapshot/** |
| `final-decision.ts` | 2 | 1 | 0 | 0 | **server/shared/** |
| `municipality-coordinates.ts` | 2 | 1 | 0 | 0 | **server/shared/** |
| `tool-suite-access.ts` | 2 | 5 | 1 | 10 | **server/shared/** |
| `security/html-sanitizer.ts` | 1 | 0 | 0 | 0 | **server/shared/** |
| `cnpj.ts` | 9 | 2 | 6 | 1 | **lib/** (shared puro) |
| `cnpj-list.ts` | 0 | 1 | 1 | 0 | **server/shared/** (hardcoded → configurável) |
| `validators.ts` | 1 | 57 | 7 | 0 | **server/<módulo>/<fluxo>.schema.ts** |
| `format.ts` | 4 | 1 | 34 | 10 | **lib/** (shared puro) |
| `constants.ts` | 5 | 3 | 4 | 4 | **lib/** (shared puro) |
| `utils.ts` | 0 | 0 | 82 | 2 | **lib/** (shared puro — shadcn cn) |
| `brazil-geo.ts` | 0 | 5 | 3 | 1 | **server/shared/** |
| `brazil-state-centers.ts` | 1 | 1 | 1 | 0 | **server/shared/** |
| `opportunity-object.ts` | 3 | 0 | 3 | 0 | **server/analysis/** |
| `opportunity-pipeline.ts` | 1 | 0 | 4 | 0 | **lib/** (enum compartilhado) |
| `opportunity-pipeline-helpers.ts` | 0 | 0 | 1 | 0 | **lib/** (compartilhado) |
| `opportunity-display.ts` | 0 | 0 | 1 | 4 | **lib/** (compartilhado) |
| `opportunity-date-display.ts` | 0 | 0 | 1 | 2 | **lib/** (compartilhado) |
| `admin-permissions.ts` | 3 | 0 | 3 | 0 | **lib/** (enum compartilhado) |
| `security/password-policy.ts` | 2 | 0 | 3 | 0 | **lib/** (shared puro) |
| `security/url.ts` | 7 | 1 | 4 | 0 | **lib/** (shared puro) |
| `public-contact.ts` | 1 | 1 | 4 | 6 | **lib/** (shared puro) |
| `public-source.ts` | 0 | 0 | 2 | 0 | **lib/** (shared puro) |
| `seo-licitacoes.ts` | 0 | 0 | 0 | 4 | **lib/** (shared puro — SEO) |
| `site-metadata.ts` | 1 | 0 | 1 | 11 | **lib/** (shared puro — SEO) |
| `radar-detail-cache.ts` | 0 | 0 | 4 | 0 | **components/radar/** |
| `radar-analysis.ts` | 1 | 0 | 2 | 0 | **server/radar/** |
| `ai-lab-report.ts` | 0 | 0 | 1 | 0 | **components/analyses/** |
| `ai-lab-report-transform.ts` | 0 | 0 | 1 | 0 | **components/analyses/** |
| `analysis-view.ts` | 0 | 0 | 0 | 2 | **types/view-models.ts** |
| `document-parser.ts` | 0 | 0 | 0 | 0 | **MORTO** — nenhum consumer |
| `edital-dossier.ts` | 0 | 0 | 0 | 0 | Verificar consumers |
| `hooks/use-debounce.ts` | 0 | 0 | 0 | 0 | **lib/** (shared puro) |
| `analytics/` | 0 | 0 | 0 | 0 | **lib/** (PostHog client) |
| `ai-lab/page-context.ts` | 0 | 0 | 0 | 0 | **components/ai-lab/** |
| `ai-lab/assistant-prompt.ts` | 0 | 0 | 0 | 0 | **server/ai/** |
| `ai-lab/report-cache.ts` | 0 | 0 | 0 | 0 | **server/ai/** |

---

## 2. Mapa de Imports — `src/` (módulo em extinção)

| módulo | Consumers | Destino |
|---|---|---|
| `src/modules/monitoring-v2/` | 18 arquivos (rotas + pages) | **server/monitoring/** |
| `src/lib/opportunities/scoring/` | 8 componentes frontend | **server/radar/scoring/** |
| `src/lib/bidding/resolve-public-bidding-identity` | 16 arquivos | **server/shared/** |
| `src/lib/certidoes/` | 3 arquivos | **server/companies/** |
| `src/config/portal-catalog.ts` | 0 arquivos | **MORTO** |
| `src/tenders/` | 1 arquivo (scripts) | **server/radar/tenders/** |

---

## 3. Mapa de Imports — `server/services/analysis-service.ts` (God Object)

**5.037 linhas | 26 exports | 14 consumers (app/api/) | 4 consumers (server/)**

| Consumer | Tipo |
|---|---|
| `app/api/analyses/route.ts` | POST create |
| `app/api/analyses/[id]/upload/route.ts` | upload |
| `app/api/analyses/[id]/reextract/route.ts` | reextract |
| `app/api/analyses/[id]/rerun/route.ts` | rerun |
| `app/api/analyses/[id]/documents/[documentId]/route.ts` | doc update |
| `app/api/analyses/[id]/requirements/[requirementId]/route.ts` | req update |
| `app/api/analyses/[id]/chat/context/route.ts` | context |
| `app/api/opportunities/intake/route.ts` | intake |
| `app/api/opportunities/route.ts` | list |
| `app/api/opportunities/[id]/route.ts` | update |
| `app/api/opportunities/[id]/pipeline-stage/route.ts` | stage |
| `app/api/opportunities/[id]/feedback/route.ts` | feedback |
| `app/api/opportunities/cleanup/route.ts` | cleanup |
| `app/api/analysis/start/route.ts` | start |
| `server/admin/admin-control-mutation-service.ts` | admin |
| `server/restate/workflows/cleanup.ts` | cleanup |
| `server/services/analysis/analysis-document-service.ts` | doc |
| `server/services/executive-dashboard-service.ts` | dashboard |
| `server/services/ai/analysis-assistant-service.ts` | assistant |
| `server/services/radar/radar-analysis-pipeline.ts` | pipeline |
| `scripts/cleanup-rejected-opportunities.ts` | script |
| `scripts/process-document-upload-queue.ts` | script |
| Componentes React | via API routes |

---

## 4. Mapa de Duplicações

| Duplicação | Implementação A | Implementação B | Consumers A | Consumers B |
|---|---|---|---|---|
| **Scoring engine** | `server/domain/scoring/scoring-engine.ts` + `server/services/scoring/` | `src/lib/opportunities/scoring/` (5 arquivos) | 1 (api/scoring) | 8 (componentes radar) |
| **Validators** | `lib/validators.ts` (1.053 linhas) | Validação inline em services | 65 rotas | Services internos |
| **Analysis snapshot** | `lib/analysis-snapshot.ts` (261 linhas) | `server/services/analysis-snapshot-service.ts` (974 linhas) | 9 server | 1 api + 1 page |
| **AI Lab Report** | `lib/ai-lab-report.ts` (585 linhas) | `lib/ai-lab-report-transform.ts` (467 linhas) | 1 component | 1 component |
| **API Keys** | `server/services/api-keys.ts` (4.3K) | `server/services/api-keys/` (56 linhas) | Verificar | Novo módulo |
| **WhatsApp** | `server/notifications/email/` | `server/services/notifications/whatsapp-notification-service.ts` | 0 | Verificar |

---

## 5. Mapa de Código Morto

| Arquivo | Evidence | Ação |
|---|---|---|
| `lib/document-parser.ts` | Nenhum consumer em server/ ou api/ | **REMOVER** |
| `src/config/portal-catalog.ts` | 0 consumers | **REMOVER** |
| `app/page-v3.tsx` | Duplica `app/page.tsx` | **REMOVER** |
| `components/analyses/deprecated/` | 3 arquivos obsoletos | **REMOVER** |
| `contexts/ai-lab-context.ts` | Stub deprecated | **REMOVER** |
| `server/data/mock-data.ts` | 765 linhas — mock em produção | Mover para test fixtures |
| `fix-ai-lab.sh` | Hotfix temporário | **REMOVER** |
| `fix-ai-lab-v2.sh` | Hotfix temporário | **REMOVER** |
| `licitacheck_dump.sql` | 0 bytes | **REMOVER** |
| `.gemini/` | Skills de agentes AI | **REMOVER** |
| `.trae/` | Skills de agentes AI | **REMOVER** |
| `.windsurf/` | Skills de agentes AI | **REMOVER** |
| `.codebuddy/` | Skills de agentes AI | **REMOVER** |
| `.roo/` | Skills de agentes AI | **REMOVER** |
| `.qoder/` | Skills de agentes AI | **REMOVER** |
| `.kiro/` | Skills de agentes AI | **REMOVER** |

---

## 6. Mapa de Dead Code (sem consumers)

| Módulo | Arquivo | Evidence |
|---|---|---|
| `lib/document-parser.ts` | 401 linhas | grep zero consumers em server/, api/, components/ |
| `server/services/copiloto/` | 1 arquivo, 67 linhas | Verificar se copiloto está ativo |
| `server/services/marketplace/` | 2 arquivos, 54 linhas | Verificar se marketplace está ativo |
| `server/services/workspace/` | 3 arquivos, 77 linhas | Verificar se workspace está ativo |
| `server/services/rag/` | 1 arquivo, 326 linhas | Verificar se RAG está ativo |

---

**Fim do Dependency Map.**
