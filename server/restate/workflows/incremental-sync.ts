import * as restate from "@restatedev/restate-sdk";

import { prisma } from "@/server/db";
import { logger } from "@/server/logging/logger";

const syncLogger = logger.child({ scope: "restate-incremental-sync" });

const PNCP_BASE_URL = "https://pncp.gov.br/api/consulta/v1/contratacoes/proposta";
const SYNC_STATE_KEY = "pncp-opportunities-open";
const PAGE_SIZE = 50;
const UPSERT_CHUNK_SIZE = 40;
const INCREMENTAL_WINDOW_HOURS = 2;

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

function formatPncpDateTime(date: Date): string {
  return date.toISOString().replace("T", " ").substring(0, 19);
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
  return situacao.normalize("NFKC").toLowerCase().trim() || null;
}

async function fetchPncpPage(
  page: number,
  params: { dataInicial?: string; dataFinal?: string }
): Promise<PncpResponse> {
  const url = new URL(PNCP_BASE_URL);
  url.searchParams.set("pagina", String(page));
  url.searchParams.set("tamanhoPagina", String(PAGE_SIZE));
  if (params.dataInicial) url.searchParams.set("dataInicial", params.dataInicial);
  if (params.dataFinal) url.searchParams.set("dataFinal", params.dataFinal);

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

export const incrementalSyncService = restate.service({
  name: "RadarIncrementalSyncWorkflow",
  handlers: {
    runIncrementalSync: async (ctx: restate.Context) => {
      syncLogger.info("Starting incremental sync workflow");

      const now = new Date();
      const windowStart = new Date(now.getTime() - INCREMENTAL_WINDOW_HOURS * 60 * 60 * 1000);
      const dataInicial = formatPncpDate(windowStart);
      const dataFinal = formatPncpDate(now);

      // Step 1: Fetch first page to determine total pages in window
      const firstPageResult = await ctx.run("fetchFirstPage", async () => {
        const result = await fetchPncpPage(1, { dataInicial, dataFinal });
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

      if (firstPageResult.totalRegistros === 0) {
        syncLogger.info("No new items in incremental window");
        return { success: true, upsertedCount: 0, reason: "no-new-items" };
      }

      const allItems: PncpItem[] = [...firstPageResult.items];

      // Fetch remaining pages
      for (let page = 2; page <= firstPageResult.totalPaginas; page++) {
        const pageItems = await ctx.run(
          `fetchPage-${page}`,
          async () => {
            try {
              const result = await fetchPncpPage(page, { dataInicial, dataFinal });
              return result.data;
            } catch (error: unknown) {
              if (error instanceof Error && (error as Error & { statusCode?: number }).statusCode === 429) {
                await new Promise((r) => setTimeout(r, 10_000));
                const retryResult = await fetchPncpPage(page, { dataInicial, dataFinal });
                return retryResult.data;
              }
              throw error;
            }
          },
          {
            maxRetryAttempts: 5,
            initialRetryInterval: 2000,
            maxRetryInterval: 30_000,
            retryIntervalFactor: 2,
          }
        );

        allItems.push(...pageItems);
        await ctx.sleep(500);
      }

      syncLogger.info("Incremental fetch complete", { totalItems: allItems.length });

      // Step 2: Upsert only new/changed items
      const upsertChunks: PncpItem[][] = [];
      for (let i = 0; i < allItems.length; i += UPSERT_CHUNK_SIZE) {
        upsertChunks.push(allItems.slice(i, i + UPSERT_CHUNK_SIZE));
      }

      let upsertedCount = 0;
      for (let chunkIdx = 0; chunkIdx < upsertChunks.length; chunkIdx++) {
        const chunk = upsertChunks[chunkIdx]!;

        const chunkResult = await ctx.run(
          `upsertChunk-${chunkIdx}`,
          async () => {
            const operations = chunk.map((item) => {
              const data = mapPncpItemToUpsertData(item);
              return prisma.radarOpportunityIndex.upsert({
                where: { numeroControlePncp: item.numeroControlePncp },
                create: data,
                update: {
                  ...data,
                  sourceCapturedAt: new Date(),
                },
              });
            });

            const results = await prisma.$transaction(operations);
            return results.length;
          },
          { maxRetryAttempts: 3 }
        );

        upsertedCount += chunkResult;
      }

      // Step 3: Update sync state
      await ctx.run("updateSyncState", async () => {
        await prisma.radarSyncState.upsert({
          where: { key: SYNC_STATE_KEY },
          create: {
            key: SYNC_STATE_KEY,
            lastIncrementalSyncAt: new Date(),
            message: `Incremental sync: ${upsertedCount} items`,
          },
          update: {
            lastIncrementalSyncAt: new Date(),
            message: `Incremental sync: ${upsertedCount} items`,
          },
        });
      }, { maxRetryAttempts: 3 });

      syncLogger.info("Incremental sync completed", { upsertedCount });

      return { success: true, upsertedCount };
    },
  },
});
