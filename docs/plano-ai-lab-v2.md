# Plano de Implementação: AI Lab no LicitaCheck v2

## Contexto

- **AI Lab** (licitacoes-ai-lab) = cérebro, já está funcionando e NÃO será alterado
- **LicitaCheck** = SaaS que consome o AI Lab via API
- **Objetivo**: Remover toda integração atual e recriar com arquitetura limpa e modular

---

## FASE 1: Remoção Completa

### Arquivos para DELETAR (19)

| # | Arquivo | O que é |
|---|---------|---------|
| 1 | `server/services/ai/ai-lab-client.ts` | HTTP client monolítico (2.582 linhas) |
| 2 | `server/integrations/ai-lab/index.ts` | Gateway barrel re-export |
| 3 | `app/api/ai-lab/chat/route.ts` | Rota de chat |
| 4 | `app/api/ai-lab/search/route.ts` | Rota de busca |
| 5 | `app/api/admin/ai-lab/stats/route.ts` | Admin stats |
| 6 | `app/api/admin/ai-lab/history/route.ts` | Admin history |
| 7 | `app/api/admin/ai-lab/knowledge/route.ts` | Admin knowledge |
| 8 | `app/api/opportunities/[id]/ai-lab/route.ts` | Análise por oportunidade |
| 9 | `app/admin/ai-lab/page.tsx` | Página admin |
| 10 | `app/admin/ai-lab/error.tsx` | Error boundary admin |
| 11 | `app/ai-lab/page.tsx` | Redirect legacy |
| 12 | `components/ai-lab/global-ai-lab-host.tsx` | Chat widget flutuante |
| 13 | `components/admin/admin-ai-lab-panel.tsx` | Painel admin |
| 14 | `contexts/ai-lab-context.tsx` | React context |
| 15 | `hooks/use-ai-lab-page-context.ts` | Hook de contexto |
| 16 | `types/ai-lab-context.ts` | Tipos |
| 17 | `scripts/provision-ai-lab-keys.ts` | Script de provisionamento |
| 18 | `tests/ai-lab-client-professional.test.ts` | Testes |
| 19 | `prisma/manual-migrations/008_ai_lab_api_key.sql` | Migração |

### Arquivos para EDITAR (18)

| # | Arquivo | O que remover |
|---|---------|---------------|
| 1 | `server/config/env.ts` | 5 vars AI_LAB_* do schema + validação |
| 2 | `prisma/schema.prisma` | Campo `aiLabApiKey` do User |
| 3 | `server/auth/auth-service.ts` | Import + bloco de provisionamento no registro |
| 4 | `server/auth/oauth-service.ts` | Import + função `provisionAiLabKeyForOAuthUser` |
| 5 | `server/services/analysis-service.ts` | Todos imports, helpers, e branch de análise AI Lab |
| 6 | `server/services/radar/radar-analysis-pipeline.ts` | Imports, fast path AI Lab, reconciliação |
| 7 | `components/layout/app-shell-client.tsx` | Provider + GlobalAiLabHost |
| 8 | `components/admin/admin-control-shell.tsx` | Nav link `/admin/ai-lab` |
| 9 | `components/radar/radar-opportunity-detail-page.tsx` | AiLabCard, askAiLab, tipos |
| 10 | `components/radar/radar-opportunities-panel.tsx` | useRegisterAiLabContext |
| 11 | `components/analyses/factual-analysis-screen.tsx` | aiLabEnabled, useRegisterAiLabContext |
| 12 | `app/analyses/[id]/page.tsx` | aiLabEnabled prop |
| 13 | `app/opportunities/[id]/page.tsx` | aiLabEnabled prop |
| 14 | `app/api/analyses/[id]/generate-appeal/route.ts` | Toda lógica AI Lab |
| 15 | `lib/analysis-snapshot.ts` | 5 campos aiLab* do Zod schema |
| 16 | `lib/radar-analysis.ts` | "ai_lab" do tipo + funções auxiliares |
| 17 | `app/api/radar/opportunity/route.ts` | aiLabRawResponse references |
| 18 | `package.json` | Script `ai-lab:provision-keys` |

### Banco de Dados

- Criar migração: `ALTER TABLE "User" DROP COLUMN "aiLabApiKey"`

### Variáveis de Ambiente

Remover de `.env.example` e produção:
- `AI_LAB_ENABLED`
- `AI_LAB_BASE_URL`
- `AI_LAB_API_KEY`
- `AI_LAB_ADMIN_KEY`

---

## FASE 2: Recriação do Zero

### Estrutura

```
server/integrations/ai-lab/
├── index.ts                    # Gateway público
├── errors.ts                   # Taxonomia de erros
├── contracts.ts                # Tipos de entrada/saída
├── client.ts                   # HTTP client focado
├── config.ts                   # Configuração centralizada
├── adapters/
│   ├── edital-adapter.ts       # Resposta AI Lab → modelo interno
│   ├── recurso-adapter.ts      # Resposta recurso → modelo interno
│   ├── chat-adapter.ts         # Resposta chat → modelo interno
│   └── search-adapter.ts       # Resposta busca → modelo interno
└── operations/
    ├── edital-analysis.ts      # Orquestração análise
    ├── recurso-analysis.ts     # Orquestração recurso
    ├── chat.ts                 # Orquestração chat
    ├── knowledge.ts            # Busca e upload
    └── pncp.ts                 # Análise por PNCP
```

### Rotas API

| Rota | Método | Função |
|------|--------|--------|
| `/api/ai-lab/chat` | POST | Chat contextual |
| `/api/ai-lab/search` | POST | Busca jurídica |
| `/api/ai-lab/analyze-edital` | POST | Análise de edital |
| `/api/ai-lab/analyze-recurso` | POST | Análise de recurso |
| `/api/ai-lab/analyze-pncp` | POST | Análise por PNCP |
| `/api/ai-lab/health` | GET | Health check |
| `/api/admin/ai-lab/stats` | POST | Estatísticas |
| `/api/admin/ai-lab/history` | POST | Histórico |

### Feature Flags Granulares

```
AI_LAB_ENABLED=true
AI_LAB_CHAT_ENABLED=true
AI_LAB_ANALYSIS_ENABLED=true
AI_LAB_RECURSO_ENABLED=true
AI_LAB_SEARCH_ENABLED=true
AI_LAB_PNCP_ENABLED=true
```

---

## Ordem de Execução

| Fase | O que |
|------|-------|
| 1.1 | Deletar 19 arquivos |
| 1.2 | Editar 18 arquivos |
| 1.3 | Migração DB |
| 1.4 | Limpar env vars |
| 2.1 | errors.ts |
| 2.2 | contracts.ts |
| 2.3 | config.ts |
| 2.4 | client.ts |
| 2.5 | adapters (4) |
| 2.6 | operations (5) |
| 2.7 | index.ts (gateway) |
| 2.8 | Rotas API |
| 2.9 | Frontend |
| 2.10 | Testes |
| 2.11 | Feature flags |
| 2.12 | Observabilidade |
