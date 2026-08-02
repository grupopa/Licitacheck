# M5F — INFRASTRUCTURE INVENTORY

> **Data**: 2026-07-31
> **Status**: AUDITORIA COMPLETA — AGUARDANDO APROVAÇÃO

---

## 1. Inventário Completo

### 1.1 Providers (server/providers/)

| Arquivo | Responsabilidade | Consumers | Pode mover? | Risco |
|---|---|---|---|---|
| `interfaces/opportunity-providers.ts` | Interface PNCP opportunities | 5 | SIM | BAIXO |
| `interfaces/procurement-providers.ts` | Interface procurement | 3 | SIM | BAIXO |
| `mock/mock-ceis-cnep-provider.ts` | Mock CEIS/CNEP | 2 | SIM | BAIXO |
| `mock/mock-opportunity-intelligence-provider.ts` | Mock intelligence | 2 | SIM | BAIXO |
| `mock/mock-opportunity-structured-items-provider.ts` | Mock items | 2 | SIM | BAIXO |
| `mock/mock-pncp-provider.ts` | Mock PNCP | 2 | SIM | BAIXO |
| `mock/mock-sicaf-provider.ts` | Mock SICAF | 2 | SIM | BAIXO |
| `mock/mock-tcu-provider.ts` | Mock TCU | 2 | SIM | BAIXO |
| `mock/generated-provider-record.ts` | Generated mock data | 2 | SIM | BAIXO |
| `mock/shared.ts` | Mock shared helpers | 2 | SIM | BAIXO |
| `real/real-ceis-cnep-provider.ts` | Real CEIS/CNEP | 2 | SIM | BAIXO |
| `real/real-opportunity-intelligence-provider.ts` | Real intelligence | 2 | SIM | BAIXO |
| `real/real-opportunity-structured-items-provider.ts` | Real items | 2 | SIM | BAIXO |
| `real/real-pncp-provider.ts` | Real PNCP | 2 | SIM | BAIXO |
| `real/real-tcu-provider.ts` | Real TCU | 2 | SIM | BAIXO |
| `shared/http-client.ts` | HTTP client | 15 | SIM | BAIXO |
| `opportunity-provider-registry.ts` | Provider registry | 5 | SIM | BAIXO |
| `provider-registry.ts` | Provider registry | 5 | SIM | BAIXO |

**Total consumers**: 34 files
**Risco geral**: BAIXO (interfaces já bem definidas)

### 1.2 Integrations (server/integrations/)

| Arquivo | Responsabilidade | Consumers | Pode mover? | Risco |
|---|---|---|---|---|
| `ai-lab/client.ts` | AI Lab HTTP client | 12 | SIM | BAIXO |
| `ai-lab/config.ts` | AI Lab config | 12 | SIM | BAIXO |
| `ai-lab/contracts.ts` | AI Lab types | 15 | SIM | BAIXO |
| `ai-lab/errors.ts` | AI Lab errors | 8 | SIM | BAIXO |
| `ai-lab/index.ts` | AI Lab barrel | 20 | SIM | BAIXO |
| `ai-lab/metrics.ts` | AI Lab metrics | 5 | SIM | BAIXO |
| `ai-lab/adapters/*.ts` (4) | AI Lab adapters | 8 | SIM | BAIXO |
| `ai-lab/operations/*.ts` (9) | AI Lab operations | 12 | SIM | BAIXO |
| `notion/notion-client.ts` | Notion API client | 2 | SIM | BAIXO |
| `sicaf/index.ts` | SICAF API client | 2 | SIM | BAIXO |
| `whatsapp/whatsapp-client.ts` | WhatsApp API client | 3 | SIM | BAIXO |

**Total consumers**: 34 files
**Risco geral**: BAIXO (integrações bem isoladas)

### 1.3 Security (server/security/)

| Arquivo | Responsabilidade | Consumers | Pode mover? | Risco |
|---|---|---|---|---|
| `agent-rate-limit.ts` | Agent rate limiting | 3 | SIM | BAIXO |
| `ai-throttle.ts` | AI throttle | 5 | SIM | BAIXO |
| `api-rate-limit.ts` | API rate limiting | 15 | SIM | BAIXO |
| `auth-throttle.ts` | Auth throttle | 5 | SIM | BAIXO |
| `cron-auth.ts` | Cron authentication | 5 | SIM | BAIXO |

