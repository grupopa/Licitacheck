# ADR-001 — LicitaCheck Backend Architecture

> **Status**: Ratified
> **Date**: 2026-07-31
> **Author**: Principal Software Architect
> **Scope**: `server/` directory

---

## Context

The LicitaCheck backend underwent a multi-module refactoring (M5A-M5F) to establish a clean layered architecture. This ADR documents the official architecture and rules that must be maintained.

---

## Decision

### Layer Structure

```
server/
├── domain/          # Pure business rules. Zero external dependencies.
├── application/     # Use cases, orchestration. Depends only on domain.
├── infra/           # External integrations. Depends only on domain.
├── interfaces/      # Routes, controllers. Depends on application.
├── shared/          # Pure utilities. No external dependencies.
└── services/        # Legacy services (being migrated incrementally).
```

### Layer Responsibilities

| Layer | Responsibility | Can Import From | Cannot Import From |
|---|---|---|---|
| **Domain** | Business rules, value objects, entities, port interfaces | `shared/*`, other domain | `application/`, `infra/`, `services/`, Prisma, HTTP, Redis, Queue |
| **Application** | Use cases, orchestration, workflow coordination | `domain/*`, `shared/*` | `infra/`, `services/`, Prisma, HTTP |
| **Infrastructure** | External integrations, providers, clients, caching, DB access | `domain/*` (for types/interfaces), `shared/*` | `application/`, `services/`, HTTP (except within its own context) |
| **Interfaces** | Route handlers, controllers | `application/*`, `shared/*`, `infra/*` | Direct `domain/` access (use application layer) |
| **Shared** | Pure utilities, types, validation schemas | Nothing (leaf node) | `domain/`, `application/`, `infra/`, `services/` |

### Permitted Dependency Chains

```
Domain → (none)
Application → Domain, Shared
Infrastructure → Domain (for types), Shared
Interfaces → Application, Infrastructure, Shared
```

### Prohibited Dependencies

```
Domain → Infrastructure     ❌
Domain → Application        ❌
Domain → Prisma             ❌
Domain → HTTP               ❌
Application → Infrastructure ❌
Application → Prisma        ❌
Infrastructure → Application ❌
Infrastructure → Interfaces ❌
```

### Exceptions

| Exception | Rationale |
|---|---|
| Infrastructure → Domain (types) | Ports/interfaces in domain must be importable by infra implementations |
| Infrastructure → Domain (constants) | Domain constants needed by adapters |
| Application → Shared (validation) | Shared validation schemas used by use cases |
| Interfaces → Infrastructure (direct) | Thin routes may use infra for auth/middleware |

---

## Consequences

### Positive
- Clear dependency direction (top-down)
- Domain is independently testable
- Infrastructure can be swapped without affecting domain
- New developers have clear guidelines

### Negative
- Some files in `server/services/` still import from multiple layers (migration incomplete)
- `server/http/` is tightly coupled to routes (190 consumers)
- Performance may be slightly impacted by additional indirection

---

## Enforcement

See `docs/IMPORT-RULES.md` for automated and manual enforcement rules.

---

**ADR-001 ratified. No code changes required.**
