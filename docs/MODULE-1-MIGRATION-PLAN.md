# MODULE-1-MIGRATION-PLAN.md — Shared Utilities

> **Módulo**: 1 de 11
> **Data**: 2026-07-31
> **Status**: PLAN READY — Aguardando aprovação

---

## 1. Objetivo

Mover utilitários server-only de `lib/` para `server/shared/`. São arquivos puros de transformação que não pertencem à camada de apresentação nem ao frontend. Manter em `lib/` apenas código genuinamente compartilhado entre server e client.

---

## 2. Arquivos a Migrar

| # | De | Para | Linhas | Razão |
|---|---|---|---|---|
| 1 | `lib/text.ts` | `server/shared/text.ts` | 102 | 43 consumers em server/ — pertence ao backend |
| 2 | `lib/prisma-json.ts` | `server/shared/prisma-json.ts` | 53 | 9 consumers em server/ — helper Prisma |
| 3 | `lib/final-decision.ts` | `server/shared/final-decision.ts` | 227 | 2 consumers em server/ — lógica de decisão |
| 4 | `lib/municipality-coordinates.ts` | `server/shared/municipality-coordinates.ts` | 150 | 2 consumers em server/ — dados geográficos |
| 5 | `lib/tool-suite-access.ts` | `server/shared/tool-suite-access.ts` | 199 | 2 consumers em server/ — controle de acesso |
| 6 | `lib/brazil-geo.ts` | `server/shared/brazil-geo.ts` | 42 | 5 consumers em api/ — dados geográficos |
| 7 | `lib/brazil-state-centers.ts` | `server/shared/brazil-state-centers.ts` | 73 | 2 consumers em server/ — dados geográficos |
| 8 | `lib/security/html-sanitizer.ts` | `server/shared/html-sanitizer.ts` | 42 | 1 consumer em server/ — sanitização |
| 9 | `lib/ai-lab/assistant-prompt.ts` | `server/ai/assistant-prompt.ts` | 92 | Prompt de IA — pertence ao backend |
| 10 | `lib/ai-lab/report-cache.ts` | `server/ai/report-cache.ts` | 35 | Cache de respostas AI |
| 11 | `lib/ai-lab/page-context.ts` | `components/ai-lab/page-context.ts` | 168 | Client-side — pertence a components |

**Total**: 11 arquivos, ~1.183 linhas

---

## 3. Arquivos que PERMANECEM em `lib/` (shared puro)

| Arquivo | Linhas | Razão |
|---|---|---|
| `lib/utils.ts` | 6 | shadcn `cn()` — client + server |
| `lib/format.ts` | 115 | Formatação compartilhada |
| `lib/constants.ts` | 76 | Constantes compartilhadas |
| `lib/cnpj.ts` | 85 | Validação CNPJ compartilhada |
| `lib/cnpj-list.ts` | 65 | Lista CNPJ hardcoded |
| `lib/opportunity-pipeline.ts` | 73 | Enum compartilhado |
| `lib/opportunity-pipeline-helpers.ts` | 496 | Helpers compartilhados |
| `lib/opportunity-display.ts` | 196 | Display helpers |
| `lib/opportunity-date-display.ts` | 73 | Date display |
| `lib/opportunity-object.ts` | 533 | Object helpers (verificar) |
| `lib/admin-permissions.ts` | 10 | Enum compartilhado |
| `lib/security/password-policy.ts` | 169 | Client + server |
| `lib/security/url.ts` | 73 | Client + server |
| `lib/public-contact.ts` | 6 | Compartilhado |
| `lib/public-source.ts` | 97 | Compartilhado |
| `lib/seo-licitacoes.ts` | 231 | SEO (pages) |
| `lib/site-metadata.ts` | 4 | SEO (pages) |
| `lib/hooks/use-debounce.ts` | 97 | React hook |
| `lib/analytics/` | ~356 | PostHog client-side |
| `lib/radar-detail-cache.ts` | 218 | Component-side cache |
| `lib/radar-analysis.ts` | 219 | Component-side |
| `lib/analysis-view.ts` | 437 | Component-side (verificar) |
| `lib/analysis.ts` | 16 | Compartilhado |
| `lib/validators.ts` | 1.053 | **MIGRAR no Módulo 3** |
| `lib/ai-lab-report.ts` | 585 | **MIGRAR no Módulo 7** |
| `lib/ai-lab-report-transform.ts` | 467 | **MIGRAR no Módulo 7** |
| `lib/edital-dossier.ts` | 580 | Verificar consumers |
| `lib/document-parser.ts` | 401 | **REMOVER** (sem consumers) |

---

## 4. Imports Afetados

### 4.1 `lib/text.ts` → `server/shared/text.ts`

