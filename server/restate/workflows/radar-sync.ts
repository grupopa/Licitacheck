import * as restate from "@restatedev/restate-sdk";

import { prisma } from "@/server/db";
import { logger } from "@/server/logging/logger";
import { isCapabilityEnabled } from "@/server/integrations/ai-lab";

const syncLogger = logger.child({ scope: "restate-radar-sync" });

const PNCP_BASE_URL = "https://pncp.gov.br/api/consulta/v1/contratacoes/proposta";
const SYNC_STATE_KEY = "pncp-opportunities-open";
const PAGE_SIZE = 50;
const DEFAULT_MAX_PAGES = 400;
const BATCH_SIZE = 4;
const UPSERT_CHUNK_SIZE = 40;
const STALE_RUNNING_THRESHOLD_MS = 30 * 60 * 1000; // 30 minutes
const LOOKAHEAD_DAYS = 365;

interface SyncOptions {
  maxPages?: number;
  force?: boolean;
  reason?: string;
  incremental?: boolean;
}

interface PncpItem {
  numeroControlePncp: string;
  dataPublicacaoPncp?: string;
  dataAberturaProposta?: string;
  dataEncerramentoProposta?: string;
  uf?: string;
  municipio?: string;
  modalidadeId?: number;
  modalidadeNome?: string;
  objetoCompra?: string;
  orgaoEntidade?: { cnpj?: string; razaoSocial?: string };
  valorTotalEstimado?: number;
  situacaoCompraId?: number;
  situacaoCompraNome?: string;
  amparoLegal?: { nome?: string };
  anoCompra?: number;
  sequencialCompra?: number;
  codigoModoDisputa?: number;
  modoDisputaNome?: string;
  srp?: boolean;
  linkSistemaOrigem?: string;
  [key: string]: unknown;
}

interface PncpResponse {
  data: PncpItem[];
  totalPaginas: number;
  totalRegistros: number;
}

function formatPncpDate(date: Date): string {
  return date.toISOString().split("T")[0]!;
}

function normalizeSearchText(text: string | undefined | null): string | null {
  if (!text) return null;
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\w\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim() || null;
}

function normalizeSituacao(situacao: string | undefined | null): string | null {
  if (!situacao) return null;
  return situacao
    .normalize("NFKC")
    .toLowerCase()
    .trim() || null;
}

async function fetchPncpPage(
  page: number,
  endDate: string
): Promise<PncpResponse> {
  const url = new URL(PNCP_BASE_URL);
  url.searchParams.set("pagina", String(page));
  url.searchParams.set("tamanhoPagina", String(PAGE_SIZE));
  url.searchParams.set("dataFinal", endDate);

  const response = await fetch(url.toString(), {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(25_000),
  });

  if (response.status === 429) {
    const error = new Error("PNCP rate limit (429)");
    (error as Error & { statusCode?: number }).statusCode = 429;
    throw error;
  }

  if (!response.ok) {
    throw new Error(`PNCP HTTP ${response.status}: ${response.statusText}`);
  }

  return response.json() as Promise<PncpResponse>;
}

function mapPncpItemToUpsertData(item: PncpItem) {
  return {
    numeroControlePncp: item.numeroControlePncp,
    queryTextNormalized: normalizeSearchText(item.objetoCompra),
    uf: item.uf ?? null,
    city: item.municipio ?? null,
    modalidadeId: item.modalidadeId ?? null,
    dataPublicacaoPncp: item.dataPublicacaoPncp
      ? new Date(item.dataPublicacaoPncp)
      : null,
    dataAberturaProposta: item.dataAberturaProposta
      ? new Date(item.dataAberturaProposta)
      : null,
    dataEncerramentoProposta: item.dataEncerramentoProposta
      ? new Date(item.dataEncerramentoProposta)
      : null,
    situacaoNormalized: normalizeSituacao(item.situacaoCompraNome),
    sourceKind: "proposta-open",
    sourceCapturedAt: new Date(),
    objetoCompra: (item.objetoCompra as string) ?? null,
    orgaoCnpj: item.orgaoEntidade?.cnpj ?? null,
    orgaoRazaoSocial: item.orgaoEntidade?.razaoSocial ?? null,
    valorTotalEstimado: item.valorTotalEstimado ?? null,
    situacaoCompraId: item.situacaoCompraId ?? null,
    situacaoCompraNome: item.situacaoCompraNome ?? null,
    modalidadeNome: item.modalidadeNome ?? null,
    amparoLegalNome: item.amparoLegal?.nome ?? null,
    anoCompra: item.anoCompra ?? null,
    sequencialCompra: item.sequencialCompra ?? null,
    codigoModoDisputa: item.codigoModoDisputa ?? null,
    modoDisputaNome: item.modoDisputaNome ?? null,
    srp: item.srp ?? null,
    linkSistemaOrigem: (item.linkSistemaOrigem as string) ?? null,
  };
}