**Total consumers**: ~33 files
**Risco geral**: BAIXO (security bem isolado)

### 1.4 Logging (server/logging/)

| Arquivo | Responsabilidade | Consumers | Pode mover? | Risco |
|---|---|---|---|---|
| `logger.ts` | Logger singleton | 200+ | SIM | MÉDIO |

**Total consumers**: 200+ files
**Risco geral**: MÉDIO (muitos consumers, mas movimento simples)

### 1.5 HTTP (server/http/)

| Arquivo | Responsabilidade | Consumers | Pode mover? | Risco |
|---|---|---|---|---|
| `api-response.ts` | API response helpers | 150+ | SIM | ALTO |
| `request-metadata.ts` | Request metadata | 10+ | SIM | BAIXO |
| `route-cache.ts` | Route cache | 20+ | SIM | BAIXO |
| `timing.ts` | Timing helpers | 10+ | SIM | BAIXO |

**Total consumers**: 190+ files
**Risco geral**: ALTO (api-response.ts usado em todas as rotas)

### 1.6 Notifications (server/notifications/)

| Arquivo | Responsabilidade | Consumers | Pode mover? | Risco |
|---|---|---|---|---|
| `email/email-service.ts` | Email service | 10 | SIM | BAIXO |
| `email/waitlist-emails.ts` | Waitlist emails | 2 | SIM | BAIXO |

**Total consumers**: 12 files
**Risco geral**: BAIXO

### 1.7 Database (server/db.ts)

| Arquivo | Responsabilidade | Consumers | Pode mover? | Risco |
|---|---|---|---|---|
| `db.ts` | Prisma client singleton | 100+ | SIM | MÉDIO |

**Total consumers**: 100+ files
**Risco geral**: MÉDIO (movimento simples, muitos consumers)

---

## 2. Estratégia de Migração

### Fase 1: Providers (BAIXO risco)
- `server/providers/` → `server/infra/providers/`
- 18 arquivos, 34 consumers
- Atualizar imports via sed

### Fase 2: Integrations (BAIXO risco)
- `server/integrations/` → `server/infra/clients/`
- 25 arquivos, 34 consumers
- Atualizar imports via sed

### Fase 3: Security (BAIXO risco)
- `server/security/` → `server/infra/security/`
- 5 arquivos, 33 consumers
- Atualizar imports via sed

### Fase 4: Notifications (BAIXO risco)
- `server/notifications/` → `server/infra/notifications/`
- 2 arquivos, 12 consumers
- Atualizar imports via sed

### Fase 5: Logging (MÉDIO risco)
- `server/logging/` → `server/infra/logging/`
- 1 arquivo, 200+ consumers
- Atualizar imports via sed

### Fase 6: HTTP (ALTO risco — DEFERIDO)
- `server/http/` → `server/infra/http/`
- 4 arquivos, 190+ consumers
- Risco alto — mover após outras fases concluídas

### Fase 7: Database (MÉDIO risco)
- `server/db.ts` → `server/infra/database/db.ts`
- 1 arquivo, 100+ consumers
- Atualizar imports via sed

---

## 3. Fronteiras Arquiteturais

### Regra de dependência após migração:

```
Domain (server/domain/)          → Sem dependências externas
    ↑
Application (server/application/) → Depende de Domain
    ↑
Infrastructure (server/infra/)    → Depende de Domain
    ↑
Interfaces (routes, components)   → Depende de Application
```

### Violações atuais:

| Violação | Onde | Impacto |
|---|---|---|
| `server/application/radar/` importa `server/integrations/ai-lab` | M5D email modules | MÉDIO |
| `server/application/radar/` importa `server/providers/shared/http-client` | M5C orchestrator | BAIXO |
| Routes importam `server/http/api-response` diretamente | 150+ rotas | ALTO |

---

**Fim do Inventory Report.**