**43 consumers em server/**:
- `server/services/radar/` (12 arquivos)
- `server/services/analysis/` (6 arquivos)
- `server/services/compliance/` (3 arquivos)
- `server/services/certidoes/` (2 arquivos)
- `server/services/structured-extraction/` (2 arquivos)
- `server/services/parser/` (2 arquivos)
- `server/services/chat/` (2 arquivos)
- `server/services/embeddings/` (2 arquivos)
- `server/services/opportunity/` (2 arquivos)
- `server/services/pricing/` (2 arquivos)
- `server/services/classification/` (1 arquivo)
- `server/services/extraction/` (2 arquivos)
- `server/services/matching/` (1 arquivo)
- `server/services/document-intelligence/` (2 arquivos)
- `server/services/business-intelligence/` (1 arquivo)
- `server/services/fraud/` (1 arquivo)

**2 consumers em components/**:
- `components/radar/radar-utils.ts`
- `components/radar/radar-opportunities-panel.tsx`

→ Os 2 consumers frontend precisam usar re-export temporário em `lib/` ou mover a lógica para o backend.

### 4.2 `lib/prisma-json.ts` → `server/shared/prisma-json.ts`

**9 consumers em server/**: todos dentro de `server/services/radar/` e `server/services/analysis/`

### 4.3 `lib/final-decision.ts` → `server/shared/final-decision.ts`

**3 consumers**: `server/services/analysis/`, `server/services/business-intelligence/`, `app/api/analyses/`

### 4.4 `lib/municipality-coordinates.ts` → `server/shared/municipality-coordinates.ts`

**3 consumers**: `server/services/radar/`, `app/api/radar/map/`

### 4.5 `lib/tool-suite-access.ts` → `server/shared/tool-suite-access.ts`

**7 consumers server/**: `server/services/`, `server/admin/`

**12 consumers frontend**: `app/ferramentas/`, `app/opportunities/`, `components/` — PRECISAM de re-export

### 4.6 `lib/brazil-geo.ts` → `server/shared/brazil-geo.ts`

**5 consumers api/**: `app/api/radar/`

### 4.7 `lib/brazil-state-centers.ts` → `server/shared/brazil-state-centers.ts`

**2 consumers server/**, **1 consumer api/**, **1 consumer components/**

### 4.8 `lib/security/html-sanitizer.ts` → `server/shared/html-sanitizer.ts`

**1 consumer server/**: `server/services/`

### 4.9 `lib/ai-lab/assistant-prompt.ts` → `server/ai/assistant-prompt.ts`

**1 consumer server/**: `server/services/ai/`

### 4.10 `lib/ai-lab/report-cache.ts` → `server/ai/report-cache.ts`

**1 consumer server/**: `server/services/ai/`

### 4.11 `lib/ai-lab/page-context.ts` → `components/ai-lab/page-context.ts`

**Client-side**: usado por componentes React

---

## 5. Rotas Afetadas

Nenhuma rota deixa de funcionar — apenas paths de import mudam. O TypeScript irá reportar erros de import que são corrigidos mecanicamente.

---

## 6. Banco Afetado

Nenhum.

---

## 7. Risco

**BAIXO**

- Refatoração mecânica de paths de import
- Nenhuma mudança de comportamento
- Nenhuma mudança de interface
- Nenhuma mudança de dados

### Riscos identificados

1. **Consumers frontend de módulos server-only** (text.ts, tool-suite-access.ts, brazil-state-centers.ts): manter re-export em `lib/` temporário ou mover a lógica de apresentação para o frontend.
2. **Import paths errados**: TypeScript irá reportar imediatamente.
3. **Esquecer algum consumer**: `npm run build` falha se houver import quebrado.

### Mitigação

- Para `text.ts` e `tool-suite-access.ts` que têm consumers em components/: criar re-export em `lib/` que delega para `server/shared/`. Remover re-export no Módulo 11 (cleanup).
- Para módulos sem consumers frontend: migração direta sem re-export.

---

## 8. Rollback

`git revert` do PR. Todos os paths de import voltam ao original. Nenhuma perda de dados.

---

## 9. Testes Necessários

| Tipo | Comando | Critério |
|---|---|---|
| Typecheck | `npm run typecheck` | Zero erros |
| Lint | `npm run lint` | Zero warnings |
| Testes unitários | `npm test` | Todos passam |
| Build | `npm run build` | Build completo |
| Import check | `grep -r "@/lib/text" server/` | Zero resultados |
| Import check | `grep -r "@/lib/prisma-json" server/` | Zero resultados |

---

## 10. Sequência de Execução

1. Criar branch `codex/module-1-shared-utils`
2. Criar diretório `server/shared/`
3. Mover cada arquivo (copiar conteúdo → verificar imports → deletar original)
4. Para arquivos com consumers frontend: criar re-export em `lib/`
5. Atualizar todos os consumers em server/ e api/
6. Rodar `npm run typecheck`
7. Rodar `npm run lint`
8. Rodar `npm test`
9. Rodar `npm run build`
10. Verificar imports órfãos
11. PR para review

---

## 11. Critérios de Aceite

- [ ] 11 arquivos migrados para `server/shared/` ou `server/ai/` ou `components/`
- [ ] Arquivos antigos removidos de `lib/`
- [ ] Re-exports criados para consumers frontend
- [ ] Zero imports quebrados
- [ ] `npm run validate` passa
- [ ] Zero consumers de `@/lib/text` em server/ (após migração)
- [ ] Zero consumers de `@/lib/prisma-json` em server/
- [ ] Zero consumers de `@/lib/final-decision` em server/
- [ ] Zero consumers de `@/lib/municipality-coordinates` em server/
- [ ] Zero consumers de `@/lib/tool-suite-access` em server/
- [ ] Zero consumers de `@/lib/brazil-geo` em server/
- [ ] Zero consumers de `@/lib/brazil-state-centers` em server/
- [ ] Zero consumers de `@/lib/security/html-sanitizer` em server/
- [ ] Zero consumers de `@/lib/ai-lab/assistant-prompt` em server/
- [ ] Zero consumers de `@/lib/ai-lab/report-cache` em server/
- [ ] `lib/document-parser.ts` removido (dead code)
- [ ] Migration Board atualizado para MIGRATED

---

**Fim do Migration Plan — Módulo 1.**
