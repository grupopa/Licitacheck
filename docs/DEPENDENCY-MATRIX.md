# Dependency Matrix — LicitaCheck Backend

> **Date**: 2026-07-31
> **Scope**: All server layers

---

## Layer-to-Layer Dependency Matrix

| From ↓ / To → | Domain | Application | Infrastructure | Shared | Services |
|---|---|---|---|---|---|
| **Domain** | ✅ Internal | ❌ Forbidden | ❌ Forbidden | ✅ Allowed | ❌ Forbidden |
| **Application** | ✅ Allowed | ✅ Internal | ❌ Forbidden | ✅ Allowed | ⚠️ Legacy |
| **Infrastructure** | ⚠️ Types only | ❌ Forbidden | ✅ Internal | ✅ Allowed | ⚠️ Legacy |
| **Interfaces** | ❌ Forbidden | ✅ Allowed | ✅ Allowed | ✅ Allowed | ⚠️ Legacy |
| **Shared** | ❌ Forbidden | ❌ Forbidden | ❌ Forbidden | ✅ Internal | ❌ Forbidden |

---

## Detailed Dependency Map

### Domain Layer (server/domain/)

| Module | Imports From | Violations |
|---|---|---|
| `bidding/` | `shared/validation`, `shared/hash-utils` | ✅ Clean |
| `radar/` | `shared/validation`, `shared/hash-utils` | ✅ Clean |
| `scoring/` | `shared/validation`, `shared/hash-utils` | ✅ Clean |

### Application Layer (server/application/)

| Module | Imports From | Violations |
|---|---|---|
| `radar/search/` | `domain/*`, `shared/*`, `infra/database`, `infra/logging`, `infra/providers` | ⚠️ 4 infra imports |
| `radar/email/` | `domain/*`, `shared/*`, `infra/database`, `infra/logging`, `infra/notifications` | ⚠️ 5 infra imports |
| `radar/cache/` | `domain/*`, `shared/*`, `infra/database`, `infra/logging` | ⚠️ 2 infra imports |
| `radar/import/` | `domain/*`, `shared/*`, `infra/database`, `infra/logging`, `infra/providers` | ⚠️ 3 infra imports |
| `radar/prefetch/` | `domain/*`, `shared/*`, `infra/logging` | ⚠️ 1 infra import |
| `radar/sync/` | `domain/*`, `shared/*` | ✅ Clean |

### Infrastructure Layer (server/infra/)

| Module | Imports From | Violations |
|---|---|---|
| `providers/` | `shared/*`, external APIs | ✅ Clean |
| `clients/` | `shared/*`, external APIs | ✅ Clean |
| `security/` | `shared/*` | ✅ Clean |
| `logging/` | `shared/*` | ✅ Clean |
| `notifications/` | `shared/*` | ✅ Clean |
| `database/` | `shared/*` | ✅ Clean |
| `analysis/` | `domain/bidding` (types), `shared/*` | ✅ Clean |
| `providers/ibge/` | `shared/*` | ✅ Clean |

### Shared Layer (server/shared/)

| Module | Imports From | Violations |
|---|---|---|
| `validation/` | None (leaf node) | ✅ Clean |
| `hash-utils.ts` | None (leaf node) | ✅ Clean |

---

## Specific Violations

### Application → Infrastructure (15 violations)

1. `radar-cache-service.ts` → `prisma`, `logger`
2. `radar-search-orchestrator.ts` → `prisma`, `logger`, `ibge-provider`, `http-client`
3. `radar-import-service.ts` → `prisma`, `logger`, `fetchJson`
4. `opportunity-matcher.ts` → `prisma`, `logger`
5. `notification-queue.ts` → `prisma`, `logger`, `email-service`
6. `radar-prefetch-service.ts` → `logger`

### Severity Assessment

| Category | Count | Risk | Recommendation |
|---|---|---|---|
| Prisma in Application | 5 | High | Extract repositories |
| Logger in Application | 7 | Low | Inject via constructor |
| HTTP Client in Application | 3 | Medium | Use dependency injection |
| External Providers | 1 | Medium | Use port pattern |

---

## Recommendations

### Short-term (Next Sprint)
- Add ESLint rules for import restrictions
- Create architecture validation script

### Medium-term (Next Feature)
- Extract Prisma repositories for Application layer
- Implement dependency injection for Logger

### Long-term (Refactoring)
- Migrate remaining `server/services/` to `server/application/` or `server/infra/`
- Achieve 100% clean architecture

---

**Fim da Matriz de Dependências.**
