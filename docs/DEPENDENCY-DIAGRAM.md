# Dependency Diagram — LicitaCheck Backend

> **Date**: 2026-07-31
> **Scope**: All layers in `server/`

---

## Visual Dependency Graph

```
                    ┌─────────────────────────────────────────────┐
                    │              INTERFACES                     │
                    │  (app/api/*, controllers, route handlers)   │
                    └─────────────────────────────────────────────┘
                                        │
                                        │ imports
                                        ▼
                    ┌─────────────────────────────────────────────┐
                    │            APPLICATION                      │
                    │  (use cases, orchestrators, workflows)       │
                    │  server/application/*, server/services/*     │
                    └─────────────────────────────────────────────┘
                                        │
                          ┌─────────────┴─────────────┐
                          │                           │
                          ▼                           ▼
          ┌───────────────────────┐    ┌───────────────────────────┐
          │       DOMAIN          │    │      INFRASTRUCTURE       │
          │  (business rules,     │    │  (providers, clients,     │
          │   value objects,      │    │   DB, cache, email,       │
          │   port interfaces)    │    │   security, logging)      │
          │  server/domain/*      │    │  server/infra/*           │
          └───────────────────────┘    └───────────────────────────┘
                    │                           │
                    └─────────────┬─────────────┘
                                  │
                                  ▼
                    ┌─────────────────────────────────────────────┐
                    │               SHARED                        │
                    │  (pure utilities, types, validation)         │
                    │  server/shared/*                             │
                    └─────────────────────────────────────────────┘
```

---

## Dependency Rules

| From Layer | → Domain | → Application | → Infrastructure | → Shared | → Prisma | → HTTP |
|---|---|---|---|---|---|---|
| **Domain** | ✅ | ❌ | ❌ | ✅ | ❌ | ❌ |
| **Application** | ✅ | ✅ | ❌ | ✅ | ❌ | ❌ |
| **Infrastructure** | ✅(types) | ❌ | ❌ | ✅ | ✅ | ❌ |
| **Interfaces** | ❌ | ✅ | ✅ | ✅ | ❌ | ✅ |
| **Shared** | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |

---

## Violation Detection

### Automatic Detection (ESLint Rules)

The following rules should be enforced:

1. **No domain → infra**: Domain files cannot import from `@/server/infra/*`
2. **No domain → Prisma**: Domain files cannot import `@/server/infra/database/*`
3. **No application → infra**: Application files cannot import from `@/server/infra/*`
4. **No application → HTTP**: Application files cannot import from `@/server/http/*`
5. **No shared → anything**: Shared files cannot import from any server layer

### Manual Detection

Before any PR, verify:
1. All imports in `server/domain/` reference only `shared/*` or other `domain/*`
2. All imports in `server/application/` reference only `domain/*`, `shared/*`, or other `application/*`
3. All imports in `server/infra/` reference only `domain/*` (for types) or `shared/*`
4. No circular imports exist

---

## Layer Contents (Current State)

### Domain (server/domain/)

| Module | Files | Description |
|---|---|---|
| `bidding/` | 3 | Bidding identity, analysis port |
| `radar/` | 5 | Radar normalization, fit scoring, items, utils |
| `scoring/` | 9 | Scoring engine, rules, explain, types |

### Application (server/application/)

| Module | Files | Description |
|---|---|---|
| `radar/search/` | 1 | Search orchestrator |
| `radar/email/` | 5 | Email rendering, queue, matching |
| `radar/cache/` | 1 | Cache service |
| `radar/import/` | 1 | Import service |
| `radar/prefetch/` | 1 | Prefetch service |
| `radar/sync/` | 1 | Sync service |

### Infrastructure (server/infra/)

| Module | Files | Description |
|---|---|---|
| `providers/` | 18 | PNCP, TCU, CEIS, mock providers |
| `clients/` | 22 | AI Lab, Notion, SICAF, WhatsApp |
| `security/` | 5 | Rate limit, throttle, cron-auth |
| `logging/` | 1 | Logger |
| `notifications/` | 2 | Email service |
| `database/` | 1 | Prisma client |
| `analysis/` | 1 | AnalysisPort adapter |
| `providers/ibge/` | 1 | IBGE city codes |

### Shared (server/shared/)

| Module | Files | Description |
|---|---|---|
| `validation/` | 4 | Zod schemas, constraints, messages |
| `hash-utils.ts` | 1 | Hash utilities |

---

**Fim do Diagrama de Dependências.**