export const radarSyncService = restate.service({
  name: "RadarSyncWorkflow",
  handlers: {
    runSync: async (ctx: restate.Context, options: SyncOptions) => {
      const maxPages = options.maxPages ?? DEFAULT_MAX_PAGES;
      const force = options.force ?? false;
      const reason = options.reason ?? "restate-scheduled";

      syncLogger.info("Starting radar sync workflow", { maxPages, force, reason });

      // Step 1: Check if should run
      const shouldRun = await ctx.run("checkIfShouldRun", async () => {
        const state = await prisma.radarSyncState.findUnique({
          where: { key: SYNC_STATE_KEY },
        });

        if (state?.status === "RUNNING") {
          const lastAttempt = state.lastAttemptAt?.getTime() ?? 0;
          const elapsed = Date.now() - lastAttempt;
          if (elapsed < STALE_RUNNING_THRESHOLD_MS) {
            return { run: false, reason: "already-running" };
          }
        }

        if (!force && state?.lastSuccessAt) {
          const elapsed = Date.now() - state.lastSuccessAt.getTime();
          if (elapsed < 45 * 60 * 1000) {
            return { run: false, reason: "still-fresh" };
          }
        }

        await prisma.radarSyncState.upsert({
          where: { key: SYNC_STATE_KEY },
          create: {
            key: SYNC_STATE_KEY,
            status: "RUNNING",
            lastAttemptAt: new Date(),
            message: `Sync started: ${reason}`,
          },
          update: {
            status: "RUNNING",
            lastAttemptAt: new Date(),
            message: `Sync started: ${reason}`,
          },
        });

        return { run: true, reason: "proceeding" };
      }, { maxRetryAttempts: 3 });

      if (!shouldRun.run) {
        syncLogger.info("Sync skipped", { reason: shouldRun.reason });
        return { success: false, reason: shouldRun.reason };
      }

      const startedAt = new Date();

      // Step 2: Fetch first page to get totalPaginas
      const endDateRef = new Date(startedAt);
      endDateRef.setDate(endDateRef.getDate() + LOOKAHEAD_DAYS);
      const endDate = formatPncpDate(endDateRef);

      const firstPageResult = await ctx.run("fetchFirstPage", async () => {
        const result = await fetchPncpPage(1, endDate);
        return {
          totalPaginas: result.totalPaginas,
          totalRegistros: result.totalRegistros,
          items: result.data,
        };
      }, {
        maxRetryAttempts: 5,
        initialRetryInterval: 2000,
        maxRetryInterval: 30_000,
        retryIntervalFactor: 2,
      });

      const { totalPaginas } = firstPageResult;
      const startPage = Math.max(1, totalPaginas - maxPages + 1);
      const pagesToFetch: number[] = [];
      for (let p = startPage; p <= totalPaginas; p++) {
        if (p !== 1) pagesToFetch.push(p); // page 1 already fetched
      }

      syncLogger.info("Sync pagination calculated", {
        totalPaginas,
        startPage,
        pagesToFetch: pagesToFetch.length,
      });

      // Step 3+4: Fetch pages in batches and upsert immediately (interleaved)
      // This avoids accumulating all items in memory before upserting.
      let upsertedCount = 0;

      // Upsert first page items immediately
      const firstPageUpserted = await ctx.run(
        "upsertFirstPage",
        async () => {
          const operations = firstPageResult.items.map((item: PncpItem) => {
            const data = mapPncpItemToUpsertData(item);
            return prisma.radarOpportunityIndex.upsert({
              where: { numeroControlePncp: item.numeroControlePncp },
              create: data,
              update: { ...data, sourceCapturedAt: new Date() },
            });
          });
          const results = await prisma.$transaction(operations);
          return results.length;
        },
        { maxRetryAttempts: 3 }
      );
      upsertedCount += firstPageUpserted;

      // Process remaining pages in batches: fetch → upsert → next batch
      const batches: number[][] = [];
      for (let i = 0; i < pagesToFetch.length; i += BATCH_SIZE) {
        batches.push(pagesToFetch.slice(i, i + BATCH_SIZE));
      }

      for (let batchIdx = 0; batchIdx < batches.length; batchIdx++) {
        const batch = batches[batchIdx]!;

        // Fetch batch
        const batchItems = await ctx.run(
          `fetchBatch-${batchIdx}`,
          async () => {
            const results: PncpItem[] = [];
            const fetchPromises = batch.map(async (page) => {
              try {
                const result = await fetchPncpPage(page, endDate);
                return result.data;
              } catch (error: unknown) {
                if (error instanceof Error && (error as Error & { statusCode?: number }).statusCode === 429) {
                  await new Promise((r) => setTimeout(r, 10_000));
                  const retryResult = await fetchPncpPage(page, endDate);
                  return retryResult.data;
                }
                throw error;
              }
            });

            const batchResults = await Promise.all(fetchPromises);
            for (const items of batchResults) {
              results.push(...items);
            }
            return results;
          },
          {
            maxRetryAttempts: 5,
            initialRetryInterval: 2000,
            maxRetryInterval: 30_000,
            retryIntervalFactor: 2,
          }
        );

        // Upsert batch immediately (don't accumulate)
        const batchUpsertChunks: PncpItem[][] = [];
        for (let i = 0; i < batchItems.length; i += UPSERT_CHUNK_SIZE) {
          batchUpsertChunks.push(batchItems.slice(i, i + UPSERT_CHUNK_SIZE));
        }

        for (let chunkIdx = 0; chunkIdx < batchUpsertChunks.length; chunkIdx++) {
          const chunk = batchUpsertChunks[chunkIdx]!;
          const chunkResult = await ctx.run(
            `upsertBatch-${batchIdx}-chunk-${chunkIdx}`,
            async () => {
              const operations = chunk.map((item) => {
                const data = mapPncpItemToUpsertData(item);
                return prisma.radarOpportunityIndex.upsert({
                  where: { numeroControlePncp: item.numeroControlePncp },
                  create: data,
                  update: { ...data, sourceCapturedAt: new Date() },
                });
              });
              const results = await prisma.$transaction(operations);
              return results.length;
            },
            { maxRetryAttempts: 3 }
          );
          upsertedCount += chunkResult;
        }

        // Rate-limit between batches
        if (batchIdx < batches.length - 1) {
          await ctx.sleep(1000);
        }
      }

      syncLogger.info("Fetch+upsert complete", { upsertedCount });

      // Step 5: Cleanup old entries and update state
      // Safety: only delete stale entries if we upserted a meaningful number of items.
      // This prevents wiping the index on a partial/failed sync.
      const MIN_UPSERT_THRESHOLD_FOR_CLEANUP = 1000;

      await ctx.run("cleanup", async () => {
        if (upsertedCount >= MIN_UPSERT_THRESHOLD_FOR_CLEANUP) {
          await prisma.radarOpportunityIndex.deleteMany({
            where: {
              sourceKind: "proposta-open",
              sourceCapturedAt: { lt: startedAt },
            },
          });
        } else {
          syncLogger.warn("Skipping cleanup: upserted count below safety threshold", {
            upsertedCount,
            threshold: MIN_UPSERT_THRESHOLD_FOR_CLEANUP,
          });
        }

        await prisma.radarSyncState.upsert({
          where: { key: SYNC_STATE_KEY },
          create: {
            key: SYNC_STATE_KEY,
            status: "READY",
            lastFullSyncAt: new Date(),
            lastSuccessAt: new Date(),
            message: `Sync completed: ${upsertedCount} items`,
          },
          update: {
            status: upsertedCount >= MIN_UPSERT_THRESHOLD_FOR_CLEANUP ? "READY" : "PARTIAL",
            lastFullSyncAt: upsertedCount >= MIN_UPSERT_THRESHOLD_FOR_CLEANUP ? new Date() : undefined,
            lastSuccessAt: new Date(),
            lastAttemptAt: new Date(),
            message: upsertedCount >= MIN_UPSERT_THRESHOLD_FOR_CLEANUP
              ? `Sync completed: ${upsertedCount} items`
              : `Partial sync: ${upsertedCount} items (cleanup skipped)`,
          },
        });
      }, { maxRetryAttempts: 3 });

      // Step 6: Trigger immediate opportunity alerts for eligible users
      await ctx.run("triggerAlerts", async () => {
        const { dispatchOpportunityEmails } = await import(
          "@/server/services/radar/radar-opportunity-email-service"
        );

        try {
          await dispatchOpportunityEmails({
            mode: "immediate",
            force: false,
            dryRun: false,
          });
        } catch (error) {
          // Non-critical: don't fail the sync if alerts fail
          syncLogger.warn("Failed to dispatch immediate alerts after sync", {
            error: error instanceof Error ? error.message : "unknown",
          });
        }
      }, { maxRetryAttempts: 2 });

      syncLogger.info("Radar sync workflow completed", {
        upsertedCount,
        totalPages: totalPaginas,
        duration: Date.now() - startedAt.getTime(),
      });

      return {
        success: true,
        upsertedCount,
        totalPages: totalPaginas,
        duration: Date.now() - startedAt.getTime(),
      };
    },

    /**
     * AI Lab-based radar sync.
     * Consumes the centralized AI LAB API instead of calling PNCP directly.
     * Used when AI_LAB_RADAR_ENABLED=true.
     */
    runAiLabSync: async (ctx: restate.Context, options: SyncOptions) => {
      const reason = options.reason ?? "restate-scheduled-ai-lab";
      const isIncremental = options.incremental === true;
      // Use higher limit for full sync (500) vs incremental (200)
      const syncLimit = isIncremental ? 200 : 500;

      syncLogger.info("Starting AI Lab radar sync", { reason, isIncremental, syncLimit });

      if (!isCapabilityEnabled("radar")) {
        syncLogger.info("AI Lab radar sync skipped: capability disabled");
        return { success: false, reason: "radar-capability-disabled" };
      }

      const startedAt = new Date();

      // Update sync state
      await ctx.run("updateSyncState", async () => {
        await prisma.radarSyncState.upsert({
          where: { key: SYNC_STATE_KEY },
          create: {
            key: SYNC_STATE_KEY,
            status: "RUNNING",
            lastAttemptAt: new Date(),
            message: `AI Lab sync started: ${reason} (${isIncremental ? "incremental" : "full"})`,
          },
          update: {
            status: "RUNNING",
            lastAttemptAt: new Date(),
            message: `AI Lab sync started: ${reason} (${isIncremental ? "incremental" : "full"})`,
          },
        });
      }, { maxRetryAttempts: 3 });

      // Run the full sync with appropriate limit
      const syncResult = await ctx.run("fullAiLabSync", async () => {
        const { fullRadarSyncFromAiLab } = await import(
          "@/server/services/radar/radar-ai-lab-sync"
        );
        return fullRadarSyncFromAiLab({ limit: syncLimit });
      }, {
        maxRetryAttempts: 3,
        initialRetryInterval: 5000,
        maxRetryInterval: 60_000,
        retryIntervalFactor: 2,
      });

      // Final state update
      await ctx.run("finalizeSyncState", async () => {
        const totalSaved = syncResult.opportunitiesSaved + syncResult.contractsSaved + syncResult.pcaItemsSaved;

        await prisma.radarSyncState.upsert({
          where: { key: SYNC_STATE_KEY },
          create: {
            key: SYNC_STATE_KEY,
            status: totalSaved > 0 ? "READY" : "PARTIAL",
            lastSuccessAt: new Date(),
            lastAttemptAt: new Date(),
            message: `AI Lab sync: ${totalSaved} items (opps: ${syncResult.opportunitiesSaved}, contracts: ${syncResult.contractsSaved}, pca: ${syncResult.pcaItemsSaved})`,
          },
          update: {
            status: totalSaved > 0 ? "READY" : "PARTIAL",
            lastSuccessAt: new Date(),
            lastAttemptAt: new Date(),
            message: `AI Lab sync: ${totalSaved} items (opps: ${syncResult.opportunitiesSaved}, contracts: ${syncResult.contractsSaved}, pca: ${syncResult.pcaItemsSaved})`,
          },
        });
      }, { maxRetryAttempts: 3 });

      syncLogger.info("AI Lab radar sync completed", {
        ...syncResult,
        duration: Date.now() - startedAt.getTime(),
        isIncremental,
        syncLimit,
      });

      return {
        success: syncResult.errors.length === 0,
        ...syncResult,
        duration: Date.now() - startedAt.getTime(),
      };
    },
  },
});
