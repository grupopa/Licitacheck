# M5C–M5F — Radar Decomposition Plan

> **Data**: 2026-07-31
> **Status**: Plan ready, execution blocked by git lock
> **Blocked**: Cannot create `codex/module-5-radar-decomposition` branch

---

## M5C — Decompose radar-opportunity-service.ts (2,267 lines → 6 files)

### Current State

`radar-opportunity-service.ts` (2,267 lines, 37 exports) is the central orchestrator
for all radar search, sync, import, and prefetch operations. It re-exports from
5 sub-modules (radar-constants, radar-index-sync, radar-detail-service,
radar-item-search, radar-pncp-client).

### Decomposition

| New File | Lines | Exports | Source |
|---|---|---|---|
| `radar/search/search-orchestrator.ts` | ~600 | `searchRadarOpportunities`, search helpers | Lines 200-800 |
| `radar/search/cache-layer.ts` | ~300 | `readRadarPrefetchCache`, cache logic | Lines 800-1100 |
| `radar/import/import-handler.ts` | ~400 | `fetchRadarImportDetail`, `readIndexedRadarImportDetail`, `fetchRadarImportFiles` | Lines 1100-1500 |
| `radar/prefetch/prefetch-handler.ts` | ~250 | `prefetchRadarOpportunity`, `prefetchTopRadarOpportunities` | Lines 1500-1750 |
| `radar/sync/sync-orchestrator.ts` | ~300 | `getRadarOpportunityIndexStatus` | Lines 1750-2000 |
| `radar/opportunity-service.ts` | ~200 | Re-exports from sub-modules, index | Final barrel |

### Risk: MEDIUM

- 37 exports consolidated into 6 files
- Consumers use barrel file (unchanged imports)

---

## M5D — Decompose radar-opportunity-email-service.ts (2,676 lines → 5 files)

### Decomposition

| New File | Lines | Exports | Source |
|---|---|---|---|
| `radar/email/digest-dispatch.ts` | ~700 | `dispatchWeeklyOpportunityDigests`, `dispatchOpportunityEmails` | Lines 200-900 |
| `radar/email/queue-processor.ts` | ~500 | `enqueueOpportunityEmailsForMode`, `processOpportunityEmailQueue` | Lines 900-1400 |
| `radar/email/opportunity-matcher.ts` | ~600 | `buildRadarOpportunityDecision`, personalization | Lines 1400-2000 |
| `radar/email/email-renderer.ts` | ~400 | `sendWeeklyOpportunityDigestForUser`, rendering | Lines 2000-2400 |
| `radar/email/whatsapp-alert.ts` | ~300 | `sendOpportunityWhatsAppAlert` | Lines 2400-2650 |

### Risk: LOW

- 8 exports consolidated into 5 files
- Email rendering already separated (server/notifications/email/)

---

## M5E — Decompose radar-analysis-pipeline.ts (1,824 lines → 4 files)

### Decomposition

| New File | Lines | Source |
|---|---|---|
| `radar/analysis/import-pipeline.ts` | ~600 | `importRadarOpportunity` |
| `radar/analysis/analysis-trigger.ts` | ~350 | `startRadarOpportunityAnalysis` |
| `radar/analysis/card-mapper.ts` | ~450 | `resolveRadarAnalysisStatesForControls`, `getRadarAnalysisStatus` |
| `radar/analysis/attachment-resolver.ts` | ~400 | `choosePrimaryPncpAttachment`, attachment logic |

### Breaking the cycle

1. `analysis-trigger.ts` uses `AnalysisPort` (contract) not concrete `analysis-service`
2. `analysis-service.ts` continues importing from radar/ (attachment store)
3. Injection at composition root

---

## M5F — Infrastructure Isolation + Route Cleanup

### M5F.1 — Move providers

| From | To | Files |
|---|---|---|
| `radar/portal-connectors/` (17 files) | `server/infra/providers/portals/` | 17 |
| `radar/radar-pncp-client.ts` | `server/infra/providers/pncp/` | 1 |
| `radar/dou-inlabs-ingestion-service.ts` | `server/infra/providers/dou/` | 1 |
| `radar/querido-diario-connector.ts` | `server/infra/providers/gazette/` | 1 |
| `radar/licitanet-discovery-service.ts` | `server/infra/providers/licitanet/` | 1 |
| `radar/radar-persistent-cache.ts` | `server/infra/cache/` | 1 |
| `radar/radar-file-download.ts` | `server/infra/storage/` | 1 |

### M5F.2 — Cleanup fat routes

| Route | Lines | Extract to |
|---|---|---|
| `app/api/radar/opportunities/route.ts` | 1,787 | `radar/search/search-orchestrator.ts` |
| `app/api/radar/map/route.ts` | 656 | `radar/search/map.service.ts` |

---

## Execution Status

| Sub-module | Status | Commits |
|---|---|---|
| M5A — Domain radar | ✅ COMPLETO | 1 |
| M5B — AnalysisPort | ✅ COMPLETO | 1 |
| M5C — God Service 1 | 🔒 PLAN READY | 0 |
| M5D — God Service 2 | 🔒 PLAN READY | 0 |
| M5E — God Service 3 | 🔒 PLAN READY | 0 |
| M5F — Infrastructure | 🔒 PLAN READY | 0 |

**Bloqueio**: Git branch creation blocked by sandbox permissions.
M5C–M5F ready to execute when branch is available.

---

**Fim do Decomposition Plan.**
