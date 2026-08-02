# Architecture Violations — Current State

> **Date**: 2026-07-31
> **Status**: Documented (not yet fixed)
> **Severity**: Medium

---

## Violations Found

### Violation 1: Application → Infrastructure (15 imports)

**Rule**: Application layer should NOT import from Infrastructure layer.
**Actual**: 15 imports from `server/application/` → `server/infra/`

| File | Imports | Severity |
|---|---|---|
| `radar-cache-service.ts` | `prisma`, `logger` | High |
| `radar-search-orchestrator.ts` | `prisma`, `logger`, `ibge-provider`, `http-client` | High |
| `radar-import-service.ts` | `prisma`, `logger`, `fetchJson` | High |
| `opportunity-matcher.ts` | `prisma`, `logger` | High |
| `notification-queue.ts` | `prisma`, `logger`, `email-service` | High |
| `radar-prefetch-service.ts` | `logger` | Medium |

### Root Cause

Application services directly call infrastructure services instead of receiving them through dependency injection or use-case boundaries.

### Recommended Fix (Future)

1. **For Prisma**: Extract repository layer in `server/infra/database/` and have application use repositories
2. **For Logger**: Inject logger through constructor or use a logging port in domain
3. **For Providers**: Use dependency injection in application layer
4. **For Email**: Use a notification port in domain

### Risk Assessment

- **Current risk**: Medium — works, but couples application to infrastructure
- **Future risk**: High — harder to test, swap providers, or maintain
- **Recommended timeline**: Fix during next major feature development

---

## Other Observations

### Violation 2: Domain → Shared (Acceptable)

Domain layer imports from Shared:
- `@/lib/text` — text normalization utilities
- `@/lib/cnpj` — CNPJ validation
- `@/lib/format` — date/currency formatting

**Status**: ✅ Acceptable — Shared is a leaf node with no dependencies.

### Violation 3: Services Layer (Legacy)

`server/services/` contains mixed responsibilities:
- Some services are application-level orchestrators
- Some services are infrastructure adapters
- Some services contain domain logic

**Status**: ⚠️ Documented — services layer is being migrated incrementally.

---

## Summary

| Violation | Count | Severity | Status |
|---|---|---|---|
| Application → Infrastructure | 15 | Medium | Documented |
| Domain → Infrastructure | 0 | — | Clean |
| Domain → HTTP | 0 | — | Clean |
| Circular imports | 0 | — | Clean |

**Overall Architecture Score**: 7/10 (good foundation, some coupling remains)

---

**Fim do Relatório de Violações.**
