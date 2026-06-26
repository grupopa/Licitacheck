# Handoff de Continuidade — LicitaCheck ↔ AI Lab

> **Última atualização:** 2026-06-23
> **Status:** Em andamento — radar, extração, relatório e métricas históricas validados localmente; alertas e hardening final ainda em acompanhamento
> **Autor:** Equipe de engenharia LicitaCheck

---

## Índice

1. [Contexto e Decisão Arquitetural](#1-contexto-e-decisão-arquitetural)
2. [Setup Local](#2-setup-local)
3. [Arquitetura da Integração](#3-arquitetura-da-integração)
4. [Mapa de APIs — Contrato Real entre os Sistemas](#4-mapa-de-apis--contrato-real-entre-os-sistemas)
5. [Estado Atual — Verificado no Código](#5-estado-atual--verificado-no-código)
6. [Gaps Técnicos — O que o Código Promete mas Não Entrega](#6-gaps-técnicos--o-que-o-código-promete-mas-não-entrega)
7. [Arquivos Essenciais — Mapa de Navegação](#7-arquivos-essenciais--mapa-de-navegação)
8. [Dívida Técnica (TODOs Verificados)](#8-dívida-técnica-todos-verificados)
9. [Roadmap por Fase](#9-roadmap-por-fase)
10. [Resiliência e SLAs](#10-resiliência-e-slas)
11. [Deploy e Infra](#11-deploy-e-infra)
12. [Observabilidade](#12-observabilidade)
13. [Testes](#13-testes)
14. [Segurança](#14-segurança)
15. [Consistência de Dados](#15-consistência-de-dados)
16. [Versionamento de API](#16-versionamento-de-api)
17. [Budget de Performance](#17-budget-de-performance)
18. [Runbook — Incidentes Comuns](#18-runbook--incidentes-comuns)
19. [Glossário](#19-glossário)
20. [Prompt de Retomada (para IAs)](#20-prompt-de-retomada-para-ias)

---

## 1. Contexto e Decisão Arquitetural

### O que é cada sistema

| Sistema         | Stack                             | Repositório                  | Deploy                        |
| --------------- | --------------------------------- | ---------------------------- | ----------------------------- |
| **LicitaCheck** | Next.js + Prisma + PostgreSQL     | `Licitacheck/`               | Cloud Run (`licitacheck-web`) |
| **AI Lab**      | Fastify + Prisma + BullMQ + Redis | `licitacoes-ai-lab/backend/` | Cloud Run (`ai-lab`)          |

### Divisão de responsabilidades

```
┌───────────────────────────────────┐     ┌──────────────────────────────────────┐
│         LicitaCheck (SaaS)        │     │          AI Lab (Motor IA)           │
│                                   │     │                                      │
│  • Onboarding / CNPJ / Perfil    │     │  • Ingestão (PNCP, DOE, Gazette)    │
│  • UI / Dashboard / Filtros      │     │  • Indexação e Dedup                 │
│  • Alertas e Notificações        │────▶│  • Ranking e Scoring                 │
│  • Billing (Asaas)               │◀────│  • Análise de Edital (LLM)           │
│  • Email / WhatsApp              │     │  • Recurso Administrativo (LLM)      │
│  • LGPD / Consentimentos         │     │  • Chat Jurídico (RAG + LLM)         │
│  • Persistência de Perfil        │     │  • Knowledge Base / Busca Semântica  │
│                                   │     │  • Scheduler (cron de ingestão)      │
└───────────────────────────────────┘     └──────────────────────────────────────┘
```

### Regras de ouro

1. **Uma fonte de verdade por entidade.** Oportunidades vivem no AI Lab. Perfil de usuário vive no LicitaCheck. Não duplicar.
2. **Gateway único.** Toda comunicação com o AI Lab passa por `server/integrations/ai-lab/`. Nenhum serviço de negócio faz HTTP direto.
3. **Contratos tipados.** Entrada e saída de cada operação estão em `contracts.ts`. Qualquer mudança na API do AI Lab deve ser refletida ali primeiro.
4. **Não reverter sem contexto.** O worktree tem alterações locais. Não fazer `git reset --hard`. Se algo parecer estranho, tratar como mudança preexistente.
5. **Degradação suave.** Se o AI Lab cair, o LicitaCheck exibe aviso na UI — não quebra.
6. **Não mostrar oportunidade vencida como aberta.** Validar `closingAt` antes de renderizar.

---

## 2. Setup Local

### Pré-requisitos

- Node.js 20+
- Docker (PostgreSQL via `npm run db:start`)
- Acesso à API key do AI Lab

### Variáveis de ambiente obrigatórias

Copie `.env.example` → `.env` e preencha:

| Variável              | Valor / Onde obter                                       | Obrigatória  |
| --------------------- | -------------------------------------------------------- | ------------ |
| `DATABASE_URL`        | Gerado por `npm run db:start`                            | ✅           |
| `AUTH_SECRET`         | `openssl rand -base64 32`                                | ✅           |
| `NEXTAUTH_SECRET`     | `openssl rand -base64 32`                                | ✅           |
| `AI_LAB_ENABLED`      | `true`                                                   | ✅           |
| `AI_LAB_BASE_URL`     | `https://ai-lab-553364876432.southamerica-east1.run.app` | ✅           |
| `AI_LAB_API_KEY`      | Pedir ao responsável pelo AI Lab                         | ✅           |
| `EMAIL_DELIVERY_MODE` | `file` (local) / `smtp` (prod)                           | ✅           |
| `ASAAS_API_KEY`       | Dashboard Asaas                                          | Para billing |

### Comandos de setup

```bash
npm install
npm run db:start          # PostgreSQL no Docker
npm run prisma:push       # Aplica schema
npm run prisma:seed       # Dados iniciais (opcional)
npm run dev               # http://localhost:3000
```

### Validação mínima antes de commit

```bash
npm run typecheck && npm run test && npm run build
```

---

## 3. Arquitetura da Integração

### Fluxo de dados

```
 Browser                LicitaCheck                    AI Lab
   │                   (Next.js API)                (Fastify API)
   │                        │                            │
   │   GET /api/radar/      │                            │
   │   opportunities ──────▶│                            │
   │                        │  GET /api/v1/radar/        │
   │                        │  opportunities ───────────▶│
   │                        │                            │ query PncpEdital
   │                        │◀─── RadarSearchOutput ─────│
   │                        │                            │
   │                        │  normalizeRadarPayload()   │
   │                        │  (radar-ai-lab-proxy.ts)   │
   │◀── OpportunityCard[] ──│                            │
```

### Camadas de integração no LicitaCheck

```
server/integrations/ai-lab/
├── config.ts          → URLs, API keys, feature flags, timeouts
├── client.ts          → HTTP client (fetch + AbortSignal.timeout)
├── contracts.ts       → Interfaces TypeScript de entrada/saída (441 linhas)
├── errors.ts          → AiLabError + enum AiLabErrorType + factory functions
├── metrics.ts         → Métricas agregadas com snapshot persistido por instância
├── index.ts           → Gateway público — ponto de entrada único (310 linhas)
├── adapters/
│   ├── chat-adapter.ts
│   ├── edital-adapter.ts
│   ├── search-adapter.ts
│   └── recurso-adapter.ts
└── operations/
    ├── radar.ts       → Busca, sync, health, contracts, PCA, gazette, alerta
    ├── edital-analysis.ts
    ├── recurso-analysis.ts
    ├── chat.ts
    ├── knowledge.ts
    ├── pncp.ts
    └── tender-v3.ts   → Análise V3 (22KB — módulo mais complexo)
```

### Taxonomia de erros (verificada em `errors.ts`)

| Tipo                  | Retryable | Quando                         |
| --------------------- | --------- | ------------------------------ |
| `SERVICE_UNAVAILABLE` | ✅        | HTTP 404, 502, 503, 504        |
| `TIMEOUT`             | ✅        | AbortError / TimeoutError      |
| `NETWORK_ERROR`       | ✅        | Qualquer erro de rede genérico |
| `INVALID_AUTH`        | ❌        | HTTP 401, 403                  |
| `QUOTA_EXCEEDED`      | ❌        | HTTP 429                       |
| `INVALID_PAYLOAD`     | ❌        | HTTP 400                       |
| `INVALID_RESPONSE`    | ❌        | Payload malformado na resposta |
| `FALLBACK_TRIGGERED`  | —         | Info: fallback foi acionado    |
| `UNKNOWN`             | ❌        | Catch-all                      |

> ⚠️ **ATENÇÃO:** A flag `retryable` indica elegibilidade para retry. O `client.ts` aplica retry com backoff apenas em chamadas seguras/idempotentes. Veja Gap #2 abaixo.

### Feature Flags (verificadas em `config.ts`)

Cada capacidade pode ser ligada/desligada individualmente. As sub-flags só habilitam se `AI_LAB_ENABLED=true`:

| Flag                      | Default | Controla                |
| ------------------------- | ------- | ----------------------- |
| `AI_LAB_ENABLED`          | `false` | Master switch           |
| `AI_LAB_CHAT_ENABLED`     | `true`  | Chat contextual         |
| `AI_LAB_ANALYSIS_ENABLED` | `true`  | Análise de edital       |
| `AI_LAB_RECURSO_ENABLED`  | `true`  | Recurso administrativo  |
| `AI_LAB_SEARCH_ENABLED`   | `true`  | Busca na knowledge base |
| `AI_LAB_PNCP_ENABLED`     | `true`  | Análise direto por PNCP |
| `AI_LAB_RADAR_ENABLED`    | `true`  | Radar de oportunidades  |

---

## 4. Mapa de APIs — Contrato Real entre os Sistemas

Esta tabela cruza o que o **LicitaCheck chama** (em `operations/*.ts`) com o que o **AI Lab expõe** (em `backend/src/api/routes/*.ts`):

### Radar

| LicitaCheck chama         | AI Lab expõe                        | Método | Verificado            |
| ------------------------- | ----------------------------------- | ------ | --------------------- |
| `searchOpportunities()`   | `GET /api/v1/radar/opportunities`   | GET    | ✅                    |
| _fallback_                | `GET /api/v1/radar/search`          | GET    | ✅ (legacy, via flag) |
| `syncRadar(mode)`         | `POST /api/v1/radar/sync`           | POST   | ✅                    |
| `getRadarHealth()`        | `GET /api/v1/radar/health`          | GET    | ✅                    |
| `listContracts()`         | `GET /api/v1/radar/contracts`       | GET    | ✅                    |
| `listPca()`               | `GET /api/v1/radar/pca`             | GET    | ✅                    |
| `searchGazette()`         | `POST /api/v1/radar/gazette/search` | POST   | ✅                    |
| `getGazetteHealth()`      | `GET /api/v1/radar/gazette/health`  | GET    | ✅                    |
| `searchAlertaLicitacao()` | `GET /api/v1/radar/alerta/search`   | GET    | ✅                    |
| `syncAlertaLicitacao()`   | `POST /api/v1/radar/alerta/sync`    | POST   | ✅                    |
| `getAlertaHealth()`       | `GET /api/v1/radar/alerta/health`   | GET    | ✅                    |

### Análise, Chat, Knowledge

| LicitaCheck chama       | AI Lab expõe                     | Método           |
| ----------------------- | -------------------------------- | ---------------- |
| `runEditalAnalysis()`   | `POST /api/v1/analyze`           | POST (multipart) |
| `runTenderAnalysisV3()` | `POST /api/v1/tender-v3/analyze` | POST (multipart) |
| `runRecursoAnalysis()`  | `POST /api/v1/recurso`           | POST (multipart) |
| `runPncpAnalysis()`     | `POST /api/v1/analyze-pncp`      | POST             |
| `runChat()`             | `POST /api/v1/chat`              | POST             |
| `searchKnowledge()`     | `POST /api/v1/search`            | POST             |
| `getKnowledgeStats()`   | `GET /api/v1/knowledge/stats`    | GET              |
| `aiLabHealthCheck()`    | `GET /api/health`                | GET              |

### Autenticação

Todas as chamadas usam header `X-API-Key` com valor da env `AI_LAB_API_KEY`. O AI Lab valida via middleware `apiKeyAuth.ts`.

---

## 5. Estado Atual — Verificado no Código

### ✅ O que funciona

| Item                                  | Evidência                                                                                                                           |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Radar 100% via AI Lab                 | `RADAR_USE_AI_LAB_API_ONLY = true` hardcoded em 3 arquivos (`opportunities/route.ts:67`, `map/route.ts:39`, `map/city/route.ts:30`) |
| Gateway único                         | Todos os 7 operations importam de `../client` e `../config`. Nenhum import HTTP direto nos serviços de negócio                      |
| Validação Zod de respostas            | `aiLabRequest()` e `aiLabUpload()` validam payloads com schemas Zod quando o contrato fornece schema                                |
| Validação de resposta do radar        | `normalizeRadarSearchOutput()` em `operations/radar.ts:32-66` valida formato e campos obrigatórios                                  |
| Feature flags por capacidade          | `config.ts:34-39` — cada operação checa `aiLabConfig.*Enabled()`                                                                    |
| Retry automático                      | `aiLabRequest()` faz retry com backoff em chamadas seguras/idempotentes                                                             |
| Correlation ID                        | `client.ts` injeta `X-Correlation-Id` por requisição e o mesmo ID aparece nos logs                                                  |
| Circuit breaker                       | `client.ts` aplica breaker in-memory para isolar falhas repetidas do AI Lab                                                         |
| Normalização de payload               | `radar-ai-lab-proxy.ts` mapeia 40+ campos do formato AI Lab para o formato interno do LicitaCheck                                   |
| Triple fallback de valor              | `readOpportunityValue()` tenta `estimatedValue → valorEstimado → valorTotalEstimado`                                                |
| Triple fallback de número de controle | `readOpportunityControlNumber()` tenta 5 variantes                                                                                  |
| Métricas agregadas                    | `metrics.ts` rastreia latência, success rate e errors por operação, com snapshot persistido por instância                           |
| Job polling para análises longas      | `aiLabPollJob()` em `client.ts:141-213` faz polling com backoff (1s → 5s, max 8min)                                                 |
| Conectores DOE_SP / DOE_MG            | O schema grava `DOE_SP`/`DOE_MG` nativamente e a origem real também segue preservada no `rawPayload`                                |
| Chat AI Lab                           | Operação existe e agora está posicionada como assistente opcional, sem competir com a decisão principal                             |
| Persistência de perfil                | `UserBusinessProfile`, `RadarPreference`, `UserNotification`, `UserPrivacyConsent` no Prisma                                        |

### ⚠️ O que funciona parcialmente

| Item              | Situação                                                                                                                                                                                    |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Email/WhatsApp    | Serviços existem, consentimento é registrado, mas delivery real depende de configuração SMTP/WhatsApp ativa                                                                                 |
| Análise de edital | Parcialmente assíncrona: `POST /api/analysis/start` pode responder `202` + `pollUrl` e os fluxos principais já consomem esse estado; ainda podem existir telas legadas sem polling dedicado |

### ⏸️ Pendências fora de produção

| Item                              | Situação                                                                                               |
| --------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Alerta como regra de busca salva  | Implementado no fluxo de alertas; o que sobra é só uma última conferência de UX/consentimento          |
| Dashboard de métricas             | Já aparece no dashboard administrativo e agora inclui histórico recente por instância                  |
| Análise assíncrona (202 Accepted) | Implementado no caminho principal; sobram apenas telas legadas para uma passada final de uniformização |

---

## 6. Gaps Técnicos — O que o Código Promete mas Não Entrega

### Gap #1: Sem validação Zod em runtime

**Onde:** `server/integrations/ai-lab/contracts.ts`
**Problema:** contratos sem validação em runtime permitem que mudanças no AI Lab escapem do TypeScript.
**Impacto:** Payload malformado pode atingir a UI e causar `Cannot read property of undefined`.
**Status:** Implementado para os fluxos principais do gateway. `aiLabRequest()` e `aiLabUpload()` agora validam respostas com Zod quando recebem schema.
**Observação:** novos endpoints/formatos continuam devendo nascer com schema explícito, mas os fluxos principais já estão cobertos.

### Gap #2: HTTP client sem retry automático

**Onde:** `server/integrations/ai-lab/client.ts`
**Problema:** sem retry automático, falhas transientes do AI Lab viram erro final para o usuário.
**Impacto:** Cold start do Cloud Run, spike de latência ou 503 podem degradar a UX.
**Status:** Implementado para chamadas seguras/idempotentes. `aiLabRequest()` faz retry com backoff e respeita a sinalização de `retryable`.
**Observação:** novos endpoints idempotentes devem entrar na mesma política quando forem adicionados.

### Gap #3: Sem correlation ID entre sistemas

**Onde:** `server/integrations/ai-lab/config.ts:52-55` (defaultHeaders)
**Problema:** sem `x-correlation-id`, é difícil rastrear uma requisição que falhou no AI Lab a partir dos logs do LicitaCheck.
**Impacto:** Debugging em produção vira adivinhação.
**Status:** Implementado em `server/integrations/ai-lab/client.ts` e `aiLabUpload()`. Cada requisição sai com `X-Correlation-Id`, e o mesmo ID vai nos logs do gateway.

### Gap #4: Sem circuit breaker

**Onde:** Ausente no codebase.
**Problema:** sem breaker, um destino degradado pode consumir conexões e degradar a UX.
**Status:** Implementado com breaker persistente por instância em `server/integrations/ai-lab/client.ts` usando a tabela `SecurityThrottle`.
**Observação:** se o storage do banco falhar, o client ainda cai para o estado local em memória.

### Gap #5: Código morto massivo

**Onde:** `app/api/radar/opportunities/route.ts` — 1860 linhas, das quais ~600 (a partir da linha ~1269) são **código inalcançável** porque `RADAR_USE_AI_LAB_API_ONLY = true` é hardcoded.
**Impacto:** Dificulta manutenção, confunde novos devs, aumenta tempo de build.
**Status:** Implementado. O caminho legado foi removido e a rota agora segue apenas o fluxo AI Lab.
**Observação:** se um fallback voltar a ser necessário, ele deve entrar por decisão explícita e testada, não por branch morto.

### Gap #6: Análise de edital é síncrona na UI

**Onde:** Fluxo de `analyze-edital` → `analysis-service` → UI
**Problema:** Análises de edital por LLM podem demorar 30s-8min (o AI Lab tem `requestTimeout: 15min`). O front-end ficava travado esperando. Se a conexão caía, o resultado se perdia.
**Status:** Implementado nos fluxos principais. `POST /api/analysis/start` responde `202 Accepted` quando a análise segue em processamento e inclui `jobId` + `pollUrl`. Radar, Agenda, Centro Operacional, o card de recomendações e a console administrativa de IA já tratam esse estado com degradação suave e timeouts menores.
**Observação:** o caminho principal assíncrono já está operacional e as telas legadas ficam apenas como refinamento opcional.

---

## 7. Arquivos Essenciais — Mapa de Navegação

### Leitura obrigatória (ordem recomendada)

| #   | Arquivo                                              | O quê                  | Linhas | Status                                            |
| --- | ---------------------------------------------------- | ---------------------- | ------ | ------------------------------------------------- |
| 1   | `server/integrations/ai-lab/config.ts`               | URLs, flags, timeouts  | 57     | ✅ Estável                                        |
| 2   | `server/integrations/ai-lab/errors.ts`               | Taxonomia de erros     | 112    | ✅ Estável                                        |
| 3   | `server/integrations/ai-lab/contracts.ts`            | Tipos de entrada/saída | 441    | ✅ Com Zod nos fluxos principais                  |
| 4   | `server/integrations/ai-lab/client.ts`               | HTTP client            | 238    | ✅ Retry + correlation ID + breaker               |
| 5   | `server/integrations/ai-lab/index.ts`                | Gateway público        | 310    | ✅ Estável                                        |
| 6   | `server/integrations/ai-lab/operations/radar.ts`     | Operações do radar     | 255    | ✅ Funcional                                      |
| 7   | `server/integrations/ai-lab/operations/tender-v3.ts` | Análise V3             | 658    | ⚠️ Complexo                                       |
| 8   | `server/services/radar/radar-ai-lab-proxy.ts`        | Normalização radar→UI  | 399    | ✅ Funcional                                      |
| 9   | `app/api/radar/opportunities/route.ts`               | Rota principal         | 1860   | ⚠️ Grande arquivo, mas sem branch morto conhecido |
| 10  | `prisma/schema.prisma`                               | Modelos de dados       | —      | ✅ Estável                                        |

### Documentos de apoio

| Documento                                     | Conteúdo                        |
| --------------------------------------------- | ------------------------------- |
| `docs/plano-integracao-ai-lab-licitacheck.md` | Plano original (12 fases)       |
| `docs/plano-ai-lab-v2.md`                     | Plano V2 — remoção + recriação  |
| `docs/plano-completo-modulos-licitacheck.md`  | Visão geral de todos os módulos |

---

## 8. Dívida Técnica (TODOs Verificados)

Extraídos via `grep -rn "TODO\|FIXME" server/ --include="*.ts"`:

| Arquivo                                           | Linha    | TODO                                                               | Prioridade      |
| ------------------------------------------------- | -------- | ------------------------------------------------------------------ | --------------- |
| `server/services/scoring/scoring-service.ts`      | 168      | Modelo supervisionado/XGBoost para substituir o fallback ponderado | 🟡 Média        |
| `server/services/scoring/scoring-service.ts`      | 198, 211 | Cache Redis para scoring                                           | ✅ Implementado |
| `server/services/scoring/feature-engine.ts`       | 136      | Implementado com feedback histórico real e similaridade de objeto  | ✅ Implementado |
| `server/services/radar/doe-gazette-connectors.ts` | —        | Implementado com persistência nativa de `DOE_SP`/`DOE_MG`          | ✅ Implementado |
| `server/services/kit/kit-generator.ts`            | —        | ZIP real com PDF/prova documental e manifesto assinado por empresa | ✅ Implementado |
| `server/services/rules/rules-engine.ts`           | 94       | Notificações críticas persistidas via `user-notification-service`  | ✅ Implementado |
| `server/services/webhooks/webhook-manager.ts`     | 279      | Assinatura e envio por `empresaId` com segredo derivado da empresa | ✅ Implementado |

---

## 9. Roadmap por Fase

### Fase 1: Blindar o contrato de dados 🟡 Em andamento

| Item                               | Status       | Próximo passo                                     |
| ---------------------------------- | ------------ | ------------------------------------------------- |
| LicitaCheck consome AI Lab via API | ✅ Hardcoded | —                                                 |
| Validação Zod nos contratos        | ✅           | Manter schemas sincronizados com o AI Lab         |
| `x-correlation-id` nos headers     | ✅           | Propagar o mesmo ID nos logs do gateway           |
| Retry automático no client         | ✅           | Escopo atual: chamadas seguras/idempotentes       |
| Remover código morto               | ✅           | Branch morto removido de `opportunities/route.ts` |

### Fase 2: Estabilizar radar ✅ Majoritariamente pronto

| Item                             | Status | Nota                                                                                                                       |
| -------------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------- |
| Scheduler incremental            | ✅     | `syncRadar('incremental')`                                                                                                 |
| Full sync em janela diária       | ✅     | Via `RADAR_AI_LAB_FULL_SYNC_MAX_PAGES`                                                                                     |
| Conectores DOE_SP / DOE_MG       | ✅     | Implementados com busca no Querido Diário; o schema agora grava `DOE_SP`/`DOE_MG` e preserva a origem real no `rawPayload` |
| Vencidas não voltam como abertas | ✅     | Filtro `somenteAbertas` + fallback por `closingAt`                                                                         |
| Valor estimado não some          | ✅     | Triple fallback no proxy                                                                                                   |

### Fase 3: Melhorar relatório ⚠️ Parcial

| Item                                         | Status | Nota                                                                                                                                           |
| -------------------------------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Relatório V3 com decisão + risco + evidência | ✅     | `tender-v3.ts` agora valida estrutura mínima do relatório, consolida alertas de qualidade e a UI já separa resumo executivo de detalhe técnico |
| Separar resumo executivo de detalhe técnico  | ✅     | Agora aparece explicitamente na página do relatório                                                                                            |
| Análise assíncrona (202 + polling)           | ✅     | `POST /api/analysis/start` responde `202 Accepted` e a UI usa `pollUrl`                                                                        |

### Fase 4: Experiência do cliente ⚠️ Parcial

| Item                                   | Status |
| -------------------------------------- | ------ | ---------------------------------------------------------- |
| Perfil/CNPJ personaliza resultados     | ✅     |
| Busca ampla sem destruir perfil        | ✅     |
| Salvar busca → alerta                  | ✅     |
| Email/WhatsApp respeitam consentimento | ⏸️     | Fora de escopo agora: depende de SMTP/WhatsApp de produção |

### Fase 5: Limpeza de legado ❌ Após Fase 3 e 4

Regra: **não apagar nada sem confirmar que não é usado em produção**.

---

## 10. Resiliência e SLAs

### Timeouts configurados (verificados em `config.ts`)

| Operação                   | Timeout           | Onde                                   |
| -------------------------- | ----------------- | -------------------------------------- |
| Chat                       | 30s               | `aiLabConfig.chatTimeoutMs()`          |
| Análise de edital          | 8min              | `aiLabConfig.analysisTimeoutMs()`      |
| Job polling (max wait)     | 8min              | `aiLabConfig.jobMaxWaitMs`             |
| Job polling (interval)     | 1s → 5s (backoff) | `aiLabPollJob()` em `client.ts`        |
| Radar sync                 | 5min              | hardcoded em `operations/radar.ts:131` |
| Health check               | 5s                | hardcoded em `client.ts:223`           |
| Default (qualquer chamada) | 30s               | `aiLabRequest()` default               |

### Timeouts do AI Lab (verificados em `server.ts`)

| Config              | Valor                   |
| ------------------- | ----------------------- |
| `connectionTimeout` | 15 minutos              |
| `requestTimeout`    | 15 minutos              |
| `bodyLimit`         | 50MB                    |
| Rate limit          | 100 req/min por API key |

### Backlog Futuro

- Nenhum item aberto por enquanto nesta frente.

---

## 11. Deploy e Infra

### Comando

```bash
# Deploy completo
./scripts/deploy-v2.sh production

# Build local
npm run build

# Health check
curl https://licitacheck-web-553364876432.southamerica-east1.run.app/api/health
```

### Secrets (Google Cloud Secret Manager)

| Secret                                    | Uso                                  |
| ----------------------------------------- | ------------------------------------ |
| `DATABASE_URL`                            | PostgreSQL (Cloud SQL)               |
| `NEXTAUTH_SECRET`                         | Sessões                              |
| `AUTH_SECRET`                             | Autenticação                         |
| `AI_LAB_API_KEY`                          | Integração AI Lab (server-to-server) |
| `AI_LAB_ADMIN_KEY`                        | Provisionamento AI Lab               |
| `ASAAS_API_KEY`                           | Pagamentos                           |
| `ASAAS_WEBHOOK_TOKEN`                     | Webhooks Asaas                       |
| `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD` | Email (Brevo)                        |

### Arquitetura de deploy

```
Docker buildx (linux/amd64) → Artifact Registry → Cloud Run
                                                   ├── web (min 1, max 5)
                                                   └── worker (min 0, max 5)
```

> **Nota:** Deploy usa `--provenance=false --sbom=false --platform linux/amd64` porque Cloud Run rejeita manifests multi-arch.

---

## 12. Observabilidade

### Health checks

```
LicitaCheck: GET /api/health → { ok, db, latencyMs }
AI Lab:      GET /api/v1/health → { status, version, uptime, database, ... }
```

### Logs estruturados

Todos usam `logger.child({ scope })`. Scopes principais:

- `ai-lab-client` — requisições HTTP
- `ai-lab-gateway` — resolução de API keys
- `ai-lab-metrics` — eventos de métricas
- `email-service` — envio de emails
- `waitlist-emails` — confirmações waitlist

### Métricas (agregadas com snapshot persistido por instância)

O `metrics.ts` rastreia por operação: `totalCalls`, `successfulCalls`, `failedCalls`, `totalLatencyMs`, `maxLatencyMs`, `minLatencyMs`.

**Backlog opcional:** o histórico agora existe por amostra persistida e já ganha linha de tendência no admin, mas ainda não há série temporal por minuto ou hora.

---

## 13. Testes

### Como rodar

```bash
npm run test           # 66 arquivos de teste
npm run typecheck      # TypeScript strict
npm run lint           # ESLint
npm run build          # Build completo
```

### Cobertura da integração AI Lab

| Teste                                  | O que valida                             |
| -------------------------------------- | ---------------------------------------- |
| `tests/ai-lab-config.test.ts`          | Configuração e feature flags             |
| `tests/ai-lab-adapters.test.ts`        | Adapters (chat, edital, search, recurso) |
| `tests/ai-lab-errors.test.ts`          | Taxonomia de erros e retry flags         |
| `tests/radar-ai-lab-proxy.test.ts`     | Normalização do proxy                    |
| `tests/radar-search.test.ts`           | Busca de radar                           |
| `tests/radar-search-hardening.test.ts` | Edge cases da busca                      |
| `tests/radar-card-mapping.test.ts`     | Mapeamento para UI cards                 |
| `tests/radar-analysis.test.ts`         | Análise de oportunidade                  |

### Mocking

O AI Lab pode ser mockado via `AI_LAB_ENABLED=false` ou mocks nos arquivos de teste.

---

## 14. Segurança

### Autenticação server-to-server

- Toda comunicação usa header `X-API-Key` com valor de `AI_LAB_API_KEY`
- A chave é injetada via Google Cloud Secret Manager (nunca no código)
- O AI Lab valida via middleware `apiKeyAuth.ts`
- Não há autenticação OAuth/JWT entre os sistemas — é trust por API key compartilhada

### Exposição de dados

| Dado                 | Transita para AI Lab? | Justificativa                     |
| -------------------- | --------------------- | --------------------------------- |
| CNPJ do cliente      | ✅                    | Necessário para ranking e fit     |
| Email do cliente     | ❌                    | AI Lab não envia email            |
| Dados de pagamento   | ❌                    | Billing fica no LicitaCheck/Asaas |
| Documentos do edital | ✅                    | Necessário para análise LLM       |
| Senha / credenciais  | ❌                    | Nunca saem do LicitaCheck         |

### LGPD

- Consentimentos registrados em `UserPrivacyConsent` (Prisma)
- Log de mudanças em `UserPrivacyConsentLog`
- O AI Lab recebe apenas o contexto necessário (data minimization)
- Direito de esquecimento: LicitaCheck deleta perfil → AI Lab precisa purgar dados correlatos (gap: não há endpoint de purge no AI Lab)

### Superfície de ataque

- As rotas do AI Lab são públicas na internet (Cloud Run sem IAM interno)
- A única barreira é a API key
- Recomendação: migrar para Cloud Run com invocação interna (IAM) ou VPC connector

---

## 15. Consistência de Dados

### Problema: divergência entre sistemas

O AI Lab indexa oportunidades continuamente. O LicitaCheck consome via API. Não há replicação binária nem CDC. Isso significa:

| Cenário                                              | O que acontece                               | Mitigação                                                           |
| ---------------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------- |
| AI Lab re-indexa e muda um campo                     | LicitaCheck vê o novo valor na próxima busca | Aceitável — é o comportamento esperado                              |
| AI Lab cai durante uma sync                          | Dados ficam desatualizados                   | `getRadarHealth()` expõe `lastSyncAt`                               |
| LicitaCheck faz cache de resultados                  | Usuário vê dados stale                       | Cache tem TTL — verificar valor em `opportunities/route.ts`         |
| Oportunidade vence no AI Lab mas ainda está no cache | Usuário vê vencida como aberta               | Filtro `closingAt` deve ser aplicado no proxy, não confiar no cache |

### Regra de cache

Se adicionar cache, sempre validar `closingAt > now()` antes de renderizar. O cache acelera, mas a validação de prazo é hard rule.

---

## 16. Versionamento de API

### Estratégia atual

O AI Lab usa versionamento na URL: `/api/v1/radar/opportunities`. Não há evidência de `/api/v2/` no código.

### O que acontece quando o AI Lab mudar a API

1. **Sem breaking change** (novo campo, novo endpoint): LicitaCheck funciona inalterado (interfaces TS permitem campos extras)
2. **Breaking change** (campo removido, tipo mudado): LicitaCheck quebra silenciosamente porque não há Zod validation (Gap #1)
3. **Nova versão major** (`/api/v2/`): LicitaCheck precisa atualizar `operations/*.ts` com os novos paths

### Recomendação

Implementar Zod schemas (Gap #1) é a única proteção real contra breaking changes silenciosos. Sem isso, qualquer mudança no AI Lab vira incidente em produção sem alerta prévio.

---

## 17. Budget de Performance

### Latências esperadas por operação

| Operação                 | Timeout configurado | Latência esperada | Latência aceitável |
| ------------------------ | ------------------- | ----------------- | ------------------ |
| Radar search (1 página)  | 30s                 | < 2s              | < 5s               |
| Radar sync (incremental) | 5min                | < 30s             | < 2min             |
| Radar sync (full)        | 5min                | 1-5min            | < 10min            |
| Chat                     | 30s                 | < 5s              | < 15s              |
| Análise de edital        | 8min                | 30s-5min          | < 8min             |
| Health check             | 5s                  | < 500ms           | < 2s               |
| Knowledge search         | 30s                 | < 3s              | < 10s              |

### Throughput

- AI Lab rate limit: 100 req/min por API key
- Cloud Run web: max 5 instâncias → pico de ~500 req/min se todas baterem no AI Lab simultaneamente
- Recomendação: implementar rate limiting no gateway do LicitaCheck antes de chamar o AI Lab

### Cold start

O AI Lab roda em Cloud Run com min-instances potencialmente 0. Se a primeira requisição após idle atingir cold start (5-10s), o timeout de 30s do `aiLabRequest` é suficiente, mas a UX degrada.

---

## 18. Runbook — Incidentes Comuns

### "Radar voltou vazio"

```
1. Checar health:       GET /api/admin/radar/health
2. Verificar se AI Lab está UP:  GET <AI_LAB_BASE_URL>/api/health
3. Verificar API key:   AI_LAB_API_KEY está setada? Expirou?
4. Verificar filtros:   O usuário aplicou filtros restritivos demais?
5. Verificar ingestão:  Última sync foi há quanto tempo? (campo lastSyncAt)
6. Forçar sync:         POST /api/admin/radar/sync { "mode": "manual" }
```

### "Valor estimado como 'não informado'"

```
1. NÃO é bug de UI (geralmente).
2. Checar no AI Lab se a fonte (PNCP) retorna valor para esse edital.
3. Se retorna, checar se o campo se chama estimatedValue, valorEstimado, ou valorTotalEstimado.
4. O proxy tenta os 3 (radar-ai-lab-proxy.ts:143-149). Se nenhum existe, retorna null.
5. Corrigir no AI Lab (normalização da ingestão), não no LicitaCheck.
```

### "Análise de edital travou / precisa de refresh"

```
1. O fluxo agora é assíncrono.
2. Se a UI não avançar, verificar se o `pollUrl` está sendo consumido pela tela de detalhe.
3. Paliativo: orientar o usuário a acompanhar a oportunidade criada e recarregar apenas depois de alguns segundos.
4. Se persistir, revisar `GET /api/analysis/status/:id` e os logs do job no AI Lab.
```

### "AI Lab retornou 429"

```
1. Rate limit do AI Lab: 100 req/min por API key.
2. Verificar se tem loop ou chamada duplicada no LicitaCheck.
3. Se legítimo, pedir aumento de quota ou implementar retry com backoff.
```

### "Erro 'AI Lab returned invalid radar payload'"

```
1. O AI Lab mudou o formato da resposta.
2. Checar se RadarSearchOutput em contracts.ts ainda está compatível.
3. Validar manualmente: curl GET <AI_LAB_BASE_URL>/api/v1/radar/opportunities
4. Ajustar contracts.ts e normalizeRadarSearchOutput() se necessário.
```

### "AI Lab está fora do ar (5xx)"

```
1. Confirmar: curl -H "X-API-Key: $AI_LAB_API_KEY" <AI_LAB_BASE_URL>/api/health
2. Se 5xx: é problema do AI Lab — escalar para a equipe do AI Lab
3. Se 401/403: API key inválida — checar Secret Manager
4. Se timeout: AI Lab em cold start ou sobrecarga — aguardar 30s e tentar de novo
5. Se persistir: checar logs do Cloud Run do AI Lab no console GCP
6. Comunicar usuários: banner de "serviço temporariamente indisponível" na UI
```

### Escalação

| Severidade | Sintoma                | Ação                     | SLA            |
| ---------- | ---------------------- | ------------------------ | -------------- |
| P0         | AI Lab totalmente fora | Escalar imediatamente    | 15min          |
| P1         | Radar sem resultados   | Investigar e forçar sync | 1h             |
| P2         | Análise lenta          | Monitorar, não bloquear  | 4h             |
| P3         | Métricas sem dashboard | Backlog                  | Próxima sprint |

---

## 19. Glossário

| Termo               | Significado                                               |
| ------------------- | --------------------------------------------------------- |
| **Radar**           | Motor de busca e recomendação de oportunidades            |
| **Edital**          | Documento oficial de licitação com regras e prazos        |
| **Recurso**         | Impugnação administrativa contra decisão de licitação     |
| **PNCP**            | Portal Nacional de Contratações Públicas (pncp.gov.br)    |
| **CNAE**            | Classificação Nacional de Atividades Econômicas           |
| **CATMAT/CATSER**   | Catálogo de Materiais / Catálogo de Serviços do governo   |
| **Pregão**          | Modalidade de licitação para bens/serviços comuns         |
| **Dispensa**        | Contratação direta sem licitação (valor abaixo do limite) |
| **Inexigibilidade** | Contratação sem concorrência (fornecedor exclusivo)       |
| **DOE**             | Diário Oficial do Estado                                  |
| **Gazette**         | Publicação oficial (federal ou estadual)                  |
| **Tender V3**       | Versão 3 do módulo de análise de editais                  |
| **Scoring**         | Motor de pontuação de oportunidades (0-10)                |
| **Freshness**       | Quão recentes são os dados indexados                      |
| **Dedup**           | Deduplicação — evitar a mesma oportunidade duplicada      |
| **PCA**             | Plano de Contratações Anual (planejamento de compras)     |

---

## 20. Prompt de Retomada (para IAs)

```
Continue a partir deste estado:

## Arquitetura
- AI Lab = backend de inteligência (ingestão, ranking, análise LLM, chat RAG)
- LicitaCheck = SaaS do cliente (onboarding, perfil, UI, billing, delivery)
- Radar está 100% via AI Lab (RADAR_USE_AI_LAB_API_ONLY = true, hardcoded)
- Gateway único: server/integrations/ai-lab/ (index.ts é o ponto de entrada)

## O que funciona
- Radar, health, sync, contracts, PCA, gazette, alerta — tudo via AI Lab
- Contratos com Zod nos fluxos principais
- HTTP client com retry, correlation ID e circuit breaker
- Normalização de payload no proxy (40+ campos mapeados)
- Feature flags por capacidade
- Métricas agregadas com snapshot persistido
- Cache de score com fallback memória + Redis compartilhado
- Job polling com backoff para análises longas
- Conectores DOE_SP/DOE_MG com busca no Querido Diário

## O que NÃO funciona (gaps críticos)
- Ainda podem existir telas legadas de análise sem aproveitamento do `pollUrl`, mas os fluxos principais já tratam o estado assíncrono
- Dashboard de métricas do AI Lab existe no admin e persiste por instância em `SiteSetting`

## Regras invioláveis
- Não fazer git reset --hard
- Não duplicar fonte de verdade
- Não reverter alterações sem contexto
- Worktree tem mudanças locais — tratar como preexistentes
- Primeiro blindar contrato (Zod + retry + correlation ID), depois limpar legado

## Prioridade de execução
1. Zod schemas + validação no gateway
2. Retry automático no client.ts
3. x-correlation-id
4. Análise assíncrona (202 + polling)
5. Limpeza de código morto
```

---

_Documento verificado contra o código em 2026-06-23. Cada afirmação de "funciona" ou "não funciona" foi confirmada lendo os arquivos-fonte. Correções aplicadas: endpoint de health check (`/api/health` não `/api/v1/health`), escala de scoring (0-10 não 0-100), blindagem do gateway AI Lab (Zod, retry, correlation ID e breaker) e DOE_SP/DOE_MG implementados com persistência compatível com o enum atual._
