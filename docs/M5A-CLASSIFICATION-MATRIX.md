# M5A — Radar Component Classification Matrix

> **Data**: 2026-07-31
> **Regra**: Domain sem dependências externas; Application depende de Domain; Infrastructure depende de Domain; Presentation depende de Application.

---

## Layer Definitions

| Layer | Can import | Cannot import |
|---|---|---|
| **Domain** | domain/*, shared pure libs (cnpj, format, text) | Prisma, HTTP, Next.js, server/services/*, Redis, Queue |
| **Application** | domain/*, server/infra/* | HTTP, Next.js (routes only) |
| **Infrastructure** | domain/*, server/shared/* | server/services/*, server/domain/* (business logic) |
| **Presentation** | application/*, domain/types | server/infra/*, server/services/* (directly) |

---

## Component Classification

### Domain (pure rules, no I/O)

| File | Reason | Action |
|---|---|---|
| `opportunity-normalization.ts` | Pure text normalization, no Prisma/HTTP | Move to `server/domain/radar/normalization.ts` |
| `radar-opportunity-fit-service.ts` | Pure fit scoring, no Prisma/HTTP | Move to `server/domain/radar/fit-scoring.ts` |
| `radar-search-helpers.ts` (parts) | Pure search helpers | Extract pure fns to `server/domain/radar/search-helpers.ts` |
| `radar-constants.ts` | Pure constants | Keep as-is (shared constants) |
| `radar-server-types.ts` (types) | Pure type definitions | Keep as-is (shared types) |
| `radar-utils.ts` (sanitizePublicStatus, parsePncpDate, etc.) | Pure utility functions | Move pure fns to `server/domain/radar/utils.ts` |

### Application (orchestration, stateful)

| File | Reason | Action |
|---|---|---|
| `radar-opportunity-service.ts` | Search orchestrator | Decompose in M5C (God Service) |
| `radar-opportunity-email-service.ts` | Email orchestrator | Decompose in M5D (God Service) |
| `radar-analysis-pipeline.ts` | Analysis pipeline orchestrator | Decompose in M5E (God Service) |
| `radar-personalization-service.ts` | Personalization orchestrator | Keep, depends on domain |
| `radar-opportunity-enrichment-service.ts` | Enrichment orchestrator | Keep, depends on domain |
| `opportunity-item-normalization.ts` | Item normalization (mixes pure + Prisma) | Extract pure to domain, keep Prisma parts |
| `radar-card-mapping.ts` | Card mapping (mixes pure + types) | Extract pure to domain, keep type-dependent |

### Infrastructure (data access, external systems)

| File | Reason | Action |
|---|---|---|
| `radar-pncp-client.ts` | PNCP HTTP client | Move to `server/infra/providers/pncp/` in M5F |
| `portal-connectors/` (17 files) | Portals scrapers | Move to `server/infra/providers/portals/` in M5F |
| `dou-inlabs-ingestion-service.ts` | DOU HTTP client | Move to `server/infra/providers/dou/` in M5F |
| `querido-diario-connector.ts` | Gazette HTTP client | Move to `server/infra/providers/gazette/` in M5F |
| `licitanet-discovery-service.ts` | LicitNet HTTP client | Move to `server/infra/providers/licitanet/` in M5F |
| `radar-ai-lab-proxy.ts` | AI Lab HTTP client | Move to `server/infra/providers/ailab/` in M5F |
| `radar-persistent-cache.ts` | Cache adapter | Move to `server/infra/cache/` in M5F |
| `radar-file-download.ts` | File download | Move to `server/infra/storage/` in M5F |

### Presentation (frontend-facing)

| File | Reason | Action |
|---|---|---|
| `components/radar/*` (10+ files) | Frontend components | Preserve as-is |
| `app/api/radar/*` (34 routes) | API routes (thin controllers only) | Cleanup in M5F |

---

## Dependencies After Migration

```
Presentation (app/api/radar/*)
    ↓ depends on
Application (server/services/radar/orchestrators)
    ↓ depends on
Domain (server/domain/radar/*) + Infrastructure (server/infra/providers/*)
```

---

## M5A Scope

Create `server/domain/radar/` with:

1. `normalization.ts` — extracted from `opportunity-normalization.ts` (pure functions only)
2. `fit-scoring.ts` — extracted from `radar-opportunity-fit-service.ts` (pure functions only)
3. `items-domain.ts` — extracted from `opportunity-item-normalization.ts` (pure functions only: normalizePcpOpportunityItem, detectRequirementFlags, parseBrazilianNumber, summarizeNormalizedItems)
4. `utils.ts` — extracted from `radar-utils.ts` (pure functions only: sanitizePublicStatus, parsePncpDateTime, formatPncpDate)
5. `index.ts` — barrel exports

---

**Fim da Classification Matrix — M5A.**
